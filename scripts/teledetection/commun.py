"""
Outils partagés par les quatre calculs « la Terre vue du ciel » (forêts, occupation du sol, neige, poussières).

Chaque calcul range des cellules d'une grille satellite dans les 69 wilayas (contours `wilaya-boundaries` de la donnée
`divisions-administratives` de data-dz, GeoAlgeria, ODbL) et les pondère par leur surface, qui diminue avec la latitude.
Les grilles grossières (neige et poussières) passent par un cadre commun de 0,05° sur l'Algérie.
"""

from __future__ import annotations

import csv
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
from affine import Affine
from rasterio.features import rasterize

URL_API = "https://api.data-dz.com"
AGENT = "data-dz-teledetection/1.0 (+https://github.com/new-algeria/api-dz-backend)"
RAYON_TERRE_KM = 6_371.0088
NB_CODES = 70  # codes de wilaya 1 à 69, 0 = hors d'Algérie

# Cadre commun de 0,05° (grille « CMG » de MODIS : 3600 × 7200 cellules, coin nord-ouest à −180°, 90°).
PAS = 0.05
OUEST, EST, SUD, NORD = -9.0, 12.5, 18.5, 37.5
LARGEUR = round((EST - OUEST) / PAS)  # 430
HAUTEUR = round((NORD - SUD) / PAS)  # 380
TRANSFORM = Affine(PAS, 0, OUEST, 0, -PAS, NORD)
LIGNE_CMG, COLONNE_CMG = round((90 - NORD) / PAS), round((OUEST + 180) / PAS)

MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]


# --- Réseau -------------------------------------------------------------------------------------------------------


def jeton() -> str | None:
    """Jeton NASA Earthdata (secret EARTHDATA_TOKEN), sans espaces ni « Bearer » copié par erreur avec lui."""
    valeur = (os.environ.get("EARTHDATA_TOKEN") or "").strip().strip('"').strip("'").strip()
    valeur = re.sub(r"^bearer\s+", "", valeur, flags=re.I).strip()
    return valeur or None


AIDE_JETON = """Le serveur de la NASA refuse le jeton EARTHDATA_TOKEN ({cause}). À vérifier, dans l'ordre :
  1. Le secret contient seulement le jeton (une longue chaîne « eyJ… »), sans « Bearer », sans guillemets.
  2. Le jeton vient de https://urs.earthdata.nasa.gov → « Generate Token » et n'a pas expiré (60 jours au plus).
  3. Le compte Earthdata a autorisé l'application du serveur concerné (pour la neige : « NSIDC_DATAPOOL_OPS » ou
     « nsidc-cumulus-prod », en ouvrant une fois https://nsidc.org/data/mod10cm et en téléchargeant un fichier).
Après correction, remplacer le secret GitHub EARTHDATA_TOKEN et relancer."""


class RedirectionSansConnexion(urllib.request.HTTPRedirectHandler):
    """
    Avec le jeton : une redirection vers la page de connexion Earthdata veut dire « jeton refusé » (on s'arrête) ;
    une redirection vers un lien signé (S3 de la NASA) est suivie, sans renvoyer le jeton à un autre serveur.
    """

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if "urs.earthdata.nasa.gov" in newurl:
            return None
        nouvelle = super().redirect_request(req, fp, code, msg, headers, newurl)
        if nouvelle is not None and urllib.parse.urlsplit(newurl).netloc != urllib.parse.urlsplit(req.full_url).netloc:
            nouvelle.remove_header("Authorization")
        return nouvelle


OUVREUR_JETON = urllib.request.build_opener(RedirectionSansConnexion)


def ouvrir(url: str, avec_jeton: bool = False, delai: int = 300, essais: int = 4):
    """
    Ouvre une adresse ; nouvel essai après un délai dépassé, une coupure ou une erreur 5xx (serveurs publics lents).
    Avec le jeton, un refus (401, 403, renvoi vers la connexion) arrête le calcul avec l'aide ci-dessus.
    """
    entetes = {"User-Agent": AGENT}
    if avec_jeton:
        if not jeton():
            sys.exit("Variable EARTHDATA_TOKEN absente : jeton NASA Earthdata nécessaire.")
        entetes["Authorization"] = f"Bearer {jeton()}"
    for essai in range(1, essais + 1):
        demande = urllib.request.Request(url, headers=entetes)
        try:
            return (OUVREUR_JETON if avec_jeton else urllib.request.build_opener()).open(demande, timeout=delai)
        except urllib.error.HTTPError as erreur:
            if avec_jeton and erreur.code in (301, 302, 303, 307, 308, 401, 403):
                destination = erreur.headers.get("Location", "")
                sys.exit(AIDE_JETON.format(cause=f"HTTP {erreur.code}" + (f" vers {destination.split('?')[0]}" if destination else "")))
            if erreur.code < 500 or essai == essais:
                raise
            cause = f"HTTP {erreur.code}"
        except (urllib.error.URLError, TimeoutError, ConnectionError) as erreur:
            if essai == essais:
                raise
            cause = str(getattr(erreur, "reason", erreur))
        attente = 20 * essai
        print(f"{url.split('?')[0]} : {cause}, nouvel essai dans {attente} s ({essai}/{essais - 1}).")
        time.sleep(attente)
    raise RuntimeError("inaccessible")  # pour les vérificateurs de types : la boucle lève ou renvoie toujours


def lire_texte(url: str, avec_jeton: bool = False, delai: int = 300) -> str:
    with ouvrir(url, avec_jeton, delai) as reponse:
        return reponse.read().decode("utf-8", "replace")


def telecharger(url: str, destination: Path, avec_jeton: bool = False) -> Path:
    """Télécharge une fois (le fichier en cache est réutilisé), en passant par un fichier temporaire."""
    if destination.exists() and destination.stat().st_size > 0:
        return destination
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporaire = destination.with_suffix(destination.suffix + ".part")
    print(f"Téléchargement de {url.split('?')[0]}")
    with ouvrir(url, avec_jeton, delai=900) as reponse:
        if avec_jeton and "html" in reponse.headers.get("Content-Type", ""):
            sys.exit(AIDE_JETON.format(cause="page HTML de connexion reçue"))
        with open(temporaire, "wb") as fichier:
            while bloc := reponse.read(1 << 20):
                fichier.write(bloc)
    temporaire.replace(destination)
    return destination


# --- Wilayas et surfaces ------------------------------------------------------------------------------------------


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


def emprise(geometrie: dict) -> tuple[float, float, float, float]:
    """(ouest, sud, est, nord) d'un Polygon ou MultiPolygon GeoJSON."""
    points = np.array([p for anneau in _anneaux(geometrie) for p in anneau], dtype=np.float64)
    return float(points[:, 0].min()), float(points[:, 1].min()), float(points[:, 0].max()), float(points[:, 1].max())


def _anneaux(geometrie: dict):
    if geometrie["type"] == "Polygon":
        yield from geometrie["coordinates"]
    elif geometrie["type"] == "MultiPolygon":
        for polygone in geometrie["coordinates"]:
            yield from polygone


class Wilayas:
    """Contours prêts à rastériser sur n'importe quelle fenêtre (seules les wilayas qui la touchent sont tracées)."""

    def __init__(self, entites: list[dict]):
        self.formes = [(e["geometry"], int(e["properties"]["code"]), emprise(e["geometry"])) for e in entites]
        self.ouest = min(f[2][0] for f in self.formes)
        self.sud = min(f[2][1] for f in self.formes)
        self.est = max(f[2][2] for f in self.formes)
        self.nord = max(f[2][3] for f in self.formes)

    def touche(self, ouest: float, sud: float, est: float, nord: float) -> bool:
        return not (est < self.ouest or ouest > self.est or nord < self.sud or sud > self.nord)

    def codes(self, hauteur: int, largeur: int, transform: Affine) -> np.ndarray:
        """Code de wilaya de chaque cellule (centre de la cellule dans le contour), 0 ailleurs."""
        ouest, nord = transform.c, transform.f
        est, sud = ouest + largeur * transform.a, nord + hauteur * transform.e
        formes = [(g, c) for g, c, (o, s, e, n) in self.formes if not (e < ouest or o > est or n < sud or s > nord)]
        if not formes:
            return np.zeros((hauteur, largeur), dtype=np.uint8)
        return rasterize(formes, out_shape=(hauteur, largeur), transform=transform, fill=0, dtype="uint8")


def surface_lignes(transform: Affine, hauteur: int, debut: int = 0) -> np.ndarray:
    """Surface (km²) d'une cellule de chaque ligne d'une grille en degrés (elle diminue avec la latitude)."""
    pas_x, pas_y = abs(transform.a), abs(transform.e)
    latitudes = transform.f - (np.arange(debut, debut + hauteur) + 0.5) * pas_y
    return (np.radians(pas_x) * RAYON_TERRE_KM) * (np.radians(pas_y) * RAYON_TERRE_KM) * np.cos(np.radians(latitudes))


def surface_cellules() -> np.ndarray:
    """Surface (km²) de chaque cellule du cadre commun de 0,05°."""
    return np.repeat(surface_lignes(TRANSFORM, HAUTEUR)[:, None], LARGEUR, axis=1)


def par_code(valeurs: np.ndarray, aires: np.ndarray, codes: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Moyenne pondérée par code de wilaya (NaN sans valeur) et part de la surface de la wilaya qui a une valeur."""
    valide = np.isfinite(valeurs) & (codes > 0)
    poids = np.where(valide, aires, 0.0)
    somme = np.bincount(codes.ravel(), weights=(np.where(valide, valeurs, 0.0) * poids).ravel(), minlength=NB_CODES)
    surface_valide = np.bincount(codes.ravel(), weights=poids.ravel(), minlength=NB_CODES)
    surface = np.bincount(codes.ravel(), weights=np.where(codes > 0, aires, 0.0).ravel(), minlength=NB_CODES)
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(surface_valide > 0, somme / surface_valide, np.nan), np.where(surface > 0, surface_valide / surface, 0.0)


def moyenne_ponderee(valeurs: np.ndarray, aires: np.ndarray, masque: np.ndarray) -> float | None:
    valide = masque & np.isfinite(valeurs)
    if not valide.any():
        return None
    return float((valeurs[valide] * aires[valide]).sum() / aires[valide].sum())


def agrandir(grille: np.ndarray, facteur: int) -> np.ndarray:
    """Chaque cellule d'une grille grossière recopiée en facteur × facteur cellules du cadre de 0,05°."""
    return np.repeat(np.repeat(grille, facteur, axis=0), facteur, axis=1)


# --- Sorties ------------------------------------------------------------------------------------------------------


def arrondi(valeur, decimales: int):
    """Arrondi ; un entier (1871, pas 1871.0) quand aucune décimale n'est demandée ; None si absent ou infini."""
    if valeur is None or not np.isfinite(valeur):
        return None
    return int(round(float(valeur))) if decimales == 0 else round(float(valeur), decimales)


def ecart_pct(valeur, normale):
    if valeur is None or normale is None or not np.isfinite(valeur) or not np.isfinite(normale) or normale <= 0:
        return None
    return (valeur - normale) / normale * 100


def ecrire(sortie: Path, nom: str, lignes: list[dict]) -> None:
    """Écrit `nom`.json et `nom`.csv dans le dossier de sortie."""
    if not lignes:
        sys.exit(f"Fichier {nom} vide.")
    sortie.mkdir(parents=True, exist_ok=True)
    (sortie / f"{nom}.json").write_text(json.dumps(lignes, ensure_ascii=False) + "\n", encoding="utf-8")
    with open(sortie / f"{nom}.csv", "w", newline="", encoding="utf-8") as fichier:
        ecrivain = csv.DictWriter(fichier, fieldnames=list(lignes[0]))
        ecrivain.writeheader()
        ecrivain.writerows(lignes)


def ecrire_rapport(sortie: Path, rapport: dict) -> None:
    sortie.mkdir(parents=True, exist_ok=True)
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(rapport, ensure_ascii=False, indent=2)[:6000])


def ligne_wilaya(code: int, noms: dict[int, dict]) -> dict:
    """Début commun des lignes par wilaya."""
    return {"code_wilaya": f"{code:02d}", "wilaya": noms[code]["name_fr"], "wilaya_ar": noms[code].get("name_ar")}
