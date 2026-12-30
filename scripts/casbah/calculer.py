"""La Casbah d'Alger en 3D : calcul complet, d'une commande (moins d'une minute).

    python scripts/casbah/calculer.py --cache CACHE --sortie SORTIE [--annee 2023]

Écrit dans SORTIE les deux fichiers publiés (`modele-3d-casbah.3tz`, `casbah-maquette.glb`) et `rapport.json`, lu par
publier.ts. Les hauteurs, le format 3D Tiles et le GLB viennent de scripts/batiments-3d.
"""
from __future__ import annotations

import argparse
import json
import sys
import warnings
from pathlib import Path

import numpy as np
from rasterio.errors import NotGeoreferencedWarning

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parents[1] / "batiments-3d")]

import contours  # noqa: E402
import modele  # noqa: E402
from hauteurs import enrichir  # noqa: E402
from monuments import MONUMENTS  # noqa: E402
from relief import Relief  # noqa: E402

UTM = 32631
"""Projection des rasters de hauteur à Alger."""
GRAND_CONTOUR_M2 = 600
"""Au-delà, dans la Casbah, un contour est presque toujours un pâté de maisons dessiné d'un bloc."""
CREDIT = "© contributeurs OpenStreetMap (ODbL 1.0), par Overture Maps ; hauteurs Google Open Buildings 2.5D Temporal ; relief Copernicus DEM GLO-30 ; calcul data-dz"


def calculer(annee: int, cache: Path, sortie: Path) -> dict:
    sortie.mkdir(parents=True, exist_ok=True)
    zone = contours.collecter(cache)
    batiments = zone["batiments"]
    batiments["hauteur_m"] = enrichir(batiments[["id_batiment", "geometry"]].to_crs(UTM), annee, cache)["hauteur_m"].to_numpy()
    relief = Relief.charger(contours.CADRE, cache)
    complets = modele.completer(batiments, relief)
    blocs = {modele.SOL: modele.bloc(zone["terre"], relief.altitude, modele.PAS_RELIEF_M)}
    if zone["mer"].area > 1_000:
        blocs[modele.MER] = modele.bloc(zone["mer"], lambda x, y: np.zeros(len(x)), 60)
    octets = [
        modele.ecrire_modele(complets, blocs, sortie / "modele-3d-casbah.3tz", CREDIT),
        modele.ecrire_maquette_glb(complets, blocs, annee, sortie / "casbah-maquette.glb", CREDIT),
    ]
    casbah = complets[complets["casbah"]]
    connues = casbah["hauteur_m"].dropna()
    grands = casbah["surface_m2"] > GRAND_CONTOUR_M2
    x, y = np.array(casbah.geometry.representative_point().x), np.array(casbah.geometry.representative_point().y)
    sols = relief.altitude(x, y)
    rapport = {
        "edition": zone["edition"], "annee_hauteur": annee, "rayon_m": contours.RAYON_M,
        "batiments": len(casbah), "batiments_autour": int((~complets["casbah"]).sum()), "patios": int(casbah["patios"].sum()),
        "perimetre_ha": round(zone["perimetre"].area / 1e4, 1), "part_avec_hauteur_pct": round(100 * len(connues) / len(casbah), 1),
        "hauteur_mediane_m": round(float(connues.median()), 1), "altitude_min_m": round(float(sols.min())), "altitude_max_m": round(float(sols.max())),
        "grands_contours": int(grands.sum()), "part_grands_contours_pct": round(100 * casbah.loc[grands, "surface_m2"].sum() / casbah["surface_m2"].sum()),
        "monuments": sorted({MONUMENTS[i][0] for i in complets["id_batiment"] if i in MONUMENTS}),
        "monuments_absents": sorted({noms[0] for i, noms in MONUMENTS.items() if i not in set(complets["id_batiment"])}),
        "octets_max": max(octets), "nb_lignes": {},
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1), "utf-8")
    return rapport


if __name__ == "__main__":
    analyseur = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    analyseur.add_argument("--cache", type=Path, default=Path("cache"))
    analyseur.add_argument("--sortie", type=Path, default=Path("sortie"))
    analyseur.add_argument("--annee", type=int, default=2023, choices=range(2016, 2024))
    options = analyseur.parse_args()
    warnings.filterwarnings("ignore", category=NotGeoreferencedWarning)
    print(json.dumps(calculer(options.annee, options.cache, options.sortie), ensure_ascii=False, indent=1))
