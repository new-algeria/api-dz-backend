"""
Les surfaces brûlées en Algérie, mois par mois depuis 2001, wilaya par wilaya et commune par commune, d'après le
produit NASA MODIS MCD64A1 (collection 6.1 : surface brûlée mensuelle à 500 m, satellites Terra et Aqua ; données de
la NASA, libres de droits).

- Fichiers HDF4 mensuels des tuiles h17–h19 × v05–v07 (grille sinusoïdale de MODIS), lus sur le LAADS DAAC avec le
  jeton NASA Earthdata (secret EARTHDATA_TOKEN, comme les lumières de la nuit), téléchargés un par un puis supprimés.
- Un pixel compte comme brûlé le mois du fichier si sa « Burn Date » est un jour de l'année (1–366). Pixel de
  463,31 m de côté (projection à surfaces égales) : 21,47 ha.
- Chaque pixel est rangé dans sa commune (contours `commune-boundaries` de `divisions-administratives`, GeoAlgeria,
  ODbL, chargés par scripts/communes) en projetant les contours dans la grille sinusoïdale. Les wilayas sont la somme
  de leurs communes.
- Le résultat de chaque fichier (hectares par commune) est gardé dans le cache : un passage ne télécharge que les mois
  nouveaux. Seules les années complètes (12 mois publiés) sont publiées.

    EARTHDATA_TOKEN=… python scripts/terre/brulures.py [--cache D] [--sortie D] [--debut 2001] [--fin AAAA]

Écrit : surfaces-brulees-wilayas (principal), surfaces-brulees-communes, surfaces-brulees-communes-annuelles,
surfaces-brulees-mensuelles, surfaces-brulees-nationale, rapport.json.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import sys
import tempfile
import time
import urllib.error
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from pathlib import Path

import numpy as np
from affine import Affine

DOSSIER = Path(__file__).resolve().parent


def _module(nom: str, chemin: Path):
    spec = importlib.util.spec_from_file_location(nom, chemin)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


_c = _module("communes_calculer", DOSSIER.parent / "communes" / "calculer.py")
_t = _module("teledetection_commun", DOSSIER.parent / "teledetection" / "commun.py")
Communes, arrondi, charger_communes, ecrire = _c.Communes, _c.arrondi, _c.charger_communes, _c.ecrire
ouvrir, jeton = _t.ouvrir, _t.jeton

URL_ARCHIVE = "https://ladsweb.modaps.eosdis.nasa.gov/archive/allData/61/MCD64A1"
TUILES = [(h, v) for h in (17, 18, 19) for v in (5, 6, 7)]
RAYON_SINUS = 6_371_007.181
COTE_TUILE = 1_111_950.519667  # m
TAILLE_TUILE = 2400
PAS = COTE_TUILE / TAILLE_TUILE  # 463,3127 m
X_MIN, Y_MAX = -20_015_109.354, 10_007_554.677
HA_PIXEL = PAS * PAS / 10_000  # 21,466 ha
MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]
PREMIERE_ANNEE = 2001
LECTURES_SIMULTANEES = 3


def vers_sinus(lon, lat):
    """Coordonnées sinusoïdales (m) de MODIS."""
    phi = np.radians(lat)
    return RAYON_SINUS * np.radians(lon) * np.cos(phi), RAYON_SINUS * phi


def geometrie_sinus(geometrie: dict) -> dict:
    def convertir(anneau):
        points = np.asarray(anneau, dtype=np.float64)
        x, y = vers_sinus(points[:, 0], points[:, 1])
        return np.column_stack([x, y]).tolist()

    if geometrie["type"] == "Polygon":
        return {"type": "Polygon", "coordinates": [convertir(a) for a in geometrie["coordinates"]]}
    return {"type": "MultiPolygon", "coordinates": [[convertir(a) for a in p] for p in geometrie["coordinates"]]}


def transform_tuile(h: int, v: int) -> Affine:
    return Affine(PAS, 0, X_MIN + h * COTE_TUILE, 0, -PAS, Y_MAX - v * COTE_TUILE)


def lister(url: str, essais: int = 4) -> list[dict]:
    """Contenu d'un dossier du LAADS (même 404 passager que pour les fichiers : nouvel essai)."""
    for essai in range(1, essais + 1):
        try:
            with ouvrir(f"{url}.json", avec_jeton=True, delai=120) as reponse:
                return json.load(reponse)["content"]
        except urllib.error.HTTPError as erreur:
            if erreur.code != 404 or essai == essais:
                raise SystemExit(f"Liste impossible ({erreur.code}) : {url}")
            time.sleep(20 * essai)
    return []


def telecharger_hdf(url: str, destination: Path, essais: int = 4) -> None:
    """Le LAADS répond parfois 404 un instant à un fichier ou un dossier pourtant présent : nouvel essai avant d'abandonner."""
    for essai in range(1, essais + 1):
        try:
            with ouvrir(url, avec_jeton=True, delai=600) as reponse:
                if "html" in reponse.headers.get("Content-Type", ""):
                    sys.exit(_t.AIDE_JETON.format(cause="page HTML de connexion reçue"))
                destination.write_bytes(reponse.read())
            return
        except urllib.error.HTTPError as erreur:
            if erreur.code != 404 or essai == essais:
                raise SystemExit(f"Téléchargement impossible ({erreur.code}) : {url}")
            time.sleep(20 * essai)


def ha_par_commune(chemin: Path, codes: np.ndarray, n: int) -> np.ndarray:
    from pyhdf.SD import SD, SDC

    fichier = SD(str(chemin), SDC.READ)
    try:
        dates = fichier.select("Burn Date").get()
    finally:
        fichier.end()
    brule = (dates >= 1) & (dates <= 366) & (codes > 0)
    return np.bincount(codes[brule].astype(np.int64), minlength=n + 1).astype(np.float64) * HA_PIXEL


class Calcul:
    def __init__(self, communes: Communes, cache: Path):
        self.communes = communes
        self.n = len(communes)
        self.cache = cache / "mcd64a1"
        self.cache.mkdir(parents=True, exist_ok=True)
        sinus = [{**e, "geometry": geometrie_sinus(e["geometry"])} for e in communes.entites]
        self.communes_sinus = Communes(sinus, communes.wilayas)
        self.codes: dict[tuple[int, int], np.ndarray] = {}

    def codes_tuile(self, h: int, v: int) -> np.ndarray:
        if (h, v) not in self.codes:
            self.codes[(h, v)] = self.communes_sinus.codes(TAILLE_TUILE, TAILLE_TUILE, transform_tuile(h, v))
        return self.codes[(h, v)]

    def resultat_fichier(self, annee: int, jour: int, h: int, v: int, url: str | None) -> np.ndarray:
        """Hectares brûlés par commune (indice 0 = hors communes) pour une tuile et un mois, en cache."""
        chemin_cache = self.cache / f"{annee}{jour:03d}-h{h:02d}v{v:02d}.npy"
        if chemin_cache.exists():
            return np.load(chemin_cache)
        codes = self.codes_tuile(h, v)
        if url is None or not codes.any():
            resultat = np.zeros(self.n + 1)
        else:
            with tempfile.TemporaryDirectory() as dossier:
                destination = Path(dossier) / "tuile.hdf"
                telecharger_hdf(url, destination)
                resultat = ha_par_commune(destination, codes, self.n)
        np.save(chemin_cache, resultat)
        return resultat

    def mois_publies(self, debut: int, fin: int | None) -> list[tuple[int, int, int]]:
        """(année, mois, jour du dossier) de chaque mois publié depuis `debut`."""
        annees = sorted(int(e["name"]) for e in lister(URL_ARCHIVE) if e["name"].isdigit())
        mois = []
        for annee in annees:
            if annee < debut or (fin and annee > fin):
                continue
            for e in lister(f"{URL_ARCHIVE}/{annee}"):
                if e["name"].isdigit():
                    jour = int(e["name"])
                    mois.append((annee, date.fromordinal(date(annee, 1, 1).toordinal() + jour - 1).month, jour))
        return sorted(mois)

    def calculer(self, debut: int, fin: int | None) -> dict[tuple[int, int], np.ndarray]:
        publies = self.mois_publies(debut, fin)
        print(f"{len(publies)} mois publiés depuis {debut}.", flush=True)
        resultats: dict[tuple[int, int], np.ndarray] = {}

        def un_mois(entree):
            annee, mois, jour = entree
            manquants = [(h, v) for h, v in TUILES if not (self.cache / f"{annee}{jour:03d}-h{h:02d}v{v:02d}.npy").exists()]
            liens = {}
            if manquants:
                for e in lister(f"{URL_ARCHIVE}/{annee}/{jour:03d}"):
                    for h, v in manquants:
                        if f".h{h:02d}v{v:02d}." in e["name"]:
                            liens[(h, v)] = e["downloadsLink"]
            total = np.zeros(self.n + 1)
            for h, v in TUILES:
                total += self.resultat_fichier(annee, jour, h, v, liens.get((h, v)))
            return (annee, mois), total

        for tuile in TUILES:  # rasterisation des communes avant les lectures en parallèle
            self.codes_tuile(*tuile)
        with ThreadPoolExecutor(max_workers=LECTURES_SIMULTANEES) as lecteurs:
            for k, (cle, total) in enumerate(lecteurs.map(un_mois, publies), 1):
                resultats[cle] = total
                if k % 12 == 0:
                    print(f"  {k}/{len(publies)} mois ({cle[0]})", flush=True)
        return resultats


def publier(communes: Communes, resultats: dict[tuple[int, int], np.ndarray], sortie: Path) -> dict:
    sortie.mkdir(parents=True, exist_ok=True)
    n = len(communes)
    par_annee: dict[int, dict[int, np.ndarray]] = {}
    for (annee, mois), valeurs in resultats.items():
        par_annee.setdefault(annee, {})[mois] = valeurs
    annees = [a for a in sorted(par_annee) if len(par_annee[a]) == 12]
    if not annees:
        sys.exit("Aucune année complète.")
    surfaces = np.array([0.0] + [_c.surface_km2(communes.entites[i]["geometry"]) for i in range(n)])
    identites = [communes.proprietes(i) for i in range(n)]
    par_wilaya: dict[str, list[int]] = {}
    for i, identite in enumerate(identites):
        par_wilaya.setdefault(identite["code_wilaya"], []).append(i + 1)

    annuel = {a: sum(par_annee[a].values()) for a in annees}  # hectares par commune
    mensuel = {(a, m): par_annee[a][m] for a in annees for m in range(1, 13)}

    wilayas = []
    for annee in annees:
        for code in sorted(par_wilaya):
            indices = par_wilaya[code]
            w = communes.wilayas[int(code)]
            ha = float(annuel[annee][indices].sum())
            par_mois = [float(mensuel[(annee, m)][indices].sum()) for m in range(1, 13)]
            wilayas.append({
                "code_wilaya": code, "wilaya": w["name_fr"], "wilaya_ar": w["name_ar"], "annee": annee,
                "surface_brulee_ha": arrondi(ha, 0),
                "part_territoire_pct": arrondi(ha / (surfaces[indices].sum() * 100) * 100, 3),
                "mois_le_plus_touche": MOIS[int(np.argmax(par_mois))] if ha > 0 else None,
                "communes_touchees": int((annuel[annee][indices] > 0).sum()),
            })

    total_communes = sum(annuel.values())
    communes_bilan, communes_annuelles = [], []
    for i, identite in enumerate(identites):
        base = {k: v for k, v in identite.items() if k != "code_postal"}
        serie = [float(annuel[a][i + 1]) for a in annees]
        maxi = int(np.argmax(serie))
        communes_bilan.append({
            **base,
            "surface_brulee_totale_ha": arrondi(total_communes[i + 1], 0),
            "moyenne_annuelle_ha": arrondi(total_communes[i + 1] / len(annees), 0),
            "annees_touchees": int(sum(1 for s in serie if s > 0)),
            "annee_la_plus_touchee": annees[maxi] if serie[maxi] > 0 else None,
            "surface_annee_la_plus_touchee_ha": arrondi(serie[maxi], 0),
            "part_territoire_brulee_cumulee_pct": arrondi(total_communes[i + 1] / (surfaces[i + 1] * 100) * 100, 2) if surfaces[i + 1] else None,
        })
        for a, s in zip(annees, serie):
            if s > 0:
                communes_annuelles.append({**base, "annee": a, "surface_brulee_ha": arrondi(s, 0)})

    nationale_annees = {a: float(annuel[a][1:].sum()) for a in annees}
    mensuelles = [{"date": f"{a}-{m:02d}", "annee": a, "mois": MOIS[m - 1], "surface_brulee_ha": arrondi(float(mensuel[(a, m)][1:].sum()), 0)}
                  for a in annees for m in range(1, 13)]
    nationale = []
    for a in annees:
        nationale += [
            {"annee": a, "indicateur": "Surface brûlée", "valeur": arrondi(nationale_annees[a], 0), "unite": "ha"},
            {"annee": a, "indicateur": "Communes touchées", "valeur": int((annuel[a][1:] > 0).sum()), "unite": "communes"},
            {"annee": a, "indicateur": "Surface brûlée de juin à septembre", "valeur": arrondi(sum(float(mensuel[(a, m)][1:].sum()) for m in range(6, 10)), 0), "unite": "ha"},
        ]

    ecrire(sortie, "surfaces-brulees-wilayas", wilayas)
    ecrire(sortie, "surfaces-brulees-communes", communes_bilan)
    ecrire(sortie, "surfaces-brulees-communes-annuelles", communes_annuelles)
    ecrire(sortie, "surfaces-brulees-mensuelles", mensuelles)
    ecrire(sortie, "surfaces-brulees-nationale", nationale)

    derniere = annees[-1]
    annee_max = max(annees, key=lambda a: nationale_annees[a])
    moyenne = sum(nationale_annees.values()) / len(annees)
    mois_total = [sum(float(mensuel[(a, m)][1:].sum()) for a in annees) for m in range(1, 13)]
    total_wilayas = {code: float(total_communes[ind].sum()) for code, ind in par_wilaya.items()}
    tete_wilayas = sorted(total_wilayas, key=lambda c: -total_wilayas[c])[:5]
    tete_communes = sorted(range(n), key=lambda i: -total_communes[i + 1])[:5]
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "premiere_annee": annees[0],
        "derniere_annee": derniere,
        "nb_annees": len(annees),
        "surface_derniere_annee_ha": arrondi(nationale_annees[derniere], 0),
        "moyenne_annuelle_ha": arrondi(moyenne, 0),
        "annee_max": annee_max,
        "surface_annee_max_ha": arrondi(nationale_annees[annee_max], 0),
        "surface_totale_ha": arrondi(sum(nationale_annees.values()), 0),
        "part_ete_pct": arrondi(sum(mois_total[5:9]) / sum(mois_total) * 100, 1) if sum(mois_total) else None,
        "mois_le_plus_touche": MOIS[int(np.argmax(mois_total))],
        "wilayas_les_plus_touchees": [{"wilaya": communes.wilayas[int(c)]["name_fr"], "surface_totale_ha": arrondi(total_wilayas[c], 0)} for c in tete_wilayas],
        "communes_les_plus_touchees": [{"commune": identites[i]["commune"], "wilaya": identites[i]["wilaya"],
                                        "surface_totale_ha": arrondi(total_communes[i + 1], 0)} for i in tete_communes],
        "par_annee": {str(a): arrondi(nationale_annees[a], 0) for a in annees},
        "nb_lignes": {"surfaces-brulees-wilayas": len(wilayas), "surfaces-brulees-communes": n,
                      "surfaces-brulees-communes-annuelles": len(communes_annuelles),
                      "surfaces-brulees-mensuelles": len(mensuelles), "surfaces-brulees-nationale": len(nationale)},
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(rapport, ensure_ascii=False, indent=1)[:5000])
    return rapport


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie" / "brulures")
    arguments.add_argument("--debut", type=int, default=PREMIERE_ANNEE)
    arguments.add_argument("--fin", type=int, default=None, help="dernière année lue (essai local)")
    options = arguments.parse_args()
    if not jeton():
        sys.exit("Variable EARTHDATA_TOKEN absente : jeton NASA Earthdata nécessaire.")
    communes = charger_communes(options.cache)
    calcul = Calcul(communes, options.cache)
    publier(communes, calcul.calculer(options.debut, options.fin), options.sortie)


if __name__ == "__main__":
    main()
