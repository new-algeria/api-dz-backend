"""
Neige sur les montagnes de l'Algérie (Atlas tellien, Djurdjura, Aurès, Atlas saharien…), chaque mois depuis
février 2000, d'après NASA MODIS MOD10CM (satellite Terra, couverture neigeuse mensuelle, grille de 0,05° ≈ 5 km,
collection 6.1, NSIDC ; données de la NASA sans restriction de réutilisation).

- Les fichiers (HDF4, quelques Mo) sont trouvés par le moteur de recherche public CMR de la NASA, puis téléchargés au
  NSIDC avec le jeton Earthdata (secret EARTHDATA_TOKEN, le même que pour les lumières de la nuit et la végétation).
  Seul le cadre de l'Algérie est gardé dans le cache (cache/neige/mois/AAAA-MM.npz).
- Chaque cellule donne la part du sol vue enneigée (0 à 100 %) les jours sans nuages du mois. Surface enneigée d'une
  wilaya = somme des surfaces des cellules × leur part enneigée.
- Hiver « 2024 » = d'octobre 2023 à mai 2024. Neige cumulée = somme des surfaces enneigées des 8 mois (km² × mois) :
  elle tient compte de l'étendue et de la durée de l'enneigement.

    EARTHDATA_TOKEN=… python scripts/teledetection/neige.py [--cache D] [--sortie D]

Écrit : neige-wilayas (principal, wilaya × hiver), neige-mensuelle, neige-mensuelle-wilayas, neige-nationale,
rapport.json.
"""

from __future__ import annotations

import argparse
import json
import sys
import warnings
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from commun import (  # noqa: E402
    COLONNE_CMG,
    HAUTEUR,
    LARGEUR,
    LIGNE_CMG,
    NB_CODES,
    TRANSFORM,
    Wilayas,
    arrondi,
    charger_wilayas,
    ecart_pct,
    ecrire,
    ecrire_rapport,
    jeton,
    ligne_wilaya,
    lire_texte,
    surface_cellules,
    telecharger,
)

URL_CMR = "https://cmr.earthdata.nasa.gov/search/granules.json?short_name=MOD10CM&version=61&page_size=2000&sort_key=start_date"
FOURNISSEURS = ("NSIDC_CPRD", "NSIDC_ECS")  # copie « cloud » d'abord, archive historique ensuite
MOIS_HIVER = (10, 11, 12, 1, 2, 3, 4, 5)
NORMALE = (2001, 2020)
SEUIL_WILAYA_ENNEIGEE_KM2 = 10  # neige maximale sous laquelle une wilaya ne compte pas comme « enneigée »
DOSSIER = Path(__file__).resolve().parent


def granules(texte_cmr: str) -> dict[str, str]:
    """Réponse JSON du CMR → {« AAAA-MM » : lien HTTPS du fichier HDF}."""
    resultat: dict[str, str] = {}
    for entree in json.loads(texte_cmr).get("feed", {}).get("entry", []):
        cle = str(entree.get("time_start", ""))[:7]
        liens = [
            l["href"] for l in entree.get("links", [])
            if str(l.get("href", "")).startswith("https://") and str(l["href"]).endswith(".hdf") and str(l.get("rel", "")).endswith("/data#")
        ]
        if len(cle) == 7 and liens:
            resultat.setdefault(cle, liens[0])
    return resultat


def mois_publies() -> dict[str, str]:
    for fournisseur in FOURNISSEURS:
        trouves = granules(lire_texte(f"{URL_CMR}&provider={fournisseur}", delai=120))
        if len(trouves) >= 60:
            print(f"CMR ({fournisseur}) : {len(trouves)} mois, {min(trouves)} → {max(trouves)}.")
            return trouves
        print(f"CMR ({fournisseur}) : {len(trouves)} mois seulement, fournisseur suivant.")
    sys.exit("Le CMR ne renvoie pas les fichiers MOD10CM (collection 6.1).")


def lire_neige(chemin: Path) -> np.ndarray:
    """Part enneigée (0 à 1) du cadre de l'Algérie ; NaN pour nuit, nuages, eau ou absence de donnée (codes > 100)."""
    from pyhdf.SD import SD, SDC

    fichier = SD(str(chemin), SDC.READ)
    try:
        noms = [n for n in fichier.datasets() if n.lower().startswith("snow_cover_monthly")]
        if len(noms) != 1:
            sys.exit(f"Jeu « Snow_Cover_Monthly_CMG » introuvable dans {chemin.name} : {sorted(fichier.datasets())}")
        jeu = fichier.select(noms[0])
        if list(jeu.info()[2]) != [3600, 7200]:
            sys.exit(f"Grille MOD10CM inattendue : {jeu.info()[2]} au lieu de [3600, 7200].")
        brut = np.asarray(jeu[LIGNE_CMG : LIGNE_CMG + HAUTEUR, COLONNE_CMG : COLONNE_CMG + LARGEUR], dtype=np.float64)
    finally:
        fichier.end()
    brut[(brut < 0) | (brut > 100)] = np.nan
    return brut / 100


def mois_depuis_le_cache(cle: str, url: str, cache: Path) -> np.ndarray:
    fichier = cache / "mois" / f"{cle}.npz"
    if fichier.exists():
        return np.load(fichier)["neige"].astype(np.float64)
    chemin = telecharger(url, cache / "hdf" / url.rsplit("/", 1)[-1], avec_jeton=True)
    neige = lire_neige(chemin)
    fichier.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(fichier, neige=neige.astype(np.float32))
    chemin.unlink()
    return neige


def hiver_de(cle: str) -> int | None:
    """« 2023-11 » → hiver 2024 ; None pour juin à septembre."""
    annee, mois = int(cle[:4]), int(cle[5:])
    if mois not in MOIS_HIVER:
        return None
    return annee + 1 if mois >= 10 else annee


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache" / "neige")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie" / "neige")
    options = arguments.parse_args()
    cache, sortie = options.cache, options.sortie

    publies = mois_publies()
    nouveaux = [c for c in publies if not (cache / "mois" / f"{c}.npz").exists()]
    print(f"{len(nouveaux)} mois à télécharger.")
    if nouveaux and not jeton():
        sys.exit("Variable EARTHDATA_TOKEN absente : jeton NASA Earthdata nécessaire pour le NSIDC.")

    entites, noms = charger_wilayas(cache)
    codes = Wilayas(entites).codes(HAUTEUR, LARGEUR, TRANSFORM)
    aires = surface_cellules()
    surfaces_wilayas = np.bincount(codes.ravel(), weights=np.where(codes > 0, aires, 0.0).ravel(), minlength=NB_CODES)

    surface_mois: dict[str, np.ndarray] = {}  # km² enneigés par wilaya
    for i, cle in enumerate(sorted(publies)):
        neige = mois_depuis_le_cache(cle, publies[cle], cache)
        enneige = np.where(np.isfinite(neige) & (codes > 0), neige * aires, 0.0)
        surface_mois[cle] = np.bincount(codes.ravel(), weights=enneige.ravel(), minlength=NB_CODES)
        if (i + 1) % 50 == 0:
            print(f"{i + 1} mois traités.")

    hivers = sorted({h for c in publies if (h := hiver_de(c)) is not None})
    complets = [h for h in hivers if all(f"{h - 1 if m >= 10 else h}-{m:02d}" in publies for m in MOIS_HIVER)]
    if len(complets) < 10:
        sys.exit(f"Trop peu d'hivers complets : {complets}.")

    def mois_de(hiver: int) -> list[str]:
        return [f"{hiver - 1 if m >= 10 else hiver}-{m:02d}" for m in MOIS_HIVER]

    maximum: dict[int, np.ndarray] = {}
    cumul: dict[int, np.ndarray] = {}
    pic: dict[int, np.ndarray] = {}
    for hiver in complets:
        pile = np.stack([surface_mois[c] for c in mois_de(hiver)])  # 8 × 70
        maximum[hiver], cumul[hiver], pic[hiver] = pile.max(axis=0), pile.sum(axis=0), pile.argmax(axis=0)
    normale_h = [h for h in complets if NORMALE[0] <= h <= NORMALE[1]]
    warnings.simplefilter("ignore", RuntimeWarning)
    normales = np.mean(np.stack([cumul[h] for h in normale_h]), axis=0)

    lignes: list[dict] = []
    for hiver in complets:
        for code in sorted(noms):
            lignes.append({
                **ligne_wilaya(code, noms),
                "annee": hiver,
                "hiver": f"{hiver - 1}-{hiver}",
                "surface_enneigee_max_km2": arrondi(maximum[hiver][code], 0),
                "part_enneigee_max_pct": arrondi(100 * maximum[hiver][code] / surfaces_wilayas[code], 2),
                "neige_cumulee_km2_mois": arrondi(cumul[hiver][code], 0),
                "mois_le_plus_enneige": MOIS_HIVER[pic[hiver][code]] if maximum[hiver][code] > 0 else None,
                "ecart_normale_pct": arrondi(ecart_pct(cumul[hiver][code], normales[code]), 1) if normales[code] >= SEUIL_WILAYA_ENNEIGEE_KM2 else None,
            })

    mensuelle = [{"date": c, "surface_enneigee_km2": arrondi(surface_mois[c][1:].sum(), 0)} for c in sorted(publies)]
    mensuelle_wilayas = [
        {"code_wilaya": f"{code:02d}", "wilaya": noms[code]["name_fr"], "date": c, "surface_enneigee_km2": arrondi(surface_mois[c][code], 1)}
        for c in sorted(publies) for code in sorted(noms)
        if hiver_de(c) is not None
    ]
    # Maximum national = mois le plus enneigé du pays (pas la somme des maximums de chaque wilaya, atteints à des mois différents).
    pays_max = {h: float(max(surface_mois[c][1:].sum() for c in mois_de(h))) for h in complets}
    pays_cumul = {h: float(cumul[h][1:].sum()) for h in complets}
    normale_pays = float(np.mean([pays_cumul[h] for h in normale_h]))
    nationale: list[dict] = []
    for hiver in complets:
        nationale += [
            {"annee": hiver, "indicateur": "Surface enneigée maximale (mois le plus enneigé)", "valeur": arrondi(pays_max[hiver], 0), "unite": "km²"},
            {"annee": hiver, "indicateur": "Neige cumulée de l'hiver", "valeur": arrondi(pays_cumul[hiver], 0), "unite": "km² × mois"},
            {"annee": hiver, "indicateur": "Écart de neige cumulée à la normale 2001–2020", "valeur": arrondi(ecart_pct(pays_cumul[hiver], normale_pays), 1), "unite": "%"},
        ]

    ecrire(sortie, "neige-wilayas", lignes)
    ecrire(sortie, "neige-mensuelle", mensuelle)
    ecrire(sortie, "neige-mensuelle-wilayas", mensuelle_wilayas)
    ecrire(sortie, "neige-nationale", nationale)

    enneigees = [c for c in sorted(noms) if normales[c] >= SEUIL_WILAYA_ENNEIGEE_KM2]
    record = max(publies, key=lambda c: surface_mois[c][1:].sum())
    derniere = complets[-1]
    ecrire_rapport(sortie, {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "premier_mois": min(publies),
        "dernier_mois": max(publies),
        "hivers": complets,
        "nb_wilayas": len(noms),
        "nb_wilayas_enneigees": len(enneigees),
        "normale": list(NORMALE),
        "neige_cumulee_normale_km2_mois": arrondi(normale_pays, 0),
        "surface_max_par_hiver": {str(h): arrondi(pays_max[h], 0) for h in complets},
        "neige_cumulee_par_hiver": {str(h): arrondi(pays_cumul[h], 0) for h in complets},
        "hiver_le_plus_enneige": max(complets, key=lambda h: pays_cumul[h]),
        "hiver_le_moins_enneige": min(complets, key=lambda h: pays_cumul[h]),
        "dernier_hiver": derniere,
        "ecart_dernier_hiver_pct": arrondi(ecart_pct(pays_cumul[derniere], normale_pays), 1),
        "mois_record": {"mois": record, "surface_km2": arrondi(surface_mois[record][1:].sum(), 0)},
        "wilayas_les_plus_enneigees": [{"wilaya": noms[c]["name_fr"], "neige_cumulee_normale_km2_mois": arrondi(normales[c], 0)} for c in sorted(noms, key=lambda c: -normales[c])[:6]],
        "nb_lignes": {"neige-wilayas": len(lignes), "neige-mensuelle": len(mensuelle), "neige-mensuelle-wilayas": len(mensuelle_wilayas), "neige-nationale": len(nationale)},
    })


if __name__ == "__main__":
    main()
