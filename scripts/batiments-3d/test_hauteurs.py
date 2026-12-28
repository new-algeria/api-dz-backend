"""Tests unitaires des calculs de hauteur : python -m unittest discover -s scripts/batiments-3d."""

import unittest

import numpy as np

from hauteurs import identifiant_batiment, statistiques_pixels\nimport collecter


class TestStatistiquesPixels(unittest.TestCase):
    def test_mediane_et_dispersion(self):
        resultat = statistiques_pixels(np.ma.array([[10.0, 12.0], [14.0, 0.0]], mask=[[False, False], [False, False]]))
        self.assertEqual(resultat["height_m"], 12.0)
        self.assertEqual(resultat["height_p90_m"], 13.6)
        self.assertEqual(resultat["height_pixel_count"], 3)

    def test_ignore_nodata_nan_et_zero(self):
        valeurs = np.ma.array([0.0, np.nan, 8.0, 10.0], mask=[False, False, False, True])
        resultat = statistiques_pixels(valeurs)
        self.assertEqual(resultat["height_m"], 8.0)
        self.assertEqual(resultat["height_pixel_count"], 1)

    def test_filtre_presence_et_nodata(self):
        hauteur = np.ma.array([10.0, 20.0, 30.0], mask=[False, False, True])
        presence = np.ma.array([0.9, 0.2, 1.0], mask=[False, False, False])
        resultat = statistiques_pixels(hauteur, presence, 0.5)
        self.assertEqual(resultat["height_m"], 10.0)
        self.assertEqual(resultat["height_pixel_count"], 1)

    def test_aucun_pixel_valide_ne_devient_pas_zero(self):
        resultat = statistiques_pixels(np.array([0.0, np.nan, -1.0]))
        self.assertIsNone(resultat["height_m"])
        self.assertEqual(resultat["height_pixel_count"], 0)


class TestIdentifiant(unittest.TestCase):
    def test_identifiant_source_prioritaire(self):
        self.assertEqual(identifiant_batiment({"osm_id": 123}, "alger", 7), "123")

    def test_identifiant_deterministe_de_secours(self):
        self.assertEqual(identifiant_batiment({}, "oran", 42), "oran-000000042")


if __name__ == "__main__":
    unittest.main()


class TestIndexS2(unittest.TestCase):
    def test_tuiles_v3_sont_des_polygones_valides(self):
        for token in collecter.TOKENS_V3:
            geometrie = collecter.polygone_s2(token)
            self.assertTrue(geometrie.is_valid, token)
            self.assertGreater(geometrie.area, 0, token)


\n\nif __name__ == "__main__":\n    unittest.main()\n