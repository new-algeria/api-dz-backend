"""Contours de la Casbah d'Alger : bâtiments, périmètre et trait de côte d'OpenStreetMap, repris du jeu ouvert d'Overture
Maps (fichiers GeoParquet publics, sans clé), ODbL 1.0.

Le robot ne lit que le petit cadre utile : quelques secondes, jamais les fichiers mondiaux entiers.
"""
from __future__ import annotations

import os
import urllib.parse
from pathlib import Path

import geopandas as gpd
import numpy as np
import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import pyarrow.parquet as pq
import shapely

SEAU, REGION = "overturemaps-us-west-2", "us-west-2"
CADRE = (3.050, 36.776, 3.070, 36.794)
CENTRE = (3.0606, 36.7857)
"""Centre de la maquette : entre la Citadelle et la mer."""
RAYON_M = 570
REPERE = f"+proj=tmerc +lat_0={CENTRE[1]} +lon_0={CENTRE[0]} +k=1 +ellps=WGS84 +units=m +no_defs"
"""Mètres vers l'est et le nord géographique depuis le centre, sans déformation sensible à cette échelle."""
SURFACE_MIN_M2 = 8
"""En dessous : kiosques, guérites et erreurs de dessin."""
NOM_PERIMETRE = "Casbah d'Alger"


def _stockage() -> fs.S3FileSystem:
    options = {}
    if adresse := os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy"):
        p = urllib.parse.urlparse(adresse)
        options["proxy_options"] = {"scheme": p.scheme, "host": p.hostname, "port": p.port}
        if p.username:
            options["proxy_options"] |= {"username": urllib.parse.unquote(p.username), "password": urllib.parse.unquote(p.password or "")}
    return fs.S3FileSystem(anonymous=True, region=REGION, **options)


def derniere_edition(stockage: fs.FileSystem) -> str:
    """Overture ne garde que ses dernières éditions (`2026-12-16.0`) : on prend toujours la plus récente."""
    dossiers = [i.base_name for i in stockage.get_file_info(fs.FileSelector(f"{SEAU}/release")) if i.type == fs.FileType.Directory]
    if not dossiers:
        raise ValueError("Aucune édition d'Overture Maps trouvée.")
    return max(dossiers)


def telecharger(cache: Path) -> tuple[str, dict[str, Path]]:
    """Les trois couches utiles, réduites au cadre ; relues du cache si l'édition n'a pas changé."""
    stockage = _stockage()
    edition = derniere_edition(stockage)
    ouest, sud, est, nord = CADRE
    b = lambda champ: pc.field("bbox", champ)  # noqa: E731
    filtre = (b("xmin") < est) & (b("xmax") > ouest) & (b("ymin") < nord) & (b("ymax") > sud)
    fichiers = {}
    cache.mkdir(parents=True, exist_ok=True)
    for nom, theme, genre in (("batiments", "buildings", "building"), ("usages", "base", "land_use"), ("eaux", "base", "water")):
        fichiers[nom] = cache / f"{nom}-{edition}.parquet"
        if fichiers[nom].exists():
            continue
        jeu = ds.dataset(f"{SEAU}/release/{edition}/theme={theme}/type={genre}/", filesystem=stockage, format="parquet")
        colonnes = [c for c in ("id", "sources", "names", "subtype", "class", "level", "geometry") if c in jeu.schema.names]
        pq.write_table(jeu.to_table(filter=filtre, columns=colonnes), fichiers[nom])
    return edition, fichiers


def _lire(chemin: Path) -> tuple[list[dict], gpd.GeoSeries]:
    lignes = pq.read_table(chemin).to_pylist()
    return lignes, gpd.GeoSeries(shapely.from_wkb([l["geometry"] for l in lignes]), crs=4326).to_crs(REPERE)


def identifiant_osm(ligne: dict) -> str | None:
    """`w123456` si le contour vient d'OpenStreetMap, sinon rien (détections automatiques d'autres sources)."""
    for source in ligne.get("sources") or []:
        if source.get("dataset") == "OpenStreetMap" and source.get("record_id"):
            return source["record_id"].split("@")[0]
    return None


def noms(ligne: dict) -> set[str]:
    n = ligne.get("names") or {}
    return {v for v in [n.get("primary"), *(valeur for _, valeur in n.get("common") or [])] if v}


def socle() -> shapely.Polygon:
    """Le disque de la maquette."""
    return shapely.Point(0, 0).buffer(RAYON_M, quad_segs=48)


def collecter(cache: Path) -> dict:
    edition, fichiers = telecharger(cache)

    lignes, contours = _lire(fichiers["usages"])
    trouves = [g for l, g in zip(lignes, contours) if NOM_PERIMETRE in noms(l) and g.geom_type in ("Polygon", "MultiPolygon")]
    if len(trouves) != 1:
        raise ValueError(f"Contour « {NOM_PERIMETRE} » d'OpenStreetMap : {len(trouves)} trouvé(s), un seul attendu.")
    perimetre = shapely.make_valid(trouves[0])

    lignes, contours = _lire(fichiers["eaux"])
    mers = [shapely.make_valid(g) for l, g in zip(lignes, contours) if l.get("class") == "ocean"]
    disque = socle()
    # Petite ouverture : deux quais qui ne se touchent que par un point donneraient un volume non fermé.
    terre = (disque.difference(shapely.union_all(mers)) if mers else disque).buffer(-1).buffer(1)
    mer = disque.difference(terre).buffer(-1).buffer(1)

    lignes, contours = _lire(fichiers["batiments"])
    ids = np.array([identifiant_osm(l) or "" for l in lignes])
    dessous = np.array([(l.get("level") or 0) < 0 for l in lignes])
    batiments = gpd.GeoDataFrame({"id_batiment": ids}, geometry=contours)
    batiments["geometry"] = shapely.make_valid(batiments.geometry.to_numpy())
    batiments["surface_m2"] = batiments.area
    points = shapely.point_on_surface(batiments.geometry.to_numpy())
    garde = (ids != "") & ~dessous & (batiments["surface_m2"] >= SURFACE_MIN_M2) & batiments.within(disque) & shapely.contains(terre, points)
    batiments = batiments[garde].copy()
    batiments["casbah"] = shapely.contains(perimetre, points[garde])
    batiments["patios"] = [sum(len(p.interiors) for p in shapely.get_parts(g) if p.geom_type == "Polygon") for g in batiments.geometry]
    batiments = batiments.sort_values("id_batiment").drop_duplicates("id_batiment").reset_index(drop=True)
    return {"edition": edition, "batiments": batiments, "perimetre": perimetre, "terre": terre, "mer": mer}
