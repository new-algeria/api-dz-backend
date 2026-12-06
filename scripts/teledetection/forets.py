"""
Forêts : couvert arboré de 2000 et pertes de couvert arboré chaque année depuis 2001, par wilaya, d'après Global
Forest Change (Hansen et al., université du Maryland, Science 2013, mises à jour annuelles ; CC BY 4.0).

- Grilles de 0,00025° (≈ 28 m) en tuiles de 10° × 10° ; les 9 tuiles qui couvrent l'Algérie (≈ 1,5 Go pour les trois
  couches) sont lues par bandes de lignes, sans jamais tout charger en mémoire.
- Couvert arboré de 2000 : cellules où les arbres de plus de 5 m couvrent au moins 30 % du sol (seuil par défaut de
  Global Forest Watch). Pertes : cellules de ce couvert dont la perte est datée de l'année (`lossyear`). Gain : arbres
  apparus entre 2000 et 2012 (la seule période publiée).
- La version la plus récente (GFC-AAAA-v1.N) est trouvée seule dans le bucket public de Google.

    python scripts/teledetection/forets.py [--cache D] [--sortie D]

Écrit : forets-wilayas (principal, wilaya × année), forets-bilan-wilayas, forets-nationale, rapport.json.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import Window

sys.path.insert(0, str(Path(__file__).resolve().parent))
from commun import (  # noqa: E402
    NB_CODES,
    TRANSFORM,
    HAUTEUR,
    LARGEUR,
    Wilayas,
    arrondi,
    charger_wilayas,
    ecrire,
    ecrire_rapport,
    ligne_wilaya,
    lire_texte,
    surface_cellules,
    surface_lignes,
    telecharger,
)

URL_BUCKET = "https://storage.googleapis.com/earthenginepartners-hansen"
URL_LISTE = "https://storage.googleapis.com/storage/v1/b/earthenginepartners-hansen/o?delimiter=/&prefix=GFC-"
TUILES = [f"{lat}_{lon}" for lat in ("40N", "30N", "20N") for lon in ("010W", "000E", "010E")]
COUCHES = ("treecover2000", "lossyear", "gain")
SEUIL_COUVERT = 30  # % de couvert arboré en 2000
HAUTEUR_BANDE = 1000
DOSSIER = Path(__file__).resolve().parent


def derniere_version(prefixes: list[str]) -> tuple[str, int]:
    """« GFC-2025-v1.13 » et sa dernière année de pertes (2025), parmi les dossiers du bucket."""
    versions = [(int(m[2]), int(m[3]), m[1]) for p in prefixes if (m := re.fullmatch(r"(GFC-(\d{4})-v1\.(\d+))/?", p))]
    if not versions:
        sys.exit(f"Aucune version GFC-AAAA-v1.N dans le bucket : {prefixes}")
    annee, _, nom = max(versions)
    return nom, annee


def accumuler(codes: np.ndarray, couvert: np.ndarray, perte: np.ndarray, gain: np.ndarray, aires: np.ndarray, nb_annees: int, cumul: dict) -> None:
    """Ajoute une bande : surfaces (ha) de couvert 2000, de pertes par année et de gain, par code de wilaya."""
    poids = np.broadcast_to(aires[:, None] * 100.0, codes.shape)  # km² → ha
    foret = (couvert >= SEUIL_COUVERT) & (codes > 0)
    c, w = codes[foret].astype(np.int64), poids[foret]
    cumul["foret_2000"] += np.bincount(c, weights=w, minlength=NB_CODES)
    annees = np.minimum(perte[foret].astype(np.int64), nb_annees)
    cumul["pertes"] += np.bincount(c * (nb_annees + 1) + annees, weights=w, minlength=NB_CODES * (nb_annees + 1)).reshape(NB_CODES, nb_annees + 1)
    pousse = (gain == 1) & (codes > 0)
    cumul["gain"] += np.bincount(codes[pousse].astype(np.int64), weights=poids[pousse], minlength=NB_CODES)


def traiter_tuile(chemins: dict[str, Path], wilayas: Wilayas, nb_annees: int, cumul: dict) -> None:
    with rasterio.open(chemins["treecover2000"]) as couvert_, rasterio.open(chemins["lossyear"]) as perte_, rasterio.open(chemins["gain"]) as gain_:
        if not (couvert_.shape == perte_.shape == gain_.shape) or couvert_.transform != perte_.transform:
            sys.exit(f"Couches de la tuile {chemins['lossyear'].name} incohérentes.")
        transform = couvert_.transform
        for debut in range(0, couvert_.height, HAUTEUR_BANDE):
            hauteur = min(HAUTEUR_BANDE, couvert_.height - debut)
            nord = transform.f + debut * transform.e
            sud = nord + hauteur * transform.e
            if not wilayas.touche(transform.c, sud, transform.c + couvert_.width * transform.a, nord):
                continue
            fenetre = Window(0, debut, couvert_.width, hauteur)
            couvert = couvert_.read(1, window=fenetre)
            gain = gain_.read(1, window=fenetre)
            if not (couvert >= SEUIL_COUVERT).any() and not gain.any():
                continue  # désert : aucun arbre, inutile de tracer les wilayas
            codes = wilayas.codes(hauteur, couvert_.width, rasterio.windows.transform(fenetre, transform))
            if not codes.any():
                continue
            perte = perte_.read(1, window=fenetre)
            accumuler(codes, couvert, perte, gain, surface_lignes(transform, hauteur, debut), nb_annees, cumul)


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache" / "forets")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie" / "forets")
    arguments.add_argument("--garder", action="store_true", help="garder les tuiles téléchargées (essais locaux)")
    options = arguments.parse_args()
    cache, sortie = options.cache, options.sortie

    version, derniere_annee = derniere_version(json.loads(lire_texte(URL_LISTE)).get("prefixes", []))
    nb_annees = derniere_annee - 2000
    print(f"Version {version} : pertes de 2001 à {derniere_annee}.")

    entites, noms = charger_wilayas(cache)
    wilayas = Wilayas(entites)
    cumul = {"foret_2000": np.zeros(NB_CODES), "pertes": np.zeros((NB_CODES, nb_annees + 1)), "gain": np.zeros(NB_CODES)}
    for tuile in TUILES:
        chemins = {couche: telecharger(f"{URL_BUCKET}/{version}/Hansen_{version}_{couche}_{tuile}.tif", cache / "tuiles" / f"Hansen_{version}_{couche}_{tuile}.tif") for couche in COUCHES}
        traiter_tuile(chemins, wilayas, nb_annees, cumul)
        print(f"Tuile {tuile} : couvert arboré 2000 cumulé {cumul['foret_2000'].sum():,.0f} ha.")
        if not options.garder:
            for chemin in chemins.values():
                chemin.unlink()

    codes = Wilayas(entites).codes(HAUTEUR, LARGEUR, TRANSFORM)
    surfaces_ha = np.bincount(codes.ravel(), weights=np.where(codes > 0, surface_cellules(), 0.0).ravel(), minlength=NB_CODES) * 100
    foret = cumul["foret_2000"]
    pertes = cumul["pertes"][:, 1:]  # colonne 0 = pas de perte
    annees = list(range(2001, derniere_annee + 1))
    if foret.sum() < 100_000:
        sys.exit(f"Couvert arboré de 2000 anormalement faible : {foret.sum():,.0f} ha.")

    lignes: list[dict] = []
    for code in sorted(noms):
        cumulee = np.cumsum(pertes[code])
        for i, annee in enumerate(annees):
            lignes.append({
                **ligne_wilaya(code, noms),
                "annee": annee,
                "perte_couvert_arbore_ha": arrondi(pertes[code, i], 0),
                "perte_cumulee_ha": arrondi(cumulee[i], 0),
                "part_couvert_2000_perdue_pct": arrondi(100 * cumulee[i] / foret[code], 2) if foret[code] > 0 else None,
                "couvert_arbore_2000_ha": arrondi(foret[code], 0),
            })

    bilan: list[dict] = []
    for code in sorted(noms):
        total = pertes[code].sum()
        pire = int(np.argmax(pertes[code]))
        bilan.append({
            **ligne_wilaya(code, noms),
            "couvert_arbore_2000_ha": arrondi(foret[code], 0),
            "part_du_territoire_pct": arrondi(100 * foret[code] / surfaces_ha[code], 2),
            f"perte_2001_{derniere_annee}_ha": arrondi(total, 0),
            "part_couvert_2000_perdue_pct": arrondi(100 * total / foret[code], 2) if foret[code] > 0 else None,
            "annee_de_plus_forte_perte": annees[pire] if pertes[code, pire] > 0 else None,
            "plus_forte_perte_annuelle_ha": arrondi(pertes[code, pire], 0),
            "gain_2000_2012_ha": arrondi(cumul["gain"][code], 0),
        })

    national = pertes.sum(axis=0)
    cumul_national = np.cumsum(national)
    total_2000 = foret.sum()
    nationale: list[dict] = []
    for i, annee in enumerate(annees):
        nationale += [
            {"annee": annee, "indicateur": "Perte de couvert arboré", "valeur": arrondi(national[i], 0), "unite": "ha"},
            {"annee": annee, "indicateur": "Perte cumulée depuis 2001", "valeur": arrondi(cumul_national[i], 0), "unite": "ha"},
            {"annee": annee, "indicateur": "Part du couvert arboré de 2000 perdue", "valeur": arrondi(100 * cumul_national[i] / total_2000, 2), "unite": "%"},
        ]

    ecrire(sortie, "forets-wilayas", lignes)
    ecrire(sortie, "forets-bilan-wilayas", bilan)
    ecrire(sortie, "forets-nationale", nationale)

    classement = sorted(noms, key=lambda c: -foret[c])
    pire_annee = int(np.argmax(national))
    ecrire_rapport(sortie, {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "version": version,
        "premiere_annee": annees[0],
        "derniere_annee": derniere_annee,
        "seuil_couvert_pct": SEUIL_COUVERT,
        "nb_wilayas": len(noms),
        "couvert_2000_ha": arrondi(total_2000, 0),
        "perte_totale_ha": arrondi(national.sum(), 0),
        "part_perdue_pct": arrondi(100 * national.sum() / total_2000, 2),
        "gain_2000_2012_ha": arrondi(cumul["gain"].sum(), 0),
        "annee_de_plus_forte_perte": annees[pire_annee],
        "plus_forte_perte_ha": arrondi(national[pire_annee], 0),
        "derniere_perte_ha": arrondi(national[-1], 0),
        "pertes_par_annee": {str(a): arrondi(national[i], 0) for i, a in enumerate(annees)},
        "wilayas_les_plus_boisees": [{"wilaya": noms[c]["name_fr"], "couvert_2000_ha": arrondi(foret[c], 0), "part_du_territoire_pct": arrondi(100 * foret[c] / surfaces_ha[c], 1)} for c in classement[:5]],
        "wilayas_les_plus_touchees": [{"wilaya": noms[c]["name_fr"], "perte_ha": arrondi(pertes[c].sum(), 0)} for c in sorted(noms, key=lambda c: -pertes[c].sum())[:5]],
        "nb_lignes": {"forets-wilayas": len(lignes), "forets-bilan-wilayas": len(bilan), "forets-nationale": len(nationale)},
    })


if __name__ == "__main__":
    main()
