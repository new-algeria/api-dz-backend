"""Couleurs réelles et sol dessiné : ce qui permet au site de montrer les villes en mode « Réaliste ».

Deux sources ouvertes, en plus des bâtiments :
- **Copernicus Sentinel-2** (L2A, 10 m par pixel) : la couleur de chaque toit et la teinte du sol. Une petite maison ne
  remplit pas un pixel : sa couleur est mêlée à celle de ses voisines, jamais un relevé exact ;
- **OpenStreetMap**, lu dans Overture Maps : rues, voies ferrées, parcs, plans d'eau et mer. Dessinés par le site à partir
  de leurs tracés, ils restent nets à toute distance, ce qu'aucune image libre ne permet ici.

Le sol est rangé dans le même `.3tz` que les bâtiments, en tuiles Web Mercator : `sol.json` (description), puis par tuile
`sol_<z>_<x>_<y>.webp` (teinte) et `sol_<z>_<x>_<y>.json` (tracés). Une visionneuse 3D Tiles ordinaire les ignore.
"""
from __future__ import annotations

import io
import json
import os
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import geopandas as gpd
import numpy as np
import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import pyarrow.parquet as pq
import rasterio
import shapely
from PIL import Image
from pyproj import Transformer
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject, transform_bounds
from rasterio.windows import from_bounds
from scipy.ndimage import distance_transform_edt, map_coordinates

URL_SENTINEL = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs"
SCENES = {
    "alger": ["31/S/DA/2026/6/S2C_31SDA_20260622_0_L2A", "31/S/EA/2026/6/S2C_31SEA_20260622_0_L2A"],
    "oran": ["30/S/XE/2026/4/S2C_30SXE_20260419_0_L2A", "30/S/YE/2026/4/S2C_30SYE_20260419_0_L2A"],
    "constantine": ["32/S/KF/2026/4/S2C_32SKF_20260430_0_L2A", "32/S/LF/2026/4/S2C_32SLF_20260430_0_L2A"],
    "bejaia": ["31/S/FA/2026/5/S2B_31SFA_20260525_0_L2A"],
}
"""Images choisies à la main : printemps 2026, sans nuage sur l'agglomération. Fixes, donc même calcul, même fichier."""
ANNEE_IMAGES = 2026
BANDES = ("B04", "B03", "B02")

SEAU, REGION = "overturemaps-us-west-2", "us-west-2"
DEMI_MONDE = 20037508.342789244
Z_FIN, Z_LARGE = 14, 12
"""Détail près des bâtiments, vue d'ensemble pour le lointain."""
TAILLE_IMAGE = {Z_FIN: 256, Z_LARGE: 512}
BORD_IMAGE = 1
"""Pixel de plus sur chaque côté des images : agrandies très fort par le site, elles se rejoignent alors sans couture."""
GRILLE = 4096
"""Pas des tracés : environ 0,5 m au zoom 14."""
BORD = 64
"""Débord des tracés hors de la tuile : une rue large ne doit pas être coupée à la jointure."""
MARGE_M = 1_500
"""Sol gardé en détail autour des bâtiments."""

SURFACES = ("parc", "bois", "place", "terrain", "sable", "eau")
LIGNES = ("autoroute", "nationale", "principale", "secondaire", "tertiaire", "rue", "service", "pieton", "escalier", "rail")
"""Noms écrits dans `sol.json` et lus par le site (`STYLES_SURFACES`, `STYLES_LIGNES`) : à changer des deux côtés."""
_USAGES = {"park": "parc", "garden": "parc", "grass": "parc", "village_green": "parc", "cemetery": "parc", "grave_yard": "parc", "golf_course": "parc",
           "pedestrian": "place", "plaza": "place", "pitch": "terrain"}
_TERRES = {"wood": "bois", "forest": "bois", "scrub": "bois", "beach": "sable", "sand": "sable"}
_EAUX = {"ocean", "sea", "bay", "water", "lake", "reservoir", "basin", "pond", "river", "canal", "lagoon", "dock", "swimming_pool"}
_VOIES = {"motorway": "autoroute", "trunk": "nationale", "primary": "principale", "secondary": "secondaire", "tertiary": "tertiaire",
          "unclassified": "rue", "residential": "rue", "living_street": "rue", "service": "service", "unknown": "service",
          "pedestrian": "pieton", "footway": "pieton", "path": "pieton", "cycleway": "pieton", "steps": "escalier"}
_RAILS = {"standard_gauge", "narrow_gauge", "tram", "light_rail"}
LARGE = {"autoroute", "nationale", "principale", "secondaire", "tertiaire", "rail"}
"""Voies gardées dans la vue d'ensemble."""


# --- Image Sentinel-2 -------------------------------------------------------------------------------------------------

def teinte(reflectance: np.ndarray) -> np.ndarray:
    """Réflectance (0 à 10 000) → couleur sRGB (0 à 1) : lumineuse sans être brûlée, un peu plus vive que le brut."""
    c = np.clip((np.asarray(reflectance, "float32") - 60) / 3600, 0, 1) ** (1 / 2.1)
    gris = c @ np.array([0.3, 0.59, 0.11], "float32")
    return np.clip(gris[..., None] + (c - gris[..., None]) * 1.25, 0, 1)


class ImageVille:
    """Mosaïque des images d'une ville en Web Mercator, au pas du zoom 14."""

    def __init__(self, valeurs: np.ndarray, ouest: float, nord: float, pas: float):
        self.valeurs, self.ouest, self.nord, self.pas = valeurs, ouest, nord, pas

    @classmethod
    def charger(cls, code: str, cadre: tuple[float, float, float, float]) -> "ImageVille":
        """`cadre` : ouest, sud, est, nord en Web Mercator, déjà calé sur les tuiles."""
        pas = 2 * DEMI_MONDE / 2**Z_FIN / TAILLE_IMAGE[Z_FIN]
        ouest, sud, est, nord = cadre
        forme = (round((nord - sud) / pas), round((est - ouest) / pas))
        sortie = np.zeros((3, *forme), "float32")
        repere = from_origin(ouest, nord, pas, pas)

        def bande(k: int) -> None:
            for scene in SCENES[code]:
                with rasterio.Env(AWS_NO_SIGN_REQUEST="YES", GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"), rasterio.open(f"{URL_SENTINEL}/{scene}/{BANDES[k]}.tif") as source:
                    b = transform_bounds(3857, source.crs, *cadre)
                    fenetre = from_bounds(*b, source.transform).round_offsets().round_lengths()
                    try:
                        fenetre = fenetre.intersection(rasterio.windows.Window(0, 0, source.width, source.height))
                    except rasterio.errors.WindowError:
                        continue
                    lu = source.read(1, window=fenetre).astype("float32")
                    vue = np.zeros(forme, "float32")
                    reproject(lu, vue, src_transform=source.window_transform(fenetre), src_crs=source.crs, src_nodata=0,
                              dst_transform=repere, dst_crs=3857, dst_nodata=0, resampling=Resampling.bilinear)
                sortie[k] = np.where(sortie[k] > 0, sortie[k], vue)

        with ThreadPoolExecutor(3) as fils:
            list(fils.map(bande, range(3)))
        absents = (sortie <= 0).any(0)
        if absents.mean() > 0.02:
            raise ValueError(f"{code} : {100 * absents.mean():.0f} % du cadre sans image Sentinel-2.")
        if absents.any():  # quelques pixels noirs (ombres, bord) : la valeur la plus proche
            proche = distance_transform_edt(absents, return_distances=False, return_indices=True)
            sortie = sortie[:, proche[0], proche[1]]
        return cls(sortie, ouest, nord, pas)

    def lire(self, x: np.ndarray, y: np.ndarray) -> np.ndarray:
        """Réflectance (n, 3) aux points donnés (Web Mercator)."""
        ligne, colonne = (self.nord - y) / self.pas - 0.5, (x - self.ouest) / self.pas - 0.5
        return np.stack([map_coordinates(b, [ligne, colonne], order=1, mode="nearest") for b in self.valeurs], -1)

    def tuile(self, z: int, x: int, y: int) -> bytes:
        """Teinte du sol d'une tuile, en WebP, avec son bord."""
        cote = 2 * DEMI_MONDE / 2**z
        n, finale = round(cote / self.pas), TAILLE_IMAGE[z] + 2 * BORD_IMAGE
        reduction = n // TAILLE_IMAGE[z]
        colonne = round((x * cote - DEMI_MONDE - self.ouest) / self.pas) + (np.arange(finale) - BORD_IMAGE) * reduction
        ligne = round((self.nord - DEMI_MONDE + y * cote) / self.pas) + (np.arange(finale) - BORD_IMAGE) * reduction
        _, hauteur, largeur = self.valeurs.shape
        somme = sum(
            self.valeurs[:, np.clip(ligne + i, 0, hauteur - 1)[:, None], np.clip(colonne + j, 0, largeur - 1)[None]]
            for i in range(reduction) for j in range(reduction)
        )
        image = Image.fromarray((teinte(np.moveaxis(somme / reduction**2, 0, -1)) * 255).round().astype("uint8"))
        tampon = io.BytesIO()
        image.save(tampon, "WEBP", quality=60, method=6)
        return tampon.getvalue()


def couleurs_toits(batiments: gpd.GeoDataFrame, image: ImageVille) -> np.ndarray:
    """Couleur de chaque toit (n, 3) sur 8 bits, relevée au milieu du bâtiment.

    Un toit de moins d'un pixel est noyé dans le gris de la rue : on éclaircit, d'autant plus que le bâtiment est petit,
    pour que les quartiers de maisons ne paraissent pas couverts d'asphalte. La teinte, elle, n'est jamais changée.
    """
    centres = gpd.GeoSeries(shapely.point_on_surface(batiments.geometry.to_numpy()), crs=batiments.crs).to_crs(3857)
    c = teinte(image.lire(centres.x.to_numpy(), centres.y.to_numpy()))
    petits = 1 - np.clip(batiments["surface_m2"].to_numpy("float64") / 400, 0, 1)
    c = np.clip(c * (1.06 + 0.12 * petits[:, None]), 0, 0.97)
    # 6 bits par canal suffisent à l'œil, et le fichier se compresse bien mieux.
    return (np.round(c * 63) * 255 / 63).round().astype("uint8")


# --- Tracés OpenStreetMap (Overture) ----------------------------------------------------------------------------------

def _stockage() -> fs.S3FileSystem:
    options = {}
    if adresse := os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy"):
        p = urllib.parse.urlparse(adresse)
        options["proxy_options"] = {"scheme": p.scheme, "host": p.hostname, "port": p.port}
        if p.username:
            options["proxy_options"] |= {"username": urllib.parse.unquote(p.username), "password": urllib.parse.unquote(p.password or "")}
    return fs.S3FileSystem(anonymous=True, region=REGION, **options)


def telecharger_traces(code: str, bornes: tuple[float, float, float, float], cache: Path) -> tuple[str, dict[str, Path]]:
    """Les quatre couches utiles, réduites au cadre (degrés) ; relues du cache si l'édition n'a pas changé."""
    stockage = _stockage()
    dossiers = [i.base_name for i in stockage.get_file_info(fs.FileSelector(f"{SEAU}/release")) if i.type == fs.FileType.Directory]
    if not dossiers:
        raise ValueError("Aucune édition d'Overture Maps trouvée.")
    edition = max(dossiers)
    ouest, sud, est, nord = bornes
    b = lambda champ: pc.field("bbox", champ)  # noqa: E731
    filtre = (b("xmin") < est) & (b("xmax") > ouest) & (b("ymin") < nord) & (b("ymax") > sud)
    dossier = cache / "overture"
    dossier.mkdir(parents=True, exist_ok=True)

    def une(couche: tuple[str, str, str]) -> tuple[str, Path]:
        nom, theme, genre = couche
        chemin = dossier / f"{code}-{nom}-{edition}.parquet"
        if not chemin.exists():
            jeu = ds.dataset(f"{SEAU}/release/{edition}/theme={theme}/type={genre}/", filesystem=stockage, format="parquet")
            colonnes = [c for c in ("id", "subtype", "class", "road_flags", "geometry") if c in jeu.schema.names]
            provisoire = chemin.with_suffix(".tmp")
            pq.write_table(jeu.to_table(filter=filtre, columns=colonnes), provisoire)
            provisoire.replace(chemin)
        return nom, chemin

    with ThreadPoolExecutor(4) as fils:
        return edition, dict(fils.map(une, (("voies", "transportation", "segment"), ("usages", "base", "land_use"), ("terres", "base", "land"), ("eaux", "base", "water"))))


def _lire(chemin: Path) -> tuple[list[dict], np.ndarray]:
    lignes = pq.read_table(chemin).sort_by("id").to_pylist()
    formes = shapely.force_2d(shapely.from_wkb([l["geometry"] for l in lignes]))
    vers = Transformer.from_crs(4326, 3857, always_xy=True)
    return lignes, shapely.transform(formes, lambda p: np.column_stack(vers.transform(p[:, 0], p[:, 1])))


def en_tunnel(ligne: dict) -> bool:
    return any("is_tunnel" in (regle.get("values") or []) for regle in ligne.get("road_flags") or [])


def genre_voie(ligne: dict) -> str | None:
    if en_tunnel(ligne):
        return None
    if ligne["subtype"] == "rail":
        return "rail" if ligne["class"] in _RAILS else None
    return _VOIES.get(ligne["class"]) if ligne["subtype"] == "road" else None


def lire_traces(fichiers: dict[str, Path]) -> tuple[dict[str, np.ndarray], dict[str, np.ndarray], np.ndarray]:
    """Surfaces et lignes par genre, et arbres isolés (Web Mercator)."""
    surfaces: dict[str, list] = {nom: [] for nom in SURFACES}
    lignes: dict[str, list] = {nom: [] for nom in LIGNES}
    arbres = []
    for couche, genres in (("usages", _USAGES), ("terres", _TERRES), ("eaux", {c: "eau" for c in _EAUX})):
        for ligne, forme in zip(*_lire(fichiers[couche])):
            if ligne["class"] == "tree" and forme.geom_type == "Point":
                arbres.append(forme)
            elif (genre := genres.get(ligne["class"])) and forme.geom_type in ("Polygon", "MultiPolygon"):
                surfaces[genre].append(forme)
    for ligne, forme in zip(*_lire(fichiers["voies"])):
        if genre := genre_voie(ligne):
            lignes[genre].append(forme)
    return {k: np.array(v, object) for k, v in surfaces.items()}, {k: np.array(v, object) for k, v in lignes.items()}, np.array(arbres, object)


def _differences(points: np.ndarray) -> list[int] | None:
    """Points entiers, sans répétition, en premier point puis écarts : des petits nombres, qui se compressent bien."""
    points = points[np.concatenate([[True], (np.diff(points, axis=0) != 0).any(1)])]
    if len(points) < 2:
        return None
    return np.concatenate([points[:1], np.diff(points, axis=0)]).ravel().tolist()


def tracer(surfaces: dict[str, tuple], lignes: dict[str, tuple], arbres: np.ndarray, z: int, x: int, y: int) -> dict:
    """Tracés d'une tuile, en unités de `GRILLE` depuis son coin nord-ouest."""
    cote = 2 * DEMI_MONDE / 2**z
    ouest, nord, unite = x * cote - DEMI_MONDE, DEMI_MONDE - y * cote, cote / GRILLE
    cadre = (ouest - BORD * unite, nord - cote - BORD * unite, ouest + cote + BORD * unite, nord + BORD * unite)
    boite = shapely.box(*cadre)
    large = z == Z_LARGE
    entiers = lambda p: np.round((p - [ouest, nord]) / [unite, -unite]).astype(int)  # noqa: E731

    def couper(arbre: shapely.STRtree, formes: np.ndarray, tolerance: float) -> np.ndarray:
        proches = np.sort(arbre.query(boite))
        coupees = shapely.clip_by_rect(shapely.make_valid(formes[proches]), *cadre)
        # Contours et trous en sens opposés : le site remplit d'un coup des parcs qui se recouvrent, sans creuser les autres.
        return shapely.orient_polygons(shapely.get_parts(shapely.simplify(coupees, tolerance)))

    sortie: dict = {"s": [], "l": []}
    for k, (nom, (arbre, formes)) in enumerate(surfaces.items()):
        for forme in couper(arbre, formes, 2 * unite):
            if forme.geom_type != "Polygon" or forme.is_empty or shapely.area(forme) < (400 if large else 12) * unite**2:
                continue
            anneaux = [a for r in (forme.exterior, *forme.interiors) if (a := _differences(entiers(shapely.get_coordinates(r)[:-1]))) and len(a) >= 6]
            if anneaux:
                sortie["s"].append([k, *anneaux])
    for k, (nom, (arbre, formes)) in enumerate(lignes.items()):
        if large and nom not in LARGE:
            continue
        for forme in couper(arbre, formes, unite):
            if forme.geom_type == "LineString" and not forme.is_empty and (points := _differences(entiers(shapely.get_coordinates(forme)))):
                sortie["l"].append([k, points])
    if not large and len(arbres):
        p = entiers(arbres)
        dedans = ((p >= -BORD) & (p <= GRILLE + BORD)).all(1)
        if dedans.any():
            sortie["a"] = p[dedans].ravel().tolist()
    return sortie


# --- Assemblage -------------------------------------------------------------------------------------------------------

def cadre_tuiles(batiments: gpd.GeoDataFrame) -> tuple[int, int, int, int]:
    """Tuiles de la vue d'ensemble qui recouvrent l'agglomération : x0, y0, x1, y1 (compris)."""
    ouest, sud, est, nord = transform_bounds(batiments.crs, 3857, *batiments.total_bounds)
    cote = 2 * DEMI_MONDE / 2**Z_LARGE
    # Une tuile de plus tout autour : l'horizon ne doit pas montrer le bord du sol.
    return (int((ouest + DEMI_MONDE) // cote) - 1, int((DEMI_MONDE - nord) // cote) - 1, int((est + DEMI_MONDE) // cote) + 1, int((DEMI_MONDE - sud) // cote) + 1)


def tuiles_proches(batiments: gpd.GeoDataFrame) -> list[tuple[int, int]]:
    """Tuiles du zoom 14 à moins de `MARGE_M` d'un bâtiment."""
    centres = batiments.geometry.centroid.to_crs(3857)
    cote, marge = 2 * DEMI_MONDE / 2**Z_FIN, MARGE_M / np.cos(np.radians(36.3))
    vues = set()
    for dx in (-marge, 0, marge):
        for dy in (-marge, 0, marge):
            x, y = (centres.x.to_numpy() + DEMI_MONDE + dx) // cote, (DEMI_MONDE - centres.y.to_numpy() + dy) // cote
            vues.update(map(tuple, np.unique(np.column_stack([x, y]).astype(int), axis=0).tolist()))
    return sorted(vues)


def preparer(code: str, batiments: gpd.GeoDataFrame) -> ImageVille:
    x0, y0, x1, y1 = cadre_tuiles(batiments)
    cote = 2 * DEMI_MONDE / 2**Z_LARGE
    return ImageVille.charger(code, (x0 * cote - DEMI_MONDE, DEMI_MONDE - (y1 + 1) * cote, (x1 + 1) * cote - DEMI_MONDE, DEMI_MONDE - y0 * cote))


def ecrire_sol(code: str, batiments: gpd.GeoDataFrame, image: ImageVille, cache: Path, archive) -> dict:
    """Ajoute le sol d'une ville à son archive `.3tz`."""
    x0, y0, x1, y1 = cadre_tuiles(batiments)
    cote = 2 * DEMI_MONDE / 2**Z_LARGE
    bornes = transform_bounds(3857, 4326, x0 * cote - DEMI_MONDE, DEMI_MONDE - (y1 + 1) * cote, (x1 + 1) * cote - DEMI_MONDE, DEMI_MONDE - y0 * cote)
    edition, fichiers = telecharger_traces(code, bornes, cache)
    surfaces, lignes, arbres = lire_traces(fichiers)
    if not len(lignes["rue"]):
        raise ValueError(f"{code} : aucune rue dans Overture Maps.")
    ranger = lambda formes: {nom: (shapely.STRtree(f), f) for nom, f in formes.items()}  # noqa: E731
    surfaces, lignes, points = ranger(surfaces), ranger(lignes), shapely.get_coordinates(arbres)
    fines = tuiles_proches(batiments)
    toutes = [(Z_LARGE, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)] + [(Z_FIN, x, y) for x, y in fines]
    octets = 0
    for z, x, y in toutes:
        traces = json.dumps(tracer(surfaces, lignes, points, z, x, y), separators=(",", ":")).encode()
        teintes = image.tuile(z, x, y)
        archive.ajouter(f"sol_{z}_{x}_{y}.json", traces)
        archive.ajouter(f"sol_{z}_{x}_{y}.webp", teintes)
        octets += len(teintes)
    archive.ajouter("sol.json", json.dumps({
        "version": 1, "grille": GRILLE, "bord_image": BORD_IMAGE, "large": Z_LARGE, "fin": Z_FIN, "cadre": [x0, y0, x1, y1], "fines": [f"{x}_{y}" for x, y in fines],
        "surfaces": SURFACES, "lignes": LIGNES, "annee_images": ANNEE_IMAGES, "edition_overture": edition,
        "credit": f"Contient des données Copernicus Sentinel modifiées ({ANNEE_IMAGES}) ; © contributeurs OpenStreetMap, via Overture Maps",
    }, ensure_ascii=False, separators=(",", ":")).encode())
    return {"tuiles": len(toutes), "edition_overture": edition, "images_octets": octets}
