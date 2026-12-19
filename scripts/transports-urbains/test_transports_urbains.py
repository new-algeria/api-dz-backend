"""Tests du calcul des transports urbains (python -m unittest discover -s scripts/transports-urbains)."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import calculer  # noqa: E402

# Petit extrait : un tramway (deux sens, deux voies parallèles, route_master), un métro sans route_master (ref M1),
# un téléphérique, des voies de tram sans relation dans une autre wilaya, une gare SNTF (ignorée), une voie de dépôt.
EXTRAIT = """<?xml version='1.0' encoding='UTF-8'?>
<osm version="0.6" generator="test">
  <node id="1" version="1" lat="35.70" lon="-0.60"/>
  <node id="2" version="1" lat="35.70" lon="-0.59"/>
  <node id="3" version="1" lat="35.70" lon="-0.58"/>
  <node id="4" version="1" lat="35.7001" lon="-0.60"/>
  <node id="5" version="1" lat="35.7001" lon="-0.58"/>
  <node id="6" version="1" lat="35.70" lon="-0.60"><tag k="railway" v="tram_stop"/><tag k="name" v="Es Sénia"/></node>
  <node id="7" version="1" lat="35.7001" lon="-0.60"><tag k="railway" v="tram_stop"/><tag k="name" v="Es Senia"/></node>
  <node id="8" version="1" lat="35.70" lon="-0.58"><tag k="railway" v="tram_stop"/><tag k="name" v="Sidi Maarouf"/></node>
  <node id="10" version="1" lat="36.75" lon="3.05"/>
  <node id="11" version="1" lat="36.76" lon="3.05"/>
  <node id="12" version="1" lat="36.75" lon="3.05"><tag k="railway" v="station"/><tag k="station" v="subway"/><tag k="name" v="Tafourah - Grande Poste"/><tag k="name:ar" v="تافورة"/></node>
  <node id="13" version="1" lat="36.76" lon="3.05"><tag k="public_transport" v="station"/><tag k="subway" v="yes"/><tag k="name" v="Khelifa Boukhalfa"/></node>
  <node id="14" version="1" lat="36.77" lon="3.06"><tag k="railway" v="station"/><tag k="name" v="Agha"/></node>
  <node id="20" version="1" lat="34.88" lon="-1.31"><tag k="aerialway" v="station"/><tag k="name" v="Gare basse"/></node>
  <node id="21" version="1" lat="34.87" lon="-1.31"/>
  <node id="30" version="1" lat="36.19" lon="5.40"/>
  <node id="31" version="1" lat="36.19" lon="5.41"/>
  <node id="32" version="1" lat="36.191" lon="5.41"/>
  <way id="100" version="1"><nd ref="1"/><nd ref="2"/><nd ref="3"/><tag k="railway" v="tram"/></way>
  <way id="101" version="1"><nd ref="5"/><nd ref="4"/><tag k="railway" v="tram"/></way>
  <way id="102" version="1"><nd ref="10"/><nd ref="11"/><tag k="railway" v="subway"/></way>
  <way id="103" version="1"><nd ref="20"/><nd ref="21"/><tag k="aerialway" v="cable_car"/><tag k="name" v="Téléphérique de Tlemcen"/></way>
  <way id="104" version="1"><nd ref="30"/><nd ref="31"/><tag k="railway" v="tram"/></way>
  <way id="105" version="1"><nd ref="31"/><nd ref="32"/><tag k="railway" v="tram"/><tag k="service" v="yard"/></way>
  <relation id="200" version="1">
    <member type="node" ref="6" role="stop"/><member type="node" ref="8" role="stop"/><member type="way" ref="100" role=""/>
    <tag k="type" v="route"/><tag k="route" v="tram"/><tag k="name" v="Tramway d'Oran : Es Sénia → Sidi Maarouf"/><tag k="colour" v="#E30613"/>
  </relation>
  <relation id="201" version="1">
    <member type="node" ref="8" role="stop_entry_only"/><member type="node" ref="7" role="stop"/><member type="way" ref="101" role=""/>
    <tag k="type" v="route"/><tag k="route" v="tram"/><tag k="name" v="Tramway d'Oran : Sidi Maarouf → Es Sénia"/>
  </relation>
  <relation id="202" version="1">
    <member type="relation" ref="200" role=""/><member type="relation" ref="201" role=""/>
    <tag k="type" v="route_master"/><tag k="route_master" v="tram"/><tag k="name" v="Tramway d'Oran"/><tag k="operator" v="SETRAM"/>
  </relation>
  <relation id="203" version="1">
    <member type="node" ref="12" role="stop"/><member type="way" ref="102" role=""/>
    <tag k="type" v="route"/><tag k="route" v="subway"/><tag k="ref" v="1"/><tag k="name" v="Métro d'Alger Ligne 1 : Tafourah → El Harrach"/>
  </relation>
</osm>
"""

WILAYAS = {"31": ("Oran", "وهران"), "16": ("Alger", "الجزائر"), "13": ("Tlemcen", "تلمسان"), "19": ("Sétif", "سطيف")}


def localiser(lon, lat):
    """Wilaya d'après la longitude seulement, assez pour l'extrait."""
    code = "31" if -1 < lon < 0 else "16" if 2.5 < lon < 3.5 else "13" if lon < -1 else "19" if 5 < lon < 6 else None
    if code is None:
        return None
    return {"commune": f"Commune {code}", "wilaya": WILAYAS[code][0], "wilaya_ar": WILAYAS[code][1], "code_wilaya": code}


class TestOutils(unittest.TestCase):
    def test_nom_ligne(self):
        self.assertEqual(calculer.nom_ligne("Tramway d'Oran : Es Sénia → Sidi Maarouf"), "Tramway d'Oran")
        self.assertEqual(calculer.nom_ligne("Tramway de Sétif"), "Tramway de Sétif")
        self.assertIsNone(calculer.nom_ligne("Es Sénia => Sidi Maarouf"))
        self.assertIsNone(calculer.nom_ligne(None))

    def test_mode_station(self):
        self.assertEqual(calculer.mode_station({"railway": "tram_stop"}), "tramway")
        self.assertEqual(calculer.mode_station({"railway": "station", "station": "subway"}), "metro")
        self.assertEqual(calculer.mode_station({"public_transport": "station", "tram": "yes"}), "tramway")
        self.assertEqual(calculer.mode_station({"aerialway": "station"}), "telepherique")
        self.assertIsNone(calculer.mode_station({"railway": "station"}))  # gare SNTF
        self.assertIsNone(calculer.mode_station({"railway": "subway_entrance"}))

    def test_norm(self):
        self.assertEqual(calculer.norm("Es Sénia"), calculer.norm("ES SENIA"))


class TestExtrait(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dossier = tempfile.TemporaryDirectory()
        chemin = Path(cls.dossier.name) / "extrait.osm"
        chemin.write_text(EXTRAIT, encoding="utf-8")
        cls.rel = calculer.lire_relations(chemin)
        cls.obj, _ = calculer.lire_objets(chemin, cls.rel)
        cls.lignes = calculer.lignes(cls.rel, cls.obj, localiser)
        cls.stations = calculer.stations(cls.obj, localiser)
        cls.rapport = calculer.publier([dict(l) for l in cls.lignes], cls.stations, None, Path(cls.dossier.name) / "sortie")

    @classmethod
    def tearDownClass(cls):
        cls.dossier.cleanup()

    def ligne(self, nom):
        return next(l for l in self.lignes if l["nom"] == nom)

    def test_relations(self):
        self.assertEqual(set(self.rel.routes), {200, 201, 203})
        self.assertEqual(self.rel.master_de[200]["nom"], "Tramway d'Oran")

    def test_tramway_un_seul_sens(self):
        tram = self.ligne("Tramway d'Oran")
        # Deux sens sur deux voies : longueur du plus long parcours (0,02° à 35,7° N ≈ 1,81 km), pas la somme.
        self.assertAlmostEqual(tram["longueur_km"], 1.8, places=1)
        self.assertEqual(tram["nb_stations"], 2)  # « Es Sénia » et « Es Senia » : un seul arrêt
        self.assertEqual(tram["exploitant"], "SETRAM")
        self.assertEqual(tram["couleur"], "#E30613")
        self.assertEqual(tram["code_wilaya"], "31")
        self.assertEqual(tram["osm"], "relation/202")
        self.assertTrue(tram["resume"].startswith("Tramway · 1,8 km · 2 stations"))
        self.assertEqual(list(tram)[:4], ["nom", "resume", "nom_ar", "resume_ar"])

    def test_metro_et_telepherique(self):
        metro = self.ligne("Métro d'Alger Ligne 1")
        self.assertEqual((metro["mode"], metro["code_wilaya"], metro["nb_stations"]), ("Métro", "16", 1))
        tele = self.ligne("Téléphérique de Tlemcen")
        self.assertEqual((tele["mode"], tele["code_wilaya"], tele["nb_stations"]), ("Téléphérique", "13", 2))

    def test_trace_seul(self):
        setif = self.ligne("Tramway de Sétif")
        self.assertFalse(setif["ligne_nommee"])
        self.assertAlmostEqual(setif["longueur_km"], 0.9, places=1)  # voie de dépôt (service=yard) exclue
        self.assertEqual(len(self.lignes), 4)

    def test_stations(self):
        noms = [(s["mode"], s["nom"]) for s in self.stations]
        self.assertIn(("Métro", "Tafourah - Grande Poste"), noms)
        self.assertIn(("Métro", "Khelifa Boukhalfa"), noms)
        self.assertNotIn("Agha", [n for _, n in noms])
        self.assertEqual(sum(1 for m, _ in noms if m == "Tramway"), 2)
        self.assertEqual(len(self.stations), 5)

    def test_fichiers(self):
        sortie = Path(self.dossier.name) / "sortie"
        lignes = json.loads((sortie / "lignes.geojson").read_text(encoding="utf-8"))["features"]
        self.assertEqual(lignes[0]["geometry"]["type"], "MultiLineString")
        self.assertNotIn("_traces", lignes[0]["properties"])
        wilayas = json.loads((sortie / "transports-wilayas.json").read_text(encoding="utf-8"))
        oran = next(w for w in wilayas if w["code_wilaya"] == "31")
        self.assertEqual((oran["lignes_tramway"], oran["stations"]), (1, 2))
        self.assertEqual(self.rapport["lignes_par_mode"], {"metro": 1, "tramway": 2, "telepherique": 1})
        self.assertEqual(self.rapport["nb_lignes_sans_relation"], 1)
        self.assertEqual(self.rapport["nb_lignes"]["stations"], 5)


if __name__ == "__main__":
    unittest.main()
