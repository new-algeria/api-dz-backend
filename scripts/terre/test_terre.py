"""Tests des calculs de scripts/terre (sans réseau) : python -m unittest discover -s scripts/terre"""

import importlib.util
import sys
import unittest
from pathlib import Path

import numpy as np

DOSSIER = Path(__file__).resolve().parent


def charger(nom: str):
    spec = importlib.util.spec_from_file_location(f"terre_{nom}", DOSSIER / f"{nom}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


relief = charger("relief")
brulures = charger("brulures")
sols = charger("sols")


class TestRelief(unittest.TestCase):
    def test_nom_tuile(self):
        self.assertEqual(relief.nom_tuile(36, 3), "Copernicus_DSM_COG_30_N36_00_E003_00_DEM")
        self.assertEqual(relief.nom_tuile(35, -1), "Copernicus_DSM_COG_30_N35_00_W001_00_DEM")

    def test_pente(self):
        # Plan qui monte de 90 m par cellule de 90 m vers l'est : 45°.
        altitudes = np.tile(np.arange(5) * 90.0, (4, 1))
        pentes = relief.pentes_degres(altitudes, np.full(4, 90.0), 90.0)
        np.testing.assert_allclose(pentes, 45.0)

    def test_tranches_et_mediane(self):
        np.testing.assert_array_equal(relief.tranche_de(np.array([50, 200, 499, 999, 1000, 2000])), [0, 1, 1, 2, 3, 4])
        histo = np.zeros(relief.NB_HISTO)
        histo[4] = 1  # 100–125 m
        histo[8] = 1  # 200–225 m
        self.assertAlmostEqual(relief.mediane(histo), 125.0)
        self.assertIsNone(relief.mediane(np.zeros(relief.NB_HISTO)))

    def test_cumuls(self):
        cumuls = relief.Cumuls(2)
        codes = np.array([[1, 1], [2, 0]])
        altitudes = np.array([[100.0, 300.0], [1600.0, 5000.0]])
        cumuls.ajouter(codes, altitudes, np.array([[5.0, 15.0], [20.0, 0.0]]), np.ones((2, 2)))
        self.assertEqual(cumuls.maximum[1], 300.0)
        self.assertEqual(cumuls.minimum[1], 100.0)
        self.assertEqual(cumuls.surface_pente[1], 1.0)
        ligne = relief.colonnes(cumuls, [1])
        self.assertEqual(ligne["altitude_moyenne_m"], 200)
        self.assertEqual(ligne["part_moins_200m_pct"], 50.0)
        self.assertEqual(relief.colonnes(cumuls, [2])["part_plus_1500m_pct"], 100.0)


class TestBrulures(unittest.TestCase):
    def test_sinusoidale(self):
        x, y = brulures.vers_sinus(np.array([0.0]), np.array([0.0]))
        self.assertEqual((x[0], y[0]), (0.0, 0.0))
        # Coin nord-ouest de la tuile h18v05 : longitude 0, latitude 40°.
        t = brulures.transform_tuile(18, 5)
        self.assertAlmostEqual(t.c, 0.0, delta=1)
        self.assertAlmostEqual(t.f / brulures.RAYON_SINUS, np.radians(40), places=6)

    def test_pixels_brules(self):
        self.assertAlmostEqual(brulures.HA_PIXEL, 21.466, places=2)


class TestSols(unittest.TestCase):
    def test_textures_usda(self):
        self.assertEqual(sols.texture_usda(5, 90, 5), "sand")
        self.assertEqual(sols.texture_usda(20, 40, 40), "loam")
        self.assertEqual(sols.texture_usda(50, 20, 30), "clay")
        self.assertEqual(sols.texture_usda(30, 35, 35), "clay loam")
        self.assertEqual(sols.texture_usda(25, 55, 20), "sandy clay loam")
        self.assertEqual(sols.texture_usda(10, 20, 70), "silt loam")
        self.assertEqual(sols.texture_usda(10, 65, 25), "sandy loam")
        self.assertEqual(sols.texture_usda(45, 10, 45), "silty clay")
        self.assertTrue(all(v[0] for v in sols.TEXTURES.values()))


if __name__ == "__main__":
    unittest.main()
