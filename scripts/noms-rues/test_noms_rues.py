"""Tests des noms de rues, sans téléchargement."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import numpy as np

import calculer
import classer
import noms as N


def cle(nom):
    return N.cle_latine(N.lire_latin(nom)[1])[0]


def cle_ar(nom):
    return N.cle_arabe(N.lire_arabe(nom)[1])[0]


class Ecritures(unittest.TestCase):
    def test_type_et_langue(self):
        self.assertEqual(N.separer("Avenue du 1er Novembre 1954;نهج أول نوفمبر"), ("Avenue du 1er Novembre 1954", "نهج أول نوفمبر"))
        self.assertEqual(N.lire_latin("Boulevard Krim Belkacem")[0], "Boulevard")
        self.assertEqual(N.lire_latin("Bouevard Krim Belkacem")[0], "Boulevard")
        self.assertEqual(N.lire_arabe("شارع الاستقلال")[0], "Rue")

    def test_meme_nom(self):
        for a, b in (("Rue Boudiaf Mohamed", "Avenue Mohamed Boudiaf"), ("Rue Larbi Ben M'Hidi", "Rue Larbi Benmhidi"), ("Rue du Chahid Zighoud Youcef", "Rue Zighoud Youcef"),
                     ("Rue du 5 Juillet", "Boulevard du 05 Juillet"), ("Rue Aïssat Idir", "rue AISSAT IDIR")):
            self.assertEqual(cle(a), cle(b), (a, b))
        self.assertEqual(cle_ar("شارع الأمير عبد القادر"), cle_ar("نهج الامير عبد القادر"))

    def test_noms_differents(self):
        for a, b in (("Rue Omar Ali", "Rue Amar Ali"), ("Rue du 1er Novembre", "Rue du 11 Novembre"), ("Rue Meddahi Mohamed", "Rue Mehdi Mohamed"), ("Rue Rabahi Mohamed", "Rue Rabia Mohamed")):
            self.assertNotEqual(cle(a), cle(b), (a, b))

    def test_hors_sujet(self):
        for nom in ("Route Nationale 5", "Évitement de Blida", "Autoroute Est-Ouest", "Pont Sidi Rached"):
            self.assertTrue(N.lire_latin(nom)[2], nom)
        self.assertFalse(N.lire_latin("Rue Didouche Mourad")[2])


class Reference(unittest.TestCase):
    def test_lignes_et_cles(self):
        fiches, cles = calculer.charger_reference()
        self.assertGreater(len(fiches), 100)
        for nom, f in fiches.items():
            self.assertIn(f["theme"], classer.THEMES, nom)
        # Chaque nom se retrouve lui-même : deux lignes de la référence ne se volent pas leurs écritures.
        for nom in ("Émir Abdelkader", "Colonel Amirouche", "Mohamed Boudiaf", "Hassiba Ben Bouali", "1er Novembre 1954"):
            self.assertEqual(cles[N.cle_latine(N.aplatir(nom))[0]], nom)


class Classement(unittest.TestCase):
    def test_genre(self):
        for nom, attendu in (("hassiba ben bouali", "Femme"), ("saliha belahouel", "Femme"), ("ghania ahmed", "Homme"), ("rabia mohamed", "Homme"), ("hani el hachemi", None), ("mohamed ben aicha", "Homme")):
            obtenu = classer.genre(nom, "")
            self.assertTrue(obtenu == attendu or (attendu is None and obtenu != "Femme"), (nom, obtenu))


class Communes:
    """Deux communes fictives de deux wilayas."""

    lignes = [
        {"commune": "Une", "commune_ar": "أ", "wilaya": "Alger", "wilaya_ar": "الجزائر", "code_wilaya": "16", "code_commune": "1601"},
        {"commune": "Deux", "commune_ar": "ب", "wilaya": "Oran", "wilaya_ar": "وهران", "code_wilaya": "31", "code_commune": "3101"},
    ]

    def __len__(self):
        return 2

    def proprietes(self, i):
        return self.lignes[i]


def voie(nom, commune, km=1.0, classe="residential"):
    return {"nom": nom, "fr": None, "ar": None, "classe": classe, "commune": commune, "km": km, "lon": 3.0, "lat": 36.7}


class BoutEnBout(unittest.TestCase):
    def test_publier(self):
        voies = [
            voie("Rue Boudiaf Mohamed", 1), voie("Rue Mohamed Boudiaf", 1), voie("شارع محمد بوضياف", 2), voie("Avenue Mohamed Boudiaf", 2),
            voie("Rue Hassiba Ben Bouali", 1), voie("Rue Tartempion Belkacem;شارع طرطمبيون بلقاسم", 1), voie("شارع طرطمبيون بلقاسم", 2),
            voie("Rue 12", 1), voie("Route Nationale 5", 1, classe="primary"), voie("Cité des 200 logements", 2),
        ]
        with tempfile.TemporaryDirectory() as dossier:
            sortie = Path(dossier)
            rapport = calculer.publier(Communes(), voies, np.array([0.0, 50.0, 50.0]), "2026-01-01.0", "2026-01-01", sortie)
            lire = lambda nom: json.loads((sortie / f"{nom}.json").read_text(encoding="utf-8"))  # noqa: E731
            noms = {l["nom"]: l for l in lire("tous-les-noms")}
            rues = lire("rues")
            self.assertEqual(list(lire("noms-les-plus-portes")[0])[0], "nom")
            self.assertNotIn("lat", lire("noms-les-plus-portes")[0])
        self.assertEqual((noms["Mohamed Boudiaf"]["nb_communes"], noms["Mohamed Boudiaf"]["rang"]), (2, 1))
        self.assertEqual(noms["Hassiba Ben Bouali"]["genre"], "Femme")
        # Le nom connu seulement en arabe à Oran rejoint son écriture française d'Alger.
        self.assertEqual(noms["Tartempion Belkacem"]["nb_wilayas"], 2)
        self.assertNotIn("12", noms)
        self.assertIn("Rue 12", [r["rue"] for r in rues])
        self.assertFalse(any("Nationale" in r["rue"] or "logements" in r["rue"] for r in rues))
        self.assertEqual(rapport["nb_voies_lues"], 10)
        self.assertEqual(rapport["part_nommee_pct"], 8.0)


if __name__ == "__main__":
    unittest.main()
