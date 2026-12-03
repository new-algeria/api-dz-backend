"""
Surface en eau des grands lacs de barrage d'Algérie, mois par mois depuis 2017, d'après les images Sentinel-2 L2A
(Copernicus, ESA), lues sans compte dans les COG publics d'AWS (Registry of Open Data, bucket `sentinel-cogs`).

Pour chaque barrage (`BARRAGES`, coordonnées du barrage tirées de Wikidata, CC0) :
1. Cadre fixe en UTM autour du barrage, calé sur la grille de 20 m des tuiles Sentinel-2. Un lac à cheval sur deux tuiles
   (Taksebt) est assemblé à partir des tuiles d'un même passage du satellite.
2. Contour du lac : sur une scène claire de printemps (mars à mai, eau au plus haut) de chaque année, plus grand plan
   d'eau qui touche le barrage (à moins de 2 km) ; réunion de ces plans d'eau, élargie de 3 pixels.
3. Chaque mois : médiane de 3 scènes au plus où le lac est entièrement visible (≥ 98 % de pixels valides d'après la
   classification de scène SCL : ni nuage, ni ombre, ni cirrus).
   Eau = vert (B03) > infrarouge moyen (B11), c'est-à-dire MNDWI > 0, ou classe « eau » du SCL (eau trouble de l'été).
4. Mois aberrant : chute isolée sous 75 % de ses deux voisins, eux-mêmes proches (à 15 % près). Il reste dans le fichier
   détaillé, signalé, mais n'est pas publié dans la série principale.

On mesure une surface en eau (km²), pas un volume ni un taux de remplissage : la courbe hauteur–volume de chaque
barrage n'est pas publiée.

    python -m venv .venv && .venv/bin/pip install -r scripts/barrages/requirements.txt
    .venv/bin/python scripts/barrages/calculer.py [--barrages taksebt,keddara] [--debut 2017-01] [--sortie DOSSIER]

Écrit dans le dossier de sortie (par défaut scripts/barrages/sortie/, ignoré par git) :
  - surface-eau-barrages.json et .csv : série principale en format long (date, barrage, valeur en km²) ;
  - mesures-detaillees.json et .csv : tous les mois mesurés, avec les dates des images et les mois aberrants ;
  - barrages.geojson : un point par barrage, dernière surface et maximum observé ;
  - rapport.json : barrages, période, nombre de mois, contrôles.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import os
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from pathlib import Path

import numpy as np

os.environ.setdefault("AWS_NO_SIGN_REQUEST", "YES")
os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("CPL_VSIL_CURL_ALLOWED_EXTENSIONS", ".tif")
os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "4")
os.environ.setdefault("GDAL_HTTP_RETRY_DELAY", "2")

import rasterio  # noqa: E402 (les variables GDAL doivent être posées avant)
from rasterio.enums import Resampling  # noqa: E402
from rasterio.warp import transform as transformer  # noqa: E402
from rasterio.windows import Window  # noqa: E402
from scipy import ndimage  # noqa: E402

URL_API = "https://api.data-dz.com"
BUCKET = "https://sentinel-cogs.s3.us-west-2.amazonaws.com"
PREFIXE = "sentinel-s2-l2a-cogs"
AGENT = "data-dz-barrages/1.0 (+https://github.com/new-algeria/api-dz-backend)"
DOSSIER = Path(__file__).resolve().parent

RES = 20  # mètres (bandes B11 et SCL)
PIXEL_KM2 = RES * RES / 1e6
# SCL : 0 vide, 1 saturé, 3 ombre de nuage, 8 / 9 nuages, 10 cirrus → pixels invalides. 6 = eau.
SCL_INVALIDES = np.array([0, 1, 3, 8, 9, 10])
SCL_EAU = 6
VALIDE_SCENE_CLAIRE = 0.97  # part de pixels valides sur tout le cadre (contour du lac)
VALIDE_LAC = 0.98  # part de pixels valides sur le lac (mesure du mois)
IMAGES_PAR_MOIS = 3
RAYON_BARRAGE_M = 2_000  # le lac doit toucher ce disque autour du point du barrage
DILATATION = 3
PREMIER_MOIS = (2017, 1)  # Sentinel-2 L2A complet sur l'Algérie à partir de 2017
MOIS_PRINTEMPS = (4, 3, 5)

# Coordonnées : barrage (ouvrage) d'après Wikidata (CC0). `demi` = demi-largeur du cadre en degrés (lon, lat) ;
# `centre` = centre du cadre s'il n'est pas le barrage (lac très allongé).
BARRAGES: dict[str, dict] = {
    "beni-haroun": dict(nom="Beni Haroun", nom_ar="سد بني هارون", wikidata="Q612775", lon=6.275, lat=36.56666667,
                        demi=(0.32, 0.20), centre=(6.27, 36.53)),
    "taksebt": dict(nom="Taksebt", nom_ar="سد تاقسبت", wikidata="Q3514373", lon=4.121111111, lat=36.672777777),
    "koudiat-acerdoune": dict(nom="Koudiat Acerdoune", nom_ar="سد كدية أسردون", wikidata="Q3199240", lon=3.59194444, lat=36.48833333,
                              demi=(0.16, 0.11), centre=(3.56, 36.47)),
    "keddara": dict(nom="Keddara", nom_ar="سد قدارة", wikidata="Q6382555", lon=3.41611111, lat=36.65055556),
    "ghrib": dict(nom="Ghrib", nom_ar="سد غريب", wikidata="Q20743135", lon=2.561, lat=36.163),
    "gargar": dict(nom="Gargar", nom_ar="سد قرقار", wikidata="Q23837409", lon=0.9875, lat=35.931111111),
    "beni-bahdel": dict(nom="Beni Bahdel", nom_ar="سد بني بهدل", wikidata="Q134362251", lon=-1.500718283, lat=34.697757819),
    "tichy-haf": dict(nom="Tichy-Haf", nom_ar="سد تيشي حاف", wikidata="Q3528156", lon=4.690472222, lat=36.420133333),
    "tilesdit": dict(nom="Tilesdit", nom_ar="سد تيليسديت", wikidata="Q3528420", lon=4.054166666, lat=36.352777777),
    "sidi-yakoub": dict(nom="Sidi Yakoub", nom_ar="سد سيدي يعقوب", wikidata="Q123529437", lon=1.313138888, lat=35.976361111),
    "bouroumi": dict(nom="Bouroumi", nom_ar="سد بورومي", wikidata="Q20127479", lon=2.556666666, lat=36.356666666),
}
DEMI_DEFAUT = (0.15, 0.11)

LETTRES_BANDE = "CDEFGHJKLMNPQRSTUVWX"
LETTRES_COLONNE = ("ABCDEFGH", "JKLMNPQR", "STUVWXYZ")
LETTRES_LIGNE = "ABCDEFGHJKLMNPQRSTUV"


# ---------------------------------------------------------------------------------------------
# Géométrie : zone UTM, tuiles MGRS, cadre
# ---------------------------------------------------------------------------------------------

def zone_utm(lon: float) -> int:
    return int((lon + 180) // 6) + 1


def tuile_mgrs(zone: int, lat: float, est: float, nord: float) -> tuple[str, str, str]:
    """Tuile Sentinel-2 (zone, bande de latitude, carré de 100 km) d'un point en coordonnées UTM de sa zone."""
    bande = LETTRES_BANDE[int((lat + 80) // 8)]
    colonne = LETTRES_COLONNE[(zone - 1) % 3][int(est // 100_000) - 1]
    ligne = LETTRES_LIGNE[(int(nord // 100_000) + (5 if zone % 2 == 0 else 0)) % 20]
    return str(zone), bande, colonne + ligne


def cadre(barrage: dict) -> dict:
    """Grille fixe (UTM, 20 m) autour du barrage, et tuiles Sentinel-2 qui la recouvrent."""
    zone = zone_utm(barrage["lon"])
    crs = f"EPSG:326{zone:02d}"
    lon_c, lat_c = barrage.get("centre", (barrage["lon"], barrage["lat"]))
    dx, dy = barrage.get("demi", DEMI_DEFAUT)
    lons = [lon_c - dx, lon_c + dx, lon_c - dx, lon_c + dx]
    lats = [lat_c - dy, lat_c - dy, lat_c + dy, lat_c + dy]
    xs, ys = transformer("EPSG:4326", crs, lons, lats)
    xmin, xmax = math.floor(min(xs) / RES) * RES, math.ceil(max(xs) / RES) * RES
    ymin, ymax = math.floor(min(ys) / RES) * RES, math.ceil(max(ys) / RES) * RES
    (bx,), (by,) = transformer("EPSG:4326", crs, [barrage["lon"]], [barrage["lat"]])
    tuiles = sorted({tuile_mgrs(zone, lat, x, y) for lat, x, y in zip(lats, [xmin, xmax, xmin, xmax], [ymin, ymin, ymax, ymax])}
                    | {tuile_mgrs(zone, barrage["lat"], bx, by)})
    largeur, hauteur = int((xmax - xmin) / RES), int((ymax - ymin) / RES)
    colonne_b, ligne_b = (bx - xmin) / RES, (ymax - by) / RES
    yy, xx = np.ogrid[:hauteur, :largeur]
    disque = (xx - colonne_b) ** 2 + (yy - ligne_b) ** 2 <= (RAYON_BARRAGE_M / RES) ** 2
    return dict(crs=crs, xmin=xmin, ymax=ymax, largeur=largeur, hauteur=hauteur, tuiles=tuiles, disque=disque)


def fenetre(src, g: dict) -> Window:
    """Fenêtre du cadre dans une bande (20 m ou 10 m : même emprise, taille proportionnelle)."""
    pas = src.transform.a
    facteur = RES / pas
    return Window((g["xmin"] - src.transform.c) / pas, (src.transform.f - g["ymax"]) / pas, g["largeur"] * facteur, g["hauteur"] * facteur)


# ---------------------------------------------------------------------------------------------
# Lecture des scènes
# ---------------------------------------------------------------------------------------------

def lister(prefixe: str) -> list[str]:
    """Sous-dossiers d'un préfixe du bucket public (ListObjectsV2, sans clé)."""
    dossiers: list[str] = []
    jeton = None
    ns = {"s": "http://s3.amazonaws.com/doc/2006-03-01/"}
    while True:
        url = f"{BUCKET}/?list-type=2&delimiter=/&prefix={urllib.parse.quote(prefixe)}"
        if jeton:
            url += f"&continuation-token={urllib.parse.quote(jeton)}"
        for essai in range(4):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=60) as reponse:
                    racine = ET.fromstring(reponse.read())
                break
            except OSError:
                if essai == 3:
                    raise
        dossiers += [e.text for e in racine.findall("s:CommonPrefixes/s:Prefix", ns)]
        if racine.findtext("s:IsTruncated", namespaces=ns) != "true":
            return dossiers
        jeton = racine.findtext("s:NextContinuationToken", namespaces=ns)


def cle_passage(dossier: str) -> tuple[str, str] | None:
    """(date, satellite) d'une scène : S2A_31SEA_20230608_0_L2A → ("20230608", "S2A")."""
    m = re.search(r"(S2[ABC])_\w+?_(\d{8})_\d+_L2A", dossier)
    return (m.group(2), m.group(1)) if m else None


def passages_du_mois(g: dict, annee: int, mois: int) -> list[list[str]]:
    """Scènes du mois regroupées par passage du satellite (une scène par tuile), dans l'ordre des dates."""
    groupes: dict[tuple[str, str], list[str]] = defaultdict(list)
    for tuile in g["tuiles"]:
        for dossier in lister(f"{PREFIXE}/{'/'.join(tuile)}/{annee}/{mois}/"):
            cle = cle_passage(dossier)
            if cle:
                groupes[cle].append(dossier)
    return [groupes[cle] for cle in sorted(groupes)]


def lire_scl(dossiers: list[str], g: dict) -> np.ndarray:
    scl = np.zeros((g["hauteur"], g["largeur"]), np.uint8)
    for dossier in dossiers:
        with rasterio.open(f"/vsicurl/{BUCKET}/{dossier}SCL.tif") as src:
            partie = src.read(1, window=fenetre(src, g), out_shape=scl.shape, boundless=True, fill_value=0)
        scl = np.where(scl == 0, partie, scl)
    return scl


def lire_eau(dossiers: list[str], g: dict, scl: np.ndarray) -> np.ndarray:
    eau = np.zeros(scl.shape, bool)
    pris = np.zeros(scl.shape, bool)
    for dossier in dossiers:
        base = f"/vsicurl/{BUCKET}/{dossier}"
        with rasterio.open(base + "B11.tif") as src:
            b11 = src.read(1, window=fenetre(src, g), out_shape=scl.shape, boundless=True, fill_value=0).astype(np.int32)
        with rasterio.open(base + "B03.tif") as src:
            b03 = src.read(1, window=fenetre(src, g), out_shape=scl.shape, boundless=True, fill_value=0,
                           resampling=Resampling.average).astype(np.int32)
        ici = (b11 > 0) & ~pris
        eau[ici] = (b03 > b11)[ici]
        pris |= ici
    return detecter_eau(eau, scl)


def detecter_eau(mndwi_positif: np.ndarray, scl: np.ndarray) -> np.ndarray:
    """Eau valide : MNDWI > 0 ou classe « eau » du SCL, hors pixels invalides (nuages, ombres, vide)."""
    return (mndwi_positif | (scl == SCL_EAU)) & ~np.isin(scl, SCL_INVALIDES)


def part_valide(scl: np.ndarray, masque: np.ndarray | None = None) -> float:
    valeurs = scl if masque is None else scl[masque]
    return float((~np.isin(valeurs, SCL_INVALIDES)).mean()) if valeurs.size else 0.0


# ---------------------------------------------------------------------------------------------
# Calcul
# ---------------------------------------------------------------------------------------------

def plan_eau_du_barrage(eau: np.ndarray, disque: np.ndarray) -> np.ndarray | None:
    """Plus grand plan d'eau qui touche le disque autour du barrage (le lac), ou None."""
    etiquettes, nombre = ndimage.label(eau)
    if not nombre:
        return None
    touchent = np.unique(etiquettes[disque & eau])
    touchent = touchent[touchent > 0]
    if not touchent.size:
        return None
    tailles = ndimage.sum(eau, etiquettes, touchent)
    return etiquettes == touchent[int(np.argmax(tailles))]


def masque_lac(g: dict, annees: list[int], journal) -> tuple[np.ndarray, int]:
    def une_annee(annee: int) -> np.ndarray | None:
        for mois in MOIS_PRINTEMPS:
            for dossiers in passages_du_mois(g, annee, mois):
                try:
                    scl = lire_scl(dossiers, g)
                    if part_valide(scl) < VALIDE_SCENE_CLAIRE:
                        continue
                    lac = plan_eau_du_barrage(lire_eau(dossiers, g, scl), g["disque"])
                except Exception as erreur:  # noqa: BLE001 — une scène illisible ne doit pas tout arrêter
                    journal(f"  scène illisible {dossiers} : {erreur}")
                    continue
                if lac is not None:
                    return lac
        return None

    with ThreadPoolExecutor(max_workers=6) as pool:
        plans = [p for p in pool.map(une_annee, annees) if p is not None]
    lac = np.zeros((g["hauteur"], g["largeur"]), bool)
    for plan in plans:
        lac |= plan
    return ndimage.binary_dilation(lac, iterations=DILATATION), len(plans)


def mesurer_mois(g: dict, lac: np.ndarray, annee: int, mois: int, journal) -> dict | None:
    surfaces: list[float] = []
    dates: list[str] = []
    try:
        passages = passages_du_mois(g, annee, mois)
    except Exception as erreur:  # noqa: BLE001
        journal(f"  liste impossible {annee}-{mois:02d} : {erreur}")
        return None
    for dossiers in passages:
        try:
            scl = lire_scl(dossiers, g)
            if part_valide(scl, lac) < VALIDE_LAC:
                continue
            eau = lire_eau(dossiers, g, scl)
        except Exception as erreur:  # noqa: BLE001
            journal(f"  scène illisible {dossiers} : {erreur}")
            continue
        surfaces.append(float((eau & lac).sum() * PIXEL_KM2))
        dates.append(cle_passage(dossiers[0])[0])
        if len(surfaces) == IMAGES_PAR_MOIS:
            break
    if not surfaces:
        return None
    return {
        "annee": annee,
        "mois": mois,
        "surface_km2": round(float(np.median(surfaces)), 3),
        "nb_images": len(surfaces),
        "ecart_km2": round(max(surfaces) - min(surfaces), 3),
        "dates_images": " ".join(f"{d[:4]}-{d[4:6]}-{d[6:]}" for d in dates),
    }


def signaler_aberrants(mesures: list[dict]) -> list[dict]:
    """Chute isolée : sous 75 % de ses deux voisins, eux-mêmes proches l'un de l'autre (à 15 % près)."""
    for i, mesure in enumerate(mesures):
        mesure["aberrant"] = False
        if 0 < i < len(mesures) - 1:
            avant, apres = mesures[i - 1]["surface_km2"], mesures[i + 1]["surface_km2"]
            voisins = min(avant, apres)
            mesure["aberrant"] = bool(voisins > 0 and mesure["surface_km2"] < 0.75 * voisins and abs(avant - apres) <= 0.15 * max(avant, apres))
    return mesures


def liste_mois(debut: tuple[int, int], fin: tuple[int, int]) -> list[tuple[int, int]]:
    mois, (a, m) = [], debut
    while (a, m) <= fin:
        mois.append((a, m))
        a, m = (a + 1, 1) if m == 12 else (a, m + 1)
    return mois


def mois_precedent(jour: date) -> tuple[int, int]:
    return (jour.year - 1, 12) if jour.month == 1 else (jour.year, jour.month - 1)


# ---------------------------------------------------------------------------------------------
# Wilayas
# ---------------------------------------------------------------------------------------------

def telecharger_json(url: str):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=120) as reponse:
        return json.loads(reponse.read())


def dans_anneau(lon: float, lat: float, anneau: list) -> bool:
    dedans = False
    for (x1, y1, *_), (x2, y2, *_) in zip(anneau, anneau[1:] + anneau[:1]):
        if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1:
            dedans = not dedans
    return dedans


def dans_geometrie(lon: float, lat: float, geometrie: dict) -> bool:
    polygones = [geometrie["coordinates"]] if geometrie["type"] == "Polygon" else geometrie["coordinates"]
    return any(dans_anneau(lon, lat, p[0]) and not any(dans_anneau(lon, lat, trou) for trou in p[1:]) for p in polygones)


def wilaya_de(lon: float, lat: float, contours: list[dict], noms: dict[int, dict]) -> dict:
    for entite in contours:
        if dans_geometrie(lon, lat, entite["geometry"]):
            code = int(entite["properties"]["code"])
            nom = noms.get(code, {})
            return {"code_wilaya": f"{code:02d}", "wilaya": nom.get("name_fr", ""), "wilaya_ar": nom.get("name_ar", "")}
    sys.exit(f"Aucune wilaya ne contient le point {lon}, {lat}.")


def charger_wilayas() -> tuple[list[dict], dict[int, dict]]:
    base = f"{URL_API}/v1/datasets/divisions-administratives/download"
    contours = telecharger_json(f"{base}?format=geojson&file=wilaya-boundaries&inline=1")["features"]
    noms = {int(w["code"]): w for w in telecharger_json(f"{base}?format=json&file=wilayas&inline=1")["wilayas"]}
    return contours, noms


# ---------------------------------------------------------------------------------------------
# Sorties
# ---------------------------------------------------------------------------------------------

def ecrire(sortie: Path, nom: str, lignes: list[dict]) -> None:
    (sortie / f"{nom}.json").write_text(json.dumps(lignes, ensure_ascii=False, indent=1), encoding="utf-8")
    with open(sortie / f"{nom}.csv", "w", newline="", encoding="utf-8") as fichier:
        ecrivain = csv.DictWriter(fichier, fieldnames=list(lignes[0].keys()))
        ecrivain.writeheader()
        ecrivain.writerows(lignes)


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--barrages", default=",".join(BARRAGES), help="identifiants séparés par des virgules")
    arguments.add_argument("--debut", default=f"{PREMIER_MOIS[0]}-{PREMIER_MOIS[1]:02d}", help="premier mois, AAAA-MM")
    arguments.add_argument("--fin", default=None, help="dernier mois, AAAA-MM (par défaut le mois précédent)")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie")
    options = arguments.parse_args()

    cles = [c.strip() for c in options.barrages.split(",") if c.strip()]
    inconnus = [c for c in cles if c not in BARRAGES]
    if inconnus:
        sys.exit(f"Barrages inconnus : {', '.join(inconnus)}")
    debut = tuple(int(x) for x in options.debut.split("-"))
    fin = tuple(int(x) for x in options.fin.split("-")) if options.fin else mois_precedent(datetime.now(timezone.utc).date())
    mois = liste_mois(debut, fin)
    options.sortie.mkdir(parents=True, exist_ok=True)
    journal = lambda texte: print(texte, file=sys.stderr, flush=True)  # noqa: E731

    contours, noms = charger_wilayas()
    principale: list[dict] = []
    detaillee: list[dict] = []
    points: list[dict] = []
    resume: dict[str, dict] = {}
    for cle in cles:
        barrage = BARRAGES[cle]
        g = cadre(barrage)
        lac, nb_plans = masque_lac(g, sorted({a for a, _ in mois}), journal)
        if nb_plans == 0 or not lac.any():
            sys.exit(f"{barrage['nom']} : aucun lac trouvé près du barrage (coordonnées ou tuiles à vérifier).")
        with ThreadPoolExecutor(max_workers=8) as pool:
            mesures = [m for m in pool.map(lambda am: mesurer_mois(g, lac, *am, journal), mois) if m]
        if len(mesures) < max(3, len(mois) // 3):
            sys.exit(f"{barrage['nom']} : seulement {len(mesures)} mois mesurés sur {len(mois)}.")
        signaler_aberrants(mesures)
        wilaya = wilaya_de(barrage["lon"], barrage["lat"], contours, noms)
        retenues = [m for m in mesures if not m["aberrant"]]
        maximum = max(m["surface_km2"] for m in retenues)
        for m in mesures:
            m["part_surface_max_pct"] = round(100 * m["surface_km2"] / maximum, 1) if maximum else None
            date_mois = f"{m['annee']}-{m['mois']:02d}"
            detaillee.append({"date": date_mois, "barrage": barrage["nom"], "code_barrage": cle, **wilaya,
                              "surface_km2": m["surface_km2"], "part_surface_max_pct": m["part_surface_max_pct"],
                              "nb_images": m["nb_images"], "ecart_km2": m["ecart_km2"], "aberrant": m["aberrant"],
                              "dates_images": m["dates_images"]})
            if not m["aberrant"]:
                principale.append({"date": date_mois, "barrage": barrage["nom"], "code_wilaya": wilaya["code_wilaya"],
                                   "valeur": m["surface_km2"], "unite": "km²", "part_surface_max_pct": m["part_surface_max_pct"],
                                   "nb_images": m["nb_images"]})
        derniere = retenues[-1]
        maxi = max(retenues, key=lambda m: m["surface_km2"])
        mini = min(retenues, key=lambda m: m["surface_km2"])
        proprietes = {
            "nom": f"Barrage de {barrage['nom']}", "nom_ar": barrage["nom_ar"], **wilaya,
            "derniere_mesure": f"{derniere['annee']}-{derniere['mois']:02d}", "surface_km2": derniere["surface_km2"],
            "part_surface_max_pct": derniere["part_surface_max_pct"],
            "surface_max_km2": maxi["surface_km2"], "mois_max": f"{maxi['annee']}-{maxi['mois']:02d}",
            "surface_min_km2": mini["surface_km2"], "mois_min": f"{mini['annee']}-{mini['mois']:02d}",
            "nb_mois_mesures": len(retenues), "code_barrage": cle, "wikidata": barrage["wikidata"],
        }
        points.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(barrage["lon"], 6), round(barrage["lat"], 6)]},
                       "properties": proprietes})
        resume[cle] = {"nom": barrage["nom"], "tuiles": ["".join(t) for t in g["tuiles"]], "scenes_contour": nb_plans,
                       "contour_lac_km2": round(float(lac.sum() * PIXEL_KM2), 2), "mois_mesures": len(mesures),
                       "mois_aberrants": sum(m["aberrant"] for m in mesures), "surface_max_km2": maxi["surface_km2"],
                       "derniere": proprietes["derniere_mesure"], "derniere_surface_km2": derniere["surface_km2"]}
        print(f"{barrage['nom']} : {len(mesures)} mois, max {maxi['surface_km2']} km², dernier {derniere['surface_km2']} km²", flush=True)

    principale.sort(key=lambda l: (l["barrage"], l["date"]))
    detaillee.sort(key=lambda l: (l["barrage"], l["date"]))
    ecrire(options.sortie, "surface-eau-barrages", principale)
    ecrire(options.sortie, "mesures-detaillees", detaillee)
    (options.sortie / "barrages.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": points}, ensure_ascii=False, indent=1), encoding="utf-8")
    rapport = {
        "barrages": resume, "premier_mois": f"{debut[0]}-{debut[1]:02d}", "dernier_mois": f"{fin[0]}-{fin[1]:02d}",
        "nb_lignes": len(principale), "nb_lignes_detaillees": len(detaillee), "nb_barrages": len(points),
        "calcule_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    (options.sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
