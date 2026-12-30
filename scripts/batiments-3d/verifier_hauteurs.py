"""Contrôle des hauteurs : comparaison avec les étages connus dans OpenStreetMap (lus dans Overture Maps, sans clé).

    python scripts/batiments-3d/calculer.py --villes alger --controle
    python scripts/batiments-3d/verifier_hauteurs.py sortie/controle-alger.parquet

À relancer à la main quand la source change, puis à reporter dans `CONTROLE` (contenu.ts). Rien n'est publié : la
comparaison sert seulement à dire de combien les estimations se trompent. Hauteur attendue : 3 m par étage, plus 1 m.
"""
from __future__ import annotations

import sys
from concurrent.futures import ThreadPoolExecutor

import geopandas as gpd
import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.fs as pafs
import pyarrow.parquet as pq
import shapely

SEAU = "overturemaps-us-west-2/release"


def etages_connus(cadre: tuple[float, float, float, float]) -> gpd.GeoDataFrame:
    ouest, sud, est, nord = cadre
    s3 = pafs.S3FileSystem(anonymous=True, region="us-west-2")
    edition = max(i.base_name for i in s3.get_file_info(pafs.FileSelector(f"{SEAU}/")) if i.type == pafs.FileType.Directory)
    fichiers = [i.path for i in s3.get_file_info(pafs.FileSelector(f"{SEAU}/{edition}/theme=buildings/type=building/"))]

    def lire(chemin: str) -> list[pa.Table]:
        fichier = pq.ParquetFile(s3.open_input_file(chemin))
        premier = fichier.metadata.row_group(0)
        colonnes = {premier.column(i).path_in_schema: i for i in range(premier.num_columns)}
        lots = []
        for g in range(fichier.metadata.num_row_groups):
            groupe = fichier.metadata.row_group(g)
            bornes = {c: groupe.column(colonnes[f"bbox.{c}"]).statistics for c in ("xmin", "xmax", "ymin", "ymax")}
            if bornes["xmax"].max < ouest or bornes["xmin"].min > est or bornes["ymax"].max < sud or bornes["ymin"].min > nord:
                continue
            lot = fichier.read_row_group(g, columns=["geometry", "num_floors"])
            lots.append(lot.filter(pc.is_valid(lot["num_floors"])))
        return lots

    with ThreadPoolExecutor(32) as executeur:
        lots = [lot for morceaux in executeur.map(lire, fichiers) for lot in morceaux]
    table = pa.concat_tables(lots).to_pandas()
    print(f"Overture {edition} : {len(table)} bâtiments avec un nombre d'étages dans les fichiers du secteur.")
    return gpd.GeoDataFrame(table[["num_floors"]], geometry=shapely.from_wkb(table["geometry"]), crs=4326)


def main(chemin: str) -> None:
    batiments = gpd.read_parquet(chemin, columns=["hauteur_m", "surface_m2", "geometry"])
    metrique = batiments.estimate_utm_crs()
    connus = etages_connus(tuple(batiments.total_bounds)).to_crs(metrique)
    connus["surface"] = connus.area
    connus["geometry"] = connus.representative_point()
    paires = gpd.sjoin(connus, batiments.to_crs(metrique), predicate="within")
    # Même bâtiment des deux côtés : surfaces proches seulement.
    paires = paires[(paires["surface"] / paires["surface_m2"]).between(0.6, 1.6)].dropna(subset=["hauteur_m"])
    paires = paires[~paires.index.duplicated()]
    ecart = paires["hauteur_m"] - (3 * paires["num_floors"] + 1)
    print(paires.groupby(paires["num_floors"].clip(upper=20))["hauteur_m"].describe()[["count", "25%", "50%", "75%"]].round(1).to_string())
    print(f"{len(paires)} bâtiments comparés : écart moyen {ecart.abs().mean():.1f} m, écart médian {ecart.median():+.1f} m, "
          f"corrélation {np.corrcoef(paires['num_floors'], paires['hauteur_m'])[0, 1]:.2f}")


if __name__ == "__main__":
    pd.set_option("display.width", 120)
    main(sys.argv[1])
