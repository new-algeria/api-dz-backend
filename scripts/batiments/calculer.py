"""
Bâtiments par commune : Google Open Buildings v3 (empreintes de bâtiments détectées sur images satellite).

    python scripts/batiments/calculer.py [--cache DOSSIER] [--sortie DOSSIER] [--tuiles 0db,13d] [--garder]

Les 19 tuiles S2 (niveau 4) qui recouvrent l'Algérie sont téléchargées une à une (≈ 2,4 Go compressés en tout, CC BY 4.0
ou ODbL au choix de l'utilisateur), lues par blocs (latitude, longitude, surface, confiance seulement : la géométrie
n'est jamais conservée), puis supprimées sauf avec --garder. Chaque bâtiment est rattaché à sa commune par une grille
des communes de 0,002° (≈ 200 m) : contours, noms, daïras et codes postaux de la donnée `divisions-administratives`
de data-dz (GeoAlgeria, ODbL), lus comme dans scripts/communes.

Seuil de confiance : 0,75 (détections les plus sûres, recommandé par Google pour un usage général) ; le nombre de
toutes les détections publiées (≥ 0,65) est donné à part. Population par commune : donnée `population-communes` de
data-dz si elle est publiée (WorldPop 2025), sinon la colonne « pour 1 000 habitants » reste vide.

Écrit dans le dossier de sortie (par défaut scripts/batiments/sortie/, ignoré par git) les fichiers de la donnée et
rapport.json, lu par publier.ts.
"""

from __future__ import annotations

import argparse
import json
import math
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
ecrire, ecrire_geojson, geometrie_arrondie, nombre_fr = _c.ecrire, _c.ecrire_geojson, _c.geometrie_arrondie, _c.nombre_fr
surface_km2, telecharger = _c.surface_km2, _c.telecharger

AGENT = "data-dz-batiments/1.0 (+https://github.com/new-algeria/api-dz-backend)"
URL_TUILE = "https://storage.googleapis.com/open-buildings-data/v3/polygons_s2_level_4_gzip/{jeton}_buildings.csv.gz"
# Tuiles S2 de niveau 4 qui touchent l'Algérie (fichier score_thresholds_s2_level_4.csv d'Open Buildings).
TUILES = ("0d9", "125", "119", "13b", "0e7", "121", "0dd", "117", "12f", "0d1", "0d7", "0db", "0df", "123", "11f", "131",
          "129", "13d", "127")
SEUIL_CONFIANCE = 0.75
PAS = 0.002  # degrés : grille des communes (≈ 200 m)
CADRE = (-8.70, 18.90, 12.00, 37.15)  # ouest, sud, est, nord
CLASSES = ((0, 50, "moins_50m2", "Moins de 50 m²"), (50, 150, "50_150m2", "50 à 150 m²"),
           (150, 500, "150_500m2", "150 à 500 m²"), (500, math.inf, "500m2_et_plus", "500 m² et plus"))
TAILLE_BLOC = 1_000_000


class Cumuls:
    """Totaux par indice de commune (0 = hors communes)."""

    def __init__(self, n: int):
        self.n = n
        self.toutes = np.zeros(n + 1)
        self.nombre = np.zeros(n + 1)
        self.surface = np.zeros(n + 1)
        self.classes = np.zeros((len(CLASSES), n + 1))
        self.surface_classes = np.zeros((len(CLASSES), n + 1))

    def ajouter(self, codes: np.ndarray, surfaces: np.ndarray, confiances: np.ndarray) -> None:
        m = self.n + 1
        self.toutes += np.bincount(codes, minlength=m)
        surs = confiances >= SEUIL_CONFIANCE
        c, s = codes[surs], surfaces[surs]
        self.nombre += np.bincount(c, minlength=m)
        self.surface += np.bincount(c, weights=s, minlength=m)
        for k, (bas, haut, *_ ) in enumerate(CLASSES):
            dans = (s >= bas) & (s < haut)
            self.classes[k] += np.bincount(c[dans], minlength=m)
            self.surface_classes[k] += np.bincount(c[dans], weights=s[dans], minlength=m)


def grille_communes(communes: Communes) -> np.ndarray:
    from rasterio.transform import from_origin

    ouest, sud, est, nord = CADRE
    largeur, hauteur = round((est - ouest) / PAS), round((nord - sud) / PAS)
    return communes.codes(hauteur, largeur, from_origin(ouest, nord, PAS, PAS))


def indices(grille: np.ndarray, lats: np.ndarray, lons: np.ndarray) -> np.ndarray:
    """Indice de commune de chaque point (0 hors du cadre ou hors communes)."""
    ouest, _, _, nord = CADRE
    lignes = np.floor((nord - lats) / PAS).astype(np.int64)
    colonnes = np.floor((lons - ouest) / PAS).astype(np.int64)
    dedans = (lignes >= 0) & (lignes < grille.shape[0]) & (colonnes >= 0) & (colonnes < grille.shape[1])
    codes = np.zeros(len(lats), dtype=np.int64)
    codes[dedans] = grille[lignes[dedans], colonnes[dedans]]
    return codes


def lire_tuile(chemin: Path, grille: np.ndarray, cumuls: Cumuls) -> dict:
    import pandas as pd

    ouest, sud, est, nord = CADRE
    lues = dans_cadre = 0
    for bloc in pd.read_csv(chemin, usecols=[0, 1, 2, 3], header=0, names=["lat", "lon", "surface", "confiance"],
                            dtype="float64", chunksize=TAILLE_BLOC, compression="gzip"):
        lues += len(bloc)
        lats, lons = bloc["lat"].to_numpy(), bloc["lon"].to_numpy()
        cadre = (lats >= sud) & (lats < nord) & (lons >= ouest) & (lons < est)
        if not cadre.any():
            continue
        dans_cadre += int(cadre.sum())
        codes = indices(grille, lats[cadre], lons[cadre])
        cumuls.ajouter(codes, bloc["surface"].to_numpy()[cadre], bloc["confiance"].to_numpy()[cadre])
    return {"lues": lues, "dans_cadre": dans_cadre}


def population_communes(cache: Path) -> tuple[dict[str, float], int | None]:
    """Population 2025 par code de commune (donnée `population-communes`), ou rien si elle n'est pas publiée."""
    url = f"{URL_API}/v1/datasets/population-communes/download?format=json&file=population-communes-tableau&inline=1"
    try:
        chemin = telecharger(url, cache / "population-communes-tableau.json")
        lignes = json.loads(chemin.read_text(encoding="utf-8"))
    except Exception as erreur:  # donnée absente ou API injoignable : la colonne reste vide
        print(f"Population par commune indisponible ({erreur}) : colonne « pour 1 000 habitants » vide.")
        return {}, None
    cles = [c for c in lignes[0] if c.startswith("population_")] if lignes else []
    annees = sorted(int(c.split("_")[1]) for c in cles if c.split("_")[1].isdigit())
    annee = 2025 if 2025 in annees else (annees[-1] if annees else None)
    if annee is None:
        return {}, None
    return {str(l["code_commune"]): float(l[f"population_{annee}"]) for l in lignes if l.get(f"population_{annee}")}, annee


def chiffres_de(nombre, surface_m2, classes, toutes, superficie_km2, population) -> dict:
    surface_bat_km2 = surface_m2 / 1e6
    return {
        "batiments": int(nombre),
        "surface_batiments_km2": arrondi(surface_bat_km2, 3),
        "surface_moyenne_batiment_m2": arrondi(surface_m2 / nombre, 0) if nombre else None,
        "batiments_par_km2": arrondi(nombre / superficie_km2, 1) if superficie_km2 > 0 else None,
        "part_batie_pct": arrondi(surface_bat_km2 / superficie_km2 * 100, 2) if superficie_km2 > 0 else None,
        "batiments_pour_1000_hab": arrondi(nombre / population * 1000, 1) if population else None,
        **{f"batiments_{cle}": int(classes[k]) for k, (_, _, cle, _) in enumerate(CLASSES)},
        "detections_toutes_confiances": int(toutes),
        "surface_km2": arrondi(superficie_km2, 1),
    }


def publier(communes: Communes, cumuls: Cumuls, population: dict[str, float], annee_pop: int | None, sortie: Path,
            tuiles: dict) -> dict:
    sortie.mkdir(parents=True, exist_ok=True)
    n = len(communes)
    superficies = [surface_km2(e["geometry"]) for e in communes.entites]
    rangs = {int(i): r + 1 for r, i in enumerate(np.argsort(-cumuls.nombre[1:], kind="stable"))}

    entites, tableau = [], []
    par_wilaya: dict[str, dict] = {}
    for i in range(n):
        identite = communes.proprietes(i)
        pop = population.get(identite["code_commune"])
        chiffres = chiffres_de(cumuls.nombre[i + 1], cumuls.surface[i + 1], cumuls.classes[:, i + 1],
                               cumuls.toutes[i + 1], superficies[i], pop)
        chiffres["rang_national"] = rangs[i]
        moyenne = f" · {nombre_fr(chiffres['surface_moyenne_batiment_m2'])} m² en moyenne" if chiffres["batiments"] else ""
        resume = f"{nombre_fr(chiffres['batiments'])} bâtiments détectés{moyenne}"
        resume_ar = f"{chiffres['batiments']} مبنى مرصود"
        entites.append({
            "type": "Feature",
            "properties": {"commune": identite["commune"], "resume": resume, "commune_ar": identite["commune_ar"],
                           "resume_ar": resume_ar, **{k: v for k, v in identite.items() if k not in ("commune", "commune_ar")},
                           **chiffres},
            "geometry": geometrie_arrondie(communes.entites[i]["geometry"]),
        })
        tableau.append({**identite, **chiffres})
        w = par_wilaya.setdefault(identite["code_wilaya"], {
            "code_wilaya": identite["code_wilaya"], "wilaya": identite["wilaya"], "wilaya_ar": identite["wilaya_ar"],
            "nombre": 0.0, "surface": 0.0, "classes": np.zeros(len(CLASSES)), "toutes": 0.0, "superficie": 0.0,
            "population": 0.0, "communes": 0, "communes_pop": 0})
        w["nombre"] += cumuls.nombre[i + 1]
        w["surface"] += cumuls.surface[i + 1]
        w["classes"] += cumuls.classes[:, i + 1]
        w["toutes"] += cumuls.toutes[i + 1]
        w["superficie"] += superficies[i]
        w["communes"] += 1
        if pop:
            w["population"] += pop
            w["communes_pop"] += 1

    wilayas = []
    for code in sorted(par_wilaya):
        w = par_wilaya[code]
        pop = w["population"] if w["communes_pop"] == w["communes"] else None
        wilayas.append({"code_wilaya": code, "wilaya": w["wilaya"], "wilaya_ar": w["wilaya_ar"],
                        **chiffres_de(w["nombre"], w["surface"], w["classes"], w["toutes"], w["superficie"], pop)})
    for r, ligne in enumerate(sorted(wilayas, key=lambda l: -l["batiments"])):
        ligne["rang_national"] = r + 1

    total, surface_tot = float(cumuls.nombre[1:].sum()), float(cumuls.surface[1:].sum())
    tailles = []
    for k, (_, _, _, libelle) in enumerate(CLASSES):
        nb, surf = float(cumuls.classes[k, 1:].sum()), float(cumuls.surface_classes[k, 1:].sum())
        tailles.append({"taille": libelle, "batiments": int(nb), "part_batiments_pct": arrondi(nb / total * 100, 1) if total else None,
                        "surface_batiments_km2": arrondi(surf / 1e6, 1),
                        "part_surface_pct": arrondi(surf / surface_tot * 100, 1) if surface_tot else None})

    ecrire_geojson(sortie, "batiments-communes", entites)
    ecrire(sortie, "batiments-communes-tableau", tableau)
    ecrire(sortie, "batiments-wilayas", wilayas)
    ecrire(sortie, "batiments-par-taille", tailles)

    abrege = lambda l, *cles: {"nom": l.get("commune") or l["wilaya"], "wilaya": l["wilaya"], **{c: l[c] for c in cles}}
    denses = sorted((l for l in tableau if l["batiments_par_km2"] is not None and l["batiments"] >= 1000),
                    key=lambda l: -l["batiments_par_km2"])
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "nb_communes": n,
        "nb_wilayas": len(wilayas),
        "seuil_confiance": SEUIL_CONFIANCE,
        "batiments": int(total),
        "detections_toutes_confiances": int(cumuls.toutes[1:].sum()),
        "surface_batiments_km2": arrondi(surface_tot / 1e6, 1),
        "surface_moyenne_m2": arrondi(surface_tot / total, 0) if total else None,
        "hors_communes": int(cumuls.nombre[0]),  # cadre rectangulaire : surtout les pays voisins
        "communes_sans_batiment": int((cumuls.nombre[1:] == 0).sum()),
        "annee_population": annee_pop,
        "communes_avec_population": sum(1 for l in tableau if l["batiments_pour_1000_hab"] is not None),
        "tailles": tailles,
        "premieres_communes": [abrege(l, "batiments") for l in sorted(tableau, key=lambda l: -l["batiments"])[:5]],
        "communes_les_plus_denses": [abrege(l, "batiments_par_km2") for l in denses[:5]],
        "premieres_wilayas": [abrege(l, "batiments") for l in sorted(wilayas, key=lambda l: -l["batiments"])[:5]],
        "tuiles": tuiles,
        "nb_lignes": {"batiments-communes": n, "batiments-communes-tableau": n, "batiments-wilayas": len(wilayas),
                      "batiments-par-taille": len(tailles)},
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return rapport


def telecharger_tuile(jeton: str, cache: Path) -> Path:
    destination = cache / f"{jeton}_buildings.csv.gz"
    if destination.exists():
        return destination
    cache.mkdir(parents=True, exist_ok=True)
    temporaire = destination.with_suffix(".part")
    for essai in range(4):
        try:
            requete = urllib.request.Request(URL_TUILE.format(jeton=jeton), headers={"User-Agent": AGENT})
            with urllib.request.urlopen(requete, timeout=120) as reponse, open(temporaire, "wb") as fichier:
                while morceau := reponse.read(1 << 22):
                    fichier.write(morceau)
            temporaire.rename(destination)
            return destination
        except OSError as erreur:
            print(f"  tuile {jeton} : {erreur}, nouvel essai…")
            if essai == 3:
                raise
    return destination


def main() -> None:
    analyseur = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    analyseur.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    analyseur.add_argument("--sortie", type=Path, default=DOSSIER / "sortie")
    analyseur.add_argument("--tuiles", help="Essai : seulement ces tuiles (jetons séparés par des virgules)")
    analyseur.add_argument("--garder", action="store_true", help="Garder les tuiles téléchargées dans le cache")
    options = analyseur.parse_args()

    communes = charger_communes(options.cache)
    grille = grille_communes(communes)
    print(f"{len(communes)} communes rasterisées sur une grille {grille.shape[1]} × {grille.shape[0]}.")
    population, annee_pop = population_communes(options.cache)
    cumuls = Cumuls(len(communes))
    jetons = options.tuiles.split(",") if options.tuiles else TUILES
    tuiles = {}
    for jeton in jetons:
        chemin = telecharger_tuile(jeton, options.cache)
        tuiles[jeton] = lire_tuile(chemin, grille, cumuls)
        print(f"  tuile {jeton} : {tuiles[jeton]['lues']} bâtiments lus, {tuiles[jeton]['dans_cadre']} dans le cadre de l'Algérie")
        if not options.garder:
            chemin.unlink()
    rapport = publier(communes, cumuls, population, annee_pop, options.sortie, tuiles)
    print(f"{rapport['batiments']} bâtiments (confiance ≥ {SEUIL_CONFIANCE}), {rapport['surface_batiments_km2']} km² bâtis, "
          f"{rapport['hors_communes']} hors des communes.")


if __name__ == "__main__":
    main()
