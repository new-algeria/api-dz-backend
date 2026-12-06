"""Tests du calcul des bâtiments par commune : python -m unittest discover -s scripts/batiments"""

import gzip
import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calculer  # noqa: E402

CARRE = {"type": "Polygon", "coordinates": [[[0, 30], [1, 30], [1, 31], [0, 31], [0, 30]]]}
VOISIN = {"type": "Polygon", "coordinates": [[[1, 30], [2, 30], [2, 31], [1, 31], [1, 30]]]}
WILAYAS = {16: {"code": 16, "name_fr": "Alger", "name_ar": "الجزائر"}, 31: {"code": 31, "name_fr": "Oran", "name_ar": "وهران"}}


def commune(geometrie, code, wilaya, nom):
    return {"type": "Feature", "geometry": geometrie, "properties": {
        "name_fr": nom, "name_ar": nom, "wilaya_code": wilaya, "postal_code": "16000", "daira": nom, "code_commune": code}}


def deux_communes():
    return calculer.Communes([commune(VOISIN, 3101, 31, "Oran"), commune(CARRE, 1601, 16, "Alger-Centre")], WILAYAS)


class TestIndices(unittest.TestCase):
    def test_point_dans_la_grille_et_hors_du_cadre(self):
        ouest, _, _, nord = calculer.CADRE
        grille = np.zeros((10, 10), dtype=np.uint16)
        grille[2, 3] = 7
        lat = nord - 2.5 * calculer.PAS
        lon = ouest + 3.5 * calculer.PAS
        codes = calculer.indices(grille, np.array([lat, lat, nord + 1]), np.array([lon, lon + calculer.PAS, lon]))
        self.assertEqual(codes.tolist(), [7, 0, 0])


class TestCumuls(unittest.TestCase):
    def test_seuil_et_classes(self):
        cumuls = calculer.Cumuls(2)
        codes = np.array([1, 1, 1, 2, 0])
        surfaces = np.array([30.0, 100.0, 600.0, 200.0, 80.0])
        confiances = np.array([0.80, 0.90, 0.70, 0.76, 0.99])
        cumuls.ajouter(codes, surfaces, confiances)
        self.assertEqual(cumuls.toutes.tolist(), [1, 3, 1])
        self.assertEqual(cumuls.nombre.tolist(), [1, 2, 1])  # le bâtiment de 600 m² (confiance 0,70) est écarté
        self.assertEqual(cumuls.surface.tolist(), [80, 130, 200])
        self.assertEqual(cumuls.classes[:, 1].tolist(), [1, 1, 0, 0])
        self.assertEqual(cumuls.classes[:, 2].tolist(), [0, 0, 1, 0])


class TestLecture(unittest.TestCase):
    def test_csv_avec_geometrie_entre_guillemets(self):
        ouest, _, _, nord = calculer.CADRE
        lat, lon = nord - 0.5 * calculer.PAS, ouest + 0.5 * calculer.PAS
        lignes = [
            "latitude,longitude,area_in_meters,confidence,geometry,full_plus_code",
            f'{lat},{lon},120.5,0.81,"POLYGON ((1 2, 3 4, 1 2))",7CQ2+XX',
            f'{lat},{lon},40,0.66,"POLYGON ((1 2, 3 4, 1 2))",7CQ2+XY',
            '10.0,50.0,99,0.9,"POLYGON ((1 2, 3 4, 1 2))",AAAA+BB',  # hors du cadre
        ]
        with tempfile.TemporaryDirectory() as dossier:
            chemin = Path(dossier) / "t_buildings.csv.gz"
            with gzip.open(chemin, "wt") as fichier:
                fichier.write("\n".join(lignes) + "\n")
            grille = np.ones((5, 5), dtype=np.uint16)
            cumuls = calculer.Cumuls(1)
            bilan = calculer.lire_tuile(chemin, grille, cumuls)
        self.assertEqual(bilan, {"lues": 3, "dans_cadre": 2})
        self.assertEqual(cumuls.nombre[1], 1)
        self.assertAlmostEqual(cumuls.surface[1], 120.5)
        self.assertEqual(cumuls.toutes[1], 2)


class TestPublication(unittest.TestCase):
    def test_fichiers_et_rapport(self):
        communes = deux_communes()  # triées par code : Alger-Centre (indice 1) puis Oran (indice 2)
        cumuls = calculer.Cumuls(2)
        cumuls.ajouter(np.array([1, 1, 2, 0]), np.array([100.0, 300.0, 1000.0, 50.0]), np.array([0.9, 0.9, 0.9, 0.9]))
        with tempfile.TemporaryDirectory() as dossier:
            sortie = Path(dossier)
            rapport = calculer.publier(communes, cumuls, {"1601": 2000.0}, 2025, sortie, {})
            tableau = json.loads((sortie / "batiments-communes-tableau.json").read_text(encoding="utf-8"))
            wilayas = json.loads((sortie / "batiments-wilayas.json").read_text(encoding="utf-8"))
            carte = json.loads((sortie / "batiments-communes.geojson").read_text(encoding="utf-8"))
        alger = tableau[0]
        self.assertEqual((alger["commune"], alger["batiments"], alger["surface_moyenne_batiment_m2"]), ("Alger-Centre", 2, 200))
        self.assertEqual(alger["batiments_pour_1000_hab"], 1.0)
        self.assertIsNone(tableau[1]["batiments_pour_1000_hab"])
        self.assertEqual(alger["rang_national"], 1)
        self.assertEqual([w["code_wilaya"] for w in wilayas], ["16", "31"])
        self.assertIsNone(wilayas[1]["batiments_pour_1000_hab"])  # Oran : population inconnue
        self.assertEqual(list(carte["features"][0]["properties"])[:4], ["commune", "resume", "commune_ar", "resume_ar"])
        self.assertEqual((rapport["batiments"], rapport["hors_communes"], rapport["communes_sans_batiment"]), (3, 1, 0))
        self.assertEqual(rapport["tailles"][1]["batiments"], 1)


if __name__ == "__main__":
    unittest.main()
