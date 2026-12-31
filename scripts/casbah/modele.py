"""Maquette de la Casbah : bâtiments posés sur leur relief, en deux fichiers issus de la même géométrie.

`casbah-maquette.glb` (glTF 2.0 sans extension) pour Blender ou SketchUp, et la même en `.obj` et `.stl` : un objet par ensemble et un
par monument, des volumes fermés, en mètres. `modele-3d-casbah.3tz` (3D Tiles 1.1, une seule tuile) pour le web.

Un bâtiment est son contour élevé jusqu'à un toit plat : ni façade, ni terrasse, ni minaret, rien n'est inventé.
"""
from __future__ import annotations

import json
from pathlib import Path

import geopandas as gpd
import numpy as np
import shapely
from scipy.spatial import Delaunay

from contours import CENTRE, RAYON_M
from formats import ecrire_obj, ecrire_stl
from maquette import _anneaux, ecrire_glb as ecrire_maquette, solide
from monuments import MONUMENTS
from tuiles import Archive, ecrire_glb, repere_local, volume

FOND_M = -14.0
"""Dessous du socle, sous le niveau de la mer."""
PAS_RELIEF_M = 12
ENFONCEMENT_M = 1.0
"""Les murs descendent un peu sous le point le plus bas du terrain : pas de jour sous une maison en pente."""
VOISINS = 8
ECHELLE_IMPRESSION = 6_000
"""STL : le disque de 1,14 km tient sur 19 cm."""
AUTOUR, CASBAH, MONUMENT, SOL, MER = range(5)
"""Codes de la propriété `genre`, lus par la visionneuse du site."""
COULEURS = {AUTOUR: "#CFC7BA", CASBAH: "#FFFBF3", MONUMENT: "#10A37F", SOL: "#D9C29A", MER: "#4FB0C6"}
SOLEIL = np.array([-0.5, 0.5, np.sqrt(0.5)])


def completer(batiments: gpd.GeoDataFrame, relief) -> gpd.GeoDataFrame:
    """Altitudes du pied et du toit. Sans hauteur estimée, le volume prend la médiane de ses voisins, et la hauteur
    affichée reste inconnue."""
    b = batiments.copy()
    contours = b.geometry.to_numpy()
    points = shapely.get_coordinates(shapely.point_on_surface(contours))
    connue = b["hauteur_m"].notna().to_numpy()
    hauteurs = b["hauteur_m"].to_numpy(dtype="float64", copy=True)
    for i in np.flatnonzero(~connue):
        proches = np.argsort(np.hypot(*(points[connue] - points[i]).T))[:VOISINS]
        hauteurs[i] = np.median(hauteurs[connue][proches])
    sommets, numeros = shapely.get_coordinates(contours, return_index=True)
    sols = relief.altitude(*sommets.T)
    bas = np.full(len(b), np.inf)
    np.minimum.at(bas, numeros, sols)
    b["pied_m"] = bas - ENFONCEMENT_M
    b["toit_m"] = relief.altitude(*points.T) + hauteurs
    b["genre"] = np.where(b["id_batiment"].isin(MONUMENTS), MONUMENT, np.where(b["casbah"], CASBAH, AUTOUR))
    return b


def bloc(zone: shapely.Geometry, altitude, pas: float) -> tuple[np.ndarray, np.ndarray, int]:
    """Volume fermé sous une surface : dessus, bords verticaux et dessous plat (FOND_M).

    Renvoie les sommets (dessus d'abord, puis dessous), les triangles (dessus, bords, dessous) et le nombre du dessus.
    """
    parties = [p for p in shapely.get_parts(zone) if p.geom_type == "Polygon" and p.area > 100]
    points, triangles, base = [], [], 0
    for partie in parties:
        bord = shapely.segmentize(partie.simplify(0.5), pas)
        ouest, sud, est, nord = bord.bounds
        gx, gy = np.meshgrid(np.arange(np.ceil(ouest / pas) * pas, est, pas), np.arange(np.ceil(sud / pas) * pas, nord, pas))
        grille = np.column_stack([gx.ravel(), gy.ravel()])
        dedans = shapely.contains_xy(bord.buffer(-pas / 3), *grille.T)
        p = np.unique(np.round(np.concatenate([shapely.get_coordinates(bord), grille[dedans]]), 2), axis=0)
        t = Delaunay(p).simplices.astype("int64")
        a, b, c = (p[t[:, i]] for i in range(3))
        aire = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
        t[aire < 0] = t[aire < 0][:, ::-1]
        t = t[(np.abs(aire) > 0.02) & shapely.contains_xy(bord, *p[t].mean(1).T)]
        points.append(p)
        triangles.append(t + base)
        base += len(p)
    p, dessus = np.concatenate(points), np.concatenate(triangles)
    aretes = np.concatenate([dessus[:, [0, 1]], dessus[:, [1, 2]], dessus[:, [2, 0]]])
    inverses = {(j, i) for i, j in aretes.tolist()}
    bord = np.array([a for a in aretes.tolist() if tuple(a) not in inverses])
    n = len(p)
    i, j = bord.T
    cotes = np.concatenate([np.stack([j, i, i + n], 1), np.stack([j, i + n, j + n], 1)])
    sommets = np.concatenate([np.column_stack([p, altitude(*p.T)]), np.column_stack([p, np.full(n, FOND_M)])])
    return sommets, np.concatenate([dessus, cotes, dessus[:, ::-1] + n]), len(dessus)


def _teintes(sommets: np.ndarray, triangles: np.ndarray) -> np.ndarray:
    """Ombrage doux d'une surface, par sommet : le relief se lit sans éclairage dans la visionneuse."""
    a, b, c = (sommets[triangles[:, i]] for i in range(3))
    faces = np.cross(b - a, c - a)
    normales = np.zeros_like(sommets)
    for i in range(3):
        np.add.at(normales, triangles[:, i], faces)
    normales /= np.maximum(np.linalg.norm(normales, axis=1, keepdims=True), 1e-9)
    normales[:, 2] /= 2  # pentes accentuées, pour l'ombrage seulement
    normales /= np.maximum(np.linalg.norm(normales, axis=1, keepdims=True), 1e-9)
    return 255 * np.clip(0.35 + 0.75 * (normales @ SOLEIL), 0.35, 1)


def ecrire_modele(b: gpd.GeoDataFrame, blocs: dict[int, tuple], chemin: Path, credit: str) -> int:
    positions, teintes, triangles, numeros, base = [], [], [], [], 0

    def ajouter(p, c, t, numero):
        nonlocal base
        positions.append(p), teintes.append(c), triangles.append(np.asarray(t).ravel() + base), numeros.append(np.full(len(p), numero))
        base += len(p)

    contours = shapely.orient_polygons(shapely.force_2d(b.geometry.to_numpy()))
    for k, (contour, pied, toit) in enumerate(zip(contours, b["pied_m"], b["toit_m"])):
        for partie in shapely.get_parts(contour):
            if anneaux := _anneaux(partie):
                ajouter(*volume([np.column_stack([a, np.full(len(a), pied)]) for a in anneaux], toit - pied), k)
    for rang, (genre, (sommets, tous, nb_dessus)) in enumerate(blocs.items(), len(b)):
        dessus = tous[:nb_dessus]
        n = len(sommets) // 2
        ajouter(sommets[:n], _teintes(sommets[:n], dessus) if genre == SOL else np.full(n, 255), dessus, rang)
        bords = tous[nb_dessus:-nb_dessus]
        ajouter(sommets, np.full(len(sommets), 255 * 0.62), bords, rang)

    ids = [*b["id_batiment"], *("sol" if g == SOL else "mer" for g in blocs)]
    zeros = np.zeros(len(blocs))
    vides = ("", "", "")
    noms = [MONUMENTS.get(i, vides) for i in ids]
    p = np.concatenate(positions)
    archive = Archive(chemin)
    archive.ajouter("casbah.glb", ecrire_glb(
        p, np.concatenate(teintes), np.concatenate(triangles), np.concatenate(numeros),
        np.concatenate([np.nan_to_num(b["hauteur_m"].to_numpy(dtype="float64")), zeros]), np.concatenate([b["surface_m2"], zeros]), ids,
        {f"nom_{langue}": [n[i] for n in noms] for i, langue in enumerate(("fr", "en", "ar"))}, {"genre": np.array([*b["genre"], *blocs])},
    ))
    bas, haut = p.min(0), p.max(0)
    milieu, demi = (bas + haut) / 2, (haut - bas) / 2
    boite = {"box": [*np.round(milieu, 2).tolist(), round(demi[0], 2), 0, 0, 0, round(demi[1], 2), 0, 0, 0, round(demi[2], 2)]}
    tileset = {
        "asset": {"version": "1.1", "copyright": credit}, "geometricError": 500,
        "root": {"transform": repere_local(*CENTRE).T.ravel().tolist(), "boundingVolume": boite, "geometricError": 0, "refine": "ADD", "content": {"uri": "casbah.glb"}},
    }
    archive.ajouter("tileset.json", json.dumps(tileset, separators=(",", ":")).encode())
    archive.fermer()
    return chemin.stat().st_size


def ecrire_maquettes(b: gpd.GeoDataFrame, blocs: dict[int, tuple], annee: int, chemin: Path, credit: str) -> int:
    ensembles: dict[str, tuple[str, list, list]] = {}
    poses: dict[str, int] = {}
    contours = shapely.orient_polygons(shapely.force_2d(b.geometry.to_numpy()))
    titres = {CASBAH: "Casbah", AUTOUR: "Quartiers autour"}
    for contour, numero, genre, pied, toit in zip(contours, b["id_batiment"], b["genre"], b["pied_m"], b["toit_m"]):
        nom = MONUMENTS[numero][0] if genre == MONUMENT else titres[genre]
        _, sommets, triangles = ensembles.setdefault(nom, (COULEURS[genre], [], []))
        for partie in shapely.get_parts(contour):
            if anneaux := _anneaux(partie):
                p, t = solide(anneaux, toit - pied)
                depart = poses.get(nom, 0)
                triangles.append(t + depart)
                sommets.append(p + [0, 0, pied])
                poses[nom] = depart + len(p)
    objets = [(nom, couleur, np.concatenate(s), np.concatenate(t)) for nom, (couleur, s, t) in sorted(ensembles.items())]
    for genre, nom in ((SOL, "Relief"), (MER, "Mer")):
        if genre in blocs:
            objets.append((nom, COULEURS[genre], *blocs[genre][:2]))
    notice = {
        "ville": "Casbah d'Alger", "longitude": CENTRE[0], "latitude": CENTRE[1], "rayon_m": RAYON_M, "batiments": len(b), "annee_hauteur": annee,
        "a_savoir": "Unité : le mètre. Altitude 0 : le niveau de la mer. Hauteurs et relief estimés par satellite, jamais mesurés. Volumes simples, sans façades ni minarets.",
    }
    fichiers = {
        ".glb": ecrire_maquette(objets, notice, credit),
        ".obj": ecrire_obj(objets, ["Casbah d'Alger. " + notice["a_savoir"], "Y vers le haut, nord vers -Z. https://data-dz.com/datasets/casbah-alger-3d", credit]),
        ".stl": ecrire_stl(objets, ECHELLE_IMPRESSION, f"Casbah d'Alger 1:{ECHELLE_IMPRESSION}, mm. data-dz.com, OpenStreetMap, ODbL 1.0", socle=False),
    }
    for suffixe, contenu in fichiers.items():
        chemin.with_suffix(suffixe).write_bytes(contenu)
    return max(map(len, fichiers.values()))
