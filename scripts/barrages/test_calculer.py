"""Tests de calculer.py : python -m unittest discover -s scripts/barrages (rasterio, numpy et scipy requis)."""

import unittest

import numpy as np

from calculer import (
    SCL_EAU,
    cle_passage,
    dans_geometrie,
    detecter_eau,
    liste_mois,
    mois_precedent,
    plan_eau_du_barrage,
    signaler_aberrants,
    tuile_mgrs,
    zone_utm,
)


class TestTuiles(unittest.TestCase):
    def test_zone_utm(self):
        self.assertEqual(zone_utm(3.56), 31)
        self.assertEqual(zone_utm(6.27), 32)
        self.assertEqual(zone_utm(-1.5), 30)

    def test_carres_mgrs_connus(self):
        # Koudiat Acerdoune (31SEA) et Beni Haroun (32SKF), vérifiés dans le bucket Sentinel-2.
        self.assertEqual(tuile_mgrs(31, 36.47, 550_170, 4_036_226), ("31", "S", "EA"))
        self.assertEqual(tuile_mgrs(31, 36.64, 600_122, 4_055_521), ("31", "S", "FA"))
        self.assertEqual(tuile_mgrs(32, 36.53, 255_000, 4_046_000), ("32", "S", "KF"))

    def test_passage(self):
        self.assertEqual(cle_passage("sentinel-s2-l2a-cogs/31/S/EA/2023/6/S2A_31SEA_20230608_0_L2A/"), ("20230608", "S2A"))
        self.assertIsNone(cle_passage("autre/"))


class TestEau(unittest.TestCase):
    def test_nuages_exclus_et_eau_trouble_gardee(self):
        mndwi = np.array([[True, True, False]])
        scl = np.array([[4, 9, SCL_EAU]], dtype=np.uint8)  # 9 = nuage : jamais de l'eau, même avec MNDWI > 0
        self.assertEqual(detecter_eau(mndwi, scl).tolist(), [[True, False, True]])

    def test_lac_qui_touche_le_barrage(self):
        eau = np.zeros((10, 10), bool)
        eau[0:2, 0:2] = True  # petit plan d'eau qui touche le barrage
        eau[5:10, 5:10] = True  # plus grand, mais loin du barrage (autre lac, mer)
        disque = np.zeros_like(eau)
        disque[0, 0] = True
        self.assertEqual(int(plan_eau_du_barrage(eau, disque).sum()), 4)
        self.assertIsNone(plan_eau_du_barrage(np.zeros_like(eau), disque))


class TestSerie(unittest.TestCase):
    def test_chute_isolee_signalee(self):
        mesures = [{"surface_km2": v} for v in (30.0, 31.0, 5.0, 30.5, 22.0, 21.0)]
        self.assertEqual([m["aberrant"] for m in signaler_aberrants(mesures)], [False, False, True, False, False, False])

    def test_baisse_reguliere_gardee(self):
        mesures = [{"surface_km2": v} for v in (13.0, 9.0, 6.0, 3.0, 1.0)]
        self.assertFalse(any(m["aberrant"] for m in signaler_aberrants(mesures)))

    def test_mois(self):
        self.assertEqual(liste_mois((2024, 11), (2025, 2)), [(2024, 11), (2024, 12), (2025, 1), (2025, 2)])
        from datetime import date
        self.assertEqual(mois_precedent(date(2026, 1, 5)), (2025, 12))


class TestWilaya(unittest.TestCase):
    def test_point_dans_polygone_avec_trou(self):
        carre = {"type": "Polygon", "coordinates": [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]]}
        self.assertTrue(dans_geometrie(2, 2, carre))
        self.assertFalse(dans_geometrie(5, 5, carre))
        self.assertFalse(dans_geometrie(12, 2, carre))


if __name__ == "__main__":
    unittest.main()
