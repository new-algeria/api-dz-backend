"""Empreintes individuelles (Google Open Buildings v3) et contour de grandes agglomérations d'Algérie.

Le périmètre suit la règle de l'ONS (Armature urbaine 2008, 4.2.4), appliquée au bâti d'aujourd'hui : au moins
100 constructions, aucune à plus de 200 m de la plus proche, contour placé à 200 m des dernières constructions, sans
tenir compte des limites administratives. Ce n'est PAS un contour officiel.

La continuité se calcule sur une grille de 10 m (distance au bâti), pas en réunissant des tampons : la mémoire ne
dépend plus du nombre de bâtiments, et le même code peut servir pour tout le pays.
"""
from __future__ import annotations

import json
import math
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.csv as pacsv
import pyarrow.parquet as pq
from pyproj import Transformer
from rasterio.features import rasterize, shapes
from rasterio.transform import from_origin
from s2sphere import LatLng, LatLngRect, RegionCoverer
from scipy import ndimage
from shapely import from_wkt
from shapely.geometry import shape

AGENT = "data-dz-batiments-3d/1.0"
URL_V3 = "https://storage.googleapis.com/open-buildings-data/v3/polygons_s2_level_4_gzip/{token}_buildings.csv.gz"
URL_COMMUNES = (
    "https://api.data-dz.com/v1/datasets/divisions-administratives/download"
    "?format=geojson&file=commune-boundaries&inline=1"
)

CONFIANCE_MIN = 0.75
"""Seuil conseillé par Google pour un usage général, le même que la donnée `batiments-communes`."""
ECART_MAX_M = 200
CONSTRUCTIONS_MIN = 100
PAS_M = 10
LIGNES_PAR_BANDE = 1_500
SATELLITE_BATIMENTS_MIN = 10_000
SATELLITE_ECART_MAX_M = 1_500


@dataclass(frozen=True)
class Ville:
    """Centre historique : il désigne l'agglomération, il ne sert pas à la découper."""

    nom: str
    lon: float
    lat: float
    demi_largeur: float = 0.70
    demi_hauteur: float = 0.50

    @property
    def epsg(self) -> int:
        return epsg_utm(self.lon, self.lat)


VILLES = {
    "alger": Ville("Alger", 3.0588, 36.7538),
    "oran": Ville("Oran", -0.6331, 35.6969),
    "constantine": Ville("Constantine", 6.6147, 36.3650),
    "bejaia": Ville("Béjaïa", 5.0840, 36.7515),
}


# Ensembles satellites dont la commune ne dit pas le nom d'usage : point dans l'ensemble → nom.
NOMS_SATELLITES = [(6.5735, 36.2560, "Ali Mendjeli")]


def epsg_utm(lon: float, lat: float) -> int:
    return (32600 if lat >= 0 else 32700) + int((lon + 180) // 6) + 1


def telecharger(url: str, destination: Path) -> Path:
    if destination.exists() and destination.stat().st_size:
        return destination
    destination.parent.mkdir(parents=True, exist_ok=True)
    partiel = destination.with_suffix(destination.suffix + ".part")
    try:
        requete = urllib.request.Request(url, headers={"User-Agent": AGENT})
        with urllib.request.urlopen(requete, timeout=180) as source, partiel.open("wb") as sortie:
            while bloc := source.read(1 << 20):
                sortie.write(bloc)
        partiel.replace(destination)
    except Exception:
        partiel.unlink(missing_ok=True)
        raise
    return destination


def jetons_s2(ouest: float, sud: float, est: float, nord: float, niveau: int) -> list[str]:
    """Cellules S2 qui recouvrent un cadre (niveau 4 : empreintes v3 ; niveau 2 : manifestes des hauteurs)."""
    cadre = LatLngRect.from_point_pair(LatLng.from_degrees(sud, ouest), LatLng.from_degrees(nord, est))
    couvreur = RegionCoverer()
    couvreur.min_level = couvreur.max_level = niveau
    couvreur.max_cells = 1_000
    return sorted(cellule.to_token() for cellule in couvreur.get_covering(cadre))


def identifiants(codes: pd.Series, latitudes: pd.Series, longitudes: pd.Series) -> pd.Series:
    """Identifiant stable d'un bâtiment : son « plus code » (carré d'environ 3 m), fourni par Google.

    Il ne dépend ni de l'ordre de lecture ni du périmètre. Les rares bâtiments qui partagent un même code reçoivent
    un suffixe, dans l'ordre de leurs coordonnées.
    """
    ordre = pd.DataFrame({"code": codes, "lat": latitudes, "lon": longitudes}).sort_values(["code", "lat", "lon"])
    rang = ordre.groupby("code").cumcount()
    return (ordre["code"] + rang.map(lambda r: "" if r == 0 else f"-{r + 1}")).reindex(codes.index)


def charger_empreintes(code: str, cache: Path) -> gpd.GeoDataFrame:
    """Empreintes de confiance suffisante dans le cadre de recherche d'une ville (projection métrique)."""
    ville = VILLES[code]
    extrait = cache / f"{code}-cadre.parquet"
    if not extrait.exists():
        cadre = (ville.lon - ville.demi_largeur, ville.lat - ville.demi_hauteur, ville.lon + ville.demi_largeur, ville.lat + ville.demi_hauteur)
        lots = []
        for jeton in jetons_s2(*cadre, niveau=4):
            fichier = telecharger(URL_V3.format(token=jeton), cache / "open-buildings-v3" / f"{jeton}.csv.gz")
            lecteur = pacsv.open_csv(
                fichier,
                read_options=pacsv.ReadOptions(block_size=1 << 25),
                convert_options=pacsv.ConvertOptions(
                    include_columns=["latitude", "longitude", "area_in_meters", "confidence", "geometry", "full_plus_code"],
                    column_types={"latitude": pa.float64(), "longitude": pa.float64(), "area_in_meters": pa.float32(),
                                  "confidence": pa.float32(), "geometry": pa.string(), "full_plus_code": pa.string()},
                ),
            )
            for lot in lecteur:
                garde = pc.and_(pc.greater_equal(lot["confidence"], CONFIANCE_MIN), pc.and_(
                    pc.less(pc.abs(pc.subtract(lot["latitude"], ville.lat)), ville.demi_hauteur),
                    pc.less(pc.abs(pc.subtract(lot["longitude"], ville.lon)), ville.demi_largeur),
                ))
                lots.append(lot.filter(garde))
        table = pa.Table.from_batches(lots)
        if table.num_rows == 0:
            raise ValueError(f"Aucune empreinte autour de {ville.nom} : tuile absente ou format changé.")
        extrait.parent.mkdir(parents=True, exist_ok=True)
        pq.write_table(table, extrait, compression="zstd")
        # Rendre tout de suite la mémoire de lecture : la suite demande de grandes grilles.
        del lots, table
        pa.default_memory_pool().release_unused()

    lignes = pq.read_table(extrait).to_pandas()
    geometries = from_wkt(lignes.pop("geometry").to_numpy())
    empreintes = gpd.GeoDataFrame(lignes, geometry=geometries, crs="EPSG:4326")
    empreintes = empreintes[empreintes.geometry.is_valid & ~empreintes.geometry.is_empty].reset_index(drop=True)
    empreintes["id_batiment"] = identifiants(empreintes["full_plus_code"], empreintes["latitude"], empreintes["longitude"])
    return empreintes.to_crs(ville.epsg)


@dataclass
class Agglomeration:
    empreintes: gpd.GeoDataFrame
    """Empreintes retenues, avec leur `zone` (`principale` ou `satellite`) et le numéro `groupe` de leur ensemble bâti."""
    contours: gpd.GeoDataFrame


def a_moins_de(cible: np.ndarray, distance_m: float) -> np.ndarray:
    """Cellules à `distance_m` ou moins d'une cellule vraie de `cible`. Par bandes qui se recouvrent : même résultat
    qu'une seule grande transformée de distance, avec dix fois moins de mémoire."""
    marge, resultat = int(distance_m // PAS_M) + 1, np.zeros(cible.shape, bool)
    for debut in range(0, len(cible), LIGNES_PAR_BANDE):
        haut, bas = max(0, debut - marge), debut + LIGNES_PAR_BANDE + marge
        if (bande := cible[haut:bas]).any():
            proches = ndimage.distance_transform_edt(~bande) * PAS_M <= distance_m
            resultat[debut:debut + LIGNES_PAR_BANDE] = proches[debut - haut:debut - haut + LIGNES_PAR_BANDE]
    return resultat


def delimiter(empreintes: gpd.GeoDataFrame, centre: tuple[float, float]) -> Agglomeration:
    """Applique la règle des 200 m à des empreintes en mètres ; `centre` est dans la même projection.

    1. Deux bâtiments séparés d'au plus 200 m sont dans le même ensemble.
    2. L'agglomération principale est le plus grand ensemble à moins de 5 km du centre historique.
    3. S'y ajoutent les villes satellites : ensembles d'au moins 10 000 bâtiments à moins de 1,5 km de l'agglomération
       (Ali Mendjeli et El Khroub pour Constantine…). Ce choix est celui de data-dz, pas une règle de l'ONS : la
       colonne `zone` permet de les retirer.
    """
    ouest, sud, est, nord = empreintes.total_bounds
    marge = 3 * ECART_MAX_M
    ouest, nord = math.floor((ouest - marge) / PAS_M) * PAS_M, math.ceil((nord + marge) / PAS_M) * PAS_M
    forme = (math.ceil((nord - sud + marge) / PAS_M), math.ceil((est + marge - ouest) / PAS_M))
    repere = from_origin(ouest, nord, PAS_M, PAS_M)
    bati = rasterize(empreintes.geometry, out_shape=forme, transform=repere, fill=0, default_value=1, dtype="uint8", all_touched=True) > 0

    ensembles, _ = ndimage.label(a_moins_de(bati, ECART_MAX_M / 2), structure=np.ones((3, 3)))
    points = empreintes.geometry.representative_point()
    colonnes = ((points.x.to_numpy() - ouest) / PAS_M).astype(int)
    lignes = ((nord - points.y.to_numpy()) / PAS_M).astype(int)
    groupes = ensembles[lignes, colonnes]
    effectifs = np.bincount(groupes)

    centre_c, centre_l = int((centre[0] - ouest) / PAS_M), int((nord - centre[1]) / PAS_M)
    rayon = 5_000 // PAS_M
    voisins = np.unique(ensembles[max(0, centre_l - rayon):centre_l + rayon + 1, max(0, centre_c - rayon):centre_c + rayon + 1])
    voisins = [g for g in voisins if g > 0 and effectifs[g] >= CONSTRUCTIONS_MIN]
    if not voisins:
        raise ValueError("Aucun ensemble d'au moins 100 constructions à moins de 5 km du centre.")
    principal = max(voisins, key=lambda g: effectifs[g])

    proches = np.bincount(ensembles[a_moins_de(bati & (ensembles == principal), SATELLITE_ECART_MAX_M) & bati], minlength=len(effectifs))
    satellites = [int(g) for g in np.flatnonzero((effectifs >= SATELLITE_BATIMENTS_MIN) & (proches > 0)) if g not in (0, principal)]

    # Le cadre de recherche ne doit pas avoir coupé l'agglomération.
    ys, xs = np.nonzero(np.isin(ensembles, [principal, *satellites]))
    bord = 2 * marge // PAS_M
    if ys.min() < bord or xs.min() < bord or ys.max() > forme[0] - bord or xs.max() > forme[1] - bord:
        raise ValueError("L'agglomération touche le bord du cadre de recherche : l'élargir (demi_largeur, demi_hauteur).")

    garde = np.isin(groupes, [principal, *satellites])
    retenues = empreintes[garde].copy()
    retenues["groupe"] = groupes[garde]
    retenues["zone"] = np.where(groupes[garde] == principal, "principale", "satellite")

    contours = []
    for groupe in [principal, *satellites]:
        dilate = a_moins_de(bati & (ensembles == groupe), ECART_MAX_M)
        for geometrie, _ in shapes(dilate.astype("uint8"), mask=dilate, transform=repere, connectivity=8):
            contours.append({"groupe": int(groupe), "zone": "principale" if groupe == principal else "satellite",
                             "nb_batiments": int(effectifs[groupe]), "geometry": shape(geometrie)})
    contours = gpd.GeoDataFrame(contours, crs=empreintes.crs).dissolve(["groupe", "zone", "nb_batiments"]).reset_index()
    contours["geometry"] = contours.geometry.simplify(PAS_M).buffer(0)
    return Agglomeration(retenues.reset_index(drop=True), contours)


def rattacher_communes(empreintes: gpd.GeoDataFrame, cache: Path) -> gpd.GeoDataFrame:
    """Commune et wilaya où tombe chaque bâtiment (contours GeoAlgeria) ; la plus proche au bord de la mer (1 km)."""
    communes = gpd.read_file(telecharger(URL_COMMUNES, cache / "commune-boundaries.geojson")).to_crs(empreintes.crs)
    communes = communes.rename(columns={"name_fr": "commune", "wilaya_code": "code_wilaya"})[["code_commune", "commune", "code_wilaya", "geometry"]]
    communes["code_wilaya"] = communes["code_wilaya"].astype(int)
    points = gpd.GeoDataFrame(geometry=empreintes.geometry.representative_point(), crs=empreintes.crs)
    trouves = gpd.sjoin_nearest(points, communes, how="left", max_distance=1_000)
    trouves = trouves[~trouves.index.duplicated()]
    for colonne in ("code_commune", "commune", "code_wilaya"):
        empreintes[colonne] = trouves[colonne].to_numpy()
    return empreintes


def collecter(code: str, cache: Path) -> Agglomeration:
    ville = VILLES[code]
    empreintes = charger_empreintes(code, cache)
    centre = Transformer.from_crs(4326, ville.epsg, always_xy=True).transform(ville.lon, ville.lat)
    resultat = delimiter(empreintes, centre)
    resultat.empreintes = rattacher_communes(resultat.empreintes, cache)
    # Un satellite porte le nom de la commune qui a le plus de ses bâtiments.
    noms = resultat.empreintes.groupby("groupe")["commune"].agg(lambda c: c.mode().iloc[0])
    resultat.contours["nom"] = [ville.nom if z == "principale" else noms[g] for g, z in zip(resultat.contours["groupe"], resultat.contours["zone"])]
    for lon, lat, nom in NOMS_SATELLITES:
        point = gpd.GeoSeries(gpd.points_from_xy([lon], [lat]), crs=4326).to_crs(ville.epsg).iloc[0]
        resultat.contours.loc[resultat.contours.contains(point) & (resultat.contours["zone"] == "satellite"), "nom"] = nom
    resultat.empreintes["ensemble"] = resultat.empreintes["groupe"].map(resultat.contours.set_index("groupe")["nom"])
    resultat.contours["ville"] = resultat.empreintes["ville"] = ville.nom
    return resultat


def lire_json(url: str) -> dict:
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=60) as reponse:
        return json.load(reponse)


def lister_objets(seau: str, prefixe: str) -> list[str]:
    """Noms des objets d'un seau public Google, toutes pages comprises."""
    noms, page = [], None
    while True:
        parametres = {"prefix": prefixe, "maxResults": 1000, "fields": "nextPageToken,items(name)", **({"pageToken": page} if page else {})}
        reponse = lire_json(f"https://storage.googleapis.com/storage/v1/b/{seau}/o?{urllib.parse.urlencode(parametres)}")
        noms += [objet["name"] for objet in reponse.get("items", [])]
        page = reponse.get("nextPageToken")
        if not page:
            return noms
