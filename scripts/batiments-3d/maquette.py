"""Maquette du centre de chaque ville : le fichier à ouvrir dans Blender, SketchUp ou un moteur de jeu (GLB).

Le `.3tz` est fait pour être lu tuile par tuile sur le web, avec des extensions que les logiciels de modélisation ne
connaissent pas. Ici, un glTF 2.0 sans aucune extension : un carré de 4 km de côté, en mètres, l'origine au centre du
carré, le nord géographique vers −Z (glTF ; vers +Y une fois dans Blender).

Chaque bâtiment est un volume fermé (façades, toit et dessous) séparé des autres : on peut en isoler un, percer des
ouvertures ou imprimer la maquette. Ils sont réunis par classe de hauteur, un objet et une couleur par classe, plutôt
qu'en milliers d'objets qui rendraient les logiciels inutilisables. La même maquette sort aussi en OBJ et en STL
(`formats.py`).
"""
from __future__ import annotations

import json
import struct
from pathlib import Path

import geopandas as gpd
import numpy as np
import shapely

from formats import ecrire_obj, ecrire_stl
from tuiles import HAUTEUR_INCONNUE_M, trianguler

COTE_M = 4_000
CENTRES = {"alger": (3.0595, 36.7705), "oran": (-0.6405, 35.7010), "constantine": (6.6135, 36.3655), "bejaia": (5.0735, 36.7520)}
"""Mêmes points que les vues d'ouverture du site (`VUES_VILLES`), sauf Béjaïa, décalée vers les terres : moins de mer."""
ECHELLE_IMPRESSION = 20_000
"""STL : le carré de 4 km tient sur 20 cm, la taille d'un plateau d'imprimante courant."""
SEUILS_M = (4, 7, 13, 19, 31)
COULEURS = ("#D6EFE3", "#A3DCC3", "#5FC09A", "#259B72", "#0B6B4E", "#053B2C")
"""Classes et teintes de la légende du site (`SEUILS_HAUTEUR`, `TEINTES_HAUTEUR`)."""
COULEUR_INCONNUE = "#C9CDD3"
POINT_MIN_M = 0.02
"""Deux points plus proches n'en font qu'un : une façade de largeur nulle trouerait le volume."""


def _lineaire(couleur: str) -> list[float]:
    """Couleur #RRGGBB (sRGB) → facteurs linéaires attendus par glTF."""
    c = np.array([int(couleur[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return [*np.round(np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4), 4).tolist(), 1]


def solide(anneaux: list[np.ndarray], hauteur: float) -> tuple[np.ndarray, np.ndarray]:
    """Volume fermé d'un bâtiment : sommets (est, nord, haut) partagés, et triangles tournés vers l'extérieur.

    Anneaux (n, 2) sans point répété, extérieur dans le sens direct, cours dans l'autre sens.
    """
    sol = np.concatenate(anneaux)
    n = len(sol)
    triangles, depart = [], 0
    for anneau in anneaux:
        i = depart + np.arange(len(anneau))
        j = depart + (np.arange(len(anneau)) + 1) % len(anneau)
        triangles += [np.stack([i, j, j + n], 1), np.stack([i, j + n, i + n], 1)]
        depart += len(anneau)
    toit = trianguler(anneaux)
    triangles += [toit + n, toit[:, ::-1]]
    return np.concatenate([np.column_stack([sol, np.zeros(n)]), np.column_stack([sol, np.full(n, hauteur)])]), np.concatenate(triangles)


def _anneaux(contour: shapely.Polygon) -> list[np.ndarray]:
    anneaux = []
    for anneau in [contour.exterior, *contour.interiors]:
        points = shapely.get_coordinates(anneau)[:-1]
        points = points[np.hypot(*(points - np.roll(points, 1, 0)).T) > POINT_MIN_M]
        if len(points) >= 3:
            anneaux.append(points)
    return anneaux


def ecrire_glb(objets: list[tuple[str, str, np.ndarray, np.ndarray]], notice: dict, credit: str) -> bytes:
    """Objets (nom, couleur, sommets (est, nord, haut), triangles) → GLB en virgule flottante, sans extension."""
    corps, vues, acces, maillages, noeuds, matieres = bytearray(), [], [], [], [], []

    def ajouter(tableau: np.ndarray, cible: int, **champs) -> int:
        vues.append({"buffer": 0, "byteOffset": len(corps), "byteLength": tableau.nbytes, "target": cible})
        corps.extend(tableau.tobytes())
        acces.append({"bufferView": len(vues) - 1, **champs})
        return len(acces) - 1

    for nom, couleur, sommets, triangles in objets:
        p = np.stack([sommets[:, 0], sommets[:, 2], -sommets[:, 1]], 1).astype("<f4")
        i = triangles.astype("<u4").ravel()
        position = ajouter(p, 34962, componentType=5126, count=len(p), type="VEC3", min=p.min(0).tolist(), max=p.max(0).tolist())
        indices = ajouter(i, 34963, componentType=5125, count=len(i), type="SCALAR")
        matieres.append({"name": nom, "pbrMetallicRoughness": {"baseColorFactor": _lineaire(couleur), "metallicFactor": 0, "roughnessFactor": 0.9}})
        maillages.append({"name": nom, "primitives": [{"attributes": {"POSITION": position}, "indices": indices, "material": len(matieres) - 1}]})
        noeuds.append({"name": nom, "mesh": len(maillages) - 1})
    scene = {
        "asset": {"version": "2.0", "generator": "data-dz", "copyright": credit},
        "scene": 0, "scenes": [{"name": notice["ville"], "nodes": list(range(len(noeuds))), "extras": notice}],
        "nodes": noeuds, "meshes": maillages, "materials": matieres, "accessors": acces, "bufferViews": vues, "buffers": [{"byteLength": len(corps)}],
    }
    entete = json.dumps(scene, ensure_ascii=False, separators=(",", ":")).encode()
    entete += b" " * (-len(entete) % 4)
    return struct.pack("<4sII", b"glTF", 2, 28 + len(entete) + len(corps)) + struct.pack("<I4s", len(entete), b"JSON") + entete + struct.pack("<I4s", len(corps), b"BIN\0") + corps


def construire(batiments: gpd.GeoDataFrame, code: str, ville: str, annee: int, chemin: Path, credit: str) -> dict:
    lon, lat = CENTRES[code]
    # On écarte d'abord le reste de l'agglomération, puis repère en mètres centré sur le carré : pas de déformation
    # sensible, et un nord exact (l'UTM est tourné de plus d'un degré à Oran).
    centre = gpd.GeoSeries.from_xy([lon], [lat], crs=4326).to_crs(batiments.crs).iloc[0]
    ici = batiments.cx[centre.x - COTE_M:centre.x + COTE_M, centre.y - COTE_M:centre.y + COTE_M]
    ici = ici.to_crs(f"+proj=tmerc +lat_0={lat} +lon_0={lon} +k=1 +ellps=WGS84 +units=m")
    points = shapely.point_on_surface(ici.geometry.to_numpy())
    dedans = (np.abs(shapely.get_x(points)) <= COTE_M / 2) & (np.abs(shapely.get_y(points)) <= COTE_M / 2)
    ici = ici[dedans].sort_values("id_batiment")
    hauteurs = np.nan_to_num(ici["hauteur_m"].to_numpy(dtype="float64"), nan=0.0)
    # 0 : hauteur inconnue ; 1 à 6 : classes de la légende.
    classes = np.where(hauteurs > 0, 1 + np.searchsorted(SEUILS_M, hauteurs, side="right"), 0)
    noms = ["hauteur inconnue", f"moins de {SEUILS_M[0]} m", *[f"{a} à {b} m" for a, b in zip(SEUILS_M, SEUILS_M[1:])], f"{SEUILS_M[-1]} m et plus"]
    couleurs = [COULEUR_INCONNUE, *COULEURS]

    objets, total = [], 0
    contours = shapely.orient_polygons(shapely.force_2d(ici.geometry.to_numpy()))
    for classe in range(len(noms)):
        sommets, triangles, base = [], [], 0
        for k in np.flatnonzero(classes == classe):
            for partie in shapely.get_parts(contours[k]):
                anneaux = _anneaux(partie)
                if not anneaux:
                    continue
                p, t = solide(anneaux, hauteurs[k] or HAUTEUR_INCONNUE_M)
                sommets.append(p)
                triangles.append(t + base)
                base += len(p)
            total += 1
        if sommets:
            objets.append((f"Bâtiments, {noms[classe]}", couleurs[classe], np.concatenate(sommets), np.concatenate(triangles)))
    notice = {
        "ville": ville, "longitude": lon, "latitude": lat, "cote_m": COTE_M, "batiments": total, "annee_hauteur": annee,
        "a_savoir": "Unité : le mètre. Hauteurs estimées par satellite, jamais mesurées. Volumes simplifiés sur un sol plat.",
    }
    entete = [f"{ville} : centre de la ville, carre de {COTE_M // 1000} km, {total} batiments. Unite : le metre, Y vers le haut, nord vers -Z.",
              f"Hauteurs estimees par satellite en {annee}, jamais mesurees. https://data-dz.com/datasets/batiments-3d", credit]
    fichiers = {
        ".glb": ecrire_glb(objets, notice, credit),
        ".obj": ecrire_obj(objets, entete),
        ".stl": ecrire_stl(objets, ECHELLE_IMPRESSION, f"{ville} 1:{ECHELLE_IMPRESSION}, mm. data-dz.com, Google Open Buildings, ODbL 1.0", socle=True),
    }
    for suffixe, contenu in fichiers.items():
        chemin.with_suffix(suffixe).write_bytes(contenu)
    return {"batiments": total, "octets": max(map(len, fichiers.values()))}
