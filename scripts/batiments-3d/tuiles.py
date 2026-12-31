"""Modèles 3D au format 3D Tiles 1.1 (OGC), un fichier `.3tz` par ville.

Chaque bâtiment est son empreinte au sol élevée à sa hauteur estimée : un volume simplifié (toit plat, façades
droites), pas une maquette d'architecture. Le sol est plat : le relief n'est pas représenté.

Découpage : des carreaux de 4 km ; chaque tuile garde les plus gros bâtiments de son carreau et passe les autres à
ses quatre quarts (raffinement ADD). De loin on voit les grands volumes, de près tout le bâti, et aucun bâtiment n'est
envoyé deux fois.

Le `.3tz` est un zip standard avec un index (3TZ 1.3) : un seul fichier à publier, que l'API lit par morceaux.
"""
from __future__ import annotations

import hashlib
import json
import struct
import zipfile
from pathlib import Path
from typing import Callable

import geopandas as gpd
import mapbox_earcut
import meshoptimizer
import numpy as np
import shapely
from pyproj import Transformer

CARREAU_M = 4_000
BATIMENTS_PAR_TUILE = 1_200
NIVEAUX_MAX = 5
HAUTEUR_INCONNUE_M = 3.0
"""Volume bas d'un bâtiment sans hauteur ; sa propriété `hauteur` vaut 0, et la visionneuse le montre en gris."""
PRECISION_M = 0.1
"""Pas des positions : les empreintes viennent d'images de 50 cm, plus fin alourdirait les fichiers pour rien."""
LUMIERE = np.array([-np.sqrt(0.5), np.sqrt(0.5)])
"""Éclairage dessiné dans le modèle, depuis le nord-ouest comme sur les cartes : la couleur d'un toit est exactement
celle de la légende, à toute heure, et le fichier n'a pas besoin de normales."""
OMBRE_PIED = 0.72
"""Bas des façades un peu plus sombre que le haut : on lit mieux les volumes serrés."""

FACADE_MIN_M, TRAVEE_M = 2.5, 3.2
"""Fenêtres dessinées par le site : rien sur un pan de mur plus étroit, puis une tous les 3,2 m environ."""

A, E2 = 6378137.0, 0.0066943799901413165


def repere_local(lon: float, lat: float) -> np.ndarray:
    """Matrice 4 × 4 (est, nord, haut) → coordonnées géocentriques WGS 84."""
    l, p = np.radians(lon), np.radians(lat)
    n = A / np.sqrt(1 - E2 * np.sin(p) ** 2)
    m = np.eye(4)
    m[:3, 0] = -np.sin(l), np.cos(l), 0
    m[:3, 1] = -np.sin(p) * np.cos(l), -np.sin(p) * np.sin(l), np.cos(p)
    m[:3, 2] = np.cos(p) * np.cos(l), np.cos(p) * np.sin(l), np.sin(p)
    m[:3, 3] = n * np.cos(p) * np.cos(l), n * np.cos(p) * np.sin(l), n * (1 - E2) * np.sin(p)
    return m


def geocentrique(lon: np.ndarray, lat: np.ndarray) -> np.ndarray:
    l, p = np.radians(lon), np.radians(lat)
    n = A / np.sqrt(1 - E2 * np.sin(p) ** 2)
    return np.stack([n * np.cos(p) * np.cos(l), n * np.cos(p) * np.sin(l), n * (1 - E2) * np.sin(p)], 1)


def trianguler(anneaux: list[np.ndarray]) -> np.ndarray:
    """Triangles d'une surface plane (cours comprises), tournés vers le haut ; indices dans les anneaux mis bout à bout."""
    sommets = np.concatenate(anneaux)
    fins = np.cumsum([len(a) for a in anneaux]).astype("uint32")
    triangles = mapbox_earcut.triangulate_float64(sommets[:, :2], fins).astype("int64").reshape(-1, 3)
    a, b, c = (sommets[triangles[:, i], :2] for i in range(3))
    envers = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]) < 0
    triangles[envers] = triangles[envers][:, ::-1]
    return triangles


def volume(anneaux: list[np.ndarray], hauteur: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Façades et toit d'un bâtiment. Anneaux (n, 3) sans point répété, extérieur d'abord dans le sens direct.

    Renvoie positions (est, nord, haut), teinte (0 à 255) et indices des triangles.
    """
    positions, teintes, indices = [], [], []
    base = 0
    for anneau in anneaux:
        suivant = np.roll(anneau, -1, 0)
        cote = suivant[:, :2] - anneau[:, :2]
        longueur = np.maximum(np.hypot(*cote.T), 1e-6)
        dehors = np.stack([cote[:, 1] / longueur, -cote[:, 0] / longueur], 1)
        teinte = 255 * (0.74 + 0.18 * (dehors @ LUMIERE))
        haut = np.array([0, 0, hauteur])
        quads = np.stack([anneau, suivant, suivant + haut, anneau + haut], 1).reshape(-1, 3)
        positions.append(quads)
        teintes.append((teinte[:, None] * [OMBRE_PIED, OMBRE_PIED, 1, 1]).ravel())
        depart = base + 4 * np.arange(len(anneau))[:, None]
        indices.append((depart + np.array([0, 1, 2, 0, 2, 3])).ravel())
        base += 4 * len(anneau)
    sommets = np.concatenate(anneaux)
    toit = trianguler(anneaux)
    positions.append(sommets + np.array([0, 0, hauteur]))
    teintes.append(np.full(len(sommets), 255))
    indices.append((base + toit).ravel())
    return np.concatenate(positions), np.concatenate(teintes), np.concatenate(indices)


def facades(anneaux: list[np.ndarray], hauteur: float) -> np.ndarray:
    """Repère de chaque façade, dans l'ordre des sommets de `volume` : (travées, étages) sur 8 bits, 0 au coin de départ.

    Le site y dessine des fenêtres régulières, à titre d'illustration : aucune donnée libre ne décrit les vraies. Une
    hauteur inconnue ou une façade étroite n'en reçoit pas (0 travée) ; un toit porte (0, 0).
    """
    etages = np.clip(round((hauteur - 1) / 3), 1, 255) if hauteur > 0 else 1
    reperes = []
    for anneau in anneaux:
        longueur = np.hypot(*(np.roll(anneau, -1, 0) - anneau)[:, :2].T)
        travees = np.where((longueur >= FACADE_MIN_M) & (hauteur > 0), np.clip(longueur // TRAVEE_M, 1, 255), 0)
        reperes.append(np.stack([np.stack([0 * travees, travees, travees, 0 * travees], 1), np.tile([0, 0, etages, etages], (len(anneau), 1))], 2).reshape(-1, 2))
    return np.concatenate([*reperes, np.zeros((sum(map(len, anneaux)), 2))]).astype("u1")


def _aligner(donnees: bytes, pas: int = 8) -> bytes:
    return donnees + b"\0" * (-len(donnees) % pas)


def ecrire_glb(positions: np.ndarray, teintes: np.ndarray, indices: np.ndarray, numeros: np.ndarray,
               hauteurs: np.ndarray, surfaces: np.ndarray, ids: list[str], textes_en_plus: dict[str, list[str]] | None = None,
               codes_en_plus: dict[str, np.ndarray] | None = None, couleurs: np.ndarray | None = None,
               reperes: np.ndarray | None = None) -> bytes:
    """GLB compact : positions sur 16 bits, et par bâtiment son identifiant, sa hauteur et sa surface.

    `textes_en_plus` et `codes_en_plus` (0 à 255) ajoutent des propriétés par bâtiment, `couleurs` (n, 3) la propriété
    `toit`, et `reperes` (voir `facades`) l'attribut `_FACADE` par sommet ; sans eux, rien ne change.
    """
    # glTF : axe Y vers le haut. (est, nord, haut) → (est, haut, −nord).
    p = np.stack([positions[:, 0], positions[:, 2], -positions[:, 1]], 1)
    bas, haut = p.min(0), p.max(0)
    milieu = np.round((bas + haut) / 2)
    q = np.round((p - milieu) / PRECISION_M)
    if np.abs(q).max() > 32767:
        raise ValueError("Tuile trop étendue pour des positions sur 16 bits.")
    q = q.astype("<i2")

    total = len(p)
    sommets = np.zeros(total, dtype=[("p", "<i2", 3), ("_", "<i2"), ("c", "u1", 4), ("f", "<u2"), ("r", "u1", 2)])
    sommets["p"], sommets["f"] = q, numeros
    sommets["c"][:, :3], sommets["c"][:, 3] = np.round(teintes)[:, None], 255
    if reperes is not None:
        sommets["r"] = reperes
    type_indices, code_indices = ("<u2", 5123) if total <= 65535 else ("<u4", 5125)

    # Sommets et triangles compressés par meshopt (extension glTF lue par CesiumJS), puis tout le fichier par le zip.
    textes = [t.encode() for t in ids]
    indices = indices.astype("uint32")
    pas_sommet, pas_indice = sommets.dtype.itemsize, int(type_indices[-1])
    maillages = [
        (bytes(meshoptimizer.encode_vertex_buffer(np.frombuffer(sommets.tobytes(), "u1").reshape(-1, pas_sommet).copy(), total, pas_sommet)), total, pas_sommet, "ATTRIBUTES", 34962),
        (bytes(meshoptimizer.encode_index_buffer(indices, len(indices), total)), len(indices), pas_indice, "TRIANGLES", 34963),
    ]
    tableaux = [
        hauteurs.astype("<f4").tobytes(), np.round(surfaces).astype("<u4").tobytes(),
        b"".join(textes), np.concatenate([[0], np.cumsum([len(t) for t in textes])]).astype("<u4").tobytes(),
    ]
    supplement = {}
    for nom, valeurs in (textes_en_plus or {}).items():
        octets = [v.encode() for v in valeurs]
        supplement[nom] = ({"type": "STRING"}, {"values": 2 + len(tableaux), "stringOffsets": 3 + len(tableaux)})
        tableaux += [b"".join(octets), np.concatenate([[0], np.cumsum([len(o) for o in octets])]).astype("<u4").tobytes()]
    for nom, valeurs in (codes_en_plus or {}).items():
        supplement[nom] = ({"type": "SCALAR", "componentType": "UINT8"}, {"values": 2 + len(tableaux)})
        tableaux.append(np.asarray(valeurs, "u1").tobytes())
    if couleurs is not None:
        supplement["toit"] = ({"type": "VEC3", "componentType": "UINT8", "normalized": True, "description": "Couleur du toit (sRGB), relevée sur une image Sentinel-2"}, {"values": 2 + len(tableaux)})
        tableaux.append(np.asarray(couleurs, "u1").tobytes())
    # Les deux octets du repère suivent le numéro du bâtiment : lus avec lui (un attribut glTF commence tous les 4 octets).
    attributs = {"POSITION": 0, "COLOR_0": 1, "_FEATURE_ID_0": 2, **({"_FACADE": 4} if reperes is not None else {})}
    vues, corps, decompresse = [], b"", 0
    for morceau, nombre, pas, mode, cible in maillages:
        vue = {"buffer": 1, "byteOffset": decompresse, "byteLength": nombre * pas, "target": cible, "extensions": {"EXT_meshopt_compression": {
            "buffer": 0, "byteOffset": len(corps), "byteLength": len(morceau), "byteStride": pas, "count": nombre, "mode": mode,
        }}}
        if mode == "ATTRIBUTES":
            vue["byteStride"] = pas
        vues.append(vue)
        decompresse += nombre * pas + (-nombre * pas) % 8
        corps += _aligner(morceau)
    for morceau in tableaux:
        vues.append({"buffer": 0, "byteOffset": len(corps), "byteLength": len(morceau)})
        corps += _aligner(morceau)

    scene = {
        "asset": {"version": "2.0", "generator": "data-dz"},
        "extensionsUsed": ["KHR_mesh_quantization", "EXT_mesh_features", "EXT_structural_metadata", "KHR_materials_unlit", "EXT_meshopt_compression"],
        "extensionsRequired": ["KHR_mesh_quantization", "EXT_meshopt_compression"],
        "scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "translation": milieu.tolist(), "scale": [PRECISION_M] * 3}],
        "materials": [{"pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0, "roughnessFactor": 1}, "extensions": {"KHR_materials_unlit": {}}}],
        "meshes": [{"primitives": [{
            "attributes": attributs, "indices": 3, "material": 0,
            "extensions": {"EXT_mesh_features": {"featureIds": [{"featureCount": len(ids), "attribute": 0, "propertyTable": 0}]}},
        }]}],
        "accessors": [
            {"bufferView": 0, "byteOffset": 0, "componentType": 5122, "count": total, "type": "VEC3", "min": q.min(0).tolist(), "max": q.max(0).tolist()},
            {"bufferView": 0, "byteOffset": 8, "componentType": 5121, "normalized": True, "count": total, "type": "VEC4"},
            {"bufferView": 0, "byteOffset": 12, "componentType": 5123, "count": total, "type": "SCALAR"},
            {"bufferView": 1, "componentType": code_indices, "count": int(indices.size), "type": "SCALAR"},
            *([{"bufferView": 0, "byteOffset": 12, "componentType": 5121, "count": total, "type": "VEC4"}] if reperes is not None else []),
        ],
        "bufferViews": vues, "buffers": [{"byteLength": len(corps)}, {"byteLength": decompresse, "extensions": {"EXT_meshopt_compression": {"fallback": True}}}],
        "extensions": {"EXT_structural_metadata": {
            "schema": {"id": "batiments", "classes": {"batiment": {"properties": {
                "id": {"type": "STRING"},
                "hauteur": {"type": "SCALAR", "componentType": "FLOAT32", "noData": 0, "description": "Hauteur estimée, en mètres"},
                "surface": {"type": "SCALAR", "componentType": "UINT32", "description": "Emprise au sol, en m²"},
                **{nom: classe for nom, (classe, _) in supplement.items()},
            }}}},
            "propertyTables": [{"class": "batiment", "count": len(ids), "properties": {
                "id": {"values": 4, "stringOffsets": 5}, "hauteur": {"values": 2}, "surface": {"values": 3},
                **{nom: table for nom, (_, table) in supplement.items()},
            }}],
        }},
    }
    entete = json.dumps(scene, separators=(",", ":")).encode()
    entete += b" " * (-len(entete) % 4)
    return struct.pack("<4sII", b"glTF", 2, 28 + len(entete) + len(corps)) + struct.pack("<I4s", len(entete), b"JSON") + entete + struct.pack("<I4s", len(corps), b"BIN\0") + corps


class Constructeur:
    def __init__(self, batiments: gpd.GeoDataFrame, sortie: "Archive"):
        self.sortie = sortie
        contours = shapely.orient_polygons(shapely.force_2d(batiments.geometry.to_numpy()))
        points, polygones = shapely.get_coordinates(contours, return_index=True)
        self.debuts = np.searchsorted(polygones, np.arange(len(contours) + 1))
        self.trous = shapely.get_num_interior_rings(contours) > 0
        self.contours = contours
        self.vers_geo = Transformer.from_crs(batiments.crs, 4326, always_xy=True)
        self.geo = geocentrique(*self.vers_geo.transform(points[:, 0], points[:, 1]))
        self.hauteurs = np.nan_to_num(batiments["hauteur_m"].to_numpy(dtype="float64"), nan=0.0)
        self.surfaces = batiments["surface_m2"].to_numpy(dtype="float64")
        self.ids = batiments["id_batiment"].to_numpy()
        self.toits = batiments[["toit_r", "toit_v", "toit_b"]].to_numpy("u1") if "toit_r" in batiments else None
        centres = shapely.point_on_surface(contours)
        self.x, self.y = shapely.get_x(centres), shapely.get_y(centres)
        self.nb = 0

    def tuile(self, indices: np.ndarray, ouest: float, sud: float, cote: float, nom: str, niveau: int = 0) -> dict:
        """Une tuile et ses quarts ; `indices` est trié du plus gros volume au plus petit."""
        gardes, restes = (indices, indices[:0]) if niveau == NIVEAUX_MAX else (indices[:BATIMENTS_PAR_TUILE], indices[BATIMENTS_PAR_TUILE:])
        lon, lat = self.vers_geo.transform(ouest + cote / 2, sud + cote / 2)
        repere = repere_local(lon, lat)
        positions, teintes, triangles, numeros, reperes, base = [], [], [], [], [], 0
        for numero, i in enumerate(gardes):
            local = (self.geo[self.debuts[i]:self.debuts[i + 1]] - repere[:3, 3]) @ repere[:3, :3]
            if self.trous[i]:
                fins = np.cumsum(shapely.get_num_coordinates(shapely.get_rings(self.contours[i])))
                anneaux = [a[:-1] for a in np.split(local, fins[:-1])]
            else:
                anneaux = [local[:-1]]
            p, t, k = volume(anneaux, self.hauteurs[i] if self.hauteurs[i] > 0 else HAUTEUR_INCONNUE_M)
            positions.append(p)
            teintes.append(t)
            triangles.append(k + base)
            numeros.append(np.full(len(p), numero))
            reperes.append(facades(anneaux, self.hauteurs[i]))
            base += len(p)
        p = np.concatenate(positions)
        self.sortie.ajouter(f"{nom}.glb", ecrire_glb(p, np.concatenate(teintes), np.concatenate(triangles), np.concatenate(numeros),
                                                    self.hauteurs[gardes], self.surfaces[gardes], [str(v) for v in self.ids[gardes]],
                                                    **({"couleurs": self.toits[gardes], "reperes": np.concatenate(reperes)} if self.toits is not None else {})))
        self.nb += len(gardes)
        enfants = []
        moitie = cote / 2
        droite, haut = self.x[restes] >= ouest + moitie, self.y[restes] >= sud + moitie
        for k, (d, h) in enumerate([(False, False), (True, False), (False, True), (True, True)]):
            quart = restes[(droite == d) & (haut == h)]
            if quart.size:
                enfants.append(self.tuile(quart, ouest + d * moitie, sud + h * moitie, moitie, f"{nom}{k}", niveau + 1))
        bas_, haut_ = p.min(0), p.max(0)
        for enfant in enfants:  # le volume d'une tuile contient ceux de ses quarts
            coins = np.array([[x, y, z, 1] for x in enfant["_"][0:4:3] for y in enfant["_"][1:5:3] for z in enfant["_"][2:6:3]])
            vus = np.linalg.solve(repere, enfant.pop("_repere") @ coins.T)[:3]
            bas_, haut_ = np.minimum(bas_, vus.min(1)), np.maximum(haut_, vus.max(1))
            del enfant["_"]
        milieu, demi = (bas_ + haut_) / 2, (haut_ - bas_) / 2
        noeud = {
            "boundingVolume": {"box": [*np.round(milieu, 2), round(demi[0], 2), 0, 0, 0, round(demi[1], 2), 0, 0, 0, round(demi[2], 2)]},
            "geometricError": cote / 20 if enfants else 0, "content": {"uri": f"{nom}.glb"},
            "_": [*bas_, *haut_], "_repere": repere,
        }
        if enfants:
            noeud["children"] = enfants
        return noeud


def _transformations(noeud: dict, parent: np.ndarray) -> None:
    """Chaque tuile a son repère local ; 3D Tiles veut celui d'une tuile par rapport à celui de sa mère."""
    repere = noeud.pop("_absolu")
    noeud["transform"] = np.linalg.solve(parent, repere).T.ravel().tolist()
    for enfant in noeud.get("children", []):
        _transformations(enfant, repere)


class Archive:
    """Zip `.3tz` : entrées compressées, puis l'index `@3dtilesIndex1@` (empreinte MD5 du chemin → position)."""

    def __init__(self, chemin: Path):
        self.zip = zipfile.ZipFile(chemin, "w", zipfile.ZIP_DEFLATED, compresslevel=9)

    def ajouter(self, nom: str, contenu: bytes, methode: int = zipfile.ZIP_DEFLATED) -> None:
        # Date fixe : le même contenu donne le même fichier, donc pas de nouvelle version sans changement.
        info = zipfile.ZipInfo(nom, (2023, 6, 30, 0, 0, 0))
        info.compress_type = methode
        self.zip.writestr(info, contenu, compresslevel=9)

    def fermer(self) -> None:
        entrees = sorted((struct.unpack("<QQ", hashlib.md5(i.filename.encode()).digest()), i.header_offset) for i in self.zip.infolist())
        self.ajouter("@3dtilesIndex1@", b"".join(struct.pack("<QQQ", *cle, position) for cle, position in entrees), zipfile.ZIP_STORED)
        self.zip.close()


def construire(batiments: gpd.GeoDataFrame, chemin: Path, credit: str, sol: Callable[[Archive], dict] | None = None) -> dict:
    """Écrit le modèle 3D d'une ville ; `batiments` est en mètres, avec `id_batiment`, `hauteur_m` et `surface_m2`.

    Avec les colonnes `toit_r`, `toit_v` et `toit_b`, chaque bâtiment porte la couleur de son toit ; `sol` ajoute le sol
    dessiné à l'archive (voir `sol.py`).
    """
    archive = Archive(chemin)
    constructeur = Constructeur(batiments, archive)
    importance = constructeur.surfaces * np.maximum(constructeur.hauteurs, HAUTEUR_INCONNUE_M)
    ordre = np.lexsort((constructeur.ids, -importance))
    cx, cy = (constructeur.x[ordre] // CARREAU_M).astype(int), (constructeur.y[ordre] // CARREAU_M).astype(int)
    racines = []
    for x, y in sorted(set(zip(cx.tolist(), cy.tolist()))):
        noeud = constructeur.tuile(ordre[(cx == x) & (cy == y)], x * CARREAU_M, y * CARREAU_M, CARREAU_M, f"{x}_{y}_")
        racines.append(noeud)

    def absolu(noeud: dict, ouest: float, sud: float, cote: float) -> None:
        noeud["_absolu"] = repere_local(*constructeur.vers_geo.transform(ouest + cote / 2, sud + cote / 2))
        noeud.pop("_", None), noeud.pop("_repere", None)
        for enfant in noeud.get("children", []):
            k = int(enfant["content"]["uri"][-5])
            absolu(enfant, ouest + (k % 2) * cote / 2, sud + (k // 2) * cote / 2, cote / 2)

    for noeud in racines:
        x, y = map(int, noeud["content"]["uri"].split("_")[:2])
        absolu(noeud, x * CARREAU_M, y * CARREAU_M, CARREAU_M)
        _transformations(noeud, np.eye(4))

    geo = constructeur.vers_geo.transform_bounds(*batiments.total_bounds)
    tileset = {
        "asset": {"version": "1.1", "copyright": credit},
        "geometricError": 2_000,
        "root": {
            "boundingVolume": {"region": [*np.radians(geo).tolist(), -10, 120]},
            "geometricError": 1_000, "refine": "ADD", "children": racines,
        },
    }
    archive.ajouter("tileset.json", json.dumps(tileset, separators=(",", ":")).encode())
    nb_tuiles = len(archive.zip.infolist()) - 1
    resume_sol = {"sol": sol(archive)} if sol else {}
    archive.fermer()
    if constructeur.nb != len(batiments):
        raise ValueError(f"{constructeur.nb} bâtiments dans le modèle, {len(batiments)} attendus.")
    return {"tuiles": nb_tuiles, "octets": chemin.stat().st_size, **resume_sol}
