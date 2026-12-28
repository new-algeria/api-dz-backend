"""Les bâtiments d'Alger, d'Oran et de Constantine en 3D : calcul complet, d'une commande.

    python scripts/batiments-3d/calculer.py --cache CACHE --sortie SORTIE [--villes alger,oran] [--annee 2023]

Écrit dans SORTIE les fichiers publiés et `rapport.json`, lu par publier.ts. Une ville à la fois : environ quatre minutes
et 4 Go de mémoire pour Alger.
"""
from __future__ import annotations

import argparse
import gc
import hashlib
import json
import warnings
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely
from rasterio.errors import NotGeoreferencedWarning

import tuiles
from collecter import CONFIANCE_MIN, ECART_MAX_M, SATELLITE_BATIMENTS_MIN, SATELLITE_ECART_MAX_M, VILLES, collecter
from hauteurs import SEUIL_PRESENCE, enrichir

HAUTEUR_IMMEUBLE_M = 19
"""Environ six étages et plus."""
COMMUNE_BATIMENTS_MIN = 100
CREDIT = "Google Open Buildings v3 et 2.5D Temporal ; communes : GeoAlgeria (ODbL 1.0) ; calcul data-dz"
COLONNES = [
    "id_batiment", "ville", "ensemble", "zone", "code_commune", "commune", "wilaya", "surface_m2", "confiance",
    "hauteur_m", "hauteur_p90_m", "hauteur_ecart_type_m", "nb_pixels", "annee_hauteur", "geometry",
]
WILAYAS = {9: "Blida", 16: "Alger", 25: "Constantine", 31: "Oran", 35: "Boumerdès", 42: "Tipaza"}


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


def ecrire_parquet(batiments: gpd.GeoDataFrame, chemin: Path) -> None:
    """GeoParquet en WGS 84, coordonnées arrondies à 1 cm, trié par commune pour des lectures partielles rapides."""
    sortie = batiments.sort_values(["code_commune", "id_batiment"]).to_crs(4326)
    sortie["geometry"] = shapely.transform(sortie.geometry.to_numpy(), lambda c: np.round(c, 7))
    sortie[COLONNES].to_parquet(chemin, index=False, compression="zstd", compression_level=12, write_covering_bbox=False)


def calculer(villes: list[str], annee: int, cache: Path, sortie: Path) -> dict:
    sortie.mkdir(parents=True, exist_ok=True)
    contours, communes, resumes, manifeste = [], [], [], []
    for code in villes:
        resultat = collecter(code, cache)
        batiments = enrichir(resultat.empreintes, annee, cache)
        batiments = batiments.rename(columns={"area_in_meters": "surface_m2", "confidence": "confiance"})
        batiments["surface_m2"] = batiments["surface_m2"].astype("float64").round(1)
        batiments["confiance"] = batiments["confiance"].astype("float64").round(3)
        batiments["wilaya"] = batiments["code_wilaya"].map(WILAYAS)
        if batiments["wilaya"].isna().any():
            raise ValueError(f"Wilaya inattendue : {sorted(batiments.loc[batiments['wilaya'].isna(), 'code_wilaya'].unique())}")

        ecrire_parquet(batiments, sortie / f"batiments-{code}.parquet")
        modele = tuiles.construire(batiments, sortie / f"modele-3d-{code}.3tz", CREDIT)
        for commune, groupe in batiments.groupby(["code_commune", "commune", "wilaya"]):
            if len(groupe) >= COMMUNE_BATIMENTS_MIN:
                communes.append({"ville": VILLES[code].nom, "commune": commune[1], "wilaya": commune[2], **resumer(groupe)})
        surface = resultat.contours.area.sum() / 1e6
        resumes.append({
            "code": code, "ville": VILLES[code].nom, **resumer(batiments), "surface_km2": arrondi(surface, 0),
            "communes": int(batiments["code_commune"].nunique()),
            "satellites": resultat.contours.loc[resultat.contours["zone"] == "satellite", "nom"].tolist(),
            "tuiles": modele["tuiles"],
        })
        contours.append(resultat.contours.to_crs(4326)[["ville", "nom", "zone", "nb_batiments", "geometry"]])
        for fichier in (f"batiments-{code}.parquet", f"modele-3d-{code}.3tz"):
            octets = (sortie / fichier).read_bytes()
            manifeste.append({"fichier": fichier, "ville": VILLES[code].nom, "batiments": len(batiments), "taille_octets": len(octets), "sha256": hashlib.sha256(octets).hexdigest()})
        print(f"{VILLES[code].nom} : {resumes[-1]}", flush=True)
        del resultat, batiments
        gc.collect()

    tous = gpd.GeoDataFrame(pd.concat(contours, ignore_index=True), crs=4326)
    tous["geometry"] = shapely.transform(tous.geometry.to_numpy(), lambda c: np.round(c, 5))
    (sortie / "contours-agglomerations.geojson").write_text(tous.to_json(drop_id=True, ensure_ascii=False, separators=(",", ":")), "utf-8")
    communes.sort(key=lambda c: (-c["hauteur_mediane_m"], c["commune"]))
    for nom, lignes in (("hauteurs-communes", communes), ("fichiers-3d", manifeste)):
        (sortie / f"{nom}.json").write_text(json.dumps(lignes, ensure_ascii=False, indent=1), "utf-8")
        pd.DataFrame(lignes).to_csv(sortie / f"{nom}.csv", index=False)
    rapport = {
        "annee_hauteur": annee, "seuil_confiance": CONFIANCE_MIN, "seuil_presence": SEUIL_PRESENCE, "ecart_max_m": ECART_MAX_M,
        "satellite_batiments_min": SATELLITE_BATIMENTS_MIN, "satellite_ecart_max_m": SATELLITE_ECART_MAX_M,
        "batiments": sum(v["batiments"] for v in resumes), "villes": resumes,
        "octets_max": max(f["taille_octets"] for f in manifeste),
        "nb_lignes": {"hauteurs-communes": len(communes), "contours-agglomerations": len(tous), "fichiers-3d": len(manifeste)},
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1), "utf-8")
    return rapport


if __name__ == "__main__":
    analyseur = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    analyseur.add_argument("--cache", type=Path, default=Path("cache"))
    analyseur.add_argument("--sortie", type=Path, default=Path("sortie"))
    analyseur.add_argument("--villes", default=",".join(VILLES), help="codes séparés par des virgules")
    analyseur.add_argument("--annee", type=int, default=2023, choices=range(2016, 2024))
    options = analyseur.parse_args()
    codes = options.villes.split(",")
    if inconnues := set(codes) - set(VILLES):
        analyseur.error(f"villes inconnues : {', '.join(sorted(inconnues))}")
    # rasterio prévient pour chaque grille faite en mémoire : sans objet ici.
    warnings.filterwarnings("ignore", category=NotGeoreferencedWarning)
    calculer(codes, options.annee, options.cache, options.sortie)
