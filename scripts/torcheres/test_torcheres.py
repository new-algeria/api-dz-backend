"""Tests du calcul des torchères : python -m unittest discover -s scripts/torcheres"""

import json
import sys
import tempfile
import unittest
from pathlib import Path

import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calculer  # noqa: E402

CARRE = {"type": "Polygon", "coordinates": [[[5, 31], [7, 31], [7, 33], [5, 33], [5, 31]]]}
VOISIN = {"type": "Polygon", "coordinates": [[[7, 31], [9, 31], [9, 33], [7, 33], [7, 31]]]}
NOMS = {30: {"name_fr": "Ouargla", "name_ar": "ورقلة"}, 33: {"name_fr": "Illizi", "name_ar": "إليزي"}}


def wilayas():
    entites = [{"properties": {"code": 30}, "geometry": CARRE}, {"properties": {"code": 33}, "geometry": VOISIN}]
    return calculer.Wilayas(entites, NOMS)


def ligne(id_, annee, bcm, lon=6.0, lat=32.0, type_="OIL", champ="Hassi Messaoud", operateur="Sonatrach"):
    return {"id": id_, "lon": lon, "lat": lat, "pays": "Algeria", "bcm": bcm, "annee": annee, "type": type_, "operateur": operateur, "champ": champ, "taille": "Small"}


class TestAdresses(unittest.TestCase):
    def test_classeurs_les_plus_recents(self):
        base = "https://thedocs.worldbank.org/en/doc/abc/related/"
        page = (f'<a href="{base}Flare-Volume-Estimates-by-individual-Flare-Location-2012-2024.xlsx">'
                f'<a href="{base}Flare-Volume-Estimates-by-individual-Flare-Location-2012-2025.xlsx">'
                f'<a href="{base}Flare-volume-and-intensity-estimates-2012-2025.xlsx">')
        sites, pays, fin = calculer.adresses_classeurs(page)
        self.assertTrue(sites.endswith("2012-2025.xlsx"))
        self.assertIn("intensity", pays)
        self.assertEqual(fin, 2025)
        with self.assertRaises(SystemExit):
            calculer.adresses_classeurs("<html></html>")


class TestWilayas(unittest.TestCase):
    def test_localisation(self):
        w = wilayas()
        self.assertEqual(w.localiser(6, 32)["nom"], "Ouargla")
        self.assertEqual(w.localiser(8, 32)["nom"], "Illizi")
        self.assertEqual(w.localiser(9.1, 32)["nom"], "Illizi")  # ≈ 9 km hors du contour simplifié
        self.assertIsNone(w.localiser(12, 32))

    def test_trou(self):
        troue = [[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]], [[1, 1], [3, 1], [3, 3], [1, 3], [1, 1]]]
        self.assertTrue(calculer.dans_polygone(0.5, 0.5, troue))
        self.assertFalse(calculer.dans_polygone(2, 2, troue))


class TestLecture(unittest.TestCase):
    def test_classeur_des_torcheres(self):
        with tempfile.TemporaryDirectory() as dossier:
            chemin = Path(dossier) / "sites.xlsx"
            classeur = openpyxl.Workbook()
            feuille = classeur.active
            feuille.title = "Dashboard_file"
            feuille.append(["id", "lat", "lon", "Country", "BCM", "MMSCFD", "Year", "Field type", "Operator", "Field name", "Location", "Flare Level", "Flaring Vol (million m3)"])
            feuille.append(["m_1", 32.0, 6.0, "Algeria", 0.01, 1, 2025, "OIL", "Sonatrach", "Gara", "ONSHORE", "Small", 10])
            feuille.append(["m_2", 31.0, 10.0, "Libya", 0.02, 2, 2025, "OIL", "NOC", "X", "ONSHORE", "Small", 20])
            feuille.append(["m_3", 32.5, 6.5, "Algeria", None, 0, 2025, "NA", "NA", "NA", "ONSHORE", "Small", 0])
            classeur.save(chemin)
            lignes = calculer.lire_sites(chemin)
        self.assertEqual([l["id"] for l in lignes], ["m_1", "m_3"])
        self.assertEqual(lignes[1]["bcm"], 0.0)
        self.assertIsNone(lignes[1]["champ"])
        self.assertIsNone(lignes[1]["type"])


class TestCalculs(unittest.TestCase):
    def setUp(self):
        self.lignes = [
            ligne("a", 2024, 0.10), ligne("a", 2025, 0.12),
            ligne("b", 2024, 0.05, lon=8, champ="Rhourde Nouss", type_="GAS"), ligne("b", 2025, 0.0, lon=8, champ="Rhourde Nouss", type_="GAS"),
            ligne("c", 2024, 0.0, champ=None, operateur=None, type_=None), ligne("c", 2025, 0.0, champ=None, operateur=None, type_=None),
        ]

    def test_carte_et_tableau(self):
        entites, tableau, sans = calculer.torcheres(self.lignes, wilayas(), 2025)
        self.assertEqual(sans, [])
        self.assertEqual([e["properties"]["identifiant"] for e in entites], ["a", "b"])  # « c » jamais détectée
        a, b = (e["properties"] for e in entites)
        self.assertEqual(list(a)[:4], ["nom", "resume", "nom_ar", "resume_ar"])
        self.assertEqual(a["nom"], "Torchère de Hassi Messaoud")
        self.assertEqual(a["volume_2025_millions_m3"], 120.0)
        self.assertEqual(a["volume_moyen_2024_2025_millions_m3"], 110.0)
        self.assertTrue(a["active"])
        self.assertIn("non détectée en 2025 (dernière détection en 2024)", b["resume"])
        self.assertEqual(b["wilaya"], "Illizi")
        self.assertEqual(len(tableau), 4)

    def test_wilayas_et_champs(self):
        _, tableau, _ = calculer.torcheres(self.lignes, wilayas(), 2025)
        lignes = calculer.par_wilaya(tableau, {"30": "ورقلة", "33": "إليزي"})
        ouargla_2024 = next(l for l in lignes if l["code_wilaya"] == "30" and l["annee"] == 2024)
        self.assertEqual(ouargla_2024["part_nationale_pct"], 66.7)
        self.assertEqual(ouargla_2024["nb_torcheres"], 1)
        champs = calculer.par_champ(tableau, 2025)
        self.assertEqual([c["champ"] for c in champs], ["Hassi Messaoud", "Rhourde Nouss"])
        self.assertEqual(champs[0]["rang"], 1)
        self.assertEqual(champs[1]["volume_cumule_2024_2025_millions_m3"], 50.0)

    def test_indicateurs_annuels(self):
        feuilles = {
            "volume": {"annees": [2024, 2025], "pays": {"Algeria": [0.16, 0.13], "Iraq": [1.84, 1.87]}},
            "intensite": {"annees": [2024, 2025], "pays": {"Algeria": [20.8, 21.4]}},
            "production": {"annees": [2024, 2025], "pays": {"Algeria": [1119.6, 1143.0]}},
        }
        lignes = calculer.par_annee(feuilles, self.lignes)
        valeur = lambda nom, annee: next(l["valeur"] for l in lignes if l["indicateur"] == nom and l["annee"] == annee)
        self.assertEqual(valeur("Part de l'Algérie dans le torchage mondial", 2025), 6.5)
        self.assertEqual(valeur("Torchères détectées", 2024), 2)
        self.assertEqual(valeur("Gaz brûlé : champs de gaz", 2024), 0.05)
        self.assertEqual(valeur("Production de pétrole", 2025), 1143)
        rapport = calculer.rapport_de(lignes, [{}], [], [], 2025, {})
        self.assertEqual(rapport["annee_pic"], 2024)


if __name__ == "__main__":
    unittest.main()
