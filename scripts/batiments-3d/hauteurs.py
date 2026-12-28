"""
Enrichit des empreintes de bâtiments avec le raster annuel de hauteur
Google Open Buildings Temporal.

Entrées : un GeoJSON/GeoParquet d'empreintes pour UNE ville et un GeoTIFF
de hauteur Google Temporal correspondant à une année.
Sortie : GeoParquet avec hauteur médiane, dispersion et nombre de pixels.

Ce script n'invente aucune hauteur : sans pixel valide dans l'empreinte,
height_m reste null. Les valeurs du raster sont interprétées en mètres.
"""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Any

import geopandas as gpd
import numpy as np
import rasterio
from rasterio.mask import mask
from shapely.geometry import mapping


SOURCE_HAUTEUR = "Google Open Buildings 2.5D Temporal"


def statistiques_pixels(valeurs: Any, presence: Any | None = None, seuil_presence: float = 0.5) -> dict[str, float | int | None]:
    """Résume les pixels valides (> 0 m) sans convertir une absence en zéro."""
    tableau = np.ma.asarray(valeurs)
    donnees = np.asarray(tableau.compressed(), dtype="float64")
    masque = np.isfinite(donnees) & (donnees > 0)\n    if presence is not None:\n        confiance = np.asarray(np.ma.asarray(presence).filled(0), dtype="float64").ravel()\n        if confiance.size != donnees.size:\n            raise ValueError("Les bandes hauteur et présence doivent avoir la même taille.")\n        masque &= np.isfinite(confiance) & (confiance >= seuil_presence)\n    valides = donnees[masque]
    if valides.size == 0:
        return {
            "height_m": None,
            "height_p90_m": None,
            "height_std_m": None,
            "height_pixel_count": 0,
        }
    return {
        "height_m": round(float(np.median(valides)), 2),
        "height_p90_m": round(float(np.percentile(valides, 90)), 2),
        "height_std_m": round(float(np.std(valides)), 2),
        "height_pixel_count": int(valides.size),
    }


def identifiant_batiment(proprietes: dict[str, Any], ville: str, index: int) -> str:
    """Privilégie un identifiant source ; sinon crée un identifiant stable dans le fichier ville."""
    for champ in ("building_id", "id", "osm_id", "id_building"):
        valeur = proprietes.get(champ)
        if valeur is not None and str(valeur).strip():
            return str(valeur)
    return f"{ville.lower()}-{index:09d}"


def enrichir(
    empreintes: gpd.GeoDataFrame,
    raster_path: Path,
    ville: str,
    annee: int,
    bande: int = 1,
    limite: int | None = None,
) -> gpd.GeoDataFrame:
    if empreintes.crs is None:
        raise ValueError("Le fichier d'empreintes doit déclarer son CRS.")
    if empreintes.empty:
        raise ValueError("Le fichier d'empreintes est vide.")
    if not ville.strip():
        raise ValueError("Le nom de ville est obligatoire.")

    entree = empreintes.copy()
    if limite is not None:
        entree = entree.head(limite).copy()

    with rasterio.open(raster_path) as raster:
        if raster.crs is None:
            raise ValueError("Le raster de hauteur doit déclarer son CRS.")
        if bande < 1 or bande > raster.count:
            raise ValueError(f"Bande {bande} invalide : le raster contient {raster.count} bande(s).")

        reprojetees = entree.to_crs(raster.crs)
        resultats = []
        for index, (_, ligne) in enumerate(reprojetees.iterrows(), start=1):
            geom = ligne.geometry
            if geom is None or geom.is_empty:
                stats = statistiques_pixels([])
            else:
                try:
                    pixels, _ = mask(
                        raster,
                        [mapping(geom)],
                        indexes=bande,
                        crop=True,
                        all_touched=False,
                        filled=False,
                    )
                    stats = statistiques_pixels(pixels)
                except ValueError:
                    # Empreinte hors emprise du raster ou sans intersection.
                    stats = statistiques_pixels([])

            props = ligne.drop(labels=[reprojetees.geometry.name]).to_dict()
            props["building_id"] = identifiant_batiment(props, ville, index)
            props["city"] = ville
            props["reference_year"] = annee
            props["height_source"] = SOURCE_HAUTEUR if stats["height_m"] is not None else None
            props["height_method"] = "median_valid_raster_pixels_inside_footprint" if stats["height_m"] is not None else None
            props.update(stats)
            resultats.append(props)

    sortie = gpd.GeoDataFrame(resultats, geometry=list(reprojetees.geometry), crs=reprojetees.crs)
    # Retourne les empreintes dans leur CRS d'origine pour ne pas modifier silencieusement
    # la géométrie livrée par la source.
    return sortie.to_crs(empreintes.crs)


def main() -> None:
    parser = argparse.ArgumentParser(description="Estime les hauteurs de bâtiments depuis Google Open Buildings Temporal.")
    parser.add_argument("--empreintes", required=True, type=Path, help="GeoJSON ou GeoParquet des empreintes d'une ville.")
    parser.add_argument("--raster-hauteur", required=True, type=Path, help="GeoTIFF annuel de hauteur Google Temporal.")
    parser.add_argument("--ville", required=True, choices=("alger", "oran", "constantine"))
    parser.add_argument("--annee", required=True, type=int, help="Année de référence du raster (2016–2023).")
    parser.add_argument("--bande", type=int, default=2, help="Bande raster de hauteur en mètres (défaut Google Temporal : 2).")\n    parser.add_argument("--presence-bande", type=int, default=3, help="Bande de confiance présence (défaut Google Temporal : 3 ; 0 pour désactiver).")\n    parser.add_argument("--seuil-presence", type=float, default=0.5, help="Seuil de présence [0,1] (défaut : 0.5).")
    parser.add_argument("--sortie", required=True, type=Path, help="Chemin du GeoParquet de sortie.")
    parser.add_argument("--limite", type=int, help="Limite de bâtiments pour un essai rapide.")
    args = parser.parse_args()

    if args.annee < 2016 or args.annee > 2023:
        parser.error("--annee doit être comprise entre 2016 et 2023.")
    if not args.empreintes.is_file() or not args.raster_hauteur.is_file():
        parser.error("Les fichiers d'entrée doivent exister.")

    empreintes = (
        gpd.read_parquet(args.empreintes)
        if args.empreintes.suffix.lower() in (".parquet", ".geoparquet")
        else gpd.read_file(args.empreintes)
    )
    if not 0 <= args.seuil_presence <= 1:\n        parser.error("--seuil-presence doit être compris entre 0 et 1.")\n    resultat = enrichir(empreintes, args.raster_hauteur, args.ville, args.annee, args.bande,\n                        None if args.presence_bande == 0 else args.presence_bande, args.seuil_presence, args.limite)
    args.sortie.parent.mkdir(parents=True, exist_ok=True)
    resultat.to_parquet(args.sortie, index=False)
    avec_hauteur = int(resultat["height_m"].notna().sum())
    print(f"{len(resultat)} bâtiments écrits ; {avec_hauteur} avec une hauteur estimée ; sortie : {args.sortie}")


if __name__ == "__main__":
    main()
