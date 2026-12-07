"""
Le réseau routier de l'Algérie, wilaya par wilaya et commune par commune, d'après OpenStreetMap.

    python scripts/routes/calculer.py [--pbf FICHIER.osm.pbf] [--cache DOSSIER] [--sortie DOSSIER]

Lit l'extrait Geofabrik de l'Algérie (téléchargé s'il n'est pas donné, ≈ 300 Mo, comme le robot OpenStreetMap), garde
les voies `highway` de circulation (autoroutes → pistes) et additionne la longueur de chaque tronçon dans la commune qui
contient son milieu (grille des communes de 0,004°, contours `commune-boundaries` de la donnée
`divisions-administratives`, GeoAlgeria, ODbL, lus comme dans scripts/communes). Les wilayas sont la somme de leurs
communes. Population des wilayas : donnée `population-wilayas` de data-dz (dernière année estimée).

Écrit dans le dossier de sortie les fichiers de la donnée `routes-algerie` (JSON, CSV, GeoJSON) et rapport.json, lu par
publier.ts. Aucun appel à Overpass.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

DOSSIER = Path(__file__).resolve().parent


def _module_communes():
    """Module scripts/communes/calculer.py, chargé sous un autre nom (les deux fichiers s'appellent calculer.py)."""
    import importlib.util

    spec = importlib.util.spec_from_file_location("communes_calculer", DOSSIER.parent / "communes" / "calculer.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


_c = _module_communes()
URL_API, Communes, arrondi, charger_communes = _c.URL_API, _c.Communes, _c.arrondi, _c.charger_communes
ecrire, ecrire_geojson, surface_km2, telecharger = _c.ecrire, _c.ecrire_geojson, _c.surface_km2, _c.telecharger

URL_PBF = "https://download.geofabrik.de/africa/algeria-latest.osm.pbf"
RAYON_TERRE_KM = 6371.0088
PAS = 0.004  # degrés : grille des communes (≈ 400 m)
CADRE = (-8.70, 18.90, 12.00, 37.15)  # ouest, sud, est, nord
TAILLE_TAMPON = 2_000_000  # segments par lot

# Classes publiées : (clé de colonne, libellés fr / en / ar, valeurs de `highway`).
CLASSES = (
    ("autoroutes", "Autoroutes", "Motorways", "الطرق السريعة", ("motorway", "motorway_link")),
    ("voies_express", "Voies express", "Trunk roads", "الطرق الرئيسية السريعة", ("trunk", "trunk_link")),
    ("routes_principales", "Routes principales", "Primary roads", "الطرق الرئيسية", ("primary", "primary_link")),
    ("routes_secondaires", "Routes secondaires", "Secondary roads", "الطرق الثانوية", ("secondary", "secondary_link")),
    ("routes_tertiaires", "Routes tertiaires", "Tertiary roads", "الطرق الثالثية", ("tertiary", "tertiary_link")),
    ("voies_locales", "Rues et routes locales", "Local streets and roads", "الشوارع والطرق المحلية",
     ("unclassified", "residential", "living_street", "road")),
    ("pistes", "Pistes", "Tracks", "المسالك", ("track",)),
)
CLASSE_DE = {valeur: k for k, (*_, valeurs) in enumerate(CLASSES) for valeur in valeurs}
K_PISTES = len(CLASSES) - 1
GRANDES = (0, 1, 2)  # autoroutes, voies express, routes principales
# Routes nationales : `ref` « RN 5 », « RN5 », « N5 », « RN 3A »… (une voie peut porter plusieurs refs : « RN5;RN12 »).
MOTIF_RN = re.compile(r"^\s*R?N\s*\d+\s*[A-Z]?\s*$", re.I)
# Tracé publié des grands axes (carte) : autoroutes et voies express, sans bretelles.
TRACE = ("motorway", "trunk")
ECART_TRACE_KM = 0.05  # un point gardé tous les 50 m au plus près


def est_route_nationale(ref: str | None) -> bool:
    return bool(ref) and any(MOTIF_RN.match(partie) for partie in ref.split(";"))


def longueurs_km(lons: np.ndarray, lats: np.ndarray) -> np.ndarray:
    """Longueur (km, formule de haversine) de chaque segment d'une polyligne."""
    lon1, lat1, lon2, lat2 = map(np.radians, (lons[:-1], lats[:-1], lons[1:], lats[1:]))
    a = np.sin((lat2 - lat1) / 2) ** 2 + np.cos(lat1) * np.cos(lat2) * np.sin((lon2 - lon1) / 2) ** 2
    return 2 * RAYON_TERRE_KM * np.arcsin(np.sqrt(np.clip(a, 0, 1)))


def alleger(points: list[tuple[float, float]]) -> list[list[float]]:
    """Garde le premier et le dernier point, et un point dès qu'il est à plus de 50 m du dernier gardé."""
    if len(points) <= 2:
        return [[round(x, 5), round(y, 5)] for x, y in points]
    gardes = [points[0]]
    for x, y in points[1:-1]:
        x0, y0 = gardes[-1]
        if math.hypot((x - x0) * math.cos(math.radians(y)), y - y0) * 111.2 >= ECART_TRACE_KM:
            gardes.append((x, y))
    gardes.append(points[-1])
    return [[round(x, 5), round(y, 5)] for x, y in gardes]


class Grille:
    """Indice de commune (1..N, 0 = hors communes) de n'importe quel point du cadre."""

    def __init__(self, communes: Communes):
        from rasterio.transform import from_origin

        ouest, sud, est, nord = CADRE
        largeur, hauteur = round((est - ouest) / PAS), round((nord - sud) / PAS)
        self.codes = communes.codes(hauteur, largeur, from_origin(ouest, nord, PAS, PAS))

    def indices(self, lons: np.ndarray, lats: np.ndarray) -> np.ndarray:
        ouest, _, _, nord = CADRE
        lignes = np.floor((nord - lats) / PAS).astype(np.int64)
        colonnes = np.floor((lons - ouest) / PAS).astype(np.int64)
        dedans = (lignes >= 0) & (lignes < self.codes.shape[0]) & (colonnes >= 0) & (colonnes < self.codes.shape[1])
        sortie = np.zeros(len(lons), dtype=np.int64)
        sortie[dedans] = self.codes[lignes[dedans], colonnes[dedans]]
        return sortie


class Cumuls:
    """Kilomètres par classe et par commune (indice 0 = hors communes), et kilomètres de routes nationales."""

    def __init__(self, n: int, grille: Grille):
        self.n, self.grille = n, grille
        self.km = np.zeros((len(CLASSES), n + 1))
        self.km_rn = np.zeros(n + 1)
        self.troncons = np.zeros(len(CLASSES), dtype=np.int64)
        self._vider_tampons()

    def _vider_tampons(self):
        self.t_lon, self.t_lat, self.t_km, self.t_classe, self.t_rn = [], [], [], [], []
        self.taille = 0

    def ajouter(self, classe: int, rn: bool, lons: np.ndarray, lats: np.ndarray) -> None:
        if len(lons) < 2:
            return
        self.troncons[classe] += 1
        self.t_lon.append((lons[:-1] + lons[1:]) / 2)
        self.t_lat.append((lats[:-1] + lats[1:]) / 2)
        self.t_km.append(longueurs_km(lons, lats))
        self.t_classe.append(np.full(len(lons) - 1, classe, dtype=np.int8))
        self.t_rn.append(np.full(len(lons) - 1, rn, dtype=bool))
        self.taille += len(lons) - 1
        if self.taille >= TAILLE_TAMPON:
            self.vider()

    def vider(self) -> None:
        if not self.taille:
            return
        lon, lat, km = np.concatenate(self.t_lon), np.concatenate(self.t_lat), np.concatenate(self.t_km)
        classe, rn = np.concatenate(self.t_classe), np.concatenate(self.t_rn)
        codes = self.grille.indices(lon, lat)
        for k in range(len(CLASSES)):
            dans = classe == k
            self.km[k] += np.bincount(codes[dans], weights=km[dans], minlength=self.n + 1)
        self.km_rn += np.bincount(codes[rn], weights=km[rn], minlength=self.n + 1)
        self._vider_tampons()


def lire_pbf(chemin: Path, cumuls: Cumuls) -> tuple[list[dict], str | None]:
    """Parcourt les voies `highway` ; renvoie le tracé des grands axes et la date de l'extrait."""
    import osmium

    trace: list[dict] = []
    processeur = osmium.FileProcessor(str(chemin)).with_locations().with_filter(osmium.filter.KeyFilter("highway"))
    date = processeur.header.get("osmosis_replication_timestamp") or None
    for objet in processeur:
        if not objet.is_way():
            continue
        valeur = objet.tags.get("highway")
        classe = CLASSE_DE.get(valeur)
        if classe is None:
            continue
        try:
            points = [(n.location.lon, n.location.lat) for n in objet.nodes if n.location.valid()]
        except osmium.InvalidLocationError:
            continue
        if len(points) < 2:
            continue
        lons = np.fromiter((p[0] for p in points), dtype=np.float64, count=len(points))
        lats = np.fromiter((p[1] for p in points), dtype=np.float64, count=len(points))
        ref = objet.tags.get("ref")
        cumuls.ajouter(classe, est_route_nationale(ref), lons, lats)
        if valeur in TRACE:
            trace.append({
                "type": "Feature",
                "properties": {"nom": objet.tags.get("name:fr") or objet.tags.get("name") or ref or CLASSES[classe][1],
                               "ref": ref, "nom_ar": objet.tags.get("name:ar"), "type": CLASSES[classe][1],
                               "longueur_km": round(float(longueurs_km(lons, lats).sum()), 2)},
                "geometry": {"type": "LineString", "coordinates": alleger(points)},
            })
    cumuls.vider()
    return trace, date


def population_wilayas(cache: Path) -> tuple[dict[str, float], int | None]:
    """Population de la dernière année estimée par wilaya (donnée `population-wilayas`)."""
    url = f"{URL_API}/v1/datasets/population-wilayas/download?format=json&file=population-wilayas&inline=1"
    try:
        lignes = json.loads(telecharger(url, cache / "population-wilayas.json").read_text(encoding="utf-8"))
    except Exception as erreur:  # la colonne « pour 1 000 habitants » est alors vide
        print(f"Population des wilayas indisponible ({erreur}).")
        return {}, None
    estimees = [l for l in lignes if l.get("type") == "estimation"]
    if not estimees:
        return {}, None
    annee = max(int(l["annee"]) for l in estimees)
    return {l["code_wilaya"]: float(l["valeur"]) for l in estimees if int(l["annee"]) == annee}, annee


def colonnes_km(km: np.ndarray, km_rn: float, surface: float) -> dict:
    """Colonnes communes aux tableaux : km par classe, total hors pistes, routes nationales, densité."""
    total = float(km[:K_PISTES].sum())
    sortie = {f"{cle}_km": arrondi(km[k], 1) for k, (cle, *_) in enumerate(CLASSES)}
    sortie["routes_km"] = arrondi(total, 1)
    sortie["routes_nationales_km"] = arrondi(km_rn, 1)
    sortie["densite_km_pour_100km2"] = arrondi(total / surface * 100, 1) if surface > 0 else None
    return sortie


def calculer(options) -> dict:
    communes = charger_communes(options.cache)
    n = len(communes)
    chemin = options.pbf or telecharger(URL_PBF, options.cache / "algeria-latest.osm.pbf")
    cumuls = Cumuls(n, Grille(communes))
    trace, date_extrait = lire_pbf(chemin, cumuls)
    population, annee_population = population_wilayas(options.cache)
    return publier(communes, cumuls, trace, date_extrait, population, annee_population, options.sortie)


def publier(communes: Communes, cumuls: Cumuls, trace: list[dict], date_extrait: str | None,
            population: dict[str, float], annee_population: int | None, sortie: Path) -> dict:
    sortie.mkdir(parents=True, exist_ok=True)
    n = len(communes)
    surfaces = np.array([0.0] + [surface_km2(communes.entites[i]["geometry"]) for i in range(n)])

    tableau_communes = []
    par_wilaya: dict[str, list[int]] = {}
    for i in range(n):
        identite = communes.proprietes(i)
        par_wilaya.setdefault(identite["code_wilaya"], []).append(i + 1)
        km = cumuls.km[:, i + 1]
        tableau_communes.append({
            **{k: v for k, v in identite.items() if k != "code_postal"},
            "surface_km2": arrondi(surfaces[i + 1], 1),
            "grandes_routes_km": arrondi(km[list(GRANDES)].sum(), 1),
            **colonnes_km(km, cumuls.km_rn[i + 1], surfaces[i + 1]),
        })

    wilayas = []
    for code in sorted(par_wilaya):
        w = communes.wilayas[int(code)]
        indices = par_wilaya[code]
        km = cumuls.km[:, indices].sum(axis=1)
        surface = surfaces[indices].sum()
        pop = population.get(code)
        total = float(km[:K_PISTES].sum())
        wilayas.append({
            "code_wilaya": code, "wilaya": w["name_fr"], "wilaya_ar": w["name_ar"],
            "surface_km2": arrondi(surface, 0),
            **colonnes_km(km, cumuls.km_rn[indices].sum(), surface),
            "routes_km_pour_1000_hab": arrondi(total / pop * 1000, 2) if pop else None,
        })

    toutes = list(range(1, n + 1))
    km_national = cumuls.km[:, toutes].sum(axis=1)
    total_national = float(km_national[:K_PISTES].sum())
    nationale = [
        {"classe": fr, "classe_en": en, "classe_ar": ar, "ordre": k + 1, "longueur_km": arrondi(km_national[k], 0),
         "part_du_reseau_pct": arrondi(km_national[k] / total_national * 100, 1) if k < K_PISTES and total_national else None,
         "nb_troncons": int(cumuls.troncons[k])}
        for k, (_, fr, en, ar, _) in enumerate(CLASSES)
    ]

    ecrire(sortie, "routes-wilayas", wilayas)
    ecrire(sortie, "routes-communes", tableau_communes)
    ecrire(sortie, "routes-nationale", nationale)
    ecrire_geojson(sortie, "grands-axes", trace)

    surface_totale = float(surfaces[1:].sum())
    pop_totale = sum(population.values())
    denses = sorted((w for w in wilayas if w["densite_km_pour_100km2"] is not None), key=lambda w: -w["densite_km_pour_100km2"])
    autoroutes = sorted(wilayas, key=lambda w: -(w["autoroutes_km"] or 0))
    hors = float(cumuls.km[:, 0].sum())
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "date_extrait": date_extrait,
        "nb_communes": n,
        "nb_wilayas": len(wilayas),
        "surface_km2": arrondi(surface_totale, 0),
        "km_par_classe": {cle: arrondi(km_national[k], 0) for k, (cle, *_) in enumerate(CLASSES)},
        "routes_km": arrondi(total_national, 0),
        "routes_nationales_km": arrondi(cumuls.km_rn[toutes].sum(), 0),
        "densite_km_pour_100km2": arrondi(total_national / surface_totale * 100, 1) if surface_totale else None,
        "annee_population": annee_population,
        "routes_km_pour_1000_hab": arrondi(total_national / pop_totale * 1000, 2) if pop_totale else None,
        "hors_communes_km": arrondi(hors, 0),
        "nb_troncons_grands_axes": len(trace),
        "wilayas_les_plus_denses": [{"wilaya": w["wilaya"], "densite_km_pour_100km2": w["densite_km_pour_100km2"]} for w in denses[:5]],
        "wilayas_les_moins_denses": [{"wilaya": w["wilaya"], "densite_km_pour_100km2": w["densite_km_pour_100km2"]} for w in denses[-3:][::-1]],
        "wilayas_plus_d_autoroutes": [{"wilaya": w["wilaya"], "autoroutes_km": w["autoroutes_km"]} for w in autoroutes[:5]],
        "nb_lignes": {"routes-wilayas": len(wilayas), "routes-communes": n, "routes-nationale": len(nationale), "grands-axes": len(trace)},
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return rapport


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--pbf", type=Path, default=None, help="extrait OpenStreetMap déjà téléchargé")
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie")
    options = arguments.parse_args()
    rapport = calculer(options)
    print(json.dumps(rapport, ensure_ascii=False, indent=1)[:4000])


if __name__ == "__main__":
    main()
