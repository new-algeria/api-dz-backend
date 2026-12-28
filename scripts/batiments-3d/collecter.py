"""Collecte des empreintes Open Buildings v3 et des rasters de hauteur Temporal pour une AOI GeoJSON."""
from __future__ import annotations

import argparse
import json
import urllib.parse
import urllib.request
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import rasterio
from rasterio.mask import mask
from rasterio.merge import merge
from shapely import from_wkt
from shapely.geometry import Polygon, mapping
from shapely.ops import transform as transform_geometry
from s2sphere import Cell, CellId, LatLng, LatLngRect, RegionCoverer

AGENT = "data-dz-batiments-3d/0.1 (+https://github.com/new-algeria/api-dz-backend)"
BUCKET = "open-buildings-temporal-data"
TOKENS_V3 = ("0d9", "125", "119", "13b", "0e7", "121", "0dd", "117", "12f", "0d1",
             "0d7", "0db", "0df", "123", "11f", "131", "129", "13d", "127")
URL_V3 = "https://storage.googleapis.com/open-buildings-data/v3/polygons_s2_level_4_gzip/{token}_buildings.csv.gz"


def telecharger(url: str, destination: Path) -> Path:
    if destination.exists() and destination.stat().st_size:
        return destination
    destination.parent.mkdir(parents=True, exist_ok=True)
    part = destination.with_suffix(destination.suffix + ".part")
    try:
        req = urllib.request.Request(url, headers={"User-Agent": AGENT})
        with urllib.request.urlopen(req, timeout=180) as src, part.open("wb") as dst:
            while bloc := src.read(1 << 20):
                dst.write(bloc)
        part.replace(destination)
    except Exception:
        part.unlink(missing_ok=True)
        raise
    return destination


def preparer_aoi(wilaya: str, codes: str | None, cache: Path, destination: Path | None = None) -> None:
    url = (
        "https://api.data-dz.com/v1/datasets/divisions-administratives/download"
        "?format=geojson&file=commune-boundaries&inline=1"
    )
    contours_path = telecharger(url, cache / "commune-boundaries.geojson")
    contours = gpd.read_file(contours_path)
    requis = {"code_commune", "wilaya_code", "name_fr"}
    if not requis.issubset(contours.columns):
        raise ValueError(f"Colonnes manquantes dans commune-boundaries : {sorted(requis - set(contours.columns))}")
    code_wilaya = str(int(wilaya))
    communes = contours[contours["wilaya_code"].astype(str).str.lstrip("0") == code_wilaya]
    if communes.empty:
        raise ValueError(f"Aucune commune pour la wilaya {code_wilaya}.")
    if codes is None:
        for _, ligne in communes.sort_values("name_fr").iterrows():
            print(f"{ligne['code_commune']}\\t{ligne['name_fr']}")
        return
    selection_codes = {code.strip() for code in codes.split(",") if code.strip()}
    selection = communes[communes["code_commune"].astype(str).isin(selection_codes)].copy()
    trouves = set(selection["code_commune"].astype(str))
    if not selection_codes or trouves != selection_codes:
        raise ValueError(f"Codes de communes absents de la wilaya {code_wilaya}: {sorted(selection_codes - trouves)}")
    if destination is None:
        raise ValueError("--sortie-aoi est requis avec --codes-communes.")
    aoi = selection[["geometry"]].dissolve()
    aoi["zone"] = f"wilaya-{code_wilaya}-communes-" + "-".join(sorted(selection_codes))
    destination.parent.mkdir(parents=True, exist_ok=True)
    aoi[["zone", "geometry"]].to_file(destination, driver="GeoJSON")
    print(f"{len(selection)} communes assemblées : {destination}")


def charger_aoi(path: Path):
    gdf = gpd.read_file(path)
    if gdf.empty or gdf.crs is None:
        raise ValueError("AOI vide ou sans CRS explicite.")
    geom = gdf.to_crs("EPSG:4326").geometry.union_all()
    if geom.is_empty or geom.geom_type not in ("Polygon", "MultiPolygon"):
        raise ValueError("L'AOI doit être un Polygon ou MultiPolygon.")
    return geom


def polygone_s2(token: str) -> Polygon:
    cell = Cell(CellId.from_token(token))
    points = []
    for i in range(4):
        ll = LatLng.from_point(cell.get_vertex(i))
        points.append((ll.lng().degrees, ll.lat().degrees))
    return Polygon(points + [points[0]])


def extraire_empreintes(aoi, ville: str, cache: Path, sortie: Path) -> Path:
    morceaux = []
    for token in TOKENS_V3:
        if not polygone_s2(token).intersects(aoi):
            continue
        fichier = telecharger(URL_V3.format(token=token), cache / "open-buildings-v3" / f"{token}.csv.gz")
        for chunk in pd.read_csv(fichier, compression="gzip", chunksize=100_000):
            if not {"geometry", "confidence"}.issubset(chunk.columns):
                raise ValueError(f"Colonnes inattendues dans la tuile {token}.")
            chunk = chunk[chunk.confidence >= 0.75].copy()
            if chunk.empty:
                continue
            geoms = from_wkt(chunk.geometry.astype(str).to_numpy())
            ok = np.array([g is not None and not g.is_empty and g.is_valid for g in geoms])
            if not ok.any():
                continue
            chunk = chunk.loc[ok].copy()
            gdf = gpd.GeoDataFrame(chunk, geometry=geoms[ok], crs="EPSG:4326")
            gdf = gdf[gdf.geometry.intersects(aoi)]
            if not gdf.empty:
                morceaux.append(gdf)
    if not morceaux:
        raise ValueError(f"Aucune empreinte >= 0,75 trouvée pour {ville}.")
    result = gpd.GeoDataFrame(pd.concat(morceaux, ignore_index=True), crs="EPSG:4326")
    result = result.drop_duplicates(subset=["geometry"]).reset_index(drop=True)
    result["building_id"] = [
        str(v) if pd.notna(v) and str(v).strip() else f"{ville}-{i:09d}"
        for i, v in enumerate(result.get("full_plus_code", pd.Series([None] * len(result))), start=1)
    ]
    result["geometry_source"] = "Google Open Buildings v3"
    path = sortie / f"{ville}-empreintes.geoparquet"
    path.parent.mkdir(parents=True, exist_ok=True)
    result.to_parquet(path, index=False)
    return path


def tokens_manifestes(aoi) -> list[str]:
    west, south, east, north = aoi.bounds
    rect = LatLngRect.from_point_pair(LatLng.from_degrees(south, west), LatLng.from_degrees(north, east))
    coverer = RegionCoverer()
    coverer.min_level = coverer.max_level = 2
    coverer.max_cells = 100_000
    return [cell.to_token() for cell in coverer.get_covering(rect)]


def lister_manifestes(token: str) -> list[str]:
    prefix = f"v1/manifests/{token}_"
    params = urllib.parse.urlencode({"prefix": prefix, "maxResults": 1000})
    url = f"https://storage.googleapis.com/storage/v1/b/{BUCKET}/o?{params}"
    with urllib.request.urlopen(url, timeout=60) as response:
        data = json.load(response)
    return [item["name"] for item in data.get("items", [])]


def charger_manifest(name: str, cache: Path) -> dict:
    url = f"https://storage.googleapis.com/{BUCKET}/{urllib.parse.quote(name, safe='/')}"
    path = telecharger(url, cache / "manifests" / Path(name).name)
    return json.loads(path.read_text(encoding="utf-8"))


def trouver_tuiles_temporales(aoi, annee: int, cache: Path):
    trouvees = {}
    for token in tokens_manifestes(aoi):
        for manifest_name in lister_manifestes(token):
            if f"_{annee}_" not in manifest_name:
                continue
            manifest = charger_manifest(manifest_name, cache)
            for tileset in manifest.get("tilesets", []):
                transformer = Transformer.from_crs("EPSG:4326", tileset["crs"], always_xy=True)
                aoi_proj = transform_geometry(transformer.transform, aoi)
                for source in tileset.get("sources", []):
                    affine = source["affineTransform"]
                    x, y = affine["translateX"], affine["translateY"]
                    sx, sy = affine["scaleX"], affine["scaleY"]
                    w, h = source["dimensions"]["width"], source["dimensions"]["height"]
                    polygon = Polygon([(x, y), (x + sx*w, y), (x + sx*w, y + sy*h), (x, y + sy*h)])
                    if not polygon.intersects(aoi_proj):
                        continue
                    prefix = manifest["uriPrefix"].removeprefix(f"gs://{BUCKET}/").rstrip("/")
                    object_name = prefix + "/" + source["uris"][0].lstrip("/")
                    trouvees[object_name] = (object_name, tileset["crs"])
    return list(trouvees.values())


def telecharger_rasters(aoi, annee: int, ville: str, cache: Path, sortie: Path) -> Path:
    tuiles = trouver_tuiles_temporales(aoi, annee, cache)
    if not tuiles:
        raise ValueError(f"Aucun raster Temporal trouvé pour {ville}, {annee}.")
    clips = []
    for i, (object_name, _crs) in enumerate(tuiles, start=1):
        url = f"https://storage.googleapis.com/{BUCKET}/{urllib.parse.quote(object_name, safe='/')}"
        # Les COG sont lus par HTTP Range : pas de téléchargement intégral préalable.
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"):
            with rasterio.open(f"/vsicurl/{url}") as src:
                geom = gpd.GeoSeries([aoi], crs="EPSG:4326").to_crs(src.crs).iloc[0]
                try:
                    data, affine = mask(src, [mapping(geom)], crop=True, filled=False)
                except ValueError:
                    continue
                meta = src.meta.copy()
                meta.update(driver="GTiff", height=data.shape[1], width=data.shape[2], transform=affine,
                            compress="deflate", tiled=True)
                path = sortie / "rasters" / f"{ville}-{annee}-{i:03d}.tif"
                path.parent.mkdir(parents=True, exist_ok=True)
                with rasterio.open(path, "w", **meta) as dst:
                    dst.write(data.filled(src.nodata if src.nodata is not None else 0))
                clips.append(path)
    if not clips:
        raise ValueError(f"Aucun pixel raster dans l'AOI de {ville}.")
    sources = [rasterio.open(path) for path in clips]
    try:
        array, affine = merge(sources)
        meta = sources[0].meta.copy()
        meta.update(driver="GTiff", height=array.shape[1], width=array.shape[2], transform=affine,
                    compress="deflate", tiled=True)
        destination = sortie / f"{ville}-hauteur-{annee}.tif"
        with rasterio.open(destination, "w", **meta) as dst:
            dst.write(array)
    finally:
        for src in sources:
            src.close()
    return destination


def main():
    parser = argparse.ArgumentParser(description="Collecte Google Open Buildings pour une AOI pilote GeoJSON.")
    parser.add_argument("--aoi", type=Path, help="Polygon/MultiPolygon GeoJSON avec CRS.")
    parser.add_argument("--ville", choices=("alger", "oran", "constantine"))
    parser.add_argument("--wilaya", help="Code de wilaya pour préparer une AOI depuis les contours data-dz.")
    parser.add_argument("--lister-communes", action="store_true", help="Liste les codes et noms des communes de --wilaya.")
    parser.add_argument("--codes-communes", help="Codes des communes à unir, séparés par des virgules.")
    parser.add_argument("--sortie-aoi", type=Path, help="Chemin du GeoJSON AOI à créer.")
    parser.add_argument("--annee", type=int, default=2023, choices=range(2016, 2024))
    parser.add_argument("--cache", type=Path, default=Path("cache"))
    parser.add_argument("--sortie", type=Path, default=Path("sortie"))
    parser.add_argument("--empreintes-seulement", action="store_true")
    parser.add_argument("--hauteurs-seulement", action="store_true")
    args = parser.parse_args()
    if args.wilaya:
        preparer_aoi(args.wilaya, args.codes_communes, args.cache, args.sortie_aoi)
        if args.lister_communes or args.codes_communes:
            return
    elif args.lister_communes or args.codes_communes or args.sortie_aoi:
        parser.error("--wilaya est requis pour préparer une AOI.")
    if not args.aoi:
        parser.error("--aoi est requis pour la collecte (ou préparer l'AOI avec --wilaya).")
    if not args.ville:
        parser.error("--ville est requis pour la collecte.")
    if args.empreintes_seulement and args.hauteurs_seulement:
        parser.error("Choisir une seule option --*-seulement.")
    aoi = charger_aoi(args.aoi)
    if not args.hauteurs_seulement:
        print(f"Empreintes : {extraire_empreintes(aoi, args.ville, args.cache, args.sortie)}")
    if not args.empreintes_seulement:
        print(f"Raster de hauteur : {telecharger_rasters(aoi, args.annee, args.ville, args.cache, args.sortie)}")


if __name__ == "__main__":
    main()
