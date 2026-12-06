"""
Le climat de demain par wilaya : projections NASA NEX-GDDP-CMIP6 (modèles CMIP6 corrigés et affinés à 0,25°).

    python scripts/climat-futur/calculer.py [--cache DOSSIER] [--sortie DOSSIER] [--modeles A,B] [--annees N] [--garder]

Pour chaque modèle de MODELES, lit les températures maximales quotidiennes (tasmax) et les précipitations (pr) de
quelques années de trois périodes de 20 ans : la référence 1995–2014 (simulation historique), puis 2041–2060 et
2081–2100 sous deux scénarios d'émissions (SSP2-4.5 « intermédiaire » et SSP5-8.5 « fort »). Chaque fichier annuel
(≈ 245 Mo, une carte du monde par jour) est téléchargé depuis le dépôt public de la NASA sur AWS (sans compte, licence
CC BY-SA 4.0), réduit au cadre de l'Algérie, résumé en indicateurs annuels par cellule, puis supprimé (sauf --garder).

Les cellules de 0,25° sont rangées dans les 69 wilayas par le cadre commun de 0,05° de scripts/teledetection
(chaque cellule recopiée en 5 × 5, pondérées par leur surface). Les indicateurs sont moyennés sur les années de chaque
période pour chaque modèle ; le chiffre publié est la médiane des modèles, les écarts sont calculés modèle par modèle
(période future moins référence du même modèle) avant la médiane.

Écrit dans le dossier de sortie (par défaut scripts/climat-futur/sortie/, ignoré par git) les fichiers de la donnée et
rapport.json, lu par publier.ts.
"""

from __future__ import annotations

import argparse
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

DOSSIER = Path(__file__).resolve().parent
sys.path.insert(0, str(DOSSIER.parent / "teledetection"))

from commun import (  # noqa: E402  (scripts/teledetection/commun.py)
    EST,
    HAUTEUR,
    LARGEUR,
    MOIS,
    NB_CODES,
    NORD,
    OUEST,
    SUD,
    TRANSFORM,
    Wilayas,
    agrandir,
    arrondi,
    charger_wilayas,
    ecrire,
    ecrire_rapport,
    ligne_wilaya,
    moyenne_ponderee,
    par_code,
    surface_cellules,
)

AGENT = "data-dz-climat-futur/1.0 (+https://github.com/new-algeria/api-dz-backend)"
BASE = "https://nex-gddp-cmip6.s3.us-west-2.amazonaws.com"
INDEX = f"{BASE}/index_v2.0_md5.txt"
PAS_CMIP = 0.25
FACTEUR = round(PAS_CMIP / 0.05)  # 5
# Modèles retenus : un par grand centre de modélisation, sensibilités climatiques variées, calendrier de 365 ou
# 366 jours (pas de calendrier de 360 jours).
MODELES = ("ACCESS-CM2", "CNRM-ESM2-1", "EC-Earth3", "GFDL-ESM4", "MPI-ESM1-2-HR", "MRI-ESM2-0")
SCENARIOS = {"ssp245": ("intermediaire", "intermédiaire (SSP2-4.5)"), "ssp585": ("fort", "fort (SSP5-8.5)")}


@dataclass(frozen=True)
class Periode:
    annee: int  # année centrale, colonne `annee` des fichiers
    debut: int
    fin: int
    experience: str  # historical ou scénario

    @property
    def libelle(self) -> str:
        return f"{self.debut}-{self.fin}"


def periodes(nb_annees: int) -> list[tuple[Periode, list[int]]]:
    """Les cinq (période, années lues) : référence, puis 2050 et 2090 sous chaque scénario. Les années lues sont
    réparties régulièrement dans la période (une tous les 20 / nb_annees ans)."""
    def annees(debut: int) -> list[int]:
        pas = 20 // nb_annees
        return [debut + pas // 2 + k * pas for k in range(nb_annees)]

    liste = [(Periode(2005, 1995, 2014, "historical"), annees(1995))]
    for scenario in SCENARIOS:
        liste.append((Periode(2050, 2041, 2060, scenario), annees(2041)))
        liste.append((Periode(2090, 2081, 2100, scenario), annees(2081)))
    return liste


# --- Indicateurs annuels par cellule -------------------------------------------------------------------------------

INDICATEURS_T = ("tmax_moyenne", "tmax_ete", "jour_le_plus_chaud", "jours_plus_35", "jours_plus_40")
INDICATEURS_P = ("pluie_annuelle", "jours_de_pluie")


def debuts_mois(nb_jours: int) -> np.ndarray:
    """Premier jour (indice) de chaque mois, et la fin de l'année, pour une année de 365 ou 366 jours."""
    longueurs = [31, 29 if nb_jours == 366 else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    return np.concatenate([[0], np.cumsum(longueurs)])


def indicateurs_tasmax(kelvin: np.ndarray) -> dict[str, np.ndarray]:
    """kelvin : (jours, lignes, colonnes). Températures en °C."""
    c = kelvin - 273.15
    mois = debuts_mois(len(c))
    ete = c[mois[5]:mois[8]]  # juin, juillet, août
    return {
        "tmax_moyenne": c.mean(axis=0),
        "tmax_ete": ete.mean(axis=0),
        "jour_le_plus_chaud": c.max(axis=0),
        "jours_plus_35": (c >= 35).sum(axis=0).astype(np.float64),
        "jours_plus_40": (c >= 40).sum(axis=0).astype(np.float64),
        "mensuel": np.stack([c[mois[m]:mois[m + 1]].mean(axis=0) for m in range(12)]),
    }


def indicateurs_pr(flux: np.ndarray) -> dict[str, np.ndarray]:
    """flux : (jours, lignes, colonnes) en kg m⁻² s⁻¹ → mm par jour."""
    mm = flux * 86_400.0
    mois = debuts_mois(len(mm))
    return {
        "pluie_annuelle": mm.sum(axis=0),
        "jours_de_pluie": (mm >= 1.0).sum(axis=0).astype(np.float64),
        "mensuel": np.stack([mm[mois[m]:mois[m + 1]].sum(axis=0) for m in range(12)]),
    }


# --- Fichiers NEX-GDDP-CMIP6 --------------------------------------------------------------------------------------


def chemins_index(texte: str) -> dict[tuple[str, str, str, int], str]:
    """(modèle, expérience, variable, année) → chemin du fichier v2.0, d'après l'index du dépôt."""
    chemins = {}
    for ligne in texte.splitlines():
        parties = ligne.split()
        if len(parties) != 2 or not parties[1].endswith("_v2.0.nc"):
            continue
        morceaux = parties[1].split("/")
        if len(morceaux) != 6:
            continue
        _, modele, experience, _, variable, nom = morceaux
        try:
            annee = int(nom.rsplit("_", 2)[-2])
        except ValueError:
            continue
        chemins[(modele, experience, variable, annee)] = parties[1]
    return chemins


def ouvrir(url: str, essais: int = 5):
    for essai in range(essais):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=300)
        except OSError as erreur:
            if essai == essais - 1:
                raise
            print(f"  {url} : {erreur}, nouvel essai…", flush=True)
            time.sleep(5 * (essai + 1))


def telecharger(chemin: str, cache: Path) -> Path:
    destination = cache / Path(chemin).name
    if destination.exists() and destination.stat().st_size > 0:
        return destination
    cache.mkdir(parents=True, exist_ok=True)
    temporaire = destination.with_suffix(".part")
    for essai in range(3):
        try:
            with ouvrir(f"{BASE}/{chemin}") as reponse, open(temporaire, "wb") as fichier:
                while morceau := reponse.read(1 << 22):
                    fichier.write(morceau)
            temporaire.replace(destination)
            return destination
        except OSError as erreur:
            if essai == 2:
                raise
            print(f"  {chemin} : {erreur}, nouvel essai…", flush=True)
    return destination


def lire_cadre(fichier: Path, variable: str) -> np.ndarray:
    """La variable sur le cadre de l'Algérie (jours, 76, 86), nord en haut, ouest à gauche."""
    import h5py

    with h5py.File(fichier, "r") as f:
        lat, lon = f["lat"][:], f["lon"][:]
        if abs(lat[1] - lat[0] - PAS_CMIP) > 1e-6 or lat[0] > lat[-1]:
            sys.exit(f"Grille inattendue dans {fichier.name}.")
        i_sud = int(np.argmin(np.abs(lat - (SUD + PAS_CMIP / 2))))
        i_nord = int(np.argmin(np.abs(lat - (NORD - PAS_CMIP / 2))))
        j_ouest = int(np.argmin(np.abs(lon - (OUEST % 360 + PAS_CMIP / 2))))
        j_est = int(np.argmin(np.abs(lon - (EST - PAS_CMIP / 2))))
        donnees = f[variable]
        bande = donnees[:, i_sud:i_nord + 1, :].astype(np.float64)
        manquant = donnees.attrs.get("_FillValue")
    cadre = np.concatenate([bande[:, :, j_ouest:], bande[:, :, :j_est + 1]], axis=2)[:, ::-1, :]
    if manquant is not None:
        cadre[cadre >= float(np.ravel(manquant)[0]) * 0.99] = np.nan
    attendu = (round((NORD - SUD) / PAS_CMIP), round((EST - OUEST) / PAS_CMIP))
    if cadre.shape[1:] != attendu or len(cadre) not in (365, 366):
        sys.exit(f"Découpage inattendu de {fichier.name} : {cadre.shape}.")
    return cadre


# --- Calcul --------------------------------------------------------------------------------------------------------


class Cumul:
    """Somme des indicateurs annuels (cellules de 0,25°) d'un modèle sur une période."""

    def __init__(self):
        self.sommes: dict[str, np.ndarray] = {}
        self.annees: dict[str, int] = {"tasmax": 0, "pr": 0}

    def ajouter(self, variable: str, indicateurs: dict[str, np.ndarray]) -> None:
        self.annees[variable] += 1
        for nom, grille in indicateurs.items():
            cle = f"{variable}:{nom}" if nom == "mensuel" else nom
            self.sommes[cle] = self.sommes.get(cle, 0) + grille

    def moyennes(self) -> dict[str, np.ndarray]:
        def variable(cle: str) -> str:
            return cle.split(":")[0] if ":" in cle else ("tasmax" if cle in INDICATEURS_T else "pr")

        return {cle: grille / self.annees[variable(cle)] for cle, grille in self.sommes.items()}


def resumer(moyennes: dict[str, np.ndarray], codes: np.ndarray, aires: np.ndarray) -> dict:
    """Indicateurs d'un modèle et d'une période : par wilaya (69 valeurs), pour l'Algérie et par mois (Algérie)."""
    algerie = codes > 0
    resume = {"wilayas": {}, "national": {}, "mensuel": {}}
    for nom in INDICATEURS_T + INDICATEURS_P:
        fine = agrandir(moyennes[nom], FACTEUR)
        resume["wilayas"][nom], _ = par_code(fine, aires, codes)
        resume["national"][nom] = moyenne_ponderee(fine, aires, algerie)
    for variable, nom in (("tasmax", "tmax"), ("pr", "pluie")):
        mensuel = moyennes[f"{variable}:mensuel"]
        resume["mensuel"][nom] = [moyenne_ponderee(agrandir(mensuel[m], FACTEUR), aires, algerie) for m in range(12)]
    return resume


def mediane(valeurs: list) -> float | None:
    propres = [v for v in valeurs if v is not None and np.isfinite(v)]
    return float(np.median(propres)) if propres else None


def calculer(options) -> dict:
    entites, noms = charger_wilayas(options.cache)
    codes = Wilayas(entites).codes(HAUTEUR, LARGEUR, TRANSFORM)
    aires = surface_cellules()
    with ouvrir(INDEX) as reponse:
        index = chemins_index(reponse.read().decode("utf-8"))
    modeles = options.modeles.split(",") if options.modeles else list(MODELES)
    plan = periodes(options.annees)

    taches = []  # (modèle, période, variable, année, chemin)
    for modele in modeles:
        for periode, annees in plan:
            for annee in annees:
                for variable in ("tasmax", "pr"):
                    chemin = index.get((modele, periode.experience, variable, annee))
                    if chemin is None:
                        sys.exit(f"Fichier absent de l'index : {modele} {periode.experience} {variable} {annee}.")
                    taches.append((modele, periode, variable, annee, chemin))
    print(f"{len(taches)} fichiers à lire ({len(modeles)} modèles, {options.annees} années par période).", flush=True)

    cumuls: dict[tuple[str, Periode], Cumul] = {}
    avance = options.paralleles * 2  # fichiers téléchargés d'avance au plus (≈ 245 Mo chacun : le disque est compté)
    with ThreadPoolExecutor(max_workers=options.paralleles) as executeur:
        futurs = [executeur.submit(telecharger, t[4], options.cache) for t in taches[:avance]]
        for k, (modele, periode, variable, annee, _) in enumerate(taches):
            if k + avance < len(taches):
                futurs.append(executeur.submit(telecharger, taches[k + avance][4], options.cache))
            fichier = futurs[k].result()
            cadre = lire_cadre(fichier, variable)
            indicateurs = indicateurs_tasmax(cadre) if variable == "tasmax" else indicateurs_pr(cadre)
            cumuls.setdefault((modele, periode), Cumul()).ajouter(variable, indicateurs)
            if not options.garder:
                fichier.unlink()
            print(f"  [{k + 1}/{len(taches)}] {modele} {periode.experience} {variable} {annee}", flush=True)

    resumes = {cle: resumer(c.moyennes(), codes, aires) for cle, c in cumuls.items()}
    return publier(resumes, modeles, plan, noms, options)


# --- Fichiers publiés ----------------------------------------------------------------------------------------------

SUFFIXES = {"°C": "_degc", "mm": "_mm"}
UNITES = {"tmax_moyenne": "°C", "tmax_ete": "°C", "jour_le_plus_chaud": "°C", "jours_plus_35": "jours", "jours_plus_40": "jours",
          "pluie_annuelle": "mm", "jours_de_pluie": "jours"}
LIBELLES = {"tmax_moyenne": "Température maximale moyenne", "tmax_ete": "Température maximale moyenne en été",
            "jour_le_plus_chaud": "Jour le plus chaud de l'année", "jours_plus_35": "Jours à 35 °C ou plus",
            "jours_plus_40": "Jours à 40 °C ou plus", "pluie_annuelle": "Pluie annuelle", "jours_de_pluie": "Jours de pluie (1 mm ou plus)"}
DECIMALES = {"°C": 1, "jours": 0, "mm": 0}


def colonne(nom: str, scenario: str) -> str:
    """Nom de colonne avec l'unité en suffixe (lue par le site) : tmax_moyenne_fort_degc, jours_plus_40_fort…"""
    return f"{nom}_{scenario}{SUFFIXES.get(UNITES[nom], '')}"


def valeurs_ensemble(resumes, modeles, periode, reference, cle: str, indice=None):
    """Médiane des modèles d'une valeur, et médiane des écarts à la référence (modèle par modèle)."""
    def lire(resume):
        v = resume[cle[0]][cle[1]]
        return v[indice] if indice is not None else v

    valeurs = [lire(resumes[(m, periode)]) for m in modeles]
    ecarts = [None if a is None or b is None else a - b for a, b in zip(valeurs, (lire(resumes[(m, reference)]) for m in modeles))]
    relatifs = [None if a is None or b is None or not b else (a - b) / b * 100
                for a, b in zip(valeurs, (lire(resumes[(m, reference)]) for m in modeles))]
    return mediane(valeurs), mediane(ecarts), mediane(relatifs), valeurs


def publier(resumes: dict, modeles: list[str], plan, noms: dict[int, dict], options) -> dict:
    sortie: Path = options.sortie
    reference = plan[0][0]
    futures = {(p.experience, p.annee): p for p, _ in plan[1:]}

    # Principal : une ligne par wilaya et par période ; colonnes par scénario (référence : mêmes valeurs).
    principal = []
    for code in range(1, NB_CODES):
        for annee, libelle in ((2005, reference.libelle), (2050, "2041-2060"), (2090, "2081-2100")):
            ligne = {**ligne_wilaya(code, noms), "annee": annee, "periode": libelle}
            for scenario, (cle_sc, _) in SCENARIOS.items():
                periode = reference if annee == 2005 else futures[(scenario, annee)]
                for nom in INDICATEURS_T + INDICATEURS_P:
                    valeur, ecart, relatif, _ = valeurs_ensemble(resumes, modeles, periode, reference, ("wilayas", nom), code)
                    ligne[colonne(nom, cle_sc)] = arrondi(valeur, DECIMALES[UNITES[nom]])
                ecart_t = valeurs_ensemble(resumes, modeles, periode, reference, ("wilayas", "tmax_moyenne"), code)[1]
                ecart_p = valeurs_ensemble(resumes, modeles, periode, reference, ("wilayas", "pluie_annuelle"), code)[2]
                ligne[f"ecart_tmax_{cle_sc}_degc"] = arrondi(ecart_t, 1)
                ligne[f"ecart_pluie_{cle_sc}_pct"] = arrondi(ecart_p, 0)
            principal.append(ligne)

    # National, format long (une seule colonne texte `indicateur` ; `type` « projection » en pointillés sur le site).
    national, modeles_lignes, synthese = [], [], {}
    for nom in INDICATEURS_T + INDICATEURS_P:
        ref = valeurs_ensemble(resumes, modeles, reference, reference, ("national", nom))
        synthese.setdefault("reference", {})[nom] = arrondi(ref[0], DECIMALES[UNITES[nom]] + 1)
        for scenario, (cle_sc, libelle_sc) in SCENARIOS.items():
            national.append({"annee": 2005, "indicateur": f"{LIBELLES[nom]}, scénario {libelle_sc}",
                             "valeur": arrondi(ref[0], DECIMALES[UNITES[nom]] + 1), "unite": UNITES[nom], "type": "référence 1995-2014"})
            for annee in (2050, 2090):
                periode = futures[(scenario, annee)]
                valeur, ecart, relatif, par_modele = valeurs_ensemble(resumes, modeles, periode, reference, ("national", nom))
                national.append({"annee": annee, "indicateur": f"{LIBELLES[nom]}, scénario {libelle_sc}",
                                 "valeur": arrondi(valeur, DECIMALES[UNITES[nom]] + 1), "unite": UNITES[nom], "type": f"projection {periode.libelle}"})
                propres = [v for v in par_modele if v is not None]
                synthese.setdefault(f"{cle_sc}_{annee}", {})[nom] = {
                    "valeur": arrondi(valeur, DECIMALES[UNITES[nom]] + 1), "ecart": arrondi(ecart, 2), "ecart_pct": arrondi(relatif, 1),
                    "min": arrondi(min(propres), 2) if propres else None, "max": arrondi(max(propres), 2) if propres else None}

    for modele in modeles:
        for periode, _ in plan:
            r, ref = resumes[(modele, periode)]["national"], resumes[(modele, reference)]["national"]
            ligne = {"modele": modele, "scenario": "historique" if periode is reference else SCENARIOS[periode.experience][1],
                     "periode": periode.libelle, "annee": periode.annee}
            for nom in INDICATEURS_T + INDICATEURS_P:
                ligne[nom + SUFFIXES.get(UNITES[nom], "")] = arrondi(r[nom], DECIMALES[UNITES[nom]] + 1)
            ligne["ecart_tmax_degc"] = arrondi(r["tmax_moyenne"] - ref["tmax_moyenne"], 2)
            ligne["ecart_pluie_pct"] = arrondi((r["pluie_annuelle"] - ref["pluie_annuelle"]) / ref["pluie_annuelle"] * 100, 1)
            modeles_lignes.append(ligne)

    mensuel = []
    for m in range(12):
        ligne = {"mois": m + 1, "nom_mois": MOIS[m]}
        for variable, suffixe in (("tmax", "_degc"), ("pluie", "_mm")):
            ligne[f"{variable}_reference{suffixe}"] = arrondi(mediane([resumes[(mo, reference)]["mensuel"][variable][m] for mo in modeles]), 1)
            for scenario, (cle_sc, _) in SCENARIOS.items():
                for annee in (2050, 2090):
                    periode = futures[(scenario, annee)]
                    ligne[f"{variable}_{annee}_{cle_sc}{suffixe}"] = arrondi(mediane([resumes[(mo, periode)]["mensuel"][variable][m] for mo in modeles]), 1)
        mensuel.append(ligne)

    ecrire(sortie, "climat-futur-wilayas", principal)
    ecrire(sortie, "climat-futur-national", national)
    ecrire(sortie, "climat-futur-modeles", modeles_lignes)
    ecrire(sortie, "climat-futur-mensuel", mensuel)

    lignes_2090 = [l for l in principal if l["annee"] == 2090]
    lignes_2050 = [l for l in principal if l["annee"] == 2050]
    abrege = lambda l, *cles: {"wilaya": l["wilaya"], **{c: l[c] for c in cles}}
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "modeles": modeles,
        "nb_modeles": len(modeles),
        "annees_lues": {f"{p.experience}_{p.annee}": a for p, a in plan},
        "annees_par_periode": options.annees,
        "nb_fichiers": len(modeles) * len(plan) * options.annees * 2,
        "national": synthese,
        "plus_de_jours_40_en_2090_fort": [abrege(l, "jours_plus_40_fort", "jours_plus_40_intermediaire")
                                         for l in sorted(lignes_2090, key=lambda l: -(l["jours_plus_40_fort"] or 0))[:5]],
        "plus_fort_rechauffement_2050_intermediaire": [abrege(l, "ecart_tmax_intermediaire_degc")
                                                       for l in sorted(lignes_2050, key=lambda l: -(l["ecart_tmax_intermediaire_degc"] or 0))[:5]],
        "wilayas_sans_valeur": sorted({l["wilaya"] for l in principal if l["tmax_moyenne_fort_degc"] is None}),
        "nb_lignes": {"climat-futur-wilayas": len(principal), "climat-futur-national": len(national),
                      "climat-futur-modeles": len(modeles_lignes), "climat-futur-mensuel": len(mensuel)},
    }
    ecrire_rapport(sortie, rapport)
    return rapport


def main() -> None:
    analyseur = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    analyseur.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    analyseur.add_argument("--sortie", type=Path, default=DOSSIER / "sortie")
    analyseur.add_argument("--modeles", help="Essai : seulement ces modèles (séparés par des virgules)")
    analyseur.add_argument("--annees", type=int, default=5, choices=(1, 2, 4, 5, 10, 20), help="Années lues par période de 20 ans")
    analyseur.add_argument("--paralleles", type=int, default=4, help="Téléchargements simultanés")
    analyseur.add_argument("--garder", action="store_true", help="Garder les fichiers téléchargés dans le cache")
    calculer(analyseur.parse_args())


if __name__ == "__main__":
    main()
