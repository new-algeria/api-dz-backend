"""Tests des calculs « la Terre vue du ciel » : python -m unittest discover -s scripts/teledetection"""

import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from affine import Affine

sys.path.insert(0, str(Path(__file__).resolve().parent))
import commun  # noqa: E402
import forets  # noqa: E402
import neige  # noqa: E402
import occupation_sol  # noqa: E402
import poussieres  # noqa: E402
from commun import HAUTEUR, LARGEUR, NB_CODES  # noqa: E402

CARRE = {"type": "Polygon", "coordinates": [[[0, 30], [1, 30], [1, 31], [0, 31], [0, 30]]]}


class TestCommun(unittest.TestCase):
    def test_cadre_aligne_sur_la_grille_cmg(self):
        self.assertEqual((HAUTEUR, LARGEUR), (380, 430))
        self.assertEqual((commun.LIGNE_CMG, commun.COLONNE_CMG), (1050, 3420))

    def test_surface_des_cellules_diminue_vers_le_nord(self):
        aires = commun.surface_cellules()
        self.assertTrue(20 < aires[-1, 0] < 30)  # ≈ 30,9 km² à l'équateur
        self.assertGreater(aires[-1, 0], aires[0, 0])

    def test_wilayas_rasterisees_seulement_sur_la_fenetre(self):
        wilayas = commun.Wilayas([{"geometry": CARRE, "properties": {"code": 1}}])
        self.assertTrue(wilayas.touche(0.5, 30.5, 2, 32))
        self.assertFalse(wilayas.touche(5, 30, 6, 31))
        codes = wilayas.codes(20, 40, Affine(0.05, 0, 0, 0, -0.05, 31))
        self.assertEqual(int((codes == 1).sum()), 20 * 20)
        self.assertFalse(wilayas.codes(10, 10, Affine(0.05, 0, 5, 0, -0.05, 31)).any())

    def test_moyenne_par_wilaya_ponderee(self):
        aires = np.ones((HAUTEUR, LARGEUR))
        aires[0, 1] = 3.0
        codes = np.zeros((HAUTEUR, LARGEUR), dtype=np.uint8)
        codes[0, :3] = 16
        valeurs = np.full((HAUTEUR, LARGEUR), np.nan)
        valeurs[0, 0], valeurs[0, 1] = 0.2, 0.4
        moyennes, mesurees = commun.par_code(valeurs, aires, codes)
        self.assertAlmostEqual(moyennes[16], (0.2 + 3 * 0.4) / 4)
        self.assertAlmostEqual(mesurees[16], 4 / 5)
        self.assertTrue(np.isnan(moyennes[1]))

    def test_arrondi_et_ecart(self):
        self.assertEqual(commun.arrondi(1871.4, 0), 1871)
        self.assertIsInstance(commun.arrondi(1871.4, 0), int)
        self.assertIsNone(commun.arrondi(float("nan"), 2))
        self.assertAlmostEqual(commun.ecart_pct(1.1, 1.0), 10.0)
        self.assertIsNone(commun.ecart_pct(1.0, 0))


class TestForets(unittest.TestCase):
    def test_derniere_version(self):
        prefixes = ["GFC-2023-v1.11/", "GFC-2025-v1.13/", "GFC2015/", "GFC-2024-v1.12/"]
        self.assertEqual(forets.derniere_version(prefixes), ("GFC-2025-v1.13", 2025))

    def test_pertes_comptees_dans_le_couvert_de_2000_seulement(self):
        codes = np.array([[1, 1, 1, 2], [1, 0, 2, 2]], dtype=np.uint8)
        couvert = np.array([[50, 29, 80, 30], [90, 90, 10, 60]], dtype=np.uint8)
        perte = np.array([[3, 3, 0, 5], [25, 3, 3, 0]], dtype=np.uint8)
        gain = np.array([[0, 1, 0, 0], [0, 1, 1, 0]], dtype=np.uint8)
        cumul = {"foret_2000": np.zeros(NB_CODES), "pertes": np.zeros((NB_CODES, 26)), "gain": np.zeros(NB_CODES)}
        forets.accumuler(codes, couvert, perte, gain, np.array([0.01, 0.01]), 25, cumul)  # 0,01 km² = 1 ha
        self.assertAlmostEqual(cumul["foret_2000"][1], 3)  # 50, 80, 90 (29 % sous le seuil, hors wilaya ignoré)
        self.assertAlmostEqual(cumul["pertes"][1, 3], 1)  # la perte sous 29 % de couvert ne compte pas
        self.assertAlmostEqual(cumul["pertes"][1, 25], 1)
        self.assertAlmostEqual(cumul["pertes"][1, 0], 1)  # pas de perte
        self.assertAlmostEqual(cumul["pertes"][2, 5], 1)
        self.assertAlmostEqual(cumul["pertes"][2, 3], 0)  # couvert de 10 % : pas une forêt
        self.assertAlmostEqual(cumul["gain"][1], 1)
        self.assertAlmostEqual(cumul["gain"][2], 1)


class TestOccupationSol(unittest.TestCase):
    def test_derniere_version(self):
        texte = "<Prefix>v100/2020/</Prefix><Prefix>v200/2021/</Prefix>"
        self.assertEqual(occupation_sol.derniere_version(texte), ("v200", 2021))

    def test_nom_des_tuiles(self):
        self.assertEqual(occupation_sol.nom_tuile(36, 3), "N36E003")
        self.assertEqual(occupation_sol.nom_tuile(18, -9), "N18W009")

    def test_surfaces_par_wilaya_et_par_classe(self):
        surfaces = np.zeros((NB_CODES, 256))
        classes = np.array([[40, 40, 0], [50, 60, 40]], dtype=np.uint8)
        codes = np.array([[3, 3, 3], [3, 0, 4]], dtype=np.uint8)
        occupation_sol.accumuler(classes, codes, np.array([2.0, 1.0]), surfaces)
        self.assertEqual(surfaces[3, 40], 4.0)
        self.assertEqual(surfaces[3, 50], 1.0)
        self.assertEqual(surfaces[3, 0], 0.0)  # sans donnée : ignoré
        self.assertEqual(surfaces[0].sum(), 0.0)  # hors d'Algérie
        self.assertEqual(surfaces[4, 40], 1.0)


class TestNeige(unittest.TestCase):
    def test_hiver_d_octobre_a_mai(self):
        self.assertEqual(neige.hiver_de("2023-10"), 2024)
        self.assertEqual(neige.hiver_de("2024-05"), 2024)
        self.assertIsNone(neige.hiver_de("2024-07"))

    def test_granules_du_cmr(self):
        texte = json.dumps({"feed": {"entry": [
            {"time_start": "2024-01-01T00:00:00.000Z", "links": [
                {"rel": "http://esipfed.org/ns/fedsearch/1.1/browse#", "href": "https://x/b.jpg"},
                {"rel": "http://esipfed.org/ns/fedsearch/1.1/data#", "href": "s3://bucket/MOD10CM.A2024001.hdf"},
                {"rel": "http://esipfed.org/ns/fedsearch/1.1/data#", "href": "https://data.nsidc/MOD10CM.A2024001.hdf"},
            ]},
            {"time_start": "2024-02-01T00:00:00.000Z", "links": [{"rel": "http://esipfed.org/ns/fedsearch/1.1/metadata#", "href": "https://x/m.xml"}]},
        ]}})
        self.assertEqual(neige.granules(texte), {"2024-01": "https://data.nsidc/MOD10CM.A2024001.hdf"})

    def test_lecture_des_codes_speciaux(self):
        from pyhdf.SD import SD, SDC

        with tempfile.TemporaryDirectory() as dossier:
            chemin = Path(dossier) / "MOD10CM.hdf"
            grille = np.full((3600, 7200), 255, dtype=np.uint8)
            l, c = commun.LIGNE_CMG, commun.COLONNE_CMG
            grille[l, c : c + 4] = [0, 40, 100, 250]  # sans neige, 40 %, 100 %, nuages
            fichier = SD(str(chemin), SDC.WRITE | SDC.CREATE)
            jeu = fichier.create("Snow_Cover_Monthly_CMG", SDC.UINT8, grille.shape)
            jeu[:] = grille
            jeu.endaccess()
            fichier.end()
            lu = neige.lire_neige(chemin)
        self.assertEqual(lu.shape, (HAUTEUR, LARGEUR))
        self.assertEqual(list(lu[0, :3]), [0.0, 0.4, 1.0])
        self.assertTrue(np.isnan(lu[0, 3]))
        self.assertTrue(np.isnan(lu[1, 0]))


class TestPoussieres(unittest.TestCase):
    def test_lecture_ascii_opendap(self):
        texte = "Dataset: MOD08_M3.hdf\nAOD_X[0], 119, -9999, 77\nAOD_X[1], 117, 115, 95\nAE_Y[0], -600, 300, 1200\n"
        tableaux = poussieres.lire_ascii(texte)
        self.assertEqual(tableaux["AOD_X"].shape, (2, 3))
        aod = poussieres.en_valeurs(tableaux["AOD_X"], poussieres.AOD)
        self.assertAlmostEqual(aod[0, 0], 0.119)
        self.assertTrue(np.isnan(aod[0, 1]))
        angstrom = poussieres.en_valeurs(tableaux["AE_Y"], poussieres.ANGSTROM)
        self.assertTrue(np.isnan(angstrom[0, 0]))  # sous la plage valide
        self.assertAlmostEqual(angstrom[0, 1], 0.3)

    def test_cadre_de_1_degre_vers_0_05(self):
        (l0, l1), (c0, c1) = poussieres.LIGNES, poussieres.COLONNES
        grille = np.arange((l1 - l0 + 1) * (c1 - c0 + 1), dtype=np.float64).reshape(l1 - l0 + 1, c1 - c0 + 1)
        cadre = poussieres.vers_cadre(grille)
        self.assertEqual(cadre.shape, (HAUTEUR, LARGEUR))
        # Coin nord-ouest du cadre (37,5° N, 9° O) : cellule de 1° 37–38° N, 9–8° O = première ligne, première colonne.
        self.assertEqual(cadre[0, 0], grille[0, 0])
        # 10 cellules fines plus bas (37° N) : deuxième ligne de 1°.
        self.assertEqual(cadre[10, 0], grille[1, 0])
        # Dernière colonne du cadre (12,45° E) : cellule 12–13° E.
        self.assertEqual(cadre[0, -1], grille[0, 21])

    def test_reponse_incomplete_reconnue(self):
        complet = {poussieres.AOD: np.zeros((20, 22)), poussieres.ANGSTROM: np.zeros((20, 22))}
        self.assertTrue(poussieres.complet(complet, (20, 22)))
        self.assertFalse(poussieres.complet(poussieres.lire_ascii("<html>Login</html>"), (20, 22)))
        self.assertEqual(poussieres.apercu("<html>\n  <body> Login </body>"), "<html> <body> Login </body>")

    def test_mois_du_jour(self):
        self.assertEqual(poussieres.mois_du_jour(2024, 61), 3)
        self.assertEqual(poussieres.mois_du_jour(2023, 335), 12)


if __name__ == "__main__":
    unittest.main()
