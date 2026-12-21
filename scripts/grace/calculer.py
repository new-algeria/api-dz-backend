"""
Nappes et réserves d'eau vues par satellite : satellites GRACE (2002–2017) et GRACE-FO (depuis 2018) de la NASA et du
centre allemand GFZ, solution « mascons » du JPL (RL06.3, version 4, « CRI » : meilleure séparation terre / mer).

- Le fichier (NetCDF, une grille de 0,5° pour chaque mois depuis avril 2002, ≈ 300 Mo) est trouvé par le moteur de
  recherche public CMR de la NASA, puis téléchargé chez PO.DAAC avec le jeton Earthdata (secret EARTHDATA_TOKEN, le même
  que pour la neige, la végétation et les lumières de la nuit). Il change de nom chaque mois (dernier mois dans le nom).
- Chaque cellule donne l'écart de la masse d'eau stockée (nappes, sols, lacs, neige) à la moyenne 2004–2009, en
  centimètres d'eau (« lwe_thickness »). La résolution réelle est d'environ 300 km (mascons de 3°) : une wilaya reçoit la
  moyenne des cellules qui la couvrent, ce qui lisse les petites wilayas.
- Les cellules de 0,5° sont recopiées dans le cadre commun de 0,05° (scripts/teledetection/commun.py), puis moyennées
  dans chaque wilaya en pondérant par la surface. Volumes : centimètres × surface (1 cm sur 1 000 km² = 0,01 km³).
- Mois absents (pannes de batterie de GRACE, écart de juillet 2017 à mai 2018 entre les deux missions) : jamais
  complétés.

    EARTHDATA_TOKEN=… python scripts/grace/calculer.py [--cache D] [--sortie D] [--fichier CHEMIN.nc]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import date, timedelta
from pathlib import Path

import numpy as np

DOSSIER = Path(__file__).resolve().parent
sys.path.insert(0, str(DOSSIER.parent / "teledetection"))

from commun import (  # noqa: E402  (scripts/teledetection/commun.py)
    EST,
    HAUTEUR,
    LARGEUR,
    NB_CODES,
    NORD,
    OUEST,
    SUD,
    TRANSFORM,
    Wilayas,
    agrandir,
    arrondi,
    charger_wilayas,
    ecrire,
    ecrire_rapport,
    jeton,
    ligne_wilaya,
    lire_texte,
    par_code,
    surface_cellules,
    telecharger,
)

COLLECTIONS = ["TELLUS_GRAC-GRFO_MASCON_CRI_GRID_RL06.3_V4", "TELLUS_GRAC-GRFO_MASCON_CRI_GRID_RL06.1_V3"]
URL_CMR = "https://cmr.earthdata.nasa.gov/search/granules.json?provider=POCLOUD&page_size=200&short_name={}"
PAS_GRACE = 0.5
FACTEUR = round(PAS_GRACE / 0.05)  # 10
ORIGINE = date(2002, 1, 1)
MOTIF_FICHIER = re.compile(r"GRCTellus\.JPL\.(\d{6})_(\d{6})\..*\.nc$")
REFERENCE = 2003  # première année complète : point de départ des variations
MOIS_MIN_ANNEE = 6  # une année n'est publiée que si au moins 6 mois sont mesurés
INDICATEUR_CM = "Eau stockée : écart à la moyenne 2004–2009"
INDICATEUR_KM3 = "Eau stockée : variation depuis 2003"


# --- Fichier ------------------------------------------------------------------------------------------------------


def fichier_le_plus_recent(texte_cmr: str) -> str | None:
    """Réponse JSON du CMR → lien HTTPS du fichier mensuel global le plus récent (dernier mois dans le nom)."""
    liens: dict[str, str] = {}
    for entree in json.loads(texte_cmr).get("feed", {}).get("entry", []):
        for lien in entree.get("links", []):
            adresse = lien.get("href", "")
            trouve = MOTIF_FICHIER.search(adresse.split("?")[0])
            if adresse.startswith("https://") and trouve:
                liens[trouve.group(2) + trouve.group(1)] = adresse
    return liens[max(liens)] if liens else None


def trouver_fichier() -> str:
    for collection in COLLECTIONS:
        lien = fichier_le_plus_recent(lire_texte(URL_CMR.format(collection), delai=120))
        if lien:
            print(f"CMR : {collection} → {lien.rsplit('/', 1)[-1]}")
            return lien
        print(f"CMR : aucun fichier dans {collection}, collection suivante.")
    sys.exit("Le CMR ne renvoie aucun fichier de mascons GRACE du JPL.")


# --- Lecture ------------------------------------------------------------------------------------------------------


def mois_de(jours: float) -> str:
    """Milieu de la période d'un champ mensuel (jours depuis le 1er janvier 2002) → « AAAA-MM »."""
    return (ORIGINE + timedelta(days=float(jours))).strftime("%Y-%m")


def decouper(latitudes: np.ndarray, longitudes: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """
    Indices des lignes (du nord au sud) et des colonnes (d'ouest en est) de la grille de 0,5° qui couvrent le cadre de
    l'Algérie. Longitudes de 0 à 360 ou de −180 à 180 ; latitudes croissantes ou décroissantes.
    """
    lon = np.where(longitudes > 180, longitudes - 360, longitudes)
    lignes = np.where((latitudes > SUD) & (latitudes < NORD))[0]
    colonnes = np.where((lon > OUEST) & (lon < EST))[0]
    lignes = lignes[np.argsort(-latitudes[lignes])]
    colonnes = colonnes[np.argsort(lon[colonnes])]
    attendu = (round((NORD - SUD) / PAS_GRACE), round((EST - OUEST) / PAS_GRACE))
    if (len(lignes), len(colonnes)) != attendu:
        sys.exit(f"Grille inattendue : {len(lignes)} × {len(colonnes)} cellules sur l'Algérie au lieu de {attendu}.")
    return lignes, colonnes


def lire_grace(chemin: Path) -> tuple[list[str], np.ndarray]:
    """Mois (« AAAA-MM ») et grilles (mois × 38 × 43, cm, NaN si absent) sur le cadre de l'Algérie."""
    import h5py

    with h5py.File(chemin, "r") as f:
        latitudes, longitudes, temps = f["lat"][:], f["lon"][:], f["time"][:]
        unite = f["time"].attrs.get("units", b"")
        unite = unite.decode() if isinstance(unite, bytes) else str(unite)
        if "2002-01-01" not in unite:
            sys.exit(f"Unité de temps inattendue : {unite!r}.")
        variable = f["lwe_thickness"]
        if tuple(variable.shape) != (len(temps), len(latitudes), len(longitudes)):
            sys.exit(f"Forme inattendue de lwe_thickness : {variable.shape}.")
        lignes, colonnes = decouper(latitudes, longitudes)
        # h5py lit un bloc contigu ; on découpe ensuite (lignes et colonnes peuvent être dans le désordre).
        l0, l1, c0, c1 = lignes.min(), lignes.max() + 1, colonnes.min(), colonnes.max() + 1
        if c1 - c0 > len(colonnes):  # cadre à cheval sur le méridien 0 dans une grille de 0 à 360
            bloc = variable[:, l0:l1, :]
            bloc = bloc[:, lignes - l0, :][:, :, colonnes]
        else:
            bloc = variable[:, l0:l1, c0:c1][:, lignes - l0, :][:, :, colonnes - c0]
        bloc = bloc.astype(np.float64)
        remplissage = variable.attrs.get("_FillValue")
        if remplissage is not None:
            bloc[bloc == float(np.asarray(remplissage).ravel()[0])] = np.nan
        echelle = variable.attrs.get("scale_factor")
        if echelle is not None:
            bloc *= float(np.asarray(echelle).ravel()[0])
        bloc[np.abs(bloc) > 1e4] = np.nan
    return [mois_de(t) for t in temps], bloc


def regrouper_mois(mois: list[str], grilles: np.ndarray) -> tuple[list[str], np.ndarray]:
    """Deux champs datés du même mois (rare, autour des pannes) : moyenne des deux."""
    uniques = sorted(set(mois))
    if len(uniques) == len(mois):
        ordre = np.argsort(mois)
        return [mois[i] for i in ordre], grilles[ordre]
    return uniques, np.stack([np.nanmean(grilles[[i for i, m in enumerate(mois) if m == u]], axis=0) for u in uniques])


# --- Calculs ------------------------------------------------------------------------------------------------------


def annee_decimale(cle: str) -> float:
    annee, mois = int(cle[:4]), int(cle[5:7])
    return annee + (mois - 0.5) / 12


def tendance(mois: list[str], valeurs: np.ndarray) -> float | None:
    """Pente (unité par an) de la droite des moindres carrés ; None avec moins de 24 mois mesurés."""
    x = np.array([annee_decimale(m) for m in mois])
    valide = np.isfinite(valeurs)
    if valide.sum() < 24:
        return None
    return float(np.polyfit(x[valide], valeurs[valide], 1)[0])


def moyennes_annuelles(mois: list[str], valeurs: np.ndarray) -> dict[int, tuple[float, int]]:
    """{année : (moyenne, nombre de mois mesurés)} pour les années d'au moins MOIS_MIN_ANNEE mois."""
    par_annee: dict[int, list[float]] = {}
    for cle, valeur in zip(mois, valeurs):
        if np.isfinite(valeur):
            par_annee.setdefault(int(cle[:4]), []).append(float(valeur))
    return {a: (float(np.mean(v)), len(v)) for a, v in sorted(par_annee.items()) if len(v) >= MOIS_MIN_ANNEE}


def km3(cm: float | None, surface_km2: float) -> float | None:
    """Centimètres d'eau sur une surface (km²) → km³."""
    return None if cm is None or not np.isfinite(cm) else cm * 1e-5 * surface_km2


# --- Programme ----------------------------------------------------------------------------------------------------


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie")
    arguments.add_argument("--fichier", type=Path, help="fichier NetCDF déjà téléchargé (essai local)")
    options = arguments.parse_args()
    cache, sortie = options.cache, options.sortie

    if options.fichier:
        chemin, nom = options.fichier, options.fichier.name
    else:
        lien = trouver_fichier()
        nom = lien.rsplit("/", 1)[-1]
        if not (cache / nom).exists() and not jeton():
            sys.exit("Variable EARTHDATA_TOKEN absente : jeton NASA Earthdata nécessaire pour PO.DAAC.")
        chemin = telecharger(lien, cache / nom, avec_jeton=True)
    mois, grilles = regrouper_mois(*lire_grace(chemin))
    print(f"{len(mois)} mois, {mois[0]} → {mois[-1]}.")

    entites, noms = charger_wilayas(cache)
    codes = Wilayas(entites).codes(HAUTEUR, LARGEUR, TRANSFORM)
    aires = surface_cellules()
    surfaces = np.bincount(codes.ravel(), weights=np.where(codes > 0, aires, 0.0).ravel(), minlength=NB_CODES)
    surface_algerie = float(surfaces[1:].sum())

    # Anomalie (cm) de chaque wilaya (indices 1 à 69) et du pays, mois par mois.
    par_wilaya = np.full((len(mois), NB_CODES), np.nan)
    national = np.full(len(mois), np.nan)
    for i, grille in enumerate(grilles):
        fine = agrandir(grille, FACTEUR)
        par_wilaya[i], couverture = par_code(fine, aires, codes)
        if np.isfinite(fine[codes > 0]).mean() > 0.95:
            national[i] = float(np.nansum(np.where(codes > 0, fine * aires, 0.0)) / np.sum(np.where((codes > 0) & np.isfinite(fine), aires, 0.0)))
        else:
            par_wilaya[i] = np.nan  # mois incomplet sur l'Algérie : écarté partout
    garder = np.isfinite(national)
    if (~garder).any():
        print(f"{int((~garder).sum())} mois incomplets sur l'Algérie écartés.")
    mois = [m for m, g in zip(mois, garder) if g]
    par_wilaya, national = par_wilaya[garder], national[garder]
    if len(mois) < 150:
        sys.exit(f"Trop peu de mois mesurés : {len(mois)}.")

    annuel_national = moyennes_annuelles(mois, national)
    if REFERENCE not in annuel_national:
        sys.exit(f"Année de référence {REFERENCE} absente.")
    derniere_complete = max(a for a, (_, n) in annuel_national.items() if n >= 10)

    lignes_annuelles: list[dict] = []
    tendances: list[dict] = []
    mensuelles: list[dict] = []
    for code in sorted(noms):
        serie = par_wilaya[:, code]
        annuel = moyennes_annuelles(mois, serie)
        reference = annuel[REFERENCE][0]
        pente = tendance(mois, serie)
        for annee, (moyenne, nb) in annuel.items():
            lignes_annuelles.append({
                **ligne_wilaya(code, noms),
                "annee": annee,
                "eau_stockee_ecart_cm": arrondi(moyenne, 2),
                "variation_depuis_2003_cm": arrondi(moyenne - reference, 2),
                "variation_depuis_2003_km3": arrondi(km3(moyenne - reference, surfaces[code]), 3),
                "nb_mois_mesures": nb,
            })
        variation = annuel[derniere_complete][0] - reference if derniere_complete in annuel else None
        tendances.append({
            **ligne_wilaya(code, noms),
            "tendance_cm_par_an": arrondi(pente, 3),
            "tendance_km3_par_an": arrondi(km3(pente, surfaces[code]), 4),
            "variation_2003_derniere_annee_cm": arrondi(variation, 2),
            "variation_2003_derniere_annee_km3": arrondi(km3(variation, surfaces[code]), 3),
            "surface_km2": arrondi(surfaces[code], 0),
        })
        mensuelles += [
            {"code_wilaya": f"{code:02d}", "wilaya": noms[code]["name_fr"], "date": m, "eau_stockee_ecart_cm": arrondi(v, 2)}
            for m, v in zip(mois, serie) if np.isfinite(v)
        ]

    reference_nationale = annuel_national[REFERENCE][0]
    nationale = []
    for m, v in zip(mois, national):
        nationale += [
            {"date": m, "indicateur": INDICATEUR_CM, "valeur": arrondi(v, 2), "unite": "cm"},
            {"date": m, "indicateur": INDICATEUR_KM3, "valeur": arrondi(km3(v - reference_nationale, surface_algerie), 1), "unite": "km³"},
        ]
    pente_nationale = tendance(mois, national)
    variation_nationale = annuel_national[derniere_complete][0] - reference_nationale

    ecrire(sortie, "reserves-eau-tendances-wilayas", tendances)
    ecrire(sortie, "reserves-eau-wilayas", lignes_annuelles)
    ecrire(sortie, "reserves-eau-nationale", nationale)
    ecrire(sortie, "reserves-eau-mensuelle-wilayas", mensuelles)

    tri = sorted((t for t in tendances if t["tendance_cm_par_an"] is not None), key=lambda t: t["tendance_cm_par_an"])
    ecrire_rapport(sortie, {
        "fichier": nom,
        "premier_mois": mois[0],
        "dernier_mois": mois[-1],
        "nb_mois": len(mois),
        "derniere_annee_complete": derniere_complete,
        "surface_algerie_km2": arrondi(surface_algerie, 0),
        "tendance_nationale_cm_par_an": arrondi(pente_nationale, 3),
        "tendance_nationale_km3_par_an": arrondi(km3(pente_nationale, surface_algerie), 2),
        "variation_nationale_cm": arrondi(variation_nationale, 2),
        "variation_nationale_km3": arrondi(km3(variation_nationale, surface_algerie), 1),
        "baisses_les_plus_fortes": [{"wilaya": t["wilaya"], "tendance_cm_par_an": t["tendance_cm_par_an"]} for t in tri[:3]],
        "hausses_les_plus_fortes": [{"wilaya": t["wilaya"], "tendance_cm_par_an": t["tendance_cm_par_an"]} for t in tri[::-1][:3]],
        "nb_wilayas_en_baisse": sum(1 for t in tri if t["tendance_cm_par_an"] < 0),
        "nb_lignes": {
            "reserves-eau-tendances-wilayas": len(tendances),
            "reserves-eau-wilayas": len(lignes_annuelles),
            "reserves-eau-nationale": len(nationale),
            "reserves-eau-mensuelle-wilayas": len(mensuelles),
        },
    })


if __name__ == "__main__":
    main()
