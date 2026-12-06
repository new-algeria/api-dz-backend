"""Tests du calcul du climat de demain : python -m unittest discover -s scripts/climat-futur"""

import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calculer  # noqa: E402


class TestPeriodes(unittest.TestCase):
    def test_annees_reparties(self):
        plan = calculer.periodes(5)
        self.assertEqual([(p.experience, p.annee) for p, _ in plan],
                         [("historical", 2005), ("ssp245", 2050), ("ssp245", 2090), ("ssp585", 2050), ("ssp585", 2090)])
        self.assertEqual(plan[0][1], [1997, 2001, 2005, 2009, 2013])
        self.assertEqual(plan[2][1], [2083, 2087, 2091, 2095, 2099])
        self.assertEqual(calculer.periodes(1)[1][1], [2051])


class TestIndicateurs(unittest.TestCase):
    def test_tasmax(self):
        jours = np.full((365, 1, 2), 273.15 + 20.0)
        mois = calculer.debuts_mois(365)
        jours[mois[6]:mois[6] + 10, 0, 0] = 273.15 + 41.0  # dix jours de juillet à 41 °C dans la première cellule
        r = calculer.indicateurs_tasmax(jours)
        self.assertEqual(r["jours_plus_40"].tolist(), [[10, 0]])
        self.assertEqual(r["jours_plus_35"].tolist(), [[10, 0]])
        self.assertAlmostEqual(r["jour_le_plus_chaud"][0, 0], 41.0)
        self.assertAlmostEqual(r["tmax_ete"][0, 0], 20 + 21 * 10 / 92)
        self.assertAlmostEqual(r["mensuel"][6, 0, 0], 20 + 21 * 10 / 31)
        self.assertAlmostEqual(r["mensuel"][0, 0, 1], 20.0)

    def test_annee_bissextile(self):
        self.assertEqual(calculer.debuts_mois(366)[2], 60)
        self.assertEqual(calculer.debuts_mois(365)[-1], 365)

    def test_pluie(self):
        flux = np.zeros((365, 1, 1))
        flux[:5] = 2.0 / 86_400  # 2 mm par jour pendant 5 jours
        flux[10] = 0.5 / 86_400  # 0,5 mm : pas un jour de pluie
        r = calculer.indicateurs_pr(flux)
        self.assertAlmostEqual(r["pluie_annuelle"][0, 0], 10.5)
        self.assertEqual(r["jours_de_pluie"][0, 0], 5)
        self.assertAlmostEqual(r["mensuel"][0, 0, 0], 10.5)


class TestIndex(unittest.TestCase):
    def test_chemins(self):
        texte = "\n".join([
            "abc  NEX-GDDP-CMIP6/GFDL-ESM4/historical/r1i1p1f1/tasmax/tasmax_day_GFDL-ESM4_historical_r1i1p1f1_gr1_2005_v2.0.nc",
            "abd  NEX-GDDP-CMIP6/GFDL-ESM4/historical/r1i1p1f1/tasmax/tasmax_day_GFDL-ESM4_historical_r1i1p1f1_gr1_2005_v1.1.nc",
            "ligne abîmée",
        ])
        chemins = calculer.chemins_index(texte)
        self.assertEqual(list(chemins), [("GFDL-ESM4", "historical", "tasmax", 2005)])
        self.assertTrue(chemins[("GFDL-ESM4", "historical", "tasmax", 2005)].endswith("_v2.0.nc"))


class TestEnsemble(unittest.TestCase):
    def test_mediane_et_ecarts_modele_par_modele(self):
        ref, futur = calculer.Periode(2005, 1995, 2014, "historical"), calculer.Periode(2050, 2041, 2060, "ssp245")
        resumes = {}
        for modele, (a, b) in {"A": (20.0, 21.0), "B": (24.0, 26.0), "C": (22.0, 25.0)}.items():
            resumes[(modele, ref)] = {"national": {"tmax_moyenne": a}}
            resumes[(modele, futur)] = {"national": {"tmax_moyenne": b}}
        valeur, ecart, relatif, par_modele = calculer.valeurs_ensemble(resumes, ["A", "B", "C"], futur, ref, ("national", "tmax_moyenne"))
        self.assertEqual(valeur, 25.0)
        self.assertEqual(ecart, 2.0)  # écarts 1, 2, 3 : médiane 2 (et non 25 − 22)
        self.assertAlmostEqual(relatif, 100 / 12)
        self.assertEqual(par_modele, [21.0, 26.0, 25.0])
        self.assertIsNone(calculer.mediane([None, float("nan")]))


if __name__ == "__main__":
    unittest.main()
