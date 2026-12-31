"""Les villes d'Algérie en 3D : calcul complet, d'une commande.

    python scripts/batiments-3d/calculer.py --cache CACHE --sortie SORTIE [--villes alger,oran] [--annee 2023]

Écrit dans SORTIE, par ville, le modèle 3D (`.3tz`) et la maquette du centre (`.glb`, `.obj`, `.stl`), seuls fichiers publiés, et
`rapport.json`, lu par publier.ts. Une ville à la fois : environ quatre minutes et 4 Go de mémoire pour Alger. Avec
`--controle`, garde aussi la liste des bâtiments, pour verifier_hauteurs.py ; elle n'est jamais publiée.
"""
from __future__ import annotations

import argparse
import gc
import json
import warnings
from pathlib import Path

import pandas as pd
from rasterio.errors import NotGeoreferencedWarning

import maquette
import sol
import tuiles
from collecter import CONFIANCE_MIN, ECART_MAX_M, SATELLITE_BATIMENTS_MIN, SATELLITE_ECART_MAX_M, VILLES, collecter
from hauteurs import SEUIL_PRESENCE, enrichir

HAUTEUR_IMMEUBLE_M = 19
"""Environ six étages et plus."""
CREDIT = "Google Open Buildings v3 et 2.5D Temporal (ODbL 1.0) ; calcul data-dz"
CREDIT_SOL = f"couleurs : contient des données Copernicus Sentinel modifiées ({sol.ANNEE_IMAGES}) ; sol : © contributeurs OpenStreetMap (ODbL)"


def arrondi(valeur: float, decimales: int = 1) -> float | None:
    return None if pd.isna(valeur) else round(float(valeur), decimales)


def resumer(batiments: pd.DataFrame) -> dict:
    connues = batiments["hauteur_m"].dropna()
    return {
        "batiments": len(batiments),
        "part_avec_hauteur_pct": arrondi(100 * len(connues) / len(batiments)),
        "hauteur_mediane_m": arrondi(connues.median()),
        "hauteur_p90_m": arrondi(connues.quantile(0.9)),
        "immeubles_19m_et_plus": int((connues >= HAUTEUR_IMMEUBLE_M).sum()),
        "emprise_km2": arrondi(batiments["surface_m2"].sum() / 1e6, 2),
    }


def calculer(villes: list[str], annee: int, cache: Path, sortie: Path, controle: bool = False) -> dict:
    sortie.mkdir(parents=True, exist_ok=True)
    resumes, octets = [], []
    for code in villes:
        resultat = collecter(code, cache)
        batiments = enrichir(resultat.empreintes, annee, cache).rename(columns={"area_in_meters": "surface_m2"})
        image = sol.preparer(code, batiments)
        batiments[["toit_r", "toit_v", "toit_b"]] = sol.couleurs_toits(batiments, image)
        modele = tuiles.construire(batiments, sortie / f"modele-3d-{code}.3tz", f"{CREDIT} ; {CREDIT_SOL}",
                                   sol=lambda archive: sol.ecrire_sol(code, batiments, image, cache, archive))
        centre = maquette.construire(batiments, code, VILLES[code].nom, annee, sortie / f"centre-{code}.glb", CREDIT)
        octets += [modele["octets"], centre["octets"]]
        resumes.append({
            "code": code, "ville": VILLES[code].nom, **resumer(batiments), "surface_km2": arrondi(resultat.contours.area.sum() / 1e6, 0),
            "satellites": resultat.contours.loc[resultat.contours["zone"] == "satellite", "nom"].tolist(),
            "tuiles": modele["tuiles"], "tuiles_sol": modele["sol"]["tuiles"], "octets_modele": modele["octets"], "centre_batiments": centre["batiments"],
        })
        if controle:
            batiments[["hauteur_m", "surface_m2", "geometry"]].to_crs(4326).to_parquet(sortie / f"controle-{code}.parquet", index=False)
        print(f"{VILLES[code].nom} : {resumes[-1]}", flush=True)
        del resultat, batiments, image
        gc.collect()

    rapport = {
        "annee_hauteur": annee, "seuil_confiance": CONFIANCE_MIN, "seuil_presence": SEUIL_PRESENCE, "ecart_max_m": ECART_MAX_M,
        "satellite_batiments_min": SATELLITE_BATIMENTS_MIN, "satellite_ecart_max_m": SATELLITE_ECART_MAX_M,
        "batiments": sum(v["batiments"] for v in resumes), "villes": resumes, "octets_max": max(octets),
        "centre_cote_m": maquette.COTE_M, "echelle_impression": maquette.ECHELLE_IMPRESSION,
        "annee_couleurs": sol.ANNEE_IMAGES, "nb_lignes": {},
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1), "utf-8")
    return rapport


if __name__ == "__main__":
    analyseur = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    analyseur.add_argument("--cache", type=Path, default=Path("cache"))
    analyseur.add_argument("--sortie", type=Path, default=Path("sortie"))
    analyseur.add_argument("--villes", default=",".join(VILLES), help="codes séparés par des virgules")
    analyseur.add_argument("--annee", type=int, default=2023, choices=range(2016, 2024))
    analyseur.add_argument("--controle", action="store_true", help="garder la liste des bâtiments pour verifier_hauteurs.py")
    options = analyseur.parse_args()
    codes = options.villes.split(",")
    if inconnues := set(codes) - set(VILLES):
        analyseur.error(f"villes inconnues : {', '.join(sorted(inconnues))}")
    # rasterio prévient pour chaque grille faite en mémoire : sans objet ici.
    warnings.filterwarnings("ignore", category=NotGeoreferencedWarning)
    calculer(codes, options.annee, options.cache, options.sortie, options.controle)
