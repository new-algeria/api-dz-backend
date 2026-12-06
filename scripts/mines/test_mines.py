"""Tests de la lecture des tableaux de l'USGS : python -m unittest discover -s scripts/mines"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calculer  # noqa: E402

# Tableau au format des classeurs (colonnes : libellé, —, unité, —, années avec un drapeau à droite de chacune).
TABLE_2006 = [
    ["TABLE 1"],
    ["(Metric tons unless otherwise specified)"],
    ["Commodity2, 3", None, None, None, 2002.0, None, 2003.0, None, "2004p", None, 1999.0],
    ["METALS"],
    ["Gold", None, "kilograms", None, 369.0, None, 365.0, None, 597.0, "e"],
    ["Iron and steel:"],
    ["Iron ore, gross weight", None, "thousand metric tons", None, 1202.0, None, 1378.0, None, 1554.0],
    ["Metal:  "],
    ["Steel, crude", None, "do.", None, 1091.0, None, 1051.0, None, "--  ", None, 77.0],
    ["INDUSTRIAL MINERALS"],
    ["Barite, crude", None, " ", None, 51773.0, None, 45649.0, None, 47945.0],
    ["Phosphate rock:"],
    ["Gross weight", None, "thousand metric tons", None, 740.0, None, 905.0, None, 1017.0, "r"],
    ["Helium, liquide", None, "million cubic meters", None, 17.0, None, 17.0, None, 16.0],
]
TABLE_2022 = [
    ["(Thousand metirc tons, gross weight, unless otherwise specified)"],
    ["Commodity2", None, None, None, 2003, None, 2004, None, 2005],
    ["Iron ore, mine:"],
    ["Gross weight", None, None, None, 1400, None, 1600, "r", 1700, "e"],
    ["Fe content", None, None, None, 700, None, 800, None, 850],
    ["Iron and steel:"],
    ["Raw steel", None, None, None, 1050, None, 1020, None, 1000],
    ["Phosphate rock:"],
    ["Gross weight", None, None, None, 900, None, 1000, None, 1100],
]


class TestLecture(unittest.TestCase):
    def test_unites_parents_drapeaux(self):
        lignes = calculer.lire_table(TABLE_2006)
        par = {(l["chemin"], l["annee"]): l for l in lignes}
        self.assertEqual(par[("Gold", 2004)]["statut"], "ep")  # estimation, année provisoire
        self.assertEqual(par[("Iron and steel > Iron ore, gross weight", 2002)]["facteur"], 1000)
        self.assertEqual(par[("Metal > Steel, crude", 2003)]["facteur"], 1000)  # « do. »
        self.assertEqual(par[("Metal > Steel, crude", 2004)]["valeur"], 0.0)  # « -- » = zéro
        self.assertEqual(par[("Barite, crude", 2002)]["facteur"], 1)  # unité par défaut de l'en-tête
        self.assertNotIn(("Metal > Steel, crude", 1999), par)  # colonne cachée d'une autre édition
        self.assertEqual(par[("Phosphate rock > Helium, liquide", 2002)]["nature"], "volume")

    def test_faute_de_frappe_de_l_en_tete(self):
        lignes = calculer.lire_table(TABLE_2022)
        acier = [l for l in lignes if l["chemin"].endswith("Raw steel")]
        self.assertEqual({l["facteur"] for l in acier}, {1000})

    def test_series_reconnues(self):
        self.assertEqual(calculer.serie_de("Iron ore, mine > Gross weight").code, "fer")
        self.assertIsNone(calculer.serie_de("Iron ore, mine > Fe content"))
        self.assertEqual(calculer.serie_de("Clays > Nitrogen, N content of ammonia").code, "ammoniac")
        self.assertEqual(calculer.serie_de("Cement, hydraulice").code, "ciment")
        self.assertEqual(calculer.serie_de("Stone > Crushed > Limestone, for cement").code, "calcaire_ciment")


class TestAssemblage(unittest.TestCase):
    def test_la_derniere_edition_l_emporte(self):
        editions = [("2006", calculer.lire_table(TABLE_2006)), ("2022", calculer.lire_table(TABLE_2022))]
        series, detail = calculer.assembler(editions)
        self.assertEqual(series["fer"][2002][0], 1_202_000)  # seulement dans 2006
        self.assertEqual(series["fer"][2004], (1_600_000, "r", "2022"))
        self.assertEqual(series["acier"][2003][0], 1_050_000)
        self.assertEqual(series["or"][2002][0], 369)  # kilogrammes
        self.assertAlmostEqual(series["helium"][2003][0], 17.0)  # millions de m³
        self.assertTrue(any(d["chemin"].endswith("Fe content") for d in detail))

    def test_ecart_entre_editions(self):
        fausse = [["(Metric tons unless otherwise specified)"], ["Commodity", None, None, None, 2003], ["Phosphate rock:"], ["Gross weight", None, None, None, 905]]
        alertes = calculer.incoherences([("2006", calculer.lire_table(TABLE_2006)), ("2007", calculer.lire_table(fausse))])
        self.assertEqual([(a["serie"], a["annee"]) for a in alertes], [("phosphate", 2003)])


class TestPage(unittest.TestCase):
    def test_liens(self):
        base = "https://d9-wret.s3.us-west-2.amazonaws.com/assets/palladium/production"
        page = (f'<a href="{base}/mineral-pubs/country/2006/myb3-2006-ag.xls">'
                f'<a href="{base}/mineral-pubs/country/2006/myb3-sum-2006-africa.xls">'
                f'<a href="{base}/s3fs-public/media/files/myb3-2020-21-Algeria-advrel.xlsx">'
                f'<a href="https://d9-wret.s3.us-west-2.amazonaws.comassetspalladium/production/myb3-2013-ag.xls">'
                f'<a href="https://pubs.usgs.gov/myb/vol3/2019/myb3-2019-algeria.xlsx">')
        liens = calculer.liens_classeurs(page)
        self.assertEqual([calculer.edition_du_nom(l.rsplit("/", 1)[-1]) for l in liens], ["2006", "2019", "2020-21"])


if __name__ == "__main__":
    unittest.main()
