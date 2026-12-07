"""
Le relief de l'Algérie, wilaya par wilaya et commune par commune, d'après le modèle numérique Copernicus DEM GLO-90
(Agence spatiale européenne, mission TanDEM-X ; altitude tous les 3 secondes d'arc, ≈ 90 m ; licence Copernicus DEM,
libre et gratuite avec mention).

- Tuiles de 1° × 1° au format COG, lues sur le bucket public d'AWS (sans compte) ; la liste des tuiles existantes
  (`tileList.txt`) évite de demander les tuiles de mer. Quatre lectures à la fois, aucune tuile gardée sur le disque.
- Chaque cellule est rangée dans sa commune (contours `commune-boundaries` de `divisions-administratives`, GeoAlgeria,
  ODbL, chargés par scripts/communes) et pondérée par sa surface, qui diminue avec la latitude. Les wilayas sont la
  somme de leurs communes.
- Pente : différences finies sur la grille de 90 m, dans chaque tuile (les bords de tuile sont calculés d'un seul côté).
- C'est un modèle de **surface** (DSM) : sommet des bâtiments et des arbres compris, ce qui compte peu à l'échelle d'une
  commune mais peut ajouter quelques mètres au point le plus haut.

    python scripts/terre/relief.py [--cache D] [--sortie D] [--cadre OUEST SUD EST NORD]

Écrit : relief-wilayas (principal), relief-communes, relief-national, points-culminants (GeoJSON), rapport.json.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import math
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import rasterio

DOSSIER = Path(__file__).resolve().parent


def _module(nom: str, chemin: Path):
    spec = importlib.util.spec_from_file_location(nom, chemin)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


_c = _module("communes_calculer", DOSSIER.parent / "communes" / "calculer.py")
Communes, arrondi, charger_communes, ecrire, ecrire_geojson = _c.Communes, _c.arrondi, _c.charger_communes, _c.ecrire, _c.ecrire_geojson

URL_BUCKET = "https://copernicus-dem-90m.s3.amazonaws.com"
AGENT = "data-dz-terre/1.0 (+https://github.com/new-algeria/api-dz-backend)"
CADRE = (-9, 18, 12, 38)  # ouest, sud, est, nord (degrés entiers : coins des tuiles ; le cap Bougaroun dépasse 37° N)
RAYON_TERRE_M = 6_371_008.8
PAS_HISTO = 25  # m : histogramme des altitudes (médiane)
MAX_HISTO = 3_100
NB_HISTO = MAX_HISTO // PAS_HISTO
SEUIL_PENTE = 10.0  # degrés : « terrain en pente »
# Tranches d'altitude publiées : (borne basse, borne haute, clé, libellés fr / en / ar).
TRANCHES = (
    (-1e9, 200, "moins_200m", "Moins de 200 m", "Below 200 m", "أقل من 200 م"),
    (200, 500, "200_500m", "200 à 500 m", "200–500 m", "من 200 إلى 500 م"),
    (500, 1000, "500_1000m", "500 à 1 000 m", "500–1,000 m", "من 500 إلى 1000 م"),
    (1000, 1500, "1000_1500m", "1 000 à 1 500 m", "1,000–1,500 m", "من 1000 إلى 1500 م"),
    (1500, 1e9, "plus_1500m", "Plus de 1 500 m", "Above 1,500 m", "أكثر من 1500 م"),
)
COLONNES = ["altitude_moyenne_m", "altitude_mediane_m", "altitude_min_m", "altitude_max_m", "pente_moyenne_deg", "part_en_pente_pct",
            *(f"part_{t[2]}_pct" for t in TRANCHES)]
BORNES = np.array([t[1] for t in TRANCHES[:-1]], dtype=np.float64)


def nom_tuile(lat: int, lon: int) -> str:
    """Copernicus_DSM_COG_30_N36_00_E003_00_DEM (coin sud-ouest de la tuile)."""
    ns = f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}"
    eo = f"{'E' if lon >= 0 else 'W'}{abs(lon):03d}"
    return f"Copernicus_DSM_COG_30_{ns}_00_{eo}_00_DEM"


def tuiles_existantes(cadre: tuple[int, int, int, int]) -> list[tuple[int, int, str]]:
    requete = urllib.request.Request(f"{URL_BUCKET}/tileList.txt", headers={"User-Agent": AGENT})
    with urllib.request.urlopen(requete, timeout=120) as reponse:
        existantes = set(reponse.read().decode().split())
    ouest, sud, est, nord = cadre
    return [(lat, lon, nom_tuile(lat, lon)) for lat in range(sud, nord) for lon in range(ouest, est) if nom_tuile(lat, lon) in existantes]


def pentes_degres(altitudes: np.ndarray, pas_x_m: np.ndarray, pas_y_m: float) -> np.ndarray:
    """Pente (degrés) de chaque cellule ; pas_x_m : largeur d'une cellule de chaque ligne (elle varie avec la latitude)."""
    dz_y, dz_x = np.gradient(altitudes.astype(np.float64))
    pente_x = dz_x / pas_x_m[:, None]
    pente_y = dz_y / pas_y_m
    return np.degrees(np.arctan(np.hypot(pente_x, pente_y)))


def tranche_de(altitudes: np.ndarray) -> np.ndarray:
    return np.searchsorted(BORNES, altitudes, side="right")


class Cumuls:
    """Sommes par commune (indice 0 = hors communes)."""

    def __init__(self, n: int):
        taille = n + 1
        self.surface = np.zeros(taille)
        self.somme_altitude = np.zeros(taille)
        self.somme_pente = np.zeros(taille)
        self.surface_pente = np.zeros(taille)
        self.tranches = np.zeros((len(TRANCHES), taille))
        self.histo = np.zeros((taille, NB_HISTO))
        self.minimum = np.full(taille, np.inf)
        self.maximum = np.full(taille, -np.inf)
        self.point_max = np.zeros((taille, 2))

    def ajouter(self, codes: np.ndarray, altitudes: np.ndarray, pentes: np.ndarray, aires: np.ndarray) -> None:
        valide = (codes > 0) & np.isfinite(altitudes)
        c = codes[valide].astype(np.int64)
        z = altitudes[valide].astype(np.float64)
        a = aires[valide]
        p = pentes[valide]
        taille = len(self.surface)
        self.surface += np.bincount(c, weights=a, minlength=taille)
        self.somme_altitude += np.bincount(c, weights=z * a, minlength=taille)
        self.somme_pente += np.bincount(c, weights=p * a, minlength=taille)
        self.surface_pente += np.bincount(c, weights=np.where(p >= SEUIL_PENTE, a, 0.0), minlength=taille)
        t = tranche_de(z)
        for k in range(len(TRANCHES)):
            self.tranches[k] += np.bincount(c, weights=np.where(t == k, a, 0.0), minlength=taille)
        cases = np.clip((z // PAS_HISTO).astype(np.int64), 0, NB_HISTO - 1)
        self.histo += np.bincount(c * NB_HISTO + cases, weights=a, minlength=taille * NB_HISTO).reshape(taille, NB_HISTO)
        np.minimum.at(self.minimum, c, z)
        np.maximum.at(self.maximum, c, z)

    def noter_points_max(self, codes: np.ndarray, altitudes: np.ndarray, lons: np.ndarray, lats: np.ndarray) -> None:
        """Position du point le plus haut de chaque commune présente dans la tuile (après ajouter())."""
        valide = (codes > 0) & np.isfinite(altitudes)
        for i in np.unique(codes[valide]):
            dans = valide & (codes == i)
            ligne, colonne = np.unravel_index(np.argmax(np.where(dans, altitudes, -np.inf)), altitudes.shape)
            if altitudes[ligne, colonne] >= self.maximum[i]:
                self.point_max[i] = (lons[colonne], lats[ligne])


def lire_tuile(lat: int, lon: int, nom: str) -> tuple[np.ndarray, object] | None:
    url = f"/vsicurl/{URL_BUCKET}/{nom}/{nom}.tif"
    for essai in range(4):
        try:
            with rasterio.Env(GDAL_HTTP_USERAGENT=AGENT, GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="3"):
                with rasterio.open(url) as fichier:
                    return fichier.read(1), fichier.transform
        except rasterio.errors.RasterioIOError as erreur:
            if essai == 3:
                raise SystemExit(f"Tuile {nom} illisible : {erreur}")
    return None


def surfaces_lignes(transform, hauteur: int) -> tuple[np.ndarray, np.ndarray, float]:
    """Largeur (m) d'une cellule de chaque ligne, hauteur (m) d'une cellule, et surface (km²) par ligne."""
    lats = transform.f + (np.arange(hauteur) + 0.5) * transform.e
    pas_y = math.radians(abs(transform.e)) * RAYON_TERRE_M
    pas_x = math.radians(transform.a) * RAYON_TERRE_M * np.cos(np.radians(lats))
    return pas_x, pas_y, pas_x * pas_y / 1e6


def calculer(communes: Communes, cadre: tuple[int, int, int, int]) -> Cumuls:
    tuiles = tuiles_existantes(cadre)
    print(f"{len(tuiles)} tuiles Copernicus DEM dans le cadre {cadre}.", flush=True)
    cumuls = Cumuls(len(communes))
    with ThreadPoolExecutor(max_workers=4) as lecteurs:
        for n, ((lat, lon, nom), resultat) in enumerate(zip(tuiles, lecteurs.map(lambda t: lire_tuile(*t), tuiles)), 1):
            if resultat is None:
                continue
            altitudes, transform = resultat
            hauteur, largeur = altitudes.shape
            codes = communes.codes(hauteur, largeur, transform)
            if not codes.any():
                continue
            altitudes = np.where(altitudes < -1000, np.nan, altitudes)
            pas_x, pas_y, aire_ligne = surfaces_lignes(transform, hauteur)
            pentes = pentes_degres(np.nan_to_num(altitudes), pas_x, pas_y)
            aires = np.repeat(aire_ligne[:, None], largeur, axis=1)
            avant = cumuls.maximum.copy()
            cumuls.ajouter(codes, altitudes, pentes, aires)
            if (cumuls.maximum > avant).any():
                lons = transform.c + (np.arange(largeur) + 0.5) * transform.a
                lats = transform.f + (np.arange(hauteur) + 0.5) * transform.e
                cumuls.noter_points_max(codes, altitudes, lons, lats)
            if n % 25 == 0:
                print(f"  {n}/{len(tuiles)} tuiles", flush=True)
    return cumuls


def mediane(histo: np.ndarray) -> float | None:
    total = histo.sum()
    if total <= 0:
        return None
    cumul = np.cumsum(histo)
    k = int(np.searchsorted(cumul, total / 2))
    avant = cumul[k - 1] if k else 0.0
    return (k + (total / 2 - avant) / histo[k]) * PAS_HISTO


def colonnes(cumuls: Cumuls, indices: list[int]) -> dict:
    surface = cumuls.surface[indices].sum()
    if surface <= 0:
        return dict.fromkeys(COLONNES)
    meilleur = max(indices, key=lambda i: cumuls.maximum[i])
    return {
        "altitude_moyenne_m": arrondi(cumuls.somme_altitude[indices].sum() / surface, 0),
        "altitude_mediane_m": arrondi(mediane(cumuls.histo[indices].sum(axis=0)), 0),
        "altitude_min_m": arrondi(cumuls.minimum[indices].min(), 0),
        "altitude_max_m": arrondi(cumuls.maximum[meilleur], 0),
        "pente_moyenne_deg": arrondi(cumuls.somme_pente[indices].sum() / surface, 1),
        "part_en_pente_pct": arrondi(cumuls.surface_pente[indices].sum() / surface * 100, 1),
        **{f"part_{t[2]}_pct": arrondi(cumuls.tranches[k, indices].sum() / surface * 100, 1) for k, t in enumerate(TRANCHES)},
    }


def publier(communes: Communes, cumuls: Cumuls, cadre, sortie: Path) -> dict:
    sortie.mkdir(parents=True, exist_ok=True)
    n = len(communes)
    tableau_communes, par_wilaya = [], {}
    for i in range(n):
        identite = communes.proprietes(i)
        par_wilaya.setdefault(identite["code_wilaya"], []).append(i + 1)
        tableau_communes.append({**{k: v for k, v in identite.items() if k != "code_postal"}, **colonnes(cumuls, [i + 1])})

    wilayas, points = [], []
    for code in sorted(par_wilaya):
        w = communes.wilayas[int(code)]
        indices = par_wilaya[code]
        ligne = {"code_wilaya": code, "wilaya": w["name_fr"], "wilaya_ar": w["name_ar"], **colonnes(cumuls, indices)}
        wilayas.append(ligne)
        haut = max(indices, key=lambda i: cumuls.maximum[i])
        if np.isfinite(cumuls.maximum[haut]):
            lon, lat = cumuls.point_max[haut]
            commune = communes.proprietes(haut - 1)
            points.append({
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [round(float(lon), 5), round(float(lat), 5)]},
                "properties": {
                    "nom": f"Point le plus haut : {w['name_fr']}",
                    "resume": f"{arrondi(cumuls.maximum[haut], 0)} m, commune de {commune['commune']}",
                    "nom_ar": f"أعلى نقطة: {w['name_ar']}",
                    "resume_ar": f"{arrondi(cumuls.maximum[haut], 0)} م، بلدية {commune['commune_ar']}",
                    "altitude_m": arrondi(cumuls.maximum[haut], 0),
                    "commune": commune["commune"], "wilaya": w["name_fr"], "code_wilaya": code,
                },
            })

    toutes = list(range(1, n + 1))
    surface_totale = cumuls.surface[toutes].sum()
    histo_national = cumuls.histo[toutes].sum(axis=0)
    nationale = [
        {"tranche": fr, "tranche_en": en, "tranche_ar": ar, "ordre": k + 1,
         "surface_km2": arrondi(cumuls.tranches[k, toutes].sum(), 0),
         "part_pct": arrondi(cumuls.tranches[k, toutes].sum() / surface_totale * 100, 1)}
        for k, (_, _, _, fr, en, ar) in enumerate(TRANCHES)
    ]

    ecrire(sortie, "relief-wilayas", wilayas)
    ecrire(sortie, "relief-communes", tableau_communes)
    ecrire(sortie, "relief-national", nationale)
    ecrire_geojson(sortie, "points-culminants", points)

    avec = [c for c in tableau_communes if c["altitude_moyenne_m"] is not None]
    hautes = sorted(avec, key=lambda c: -c["altitude_moyenne_m"])
    pentues = sorted(wilayas, key=lambda w: -(w["pente_moyenne_deg"] or 0))
    sommet = max(points, key=lambda p: p["properties"]["altitude_m"])["properties"] if points else None
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "cadre": list(cadre),
        "nb_communes": n,
        "communes_sans_valeur": n - len(avec),
        "nb_wilayas": len(wilayas),
        "surface_km2": arrondi(surface_totale, 0),
        "altitude_moyenne_m": arrondi(cumuls.somme_altitude[toutes].sum() / surface_totale, 0),
        "altitude_mediane_m": arrondi(mediane(histo_national), 0),
        "pente_moyenne_deg": arrondi(cumuls.somme_pente[toutes].sum() / surface_totale, 1),
        "tranches": {t[2]: arrondi(cumuls.tranches[k, toutes].sum() / surface_totale * 100, 1) for k, t in enumerate(TRANCHES)},
        "point_culminant": sommet and {"altitude_m": sommet["altitude_m"], "commune": sommet["commune"], "wilaya": sommet["wilaya"]},
        "point_le_plus_bas_m": arrondi(cumuls.minimum[toutes].min(), 0),
        "wilayas_les_plus_hautes": [{"wilaya": w["wilaya"], "altitude_moyenne_m": w["altitude_moyenne_m"]}
                                    for w in sorted(wilayas, key=lambda w: -(w["altitude_moyenne_m"] or 0))[:5]],
        "wilayas_les_plus_basses": [{"wilaya": w["wilaya"], "altitude_moyenne_m": w["altitude_moyenne_m"]}
                                    for w in sorted(wilayas, key=lambda w: (w["altitude_moyenne_m"] or 1e9))[:3]],
        "wilayas_les_plus_pentues": [{"wilaya": w["wilaya"], "pente_moyenne_deg": w["pente_moyenne_deg"]} for w in pentues[:3]],
        "communes_les_plus_hautes": [{"commune": c["commune"], "wilaya": c["wilaya"], "altitude_moyenne_m": c["altitude_moyenne_m"]} for c in hautes[:5]],
        "nb_lignes": {"relief-wilayas": len(wilayas), "relief-communes": n, "relief-national": len(nationale), "points-culminants": len(points)},
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(rapport, ensure_ascii=False, indent=1)[:5000])
    return rapport


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie" / "relief")
    arguments.add_argument("--cadre", type=int, nargs=4, default=CADRE, metavar=("OUEST", "SUD", "EST", "NORD"),
                           help="cadre réduit, pour un essai local")
    options = arguments.parse_args()
    communes = charger_communes(options.cache)
    cumuls = calculer(communes, tuple(options.cadre))
    publier(communes, cumuls, tuple(options.cadre), options.sortie)


if __name__ == "__main__":
    main()
