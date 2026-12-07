"""Tests du calcul du réseau routier (python -m unittest discover -s scripts/routes)."""

import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calculer  # noqa: E402

# Petit extrait : une autoroute A1 (RN), une piste, un chemin piéton (ignoré) et une voie avec un nœud absent.
EXTRAIT = """<?xml version='1.0' encoding='UTF-8'?>
<osm version="0.6" generator="test">
  <node id="1" version="1" lat="36.70" lon="3.00"/>
  <node id="2" version="1" lat="36.70" lon="3.01"/>
  <node id="3" version="1" lat="36.70" lon="3.02"/>
  <node id="4" version="1" lat="36.71" lon="3.00"/>
  <node id="5" version="1" lat="36.72" lon="3.00"/>
  <way id="10" version="1">
    <nd ref="1"/><nd ref="2"/><nd ref="3"/>
    <tag k="highway" v="motorway"/><tag k="ref" v="A1;RN5"/><tag k="name" v="Autoroute Est-Ouest"/>
  </way>
  <way id="11" version="1">
    <nd ref="1"/><nd ref="4"/><nd ref="5"/>
    <tag k="highway" v="track"/>
  </way>
  <way id="12" version="1">
    <nd ref="4"/><nd ref="5"/>
    <tag k="highway" v="footway"/>
  </way>
</osm>
"""


class GrilleUnique:
    """Tout point à l'est de 3,005° est dans la commune 2, le reste dans la commune 1."""

    def indices(self, lons, lats):
        return np.where(lons > 3.005, 2, 1)


class TestRoutes(unittest.TestCase):
    def test_route_nationale(self):
        self.assertTrue(calculer.est_route_nationale("RN5"))
        self.assertTrue(calculer.est_route_nationale("A1;RN 5"))
        self.assertTrue(calculer.est_route_nationale("N3A"))
        self.assertFalse(calculer.est_route_nationale("CW12"))
        self.assertFalse(calculer.est_route_nationale(None))

    def test_longueur(self):
        # 0,01° de longitude à 36,7° N ≈ 0,892 km.
        km = calculer.longueurs_km(np.array([3.0, 3.01]), np.array([36.7, 36.7]))
        self.assertAlmostEqual(float(km[0]), 0.892, places=2)

    def test_alleger(self):
        points = [(3.0 + i * 0.0001, 36.7) for i in range(11)]  # un point tous les ≈ 9 m
        gardes = calculer.alleger(points)
        self.assertEqual(gardes[0], [3.0, 36.7])
        self.assertEqual(gardes[-1], [3.001, 36.7])
        self.assertLess(len(gardes), 5)

    def test_lecture_extrait(self):
        with tempfile.TemporaryDirectory() as dossier:
            chemin = Path(dossier) / "extrait.osm"
            chemin.write_text(EXTRAIT, encoding="utf-8")
            cumuls = calculer.Cumuls(2, GrilleUnique())
            trace, _ = calculer.lire_pbf(chemin, cumuls)
        k_auto = [c[0] for c in calculer.CLASSES].index("autoroutes")
        # Autoroute : premier segment (milieu à 3,005° → commune 1), second dans la commune 2.
        self.assertAlmostEqual(cumuls.km[k_auto, 1], 0.892, places=2)
        self.assertAlmostEqual(cumuls.km[k_auto, 2], 0.892, places=2)
        self.assertAlmostEqual(cumuls.km_rn[1:].sum(), 1.785, places=2)
        # Piste : 2 × 0,01° de latitude ≈ 2,22 km, commune 1 ; le chemin piéton est ignoré.
        self.assertAlmostEqual(cumuls.km[calculer.K_PISTES, 1], 2.224, places=2)
        self.assertEqual(int(cumuls.troncons.sum()), 2)
        self.assertEqual(len(trace), 1)
        self.assertEqual(trace[0]["properties"]["nom"], "Autoroute Est-Ouest")

    def test_colonnes(self):
        km = np.zeros(len(calculer.CLASSES))
        km[0], km[calculer.K_PISTES] = 10.0, 5.0
        colonnes = calculer.colonnes_km(km, 4.0, 200.0)
        self.assertEqual(colonnes["routes_km"], 10.0)  # pistes exclues du total
        self.assertEqual(colonnes["pistes_km"], 5.0)
        self.assertEqual(colonnes["densite_km_pour_100km2"], 5.0)
        self.assertEqual(colonnes["routes_nationales_km"], 4.0)


if __name__ == "__main__":
    unittest.main()
