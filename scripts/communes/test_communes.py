"""Tests des calculs par commune : python -m unittest discover -s scripts/communes"""

import json
import math
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from affine import Affine

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calculer  # noqa: E402

CARRE = {"type": "Polygon", "coordinates": [[[0, 30], [1, 30], [1, 31], [0, 31], [0, 30]]]}
VOISIN = {"type": "Polygon", "coordinates": [[[1, 30], [2, 30], [2, 31], [1, 31], [1, 30]]]}
WILAYAS = {16: {"code": 16, "name_fr": "Alger", "name_ar": "الجزائر"}, 31: {"code": 31, "name_fr": "Oran", "name_ar": "وهران"}}


def commune(geometrie, code, wilaya, nom, postal="16000"):
    return {"type": "Feature", "geometry": geometrie, "properties": {
        "name_fr": nom, "name_ar": nom, "wilaya_code": wilaya, "postal_code": postal, "daira": nom, "code_commune": code}}


def deux_communes():
    return calculer.Communes([commune(VOISIN, 3101, 31, "Oran", None), commune(CARRE, 1601, 16, "Alger-Centre")], WILAYAS)


class TestOutils(unittest.TestCase):
    def test_surface_sur_la_sphere(self):
        # Carré de 1° à 30° N : R² × Δλ × (sin 31° − sin 30°) ≈ 10 654 km² (formule exacte pour ce carré).
        self.assertAlmostEqual(calculer.surface_km2(CARRE), 10_654, delta=2)
        troue = {"type": "Polygon", "coordinates": CARRE["coordinates"] + [[[0.25, 30.25], [0.75, 30.25], [0.75, 30.75], [0.25, 30.75], [0.25, 30.25]]]}
        self.assertAlmostEqual(calculer.surface_km2(troue), 10_654 * 0.75, delta=40)
        multi = {"type": "MultiPolygon", "coordinates": [CARRE["coordinates"], VOISIN["coordinates"]]}
        self.assertAlmostEqual(calculer.surface_km2(multi), 2 * calculer.surface_km2(CARRE), delta=1)

    def test_arrondis_et_textes(self):
        self.assertIsNone(calculer.arrondi(float("nan"), 1))
        self.assertIsInstance(calculer.arrondi(12.4), int)
        self.assertEqual(calculer.nombre_fr(1234567), "1 234 567")
        self.assertEqual(calculer.nombre_fr(12.46, 1), "12,5")
        self.assertEqual(calculer.duree_fr(9.4), "9 min")
        self.assertEqual(calculer.duree_fr(77), "1 h 17")
        self.assertEqual(calculer.duree_fr(120), "2 h")

    def test_geometrie_arrondie(self):
        g = calculer.geometrie_arrondie({"type": "Polygon", "coordinates": [[[0.123456, 30.987654]]]})
        self.assertEqual(g["coordinates"], [[[0.1235, 30.9877]]])


class TestCommunes(unittest.TestCase):
    def test_ordre_identite_et_code_postal_absent(self):
        communes = deux_communes()
        self.assertEqual(communes.proprietes(0)["commune"], "Alger-Centre")  # triées par code de commune
        self.assertEqual(communes.proprietes(0)["code_wilaya"], "16")
        self.assertIsNone(communes.proprietes(1)["code_postal"])

    def test_rasterisation_par_fenetre(self):
        communes = deux_communes()
        codes = communes.codes(20, 40, Affine(0.05, 0, 0, 0, -0.05, 31))
        self.assertEqual(int((codes == 1).sum()), 400)  # Alger-Centre (indice 1)
        self.assertEqual(int((codes == 2).sum()), 400)  # Oran (indice 2)
        self.assertFalse(communes.codes(10, 10, Affine(0.05, 0, 5, 0, -0.05, 31)).any())


class TestPopulation(unittest.TestCase):
    def test_fichiers_et_rapport(self):
        communes = deux_communes()
        annees = [2015, 2025, 2030]
        totaux = np.array([[10, 1000, 4000], [12, 1500, 6000], [14, 1600, 6500]], dtype=float)  # indice 0 = hors communes
        with tempfile.TemporaryDirectory() as dossier:
            sortie = Path(dossier)
            rapport = calculer.publier_population(communes, annees, totaux, sortie)
            carte = json.loads((sortie / "population-communes.geojson").read_text())
            annuelle = json.loads((sortie / "population-communes-annuelle.json").read_text())
            nationale = json.loads((sortie / "population-communes-nationale.json").read_text())
        alger = carte["features"][0]["properties"]
        self.assertEqual(list(alger)[:4], ["commune", "resume", "commune_ar", "resume_ar"])  # popup de la carte
        self.assertEqual(alger["population_2025"], 1500)
        self.assertEqual(alger["evolution_2015_2025_pct"], 50.0)
        self.assertEqual(alger["rang_national"], 2)
        self.assertIn("code postal 16000", alger["resume"])
        self.assertEqual(len(annuelle), 6)
        self.assertEqual(annuelle[-1]["type"], "projection")
        self.assertEqual({l["indicateur"] for l in nationale if l["annee"] == 2025 and l["valeur"] == 7500}, {"Population des 1 541 communes"})
        self.assertEqual(rapport["population_reference"], 7500)
        self.assertAlmostEqual(rapport["part_hors_communes_pct"], 12 / 7512 * 100, places=3)
        self.assertEqual(rapport["nb_codes_postaux"], 1)


class TestAccesSoins(unittest.TestCase):
    def test_lecture_des_temps_par_coordonnees(self):
        temps = np.array([[1.0, 2.0], [np.nan, 4.0]])
        grille = calculer.GrilleTemps(temps, Affine(0.5, 0, 0, 0, -0.5, 31))
        valeurs = grille.valeurs(np.array([0.1, 0.9, 0.1, 5.0]), np.array([30.9, 30.6, 30.1, 30.9]))
        self.assertEqual(list(valeurs[:2]), [1.0, 2.0])
        self.assertTrue(math.isnan(valeurs[2]) and math.isnan(valeurs[3]))  # sans valeur, hors de la grille

    def test_moyennes_ponderees_par_la_population(self):
        cumuls = calculer.Cumuls(2, (30, 60))
        population = np.array([100.0, 300.0, 50.0, 10.0])
        codes = np.array([1, 1, 2, 2])
        temps = np.array([10.0, 50.0, 90.0, np.nan])
        cumuls.ajouter(population, codes, temps)
        self.assertAlmostEqual(cumuls.moyenne([1]), (100 * 10 + 300 * 50) / 400)
        self.assertAlmostEqual(cumuls.part(0, [1]), 75.0)  # 300 sur 400 à plus de 30 min
        self.assertAlmostEqual(cumuls.part(1, [2]), 100.0)  # la cellule sans temps ne compte pas
        self.assertEqual(list(cumuls.tranches), [100.0, 0.0, 300.0, 50.0, 0.0])


class TestAccesVilles(unittest.TestCase):
    def test_trois_seuils(self):
        cumuls = calculer.Cumuls(1, calculer.SEUILS_VILLES)
        cumuls.ajouter(np.array([100.0, 100.0, 100.0, 100.0]), np.array([1, 1, 1, 1]), np.array([10.0, 45.0, 90.0, 200.0]))
        m = calculer.metriques_villes(cumuls, [1])
        self.assertEqual(m["temps_ville_minutes"], 86.2)
        self.assertEqual((m["part_plus_30min_pct"], m["part_plus_60min_pct"], m["part_plus_120min_pct"]), (75.0, 50.0, 25.0))


if __name__ == "__main__":
    unittest.main()
