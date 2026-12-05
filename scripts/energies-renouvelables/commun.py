"""
Outils partagés par les calculs du potentiel solaire et du potentiel éolien par wilaya.

Les deux atlas (Global Solar Atlas et Global Wind Atlas, Banque mondiale / ESMAP, CC BY 4.0) publient pour l'Algérie
des grilles GeoTIFF en degrés (EPSG:4326). Chaque grille est lue une fois, par blocs de lignes ; chaque cellule est
rangée dans sa wilaya (contours `wilaya-boundaries` de la donnée `divisions-administratives` de data-dz, GeoAlgeria,
ODbL) et pondérée par sa surface, qui dépend de la latitude.
"""

from __future__ import annotations

import json
import sys
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import rasterize
from rasterio.windows import Window

URL_API = "https://api.data-dz.com"
AGENT = "data-dz-energies-renouvelables/1.0 (+https://github.com/new-algeria/api-dz-backend)"
HAUTEUR_BLOC = 1000
RAYON_TERRE_KM = 6_371.0088
NB_CODES = 256


def telecharger(url: str, destination: Path) -> Path:
    """Télécharge une fois (le fichier en cache est réutilisé), en passant par un fichier temporaire."""
    if destination.exists() and destination.stat().st_size > 0:
        return destination
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporaire = destination.with_suffix(destination.suffix + ".part")
    print(f"Téléchargement de {url}")
    requete = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(requete, timeout=600) as reponse, open(temporaire, "wb") as fichier:
        while bloc := reponse.read(1 << 20):
            fichier.write(bloc)
    temporaire.replace(destination)
    return destination


def charger_wilayas(cache: Path) -> tuple[list[dict], dict[int, dict]]:
    """Contours (GeoJSON) et noms des 69 wilayas, depuis l'API publique de data-dz."""
    base = f"{URL_API}/v1/datasets/divisions-administratives/download"
    contours = telecharger(f"{base}?format=geojson&file=wilaya-boundaries&inline=1", cache / "wilaya-boundaries.geojson")
    noms = telecharger(f"{base}?format=json&file=wilayas&inline=1", cache / "wilayas.json")
    entites = json.loads(contours.read_text(encoding="utf-8"))["features"]
    par_code = {int(w["code"]): w for w in json.loads(noms.read_text(encoding="utf-8"))["wilayas"]}
    codes = sorted(int(e["properties"]["code"]) for e in entites)
    if codes != sorted(par_code) or len(codes) != 69:
        sys.exit(f"Contours et noms des wilayas ne correspondent pas ({len(codes)} contours, {len(par_code)} noms).")
    return entites, par_code


def surface_lignes(transform, hauteur: int, debut: int = 0) -> np.ndarray:
    """Surface (km²) d'une cellule de chaque ligne de la grille (elle diminue avec la latitude)."""
    pas_x, pas_y = abs(transform.a), abs(transform.e)
    latitudes = transform.f - (np.arange(debut, debut + hauteur) + 0.5) * pas_y
    return (np.radians(pas_x) * RAYON_TERRE_KM) * (np.radians(pas_y) * RAYON_TERRE_KM) * np.cos(np.radians(latitudes))


@dataclass
class Statistiques:
    """Somme pondérée par la surface, par code de wilaya, d'une grille (et histogramme facultatif)."""

    somme: np.ndarray = field(default_factory=lambda: np.zeros(NB_CODES))
    surface: np.ndarray = field(default_factory=lambda: np.zeros(NB_CODES))
    # Surface des cellules au-dessus de chaque seuil demandé, par code.
    au_dessus: dict[float, np.ndarray] = field(default_factory=dict)
    # Histogramme (code × classe) pondéré par la surface, si un pas est demandé.
    histogramme: np.ndarray | None = None
    pas_histogramme: float | None = None

    def moyenne(self, code: int) -> float | None:
        return float(self.somme[code] / self.surface[code]) if self.surface[code] > 0 else None

    def moyenne_ensemble(self, codes) -> float | None:
        surface = sum(self.surface[c] for c in codes)
        return float(sum(self.somme[c] for c in codes) / surface) if surface > 0 else None

    def moyenne_haute(self, code: int, part: float) -> float | None:
        """Moyenne des cellules les plus élevées couvrant `part` (ex. 0,1) de la surface de la wilaya."""
        if self.histogramme is None or self.pas_histogramme is None or self.surface[code] <= 0:
            return None
        reste = part * self.surface[code]
        somme = 0.0
        for classe in range(self.histogramme.shape[1] - 1, -1, -1):
            disponible = self.histogramme[code, classe]
            if disponible <= 0:
                continue
            prise = min(disponible, reste)
            somme += prise * (classe + 0.5) * self.pas_histogramme
            reste -= prise
            if reste <= 1e-9:
                break
        return somme / (part * self.surface[code])


class Masques:
    """Wilayas rastérisées une seule fois par grille (même taille et même géoréférencement)."""

    def __init__(self, entites: list[dict]):
        self.entites = entites
        self._cache: dict[tuple, np.ndarray] = {}

    def pour(self, grille) -> np.ndarray:
        cle = (grille.height, grille.width, tuple(grille.transform))
        if cle not in self._cache:
            formes = ((e["geometry"], int(e["properties"]["code"])) for e in self.entites)
            self._cache[cle] = rasterize(formes, out_shape=(grille.height, grille.width), transform=grille.transform, fill=0, dtype="uint8")
        return self._cache[cle]


def statistiques(
    chemin: str,
    masques: Masques,
    plage: tuple[float, float],
    seuils: tuple[float, ...] = (),
    pas_histogramme: float | None = None,
    facteur: float = 1.0,
) -> Statistiques:
    """
    Lit la grille `chemin` (GeoTIFF, éventuellement « zip://archive!fichier ») et additionne par wilaya les valeurs
    valides (finies, dans `plage` une fois multipliées par `facteur`), pondérées par la surface des cellules.
    """
    resultat = Statistiques()
    for seuil in seuils:
        resultat.au_dessus[seuil] = np.zeros(NB_CODES)
    with rasterio.open(chemin) as grille:
        if grille.crs is None or not grille.crs.is_geographic:
            sys.exit(f"Grille inattendue (pas en degrés) : {chemin}")
        masque = masques.pour(grille)
        if pas_histogramme:
            nb_classes = int(np.ceil(plage[1] / pas_histogramme)) + 1
            resultat.histogramme = np.zeros((NB_CODES, nb_classes))
            resultat.pas_histogramme = pas_histogramme
        absente = grille.nodata
        for debut in range(0, grille.height, HAUTEUR_BLOC):
            hauteur = min(HAUTEUR_BLOC, grille.height - debut)
            codes = masque[debut : debut + hauteur]
            if not codes.any():
                continue
            valeurs = grille.read(1, window=Window(0, debut, grille.width, hauteur)).astype(np.float64)
            if absente is not None and np.isfinite(absente):
                valeurs[valeurs == absente] = np.nan
            valeurs *= facteur
            aires = np.broadcast_to(surface_lignes(grille.transform, hauteur, debut)[:, None], valeurs.shape)
            valides = (codes > 0) & np.isfinite(valeurs) & (valeurs >= plage[0]) & (valeurs <= plage[1])
            c, v, a = codes[valides], valeurs[valides], aires[valides]
            resultat.somme += np.bincount(c, weights=v * a, minlength=NB_CODES)
            resultat.surface += np.bincount(c, weights=a, minlength=NB_CODES)
            for seuil in seuils:
                haut = v >= seuil
                resultat.au_dessus[seuil] += np.bincount(c[haut], weights=a[haut], minlength=NB_CODES)
            if resultat.histogramme is not None:
                classes = np.minimum((v / pas_histogramme).astype(np.int64), resultat.histogramme.shape[1] - 1)
                np.add.at(resultat.histogramme, (c, classes), a)
    return resultat


def surfaces_wilayas(chemin: str, masques: Masques) -> np.ndarray:
    """Superficie (km²) de chaque wilaya sur la grille `chemin`, toutes cellules comprises (même sans valeur)."""
    surfaces = np.zeros(NB_CODES)
    with rasterio.open(chemin) as grille:
        masque = masques.pour(grille)
        for debut in range(0, grille.height, HAUTEUR_BLOC):
            hauteur = min(HAUTEUR_BLOC, grille.height - debut)
            codes = masque[debut : debut + hauteur]
            aires = np.broadcast_to(surface_lignes(grille.transform, hauteur, debut)[:, None], codes.shape)
            surfaces += np.bincount(codes.ravel(), weights=aires.ravel(), minlength=NB_CODES)
    return surfaces


def arrondi(valeur: float | None, decimales: int) -> float | int | None:
    """Arrondi ; un entier (1871, pas 1871.0) quand aucune décimale n'est demandée."""
    if valeur is None:
        return None
    return int(round(valeur)) if decimales == 0 else round(valeur, decimales)


def ecrire(sortie: Path, nom: str, lignes: list[dict]) -> None:
    """Écrit `nom`.json et `nom`.csv dans le dossier de sortie."""
    import csv

    sortie.mkdir(parents=True, exist_ok=True)
    (sortie / f"{nom}.json").write_text(json.dumps(lignes, ensure_ascii=False) + "\n", encoding="utf-8")
    with open(sortie / f"{nom}.csv", "w", newline="", encoding="utf-8") as fichier:
        ecrivain = csv.DictWriter(fichier, fieldnames=list(lignes[0]))
        ecrivain.writeheader()
        ecrivain.writerows(lignes)
