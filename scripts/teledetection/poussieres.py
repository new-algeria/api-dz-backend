"""
Poussières et aérosols dans le ciel de chaque wilaya, chaque mois depuis mars 2000, d'après NASA MODIS MOD08_M3
(satellite Terra, collection 6.1, grille de 1°) : épaisseur optique des aérosols à 550 nm (AOD, algorithmes
Dark Target et Deep Blue combinés), domaine public de la NASA.

- Seul le cadre de l'Algérie (20 × 22 cellules) de deux variables est demandé au serveur OPeNDAP du LAADS DAAC, sans
  compte ni jeton : quelques kilo-octets par mois au lieu des fichiers complets (≈ 370 Mo chacun). Une requête à la
  fois, avec une courte pause ; chaque mois est gardé dans le cache (cache/poussieres/AAAA-MM.npz).
- Les cellules de 1° (≈ 100 km) sont réparties sur le cadre de 0,05° pour pondérer chaque wilaya par la surface
  réellement couverte. L'AOD mesure tous les aérosols de la colonne d'air (en Algérie, surtout les poussières du
  Sahara) : ce n'est pas la concentration de particules respirée au sol.

    python scripts/teledetection/poussieres.py [--cache D] [--sortie D]

Écrit : poussieres-wilayas (principal, wilaya × année), poussieres-mensuelle-wilayas, poussieres-nationale,
poussieres-saisons, rapport.json.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.error
import warnings
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from commun import (  # noqa: E402
    HAUTEUR,
    LARGEUR,
    MOIS,
    NB_CODES,
    TRANSFORM,
    Wilayas,
    agrandir,
    arrondi,
    charger_wilayas,
    ecart_pct,
    ecrire,
    ecrire_rapport,
    ligne_wilaya,
    jeton,
    lire_texte,
    moyenne_ponderee,
    par_code,
    surface_cellules,
)

URL_ARCHIVE = "https://ladsweb.modaps.eosdis.nasa.gov/archive/allData/61/MOD08_M3"
URL_OPENDAP = "https://ladsweb.modaps.eosdis.nasa.gov/opendap/RemoteResources/laads/allData/61/MOD08_M3"
AOD = "AOD_550_Dark_Target_Deep_Blue_Combined_Mean_Mean"
ANGSTROM = "Deep_Blue_Angstrom_Exponent_Land_Mean_Mean"
# Grille mondiale de 1° : ligne 0 = 89,5° N, colonne 0 = −179,5°. Cadre lu : 38° N → 18° N, 9° O → 13° E.
LIGNES = (52, 71)
COLONNES = (171, 192)
ECHELLE = 0.001
VALEUR_ABSENTE = -9999
PLAGES = {AOD: (0, 5000), ANGSTROM: (-500, 5000)}
# Position du cadre de 0,05° (37,5° N, 9° O) dans la grille agrandie (38° N, 9° O) : 10 lignes plus bas.
DECALAGE_LIGNES = 10
SEUIL_CIEL_CHARGE = 0.4  # AOD mensuelle au-dessus de laquelle le ciel est nettement chargé en poussières
NORMALE = (2001, 2020)
PAUSE = 1.0
DOSSIER = Path(__file__).resolve().parent


def lister(url: str) -> list[dict]:
    return json.loads(lire_texte(f"{url}.json", delai=120))["content"]


def mois_du_jour(annee: int, jour: int) -> int:
    return (date(annee, 1, 1) + timedelta(days=jour - 1)).month


def mois_publies() -> dict[str, str]:
    """« AAAA-MM » → dossier « AAAA/JJJ » de chaque mois publié."""
    publies: dict[str, str] = {}
    for annee in sorted(int(e["name"]) for e in lister(URL_ARCHIVE) if re.fullmatch(r"\d{4}", e["name"])):
        for element in lister(f"{URL_ARCHIVE}/{annee}"):
            if re.fullmatch(r"\d{3}", element["name"]):
                publies[f"{annee}-{mois_du_jour(annee, int(element['name'])):02d}"] = f"{annee}/{element['name']}"
    return publies


def lire_ascii(texte: str) -> dict[str, np.ndarray]:
    """Réponse OPeNDAP « .ascii » → {variable: tableau d'entiers}."""
    lignes: dict[str, list[list[int]]] = {}
    for ligne in texte.splitlines():
        m = re.match(r"^\s*([A-Za-z0-9_]+)\[(\d+)\],\s*(.+)$", ligne)
        if m:
            lignes.setdefault(m[1], []).append([int(float(v)) for v in m[3].split(",")])
    return {nom: np.array(valeurs, dtype=np.int32) for nom, valeurs in lignes.items()}


def en_valeurs(brut: np.ndarray, variable: str) -> np.ndarray:
    bas, haut = PLAGES[variable]
    valeurs = brut.astype(np.float64) * ECHELLE
    valeurs[(brut == VALEUR_ABSENTE) | (brut < bas) | (brut > haut)] = np.nan
    return valeurs


def vers_cadre(grille: np.ndarray) -> np.ndarray:
    """Cadre de 1° (20 × 22) → cadre commun de 0,05° (380 × 430)."""
    fine = agrandir(grille, 20)
    return fine[DECALAGE_LIGNES : DECALAGE_LIGNES + HAUTEUR, :LARGEUR]


def complet(tableaux: dict[str, np.ndarray], forme: tuple[int, int]) -> bool:
    return all(v in tableaux and tableaux[v].shape == forme for v in (AOD, ANGSTROM))


def apercu(texte: str) -> str:
    """Début d'une réponse inattendue, sur une ligne, pour les journaux."""
    return re.sub(r"\s+", " ", texte)[:400]


def demander(url: str, cle: str, forme: tuple[int, int]) -> dict[str, np.ndarray]:
    """
    Demande le cadre au serveur OPeNDAP : d'abord sans jeton, puis avec le jeton Earthdata s'il existe (le LAADS peut
    refuser les demandes anonymes venues de certains serveurs, comme ceux de GitHub), puis une dernière fois après une
    pause. Une réponse inattendue est affichée dans les journaux.
    """
    tentatives = [False] + ([True] if jeton() else []) + [bool(jeton())]
    for numero, avec_jeton in enumerate(tentatives, start=1):
        try:
            texte = lire_texte(url, avec_jeton=avec_jeton, delai=180)
        except urllib.error.HTTPError as erreur:
            texte = f"HTTP {erreur.code} {erreur.reason} : {erreur.read(400).decode('utf-8', 'replace')}"
        tableaux = lire_ascii(texte)
        if complet(tableaux, forme):
            return tableaux
        print(f"{cle} : réponse OPeNDAP inattendue ({'avec' if avec_jeton else 'sans'} jeton, essai {numero}/{len(tentatives)}) : {apercu(texte)}")
        time.sleep(15 * numero)
    sys.exit(
        f"Le serveur OPeNDAP du LAADS ne renvoie pas les données de {cle} (réponse ci-dessus). "
        + ("Le jeton EARTHDATA_TOKEN n'a pas suffi : vérifier qu'il n'a pas expiré." if jeton() else "Ajouter le secret EARTHDATA_TOKEN au workflow peut lever un refus des demandes anonymes.")
    )


def mois_depuis_le_cache(cle: str, dossier: str, cache: Path) -> dict[str, np.ndarray]:
    fichier = cache / "mois" / f"{cle}.npz"
    if fichier.exists():
        donnees = np.load(fichier)
        return {AOD: donnees["aod"], ANGSTROM: donnees["angstrom"]}
    noms = [e["name"] for e in lister(f"{URL_ARCHIVE}/{dossier}") if e["name"].endswith(".hdf")]
    if len(noms) != 1:
        sys.exit(f"Dossier LAADS {dossier} : {len(noms)} fichiers HDF au lieu de 1.")
    (l0, l1), (c0, c1) = LIGNES, COLONNES
    url = f"{URL_OPENDAP}/{dossier}/{noms[0]}.ascii?{AOD}%5B{l0}:{l1}%5D%5B{c0}:{c1}%5D,{ANGSTROM}%5B{l0}:{l1}%5D%5B{c0}:{c1}%5D"
    forme = (l1 - l0 + 1, c1 - c0 + 1)
    tableaux = demander(url, cle, forme)
    resultat = {v: en_valeurs(tableaux[v], v) for v in (AOD, ANGSTROM)}
    fichier.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(fichier, aod=resultat[AOD].astype(np.float32), angstrom=resultat[ANGSTROM].astype(np.float32))
    time.sleep(PAUSE)
    return resultat


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache" / "poussieres")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie" / "poussieres")
    options = arguments.parse_args()
    cache, sortie = options.cache, options.sortie

    publies = mois_publies()
    if len(publies) < 60:
        sys.exit(f"Trop peu de mois MOD08_M3 publiés : {len(publies)}.")
    nouveaux = [c for c in publies if not (cache / "mois" / f"{c}.npz").exists()]
    print(f"Mois publiés : {min(publies)} → {max(publies)} ({len(publies)}), dont {len(nouveaux)} à demander.")

    entites, noms = charger_wilayas(cache)
    codes = Wilayas(entites).codes(HAUTEUR, LARGEUR, TRANSFORM)
    aires = surface_cellules()
    algerie = codes > 0

    mensuel_wilayas: list[dict] = []
    aod_mois: dict[str, np.ndarray] = {}
    pays_mois: dict[str, dict[str, float | None]] = {}
    for i, cle in enumerate(sorted(publies)):
        grilles = mois_depuis_le_cache(cle, publies[cle], cache)
        aod = vers_cadre(grilles[AOD])
        angstrom = vers_cadre(grilles[ANGSTROM])
        moyennes, _ = par_code(aod, aires, codes)
        aod_mois[cle] = moyennes
        pays_mois[cle] = {"aod": moyenne_ponderee(aod, aires, algerie), "angstrom": moyenne_ponderee(angstrom, aires, algerie)}
        for code in sorted(noms):
            mensuel_wilayas.append({"code_wilaya": f"{code:02d}", "wilaya": noms[code]["name_fr"], "date": cle, "aod": arrondi(moyennes[code], 3)})
        if (i + 1) % 50 == 0:
            print(f"{i + 1} mois traités.")

    annees = sorted({int(c[:4]) for c in publies if all(f"{c[:4]}-{m:02d}" in publies for m in range(1, 13))})
    if len(annees) < 10:
        sys.exit(f"Trop peu d'années complètes : {annees}.")
    warnings.simplefilter("ignore", RuntimeWarning)  # moyennes de séries vides : NaN voulu

    annuel: dict[int, np.ndarray] = {}
    lignes: list[dict] = []
    for annee in annees:
        pile = np.stack([aod_mois[f"{annee}-{m:02d}"] for m in range(1, 13)])  # 12 × 70
        annuel[annee] = np.nanmean(pile, axis=0)
        for code in sorted(noms):
            serie = pile[:, code]
            pic = int(np.nanargmax(serie)) if np.isfinite(serie).any() else None
            lignes.append({
                **ligne_wilaya(code, noms),
                "annee": annee,
                "aod_moyenne": arrondi(annuel[annee][code], 3),
                "aod_mois_le_plus_charge": arrondi(serie[pic], 3) if pic is not None else None,
                "mois_le_plus_poussiereux": pic + 1 if pic is not None else None,
                "mois_ciel_charge": int(np.sum(serie >= SEUIL_CIEL_CHARGE)),
                "ecart_normale_pct": None,
            })
    annees_normale = [a for a in annees if NORMALE[0] <= a <= NORMALE[1]]
    normales = np.nanmean(np.stack([annuel[a] for a in annees_normale]), axis=0)
    for ligne in lignes:
        ligne["ecart_normale_pct"] = arrondi(ecart_pct(ligne["aod_moyenne"], normales[int(ligne["code_wilaya"])]), 1)

    pays_annee = {a: float(np.nanmean([pays_mois[f"{a}-{m:02d}"]["aod"] for m in range(1, 13)])) for a in annees}
    angstrom_annee = {a: float(np.nanmean([pays_mois[f"{a}-{m:02d}"]["angstrom"] or np.nan for m in range(1, 13)])) for a in annees}
    normale_pays = float(np.mean([pays_annee[a] for a in annees_normale]))
    nationale: list[dict] = []
    for annee in annees:
        nationale += [
            {"annee": annee, "indicateur": "Épaisseur optique des aérosols (AOD)", "valeur": arrondi(pays_annee[annee], 3), "unite": "AOD"},
            {"annee": annee, "indicateur": "Écart à la normale 2001–2020", "valeur": arrondi(ecart_pct(pays_annee[annee], normale_pays), 1), "unite": "%"},
            {"annee": annee, "indicateur": "Exposant d'Ångström (petit = grosses particules, poussières)", "valeur": arrondi(angstrom_annee[annee], 2), "unite": "sans unité"},
        ]

    saisons = []
    for m in range(1, 13):
        valeurs = [pays_mois[f"{a}-{m:02d}"]["aod"] for a in annees_normale if pays_mois.get(f"{a}-{m:02d}", {}).get("aod") is not None]
        saisons.append({"mois": m, "nom_du_mois": MOIS[m - 1], "aod_moyenne_2001_2020": arrondi(float(np.mean(valeurs)), 3) if valeurs else None})

    ecrire(sortie, "poussieres-wilayas", lignes)
    ecrire(sortie, "poussieres-mensuelle-wilayas", mensuel_wilayas)
    ecrire(sortie, "poussieres-nationale", nationale)
    ecrire(sortie, "poussieres-saisons", saisons)

    derniere = annees[-1]
    classement = sorted(noms, key=lambda c: -np.nan_to_num(normales[c], nan=-1))
    mois_max = max(saisons, key=lambda s: s["aod_moyenne_2001_2020"] or 0)
    mois_min = min(saisons, key=lambda s: s["aod_moyenne_2001_2020"] or 9)
    record = max(pays_mois, key=lambda c: pays_mois[c]["aod"] or 0)
    ecrire_rapport(sortie, {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "premier_mois": min(publies),
        "dernier_mois": max(publies),
        "annees": annees,
        "nb_wilayas": len(noms),
        "normale": list(NORMALE),
        "aod_normale_nationale": arrondi(normale_pays, 3),
        "aod_nationale": {str(a): arrondi(pays_annee[a], 3) for a in annees},
        "derniere_annee": derniere,
        "ecart_derniere_annee_pct": arrondi(ecart_pct(pays_annee[derniere], normale_pays), 1),
        "annee_la_plus_chargee": max(annees, key=lambda a: pays_annee[a]),
        "annee_la_plus_claire": min(annees, key=lambda a: pays_annee[a]),
        "mois_le_plus_charge": {"mois": mois_max["mois"], "aod": mois_max["aod_moyenne_2001_2020"]},
        "mois_le_plus_clair": {"mois": mois_min["mois"], "aod": mois_min["aod_moyenne_2001_2020"]},
        "mois_record": {"mois": record, "aod": arrondi(pays_mois[record]["aod"], 3)},
        "wilayas_les_plus_chargees": [{"wilaya": noms[c]["name_fr"], "aod_normale": arrondi(normales[c], 3)} for c in classement[:5]],
        "wilayas_les_plus_claires": [{"wilaya": noms[c]["name_fr"], "aod_normale": arrondi(normales[c], 3)} for c in classement[-5:][::-1]],
        "nb_lignes": {"poussieres-wilayas": len(lignes), "poussieres-mensuelle-wilayas": len(mensuel_wilayas), "poussieres-nationale": len(nationale), "poussieres-saisons": len(saisons)},
    })


if __name__ == "__main__":
    main()
