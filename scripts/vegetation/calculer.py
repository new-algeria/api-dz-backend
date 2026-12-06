"""
Végétation par wilaya et zone du Barrage vert, chaque mois depuis 2000, à partir de NASA MODIS MOD13C2
(indice de végétation NDVI mensuel du satellite Terra, grille de 0,05° ≈ 5 km, collection 6.1).

- NDVI : les fichiers HDF4 du LAADS DAAC de la NASA (≈ 95 Mo par mois) demandent un jeton Earthdata
  (variable EARTHDATA_TOKEN, jamais dans le dépôt). Chaque mois est téléchargé une seule fois : le robot n'en garde que
  le cadre de l'Algérie (cache/ndvi/AAAA-MM.npz, ≈ 300 Ko), puis supprime le fichier.
- Pluie : totaux annuels CHIRPS 2.0 (Climate Hazards Center, UCSB, domaine public), même grille de 0,05°.
- Zone du Barrage vert : la liste officielle de ses communes n'est pas publiée sous forme exploitable. Le robot
  reprend sa définition historique, la bande steppique comprise entre les isohyètes 200 et 300 mm (pluie annuelle
  moyenne CHIRPS 1991–2020), au nord du 31e parallèle, sans les îlots de moins de 500 km². C'est une approximation.

    python -m venv .venv && .venv/bin/pip install -r scripts/vegetation/requirements.txt
    EARTHDATA_TOKEN=… .venv/bin/python scripts/vegetation/calculer.py [--cache D] [--sortie D]

Écrit : vegetation-wilayas, vegetation-mensuelle-wilayas, vegetation-nationale (données « Végétation par wilaya ») ;
barrage-vert-annuel, barrage-vert-mensuel, barrage-vert-wilayas, zone-barrage-vert.geojson (données « Barrage vert ») ;
rapport.json.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import warnings
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path

import numpy as np
import rasterio
from affine import Affine
from rasterio.features import rasterize, shapes, sieve
from rasterio.windows import from_bounds

URL_API = "https://api.data-dz.com"
URL_LAADS = "https://ladsweb.modaps.eosdis.nasa.gov/archive/allData/61/MOD13C2"
URL_CHIRPS = "https://data.chc.ucsb.edu/products/CHIRPS/v2.0/global_annual/tifs"
AGENT = "data-dz-vegetation/1.0 (+https://github.com/new-algeria/api-dz-backend)"

# Cadre de l'Algérie sur la grille mondiale de 0,05° (bords alignés sur la grille).
PAS = 0.05
OUEST, EST, SUD, NORD = -9.0, 12.5, 18.5, 37.5
LARGEUR = round((EST - OUEST) / PAS)  # 430
HAUTEUR = round((NORD - SUD) / PAS)  # 380
TRANSFORM = Affine(PAS, 0, OUEST, 0, -PAS, NORD)
# MOD13C2 : 3600 × 7200 cellules, coin nord-ouest (−180°, 90°).
LIGNE_MODIS, COLONNE_MODIS = round((90 - NORD) / PAS), round((OUEST + 180) / PAS)

NDVI_FILL = -3000
NDVI_MIN, NDVI_MAX = -2000, 10000
FIABILITE_MAX = 1  # 0 = bonne, 1 = acceptable ; 2 = neige, 3 = nuages
SEUIL_VERT = 0.2  # NDVI moyen de l'année au-dessus duquel une cellule compte comme « végétalisée »
MOIS_MIN_CELLULE = 6  # mois valides nécessaires pour la moyenne annuelle d'une cellule
ISOHYETES = (200.0, 300.0)
NORMALE_PLUIE = (1991, 2020)
NORMALE_NDVI = (2001, 2020)
LATITUDE_MIN_ZONE = 31.0
CELLULES_MIN_ZONE = 20  # ≈ 500 km²
DOSSIER = Path(__file__).resolve().parent


# --- Réseau -------------------------------------------------------------------------------------------------------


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


def requete(url: str, avec_jeton: bool = False) -> urllib.request.Request:
    entetes = {"User-Agent": AGENT}
    if avec_jeton and jeton():
        entetes["Authorization"] = f"Bearer {jeton()}"
    return urllib.request.Request(url, headers=entetes)


def ouvrir_patient(demande: urllib.request.Request, delai: int, essais: int = 4):
    """Serveurs publics (CHIRPS, API data-dz) : nouvel essai après un délai dépassé, une coupure ou une erreur 5xx."""
    for essai in range(1, essais + 1):
        try:
            return urllib.request.urlopen(demande, timeout=delai)
        except urllib.error.HTTPError as erreur:
            if erreur.code < 500 or essai == essais:
                raise
            cause = f"HTTP {erreur.code}"
        except (urllib.error.URLError, TimeoutError, ConnectionError) as erreur:
            if essai == essais:
                raise
            cause = str(getattr(erreur, "reason", erreur))
        attente = 20 * essai
        print(f"{demande.full_url.split('?')[0]} : {cause}, nouvel essai dans {attente} s ({essai}/{essais - 1}).")
        time.sleep(attente)


def ouvrir(url: str, avec_jeton: bool = False, plage: str | None = None, delai: int = 600):
    demande = requete(url, avec_jeton)
    if plage:
        demande.add_header("Range", plage)
    if not avec_jeton:
        return ouvrir_patient(demande, delai)
    try:
        return OUVREUR_JETON.open(demande, timeout=delai)
    except urllib.error.HTTPError as erreur:
        if erreur.code in (301, 302, 303, 307, 308, 401, 403):
            destination = erreur.headers.get("Location", "")
            sys.exit(AIDE_JETON.format(cause=f"HTTP {erreur.code}" + (f" vers {destination.split('?')[0]}" if destination else "")))
        raise


def telecharger(url: str, destination: Path, avec_jeton: bool = False) -> Path:
    """Télécharge une fois (le fichier en cache est réutilisé), en passant par un fichier temporaire."""
    if destination.exists() and destination.stat().st_size > 0:
        return destination
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporaire = destination.with_suffix(destination.suffix + ".part")
    print(f"Téléchargement de {url}")
    with ouvrir(url, avec_jeton) as reponse:
        if avec_jeton and "html" in reponse.headers.get("Content-Type", ""):
            sys.exit(AIDE_JETON.format(cause="page HTML de connexion reçue"))
        with open(temporaire, "wb") as fichier:
            while bloc := reponse.read(1 << 20):
                fichier.write(bloc)
    temporaire.replace(destination)
    return destination


def lister(url: str) -> list[dict]:
    with ouvrir(f"{url}.json", delai=120) as reponse:
        return json.load(reponse)["content"]


def mois_du_jour(annee: int, jour: int) -> int:
    return (date(annee, 1, 1) + timedelta(days=jour - 1)).month


def mois_publies() -> dict[str, str]:
    """« AAAA-MM » → dossier LAADS « AAAA/JJJ » de chaque mois publié."""
    publies: dict[str, str] = {}
    for annee in sorted(int(e["name"]) for e in lister(URL_LAADS) if re.fullmatch(r"\d{4}", e["name"])):
        for element in lister(f"{URL_LAADS}/{annee}"):
            if re.fullmatch(r"\d{3}", element["name"]):
                publies[f"{annee}-{mois_du_jour(annee, int(element['name'])):02d}"] = f"{annee}/{element['name']}"
    return publies


def fichier_du_mois(dossier: str) -> str:
    noms = [e["name"] for e in lister(f"{URL_LAADS}/{dossier}") if e["name"].endswith(".hdf")]
    if len(noms) != 1:
        sys.exit(f"Dossier LAADS {dossier} : {len(noms)} fichiers HDF au lieu de 1.")
    return noms[0]


def verifier_jeton(dossier: str) -> None:
    """Lit les premiers octets d'un fichier avant les gros téléchargements : un jeton refusé s'arrête tout de suite."""
    with ouvrir(f"{URL_LAADS}/{dossier}/{fichier_du_mois(dossier)}", avec_jeton=True, plage="bytes=0-3") as reponse:
        debut = reponse.read(4)
    if debut != b"\x0e\x03\x13\x01":  # signature HDF4
        sys.exit(AIDE_JETON.format(cause="le fichier reçu n'est pas un HDF4"))
    print("Jeton Earthdata accepté par le LAADS.")


class Liens(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.liens: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.liens += [v for k, v in attrs if k == "href" and v]


def annees_chirps(cache: Path) -> list[int]:
    """Années publiées par CHIRPS. Serveur injoignable : années déjà découpées dans le cache (la plus récente peut
    alors manquer jusqu'au passage suivant, ce qui ne fausse rien)."""
    try:
        with ouvrir(f"{URL_CHIRPS}/", delai=120) as reponse:
            analyseur = Liens()
            analyseur.feed(reponse.read().decode("utf-8", "replace"))
        return sorted({int(m[1]) for lien in analyseur.liens if (m := re.search(r"chirps-v2\.0\.(\d{4})\.tif$", lien))})
    except (urllib.error.URLError, TimeoutError, ConnectionError) as erreur:
        en_cache = sorted(int(f.stem) for f in (cache / "chirps").glob("*.npz") if f.stem.isdigit())
        if not en_cache:
            raise
        print(f"CHIRPS injoignable ({getattr(erreur, 'reason', erreur)}) : années du cache seulement ({en_cache[0]}–{en_cache[-1]}).")
        return en_cache


# --- Lecture ------------------------------------------------------------------------------------------------------


def jeu_sds(fichier, *mots: str, sauf: str | None = None) -> str:
    """Nom du jeu de données HDF4 qui contient tous les mots (sans tenir compte de la casse)."""
    for nom in fichier.datasets():
        bas = nom.lower()
        if all(m in bas for m in mots) and not (sauf and sauf in bas):
            return nom
    sys.exit(f"Jeu {' '.join(mots)} introuvable dans le fichier MOD13C2 : {sorted(fichier.datasets())}")


def structure_hdf(chemin: Path) -> dict:
    from pyhdf.SD import SD, SDC

    fichier = SD(str(chemin), SDC.READ)
    try:
        return {nom: {"forme": list(infos[1]) if isinstance(infos[1], list) else infos[1], "type": infos[3]} for nom, infos in fichier.datasets().items()}
    finally:
        fichier.end()


def lire_ndvi(chemin: Path) -> np.ndarray:
    """NDVI (−0,2 à 1) du cadre de l'Algérie ; NaN pour les cellules sans donnée, enneigées ou nuageuses."""
    from pyhdf.SD import SD, SDC

    fichier = SD(str(chemin), SDC.READ)
    try:
        nom_ndvi = jeu_sds(fichier, "ndvi", sauf="reliability")
        nom_fiabilite = jeu_sds(fichier, "reliability")
        jeu = fichier.select(nom_ndvi)
        forme = jeu.info()[2]
        if list(forme) != [3600, 7200]:
            sys.exit(f"Grille MOD13C2 inattendue : {forme} au lieu de [3600, 7200].")
        brut = np.asarray(jeu[LIGNE_MODIS : LIGNE_MODIS + HAUTEUR, COLONNE_MODIS : COLONNE_MODIS + LARGEUR], dtype=np.float64)
        echelle = float(jeu.attributes().get("scale_factor", 10000.0)) or 10000.0
        fiabilite = np.asarray(fichier.select(nom_fiabilite)[LIGNE_MODIS : LIGNE_MODIS + HAUTEUR, COLONNE_MODIS : COLONNE_MODIS + LARGEUR])
    finally:
        fichier.end()
    # MODIS range le NDVI multiplié par 10 000 (« scale_factor » = 10000 : on divise).
    ndvi = brut / (echelle if echelle > 1 else 1 / echelle)
    invalide = (brut == NDVI_FILL) | (brut < NDVI_MIN) | (brut > NDVI_MAX) | (fiabilite < 0) | (fiabilite > FIABILITE_MAX)
    ndvi[invalide] = np.nan
    return ndvi


def lire_chirps(chemin: Path) -> np.ndarray:
    """Pluie annuelle (mm) du cadre de l'Algérie ; NaN hors données."""
    with rasterio.open(chemin) as source:
        if abs(source.res[0] - PAS) > 1e-6 or abs(source.res[1] - PAS) > 1e-6:
            sys.exit(f"Résolution CHIRPS inattendue : {source.res}.")
        fenetre = from_bounds(OUEST, SUD, EST, NORD, source.transform).round_offsets().round_lengths()
        pluie = source.read(1, window=fenetre, boundless=True, fill_value=-9999).astype(np.float64)
    if pluie.shape != (HAUTEUR, LARGEUR):
        sys.exit(f"Cadre CHIRPS inattendu : {pluie.shape}.")
    pluie[(pluie < 0) | (pluie > 10_000)] = np.nan
    return pluie


# --- Calculs ------------------------------------------------------------------------------------------------------


def surface_cellules() -> np.ndarray:
    """Surface (km²) de chaque cellule du cadre (elle diminue avec la latitude)."""
    rayon = 6_371.0088
    latitudes = NORD - (np.arange(HAUTEUR) + 0.5) * PAS
    ligne = (np.radians(PAS) * rayon) ** 2 * np.cos(np.radians(latitudes))
    return np.repeat(ligne[:, None], LARGEUR, axis=1)


def latitudes_cellules() -> np.ndarray:
    return np.repeat((NORD - (np.arange(HAUTEUR) + 0.5) * PAS)[:, None], LARGEUR, axis=1)


def zone_barrage_vert(pluie_normale: np.ndarray, codes: np.ndarray) -> np.ndarray:
    """Bande steppique entre les isohyètes 200 et 300 mm, en Algérie, au nord de 31°, sans les petits îlots."""
    bas, haut = ISOHYETES
    bande = (pluie_normale >= bas) & (pluie_normale <= haut) & (codes > 0) & (latitudes_cellules() >= LATITUDE_MIN_ZONE)
    if not bande.any():
        return bande
    nettoyee = sieve(bande.astype(np.uint8), size=CELLULES_MIN_ZONE, connectivity=8)
    return (nettoyee == 1) & (codes > 0)


def moyenne_ponderee(valeurs: np.ndarray, aires: np.ndarray, masque: np.ndarray) -> tuple[float | None, float]:
    """Moyenne pondérée par la surface sur le masque, et part de la surface du masque qui a une valeur."""
    valide = masque & np.isfinite(valeurs)
    total = aires[masque].sum()
    if total <= 0 or not valide.any():
        return None, 0.0
    return float((valeurs[valide] * aires[valide]).sum() / aires[valide].sum()), float(aires[valide].sum() / total)


def par_code(valeurs: np.ndarray, aires: np.ndarray, codes: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Moyenne pondérée par code de wilaya (NaN sans valeur) et part de la surface mesurée."""
    valide = np.isfinite(valeurs) & (codes > 0)
    poids = np.where(valide, aires, 0.0)
    somme = np.bincount(codes.ravel(), weights=(np.where(valide, valeurs, 0.0) * poids).ravel(), minlength=70)
    surface_valide = np.bincount(codes.ravel(), weights=poids.ravel(), minlength=70)
    surface = np.bincount(codes.ravel(), weights=np.where(codes > 0, aires, 0.0).ravel(), minlength=70)
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(surface_valide > 0, somme / surface_valide, np.nan), np.where(surface > 0, surface_valide / surface, 0.0)


def moyenne_annuelle(mois: list[np.ndarray]) -> np.ndarray:
    """NDVI moyen de l'année par cellule (NaN si moins de MOIS_MIN_CELLULE mois valides)."""
    pile = np.stack(mois)
    nombre = np.isfinite(pile).sum(axis=0)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        moyenne = np.nanmean(pile, axis=0)
    moyenne[nombre < MOIS_MIN_CELLULE] = np.nan
    return moyenne


def arrondi(valeur: float | None, decimales: int) -> float | int | None:
    if valeur is None or not np.isfinite(valeur):
        return None
    return int(round(valeur)) if decimales == 0 else round(float(valeur), decimales)


def ecart_pct(valeur: float | None, normale: float | None) -> float | None:
    if valeur is None or normale is None or not np.isfinite(valeur) or not np.isfinite(normale) or normale <= 0:
        return None
    return (valeur - normale) / normale * 100


def polygones_zone(zone: np.ndarray) -> dict:
    """Contour de la zone (MultiPolygon), coordonnées arrondies à 0,001°."""
    def arrondir(anneau):
        return [[round(x, 3), round(y, 3)] for x, y in anneau]

    polygones = [[arrondir(a) for a in geometrie["coordinates"]] for geometrie, valeur in shapes(zone.astype(np.uint8), mask=zone, transform=TRANSFORM) if valeur == 1]
    return {"type": "MultiPolygon", "coordinates": polygones}


# --- Fichiers -----------------------------------------------------------------------------------------------------


def charger_wilayas(cache: Path) -> tuple[list[dict], dict[int, dict]]:
    base = f"{URL_API}/v1/datasets/divisions-administratives/download"
    contours = telecharger(f"{base}?format=geojson&file=wilaya-boundaries&inline=1", cache / "wilaya-boundaries.geojson")
    noms = telecharger(f"{base}?format=json&file=wilayas&inline=1", cache / "wilayas.json")
    entites = json.loads(contours.read_text(encoding="utf-8"))["features"]
    par_code_ = {int(w["code"]): w for w in json.loads(noms.read_text(encoding="utf-8"))["wilayas"]}
    if sorted(int(e["properties"]["code"]) for e in entites) != sorted(par_code_) or len(par_code_) != 69:
        sys.exit("Contours et noms des wilayas ne correspondent pas.")
    return entites, par_code_


def ecrire(sortie: Path, nom: str, lignes: list[dict]) -> None:
    sortie.mkdir(parents=True, exist_ok=True)
    (sortie / f"{nom}.json").write_text(json.dumps(lignes, ensure_ascii=False) + "\n", encoding="utf-8")
    with open(sortie / f"{nom}.csv", "w", newline="", encoding="utf-8") as fichier:
        ecrivain = csv.DictWriter(fichier, fieldnames=list(lignes[0]))
        ecrivain.writeheader()
        ecrivain.writerows(lignes)


def ndvi_du_mois(cle: str, dossier: str, cache: Path, structure: dict) -> np.ndarray:
    """NDVI du mois depuis le cache, sinon téléchargé, découpé, mis en cache, puis supprimé."""
    fichier_cache = cache / "ndvi" / f"{cle}.npz"
    if fichier_cache.exists():
        return np.load(fichier_cache)["ndvi"].astype(np.float64)
    nom = fichier_du_mois(dossier)
    chemin = telecharger(f"{URL_LAADS}/{dossier}/{nom}", cache / "hdf" / nom, avec_jeton=True)
    if not structure:
        structure.update(structure_hdf(chemin))
        print("Structure HDF4 :", json.dumps(structure, ensure_ascii=False))
    ndvi = lire_ndvi(chemin)
    fichier_cache.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(fichier_cache, ndvi=ndvi.astype(np.float32))
    chemin.unlink()
    return ndvi


def pluie_de_l_annee(annee: int, cache: Path) -> np.ndarray:
    fichier_cache = cache / "chirps" / f"{annee}.npz"
    if fichier_cache.exists():
        return np.load(fichier_cache)["pluie"].astype(np.float64)
    nom = f"chirps-v2.0.{annee}.tif"
    chemin = telecharger(f"{URL_CHIRPS}/{nom}", cache / "tif" / nom)
    pluie = lire_chirps(chemin)
    fichier_cache.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(fichier_cache, pluie=pluie.astype(np.float32))
    chemin.unlink()
    return pluie


# --- Programme ----------------------------------------------------------------------------------------------------


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie")
    options = arguments.parse_args()
    cache, sortie = options.cache, options.sortie

    publies = mois_publies()
    if not publies:
        sys.exit("Aucun mois MOD13C2 publié.")
    a_telecharger = [cle for cle in publies if not (cache / "ndvi" / f"{cle}.npz").exists()]
    print(f"Mois publiés : {min(publies)} → {max(publies)} ({len(publies)}), dont {len(a_telecharger)} à télécharger.")
    if a_telecharger:
        if not jeton():
            sys.exit("Variable EARTHDATA_TOKEN absente : jeton Earthdata nécessaire pour le LAADS.")
        verifier_jeton(publies[a_telecharger[0]])

    entites, noms = charger_wilayas(cache)
    codes = rasterize([(e["geometry"], int(e["properties"]["code"])) for e in entites], out_shape=(HAUTEUR, LARGEUR), transform=TRANSFORM, fill=0, dtype="uint8")
    if sorted(set(np.unique(codes)) - {0}) != sorted(noms):
        sys.exit("Certaines wilayas n'ont aucune cellule dans le cadre.")
    aires = surface_cellules()
    algerie = codes > 0
    surfaces_wilayas = np.bincount(codes.ravel(), weights=np.where(algerie, aires, 0.0).ravel(), minlength=70)

    # Pluie : normale 1991–2020 (zone du Barrage vert) et totaux annuels.
    annees_pluie = [a for a in annees_chirps(cache) if a >= NORMALE_PLUIE[0]]
    normale = [a for a in annees_pluie if NORMALE_PLUIE[0] <= a <= NORMALE_PLUIE[1]]
    if len(normale) < 25:
        sys.exit(f"Normale de pluie incomplète : {len(normale)} années CHIRPS entre {NORMALE_PLUIE[0]} et {NORMALE_PLUIE[1]}.")
    pluies = {a: pluie_de_l_annee(a, cache) for a in annees_pluie}
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        pluie_normale = np.nanmean(np.stack([pluies[a] for a in normale]), axis=0)
    zone = zone_barrage_vert(pluie_normale, codes)
    surface_zone = float(aires[zone].sum())
    if surface_zone < 10_000:
        sys.exit(f"Zone du Barrage vert anormalement petite : {surface_zone:.0f} km².")
    print(f"Zone du Barrage vert (isohyètes {ISOHYETES[0]:.0f}–{ISOHYETES[1]:.0f} mm) : {surface_zone:,.0f} km².")

    # NDVI mois par mois.
    structure: dict = {}
    mensuel_wilayas: list[dict] = []
    mensuel_zone: list[dict] = []
    par_annee: dict[int, dict[int, np.ndarray]] = {}
    moyennes_mensuelles: dict[str, np.ndarray] = {}
    for cle in sorted(publies):
        ndvi = ndvi_du_mois(cle, publies[cle], cache, structure)
        annee, mois = int(cle[:4]), int(cle[5:])
        par_annee.setdefault(annee, {})[mois] = ndvi
        moyennes, mesurees = par_code(ndvi, aires, codes)
        moyennes_mensuelles[cle] = moyennes
        for code in sorted(noms):
            mensuel_wilayas.append({"code_wilaya": f"{code:02d}", "wilaya": noms[code]["name_fr"], "date": cle, "ndvi": arrondi(moyennes[code], 3)})
        valeur_zone, _ = moyenne_ponderee(ndvi, aires, zone)
        mensuel_zone.append({"date": cle, "ndvi": arrondi(valeur_zone, 3)})

    annees = sorted(a for a, m in par_annee.items() if len(m) == 12)
    if len(annees) < 5:
        sys.exit(f"Trop peu d'années complètes : {annees}.")

    # Années complètes : moyenne de l'année par cellule, puis par wilaya, zone et pays.
    lignes_wilayas: list[dict] = []
    nationale: dict[int, dict[str, float | None]] = {}
    zone_annuelle: dict[int, dict[str, float | None]] = {}
    ndvi_wilayas: dict[int, np.ndarray] = {}
    ndvi_zone_par_wilaya: dict[int, np.ndarray] = {}
    for annee in annees:
        cellules = moyenne_annuelle([par_annee[annee][m] for m in range(1, 13)])
        moyennes, mesurees = par_code(cellules, aires, codes)
        ndvi_wilayas[annee] = moyennes
        ndvi_zone_par_wilaya[annee], _ = par_code(cellules, aires, np.where(zone, codes, 0))
        vert = np.isfinite(cellules) & (cellules >= SEUIL_VERT)
        surface_verte = np.bincount(codes.ravel(), weights=np.where(vert & algerie, aires, 0.0).ravel(), minlength=70)
        mensuelles = np.stack([moyennes_mensuelles[f"{annee}-{m:02d}"] for m in range(1, 13)])
        pluie = pluies.get(annee)
        pluie_wilayas = par_code(pluie, aires, codes)[0] if pluie is not None else np.full(70, np.nan)
        for code in sorted(noms):
            serie = mensuelles[:, code]
            pic = int(np.nanargmax(serie)) if np.isfinite(serie).any() else None
            lignes_wilayas.append({
                "code_wilaya": f"{code:02d}",
                "wilaya": noms[code]["name_fr"],
                "wilaya_ar": noms[code].get("name_ar"),
                "annee": annee,
                "ndvi_moyen": arrondi(moyennes[code], 3),
                "ndvi_pic": arrondi(serie[pic], 3) if pic is not None else None,
                "mois_le_plus_vert": pic + 1 if pic is not None else None,
                "ecart_normale_pct": None,
                "surface_vegetalisee_km2": arrondi(surface_verte[code], 0),
                "part_vegetalisee_pct": arrondi(100 * surface_verte[code] / surfaces_wilayas[code], 1),
                "pluie_annuelle_mm": arrondi(pluie_wilayas[code], 0),
                "part_surface_mesuree_pct": arrondi(100 * mesurees[code], 1),
            })
        ndvi_pays, _ = moyenne_ponderee(cellules, aires, algerie)
        nationale[annee] = {
            "ndvi": ndvi_pays,
            "surface_verte": float(aires[vert & algerie].sum()),
            "pluie": moyenne_ponderee(pluie, aires, algerie)[0] if pluie is not None else None,
        }
        ndvi_z, _ = moyenne_ponderee(cellules, aires, zone)
        zone_annuelle[annee] = {
            "ndvi": ndvi_z,
            "surface_verte": float(aires[vert & zone].sum()),
            "pluie": moyenne_ponderee(pluie, aires, zone)[0] if pluie is not None else None,
        }

    # Écart à la normale 2001–2020 (si au moins 15 années de la normale sont complètes).
    annees_normale = [a for a in annees if NORMALE_NDVI[0] <= a <= NORMALE_NDVI[1]]
    normale_ok = len(annees_normale) >= 15
    warnings.simplefilter("ignore", RuntimeWarning)  # moyennes de séries vides : NaN voulu
    normales_wilayas = np.nanmean(np.stack([ndvi_wilayas[a] for a in annees_normale]), axis=0) if normale_ok else np.full(70, np.nan)
    for ligne in lignes_wilayas:
        ligne["ecart_normale_pct"] = arrondi(ecart_pct(ligne["ndvi_moyen"], normales_wilayas[int(ligne["code_wilaya"])]), 1)
    normale_zone = float(np.mean([zone_annuelle[a]["ndvi"] for a in annees_normale])) if normale_ok else None
    normale_pays = float(np.mean([nationale[a]["ndvi"] for a in annees_normale])) if normale_ok else None

    lignes_nationales: list[dict] = []
    for annee in annees:
        valeurs = nationale[annee]
        lignes_nationales += [
            {"annee": annee, "indicateur": "Verdure moyenne (NDVI)", "valeur": arrondi(valeurs["ndvi"], 3), "unite": "NDVI"},
            {"annee": annee, "indicateur": "Surface végétalisée", "valeur": arrondi(valeurs["surface_verte"], 0), "unite": "km²"},
            {"annee": annee, "indicateur": "Écart de verdure à la normale 2001–2020", "valeur": arrondi(ecart_pct(valeurs["ndvi"], normale_pays), 1), "unite": "%"},
            {"annee": annee, "indicateur": "Pluie annuelle", "valeur": arrondi(valeurs["pluie"], 0), "unite": "mm"},
        ]
    lignes_zone: list[dict] = []
    for annee in annees:
        valeurs = zone_annuelle[annee]
        lignes_zone += [
            {"annee": annee, "indicateur": "Verdure moyenne (NDVI)", "valeur": arrondi(valeurs["ndvi"], 3), "unite": "NDVI"},
            {"annee": annee, "indicateur": "Surface végétalisée", "valeur": arrondi(valeurs["surface_verte"], 0), "unite": "km²"},
            {"annee": annee, "indicateur": "Écart de verdure à la normale 2001–2020", "valeur": arrondi(ecart_pct(valeurs["ndvi"], normale_zone), 1), "unite": "%"},
            {"annee": annee, "indicateur": "Pluie annuelle", "valeur": arrondi(valeurs["pluie"], 0), "unite": "mm"},
        ]

    derniere = annees[-1]
    surfaces_zone = np.bincount(codes.ravel(), weights=np.where(zone, aires, 0.0).ravel(), minlength=70)
    normales_zone_wilayas = np.nanmean(np.stack([ndvi_zone_par_wilaya[a] for a in annees_normale]), axis=0) if normale_ok else np.full(70, np.nan)
    lignes_zone_wilayas = [
        {
            "code_wilaya": f"{code:02d}",
            "wilaya": noms[code]["name_fr"],
            "wilaya_ar": noms[code].get("name_ar"),
            "surface_zone_km2": arrondi(surfaces_zone[code], 0),
            "part_wilaya_dans_zone_pct": arrondi(100 * surfaces_zone[code] / surfaces_wilayas[code], 1),
            "part_de_la_zone_pct": arrondi(100 * surfaces_zone[code] / surface_zone, 1),
            "ndvi_zone_normale": arrondi(normales_zone_wilayas[code], 3),
            f"ndvi_zone_{derniere}": arrondi(ndvi_zone_par_wilaya[derniere][code], 3),
        }
        for code in sorted(noms, key=lambda c: -surfaces_zone[c])
        if surfaces_zone[code] >= 1
    ]
    geojson = {
        "type": "FeatureCollection",
        "features": [{
            "type": "Feature",
            "properties": {
                "nom": "Zone du Barrage vert (approximation)",
                "resume": f"Bande steppique entre {ISOHYETES[0]:.0f} et {ISOHYETES[1]:.0f} mm de pluie par an (normale 1991–2020) · {surface_zone:,.0f} km²".replace(",", " "),
                "nom_ar": "منطقة السد الأخضر (تقريبية)",
                "surface_km2": arrondi(surface_zone, 0),
            },
            "geometry": polygones_zone(zone),
        }],
    }

    ecrire(sortie, "vegetation-wilayas", lignes_wilayas)
    ecrire(sortie, "vegetation-mensuelle-wilayas", mensuel_wilayas)
    ecrire(sortie, "vegetation-nationale", lignes_nationales)
    ecrire(sortie, "barrage-vert-annuel", lignes_zone)
    ecrire(sortie, "barrage-vert-mensuel", mensuel_zone)
    ecrire(sortie, "barrage-vert-wilayas", lignes_zone_wilayas)
    (sortie / "zone-barrage-vert.geojson").write_text(json.dumps(geojson, ensure_ascii=False) + "\n", encoding="utf-8")

    # Repères pour les textes de la fiche : 5 premières années complètes contre les 5 dernières.
    debut_, fin_ = annees[:5], annees[-5:]
    def evolution(serie: dict[int, float | None]) -> float | None:
        a = [serie[x] for x in debut_ if serie[x] is not None]
        b = [serie[x] for x in fin_ if serie[x] is not None]
        return arrondi(ecart_pct(float(np.mean(b)), float(np.mean(a))), 1) if a and b else None

    vertes = sorted(noms, key=lambda c: -np.nan_to_num(ndvi_wilayas[derniere][c], nan=-1))
    progressions = []
    for code in noms:
        a = np.nanmean([ndvi_wilayas[x][code] for x in debut_])
        b = np.nanmean([ndvi_wilayas[x][code] for x in fin_])
        if np.isfinite(a) and np.isfinite(b) and a > 0:
            progressions.append((code, (b - a) / a * 100))
    progressions.sort(key=lambda p: -p[1])
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "annees": annees,
        "premier_mois": min(publies),
        "dernier_mois": max(publies),
        "nb_wilayas": len(noms),
        "annees_pluie": [a for a in annees if pluies.get(a) is not None],
        "isohyetes": list(ISOHYETES),
        "seuil_vert": SEUIL_VERT,
        "ndvi_national": {str(a): arrondi(nationale[a]["ndvi"], 3) for a in annees},
        "ndvi_zone": {str(a): arrondi(zone_annuelle[a]["ndvi"], 3) for a in annees},
        "pluie_zone": {str(a): arrondi(zone_annuelle[a]["pluie"], 0) for a in annees},
        "surface_verte_zone": {str(a): arrondi(zone_annuelle[a]["surface_verte"], 0) for a in annees},
        "evolution_nationale_pct": evolution({a: nationale[a]["ndvi"] for a in annees}),
        "evolution_zone_pct": evolution({a: zone_annuelle[a]["ndvi"] for a in annees}),
        "evolution_pluie_zone_pct": evolution({a: zone_annuelle[a]["pluie"] for a in annees}),
        "periodes_comparees": [[debut_[0], debut_[-1]], [fin_[0], fin_[-1]]],
        "surface_zone_km2": arrondi(surface_zone, 0),
        "wilayas_zone": [{"wilaya": l["wilaya"], "surface_km2": l["surface_zone_km2"], "part_de_la_zone_pct": l["part_de_la_zone_pct"]} for l in lignes_zone_wilayas],
        "wilayas_les_plus_vertes": [{"wilaya": noms[c]["name_fr"], "ndvi": arrondi(ndvi_wilayas[derniere][c], 3)} for c in vertes[:5]],
        "plus_fortes_progressions": [{"wilaya": noms[c]["name_fr"], "evolution_pct": arrondi(p, 1)} for c, p in progressions[:5]],
        "nb_lignes": {
            "vegetation-wilayas": len(lignes_wilayas),
            "vegetation-mensuelle-wilayas": len(mensuel_wilayas),
            "vegetation-nationale": len(lignes_nationales),
            "barrage-vert-annuel": len(lignes_zone),
            "barrage-vert-mensuel": len(mensuel_zone),
            "barrage-vert-wilayas": len(lignes_zone_wilayas),
        },
        "structure_hdf4": structure,
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in rapport.items() if k != "structure_hdf4"}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
