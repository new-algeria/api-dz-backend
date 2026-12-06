"""
Lumières de la nuit par wilaya (69 wilayas), chaque année depuis 2012, à partir de NASA Black Marble VNP46A4
(composite annuel de radiance nocturne VIIRS, 15 secondes d'arc ≈ 460 m, corrigé de la lune, des nuages et de la neige).

Les fichiers HDF5 sont servis par le LAADS DAAC de la NASA avec un jeton Earthdata (variable EARTHDATA_TOKEN, jamais
dans le dépôt). 9 tuiles de 10° × 10° couvrent l'Algérie (h17–h19, v05–v07), ≈ 80 Mo chacune : chaque tuile est
téléchargée, lue puis supprimée (sauf avec --garder).

La lumière des zones sans habitants (torchères, sites pétroliers et industriels isolés, routes) est séparée de celle
des zones peuplées à l'aide de la grille de population GHS-POP 2020 (GHSL, JRC, CC BY 4.0, 30 secondes d'arc) : une
cellule compte comme « peuplée » si une cellule de population voisine (≈ 500 m) compte au moins 20 habitants.
Séparation approximative : une torchère proche d'une base de vie reste comptée dans les zones peuplées.

    python -m venv .venv && .venv/bin/pip install -r scripts/lumieres-nuit/requirements.txt
    EARTHDATA_TOKEN=… .venv/bin/python scripts/lumieres-nuit/calculer.py [--annees 2012-2025] [--cache D] [--sortie D]

Écrit : lumieres-nuit-wilayas.json/.csv (une ligne par wilaya et par année), lumieres-nuit-nationales.json/.csv
(format long), rapport.json.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import urllib.error
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import h5py
import numpy as np
import rasterio
from affine import Affine
from rasterio.features import rasterize
from rasterio.warp import Resampling, reproject
from scipy.ndimage import maximum_filter

URL_API = "https://api.data-dz.com"
URL_LAADS = "https://ladsweb.modaps.eosdis.nasa.gov/archive/allData/5200/VNP46A4"
URL_GHSL = (
    "https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_POP_GLOBE_R2023A/"
    "GHS_POP_E2020_GLOBE_R2023A_4326_30ss/V1-0/GHS_POP_E2020_GLOBE_R2023A_4326_30ss_V1_0.zip"
)
AGENT = "data-dz-lumieres-nuit/1.0 (+https://github.com/new-algeria/api-dz-backend)"
TUILES = [(h, v) for h in (17, 18, 19) for v in (5, 6, 7)]
TAILLE_TUILE = 2400  # pixels de 15" sur 10°
PAS = 10.0 / TAILLE_TUILE
PREMIERE_ANNEE = 2012
# Radiance (nW·cm⁻²·sr⁻¹) au-dessus de laquelle une cellule est comptée comme éclairée.
SEUIL_ECLAIRE = 1.0
# Radiance au-delà de laquelle une valeur est aberrante (saturation, erreur).
RADIANCE_MAX = 10_000.0
# Une cellule de 15" est « peuplée » si une cellule voisine (rayon 1 ≈ 460 m) compte au moins SEUIL_HABITANTS
# habitants dans la grille GHS-POP de 30" (≈ 0,7 km² en Algérie).
RAYON_HABITE = 1
SEUIL_HABITANTS = 20.0
# Couche retenue : composite toutes géométries de visée, sans neige (recommandée par l'équipe Black Marble).
COUCHE = "AllAngle_Composite_Snow_Free"
DOSSIER = Path(__file__).resolve().parent


def jeton() -> str | None:
    """Jeton Earthdata, sans espaces ni préfixe « Bearer » copié par erreur avec lui."""
    valeur = (os.environ.get("EARTHDATA_TOKEN") or "").strip().strip('"').strip("'").strip()
    valeur = re.sub(r"^bearer\s+", "", valeur, flags=re.I).strip()
    return valeur or None


AIDE_JETON = """Le LAADS refuse le jeton EARTHDATA_TOKEN ({cause}). À vérifier, dans l'ordre :
  1. Le secret contient seulement le jeton (une longue chaîne « eyJ… »), sans « Bearer », sans guillemets,
     ni identifiant ni mot de passe.
  2. Le jeton vient de https://urs.earthdata.nasa.gov → « Generate Token » et n'a pas expiré (60 jours au plus).
  3. Le compte Earthdata a déjà ouvert une session sur https://ladsweb.modaps.eosdis.nasa.gov (bouton « Login ») :
     cela autorise l'application LAADS pour ce compte ; sans cela, le LAADS renvoie vers la page de connexion.
Après correction, remplacer le secret GitHub EARTHDATA_TOKEN et relancer."""


class SansRedirection(urllib.request.HTTPRedirectHandler):
    """Avec le jeton, une redirection mène toujours vers la connexion Earthdata : on s'arrête là."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OUVREUR_JETON = urllib.request.build_opener(SansRedirection)


def ouvrir_avec_jeton(url: str, plage: str | None = None):
    demande = requete(url, avec_jeton=True)
    if plage:
        demande.add_header("Range", plage)
    try:
        return OUVREUR_JETON.open(demande, timeout=600)
    except urllib.error.HTTPError as erreur:
        if erreur.code in (301, 302, 303, 307, 308, 401, 403):
            destination = erreur.headers.get("Location", "")
            cause = f"HTTP {erreur.code}" + (f" vers {destination.split('?')[0]}" if destination else "")
            sys.exit(AIDE_JETON.format(cause=cause))
        raise


def requete(url: str, avec_jeton: bool = False) -> urllib.request.Request:
    entetes = {"User-Agent": AGENT}
    if avec_jeton and jeton():
        entetes["Authorization"] = f"Bearer {jeton()}"
    return urllib.request.Request(url, headers=entetes)


def telecharger(url: str, destination: Path, avec_jeton: bool = False) -> Path:
    """Télécharge une fois (le fichier en cache est réutilisé), en passant par un fichier temporaire."""
    if destination.exists() and destination.stat().st_size > 0:
        return destination
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporaire = destination.with_suffix(destination.suffix + ".part")
    print(f"Téléchargement de {url}")
    ouverture = ouvrir_avec_jeton(url) if avec_jeton else urllib.request.urlopen(requete(url), timeout=600)
    with ouverture as reponse:
        type_ = reponse.headers.get("Content-Type", "")
        if avec_jeton and "html" in type_:
            sys.exit(AIDE_JETON.format(cause="page HTML de connexion reçue"))
        with open(temporaire, "wb") as fichier:
            while bloc := reponse.read(1 << 20):
                fichier.write(bloc)
    temporaire.replace(destination)
    return destination


def lister(url: str) -> list[dict]:
    with urllib.request.urlopen(requete(f"{url}.json"), timeout=120) as reponse:
        return json.load(reponse)["content"]


def fichiers_annee(annee: int) -> dict[tuple[int, int], str]:
    """Nom du fichier de chaque tuile pour une année (le composite annuel est rangé au jour 001)."""
    noms: dict[tuple[int, int], str] = {}
    for element in lister(f"{URL_LAADS}/{annee}/001"):
        trouve = re.search(r"\.h(\d{2})v(\d{2})\.", element["name"])
        if trouve and element["name"].endswith(".h5"):
            cle = (int(trouve[1]), int(trouve[2]))
            if cle in TUILES:
                noms[cle] = element["name"]
    return noms


def verifier_jeton(annee: int) -> None:
    """Lit les premiers octets d'une tuile avant tout gros téléchargement : un jeton refusé s'arrête tout de suite."""
    noms = fichiers_annee(annee)
    if not noms:
        return
    nom = noms[sorted(noms)[0]]
    with ouvrir_avec_jeton(f"{URL_LAADS}/{annee}/001/{nom}", plage="bytes=0-7") as reponse:
        debut = reponse.read(8)
    if not debut.startswith(b"\x89HDF"):
        sys.exit(AIDE_JETON.format(cause="le fichier reçu n'est pas un HDF5"))
    print("Jeton Earthdata accepté par le LAADS.")


def annees_disponibles() -> list[int]:
    return sorted(int(e["name"]) for e in lister(URL_LAADS) if e["name"].isdigit())


def transformation_tuile(h: int, v: int) -> Affine:
    """Grille linéaire lat/lon de la NASA : tuile h, v = coin nord-ouest (−180 + 10h, 90 − 10v)."""
    return Affine(PAS, 0, -180.0 + 10.0 * h, 0, -PAS, 90.0 - 10.0 * v)


def chercher_jeu(fichier: h5py.File, nom: str) -> h5py.Dataset:
    """Jeu de données `nom` où qu'il soit dans le fichier (HDFEOS/GRIDS/…/Data Fields/<nom>)."""
    trouve: list[h5py.Dataset] = []
    fichier.visititems(lambda chemin, objet: trouve.append(objet) if isinstance(objet, h5py.Dataset) and chemin.split("/")[-1] == nom else None)
    if not trouve:
        jeux: list[str] = []
        fichier.visititems(lambda chemin, objet: jeux.append(chemin) if isinstance(objet, h5py.Dataset) else None)
        sys.exit(f"Couche {nom} introuvable. Jeux présents : {', '.join(jeux)}")
    return trouve[0]


def attribut(jeu: h5py.Dataset, *noms: str, defaut=None):
    for nom in noms:
        if nom in jeu.attrs:
            valeur = jeu.attrs[nom]
            return valeur.item() if hasattr(valeur, "item") and np.size(valeur) == 1 else valeur
    return defaut


def lire_radiance(chemin: Path) -> np.ndarray:
    """Radiance (nW·cm⁻²·sr⁻¹) d'une tuile, NaN pour les cellules absentes ou de mauvaise qualité."""
    with h5py.File(chemin, "r") as fichier:
        jeu = chercher_jeu(fichier, COUCHE)
        brut = jeu[()]
        if brut.shape != (TAILLE_TUILE, TAILLE_TUILE):
            sys.exit(f"Taille inattendue {brut.shape} dans {chemin.name}.")
        absente = attribut(jeu, "_FillValue", "fill_value")
        echelle = float(attribut(jeu, "scale_factor", defaut=1.0))
        decalage = float(attribut(jeu, "add_offset", defaut=0.0))
        radiance = brut.astype(np.float64) * echelle + decalage
        if absente is not None:
            radiance[brut == absente] = np.nan
        try:
            qualite = chercher_jeu(fichier, f"{COUCHE}_Quality")[()]
            radiance[qualite == 255] = np.nan  # 255 = pas de donnée
        except SystemExit:
            pass
    radiance[(radiance < 0) | (radiance > RADIANCE_MAX)] = np.nan
    return radiance


def charger_wilayas(cache: Path) -> tuple[list[dict], dict[int, dict]]:
    base = f"{URL_API}/v1/datasets/divisions-administratives/download"
    contours = telecharger(f"{base}?format=geojson&file=wilaya-boundaries&inline=1", cache / "wilaya-boundaries.geojson")
    noms = telecharger(f"{base}?format=json&file=wilayas&inline=1", cache / "wilayas.json")
    entites = json.loads(contours.read_text(encoding="utf-8"))["features"]
    par_code = {int(w["code"]): w for w in json.loads(noms.read_text(encoding="utf-8"))["wilayas"]}
    if sorted(int(e["properties"]["code"]) for e in entites) != sorted(par_code) or len(par_code) != 69:
        sys.exit("Contours et noms des wilayas ne correspondent pas.")
    return entites, par_code


def charger_population(cache: Path) -> dict[tuple[int, int], int]:
    try:
        chemin = telecharger(
            f"{URL_API}/v1/datasets/population-wilayas/download?format=json&file=population-wilayas&inline=1",
            cache / "population-wilayas.json",
        )
        return {(int(l["code_wilaya"]), int(l["annee"])): int(l["valeur"]) for l in json.loads(chemin.read_text(encoding="utf-8"))}
    except Exception as erreur:  # Facultative : seulement pour la lumière par habitant.
        print(f"Population indisponible ({erreur}) : pas de lumière par habitant.")
        return {}


def masque_habite(ghsl_zip: Path, transform: Affine) -> np.ndarray:
    """Vrai pour les cellules de la tuile proches (RAYON_HABITE) d'une cellule peuplée (GHS-POP 2020)."""
    noms = [n for n in zipfile.ZipFile(ghsl_zip).namelist() if n.lower().endswith(".tif")]
    population = np.zeros((TAILLE_TUILE, TAILLE_TUILE), dtype=np.float32)
    with rasterio.open(f"zip://{ghsl_zip}!{noms[0]}") as grille:
        reproject(
            source=rasterio.band(grille, 1),
            destination=population,
            dst_transform=transform,
            dst_crs="EPSG:4326",
            resampling=Resampling.nearest,
            src_nodata=grille.nodata,
            dst_nodata=0,
        )
    return maximum_filter(population >= SEUIL_HABITANTS, size=2 * RAYON_HABITE + 1)


def surface_cellules(transform: Affine) -> np.ndarray:
    """Surface (km²) des cellules de chaque ligne de la tuile."""
    rayon = 6_371.0088
    latitudes = transform.f - (np.arange(TAILLE_TUILE) + 0.5) * PAS
    return (np.radians(PAS) * rayon) ** 2 * np.cos(np.radians(latitudes))


class Cumuls:
    """Sommes par code de wilaya pour une année."""

    def __init__(self) -> None:
        self.lumiere_habitee = np.zeros(256)
        self.lumiere_sans_habitants = np.zeros(256)
        self.surface_eclairee = np.zeros(256)
        self.surface_mesuree = np.zeros(256)
        self.surface_totale = np.zeros(256)


def cumuler(cumuls: Cumuls, radiance: np.ndarray, codes: np.ndarray, habite: np.ndarray, aires: np.ndarray) -> None:
    dans = codes > 0
    mesure = dans & np.isfinite(radiance)
    surface = np.broadcast_to(aires[:, None], radiance.shape)
    valeur = np.where(mesure, radiance, 0.0) * surface  # radiance × km²
    cumuls.surface_totale += np.bincount(codes[dans], weights=surface[dans], minlength=256)
    cumuls.surface_mesuree += np.bincount(codes[mesure], weights=surface[mesure], minlength=256)
    eclaire = mesure & (radiance >= SEUIL_ECLAIRE)
    cumuls.surface_eclairee += np.bincount(codes[eclaire], weights=surface[eclaire], minlength=256)
    h = mesure & habite
    cumuls.lumiere_habitee += np.bincount(codes[h], weights=valeur[h], minlength=256)
    hb = mesure & ~habite
    cumuls.lumiere_sans_habitants += np.bincount(codes[hb], weights=valeur[hb], minlength=256)


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--annees", default=None, help="ex. 2012-2025 (par défaut : toutes les années publiées)")
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie")
    arguments.add_argument("--garder", action="store_true", help="garder les tuiles téléchargées dans le cache")
    options = arguments.parse_args()
    if not jeton():
        sys.exit("Variable EARTHDATA_TOKEN absente : jeton Earthdata nécessaire pour le LAADS.")

    disponibles = [a for a in annees_disponibles() if a >= PREMIERE_ANNEE]
    if options.annees:
        debut, _, fin = options.annees.partition("-")
        disponibles = [a for a in disponibles if int(debut) <= a <= int(fin or debut)]
    if not disponibles:
        sys.exit("Aucune année disponible dans l'intervalle demandé.")
    print(f"Années : {disponibles[0]}–{disponibles[-1]}")
    verifier_jeton(disponibles[0])

    entites, noms = charger_wilayas(options.cache)
    population = charger_population(options.cache)
    ghsl = telecharger(URL_GHSL, options.cache / "ghsl-pop-2020-30ss.zip")
    formes = [(e["geometry"], int(e["properties"]["code"])) for e in entites]
    grilles = {}
    for h, v in TUILES:
        transform = transformation_tuile(h, v)
        codes = rasterize(formes, out_shape=(TAILLE_TUILE, TAILLE_TUILE), transform=transform, fill=0, dtype="uint8")
        if codes.any():
            grilles[(h, v)] = (codes, masque_habite(ghsl, transform), surface_cellules(transform))
    print(f"Tuiles utiles : {', '.join(f'h{h}v{v:02d}' for h, v in grilles)}")

    cumuls: dict[int, Cumuls] = {}
    structure: dict[str, object] = {}
    for annee in disponibles:
        noms_fichiers = fichiers_annee(annee)
        manquantes = [f"h{h}v{v:02d}" for h, v in grilles if (h, v) not in noms_fichiers]
        if manquantes:
            sys.exit(f"{annee} : tuiles absentes du LAADS ({', '.join(manquantes)}).")
        cumuls[annee] = Cumuls()
        for (h, v), (codes, habite, aires) in grilles.items():
            nom = noms_fichiers[(h, v)]
            chemin = telecharger(f"{URL_LAADS}/{annee}/001/{nom}", options.cache / "tuiles" / nom, avec_jeton=True)
            if not structure:
                with h5py.File(chemin, "r") as fichier:
                    jeu = chercher_jeu(fichier, COUCHE)
                    structure = {"jeu": jeu.name, "type": str(jeu.dtype), "attributs": {k: str(jeu.attrs[k]) for k in jeu.attrs}}
                print(f"Structure : {json.dumps(structure, ensure_ascii=False)}")
            cumuler(cumuls[annee], lire_radiance(chemin), codes, habite, aires)
            if not options.garder:
                chemin.unlink()
        total = float(sum(cumuls[annee].lumiere_habitee[c] for c in noms))
        print(f"{annee} : lumière des zones peuplées {total:,.0f} (nW·cm⁻²·sr⁻¹ × km²).")

    premiere = disponibles[0]
    lignes: list[dict] = []
    nationales: list[dict] = []
    for annee in disponibles:
        c = cumuls[annee]
        total_habite = float(sum(c.lumiere_habitee[k] for k in noms))
        total_hors = float(sum(c.lumiere_sans_habitants[k] for k in noms))
        eclairee = float(sum(c.surface_eclairee[k] for k in noms))
        surface = float(sum(c.surface_totale[k] for k in noms))
        habitants = sum(population.get((k, annee), 0) for k in noms)
        if total_habite <= 0:
            sys.exit(f"{annee} : aucune lumière mesurée, fichiers à vérifier.")
        nationales += [
            {"annee": annee, "indicateur": "Lumière des zones peuplées", "valeur": round(total_habite), "unite": "nW/cm²/sr × km²"},
            {"annee": annee, "indicateur": "Lumière des zones sans habitants (torchères, sites isolés)", "valeur": round(total_hors), "unite": "nW/cm²/sr × km²"},
            {"annee": annee, "indicateur": "Surface éclairée", "valeur": round(eclairee), "unite": "km²"},
            {"annee": annee, "indicateur": "Part du territoire éclairée", "valeur": round(100 * eclairee / surface, 2), "unite": "%"},
        ]
        if habitants:
            nationales.append({"annee": annee, "indicateur": "Lumière par habitant", "valeur": round(1000 * total_habite / habitants, 2), "unite": "pour 1 000 habitants"})
        for code in sorted(noms):
            habite = float(c.lumiere_habitee[code])
            base = float(cumuls[premiere].lumiere_habitee[code])
            habitants_w = population.get((code, annee))
            lignes.append(
                {
                    "code_wilaya": f"{code:02d}",
                    "wilaya": noms[code]["name_fr"],
                    "wilaya_ar": noms[code]["name_ar"],
                    "annee": annee,
                    "lumiere_zones_peuplees": round(habite),
                    f"indice_{premiere}_100": round(100 * habite / base, 1) if base > 0 else None,
                    "part_lumiere_nationale_pct": round(100 * habite / total_habite, 2),
                    "surface_eclairee_km2": round(float(c.surface_eclairee[code]), 1),
                    "part_eclairee_pct": round(100 * float(c.surface_eclairee[code]) / float(c.surface_totale[code]), 2) if c.surface_totale[code] else None,
                    "lumiere_par_1000_habitants": round(1000 * habite / habitants_w, 2) if habitants_w else None,
                    "lumiere_zones_sans_habitants": round(float(c.lumiere_sans_habitants[code])),
                    "part_surface_mesuree_pct": round(100 * float(c.surface_mesuree[code]) / float(c.surface_totale[code]), 1) if c.surface_totale[code] else None,
                }
            )

    options.sortie.mkdir(parents=True, exist_ok=True)
    for nom, donnees in (("lumieres-nuit-wilayas", lignes), ("lumieres-nuit-nationales", nationales)):
        (options.sortie / f"{nom}.json").write_text(json.dumps(donnees, ensure_ascii=False) + "\n", encoding="utf-8")
        with open(options.sortie / f"{nom}.csv", "w", newline="", encoding="utf-8") as fichier:
            ecrivain = csv.DictWriter(fichier, fieldnames=list(donnees[0]))
            ecrivain.writeheader()
            ecrivain.writerows(donnees)

    derniere = disponibles[-1]
    finale = [l for l in lignes if l["annee"] == derniere]
    progression = sorted((l for l in finale if l[f"indice_{premiere}_100"] is not None), key=lambda l: -l[f"indice_{premiere}_100"])
    national = {a: next(n["valeur"] for n in nationales if n["annee"] == a and n["indicateur"] == "Lumière des zones peuplées") for a in disponibles}
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "annees": disponibles,
        "nb_wilayas": len(noms),
        "tuiles": [f"h{h}v{v:02d}" for h, v in grilles],
        "structure_hdf5": structure,
        "lumiere_nationale": national,
        "evolution_pct": round(100 * (national[derniere] / national[premiere] - 1), 1),
        "premiere_wilaya": max(finale, key=lambda l: l["lumiere_zones_peuplees"])["wilaya"],
        "plus_forte_progression": [{"wilaya": l["wilaya"], "indice": l[f"indice_{premiere}_100"]} for l in progression[:5]],
        "avec_population": bool(population),
        "nb_lignes_wilayas": len(lignes),
        "nb_lignes_nationales": len(nationales),
    }
    (options.sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(rapport, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
