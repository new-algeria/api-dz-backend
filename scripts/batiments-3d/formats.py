"""La même maquette en OBJ et en STL, pour les logiciels qui ne lisent pas le GLB et pour l'impression 3D.

Partagé par les villes (`maquette.py`) et la Casbah (`scripts/casbah/modele.py`). Écrits à la main, sans dépendance :
mêmes objets, mêmes fichiers à l'octet près.
"""
from __future__ import annotations

import unicodedata

import numpy as np

Objet = tuple[str, str, np.ndarray, np.ndarray]
"""Nom, couleur #RRGGBB, sommets (est, nord, haut) en mètres, triangles tournés vers l'extérieur."""

SOCLE_MM = 2.0
ANCRAGE_MM = 0.5
"""Les bâtiments descendent un peu dans le socle : deux faces confondues gêneraient le logiciel d'impression."""


def _ascii(texte: str) -> str:
    return unicodedata.normalize("NFKD", texte).encode("ascii", "ignore").decode()


def ecrire_obj(objets: list[Objet], entete: list[str]) -> bytes:
    """Un seul fichier texte, en mètres, avec le même repère que le GLB (Y vers le haut, nord vers −Z).

    La couleur est portée par chaque sommet (`v x y z r g b`) plutôt que par un `.mtl` séparé, qui se perdrait au
    téléchargement ; un logiciel qui ne la lit pas affiche la maquette en gris, toujours rangée par objet.
    """
    lignes, depart = [f"# {_ascii(ligne)}" for ligne in entete], 1
    for nom, couleur, sommets, triangles in objets:
        cle = "_".join(_ascii(nom).replace(",", "").replace("'", " ").split())
        rouge, vert, bleu = (round(int(couleur[i:i + 2], 16) / 255, 3) for i in (1, 3, 5))
        lignes += [f"o {cle}", f"usemtl {cle}"]
        lignes += [f"v {x:.2f} {z:.2f} {-y:.2f} {rouge} {vert} {bleu}" for x, y, z in sommets.tolist()]
        lignes += [f"f {a} {b} {c}" for a, b, c in (triangles + depart).tolist()]
        depart += len(sommets)
    return ("\n".join(lignes) + "\n").replace("-0.00 ", "0.00 ").encode()


def _pave(minimum: np.ndarray, maximum: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    (x0, y0, z0), (x1, y1, z1) = minimum, maximum
    sommets = np.array([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]])
    faces = [(0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7), (0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5), (2, 3, 7), (2, 7, 6), (3, 0, 4), (3, 4, 7)]
    return sommets, np.array(faces)


def ecrire_stl(objets: list[Objet], echelle: int, titre: str, socle: bool) -> bytes:
    """STL binaire prêt à imprimer : en millimètres, à l'échelle 1:`echelle`, posé sur z = 0.

    `socle` : ajoute une plaque sous des bâtiments posés sur un sol plat (z = 0) ; sans elle, rien ne les tiendrait
    ensemble. Une maquette qui a déjà son relief n'en a pas besoin.
    """
    blocs = []
    for _, _, sommets, triangles in objets:
        p = sommets * 1000 / echelle
        if socle:
            p[:, 2] = np.where(p[:, 2] <= 0, -ANCRAGE_MM, p[:, 2])
        blocs.append(p[triangles])
    if socle and blocs:
        bas = np.min([b.min((0, 1)) for b in blocs], 0)
        haut = np.max([b.max((0, 1)) for b in blocs], 0)
        sommets, triangles = _pave(np.array([*bas[:2], -SOCLE_MM]), np.array([*haut[:2], 0.0]))
        blocs.append(sommets[triangles])
    faces = np.concatenate(blocs) if blocs else np.zeros((0, 3, 3))
    faces[:, :, 2] -= faces[:, :, 2].min() if blocs else 0
    normales = np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0])
    longueurs = np.linalg.norm(normales, axis=1, keepdims=True)
    normales = np.divide(normales, longueurs, out=np.zeros_like(normales), where=longueurs > 0)
    lignes = np.zeros(len(faces), dtype=[("normale", "<f4", 3), ("points", "<f4", (3, 3)), ("attribut", "<u2")])
    lignes["normale"], lignes["points"] = normales, faces
    # L'en-tête ne doit pas commencer par « solid » : on le prendrait pour un STL en texte.
    return _ascii(titre).encode()[:80].ljust(80) + np.uint32(len(faces)).tobytes() + lignes.tobytes()
