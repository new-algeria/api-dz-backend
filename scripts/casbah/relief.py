"""Relief sous la Casbah, d'après Copernicus DEM GLO-30 (30 m par pixel, libre, sans clé).

GLO-30 est un modèle de surface : dans une ville aussi dense, il passe sur les toits. Une ouverture morphologique (le
plus bas des voisins, puis le plus haut de ces plus bas) retire ces bosses en gardant la pente, puis un léger lissage
efface les marches. Le résultat est une ESTIMATION du sol, à quelques mètres près, pas un levé topographique.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.windows import from_bounds
from scipy.ndimage import gaussian_filter, grey_opening, map_coordinates

from contours import REPERE

URL = "https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N36_00_E003_00_DEM/Copernicus_DSM_COG_10_N36_00_E003_00_DEM.tif"
MARGE_DEG = 0.012
OUVERTURE_PIXELS = 5
"""150 m : plus large que les plus gros bâtiments, plus étroit que la colline."""
LISSAGE_PIXELS = 0.8
QUAI_M = 2.0
"""Au bord de l'eau, le sol reste au moins à la hauteur d'un quai."""


def retirer_les_toits(altitudes: np.ndarray) -> np.ndarray:
    return gaussian_filter(grey_opening(altitudes.astype("float64"), size=OUVERTURE_PIXELS, mode="nearest"), LISSAGE_PIXELS)


class Relief:
    def __init__(self, altitudes: np.ndarray, repere, sol: bool = False):
        self.sol = altitudes if sol else retirer_les_toits(altitudes)
        self.repere = repere
        self.vers_geo = Transformer.from_crs(REPERE, 4326, always_xy=True)

    @classmethod
    def charger(cls, cadre: tuple[float, float, float, float], cache: Path) -> "Relief":
        fichier = cache / "relief-glo30.npz"
        if fichier.exists():
            donnees = np.load(fichier)
            return cls(donnees["altitudes"], rasterio.Affine(*donnees["repere"]))
        ouest, sud, est, nord = cadre
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY=4, GDAL_HTTP_RETRY_DELAY=2), rasterio.open(f"/vsicurl/{URL}") as raster:
            fenetre = from_bounds(ouest - MARGE_DEG, sud - MARGE_DEG, est + MARGE_DEG, nord + MARGE_DEG, raster.transform).round_offsets().round_lengths()
            altitudes, repere = raster.read(1, window=fenetre), raster.window_transform(fenetre)
        np.savez(fichier, altitudes=altitudes, repere=np.array(repere)[:6])
        return cls(altitudes, repere)

    def altitude(self, x: np.ndarray, y: np.ndarray) -> np.ndarray:
        """Altitude estimée du sol, en mètres, aux points du repère local."""
        lon, lat = self.vers_geo.transform(*(np.atleast_1d(np.asarray(v, float)) for v in (x, y)))
        colonnes, lignes = ~self.repere * (lon, lat)
        return np.maximum(map_coordinates(self.sol, [lignes - 0.5, colonnes - 0.5], order=1, mode="nearest"), QUAI_M)
