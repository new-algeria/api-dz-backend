"""Tests : python -m unittest discover -s scripts/lumieres-nuit (rasterio, numpy, scipy et h5py requis)."""

import tempfile
import unittest
from pathlib import Path

import h5py
import numpy as np

import calculer
from calculer import TAILLE_TUILE, Cumuls, cumuler, lire_radiance, surface_cellules, transformation_tuile


def fichier_black_marble(dossier: Path, brut: np.ndarray, qualite: np.ndarray) -> Path:
    """HDF5 avec la même arborescence que VNP46A4 (HDFEOS/GRIDS/VIIRS_Grid_DNB_2d/Data Fields)."""
    chemin = dossier / "VNP46A4.A2024001.h18v05.002.test.h5"
    with h5py.File(chemin, "w") as fichier:
        champs = fichier.create_group("HDFEOS/GRIDS/VIIRS_Grid_DNB_2d/Data Fields")
        jeu = champs.create_dataset("AllAngle_Composite_Snow_Free", data=brut)
        jeu.attrs["_FillValue"] = np.uint16(65535)
        jeu.attrs["scale_factor"] = np.float32(0.1)
        jeu.attrs["add_offset"] = np.float32(0.0)
        champs.create_dataset("AllAngle_Composite_Snow_Free_Quality", data=qualite)
    return chemin


class TestTuiles(unittest.TestCase):
    def test_coin_nord_ouest(self):
        t = transformation_tuile(18, 5)  # 0°–10° E, 30°–40° N : Alger
        self.assertAlmostEqual(t.c, 0.0)
        self.assertAlmostEqual(t.f, 40.0)
        lon, lat = t * (TAILLE_TUILE, TAILLE_TUILE)
        self.assertAlmostEqual(lon, 10.0)
        self.assertAlmostEqual(lat, 30.0)

    def test_surface_des_cellules(self):
        aires = surface_cellules(transformation_tuile(18, 5))
        # 15" ≈ 463 m à l'équateur ; vers 35° N, ≈ 0,214 × cos(35°) ≈ 0,176 km².
        self.assertAlmostEqual(aires[TAILLE_TUILE // 2], 0.2144 * np.cos(np.radians(35 - 0.5 * 10 / 2400)), places=3)


class TestLecture(unittest.TestCase):
    def test_echelle_valeurs_absentes_et_qualite(self):
        brut = np.full((TAILLE_TUILE, TAILLE_TUILE), 50, dtype=np.uint16)  # 5,0 nW
        brut[0, 0] = 65535  # absente
        qualite = np.zeros((TAILLE_TUILE, TAILLE_TUILE), dtype=np.uint8)
        qualite[0, 1] = 255  # pas de donnée
        with tempfile.TemporaryDirectory() as dossier:
            radiance = lire_radiance(fichier_black_marble(Path(dossier), brut, qualite))
        self.assertTrue(np.isnan(radiance[0, 0]))
        self.assertTrue(np.isnan(radiance[0, 1]))
        self.assertAlmostEqual(radiance[0, 2], 5.0, places=5)


class TestCumuls(unittest.TestCase):
    def test_habite_hors_bati_et_surface_eclairee(self):
        radiance = np.array([[10.0, 0.5], [np.nan, 40.0]])
        codes = np.array([[1, 1], [1, 2]], dtype=np.uint8)
        habite = np.array([[True, True], [True, False]])
        aires = np.array([2.0, 1.0])  # km² par ligne
        cumuls = Cumuls()
        cumuler(cumuls, radiance, codes, habite, aires)
        self.assertAlmostEqual(cumuls.lumiere_habitee[1], 10 * 2 + 0.5 * 2)
        self.assertAlmostEqual(cumuls.lumiere_sans_habitants[2], 40.0)
        self.assertAlmostEqual(cumuls.surface_eclairee[1], 2.0)  # 0,5 < seuil de 1 nW
        self.assertAlmostEqual(cumuls.surface_mesuree[1], 4.0)  # la cellule NaN n'est pas mesurée
        self.assertAlmostEqual(cumuls.surface_totale[1], 5.0)


if __name__ == "__main__":
    unittest.main()


class TestJeton(unittest.TestCase):
    def test_prefixe_et_guillemets_retires(self):
        import os

        for brut in ("  abc.def ", "Bearer abc.def", '"abc.def"', "bearer   abc.def\n"):
            os.environ["EARTHDATA_TOKEN"] = brut
            self.assertEqual(calculer.jeton(), "abc.def")
        os.environ["EARTHDATA_TOKEN"] = "  "
        self.assertIsNone(calculer.jeton())
        del os.environ["EARTHDATA_TOKEN"]
