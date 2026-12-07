"""
Les sols de l'Algérie, wilaya par wilaya et commune par commune, d'après SoilGrids 2.0 (ISRIC — World Soil
Information ; cartes mondiales des propriétés des sols prédites par apprentissage automatique à partir de profils
de sol ; CC BY 4.0).

- Cartes agrégées à 1 km (projection homolosine de Goode, à surfaces égales : chaque cellule fait 1 km²), lues à
  distance sur files.isric.org (sans compte), seulement sur la fenêtre qui couvre l'Algérie.
- Couche de surface 0–30 cm : moyenne des couches 0–5, 5–15 et 15–30 cm pondérée par leur épaisseur (5, 10, 15 cm).
  Propriétés : pH dans l'eau, carbone organique, argile, sable, limon, azote, densité apparente, capacité d'échange
  cationique ; plus le stock de carbone organique de 0 à 30 cm.
- Chaque cellule est rangée dans sa commune (contours `commune-boundaries` de `divisions-administratives`, GeoAlgeria,
  ODbL, chargés par scripts/communes) projetés dans la grille ; les wilayas sont la somme de leurs communes.
- Texture : classe du triangle textural de l'USDA d'après les parts moyennes d'argile, de sable et de limon.

    python scripts/terre/sols.py [--cache D] [--sortie D]

Écrit : sols-wilayas (principal), sols-communes, sols-national, rapport.json.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.windows import Window

DOSSIER = Path(__file__).resolve().parent


def _module(nom: str, chemin: Path):
    spec = importlib.util.spec_from_file_location(nom, chemin)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


_c = _module("communes_calculer", DOSSIER.parent / "communes" / "calculer.py")
Communes, arrondi, charger_communes, ecrire = _c.Communes, _c.arrondi, _c.charger_communes, _c.ecrire

URL_SOILGRIDS = "https://files.isric.org/soilgrids/latest/data_aggregated/1000m"
AGENT = "data-dz-terre/1.0 (+https://github.com/new-algeria/api-dz-backend)"
CADRE = (-9.0, 18.5, 12.5, 37.5)
COUCHES = (("0-5cm", 5), ("5-15cm", 10), ("15-30cm", 15))
# Propriété SoilGrids → (colonne publiée, diviseur vers l'unité publiée, décimales).
PROPRIETES = {
    "phh2o": ("ph_eau", 10, 1),
    "soc": ("carbone_organique_g_kg", 10, 1),
    "clay": ("argile_pct", 10, 1),
    "sand": ("sable_pct", 10, 1),
    "silt": ("limon_pct", 10, 1),
    "nitrogen": ("azote_g_kg", 100, 2),
    "bdod": ("densite_apparente_kg_dm3", 100, 2),
    "cec": ("cec_cmol_kg", 10, 1),
}
STOCK = ("ocs", "0-30cm", "stock_carbone_t_ha")  # t/ha (unité de la carte)
COLONNES = [c for c, _, _ in PROPRIETES.values()] + [STOCK[2], "texture", "texture_en", "texture_ar"]

# Triangle textural de l'USDA : (nom fr, en, ar).
TEXTURES = {
    "clay": ("Argileuse", "Clay", "طينية"),
    "silty clay": ("Argilo-limoneuse", "Silty clay", "طينية سلتية"),
    "sandy clay": ("Argilo-sableuse", "Sandy clay", "طينية رملية"),
    "clay loam": ("Limono-argileuse", "Clay loam", "طميية طينية"),
    "silty clay loam": ("Limono-argileuse fine", "Silty clay loam", "طميية طينية سلتية"),
    "sandy clay loam": ("Limono-argilo-sableuse", "Sandy clay loam", "طميية طينية رملية"),
    "loam": ("Limoneuse (franche)", "Loam", "طميية"),
    "silt loam": ("Limoneuse fine", "Silt loam", "طميية سلتية"),
    "silt": ("Limon", "Silt", "سلتية"),
    "sandy loam": ("Limono-sableuse", "Sandy loam", "طميية رملية"),
    "loamy sand": ("Sablo-limoneuse", "Loamy sand", "رملية طميية"),
    "sand": ("Sableuse", "Sand", "رملية"),
}


def texture_usda(argile: float, sable: float, limon: float) -> str:
    """Classe du triangle textural de l'USDA (parts en %, ramenées à 100)."""
    total = argile + sable + limon
    if total <= 0:
        raise ValueError("Parts nulles.")
    a, s, l = argile * 100 / total, sable * 100 / total, limon * 100 / total
    if l + 1.5 * a < 15:
        return "sand"
    if l + 2 * a < 30:
        return "loamy sand"
    if (7 <= a < 20 and s > 52 and l + 2 * a >= 30) or (a < 7 and l < 50 and l + 2 * a >= 30):
        return "sandy loam"
    if 7 <= a < 27 and 28 <= l < 50 and s <= 52:
        return "loam"
    if (l >= 50 and 12 <= a < 27) or (50 <= l < 80 and a < 12):
        return "silt loam"
    if l >= 80 and a < 12:
        return "silt"
    if 20 <= a < 35 and l < 28 and s > 45:
        return "sandy clay loam"
    if 27 <= a < 40 and 20 < s <= 45:
        return "clay loam"
    if 27 <= a < 40 and s <= 20:
        return "silty clay loam"
    if a >= 35 and s > 45:
        return "sandy clay"
    if a >= 40 and l >= 40:
        return "silty clay"
    return "clay"


ENV_GDAL = {"GDAL_HTTP_USERAGENT": AGENT, "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR", "GDAL_HTTP_MAX_RETRY": "4", "GDAL_HTTP_RETRY_DELAY": "5"}


def url_carte(propriete: str, couche: str) -> str:
    return f"/vsicurl/{URL_SOILGRIDS}/{propriete}/{propriete}_{couche}_mean_1000.tif"


class Grille:
    """Fenêtre de la grille SoilGrids qui couvre l'Algérie, et commune de chaque cellule."""

    def __init__(self, communes: Communes):
        self.vers_igh = Transformer.from_crs("EPSG:4326", "+proj=igh +datum=WGS84 +units=m +no_defs", always_xy=True)
        with rasterio.Env(**ENV_GDAL), rasterio.open(url_carte("phh2o", "0-5cm")) as fichier:
            ouest, sud, est, nord = CADRE
            lons, lats = np.meshgrid(np.linspace(ouest, est, 100), np.linspace(sud, nord, 100))
            x, y = self.vers_igh.transform(lons.ravel(), lats.ravel())
            colonnes = (np.asarray(x) - fichier.transform.c) / fichier.transform.a
            lignes = (np.asarray(y) - fichier.transform.f) / fichier.transform.e
            c0, c1 = int(np.floor(colonnes.min())), int(np.ceil(colonnes.max()))
            l0, l1 = int(np.floor(lignes.min())), int(np.ceil(lignes.max()))
            self.fenetre = Window(c0, l0, c1 - c0, l1 - l0)
            self.transform = fichier.window_transform(self.fenetre)
        entites = [{**e, "geometry": self.projeter(e["geometry"])} for e in communes.entites]
        self.codes = Communes(entites, communes.wilayas).codes(int(self.fenetre.height), int(self.fenetre.width), self.transform)
        print(f"Fenêtre SoilGrids {int(self.fenetre.width)} × {int(self.fenetre.height)} cellules, "
              f"{int((self.codes > 0).sum()):,} km² dans les communes.", flush=True)

    def projeter(self, geometrie: dict) -> dict:
        def convertir(anneau):
            points = np.asarray(anneau, dtype=np.float64)
            x, y = self.vers_igh.transform(points[:, 0], points[:, 1])
            return np.column_stack([x, y]).tolist()

        if geometrie["type"] == "Polygon":
            return {"type": "Polygon", "coordinates": [convertir(a) for a in geometrie["coordinates"]]}
        return {"type": "MultiPolygon", "coordinates": [[convertir(a) for a in p] for p in geometrie["coordinates"]]}

    def lire(self, propriete: str, couche: str) -> np.ndarray:
        with rasterio.Env(**ENV_GDAL), rasterio.open(url_carte(propriete, couche)) as fichier:
            valeurs = fichier.read(1, window=self.fenetre).astype(np.float64)
            if fichier.nodata is not None:
                valeurs[valeurs == fichier.nodata] = np.nan
        return valeurs


def lire_cartes(grille: Grille) -> dict[str, np.ndarray]:
    """Carte 0–30 cm de chaque propriété (unité publiée), plus le stock de carbone."""
    cartes = {}
    for propriete, (colonne, diviseur, _) in PROPRIETES.items():
        somme = np.zeros(grille.codes.shape)
        poids = np.zeros(grille.codes.shape)
        for couche, epaisseur in COUCHES:
            valeurs = grille.lire(propriete, couche)
            valide = np.isfinite(valeurs)
            somme += np.where(valide, valeurs * epaisseur, 0.0)
            poids += np.where(valide, epaisseur, 0.0)
        with np.errstate(invalid="ignore", divide="ignore"):
            cartes[colonne] = np.where(poids > 0, somme / poids / diviseur, np.nan)
        print(f"  {propriete} lu", flush=True)
    cartes[STOCK[2]] = grille.lire(STOCK[0], STOCK[1])
    return cartes


def moyennes(cartes: dict[str, np.ndarray], codes: np.ndarray, n: int) -> tuple[dict[str, np.ndarray], dict[str, np.ndarray], np.ndarray]:
    """Sommes et nombres de cellules valides par commune (indice 0 = hors communes), et cellules de chaque commune."""
    sommes, nombres = {}, {}
    plat = codes.ravel().astype(np.int64)
    for colonne, carte in cartes.items():
        valeurs = carte.ravel()
        valide = np.isfinite(valeurs) & (plat > 0)
        sommes[colonne] = np.bincount(plat[valide], weights=valeurs[valide], minlength=n + 1)
        nombres[colonne] = np.bincount(plat[valide], minlength=n + 1).astype(np.float64)
    cellules = np.bincount(plat, minlength=n + 1).astype(np.float64)
    return sommes, nombres, cellules


def colonnes(sommes, nombres, indices: list[int]) -> dict:
    ligne = {}
    for colonne, diviseur, decimales in [(c, d, k) for c, d, k in PROPRIETES.values()] + [(STOCK[2], 1, 1)]:
        nombre = nombres[colonne][indices].sum()
        ligne[colonne] = arrondi(sommes[colonne][indices].sum() / nombre, decimales) if nombre > 0 else None
    if all(ligne[c] is not None for c in ("argile_pct", "sable_pct", "limon_pct")):
        fr, en, ar = TEXTURES[texture_usda(ligne["argile_pct"], ligne["sable_pct"], ligne["limon_pct"])]
    else:
        fr = en = ar = None
    return {**ligne, "texture": fr, "texture_en": en, "texture_ar": ar}


def publier(communes: Communes, sommes, nombres, cellules, sortie: Path) -> dict:
    sortie.mkdir(parents=True, exist_ok=True)
    n = len(communes)
    tableau_communes, par_wilaya = [], {}
    for i in range(n):
        identite = communes.proprietes(i)
        par_wilaya.setdefault(identite["code_wilaya"], []).append(i + 1)
        tableau_communes.append({**{k: v for k, v in identite.items() if k != "code_postal"}, **colonnes(sommes, nombres, [i + 1])})

    wilayas = []
    for code in sorted(par_wilaya):
        indices = par_wilaya[code]
        w = communes.wilayas[int(code)]
        stock_t = sommes[STOCK[2]][indices].sum() * 100  # t/ha × 100 ha par cellule de 1 km²
        wilayas.append({"code_wilaya": code, "wilaya": w["name_fr"], "wilaya_ar": w["name_ar"], **colonnes(sommes, nombres, indices),
                        "stock_carbone_total_mt": arrondi(stock_t / 1e6, 1)})

    toutes = list(range(1, n + 1))
    national = colonnes(sommes, nombres, toutes)
    stock_national_mt = sommes[STOCK[2]][toutes].sum() * 100 / 1e6
    textures: dict[str, int] = {}
    for c in tableau_communes:
        if c["texture"]:
            textures[c["texture"]] = textures.get(c["texture"], 0) + 1
    nationale = [{"indicateur": colonne, "valeur": national[colonne]} for colonne in [c for c, _, _ in PROPRIETES.values()] + [STOCK[2]]]
    nationale.append({"indicateur": "stock_carbone_total_mt", "valeur": arrondi(stock_national_mt, 0)})

    ecrire(sortie, "sols-wilayas", wilayas)
    ecrire(sortie, "sols-communes", tableau_communes)
    ecrire(sortie, "sols-national", nationale)

    carbone = sorted((w for w in wilayas if w["carbone_organique_g_kg"] is not None), key=lambda w: -w["carbone_organique_g_kg"])
    ph = sorted((w for w in wilayas if w["ph_eau"] is not None), key=lambda w: w["ph_eau"])
    argile = sorted((w for w in wilayas if w["argile_pct"] is not None), key=lambda w: -w["argile_pct"])
    sans = sum(1 for c in tableau_communes if c["ph_eau"] is None)
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "nb_communes": n,
        "communes_sans_valeur": sans,
        "nb_wilayas": len(wilayas),
        "couverture_pct": arrondi(nombres["ph_eau"][toutes].sum() / cellules[toutes].sum() * 100, 1),
        "national": national,
        "stock_carbone_total_mt": arrondi(stock_national_mt, 0),
        "textures_communes": dict(sorted(textures.items(), key=lambda t: -t[1])),
        "wilayas_plus_carbone": [{"wilaya": w["wilaya"], "carbone_organique_g_kg": w["carbone_organique_g_kg"]} for w in carbone[:5]],
        "wilayas_moins_carbone": [{"wilaya": w["wilaya"], "carbone_organique_g_kg": w["carbone_organique_g_kg"]} for w in carbone[-3:][::-1]],
        "wilayas_ph_le_plus_bas": [{"wilaya": w["wilaya"], "ph_eau": w["ph_eau"]} for w in ph[:3]],
        "wilayas_ph_le_plus_haut": [{"wilaya": w["wilaya"], "ph_eau": w["ph_eau"]} for w in ph[-3:][::-1]],
        "wilayas_plus_argileuses": [{"wilaya": w["wilaya"], "argile_pct": w["argile_pct"]} for w in argile[:3]],
        "nb_lignes": {"sols-wilayas": len(wilayas), "sols-communes": n, "sols-national": len(nationale)},
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(rapport, ensure_ascii=False, indent=1)[:5000])
    return rapport


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie" / "sols")
    options = arguments.parse_args()
    communes = charger_communes(options.cache)
    grille = Grille(communes)
    cartes = lire_cartes(grille)
    publier(communes, *moyennes(cartes, grille.codes, len(communes)), options.sortie)


if __name__ == "__main__":
    main()
