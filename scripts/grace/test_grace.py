"""Tests du calcul des réserves d'eau GRACE : python -m unittest discover -s scripts/grace"""

import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calculer  # noqa: E402


def grille_jpl(chemin: Path, temps: list[float], valeur, longitudes_360: bool = True) -> None:
    """Petit fichier au format des mascons du JPL (lat croissantes, lon de 0 à 360), écrit avec h5py."""
    import h5py

    latitudes = np.arange(-89.75, 90, 0.5)
    longitudes = np.arange(0.25, 360, 0.5) if longitudes_360 else np.arange(-179.75, 180, 0.5)
    champ = np.zeros((len(temps), len(latitudes), len(longitudes)), dtype=np.float32)
    lon = np.where(longitudes > 180, longitudes - 360, longitudes)
    for i, t in enumerate(temps):
        champ[i] = valeur(i, t, latitudes[:, None], lon[None, :])
    with h5py.File(chemin, "w") as f:
        f["lat"], f["lon"], f["time"] = latitudes, longitudes, np.array(temps)
        f["time"].attrs["units"] = "days since 2002-01-01T00:00:00Z"
        v = f.create_dataset("lwe_thickness", data=champ)
        v.attrs["_FillValue"] = np.float32(-99999.0)


class TestFichier(unittest.TestCase):
    def test_plus_recent(self):
        base = "https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-protected/TELLUS/"
        reponse = {"feed": {"entry": [
            {"links": [{"href": base + "GRCTellus.JPL.200204_202504.GLO.RL06.3M.MSCNv04CRI.nc"}, {"href": "s3://x/GRCTellus.JPL.200204_202508.GLO.RL06.3M.MSCNv04CRI.nc"}]},
            {"links": [{"href": base + "GRCTellus.JPL.200204_202506.GLO.RL06.3M.MSCNv04CRI.nc"}, {"href": base + "LAND_MASK.CRI.nc"}]},
        ]}}
        self.assertTrue(calculer.fichier_le_plus_recent(json.dumps(reponse)).endswith("200204_202506.GLO.RL06.3M.MSCNv04CRI.nc"))
        self.assertIsNone(calculer.fichier_le_plus_recent(json.dumps({"feed": {"entry": []}})))

    def test_mois(self):
        self.assertEqual(calculer.mois_de(106.5), "2002-04")
        self.assertEqual(calculer.mois_de(0), "2002-01")


class TestDecoupage(unittest.TestCase):
    def test_deux_conventions(self):
        latitudes = np.arange(-89.75, 90, 0.5)
        for longitudes in (np.arange(0.25, 360, 0.5), np.arange(-179.75, 180, 0.5)):
            lignes, colonnes = calculer.decouper(latitudes, longitudes)
            self.assertEqual((len(lignes), len(colonnes)), (38, 43))
            self.assertAlmostEqual(latitudes[lignes[0]], 37.25)  # nord en haut
            lon = np.where(longitudes > 180, longitudes - 360, longitudes)
            self.assertAlmostEqual(lon[colonnes[0]], -8.75)  # ouest à gauche
            self.assertAlmostEqual(lon[colonnes[-1]], 12.25)

    def test_lecture(self):
        with tempfile.TemporaryDirectory() as dossier:
            for convention in (True, False):
                chemin = Path(dossier) / f"g{convention}.nc"
                # Valeur = longitude (ouest négatif) le mois 0 ; un champ manquant le mois 1.
                grille_jpl(chemin, [106.5, 136.0], lambda i, t, lat, lon: (lon + 0 * lat) if i == 0 else np.where(lat > 30, -99999.0, 1.0 + 0 * lon), convention)
                mois, bloc = calculer.lire_grace(chemin)
                self.assertEqual(mois, ["2002-04", "2002-05"])
                self.assertEqual(bloc.shape, (2, 38, 43))
                self.assertAlmostEqual(bloc[0, 0, 0], -8.75)
                self.assertAlmostEqual(bloc[0, 5, 42], 12.25)
                self.assertTrue(np.isnan(bloc[1, 0, 0]))  # 37,25° N absent
                self.assertEqual(bloc[1, -1, 0], 1.0)

    def test_mois_en_double(self):
        mois, grilles = calculer.regrouper_mois(["2015-05", "2015-04", "2015-05"], np.array([[[2.0]], [[1.0]], [[4.0]]]))
        self.assertEqual(mois, ["2015-04", "2015-05"])
        self.assertEqual(grilles[:, 0, 0].tolist(), [1.0, 3.0])


class TestCalculs(unittest.TestCase):
    def test_tendance(self):
        mois = [f"{a}-{m:02d}" for a in range(2003, 2013) for m in range(1, 13)]
        valeurs = np.array([-0.5 * (calculer.annee_decimale(c) - 2003) for c in mois])
        self.assertAlmostEqual(calculer.tendance(mois, valeurs), -0.5, places=6)
        self.assertIsNone(calculer.tendance(mois[:20], valeurs[:20]))
        trous = valeurs.copy()
        trous[30:60] = np.nan
        self.assertAlmostEqual(calculer.tendance(mois, trous), -0.5, places=6)

    def test_moyennes_annuelles(self):
        mois = ["2017-01", "2017-02", "2017-03", "2017-04", "2017-05", "2017-06", "2018-06", "2018-07"]
        moyennes = calculer.moyennes_annuelles(mois, np.array([1, 2, 3, 4, 5, 6, 7, np.nan], dtype=float))
        self.assertEqual(moyennes, {2017: (3.5, 6)})  # 2018 : un seul mois mesuré, écarté

    def test_volume(self):
        self.assertAlmostEqual(calculer.km3(1.0, 1000.0), 0.01)
        self.assertAlmostEqual(calculer.km3(-2.0, 2_380_000.0), -47.6)
        self.assertIsNone(calculer.km3(None, 10.0))


if __name__ == "__main__":
    unittest.main()
