"""Tests de la maquette de la Casbah, sans téléchargement."""
import json
import struct
import sys
import tempfile
import unittest
import zipfile
from collections import Counter
from pathlib import Path

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parents[1] / "batiments-3d")]

import geopandas as gpd
import numpy as np
import shapely
from shapely.geometry import Polygon, box

import contours
import modele
import relief
from monuments import MONUMENTS

PENTE = 0.2


class ReliefEnPente:
    """Terrain qui monte vers l'ouest, comme la Casbah."""

    @staticmethod
    def altitude(x, y):
        return 50 - PENTE * np.asarray(x, float)


def batiments():
    maison = Polygon(box(0, 0, 10, 10).exterior, [box(4, 4, 6, 6).exterior])
    b = gpd.GeoDataFrame({
        "id_batiment": ["w1", "w2", "w267210976"], "casbah": [True, False, True], "hauteur_m": [9.0, np.nan, 20.0],
    }, geometry=[maison, box(-60, 0, -40, 10), box(30, 30, 50, 50)])
    b["surface_m2"] = b.area
    return b


def lire_glb(octets):
    longueur = struct.unpack("<I", octets[12:16])[0]
    return json.loads(octets[20:20 + longueur]), octets[28 + longueur:]


def non_fermees(triangles):
    aretes = Counter(tuple(a) for i in ((0, 1), (1, 2), (2, 0)) for a in triangles[:, i].tolist())
    return [a for a, n in aretes.items() if n != 1 or aretes[a[::-1]] != 1]


class TestContours(unittest.TestCase):
    def test_identifiant_seulement_pour_openstreetmap(self):
        self.assertEqual(contours.identifiant_osm({"sources": [{"dataset": "OpenStreetMap", "record_id": "w12@3"}]}), "w12")
        self.assertIsNone(contours.identifiant_osm({"sources": [{"dataset": "Google Open Buildings", "record_id": "abc"}]}))
        self.assertIsNone(contours.identifiant_osm({}))

    def test_noms_dans_toutes_les_langues(self):
        self.assertEqual(contours.noms({"names": {"primary": "a", "common": [("fr", "Casbah d'Alger"), ("ar", "b")]}}), {"a", "Casbah d'Alger", "b"})
        self.assertEqual(contours.noms({"names": None}), set())


class TestRelief(unittest.TestCase):
    def test_retire_un_toit_mais_garde_la_pente(self):
        lignes, colonnes = np.mgrid[0:40, 0:40]
        pente = 4.0 * colonnes
        surface = pente.copy()
        surface[18:21, 18:21] += 15
        sol = relief.retirer_les_toits(surface)
        self.assertLess(abs(sol[19, 19] - pente[19, 19]), 4)
        self.assertLess(np.abs(sol[8:32, 8:32] - pente[8:32, 8:32]).max(), 4)


class TestModele(unittest.TestCase):
    def setUp(self):
        self.b = modele.completer(batiments(), ReliefEnPente)
        self.terre = shapely.Point(0, 0).buffer(100).difference(box(60, -100, 100, 100))
        self.blocs = {
            modele.SOL: modele.bloc(self.terre, ReliefEnPente.altitude, 12),
            modele.MER: modele.bloc(shapely.Point(0, 0).buffer(100).intersection(box(60, -100, 100, 100)), lambda x, y: np.zeros(len(x)), 60),
        }

    def test_chaque_batiment_part_sous_le_terrain_et_monte_a_sa_hauteur(self):
        maison = self.b.iloc[0]
        self.assertAlmostEqual(maison.pied_m, 48 - modele.ENFONCEMENT_M)
        self.assertGreater(maison.toit_m, 48 + 9 - 0.01)
        self.assertTrue((self.b.toit_m > self.b.pied_m + 5).all())

    def test_hauteur_inconnue_volume_des_voisins_mais_valeur_inconnue(self):
        voisin = self.b.iloc[1]
        self.assertTrue(np.isnan(voisin.hauteur_m))
        self.assertAlmostEqual(voisin.toit_m - ReliefEnPente.altitude(-50, 0), np.median([9, 20]), places=5)

    def test_genres(self):
        self.assertEqual(self.b.genre.tolist(), [modele.CASBAH, modele.AUTOUR, modele.MONUMENT])

    def test_le_socle_est_un_volume_ferme(self):
        for sommets, triangles, _ in self.blocs.values():
            self.assertEqual(non_fermees(triangles), [])
            a, b, c = (sommets[triangles[:, i]] for i in range(3))
            self.assertGreater(np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6, 0)  # tourné vers l'extérieur

    def test_maquette_un_objet_par_monument_et_des_volumes_fermes(self):
        with tempfile.TemporaryDirectory() as dossier:
            chemin = Path(dossier) / "m.glb"
            modele.ecrire_maquettes(self.b, self.blocs, 2023, chemin, "crédit")
            scene, corps = lire_glb(chemin.read_bytes())
            obj, stl = chemin.with_suffix(".obj").read_text("ascii"), chemin.with_suffix(".stl").read_bytes()
        self.assertIn("\no Mosquee_Ketchaoua\n", obj)
        self.assertEqual(int(np.frombuffer(stl, "<u4", 1, 80)[0]), obj.count("\nf "))
        self.assertEqual({n["name"] for n in scene["nodes"]}, {"Casbah", "Quartiers autour", "Mosquée Ketchaoua", "Relief", "Mer"})
        self.assertNotIn("extensionsUsed", scene)
        self.assertEqual(scene["asset"]["copyright"], "crédit")
        for maillage in scene["meshes"]:
            acces = scene["accessors"][maillage["primitives"][0]["indices"]]
            vue = scene["bufferViews"][acces["bufferView"]]
            triangles = np.frombuffer(corps, "<u4", acces["count"], vue["byteOffset"]).reshape(-1, 3)
            self.assertEqual(non_fermees(triangles), [], maillage["name"])

    def test_modele_web_porte_les_noms_et_les_genres(self):
        with tempfile.TemporaryDirectory() as dossier:
            chemin = Path(dossier) / "m.3tz"
            modele.ecrire_modele(self.b, self.blocs, chemin, "crédit")
            premier = chemin.read_bytes()
            modele.ecrire_modele(self.b, self.blocs, chemin, "crédit")
            self.assertEqual(premier, chemin.read_bytes())  # mêmes données, même fichier : pas de version inutile
            with zipfile.ZipFile(chemin) as archive:
                self.assertEqual(archive.namelist(), ["casbah.glb", "tileset.json", "@3dtilesIndex1@"])
                scene, corps = lire_glb(archive.read("casbah.glb"))
                self.assertEqual(json.loads(archive.read("tileset.json"))["root"]["content"]["uri"], "casbah.glb")
        table = scene["extensions"]["EXT_structural_metadata"]["propertyTables"][0]
        vues = scene["bufferViews"]

        def textes(nom):
            valeurs, bornes = (vues[table["properties"][nom][c]] for c in ("values", "stringOffsets"))
            b = np.frombuffer(corps, "<u4", table["count"] + 1, bornes["byteOffset"])
            brut = corps[valeurs["byteOffset"]:valeurs["byteOffset"] + valeurs["byteLength"]]
            return [brut[i:j].decode() for i, j in zip(b, b[1:])]

        self.assertEqual(textes("id"), ["w1", "w2", "w267210976", "sol", "mer"])
        self.assertEqual(textes("nom_ar"), ["", "", MONUMENTS["w267210976"][2], "", ""])
        genres = vues[table["properties"]["genre"]["values"]]
        self.assertEqual(list(corps[genres["byteOffset"]:genres["byteOffset"] + 5]), [1, 0, 2, 3, 4])

    def test_monuments_nommes_dans_les_trois_langues(self):
        for noms in MONUMENTS.values():
            self.assertEqual(len(noms), 3)
            self.assertTrue(all(noms))


if __name__ == "__main__":
    unittest.main()
