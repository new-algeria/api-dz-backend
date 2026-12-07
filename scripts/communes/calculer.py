"""
Données par commune (1 541 communes) : population et accès aux soins.

    python scripts/communes/calculer.py population  [--annees 2015-2030] [--cache DOSSIER] [--sortie DOSSIER]
    python scripts/communes/calculer.py acces-soins [--annee 2020]       [--cache DOSSIER] [--sortie DOSSIER]
    python scripts/communes/calculer.py acces-villes [--annee 2015]      [--cache DOSSIER] [--sortie DOSSIER]

Contours, noms, daïras et codes postaux des communes : donnée `divisions-administratives` de data-dz
(GeoAlgeria, ODbL), fichier `commune-boundaries`, lu par l'API publique.

- population : grilles WorldPop « Global 2 » (R2025A, 100 m, CC BY 4.0) additionnées dans chaque commune, de 2015 à
  2030 (2026 et après : projections). Publie `population-communes`.
- acces-soins : cartes du temps de trajet jusqu'à l'hôpital ou la clinique le plus proche (Malaria Atlas Project,
  Weiss et al. 2020, 2019, ≈ 1 km, CC BY 3.0), en voiture et à pied, moyennées dans chaque commune en pondérant par
  la population WorldPop de la même époque. Publie `acces-soins-communes`.
- acces-villes : carte du temps de trajet jusqu'à la ville de 50 000 habitants ou plus la plus proche (Malaria Atlas
  Project, Weiss et al. 2018, réseau de 2015, ≈ 1 km), moyennée dans chaque commune en pondérant par la population
  WorldPop 2015. Publie `acces-villes-communes`.

Écrit dans le dossier de sortie (par défaut scripts/communes/sortie/<calcul>/, ignoré par git) les fichiers de la
donnée (JSON, CSV, GeoJSON) et rapport.json, lu par publier.ts.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

DOSSIER = Path(__file__).resolve().parent
URL_API = "https://api.data-dz.com"
AGENT = "data-dz-communes/1.0 (+https://github.com/new-algeria/api-dz-backend)"
URL_WORLDPOP = (
    "https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/{annee}/DZA/v1/100m/constrained/"
    "dza_pop_{annee}_CN_100m_R2025A_v1.tif"
)
DOI_WORLDPOP = "https://doi.org/10.5258/SOTON/WP00839"
ANNEE_DERNIERE_ESTIMATION = 2025  # comme scripts/population : les années suivantes sont projetées
URL_MAP = (
    "https://data.malariaatlas.org/geoserver/Accessibility/ows?service=WCS&version=2.0.1&request=GetCoverage"
    "&coverageId={couche}&subset=Long(-9,12.5)&subset=Lat(18.5,37.5)&format=image/geotiff"
)
COUCHES_MAP = {"voiture": "Accessibility__202001_Global_Motorized_Travel_Time_to_Healthcare",
               "pied": "Accessibility__202001_Global_Walking_Only_Travel_Time_To_Healthcare"}
ANNEE_MAP = 2019  # emplacements des hôpitaux et cliniques relevés mi-2019
COUCHE_VILLES = ("Accessibility__201501_Global_Travel_Time_to_Cities", "map-villes-2015.tif")
ANNEE_VILLES = 2015  # réseau routier et villes de 2015 (Weiss et al., 2018)
SEUILS_VILLES = (30, 60, 120)
# Seuils (minutes) des parts de population publiées.
SEUILS = {"voiture": (30, 60), "pied": (60, 120)}
# Tranches du fichier national (minutes, borne haute exclue).
TRANCHES = ((0, 15, "Moins de 15 min"), (15, 30, "15 à 30 min"), (30, 60, "30 min à 1 h"), (60, 120, "1 à 2 h"), (120, math.inf, "Plus de 2 h"))
HAUTEUR_BLOC = 1024
RAYON_TERRE_KM = 6371.0088


# --- Outils -------------------------------------------------------------------------------------------------------


def telecharger(url: str, destination: Path) -> Path:
    """Télécharge une fois (le fichier en cache est réutilisé), en passant par un fichier temporaire."""
    if destination.exists() and destination.stat().st_size > 0:
        return destination
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporaire = destination.with_suffix(destination.suffix + ".part")
    print(f"Téléchargement de {url}", flush=True)
    requete = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(requete, timeout=300) as reponse, open(temporaire, "wb") as fichier:
        while bloc := reponse.read(1 << 20):
            fichier.write(bloc)
    temporaire.replace(destination)
    return destination


def arrondi(valeur: float, decimales: int = 0):
    """Arrondi JSON : None pour une valeur absente, entier sans décimale."""
    if valeur is None or not math.isfinite(valeur):
        return None
    return int(round(valeur)) if decimales == 0 else round(float(valeur), decimales)


def surface_anneau_km2(anneau: list) -> float:
    """Surface (km², signe selon le sens) d'un anneau lon/lat sur la sphère (Chamberlain et Duquette, 2007)."""
    total = 0.0
    for (l1, p1), (l2, p2) in zip(anneau, anneau[1:] + anneau[:1]):
        total += math.radians(l2 - l1) * (2 + math.sin(math.radians(p1)) + math.sin(math.radians(p2)))
    return total * RAYON_TERRE_KM**2 / 2


def surface_km2(geometrie: dict) -> float:
    """Surface d'un Polygon ou MultiPolygon (trous retirés)."""
    polygones = geometrie["coordinates"] if geometrie["type"] == "MultiPolygon" else [geometrie["coordinates"]]
    total = 0.0
    for anneaux in polygones:
        exterieur, *trous = anneaux
        total += abs(surface_anneau_km2(exterieur)) - sum(abs(surface_anneau_km2(t)) for t in trous)
    return total


def emprise(geometrie: dict) -> tuple[float, float, float, float]:
    polygones = geometrie["coordinates"] if geometrie["type"] == "MultiPolygon" else [geometrie["coordinates"]]
    points = [p for anneaux in polygones for p in anneaux[0]]
    lons, lats = [p[0] for p in points], [p[1] for p in points]
    return min(lons), min(lats), max(lons), max(lats)


def ecrire(sortie: Path, nom: str, lignes: list[dict], csv_aussi: bool = True) -> None:
    (sortie / f"{nom}.json").write_text(json.dumps(lignes, ensure_ascii=False) + "\n", encoding="utf-8")
    if csv_aussi:
        with open(sortie / f"{nom}.csv", "w", newline="", encoding="utf-8") as fichier:
            ecrivain = csv.DictWriter(fichier, fieldnames=list(lignes[0]))
            ecrivain.writeheader()
            ecrivain.writerows(lignes)


def ecrire_geojson(sortie: Path, nom: str, entites: list[dict]) -> None:
    contenu = {"type": "FeatureCollection", "features": entites}
    (sortie / f"{nom}.geojson").write_text(json.dumps(contenu, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def nombre_fr(n: float, decimales: int = 0) -> str:
    """« 1 234 567 » ou « 12,5 » (espaces simples, virgule décimale)."""
    texte = f"{n:,.{decimales}f}".replace(",", " ").replace(".", ",")
    return texte


# --- Communes -----------------------------------------------------------------------------------------------------


class Communes:
    """Les 1 541 communes : contours, noms et rasterisation par fenêtre (indice 1..N, 0 = hors communes)."""

    def __init__(self, entites: list[dict], wilayas: dict[int, dict]):
        self.entites = sorted(entites, key=lambda e: int(e["properties"]["code_commune"]))
        self.wilayas = wilayas
        self.emprises = [emprise(e["geometry"]) for e in self.entites]

    def __len__(self) -> int:
        return len(self.entites)

    def proprietes(self, i: int) -> dict:
        """Identité de la commune d'indice i (0..N-1), dans l'ordre des colonnes publiées."""
        p = self.entites[i]["properties"]
        code_wilaya = int(p["wilaya_code"])
        wilaya = self.wilayas[code_wilaya]
        return {
            "commune": p["name_fr"],
            "commune_ar": p["name_ar"],
            "daira": p.get("daira"),
            "wilaya": wilaya["name_fr"],
            "wilaya_ar": wilaya["name_ar"],
            "code_wilaya": f"{code_wilaya:02d}",
            "code_commune": str(p["code_commune"]),
            "code_postal": p.get("postal_code") or None,
        }

    def codes(self, hauteur: int, largeur: int, transformation) -> np.ndarray:
        """Grille (hauteur × largeur) des indices de commune, en ne rasterisant que les communes de la fenêtre."""
        from rasterio.features import rasterize

        ouest, nord = transformation.c, transformation.f
        est, sud = ouest + largeur * transformation.a, nord + hauteur * transformation.e
        formes = [
            (self.entites[i]["geometry"], i + 1)
            for i, (o, s, e, n) in enumerate(self.emprises)
            if o <= est and e >= ouest and s <= nord and n >= sud
        ]
        if not formes:
            return np.zeros((hauteur, largeur), dtype=np.uint16)
        return rasterize(formes, out_shape=(hauteur, largeur), transform=transformation, fill=0, dtype="uint16")


def charger_communes(cache: Path) -> Communes:
    base = f"{URL_API}/v1/datasets/divisions-administratives/download"
    contours = telecharger(f"{base}?format=geojson&file=commune-boundaries&inline=1", cache / "commune-boundaries.geojson")
    noms = telecharger(f"{base}?format=json&file=wilayas&inline=1", cache / "wilayas.json")
    entites = json.loads(contours.read_text(encoding="utf-8"))["features"]
    wilayas = {int(w["code"]): w for w in json.loads(noms.read_text(encoding="utf-8"))["wilayas"]}
    codes = [int(e["properties"]["code_commune"]) for e in entites]
    if len(set(codes)) != len(codes) or len(codes) < 1500:
        sys.exit(f"Contours des communes inattendus : {len(codes)} communes, {len(set(codes))} codes distincts.")
    inconnues = {int(e["properties"]["wilaya_code"]) for e in entites} - set(wilayas)
    if inconnues or len(wilayas) != 69:
        sys.exit(f"Wilayas inconnues dans les contours des communes : {sorted(inconnues)} ({len(wilayas)} wilayas).")
    return Communes(entites, wilayas)


def geometrie_arrondie(geometrie: dict, decimales: int = 4) -> dict:
    """Coordonnées à 4 décimales (≈ 11 m) : fichier plus léger, sans perte visible sur une carte."""

    def arrondir(valeur):
        if isinstance(valeur, (int, float)):
            return round(valeur, decimales)
        return [arrondir(v) for v in valeur]

    return {"type": geometrie["type"], "coordinates": arrondir(geometrie["coordinates"])}


# --- Parcours d'une grille WorldPop -------------------------------------------------------------------------------


def parcourir(chemins: list[Path], communes: Communes, traiter) -> None:
    """Lit les grilles WorldPop (même grille pour toutes) bloc par bloc ; `traiter(k, valeurs, codes, lignes, colonnes,
    transformation)` reçoit, pour chaque grille k, les cellules peuplées du bloc et l'indice de leur commune."""
    import rasterio
    from rasterio.windows import Window, transform as transformation_fenetre

    grilles = [rasterio.open(c) for c in chemins]
    try:
        reference = grilles[0]
        for g in grilles[1:]:
            if (g.width, g.height, g.transform) != (reference.width, reference.height, reference.transform):
                sys.exit(f"La grille {g.name} diffère de {reference.name}.")
        for debut in range(0, reference.height, HAUTEUR_BLOC):
            hauteur = min(HAUTEUR_BLOC, reference.height - debut)
            fenetre = Window(0, debut, reference.width, hauteur)
            transformation = transformation_fenetre(fenetre, reference.transform)
            codes = communes.codes(hauteur, reference.width, transformation)
            for k, grille in enumerate(grilles):
                valeurs = grille.read(1, window=fenetre).astype(np.float64)
                valides = np.isfinite(valeurs) & (valeurs > 0)
                if grille.nodata is not None:
                    valides &= valeurs != grille.nodata
                lignes, colonnes = np.nonzero(valides)
                traiter(k, valeurs[lignes, colonnes], codes[lignes, colonnes], lignes, colonnes, transformation)
    finally:
        for g in grilles:
            g.close()


# --- Population ---------------------------------------------------------------------------------------------------


def calculer_population(options) -> dict:
    debut, _, fin = options.annees.partition("-")
    annees = list(range(int(debut), int(fin or debut) + 1))
    communes = charger_communes(options.cache)
    n = len(communes)
    chemins = [telecharger(URL_WORLDPOP.format(annee=a), options.cache / f"dza_pop_{a}_CN_100m_R2025A_v1.tif") for a in annees]
    totaux = np.zeros((len(annees), n + 1))

    def traiter(k, valeurs, codes, *_):
        totaux[k] += np.bincount(codes, weights=valeurs, minlength=n + 1)

    parcourir(chemins, communes, traiter)
    return publier_population(communes, annees, totaux, options.sortie)


def publier_population(communes: Communes, annees: list[int], totaux: np.ndarray, sortie: Path) -> dict:
    """Fichiers de la donnée `population-communes` à partir des totaux (année × indice de commune, 0 = hors communes)."""
    sortie.mkdir(parents=True, exist_ok=True)
    n = len(communes)
    a_ref = ANNEE_DERNIERE_ESTIMATION if ANNEE_DERNIERE_ESTIMATION in annees else annees[-1]
    i_ref, i_debut, i_fin = annees.index(a_ref), 0, len(annees) - 1
    surfaces = [surface_km2(e["geometry"]) for e in communes.entites]
    reference = totaux[i_ref, 1:]
    rangs = {int(i): r + 1 for r, i in enumerate(np.argsort(-reference, kind="stable"))}

    entites, tableau, annuelle = [], [], []
    for i in range(n):
        identite = communes.proprietes(i)
        pop = {a: arrondi(totaux[k, i + 1]) for k, a in enumerate(annees)}
        densite = pop[a_ref] / surfaces[i] if surfaces[i] > 0 else math.nan
        evolution = (pop[a_ref] / pop[annees[i_debut]] - 1) * 100 if pop[annees[i_debut]] else math.nan
        chiffres = {
            f"population_{a_ref}": pop[a_ref],
            f"population_{annees[i_debut]}": pop[annees[i_debut]],
            f"population_{annees[i_fin]}": pop[annees[i_fin]],
            f"evolution_{annees[i_debut]}_{a_ref}_pct": arrondi(evolution, 1),
            "surface_km2": arrondi(surfaces[i], 1),
            "densite_hab_km2": arrondi(densite, 1),
            "rang_national": rangs[i],
        }
        code_postal = f" · code postal {identite['code_postal']}" if identite["code_postal"] else ""
        resume = f"{nombre_fr(pop[a_ref])} habitants en {a_ref} (estimation) · {nombre_fr(densite, 0)} hab./km²{code_postal}"
        resume_ar = f"{pop[a_ref]} نسمة سنة {a_ref} (تقدير)" + (f" · الرمز البريدي {identite['code_postal']}" if identite["code_postal"] else "")
        proprietes = {
            "commune": identite["commune"],
            "resume": resume,
            "commune_ar": identite["commune_ar"],
            "resume_ar": resume_ar,
            **{k: v for k, v in identite.items() if k not in ("commune", "commune_ar")},
            **chiffres,
        }
        entites.append({"type": "Feature", "properties": proprietes, "geometry": geometrie_arrondie(communes.entites[i]["geometry"])})
        tableau.append({**identite, **chiffres})
        for a in annees:
            annuelle.append(
                {
                    "code_commune": identite["code_commune"],
                    "commune": identite["commune"],
                    "code_wilaya": identite["code_wilaya"],
                    "wilaya": identite["wilaya"],
                    "annee": a,
                    "valeur": pop[a],
                    "unite": "habitants",
                    "type": "estimation" if a <= ANNEE_DERNIERE_ESTIMATION else "projection",
                }
            )

    # Série nationale (format long, une seule colonne texte `indicateur` : courbe avec sélecteur de série).
    nationale = []
    for k, a in enumerate(annees):
        pops = totaux[k, 1:]
        for indicateur, valeur, unite in (
            ("Population des 1 541 communes", float(pops.sum()), "habitants"),
            ("Communes de plus de 100 000 habitants", float((pops >= 100_000).sum()), "communes"),
            ("Communes de moins de 5 000 habitants", float((pops < 5_000).sum()), "communes"),
        ):
            nationale.append({"annee": a, "indicateur": indicateur, "valeur": arrondi(valeur), "unite": unite,
                              "type": "estimation" if a <= ANNEE_DERNIERE_ESTIMATION else "projection"})

    ecrire_geojson(sortie, "population-communes", entites)
    ecrire(sortie, "population-communes-tableau", tableau)
    ecrire(sortie, "population-communes-annuelle", annuelle)
    ecrire(sortie, "population-communes-nationale", nationale)

    total_ref = float(totaux[i_ref].sum())
    hors = float(totaux[i_ref, 0])
    ordre = sorted(tableau, key=lambda l: -l[f"population_{a_ref}"])
    par_densite = sorted((l for l in tableau if l["densite_hab_km2"] is not None), key=lambda l: -l["densite_hab_km2"])
    croissance = sorted(
        (l for l in tableau if l[f"evolution_{annees[i_debut]}_{a_ref}_pct"] is not None and l[f"population_{a_ref}"] >= 20_000),
        key=lambda l: -l[f"evolution_{annees[i_debut]}_{a_ref}_pct"],
    )
    abrege = lambda l, *cles: {"commune": l["commune"], "wilaya": l["wilaya"], **{c: l[c] for c in cles}}
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "premiere_annee": annees[0],
        "derniere_annee": annees[-1],
        "annee_reference": a_ref,
        "derniere_annee_estimee": ANNEE_DERNIERE_ESTIMATION,
        "nb_communes": n,
        "nb_codes_postaux": sum(1 for l in tableau if l["code_postal"]),
        "population_reference": arrondi(total_ref - hors),
        "part_hors_communes_pct": arrondi(hors / total_ref * 100, 3) if total_ref else None,
        "surface_totale_km2": arrondi(sum(surfaces)),
        "communes_plus_100000": int((totaux[i_ref, 1:] >= 100_000).sum()),
        "communes_moins_5000": int((totaux[i_ref, 1:] < 5_000).sum()),
        "mediane_population": arrondi(float(np.median(totaux[i_ref, 1:]))),
        "plus_peuplees": [abrege(l, f"population_{a_ref}") for l in ordre[:10]],
        "moins_peuplees": [abrege(l, f"population_{a_ref}") for l in ordre[-5:]],
        "plus_denses": [abrege(l, "densite_hab_km2") for l in par_densite[:5]],
        "plus_forte_croissance": [abrege(l, f"evolution_{annees[i_debut]}_{a_ref}_pct", f"population_{a_ref}") for l in croissance[:5]],
        "nb_lignes": {
            "population-communes": n,
            "population-communes-tableau": n,
            "population-communes-annuelle": len(annuelle),
            "population-communes-nationale": len(nationale),
        },
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return rapport


# --- Accès aux soins ----------------------------------------------------------------------------------------------


class GrilleTemps:
    """Carte de temps de trajet (minutes) du Malaria Atlas Project ; valeur des cellules par coordonnées."""

    def __init__(self, temps: np.ndarray, transformation):
        self.temps = temps
        self.t = transformation

    @classmethod
    def ouvrir(cls, chemin: Path) -> "GrilleTemps":
        import rasterio

        with rasterio.open(chemin) as grille:
            temps = grille.read(1).astype(np.float64)
            if grille.nodata is not None:
                temps[temps == grille.nodata] = np.nan
            temps[temps < 0] = np.nan
            return cls(temps, grille.transform)

    def valeurs(self, lons: np.ndarray, lats: np.ndarray) -> np.ndarray:
        colonnes = np.floor((lons - self.t.c) / self.t.a).astype(np.int64)
        lignes = np.floor((lats - self.t.f) / self.t.e).astype(np.int64)
        dedans = (lignes >= 0) & (lignes < self.temps.shape[0]) & (colonnes >= 0) & (colonnes < self.temps.shape[1])
        sortie = np.full(lons.shape, np.nan)
        sortie[dedans] = self.temps[lignes[dedans], colonnes[dedans]]
        return sortie


class Cumuls:
    """Sommes par commune pour un mode de transport : population mesurée, population × minutes, au-delà des seuils,
    population par tranche nationale."""

    def __init__(self, n: int, seuils: tuple[int, int]):
        self.n, self.seuils = n, seuils
        self.population = np.zeros(n + 1)
        self.minutes = np.zeros(n + 1)
        self.au_dela = np.zeros((len(seuils), n + 1))
        self.tranches = np.zeros(len(TRANCHES))

    def ajouter(self, population: np.ndarray, codes: np.ndarray, temps: np.ndarray) -> None:
        ok = np.isfinite(temps)
        p, c, t = population[ok], codes[ok], temps[ok]
        self.population += np.bincount(c, weights=p, minlength=self.n + 1)
        self.minutes += np.bincount(c, weights=p * t, minlength=self.n + 1)
        for j, seuil in enumerate(self.seuils):
            plus = t > seuil
            self.au_dela[j] += np.bincount(c[plus], weights=p[plus], minlength=self.n + 1)
        dans_communes = c > 0
        for j, (bas, haut, _) in enumerate(TRANCHES):
            self.tranches[j] += p[dans_communes & (t >= bas) & (t < haut)].sum()

    def moyenne(self, indices) -> float:
        pop = self.population[indices].sum()
        return self.minutes[indices].sum() / pop if pop > 0 else math.nan

    def part(self, j: int, indices) -> float:
        pop = self.population[indices].sum()
        return self.au_dela[j][indices].sum() / pop * 100 if pop > 0 else math.nan


def calculer_acces_soins(options) -> dict:
    communes = charger_communes(options.cache)
    n = len(communes)
    grilles = {mode: GrilleTemps.ouvrir(telecharger(URL_MAP.format(couche=couche), options.cache / f"map-{couche.split('Global_')[-1]}.tif"))
               for mode, couche in COUCHES_MAP.items()}
    chemin = telecharger(URL_WORLDPOP.format(annee=options.annee), options.cache / f"dza_pop_{options.annee}_CN_100m_R2025A_v1.tif")
    cumuls = {mode: Cumuls(n, SEUILS[mode]) for mode in grilles}
    population = np.zeros(n + 1)

    def traiter(_k, valeurs, codes, lignes, colonnes, t):
        lons = t.c + (colonnes + 0.5) * t.a
        lats = t.f + (lignes + 0.5) * t.e
        population[:] += np.bincount(codes, weights=valeurs, minlength=n + 1)
        for mode, grille in grilles.items():
            cumuls[mode].ajouter(valeurs, codes, grille.valeurs(lons, lats))

    parcourir([chemin], communes, traiter)
    return publier_acces_soins(communes, population, cumuls, options.annee, options.sortie)


def metriques(cumuls: dict[str, Cumuls], indices) -> dict:
    v, p = cumuls["voiture"], cumuls["pied"]
    return {
        "temps_voiture_minutes": arrondi(v.moyenne(indices), 1),
        "temps_pied_minutes": arrondi(p.moyenne(indices), 0),
        f"part_voiture_plus_{v.seuils[0]}min_pct": arrondi(v.part(0, indices), 1),
        f"part_voiture_plus_{v.seuils[1]}min_pct": arrondi(v.part(1, indices), 1),
        f"part_pied_plus_{p.seuils[0]}min_pct": arrondi(p.part(0, indices), 1),
        f"part_pied_plus_{p.seuils[1]}min_pct": arrondi(p.part(1, indices), 1),
    }


def duree_fr(minutes) -> str:
    if minutes is None:
        return "—"
    if minutes < 60:
        return f"{nombre_fr(minutes, 0)} min"
    h, m = divmod(int(round(minutes)), 60)
    return f"{h} h {m:02d}" if m else f"{h} h"


def publier_acces_soins(communes: Communes, population: np.ndarray, cumuls: dict[str, Cumuls], annee_pop: int, sortie: Path) -> dict:
    sortie.mkdir(parents=True, exist_ok=True)
    n = len(communes)
    v_seuils, p_seuils = SEUILS["voiture"], SEUILS["pied"]
    cle_v60 = f"part_voiture_plus_{v_seuils[1]}min_pct"
    cle_v30 = f"part_voiture_plus_{v_seuils[0]}min_pct"
    entites, tableau = [], []
    for i in range(n):
        identite = communes.proprietes(i)
        m = metriques(cumuls, [i + 1])
        chiffres = {f"population_{annee_pop}": arrondi(population[i + 1]), **m}
        resume = (f"Hôpital ou clinique le plus proche : {duree_fr(m['temps_voiture_minutes'])} en voiture, "
                  f"{duree_fr(m['temps_pied_minutes'])} à pied (moyennes estimées)")
        minutes_ar = lambda valeur: "—" if valeur is None else str(int(round(valeur)))
        resume_ar = (f"أقرب مستشفى أو عيادة: {minutes_ar(m['temps_voiture_minutes'])} دقيقة بالسيارة، "
                     f"{minutes_ar(m['temps_pied_minutes'])} دقيقة مشيًا (تقديرات)")
        proprietes = {
            "commune": identite["commune"],
            "resume": resume,
            "commune_ar": identite["commune_ar"],
            "resume_ar": resume_ar,
            **{k: val for k, val in identite.items() if k not in ("commune", "commune_ar")},
            **chiffres,
        }
        entites.append({"type": "Feature", "properties": proprietes, "geometry": geometrie_arrondie(communes.entites[i]["geometry"])})
        tableau.append({**identite, **chiffres})

    # Par wilaya : moyennes pondérées sur toutes les cellules peuplées des communes de la wilaya.
    par_wilaya: dict[str, list[int]] = {}
    for i in range(n):
        par_wilaya.setdefault(communes.proprietes(i)["code_wilaya"], []).append(i + 1)
    wilayas = []
    for code in sorted(par_wilaya):
        w = communes.wilayas[int(code)]
        indices = par_wilaya[code]
        wilayas.append({"code_wilaya": code, "wilaya": w["name_fr"], "wilaya_ar": w["name_ar"],
                        f"population_{annee_pop}": arrondi(population[indices].sum()), **metriques(cumuls, indices)})

    toutes = list(range(1, n + 1))
    total_v = cumuls["voiture"].tranches.sum()
    total_p = cumuls["pied"].tranches.sum()
    nationale = [
        {
            "tranche": libelle,
            "ordre": j + 1,
            "population_voiture": arrondi(cumuls["voiture"].tranches[j]),
            "part_voiture_pct": arrondi(cumuls["voiture"].tranches[j] / total_v * 100, 1) if total_v else None,
            "population_pied": arrondi(cumuls["pied"].tranches[j]),
            "part_pied_pct": arrondi(cumuls["pied"].tranches[j] / total_p * 100, 1) if total_p else None,
        }
        for j, (_, _, libelle) in enumerate(TRANCHES)
    ]

    ecrire_geojson(sortie, "acces-soins-communes", entites)
    ecrire(sortie, "acces-soins-communes-tableau", tableau)
    ecrire(sortie, "acces-soins-wilayas", wilayas)
    ecrire(sortie, "acces-soins-nationale", nationale)

    peuplees = [l for l in tableau if (l[f"population_{annee_pop}"] or 0) >= 1_000 and l["temps_voiture_minutes"] is not None]
    loin = sorted(peuplees, key=lambda l: -l["temps_voiture_minutes"])
    w_loin = sorted((w for w in wilayas if w["temps_voiture_minutes"] is not None), key=lambda w: -w["temps_voiture_minutes"])
    w_pres = sorted((w for w in wilayas if w["temps_voiture_minutes"] is not None), key=lambda w: w["temps_voiture_minutes"])
    mesuree = cumuls["voiture"].population[1:].sum()
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "annee_etablissements": ANNEE_MAP,
        "annee_population": annee_pop,
        "nb_communes": n,
        "population": arrondi(population[1:].sum()),
        "part_population_sans_estimation_pct": arrondi((1 - mesuree / population[1:].sum()) * 100, 2) if population[1:].sum() else None,
        "national": metriques(cumuls, toutes),
        "seuils": {"voiture": list(v_seuils), "pied": list(p_seuils)},
        "population_voiture_plus_60min": arrondi(cumuls["voiture"].au_dela[1][1:].sum()),
        "population_voiture_plus_30min": arrondi(cumuls["voiture"].au_dela[0][1:].sum()),
        "communes_moyenne_plus_60min": sum(1 for l in tableau if (l["temps_voiture_minutes"] or 0) > 60),
        "communes_les_plus_eloignees": [{"commune": l["commune"], "wilaya": l["wilaya"], "temps_voiture_minutes": l["temps_voiture_minutes"]} for l in loin[:5]],
        "wilayas_les_plus_eloignees": [{"wilaya": w["wilaya"], "temps_voiture_minutes": w["temps_voiture_minutes"], cle_v60: w[cle_v60]} for w in w_loin[:5]],
        "wilayas_les_mieux_desservies": [{"wilaya": w["wilaya"], "temps_voiture_minutes": w["temps_voiture_minutes"], cle_v30: w[cle_v30]} for w in w_pres[:5]],
        "tranches": nationale,
        "nb_lignes": {
            "acces-soins-communes": n,
            "acces-soins-communes-tableau": n,
            "acces-soins-wilayas": len(wilayas),
            "acces-soins-nationale": len(nationale),
        },
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return rapport


# --- Accès aux villes ---------------------------------------------------------------------------------------------


def calculer_acces_villes(options) -> dict:
    communes = charger_communes(options.cache)
    n = len(communes)
    couche, fichier = COUCHE_VILLES
    grille = GrilleTemps.ouvrir(telecharger(URL_MAP.format(couche=couche), options.cache / fichier))
    chemin = telecharger(URL_WORLDPOP.format(annee=options.annee), options.cache / f"dza_pop_{options.annee}_CN_100m_R2025A_v1.tif")
    cumuls = Cumuls(n, SEUILS_VILLES)
    population = np.zeros(n + 1)

    def traiter(_k, valeurs, codes, lignes, colonnes, t):
        lons = t.c + (colonnes + 0.5) * t.a
        lats = t.f + (lignes + 0.5) * t.e
        population[:] += np.bincount(codes, weights=valeurs, minlength=n + 1)
        cumuls.ajouter(valeurs, codes, grille.valeurs(lons, lats))

    parcourir([chemin], communes, traiter)
    return publier_acces_villes(communes, population, cumuls, options.annee, options.sortie)


def metriques_villes(c: Cumuls, indices) -> dict:
    return {
        "temps_ville_minutes": arrondi(c.moyenne(indices), 1),
        **{f"part_plus_{seuil}min_pct": arrondi(c.part(j, indices), 1) for j, seuil in enumerate(c.seuils)},
    }


def publier_acces_villes(communes: Communes, population: np.ndarray, cumuls: Cumuls, annee_pop: int, sortie: Path) -> dict:
    sortie.mkdir(parents=True, exist_ok=True)
    n = len(communes)
    entites, tableau = [], []
    minutes_ar = lambda valeur: "—" if valeur is None else str(int(round(valeur)))
    for i in range(n):
        identite = communes.proprietes(i)
        m = metriques_villes(cumuls, [i + 1])
        chiffres = {f"population_{annee_pop}": arrondi(population[i + 1]), **m}
        proprietes = {
            "commune": identite["commune"],
            "resume": f"Ville de 50 000 habitants ou plus la plus proche : {duree_fr(m['temps_ville_minutes'])} de trajet (moyenne estimée)",
            "commune_ar": identite["commune_ar"],
            "resume_ar": f"أقرب مدينة يفوق عدد سكانها 50 ألف نسمة: {minutes_ar(m['temps_ville_minutes'])} دقيقة (تقدير)",
            **{k: val for k, val in identite.items() if k not in ("commune", "commune_ar")},
            **chiffres,
        }
        entites.append({"type": "Feature", "properties": proprietes, "geometry": geometrie_arrondie(communes.entites[i]["geometry"])})
        tableau.append({**identite, **chiffres})

    par_wilaya: dict[str, list[int]] = {}
    for i in range(n):
        par_wilaya.setdefault(communes.proprietes(i)["code_wilaya"], []).append(i + 1)
    wilayas = []
    for code in sorted(par_wilaya):
        w = communes.wilayas[int(code)]
        indices = par_wilaya[code]
        wilayas.append({"code_wilaya": code, "wilaya": w["name_fr"], "wilaya_ar": w["name_ar"],
                        f"population_{annee_pop}": arrondi(population[indices].sum()), **metriques_villes(cumuls, indices)})

    total = cumuls.tranches.sum()
    nationale = [
        {"tranche": libelle, "ordre": j + 1, "population": arrondi(cumuls.tranches[j]),
         "part_pct": arrondi(cumuls.tranches[j] / total * 100, 1) if total else None}
        for j, (_, _, libelle) in enumerate(TRANCHES)
    ]

    ecrire_geojson(sortie, "acces-villes-communes", entites)
    ecrire(sortie, "acces-villes-communes-tableau", tableau)
    ecrire(sortie, "acces-villes-wilayas", wilayas)
    ecrire(sortie, "acces-villes-nationale", nationale)

    peuplees = [l for l in tableau if (l[f"population_{annee_pop}"] or 0) >= 1_000 and l["temps_ville_minutes"] is not None]
    loin = sorted(peuplees, key=lambda l: -l["temps_ville_minutes"])
    w_ok = [w for w in wilayas if w["temps_ville_minutes"] is not None]
    mesuree = cumuls.population[1:].sum()
    toutes = list(range(1, n + 1))
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "annee_reseau": ANNEE_VILLES,
        "annee_population": annee_pop,
        "nb_communes": n,
        "population": arrondi(population[1:].sum()),
        "part_population_sans_estimation_pct": arrondi((1 - mesuree / population[1:].sum()) * 100, 2) if population[1:].sum() else None,
        "national": metriques_villes(cumuls, toutes),
        "seuils": list(SEUILS_VILLES),
        "population_plus_60min": arrondi(cumuls.au_dela[1][1:].sum()),
        "population_plus_120min": arrondi(cumuls.au_dela[2][1:].sum()),
        "population_moins_30min": arrondi(mesuree - cumuls.au_dela[0][1:].sum()),
        "communes_moyenne_plus_60min": sum(1 for l in tableau if (l["temps_ville_minutes"] or 0) > 60),
        "communes_les_plus_eloignees": [{"commune": l["commune"], "wilaya": l["wilaya"], "temps_ville_minutes": l["temps_ville_minutes"]} for l in loin[:5]],
        "wilayas_les_plus_eloignees": [{"wilaya": w["wilaya"], "temps_ville_minutes": w["temps_ville_minutes"], "part_plus_60min_pct": w["part_plus_60min_pct"]}
                                       for w in sorted(w_ok, key=lambda w: -w["temps_ville_minutes"])[:5]],
        "wilayas_les_mieux_reliees": [{"wilaya": w["wilaya"], "temps_ville_minutes": w["temps_ville_minutes"], "part_plus_30min_pct": w["part_plus_30min_pct"]}
                                      for w in sorted(w_ok, key=lambda w: w["temps_ville_minutes"])[:5]],
        "tranches": nationale,
        "nb_lignes": {
            "acces-villes-communes": n,
            "acces-villes-communes-tableau": n,
            "acces-villes-wilayas": len(wilayas),
            "acces-villes-nationale": len(nationale),
        },
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return rapport


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("calcul", choices=["population", "acces-soins", "acces-villes"])
    arguments.add_argument("--annees", default="2015-2030", help="population : ex. 2015-2030")
    arguments.add_argument("--annee", type=int, default=None, help="acces-soins (2020), acces-villes (2015) : année de la population de pondération")
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    arguments.add_argument("--sortie", type=Path, default=None)
    options = arguments.parse_args()
    options.sortie = options.sortie or DOSSIER / "sortie" / options.calcul
    if options.annee is None:
        options.annee = ANNEE_VILLES if options.calcul == "acces-villes" else 2020
    calculs = {"population": calculer_population, "acces-soins": calculer_acces_soins, "acces-villes": calculer_acces_villes}
    rapport = calculs[options.calcul](options)
    print(json.dumps({k: v for k, v in rapport.items() if k not in ("tranches",)}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
