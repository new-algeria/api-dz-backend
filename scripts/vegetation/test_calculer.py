"""Tests du calcul de la végétation : python -m unittest discover -s scripts/vegetation"""

import os
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calculer  # noqa: E402
from calculer import HAUTEUR, LARGEUR  # noqa: E402


class TestGrille(unittest.TestCase):
    def test_cadre_aligne_sur_la_grille_mondiale(self):
        self.assertEqual((HAUTEUR, LARGEUR), (380, 430))
        self.assertEqual((calculer.LIGNE_MODIS, calculer.COLONNE_MODIS), (1050, 3420))

    def test_surface_des_cellules(self):
        aires = calculer.surface_cellules()
        # Une cellule de 0,05° fait ≈ 30,9 km² à l'équateur, moins au nord.
        self.assertTrue(20 < aires[-1, 0] < 30)
        self.assertGreater(aires[-1, 0], aires[0, 0])

    def test_mois_du_jour(self):
        self.assertEqual(calculer.mois_du_jour(2024, 1), 1)
        self.assertEqual(calculer.mois_du_jour(2024, 61), 3)  # année bissextile
        self.assertEqual(calculer.mois_du_jour(2023, 335), 12)


class TestLecture(unittest.TestCase):
    def test_echelle_valeurs_absentes_et_fiabilite(self):
        from pyhdf.SD import SD, SDC

        with tempfile.TemporaryDirectory() as dossier:
            chemin = Path(dossier) / "MOD13C2.hdf"
            ndvi = np.full((3600, 7200), -3000, dtype=np.int16)
            fiabilite = np.zeros((3600, 7200), dtype=np.int8)
            l, c = calculer.LIGNE_MODIS, calculer.COLONNE_MODIS
            ndvi[l, c : c + 3] = [2500, -3000, 12000]
            ndvi[l + 1, c] = 4000
            fiabilite[l + 1, c] = 3  # nuages
            fichier = SD(str(chemin), SDC.WRITE | SDC.CREATE)
            for nom, donnees, type_ in (("CMG 0.05 Deg Monthly NDVI", ndvi, SDC.INT16), ("CMG 0.05 Deg Monthly pixel reliability", fiabilite, SDC.INT8)):
                jeu = fichier.create(nom, type_, donnees.shape)
                jeu[:] = donnees
                if "NDVI" in nom:
                    jeu.scale_factor = 10000.0
                jeu.endaccess()
            fichier.end()
            lu = calculer.lire_ndvi(chemin)
        self.assertEqual(lu.shape, (HAUTEUR, LARGEUR))
        self.assertAlmostEqual(lu[0, 0], 0.25)
        self.assertTrue(np.isnan(lu[0, 1]))  # valeur absente
        self.assertTrue(np.isnan(lu[0, 2]))  # hors plage
        self.assertTrue(np.isnan(lu[1, 0]))  # nuageux


class TestCalculs(unittest.TestCase):
    def test_zone_entre_les_isohyetes_sans_petits_ilots(self):
        pluie = np.full((HAUTEUR, LARGEUR), 500.0)
        codes = np.ones((HAUTEUR, LARGEUR), dtype=np.uint8)
        pluie[40:60, 50:300] = 250  # bande de 20 × 250 cellules à ≈ 35° N
        pluie[100:103, 10:13] = 250  # îlot de 9 cellules : retiré
        pluie[300:340, 50:300] = 250  # au sud de 31° N : retiré
        zone = calculer.zone_barrage_vert(pluie, codes)
        self.assertEqual(int(zone.sum()), 20 * 250)
        self.assertFalse(zone[101, 11])
        self.assertFalse(zone[320, 100])

    def test_moyenne_par_wilaya_ponderee_et_part_mesuree(self):
        aires = np.ones((HAUTEUR, LARGEUR))
        aires[0, 1] = 3.0
        codes = np.zeros((HAUTEUR, LARGEUR), dtype=np.uint8)
        codes[0, :3] = 16
        valeurs = np.full((HAUTEUR, LARGEUR), np.nan)
        valeurs[0, 0], valeurs[0, 1] = 0.2, 0.4
        moyennes, mesurees = calculer.par_code(valeurs, aires, codes)
        self.assertAlmostEqual(moyennes[16], (0.2 + 0.4 * 3) / 4)
        self.assertAlmostEqual(mesurees[16], 4 / 5)
        self.assertTrue(np.isnan(moyennes[1]))

    def test_moyenne_annuelle_demande_six_mois(self):
        mois = [np.full((2, 2), 0.3) for _ in range(12)]
        for m in range(7):
            mois[m][0, 0] = np.nan  # 5 mois valides seulement
        moyenne = calculer.moyenne_annuelle(mois)
        self.assertTrue(np.isnan(moyenne[0, 0]))
        self.assertAlmostEqual(moyenne[1, 1], 0.3)

    def test_ecart_et_arrondi(self):
        self.assertAlmostEqual(calculer.ecart_pct(0.11, 0.1), 10.0)
        self.assertIsNone(calculer.ecart_pct(None, 0.1))
        self.assertEqual(calculer.arrondi(1871.4, 0), 1871)
        self.assertIsNone(calculer.arrondi(float("nan"), 2))

    def test_contour_de_la_zone(self):
        zone = np.zeros((HAUTEUR, LARGEUR), dtype=bool)
        zone[10:12, 20:25] = True
        geometrie = calculer.polygones_zone(zone)
        self.assertEqual(geometrie["type"], "MultiPolygon")
        self.assertEqual(len(geometrie["coordinates"]), 1)
        xs = [p[0] for p in geometrie["coordinates"][0][0]]
        self.assertAlmostEqual(min(xs), -9.0 + 20 * 0.05)


class TestJeton(unittest.TestCase):
    def test_prefixe_et_guillemets_retires(self):
        for brut in ("  abc.def ", "Bearer abc.def", '"abc.def"'):
            os.environ["EARTHDATA_TOKEN"] = brut
            self.assertEqual(calculer.jeton(), "abc.def")
        del os.environ["EARTHDATA_TOKEN"]
        self.assertIsNone(calculer.jeton())


if __name__ == "__main__":
    unittest.main()


class TestReseau(unittest.TestCase):
    def test_nouvel_essai_apres_un_delai_depasse(self):
        from unittest import mock

        appels = []

        def faux_urlopen(demande, timeout):
            appels.append(timeout)
            if len(appels) < 3:
                raise calculer.urllib.error.URLError(TimeoutError("timed out"))
            return "réponse"

        with mock.patch.object(calculer.urllib.request, "urlopen", faux_urlopen), mock.patch.object(calculer.time, "sleep"):
            self.assertEqual(calculer.ouvrir("https://exemple.test/"), "réponse")
        self.assertEqual(len(appels), 3)

    def test_annees_chirps_du_cache_si_serveur_injoignable(self):
        from unittest import mock

        with tempfile.TemporaryDirectory() as dossier:
            cache = Path(dossier)
            (cache / "chirps").mkdir()
            for annee in (1991, 1992, 2025):
                (cache / "chirps" / f"{annee}.npz").write_bytes(b"x")
            panne = calculer.urllib.error.URLError(TimeoutError("timed out"))
            with mock.patch.object(calculer, "ouvrir", side_effect=panne):
                self.assertEqual(calculer.annees_chirps(cache), [1991, 1992, 2025])
            with tempfile.TemporaryDirectory() as vide, mock.patch.object(calculer, "ouvrir", side_effect=panne):
                with self.assertRaises(calculer.urllib.error.URLError):
                    calculer.annees_chirps(Path(vide))
