"""Tests du calcul par wilaya : python -m unittest discover -s scripts/energies-renouvelables (rasterio et numpy requis)."""

import tempfile
import unittest
from pathlib import Path

import numpy as np
import rasterio
from affine import Affine

from commun import Masques, Statistiques, statistiques, surface_lignes


def carre(code: int, ouest: float, sud: float, est: float, nord: float) -> dict:
    anneau = [[ouest, sud], [est, sud], [est, nord], [ouest, nord], [ouest, sud]]
    return {"geometry": {"type": "Polygon", "coordinates": [anneau]}, "properties": {"code": code}}


def grille(dossier: Path, valeurs: np.ndarray, nodata=None) -> str:
    """GeoTIFF de 1° × 1° par cellule, coin nord-ouest en (0°, 10°)."""
    chemin = dossier / "grille.tif"
    profil = {"driver": "GTiff", "height": valeurs.shape[0], "width": valeurs.shape[1], "count": 1, "dtype": "float32",
              "crs": "EPSG:4326", "transform": Affine(1, 0, 0, 0, -1, 10), "nodata": nodata}
    with rasterio.open(chemin, "w", **profil) as sortie:
        sortie.write(valeurs.astype("float32"), 1)
    return str(chemin)


class TestSurfaces(unittest.TestCase):
    def test_surface_selon_la_latitude(self):
        pas = 1 / 120
        equateur = surface_lignes(Affine(pas, 0, 0, 0, -pas, 0.5 * pas), 1)[0]
        self.assertAlmostEqual(equateur, 0.8587, places=3)  # ≈ 926 m × 926 m
        nord = surface_lignes(Affine(pas, 0, 0, 0, -pas, 60 + 0.5 * pas), 1)[0]
        self.assertAlmostEqual(nord / equateur, 0.5, places=3)


class TestStatistiques(unittest.TestCase):
    def test_moyenne_seuil_et_valeurs_absentes(self):
        with tempfile.TemporaryDirectory() as dossier:
            valeurs = np.array([[2.0, 4.0, 6.0, 8.0], [10.0, -9999.0, 100.0, np.nan]])
            chemin = grille(Path(dossier), valeurs, nodata=-9999.0)
            # Wilaya 1 : les 2 colonnes de gauche ; wilaya 2 : les 2 de droite (lignes à 8°–10° N).
            masques = Masques([carre(1, 0, 8, 2, 10), carre(2, 2, 8, 4, 10)])
            resultat = statistiques(chemin, masques, plage=(0.0, 50.0), seuils=(5.0,))
        # Wilaya 1 : 2, 4, 10 (−9999 absent) ; la ligne du sud a une surface un peu plus grande.
        self.assertAlmostEqual(resultat.moyenne(1), 5.34, places=2)
        # Wilaya 2 : 6, 8 (100 hors plage, NaN absent).
        self.assertAlmostEqual(resultat.moyenne(2), 7.0, places=6)
        self.assertGreater(resultat.au_dessus[5.0][1], 0)
        self.assertAlmostEqual(resultat.au_dessus[5.0][2], resultat.surface[2])
        self.assertIsNone(resultat.moyenne(3))

    def test_facteur(self):
        with tempfile.TemporaryDirectory() as dossier:
            chemin = grille(Path(dossier), np.array([[0.4, 0.5]]))
            resultat = statistiques(chemin, Masques([carre(1, 0, 9, 2, 10)]), plage=(0.0, 100.0), facteur=100.0)
        self.assertAlmostEqual(resultat.moyenne(1), 45.0, places=4)


class TestMoyenneHaute(unittest.TestCase):
    def test_dix_pour_cent_les_plus_ventes(self):
        stats = Statistiques(pas_histogramme=1.0)
        stats.histogramme = np.zeros((256, 10))
        stats.histogramme[1, 4] = 90.0  # 90 km² à 4–5 m/s
        stats.histogramme[1, 8] = 10.0  # 10 km² à 8–9 m/s
        stats.surface[1] = 100.0
        self.assertAlmostEqual(stats.moyenne_haute(1, 0.1), 8.5)
        self.assertAlmostEqual(stats.moyenne_haute(1, 0.2), (10 * 8.5 + 10 * 4.5) / 20)
        self.assertIsNone(stats.moyenne_haute(2, 0.1))


if __name__ == "__main__":
    unittest.main()
