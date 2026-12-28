"""
Enrichit des empreintes individuelles avec les bandes building_height et building_presence
de Google Open Buildings 2.5D Temporal.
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


def statistiques_pixels(
    valeurs: Any, presence: Any | None = None, seuil_presence: float = 0.5
) -> dict[str, float | int | None]:
    """Calcule des statistiques robustes, en excluant nodata et pixels sans présence suffisante."""
    tableau = np.ma.asarray(valeurs)
    donnees = np.asarray(tableau.filled(np.nan), dtype="float64").ravel()
    masque = np.isfinite(donnees) & (donnees > 0) & ~np.ma.getmaskarray(tableau).ravel()
    if presence is not None:
        confiance_tableau = np.ma.asarray(presence)
        if confiance_tableau.shape != tableau.shape:
            raise ValueError("Les bandes hauteur et présence doivent avoir la même forme.")
        confiance = np.asarray(confiance_tableau.filled(np.nan), dtype="float64").ravel()
        masque &= (
            np.isfinite(confiance)
            & (confiance >= seuil_presence)
            & ~np.ma.getmaskarray(confiance_tableau).ravel()
        )
    valides = donnees[masque]
    if valides.size == 0:
        return {"height_m": None, "height_p90_m": None, "height_std_m": None, "height_pixel_count": 0}
    return {
        "height_m": round(float(np.median(valides)), 2),
        "height_p90_m": round(float(np.percentile(valides, 90)), 2),
        "height_std_m": round(float(np.std(valides)), 2),
        "height_pixel_count": int(valides.size),
    }


def identifiant_batiment(proprietes: dict[str, Any], ville: str, index: int) -> str:
    for champ in ("building_id", "id", "osm_id", "id_building", "full_plus_code"):
        valeur = proprietes.get(champ)
        if valeur is not None and str(valeur).strip():
            return str(valeur)
    return f"{ville.lower()}-{index:09d}"


def enrichir(
    empreintes: gpd.GeoDataFrame,
    raster_path: Path,
    ville: str,
    annee: int,
    bande: int = 2,
    presence_bande: int | None = 3,
    seuil_presence: float = 0.5,
    limite: int | None = None,
) -> gpd.GeoDataFrame:
    if empreintes.crs is None:
        raise ValueError("Le fichier d'empreintes doit déclarer son CRS.")
    if empreintes.empty:
        raise ValueError("Le fichier d'empreintes est vide.")
    if not ville.strip():
        raise ValueError("Le nom de ville est obligatoire.")
    if not 0 <= seuil_presence <= 1:
        raise ValueError("Le seuil de présence doit être compris entre 0 et 1.")

    entree = empreintes.head(limite).copy() if limite is not None else empreintes.copy()
    with rasterio.open(raster_path) as raster:
        if raster.crs is None:
            raise ValueError("Le raster de hauteur doit déclarer son CRS.")
        if not 1 <= bande <= raster.count:
            raise ValueError(f"Bande hauteur {bande} invalide : {raster.count} bande(s) disponibles.")
        if presence_bande is not None and not 1 <= presence_bande <= raster.count:
            raise ValueError(f"Bande présence {presence_bande} invalide : {raster.count} bande(s) disponibles.")
        reprojetees = entree.to_crs(raster.crs)
        resultats = []
        geometries = []
        for index, (_, ligne) in enumerate(reprojetees.iterrows(), start=1):
            geom = ligne.geometry
            geometries.append(geom)
            if geom is None or geom.is_empty:
                stats = statistiques_pixels([])
            else:
                try:
                    indexes = [bande, presence_bande] if presence_bande is not None else bande
                    pixels, _ = mask(
                        raster, [mapping(geom)], indexes=indexes, crop=True,
                        all_touched=False, filled=False,
                    )
                    stats = (
                        statistiques_pixels(pixels[0], pixels[1], seuil_presence)
                        if presence_bande is not None else statistiques_pixels(pixels)
                    )
                except ValueError:
                    stats = statistiques_pixels([])
            props = ligne.drop(labels=[reprojetees.geometry.name]).to_dict()
            props["building_id"] = identifiant_batiment(props, ville, index)
            props["city"] = ville
            props["reference_year"] = annee
            props["height_source"] = SOURCE_HAUTEUR if stats["height_m"] is not None else None
            props["height_method"] = (
                "median_valid_height_pixels_presence_gte_threshold"
                if stats["height_m"] is not None else None
            )
            props["height_presence_threshold"] = seuil_presence if stats["height_m"] is not None else None
            props.update(stats)
            resultats.append(props)

    sortie = gpd.GeoDataFrame(resultats, geometry=geometries, crs=reprojetees.crs)
    return sortie.to_crs(empreintes.crs)


def main() -> None:
    parser = argparse.ArgumentParser(description="Estime les hauteurs depuis Google Open Buildings Temporal.")
    parser.add_argument("--empreintes", required=True, type=Path, help="GeoJSON ou GeoParquet des empreintes.")
    parser.add_argument("--raster-hauteur", required=True, type=Path, help="GeoTIFF annuel Google Temporal.")
    parser.add_argument("--ville", required=True, choices=("alger", "oran", "constantine"))
    parser.add_argument("--annee", required=True, type=int, help="Année de référence (2016–2023).")
    parser.add_argument("--bande", type=int, default=2, help="Bande building_height (Google Temporal : 2).")
    parser.add_argument("--presence-bande", type=int, default=3, help="Bande building_presence (Google Temporal : 3 ; 0 désactive).")
    parser.add_argument("--seuil-presence", type=float, default=0.5, help="Seuil de confiance de présence [0,1].")
    parser.add_argument("--sortie", required=True, type=Path, help="GeoParquet enrichi de sortie.")
    parser.add_argument("--limite", type=int, help="Limite d'empreintes pour un essai rapide.")
    args = parser.parse_args()
    if not 2016 <= args.annee <= 2023:
        parser.error("--annee doit être comprise entre 2016 et 2023.")
    if not args.empreintes.is_file() or not args.raster_hauteur.is_file():
        parser.error("Les fichiers d'entrée doivent exister.")
    empreintes = (
        gpd.read_parquet(args.empreintes)
        if args.empreintes.suffix.lower() in (".parquet", ".geoparquet")
        else gpd.read_file(args.empreintes)
    )
    resultat = enrichir(
        empreintes, args.raster_hauteur, args.ville, args.annee, args.bande,
        None if args.presence_bande == 0 else args.presence_bande,
        args.seuil_presence, args.limite,
    )
    args.sortie.parent.mkdir(parents=True, exist_ok=True)
    resultat.to_parquet(args.sortie, index=False)
    avec_hauteur = int(resultat["height_m"].notna().sum())
    print(f"{len(resultat)} bâtiments écrits ; {avec_hauteur} avec une hauteur estimée ; sortie : {args.sortie}")


if __name__ == "__main__":
    main()
