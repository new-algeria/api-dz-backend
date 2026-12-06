"""
Occupation du sol par wilaya d'après ESA WorldCover (Agence spatiale européenne, carte mondiale à 10 m issue de
Sentinel-1 et Sentinel-2 ; CC BY 4.0) : part de forêts, de broussailles, de prairies, de cultures, de bâti, de sol nu,
d'eau et de zones humides dans chacune des 69 wilayas.

- Tuiles de 3° × 3° au format COG, lues à distance (sans compte) à environ 90 m grâce à leurs aperçus intégrés : à
  l'échelle d'une wilaya, la part de chaque classe ne change pas, et le calcul lit ≈ 200 Mo au lieu de ≈ 4 Go.
- La version la plus récente du bucket public (v200 = carte de 2021 aujourd'hui) est trouvée seule ; ESA déconseille
  de comparer v100 (2020) et v200 (2021), dont les algorithmes diffèrent : seule la plus récente est publiée.

    python scripts/teledetection/occupation_sol.py [--cache D] [--sortie D]

Écrit : occupation-sol-wilayas (principal), occupation-sol-detail, occupation-sol-nationale, rapport.json.
"""

from __future__ import annotations

import argparse
import os
import re
import sys
import urllib.error
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import rasterio
from affine import Affine

sys.path.insert(0, str(Path(__file__).resolve().parent))
from commun import NB_CODES, Wilayas, arrondi, charger_wilayas, ecrire, ecrire_rapport, ligne_wilaya, lire_texte, surface_lignes  # noqa: E402

URL_BUCKET = "https://esa-worldcover.s3.eu-central-1.amazonaws.com"
TAILLE_LECTURE = 3600  # cellules par côté de tuile lues (10 m × 10 = ≈ 90 m)
LATITUDES = range(18, 37, 3)  # coin sud-ouest des tuiles (18° → 36°)
LONGITUDES = range(-9, 12, 3)  # −9° → 9°
DOSSIER = Path(__file__).resolve().parent

# Classe WorldCover → (clé de colonne, nom français, nom anglais, nom arabe).
CLASSES: dict[int, tuple[str, str, str, str]] = {
    10: ("arbres", "Couvert arboré", "Tree cover", "غطاء شجري"),
    20: ("arbustes", "Broussailles et maquis", "Shrubland", "شجيرات"),
    30: ("prairies", "Prairies et steppes", "Grassland", "مراعٍ وسهوب"),
    40: ("cultures", "Cultures", "Cropland", "أراضٍ زراعية"),
    50: ("bati", "Bâti", "Built-up", "مناطق مبنية"),
    60: ("sol_nu", "Sol nu ou végétation clairsemée", "Bare / sparse vegetation", "أرض جرداء"),
    70: ("neige", "Neige et glace", "Snow and ice", "ثلوج وجليد"),
    80: ("eau", "Eau", "Permanent water bodies", "مياه دائمة"),
    90: ("zones_humides", "Zones humides", "Herbaceous wetland", "أراضٍ رطبة"),
    95: ("mangroves", "Mangroves", "Mangroves", "مانغروف"),
    100: ("mousses", "Mousses et lichens", "Moss and lichen", "طحالب وأشنيات"),
}
# Colonnes du fichier principal (les classes absentes d'Algérie ne font qu'alourdir le tableau).
COLONNES_PRINCIPALES = [10, 20, 30, 40, 50, 60, 80, 90]


def derniere_version(texte_liste: str) -> tuple[str, int]:
    """(« v200 », 2021) d'après la liste des dossiers « vNNN/AAAA/ » du bucket."""
    paires = [(int(m[1]), int(m[2])) for m in re.finditer(r"<Prefix>v(\d{3})/(\d{4})/</Prefix>", texte_liste)]
    if not paires:
        sys.exit("Aucune version vNNN/AAAA/ dans le bucket WorldCover.")
    version, annee = max(paires)
    return f"v{version}", annee


def nom_tuile(lat: int, lon: int) -> str:
    return f"N{lat:02d}{'E' if lon >= 0 else 'W'}{abs(lon):03d}"


def lire_tuile(url: str) -> tuple[np.ndarray, Affine] | None:
    """Classes de la tuile lues à TAILLE_LECTURE × TAILLE_LECTURE (aperçu le plus proche), ou None si absente."""
    try:
        with rasterio.open(f"/vsicurl/{url}") as tuile:
            classes = tuile.read(1, out_shape=(TAILLE_LECTURE, TAILLE_LECTURE))
            transform = tuile.transform * Affine.scale(tuile.width / TAILLE_LECTURE, tuile.height / TAILLE_LECTURE)
    except rasterio.errors.RasterioIOError as erreur:
        if "404" in str(erreur) or "does not exist" in str(erreur) or "not recognized" in str(erreur):
            return None
        raise
    return classes, transform


def accumuler(classes: np.ndarray, codes: np.ndarray, aires_lignes: np.ndarray, surfaces: np.ndarray) -> None:
    """Ajoute la surface (km²) de chaque classe à chaque wilaya (tableau code × classe)."""
    poids = np.broadcast_to(aires_lignes[:, None], codes.shape)
    garde = (codes > 0) & (classes > 0)
    index = codes[garde].astype(np.int64) * 256 + classes[garde]
    surfaces += np.bincount(index, weights=poids[garde], minlength=NB_CODES * 256).reshape(NB_CODES, 256)


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache" / "occupation-sol")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie" / "occupation-sol")
    options = arguments.parse_args()
    cache, sortie = options.cache, options.sortie
    # Lecture à distance des COG : quelques requêtes par tuile, réessayées en cas de coupure.
    os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
    os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "5")
    os.environ.setdefault("GDAL_HTTP_RETRY_DELAY", "10")
    if os.environ.get("HTTPS_PROXY") and os.path.exists("/root/.ccr/ca-bundle.crt"):
        os.environ.setdefault("CURL_CA_BUNDLE", "/root/.ccr/ca-bundle.crt")

    liste = lire_texte(f"{URL_BUCKET}/?list-type=2&prefix=v&delimiter=/")
    versions = [m for m in re.findall(r"<Prefix>(v\d{3})/</Prefix>", liste)]
    texte = "".join(lire_texte(f"{URL_BUCKET}/?list-type=2&prefix={v}/&delimiter=/") for v in versions)
    version, annee = derniere_version(texte)
    print(f"WorldCover {version} (carte de {annee}).")

    entites, noms = charger_wilayas(cache)
    wilayas = Wilayas(entites)
    surfaces = np.zeros((NB_CODES, 256))
    lues = 0
    for lat in LATITUDES:
        for lon in LONGITUDES:
            if not wilayas.touche(lon, lat, lon + 3, lat + 3):
                continue
            url = f"{URL_BUCKET}/{version}/{annee}/map/ESA_WorldCover_10m_{annee}_{version}_{nom_tuile(lat, lon)}_Map.tif"
            lue = lire_tuile(url)
            if lue is None:
                print(f"Tuile {nom_tuile(lat, lon)} absente (mer).")
                continue
            classes, transform = lue
            codes = wilayas.codes(classes.shape[0], classes.shape[1], transform)
            if codes.any():
                accumuler(classes, codes, surface_lignes(transform, classes.shape[0]), surfaces)
                lues += 1
            print(f"Tuile {nom_tuile(lat, lon)} lue ({lues}).")

    totaux = surfaces.sum(axis=1)
    if sorted(c for c in range(1, NB_CODES) if totaux[c] > 0) != sorted(noms):
        sys.exit("Certaines wilayas n'ont aucune cellule classée.")
    inconnues = sorted(set(np.nonzero(surfaces.sum(axis=0))[0]) - set(CLASSES))
    if inconnues:
        sys.exit(f"Classes WorldCover inconnues : {inconnues}.")

    principal: list[dict] = []
    detail: list[dict] = []
    for code in sorted(noms):
        ligne = {**ligne_wilaya(code, noms), "surface_cartographiee_km2": arrondi(totaux[code], 0)}
        for classe in COLONNES_PRINCIPALES:
            ligne[f"{CLASSES[classe][0]}_pct"] = arrondi(100 * surfaces[code, classe] / totaux[code], 2)
        for classe in (10, 40, 50):
            ligne[f"{CLASSES[classe][0]}_km2"] = arrondi(surfaces[code, classe], 1)
        principal.append(ligne)
        for classe, (cle, nom, _, _) in CLASSES.items():
            if surfaces[code, classe] > 0:
                detail.append({**ligne_wilaya(code, noms), "classe": nom, "surface_km2": arrondi(surfaces[code, classe], 1), "part_pct": arrondi(100 * surfaces[code, classe] / totaux[code], 2)})

    pays = surfaces[1:].sum(axis=0)
    total_pays = pays.sum()
    nationale = [
        {"classe": nom, "classe_en": en, "classe_ar": ar, "surface_km2": arrondi(pays[classe], 0), "part_pct": arrondi(100 * pays[classe] / total_pays, 2)}
        for classe, (cle, nom, en, ar) in sorted(CLASSES.items(), key=lambda c: -pays[c[0]])
        if pays[classe] > 0
    ]

    ecrire(sortie, "occupation-sol-wilayas", principal)
    ecrire(sortie, "occupation-sol-detail", detail)
    ecrire(sortie, "occupation-sol-nationale", nationale)

    def premieres(classe: int, n: int = 5) -> list[dict]:
        return [{"wilaya": noms[c]["name_fr"], "part_pct": arrondi(100 * surfaces[c, classe] / totaux[c], 1), "surface_km2": arrondi(surfaces[c, classe], 0)} for c in sorted(noms, key=lambda c: -surfaces[c, classe] / totaux[c])[:n]]

    ecrire_rapport(sortie, {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "version": version,
        "annee": annee,
        "nb_wilayas": len(noms),
        "nb_tuiles": lues,
        "resolution_lue_m": 90,
        "surface_totale_km2": arrondi(total_pays, 0),
        "national": {CLASSES[c][0]: {"surface_km2": arrondi(pays[c], 0), "part_pct": arrondi(100 * pays[c] / total_pays, 2)} for c in CLASSES if pays[c] > 0},
        "plus_cultivees": premieres(40),
        "plus_boisees": premieres(10),
        "plus_baties": premieres(50),
        "nb_lignes": {"occupation-sol-wilayas": len(principal), "occupation-sol-detail": len(detail), "occupation-sol-nationale": len(nationale)},
    })


if __name__ == "__main__":
    main()
