"""Hauteur estimée de chaque bâtiment (Google Open Buildings 2.5D Temporal, images Sentinel-2, 2016 à 2023).

Ce sont des ESTIMATIONS par un modèle, à une résolution réelle d'environ 4 m, jamais des mesures. Un bâtiment sans pixel
exploitable garde une hauteur nulle : aucune valeur n'est inventée.

Bandes du raster : 1 building_fractional_count, 2 building_height (mètres), 3 building_presence (0 à 1, non calibré).
Le fichier est fourni à 0,5 m ; on lit sa vue réduite à 2 m, qui est la moyenne exacte des pixels d'origine.
"""
from __future__ import annotations

import json
import math
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import geopandas as gpd
import numpy as np
import pandas as pd
import rasterio
from rasterio.enums import Resampling
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.windows import from_bounds

from collecter import jetons_s2, lister_objets, telecharger

SEAU = "open-buildings-temporal-data"
BANDE_HAUTEUR, BANDE_PRESENCE = 2, 3
SANS_VALEUR = -99.0
SEUIL_PRESENCE = 0.5
PAS_M = 2.0
BLOC_M = 4_000
MARGE_M = 200
HAUTEUR_MAX_M = 100.0
"""Le modèle de Google ne rend pas de valeur au-delà d'une centaine de mètres."""

COLONNES = ("hauteur_m", "hauteur_p90_m", "hauteur_ecart_type_m", "nb_pixels")


def statistiques_pixels(valeurs: Any, presence: Any | None = None, seuil_presence: float = SEUIL_PRESENCE) -> dict[str, float | int | None]:
    """Statistiques d'un seul bâtiment ; version de référence de `statistiques_par_batiment`."""
    tableau = np.ma.asarray(valeurs, dtype="float64")
    pixels = tableau.filled(np.nan).ravel()
    garde = np.isfinite(pixels) & (pixels > 0)
    if presence is not None:
        confiance = np.ma.asarray(presence, dtype="float64")
        if confiance.shape != tableau.shape:
            raise ValueError("Les bandes hauteur et présence doivent avoir la même forme.")
        garde &= np.nan_to_num(confiance.filled(np.nan).ravel(), nan=-1.0) >= seuil_presence
    valides = pixels[garde]
    if valides.size == 0:
        return {"hauteur_m": None, "hauteur_p90_m": None, "hauteur_ecart_type_m": None, "nb_pixels": 0}
    return {
        "hauteur_m": round(float(np.median(valides)), 1),
        "hauteur_p90_m": round(float(np.percentile(valides, 90)), 1),
        "hauteur_ecart_type_m": round(float(np.std(valides)), 1),
        "nb_pixels": int(valides.size),
    }


def statistiques_par_batiment(numeros: np.ndarray, hauteur: np.ndarray, presence: np.ndarray, seuil_presence: float = SEUIL_PRESENCE) -> pd.DataFrame:
    """Les mêmes statistiques pour tous les bâtiments d'une grille à la fois (`numeros` : 0 = hors bâtiment)."""
    garde = (numeros > 0) & np.isfinite(hauteur) & (hauteur > 0) & (presence >= seuil_presence)
    n, h = numeros[garde], hauteur[garde].astype("float64")
    ordre = np.lexsort((h, n))
    n, h = n[ordre], h[ordre]
    uniques, debuts, tailles = np.unique(n, return_index=True, return_counts=True)

    def centile(q: float) -> np.ndarray:
        rang = debuts + q * (tailles - 1)
        bas = np.floor(rang).astype(int)
        haut = np.minimum(bas + 1, debuts + tailles - 1)
        return h[bas] + (h[haut] - h[bas]) * (rang - bas)

    if uniques.size == 0:
        return pd.DataFrame({c: [] for c in COLONNES}, index=pd.Index([], dtype="int64"))
    moyennes = np.add.reduceat(h, debuts) / tailles
    variances = np.maximum(np.add.reduceat(h * h, debuts) / tailles - moyennes**2, 0)
    return pd.DataFrame(
        {"hauteur_m": centile(0.5).round(1), "hauteur_p90_m": centile(0.9).round(1), "hauteur_ecart_type_m": np.sqrt(variances).round(1), "nb_pixels": tailles},
        index=uniques,
    )


@dataclass(frozen=True)
class Tuile:
    url: str
    ouest: float
    sud: float
    est: float
    nord: float

    def touche(self, ouest: float, sud: float, est: float, nord: float) -> bool:
        return self.ouest < est and self.est > ouest and self.sud < nord and self.nord > sud


def tuiles_du_manifeste(manifeste: dict, epsg: int) -> list[Tuile]:
    """Rasters d'un manifeste Earth Engine, seulement dans la projection demandée."""
    prefixe = manifeste["uriPrefix"].removeprefix("gs://")
    # Le préfixe est coupé au milieu d'un nom de dossier (« …/geotiffs/12 » + « 8fc_2023_06_30/tile_… ») : pas de « / ».
    tuiles = []
    for ensemble in manifeste["tilesets"]:
        if ensemble["crs"] != f"EPSG:{epsg}":
            continue
        for source in ensemble["sources"]:
            repere, taille = source["affineTransform"], source["dimensions"]
            x, y = repere["translateX"], repere["translateY"]
            tuiles.append(Tuile(
                "https://storage.googleapis.com/" + urllib.parse.quote(prefixe + source["uris"][0], safe="/"),
                x, y + repere["scaleY"] * taille["height"], x + repere["scaleX"] * taille["width"], y,
            ))
    return tuiles


def chercher_tuiles(empreintes: gpd.GeoDataFrame, annee: int, cache: Path) -> list[Tuile]:
    epsg = empreintes.crs.to_epsg()
    cadre = empreintes.total_bounds
    geographique = gpd.GeoSeries(gpd.points_from_xy([cadre[0], cadre[2], cadre[0], cadre[2]], [cadre[1], cadre[3], cadre[3], cadre[1]]), crs=empreintes.crs).to_crs(4326).total_bounds
    tuiles: dict[str, Tuile] = {}
    for jeton in jetons_s2(*geographique, niveau=2):
        for nom in lister_objets(SEAU, f"v1/manifests/{jeton}_EPSG_{epsg}_{annee}"):
            fichier = telecharger(f"https://storage.googleapis.com/{SEAU}/{urllib.parse.quote(nom)}", cache / "manifestes" / Path(nom).name)
            for tuile in tuiles_du_manifeste(json.loads(fichier.read_text("utf-8")), epsg):
                if tuile.touche(*cadre):
                    tuiles[tuile.url] = tuile
    if not tuiles:
        raise ValueError(f"Aucun raster de hauteur {annee} (EPSG:{epsg}) pour ce périmètre.")
    return list(tuiles.values())


def lire_bloc(tuiles: list[Tuile], ouest: float, sud: float, est: float, nord: float) -> np.ndarray:
    """Hauteur et présence d'un bloc à 2 m, assemblées depuis toutes les tuiles qui le touchent."""
    largeur, hauteur = round((est - ouest) / PAS_M), round((nord - sud) / PAS_M)
    bloc = np.full((2, hauteur, largeur), np.nan, "float32")
    for tuile in tuiles:
        o, s, e, n = max(ouest, tuile.ouest), max(sud, tuile.sud), min(est, tuile.est), min(nord, tuile.nord)
        if e <= o or n <= s:
            continue
        colonne, ligne = round((o - ouest) / PAS_M), round((nord - n) / PAS_M)
        l, h = round((e - o) / PAS_M), round((n - s) / PAS_M)
        with rasterio.open(f"/vsicurl/{tuile.url}") as raster:
            morceau = raster.read(
                [BANDE_HAUTEUR, BANDE_PRESENCE], window=from_bounds(o, s, e, n, raster.transform),
                out_shape=(2, h, l), resampling=Resampling.average, masked=True,
            ).filled(np.nan)
        cible = bloc[:, ligne:ligne + h, colonne:colonne + l]
        np.copyto(cible, morceau, where=np.isnan(cible))
    return bloc


def enrichir(empreintes: gpd.GeoDataFrame, annee: int, cache: Path, seuil_presence: float = SEUIL_PRESENCE, fils: int = 12) -> gpd.GeoDataFrame:
    """Ajoute les colonnes de hauteur. Lecture à distance par blocs de 4 km, jamais un raster entier."""
    tuiles = chercher_tuiles(empreintes, annee, cache)
    points = empreintes.geometry.representative_point()
    cles = np.stack([(points.x.to_numpy() // BLOC_M).astype(int), (points.y.to_numpy() // BLOC_M).astype(int)], 1)
    geometries = empreintes.geometry.to_numpy()

    def traiter(cle: tuple[int, int]) -> pd.DataFrame:
        indices = np.flatnonzero((cles == cle).all(1))
        ouest, sud = cle[0] * BLOC_M - MARGE_M, cle[1] * BLOC_M - MARGE_M
        est, nord = ouest + BLOC_M + 2 * MARGE_M, sud + BLOC_M + 2 * MARGE_M
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY=4, GDAL_HTTP_RETRY_DELAY=2):
            hauteur, presence = lire_bloc(tuiles, ouest, sud, est, nord)
        repere = from_origin(ouest, nord, PAS_M, PAS_M)
        numeros = rasterize(((geometries[i], k) for k, i in enumerate(indices, 1)), out_shape=hauteur.shape, transform=repere, dtype="int32")
        resultat = statistiques_par_batiment(numeros, hauteur, presence, seuil_presence)
        # Très petits bâtiments, sans aucun centre de pixel : on prend les pixels qu'ils touchent.
        absents = np.setdiff1d(np.arange(1, len(indices) + 1), np.unique(numeros))
        if absents.size:
            petits = rasterize(((geometries[indices[k - 1]], int(k)) for k in absents), out_shape=hauteur.shape, transform=repere, dtype="int32", all_touched=True)
            resultat = pd.concat([resultat, statistiques_par_batiment(petits, hauteur, presence, seuil_presence)])
        resultat.index = indices[resultat.index.to_numpy(dtype=int) - 1]
        return resultat

    blocs = [tuple(int(v) for v in cle) for cle in np.unique(cles, axis=0)]
    with ThreadPoolExecutor(fils) as executeur:
        morceaux = [m for m in executeur.map(traiter, blocs) if len(m)]
    if not morceaux:
        raise ValueError("Aucun bâtiment n'a de hauteur : raster vide ou mal placé.")
    statistiques = pd.concat(morceaux).reindex(range(len(empreintes)))
    for colonne in COLONNES:
        empreintes[colonne] = statistiques[colonne].to_numpy()
    empreintes["nb_pixels"] = empreintes["nb_pixels"].fillna(0).astype("int32")
    if (haut := empreintes["hauteur_m"].max()) > HAUTEUR_MAX_M or math.isnan(haut):
        raise ValueError(f"Hauteur invraisemblable : {haut} m.")
    empreintes["annee_hauteur"] = annee
    return empreintes
