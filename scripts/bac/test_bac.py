"""Tests de la lecture des listes du BAC : python -m unittest discover -s scripts/bac"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calculer  # noqa: E402


def mot(texte, x, y):
    return {"text": texte, "x0": x, "top": y}


# Page factice au format des PDF : en-tête, deux lignes (la seconde avec une filière sur deux lignes et sans
# code d'établissement, comme une case fusionnée), puis le pied de page.
PAGE = [
    mot("Code", 32, 126), mot("Etablissement", 145, 126), mot("Code", 302, 126), mot("Fil", 329, 126), mot("Min1", 633, 126),
    mot("C18", 37, 285.6), mot("UNIV.", 136, 285.6), mot("LAGHOUAT", 166, 285.6), mot("I20LAL02", 300, 285.6),
    mot("SCIENCES", 435, 285.6), mot("ISLAMIQUES", 485, 285.6), mot("10.03", 634, 285.6), mot("10.75", 665, 285.6),
    mot("IC0LAN01", 299, 300.8), mot("INFORMATIQUE", 358, 300.8), mot("+", 437, 300.8), mot("SCIENCES", 445, 300.8),
    mot("13.07", 634, 300.8), mot("--", 665, 300.8), mot("LA", 439, 311.9), mot("COMMUNICATION", 455, 311.9),
    mot("Pour", 38, 554.6), mot("les", 58, 554.6), mot("1/350", 334, 577.6), mot("E.S.I.", 451, 577.6),
]


class TestLecture(unittest.TestCase):
    def test_lignes_de_page(self):
        lignes = calculer.lignes_de_page(PAGE, 612)
        self.assertEqual(len(lignes), 2)
        self.assertEqual(lignes[0]["code_etablissement"], "C18")
        self.assertEqual(lignes[0]["etablissement"], "UNIV. LAGHOUAT")
        self.assertEqual(lignes[0]["filiere"], "SCIENCES ISLAMIQUES")
        self.assertEqual((lignes[0]["Min1"], lignes[0]["Min2"], lignes[0]["Min3"]), ("10,03", "10,75", ""))
        # Code de filière sans deux chiffres en tête, suite du libellé sur la ligne suivante, pied ignoré.
        self.assertEqual(lignes[1]["code_filiere"], "IC0LAN01")
        self.assertEqual(lignes[1]["filiere"], "INFORMATIQUE + SCIENCES LA COMMUNICATION")
        self.assertEqual(lignes[1]["code_etablissement"], "")
        self.assertEqual(lignes[1]["Min2"], "--")

    def test_colonnes(self):
        self.assertEqual([calculer.colonne(x) for x in (37, 136, 299, 358, 634, 665, 699)], [0, 1, 2, 3, 4, 5, 6])

    def test_series_phares(self):
        lignes = [
            {"annee_bac": a, "code_etablissement": "C99", "code_filiere": "P01MAL01", "Min1": m}
            for a, m in (("2025", "16,65"), ("2026", "16,33"))
        ]
        # Une seule série présente : les autres doivent bloquer (code changé).
        with self.assertRaises(ValueError):
            calculer.series_phares(lignes)
        ancien = calculer.SERIES_PHARES
        try:
            calculer.SERIES_PHARES = [ancien[0]]
            sortie = calculer.series_phares(lignes)
        finally:
            calculer.SERIES_PHARES = ancien
        self.assertEqual([(s["annee"], s["valeur"], s["unite"]) for s in sortie], [(2025, 16.65, "/20"), (2026, 16.33, "/20")])
        self.assertEqual(sortie[0]["indicateur"], "Médecine (recrutement national)")

    def test_controle(self):
        mauvaise = [{"code_etablissement": "C18", "Min1": "abc", "Min2": "", "Min3": "", "page_pdf": "1"}] * 1000
        with self.assertRaises(ValueError):
            calculer.controler(mauvaise, 2026)

    def test_libelles_uniques(self):
        libelles = [s[2] for s in calculer.SERIES_PHARES]
        self.assertEqual(len(libelles), len(set(libelles)))


if __name__ == "__main__":
    unittest.main()
