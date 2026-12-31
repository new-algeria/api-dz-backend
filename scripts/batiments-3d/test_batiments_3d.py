"""Tests du pipeline des bâtiments 3D, sans téléchargement : agglomération, hauteurs, identifiants et modèle 3D."""
import hashlib
import io
import json
import struct
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely
from PIL import Image
from shapely.geometry import LineString, Polygon, box

import calculer
import collecter
import formats
import hauteurs
import maquette
import sol
import tuiles
from hauteurs import statistiques_par_batiment, statistiques_pixels


def carres(origine, colonnes, lignes, pas, cote=10):
    x0, y0 = origine
    return [box(x0 + i * pas, y0 + j * pas, x0 + i * pas + cote, y0 + j * pas + cote) for i in range(colonnes) for j in range(lignes)]


class TestStatistiques(unittest.TestCase):
    def test_mediane_et_dispersion(self):
        resultat = statistiques_pixels(np.array([[10.0, 12.0], [14.0, 0.0]]))
        self.assertEqual((resultat["hauteur_m"], resultat["hauteur_p90_m"], resultat["nb_pixels"]), (12.0, 13.6, 3))

    def test_ignore_les_pixels_sans_valeur(self):
        valeurs = np.ma.array([0.0, np.nan, 8.0, 10.0], mask=[False, False, False, True])
        self.assertEqual(statistiques_pixels(valeurs)["hauteur_m"], 8.0)

    def test_filtre_la_presence(self):
        resultat = statistiques_pixels(np.array([10.0, 20.0]), np.array([0.9, 0.2]), 0.5)
        self.assertEqual((resultat["hauteur_m"], resultat["nb_pixels"]), (10.0, 1))

    def test_aucun_pixel_ne_devient_jamais_zero(self):
        self.assertIsNone(statistiques_pixels(np.array([0.0, np.nan, -1.0]))["hauteur_m"])

    def test_le_calcul_groupe_donne_les_memes_resultats(self):
        alea = np.random.default_rng(3)
        numeros = alea.integers(0, 30, (60, 60))
        hauteur = alea.gamma(3, 3, (60, 60)).astype("float32")
        hauteur[alea.random((60, 60)) < 0.1] = np.nan
        presence = alea.random((60, 60)).astype("float32")
        groupe = statistiques_par_batiment(numeros, hauteur, presence)
        for numero in range(1, 30):
            seul = statistiques_pixels(hauteur[numeros == numero], presence[numeros == numero])
            for colonne in hauteurs.COLONNES:
                self.assertAlmostEqual(groupe.loc[numero, colonne], seul[colonne], places=1)
        self.assertNotIn(0, groupe.index)

    def test_grille_vide(self):
        self.assertEqual(len(statistiques_par_batiment(np.zeros((3, 3), int), np.ones((3, 3)), np.ones((3, 3)))), 0)


class TestIdentifiants(unittest.TestCase):
    def test_ne_dependent_pas_de_l_ordre_de_lecture(self):
        t = pd.DataFrame({"code": ["B", "A", "A"], "lat": [1.0, 3.0, 2.0], "lon": [0.0, 0.0, 0.0]})
        self.assertEqual(collecter.identifiants(t.code, t.lat, t.lon).tolist(), ["B", "A-2", "A"])
        m = t.iloc[[2, 0, 1]]
        self.assertEqual(collecter.identifiants(m.code, m.lat, m.lon).loc[[0, 1, 2]].tolist(), ["B", "A-2", "A"])


class TestTuilesSource(unittest.TestCase):
    def test_cellules_s2_de_chaque_ville(self):
        attendus = {"alger": "129", "oran": "0d7", "constantine": "12f", "bejaia": "129"}
        self.assertEqual(set(attendus), set(collecter.VILLES))
        self.assertEqual(set(attendus), set(maquette.CENTRES))
        for code, jeton in attendus.items():
            v = collecter.VILLES[code]
            self.assertIn(jeton, collecter.jetons_s2(v.lon - 0.1, v.lat - 0.1, v.lon + 0.1, v.lat + 0.1, 4))

    def test_fuseau_utm(self):
        self.assertEqual([collecter.VILLES[c].epsg for c in ("alger", "oran", "constantine", "bejaia")], [32631, 32630, 32632, 32631])

    def test_manifeste(self):
        source = {"uris": ["8fc_2023/t.tif"], "affineTransform": {"scaleX": 0.5, "scaleY": -0.5, "translateX": 1000, "translateY": 5000}, "dimensions": {"width": 200, "height": 400}}
        manifeste = {"uriPrefix": "gs://seau/v1/geotiffs/12", "tilesets": [{"crs": "EPSG:32631", "sources": [source]}, {"crs": "EPSG:32632", "sources": [source]}]}
        (tuile,) = hauteurs.tuiles_du_manifeste(manifeste, 32631)
        self.assertEqual(tuile.url, "https://storage.googleapis.com/seau/v1/geotiffs/128fc_2023/t.tif")
        self.assertEqual((tuile.ouest, tuile.sud, tuile.est, tuile.nord), (1000, 4800, 1100, 5000))
        self.assertTrue(tuile.touche(1050, 4900, 2000, 6000))
        self.assertFalse(tuile.touche(1100, 4800, 2000, 5000))


class TestAgglomeration(unittest.TestCase):
    def setUp(self):
        modifie = mock.patch.object(collecter, "SATELLITE_BATIMENTS_MIN", 150)
        modifie.start()
        self.addCleanup(modifie.stop)

    def delimiter(self, *groupes):
        # Deux bâtiments très éloignés écartent les bords du cadre de recherche.
        geometries = [g for groupe in groupes for g in groupe] + [box(-9000, -9000, -8990, -8990), box(9000, 9000, 9010, 9010)]
        t = gpd.GeoDataFrame({"n": range(len(geometries))}, geometry=geometries, crs=32631)
        return collecter.delimiter(t, (300, 300))

    def test_regle_des_200_metres(self):
        ville = carres((0, 0), 20, 20, 30)  # de 0 à 580 m
        proche = carres((750, 0), 5, 5, 30)  # 170 m plus loin : même ensemble
        separe = carres((0, 900), 5, 5, 30)  # 320 m plus loin, trop petit pour un satellite
        r = self.delimiter(ville, proche, separe)
        self.assertEqual(len(r.empreintes), 425)
        self.assertEqual(set(r.empreintes.zone), {"principale"})

    def test_villes_satellites(self):
        r = self.delimiter(carres((0, 0), 20, 20, 30), carres((1200, 0), 15, 15, 30), carres((0, 4000), 15, 15, 30))
        self.assertEqual(r.empreintes.zone.value_counts().to_dict(), {"principale": 400, "satellite": 225})

    def test_le_calcul_par_bandes_est_exact(self):
        cible = np.random.default_rng(5).random((400, 300)) < 0.0005
        attendu = collecter.ndimage.distance_transform_edt(~cible) * collecter.PAS_M <= 200
        with mock.patch.object(collecter, "LIGNES_PAR_BANDE", 37):
            np.testing.assert_array_equal(collecter.a_moins_de(cible, 200), attendu)

    def test_contour_a_200_metres(self):
        r = self.delimiter(carres((0, 0), 20, 20, 30))
        ouest, sud, est, nord = r.contours.total_bounds
        for valeur, attendu in ((ouest, -200), (sud, -200), (est, 780), (nord, 780)):
            self.assertAlmostEqual(valeur, attendu, delta=25)

    def test_refuse_un_cadre_trop_petit(self):
        t = gpd.GeoDataFrame(geometry=carres((0, 0), 20, 20, 30), crs=32631)
        with self.assertRaisesRegex(ValueError, "bord du cadre"):
            collecter.delimiter(t, (300, 300))


class TestModele3D(unittest.TestCase):
    def test_volume_ferme_et_tourne_vers_l_exterieur(self):
        carre = np.array([[0, 0, 0], [10, 0, 0], [10, 6, 0], [0, 6, 0]], float)
        p, teintes, k = tuiles.volume([carre], 4)
        a, b, c = (p[k.reshape(-1, 3)[:, i]] for i in range(3))
        # Volume signé des faces (façades et toit ; le fond est à z = 0 et ne compte pas) : positif si tout regarde dehors.
        self.assertAlmostEqual(float((a * np.cross(b, c)).sum() / 6), 240)
        self.assertEqual(teintes.max(), 255)

    def test_cour_interieure(self):
        dehors = np.array([[0, 0, 0], [30, 0, 0], [30, 30, 0], [0, 30, 0]], float)
        cour = np.array([[10, 10, 0], [10, 20, 0], [20, 20, 0], [20, 10, 0]], float)
        p, _, k = tuiles.volume([dehors, cour], 5)
        a, b, c = (p[k.reshape(-1, 3)[:, i]] for i in range(3))
        self.assertAlmostEqual(float((a * np.cross(b, c)).sum() / 6), 800 * 5)

    def construire(self, dossier):
        alea = np.random.default_rng(1)
        geometries = [box(x, y, x + 12, y + 9) for x, y in zip(500_000 + alea.uniform(0, 7000, 3000), 4_070_000 + alea.uniform(0, 5000, 3000))]
        geometries[0] = Polygon(box(500_000, 4_070_000, 500_060, 4_070_060).exterior, [box(500_020, 4_070_020, 500_040, 4_070_040).exterior])
        h = alea.uniform(3, 30, 3000)
        h[5] = np.nan
        t = gpd.GeoDataFrame({"id_batiment": [f"B{i}" for i in range(3000)], "hauteur_m": h}, geometry=geometries, crs=32631)
        t["surface_m2"] = t.area
        chemin = Path(dossier) / "essai.3tz"
        return tuiles.construire(t, chemin, "essai"), chemin

    def test_archive_complete_et_reproductible(self):
        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            resume, chemin = self.construire(a)
            self.assertEqual(chemin.read_bytes(), self.construire(b)[1].read_bytes())
            archive = zipfile.ZipFile(chemin)
            tileset = json.loads(archive.read("tileset.json"))
            uris, vus = [], []

            def parcourir(noeud):
                if "content" in noeud:
                    uris.append(noeud["content"]["uri"])
                for enfant in noeud.get("children", []):
                    self.assertLess(enfant["geometricError"], noeud["geometricError"])
                    parcourir(enfant)

            parcourir(tileset["root"])
            self.assertEqual(sorted(uris), sorted(n for n in archive.namelist() if n.endswith(".glb")))
            self.assertEqual(resume["tuiles"], len(uris))
            for uri in uris:
                glb = archive.read(uri)
                self.assertEqual(struct.unpack("<4sII", glb[:12]), (b"glTF", 2, len(glb)))
                scene = json.loads(glb[20:20 + struct.unpack("<I", glb[12:16])[0]])
                donnees = glb[28 + struct.unpack("<I", glb[12:16])[0]:]
                vue = scene["bufferViews"][4]
                vus += donnees[vue["byteOffset"]:vue["byteOffset"] + vue["byteLength"]].decode().split("B")[1:]
            self.assertEqual(sorted(map(int, vus)), list(range(3000)))  # chaque bâtiment une seule fois

    def test_index_3tz(self):
        with tempfile.TemporaryDirectory() as dossier:
            archive = zipfile.ZipFile(self.construire(dossier)[1])
            self.assertEqual(archive.namelist()[-1], "@3dtilesIndex1@")
            index = archive.read("@3dtilesIndex1@")
            entrees = [struct.unpack("<QQQ", index[i:i + 24]) for i in range(0, len(index), 24)]
            self.assertEqual(entrees, sorted(entrees))
            positions = {(bas, haut): position for bas, haut, position in entrees}
            for info in archive.infolist()[:-1]:
                self.assertEqual(positions[struct.unpack("<QQ", hashlib.md5(info.filename.encode()).digest())], info.header_offset)

    def test_repere_local(self):
        m = tuiles.repere_local(3.06, 36.75)
        np.testing.assert_allclose(m[:3, :3] @ m[:3, :3].T, np.eye(3), atol=1e-12)
        np.testing.assert_allclose(m[:3, 3], tuiles.geocentrique(np.array([3.06]), np.array([36.75]))[0])


    def test_facades_et_couleurs(self):
        carre = np.array([[0, 0, 0], [10, 0, 0], [10, 2, 0], [0, 2, 0]], float)
        r = tuiles.facades([carre], 16)
        self.assertEqual(len(r), len(tuiles.volume([carre], 16)[0]))
        # 10 m : trois travées, cinq étages ; 2 m : mur sans fenêtre ; toit : (0, 0).
        self.assertEqual(r[:4].tolist(), [[0, 0], [3, 0], [3, 5], [0, 5]])
        self.assertEqual(r[4:8].tolist(), [[0, 0], [0, 0], [0, 5], [0, 5]])
        self.assertFalse(r[16:].any())
        self.assertFalse(tuiles.facades([carre], 0)[:, 0].any())  # hauteur inconnue : aucune fenêtre

        p, t, k = tuiles.volume([carre], 16)
        commun = (p, t, k, np.zeros(len(p)), np.array([16.0]), np.array([20.0]), ["A"])
        glb = tuiles.ecrire_glb(*commun, couleurs=np.array([[200, 120, 90]]), reperes=r)
        taille = struct.unpack("<I", glb[12:16])[0]
        scene, donnees = json.loads(glb[20:20 + taille]), glb[28 + taille:]
        self.assertEqual(scene["accessors"][scene["meshes"][0]["primitives"][0]["attributes"]["_FACADE"]]["type"], "VEC4")
        vue = scene["bufferViews"][scene["extensions"]["EXT_structural_metadata"]["propertyTables"][0]["properties"]["toit"]["values"]]
        self.assertEqual(list(donnees[vue["byteOffset"]:vue["byteOffset"] + vue["byteLength"]]), [200, 120, 90])
        # Sans couleurs (la Casbah), le fichier ne porte rien de plus.
        self.assertNotIn(b"_FACADE", tuiles.ecrire_glb(*commun))


class TestSol(unittest.TestCase):
    def image(self, valeurs):
        return sol.ImageVille(np.asarray(valeurs, "float32"), 0.0, 0.0, 2 * sol.DEMI_MONDE / 2**sol.Z_FIN / 256)

    def test_teinte_et_couleur_des_toits(self):
        rouge = np.moveaxis(np.full((8, 8, 3), [2400, 1500, 1100]), -1, 0)
        image = self.image(rouge)
        t = gpd.GeoDataFrame({"surface_m2": [80.0, 5000.0]}, geometry=[box(5, -15, 15, -5), box(20, -30, 30, -20)], crs=3857)
        c = sol.couleurs_toits(t, image)
        self.assertEqual((c.dtype, c.shape), (np.dtype("u1"), (2, 3)))
        self.assertTrue((c[:, 0] > c[:, 1]).all() and (c[:, 1] > c[:, 2]).all())
        self.assertGreater(c[0].sum(), c[1].sum())  # la petite maison est éclaircie
        self.assertTrue((sol.teinte(np.array([[0, 0, 0], [20_000, 20_000, 20_000]])) == [[0, 0, 0], [1, 1, 1]]).all())

    def test_image_avec_son_bord(self):
        n = 256 * 2**(sol.Z_FIN - sol.Z_LARGE)
        moitie = 2 ** (sol.Z_FIN - 1)
        image = self.image(np.random.default_rng(1).uniform(500, 3000, (3, n, n)))
        for z, x, taille in ((sol.Z_FIN, moitie, 258), (sol.Z_LARGE, moitie // 4, 514)):
            self.assertEqual(Image.open(io.BytesIO(image.tuile(z, x, x))).size, (taille, taille))

    def test_traces_en_ecarts_dans_le_bon_sens(self):
        cote = 2 * sol.DEMI_MONDE / 2**sol.Z_FIN
        x, y = 8423, 6391
        ouest, nord = x * cote - sol.DEMI_MONDE, sol.DEMI_MONDE - y * cote
        point = lambda a, b: (ouest + a * cote / 4096, nord - b * cote / 4096)  # noqa: E731
        parc = Polygon([point(*p) for p in ((100, 100), (900, 100), (900, 900), (100, 900))], [[point(*p) for p in ((300, 300), (300, 600), (600, 600), (600, 300))]])
        rue = LineString([point(-3000, 2000), point(2000, 2000), point(2000, 6000)])
        ranger = lambda formes: {nom: (shapely.STRtree(f), f) for nom, f in formes.items()}  # noqa: E731
        vide = np.array([], object)
        surfaces = ranger({nom: np.array([parc], object) if nom == "parc" else vide for nom in sol.SURFACES})
        lignes = ranger({nom: np.array([rue], object) if nom == "rue" else vide for nom in sol.LIGNES})
        t = sol.tracer(surfaces, lignes, np.array([point(50, 60), point(9000, 0)]), sol.Z_FIN, x, y)
        self.assertEqual(t["a"], [50, 60])
        (genre, dehors, trou), = t["s"]
        self.assertEqual(sol.SURFACES[genre], "parc")

        def aire(ecarts):
            p = np.cumsum(np.array(ecarts).reshape(-1, 2), 0)
            return float((p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]).sum() / 2)

        self.assertAlmostEqual(abs(aire(dehors)), 640_000, delta=3000)
        self.assertLess(aire(dehors) * aire(trou), 0)  # sens opposés
        (genre, points), = t["l"]
        self.assertEqual(sol.LIGNES[genre], "rue")
        self.assertEqual(np.cumsum(np.array(points).reshape(-1, 2), 0).tolist(), [[-64, 2000], [2000, 2000], [2000, 4160]])
        self.assertEqual(sol.tracer(surfaces, lignes, np.empty((0, 2)), sol.Z_LARGE, x // 4, y // 4)["l"], [])  # pas de petite rue de loin

    def test_genres_de_voies(self):
        voie = lambda classe, type_="road", marques=(): {"subtype": type_, "class": classe, "road_flags": [{"values": list(marques)}]}  # noqa: E731
        self.assertEqual([sol.genre_voie(v) for v in (voie("primary"), voie("residential"), voie("primary", marques=["is_tunnel"]), voie("standard_gauge", "rail"), voie("subway", "rail"), voie(None, "water"))],
                         ["principale", "rue", None, "rail", None, None])
        self.assertEqual(sol.genre_voie({"subtype": "road", "class": "steps", "road_flags": None}), "escalier")
        self.assertTrue(set(sol._VOIES.values()) | {"rail"} == set(sol.LIGNES) and sol.LARGE < set(sol.LIGNES))

    def test_une_image_par_ville(self):
        self.assertEqual(set(sol.SCENES), set(collecter.VILLES))
        for scenes in sol.SCENES.values():
            self.assertEqual({s.split("_")[2][:4] for s in scenes}, {str(sol.ANNEE_IMAGES)})


class TestMaquette(unittest.TestCase):
    def lire(self, chemin):
        glb = chemin.read_bytes()
        self.assertEqual(struct.unpack("<4sII", glb[:12]), (b"glTF", 2, len(glb)))
        taille = struct.unpack("<I", glb[12:16])[0]
        scene, donnees = json.loads(glb[20:20 + taille]), glb[28 + taille:]

        def tableau(numero, type_, largeur):
            acces = scene["accessors"][numero]
            vue = scene["bufferViews"][acces["bufferView"]]
            return np.frombuffer(donnees, type_, acces["count"] * largeur, vue["byteOffset"]).reshape(-1, largeur)

        objets = {}
        for maillage in scene["meshes"]:
            primitive = maillage["primitives"][0]
            objets[maillage["name"]] = tableau(primitive["attributes"]["POSITION"], "<f4", 3), tableau(primitive["indices"], "<u4", 1).reshape(-1, 3)
        return scene, objets

    def volume_ferme(self, p, t):
        """Volume du solide ; chaque arête doit servir une fois dans chaque sens, sinon il est troué."""
        aretes = [tuple(a) for a in np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]).tolist()]
        self.assertEqual(len(set(aretes)), len(aretes))
        self.assertEqual({(b, a) for a, b in aretes}, set(aretes))
        a, b, c = (p[t[:, i]].astype(float) for i in range(3))
        return float((a * np.cross(b, c)).sum() / 6)

    def test_solide_ferme_avec_cour(self):
        dehors, cour = np.array([[0, 0], [30, 0], [30, 30], [0, 30]], float), np.array([[10, 10], [10, 20], [20, 20], [20, 10]], float)
        self.assertAlmostEqual(self.volume_ferme(*maquette.solide([dehors, cour], 5)), 800 * 5)

    def test_centre_en_metres_au_nord_et_range_par_hauteur(self):
        lon, lat = maquette.CENTRES["oran"]
        repere = f"+proj=tmerc +lat_0={lat} +lon_0={lon} +k=1 +ellps=WGS84 +units=m"
        formes = [box(-10, 1000, 10, 1010), box(500, 0, 520, 20), box(-1999, -1999, -1990, -1990), box(2500, 0, 2510, 10)]
        t = gpd.GeoDataFrame({"id_batiment": list("abcd"), "hauteur_m": [7.0, 40.0, np.nan, 10.0]}, geometry=formes, crs=repere).to_crs(32630)
        with tempfile.TemporaryDirectory() as dossier:
            chemin = Path(dossier) / "centre.glb"
            self.assertEqual(maquette.construire(t, "oran", "Oran", 2023, chemin, "Crédit"), {"batiments": 3, "octets": max(chemin.with_suffix(s).stat().st_size for s in (".glb", ".obj", ".stl"))})
            obj, stl = chemin.with_suffix(".obj").read_text("ascii"), chemin.with_suffix(".stl").read_bytes()
            scene, objets = self.lire(chemin)
            premier = chemin.read_bytes()
            maquette.construire(t.iloc[::-1], "oran", "Oran", 2023, chemin, "Crédit")
            self.assertEqual(chemin.read_bytes(), premier)  # reproductible
        self.assertNotIn("extensionsRequired", scene)
        self.assertEqual(scene["asset"]["copyright"], "Crédit")
        self.assertIn("jamais mesurées", scene["scenes"][0]["extras"]["a_savoir"])
        # 7 m : classe « 7 à 13 m », comme la légende du site (un seuil appartient à la classe du dessus).
        self.assertEqual(list(objets), ["Bâtiments, hauteur inconnue", "Bâtiments, 7 à 13 m", "Bâtiments, 31 m et plus"])
        nord, triangles = objets["Bâtiments, 7 à 13 m"]
        np.testing.assert_allclose([nord.min(0), nord.max(0)], [[-10, 0, -1010], [10, 7, -1000]], atol=0.05)
        self.assertAlmostEqual(self.volume_ferme(nord, triangles), 20 * 10 * 7, delta=3)
        self.assertAlmostEqual(float(objets["Bâtiments, hauteur inconnue"][0][:, 1].max()), tuiles.HAUTEUR_INCONNUE_M)

        # OBJ : mêmes objets, mêmes points et mêmes triangles que le GLB, avec la couleur de chaque classe.
        lignes = [ligne.split() for ligne in obj.splitlines()]
        self.assertEqual([m[1] for m in lignes if m[0] == "o"], ["Batiments_hauteur_inconnue", "Batiments_7_a_13_m", "Batiments_31_m_et_plus"])
        points = np.array([m[1:] for m in lignes if m[0] == "v"], float)
        faces = np.array([m[1:] for m in lignes if m[0] == "f"], int) - 1
        np.testing.assert_allclose(points[:, :3], np.concatenate([p for p, _ in objets.values()]), atol=0.006)
        self.assertEqual(len(np.unique(points[:, 3:], axis=0)), 3)
        self.assertAlmostEqual(self.volume_ferme(points[:, :3], faces), sum(self.volume_ferme(*o) for o in objets.values()), delta=60)

        # STL : des millimètres à l'échelle, posé sur 0, la plaque sous tous les bâtiments.
        faces, nombre = self.lire_stl(stl)
        self.assertEqual(nombre, sum(len(o[1]) for o in objets.values()) + 12)
        dimensions = faces.reshape(-1, 3).max(0) - faces.reshape(-1, 3).min(0)
        np.testing.assert_allclose(dimensions, [2519 / 20, 3009 / 20, formats.SOCLE_MM + 40 / 20], atol=0.05)
        self.assertEqual(faces[:, :, 2].min(), 0)
        self.assertGreater(self.volume(faces), 0)

    def lire_stl(self, stl):
        self.assertFalse(stl.startswith(b"solid"))
        nombre = int(np.frombuffer(stl, "<u4", 1, 80)[0])
        self.assertEqual(len(stl), 84 + 50 * nombre)
        return np.frombuffer(stl, np.dtype([("n", "<f4", 3), ("p", "<f4", (3, 3)), ("a", "<u2")]), offset=84)["p"].astype(float), nombre

    def volume(self, faces):
        return float((faces[:, 0] * np.cross(faces[:, 1], faces[:, 2])).sum() / 6)

    def test_plaque_du_stl_fermee_et_sans_plaque_quand_le_relief_suffit(self):
        self.assertAlmostEqual(self.volume_ferme(*formats._pave(np.zeros(3), np.array([4.0, 3.0, 2.0]))), 24)
        p, t = maquette.solide([np.array([[0, 0], [30, 0], [30, 30], [0, 30]], float)], 6)
        faces, nombre = self.lire_stl(formats.ecrire_stl([("a", "#FFFFFF", p + [0, 0, -14], t)], 6_000, "Casbah é", socle=False))
        self.assertEqual((nombre, faces[:, :, 2].min()), (len(t), 0))
        self.assertAlmostEqual(self.volume(faces), 30 * 30 * 6 / 6**3, places=3)


class TestSortie(unittest.TestCase):
    def test_un_modele_par_ville_et_rien_d_autre(self):
        def fausse_ville(code, cache):
            t = gpd.GeoDataFrame({"id_batiment": [f"B{i}" for i in range(400)]}, geometry=carres((505_000, 4_069_000), 20, 20, 30), crs=32631)
            t["area_in_meters"] = t.area.astype("float32")
            contours = gpd.GeoDataFrame({"zone": ["principale", "satellite"], "nom": ["Alger", "Meftah"]}, geometry=[box(0, 0, 2000, 1000), box(3000, 0, 4000, 1000)], crs=32631)
            return collecter.Agglomeration(t, contours)

        def fausses_hauteurs(t, annee, cache):
            return t.assign(hauteur_m=[None] + [10.0] * 398 + [20.0])

        with tempfile.TemporaryDirectory() as dossier, mock.patch.object(calculer, "collecter", fausse_ville), mock.patch.object(calculer, "enrichir", fausses_hauteurs), \
                mock.patch.object(sol, "preparer", lambda code, t: None), mock.patch.object(sol, "couleurs_toits", lambda t, image: np.full((len(t), 3), 200, "u1")), \
                mock.patch.object(sol, "ecrire_sol", lambda code, t, image, cache, archive: archive.ajouter("sol.json", b"{}") or {"tuiles": 111}):
            sortie = Path(dossier)
            rapport = calculer.calculer(["alger", "oran"], 2023, sortie, sortie)
            self.assertEqual(sorted(f.name for f in sortie.iterdir()), ["centre-alger.glb", "centre-alger.obj", "centre-alger.stl", "centre-oran.glb", "centre-oran.obj", "centre-oran.stl", "modele-3d-alger.3tz", "modele-3d-oran.3tz", "rapport.json"])
            self.assertEqual((rapport["batiments"], rapport["nb_lignes"]), (800, {}))
            self.assertEqual(rapport["villes"][0]["satellites"], ["Meftah"])
            self.assertGreater(rapport["villes"][0]["centre_batiments"], 0)
            self.assertEqual((rapport["villes"][0]["tuiles_sol"], rapport["annee_couleurs"]), (111, sol.ANNEE_IMAGES))
            self.assertIn("sol.json", zipfile.ZipFile(sortie / "modele-3d-alger.3tz").namelist())
            self.assertEqual((rapport["villes"][0]["immeubles_19m_et_plus"], rapport["villes"][0]["surface_km2"]), (1, 3.0))
            calculer.calculer(["alger"], 2023, sortie, sortie, controle=True)
            self.assertEqual(len(gpd.read_parquet(sortie / "controle-alger.parquet")), 400)


if __name__ == "__main__":
    unittest.main()
