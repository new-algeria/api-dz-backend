"""
Métro, tramways et téléphériques de l'Algérie, ligne par ligne, d'après OpenStreetMap.

    python scripts/transports-urbains/calculer.py [--pbf FICHIER.osm.pbf] [--cache DOSSIER] [--sortie DOSSIER]

Lit l'extrait Geofabrik de l'Algérie (téléchargé s'il n'est pas donné, comme scripts/routes) en deux passages :
1. les relations `route=subway|tram|light_rail|monorail` (une par sens de circulation) et leurs `route_master` ;
2. les nœuds et voies (`railway`, `aerialway`, `public_transport`) : tracé des voies des lignes, téléphériques
   (`aerialway=cable_car|gondola|mixed_lift`) et stations (`railway=station` + `station=subway|light_rail`,
   `railway=tram_stop`, `public_transport=station` + `subway|tram=yes`, `aerialway=station`).

Une ligne = un `route_master`, sinon les relations de même mode et de même `ref` dans un réseau, sinon toutes les
relations d'un mode dans une wilaya. Sa longueur est celle de son plus long parcours (un sens de circulation : les deux
voies d'un tramway ne sont pas comptées deux fois). Une wilaya qui a des voies de tram ou de métro sans relation de
ligne reçoit une ligne « tracé seul » (longueur des voies, estimée). Wilaya et commune de chaque objet : grille des
communes de scripts/routes (contours `commune-boundaries`, GeoAlgeria, ODbL).

Écrit dans le dossier de sortie les fichiers de la donnée `transports-urbains-algerie` et rapport.json, lu par
publier.ts. Aucun appel à Overpass.
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

import numpy as np

DOSSIER = Path(__file__).resolve().parent


def _module_routes():
    """Module scripts/routes/calculer.py (grille des communes, longueurs, allègement du tracé), chargé sous un autre nom."""
    import importlib.util

    spec = importlib.util.spec_from_file_location("routes_calculer", DOSSIER.parent / "routes" / "calculer.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


_r = _module_routes()
URL_PBF, alleger, longueurs_km, arrondi = _r.URL_PBF, _r.alleger, _r.longueurs_km, _r.arrondi
ecrire, ecrire_geojson, telecharger = _r.ecrire, _r.ecrire_geojson, _r.telecharger

# Modes publiés : clé, libellés fr / en / ar.
MODES = {
    "metro": ("Métro", "Metro", "المترو"),
    "tramway": ("Tramway", "Tram", "الترامواي"),
    "telepherique": ("Téléphérique", "Cable car", "التلفريك"),
}
MODE_DE_ROUTE = {"subway": "metro", "monorail": "metro", "tram": "tramway", "light_rail": "tramway"}
MODE_DE_VOIE = {"subway": "metro", "tram": "tramway", "light_rail": "tramway"}
AERIENS = {"cable_car", "gondola", "mixed_lift"}
COULEUR = re.compile(r"^#[0-9a-fA-F]{6}$")

Localiser = Callable[[float, float], "dict | None"]


def norm(texte: str | None) -> str:
    """Nom comparable : sans accents, casse ni ponctuation."""
    if not texte:
        return ""
    texte = unicodedata.normalize("NFKD", texte).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", texte).strip()


def nom_ligne(nom: str | None) -> str | None:
    """« Tramway d'Oran : Es Senia → Sidi Maarouf » → « Tramway d'Oran ». Un nom fait seulement d'un trajet → None."""
    if not nom:
        return None
    if ":" in nom:
        return nom.split(":", 1)[0].strip() or None
    if re.search(r"→|=>|->|⇒", nom):
        return None
    return nom.strip()


def mode_station(tags) -> str | None:
    """Mode d'un nœud-station, ou None (gares de la SNTF, arrêts de bus, entrées de métro)."""
    if tags.get("aerialway") == "station":
        return "telepherique"
    if tags.get("railway") == "tram_stop":
        return "tramway"
    station = tags.get("station")
    if tags.get("railway") == "station" or tags.get("public_transport") == "station":
        if station == "subway" or tags.get("subway") == "yes":
            return "metro"
        if station == "light_rail" or tags.get("tram") == "yes" or tags.get("light_rail") == "yes":
            return "tramway"
    return None


def nom_de(tags) -> str | None:
    return tags.get("name:fr") or tags.get("name") or None


# --- Lecture --------------------------------------------------------------------------------------------------------


class Relations:
    """Relations de lignes (passage 1)."""

    def __init__(self):
        self.routes: dict[int, dict] = {}
        self.master_de: dict[int, dict] = {}  # id de route → route_master

    @property
    def voies(self) -> set[int]:
        return {w for r in self.routes.values() for w in r["voies"]}

    @property
    def arrets(self) -> set[int]:
        return {n for r in self.routes.values() for n in r["arrets"]}


def lire_relations(chemin: Path) -> Relations:
    import osmium

    rel = Relations()
    masters: list[dict] = []
    for objet in osmium.FileProcessor(str(chemin), osmium.osm.RELATION):
        tags = objet.tags
        if tags.get("type") == "route" and tags.get("route") in MODE_DE_ROUTE:
            voies, arrets = [], []
            for m in objet.members:
                role = m.role or ""
                if m.type == "w" and not role.startswith("platform"):
                    voies.append(m.ref)
                elif m.type == "n" and (role.startswith("stop") or role.startswith("platform")):
                    arrets.append(m.ref)
            rel.routes[objet.id] = {
                "id": objet.id, "mode": MODE_DE_ROUTE[tags["route"]], "nom": nom_de(tags), "nom_ar": tags.get("name:ar"),
                "ref": tags.get("ref"), "exploitant": tags.get("operator"), "reseau": tags.get("network"),
                "couleur": tags.get("colour"), "voies": voies, "arrets": arrets,
            }
        elif tags.get("type") == "route_master" and tags.get("route_master") in MODE_DE_ROUTE:
            masters.append({"id": objet.id, "nom": nom_de(tags), "nom_ar": tags.get("name:ar"), "ref": tags.get("ref"),
                            "exploitant": tags.get("operator"), "reseau": tags.get("network"), "couleur": tags.get("colour"),
                            "routes": [m.ref for m in objet.members if m.type == "r"]})
    for master in masters:
        for r in master["routes"]:
            rel.master_de[r] = master
    return rel


class Objets:
    """Nœuds et voies utiles (passage 2)."""

    def __init__(self):
        self.voies: dict[int, list[tuple[float, float]]] = {}
        self.noms_arrets: dict[int, str] = {}
        self.stations: list[dict] = []
        self.aeriens: list[dict] = []
        self.voies_seules: list[dict] = []  # voies de tram / métro hors de toute relation de ligne


def lire_objets(chemin: Path, rel: Relations) -> tuple[Objets, str | None]:
    import osmium

    voies_lignes, arrets = rel.voies, rel.arrets
    obj = Objets()
    filtre = osmium.filter.KeyFilter("railway", "aerialway", "public_transport", "station")
    processeur = osmium.FileProcessor(str(chemin)).with_locations().with_filter(filtre)
    date = processeur.header.get("osmosis_replication_timestamp") or None
    for objet in processeur:
        tags = objet.tags
        if objet.is_node():
            if objet.id in arrets and nom_de(tags):
                obj.noms_arrets[objet.id] = nom_de(tags)
            mode = mode_station(tags)
            if mode and objet.location.valid():
                obj.stations.append({"id": objet.id, "mode": mode, "nom": nom_de(tags), "nom_ar": tags.get("name:ar"),
                                     "lon": objet.location.lon, "lat": objet.location.lat})
        elif objet.is_way():
            try:
                points = [(n.location.lon, n.location.lat) for n in objet.nodes if n.location.valid()]
            except osmium.InvalidLocationError:
                continue
            if len(points) < 2:
                continue
            if objet.id in voies_lignes:
                obj.voies[objet.id] = points
            elif tags.get("aerialway") in AERIENS:
                obj.aeriens.append({"id": objet.id, "nom": nom_de(tags), "nom_ar": tags.get("name:ar"),
                                    "exploitant": tags.get("operator"), "points": points})
            elif tags.get("railway") in MODE_DE_VOIE and "service" not in tags:
                obj.voies_seules.append({"id": objet.id, "mode": MODE_DE_VOIE[tags["railway"]], "points": points})
    return obj, date


# --- Assemblage -----------------------------------------------------------------------------------------------------


def longueur(points: list[tuple[float, float]]) -> float:
    lons = np.fromiter((p[0] for p in points), dtype=np.float64, count=len(points))
    lats = np.fromiter((p[1] for p in points), dtype=np.float64, count=len(points))
    return float(longueurs_km(lons, lats).sum())


def milieu(points: list[tuple[float, float]]) -> tuple[float, float]:
    return points[len(points) // 2]


def lignes(rel: Relations, obj: Objets, localiser: Localiser) -> list[dict]:
    """Lignes de métro et de tramway (relations), téléphériques (voies), puis tracés seuls."""
    # Parcours : longueur de ses voies distinctes, wilaya du milieu de sa plus longue voie.
    parcours = []
    for r in rel.routes.values():
        voies = [w for w in dict.fromkeys(r["voies"]) if w in obj.voies]
        if not voies:
            continue
        plus_longue = max(voies, key=lambda w: longueur(obj.voies[w]))
        lieu = localiser(*milieu(obj.voies[plus_longue])) or {}
        parcours.append({**r, "voies_ok": voies, "km": sum(longueur(obj.voies[w]) for w in voies), "lieu": lieu})

    groupes: dict[tuple, list[dict]] = defaultdict(list)
    for p in parcours:
        master = rel.master_de.get(p["id"])
        if master:
            cle = ("master", master["id"])
        elif p["ref"]:
            cle = ("ref", p["mode"], p["reseau"] or p["exploitant"] or "", p["ref"])
        else:
            cle = ("wilaya", p["mode"], p["lieu"].get("code_wilaya"))
        groupes[cle].append(p)

    sortie = []
    for cle, membres in groupes.items():
        master = rel.master_de.get(membres[0]["id"]) if cle[0] == "master" else None
        principal = max(membres, key=lambda p: p["km"])
        mode, lieu = principal["mode"], principal["lieu"]
        source = master or principal
        nom = nom_ligne(source["nom"]) or (f"{MODES[mode][0]} {source['ref']}" if source.get("ref") else None)
        noms_arrets = {norm(obj.noms_arrets[n]) for p in membres for n in p["arrets"] if n in obj.noms_arrets}
        nb_stations = len(noms_arrets) or len(set(principal["arrets"])) // 2 or None
        sortie.append(ligne(
            mode, nom, nom_ligne(source.get("nom_ar")), lieu, principal["km"], nb_stations,
            source.get("exploitant") or principal["exploitant"], source.get("reseau") or principal["reseau"],
            source.get("couleur") or principal["couleur"], f"relation/{(master or principal)['id']}",
            [obj.voies[w] for w in principal["voies_ok"]], nommee=True,
        ))

    for a in obj.aeriens:
        lieu = localiser(*milieu(a["points"])) or {}
        sortie.append(ligne("telepherique", a["nom"], a["nom_ar"], lieu, longueur(a["points"]), 2, a["exploitant"], None, None,
                            f"way/{a['id']}", [a["points"]], nommee=bool(a["nom"])))

    # Voies de tram ou de métro d'une wilaya qui n'a aucune ligne de ce mode : tracé seul.
    couverts = {(l["cle_mode"], l["code_wilaya"]) for l in sortie}
    seules: dict[tuple, list[dict]] = defaultdict(list)
    for v in obj.voies_seules:
        lieu = localiser(*milieu(v["points"])) or {}
        if lieu.get("code_wilaya") and (v["mode"], lieu["code_wilaya"]) not in couverts:
            seules[(v["mode"], lieu["code_wilaya"])].append({**v, "lieu": lieu})
    for (mode, _), voies in seules.items():
        sortie.append(ligne(mode, None, None, voies[0]["lieu"], sum(longueur(v["points"]) for v in voies), None, None, None, None,
                            None, [v["points"] for v in voies], nommee=False))

    for l in sortie:
        if not l["nom"]:
            l["nom"] = f"{l['mode']} de {l['wilaya']}" if l["wilaya"] else l["mode"]
    ordre = list(MODES)
    return sorted(sortie, key=lambda l: (ordre.index(l["cle_mode"]), l["code_wilaya"] or "99", -l["longueur_km"]))


def ligne(mode, nom, nom_ar, lieu, km, nb_stations, exploitant, reseau, couleur, osm, traces, nommee) -> dict:
    fr, en, ar = MODES[mode]
    km = round(km, 1)
    morceaux = [fr, f"{str(km).replace('.', ',')} km"] + ([f"{nb_stations} stations"] if nb_stations else [])
    morceaux_ar = [ar, f"{km} كم"] + ([f"{nb_stations} محطة"] if nb_stations else [])
    return {
        "nom": nom, "resume": " · ".join(morceaux), "nom_ar": nom_ar, "resume_ar": " · ".join(morceaux_ar),
        "mode": fr, "mode_en": en, "cle_mode": mode,
        "wilaya": lieu.get("wilaya"), "wilaya_ar": lieu.get("wilaya_ar"), "code_wilaya": lieu.get("code_wilaya"),
        "longueur_km": km, "nb_stations": nb_stations, "exploitant": exploitant, "reseau": reseau,
        "couleur": couleur if couleur and COULEUR.match(couleur) else None,
        "ligne_nommee": nommee, "osm": osm, "_traces": traces,
    }


def stations(obj: Objets, localiser: Localiser) -> list[dict]:
    """Stations : un arrêt nommé deux fois (un nœud par quai ou par sens) n'en fait qu'une."""
    groupes: dict[tuple, list[dict]] = defaultdict(list)
    for s in obj.stations:
        lieu = localiser(s["lon"], s["lat"])
        if not lieu:
            continue
        cle = (s["mode"], norm(s["nom"]), lieu["code_wilaya"]) if s["nom"] else ("id", s["id"])
        groupes[cle].append({**s, "lieu": lieu})
    sortie = []
    for membres in groupes.values():
        s, lieu = membres[0], membres[0]["lieu"]
        lon = sum(m["lon"] for m in membres) / len(membres)
        lat = sum(m["lat"] for m in membres) / len(membres)
        sortie.append({
            "nom": s["nom"] or MODES[s["mode"]][0], "mode": MODES[s["mode"]][0], "nom_ar": s["nom_ar"],
            "commune": lieu.get("commune"), "wilaya": lieu["wilaya"], "wilaya_ar": lieu.get("wilaya_ar"),
            "code_wilaya": lieu["code_wilaya"], "osm": f"node/{s['id']}", "lon": round(lon, 6), "lat": round(lat, 6),
        })
    ordre = [m[0] for m in MODES.values()]
    return sorted(sortie, key=lambda s: (ordre.index(s["mode"]), s["code_wilaya"], norm(s["nom"])))


def par_wilaya(tableau: list[dict], gares: list[dict]) -> list[dict]:
    """Une ligne par wilaya desservie : km et lignes par mode, stations."""
    wilayas: dict[str, dict] = {}
    for l in tableau:
        if not l["code_wilaya"]:
            continue
        w = wilayas.setdefault(l["code_wilaya"], {"code_wilaya": l["code_wilaya"], "wilaya": l["wilaya"], "wilaya_ar": l["wilaya_ar"],
                                                  **{f"{m}_km": 0.0 for m in MODES}, **{f"lignes_{m}": 0 for m in MODES}, "stations": 0})
        w[f"{l['cle_mode']}_km"] = round(w[f"{l['cle_mode']}_km"] + l["longueur_km"], 1)
        w[f"lignes_{l['cle_mode']}"] += 1
    for s in gares:
        if s["code_wilaya"] in wilayas:
            wilayas[s["code_wilaya"]]["stations"] += 1
    for w in wilayas.values():
        w["total_km"] = round(sum(w[f"{m}_km"] for m in MODES), 1)
    return sorted(wilayas.values(), key=lambda w: w["code_wilaya"])


def publier(tableau: list[dict], gares: list[dict], date_extrait: str | None, sortie: Path) -> dict:
    sortie.mkdir(parents=True, exist_ok=True)
    entites, lignes_plates = [], []
    for l in tableau:
        traces = l.pop("_traces")
        proprietes = {k: v for k, v in l.items() if k != "cle_mode"}
        lignes_plates.append(proprietes)
        entites.append({"type": "Feature", "properties": proprietes,
                        "geometry": {"type": "MultiLineString", "coordinates": [alleger(t) for t in traces]}})
    points = [{"type": "Feature", "properties": {k: v for k, v in s.items() if k not in ("lon", "lat")},
               "geometry": {"type": "Point", "coordinates": [s["lon"], s["lat"]]}} for s in gares]
    wilayas = par_wilaya(tableau, gares)

    ecrire_geojson(sortie, "lignes", entites)
    ecrire(sortie, "lignes-tableau", lignes_plates)
    ecrire_geojson(sortie, "stations", points)
    ecrire(sortie, "transports-wilayas", wilayas)

    km = {m: round(sum(l["longueur_km"] for l in tableau if l["cle_mode"] == m), 1) for m in MODES}
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "date_extrait": date_extrait,
        "nb_lignes_total": len(tableau),
        "lignes_par_mode": {m: sum(1 for l in tableau if l["cle_mode"] == m) for m in MODES},
        "km_par_mode": km,
        "stations_par_mode": {m: sum(1 for s in gares if s["mode"] == MODES[m][0]) for m in MODES},
        "nb_lignes_sans_relation": sum(1 for l in tableau if not l["ligne_nommee"] and l["cle_mode"] != "telepherique"),
        "wilayas": [{"wilaya": w["wilaya"], "code_wilaya": w["code_wilaya"], "total_km": w["total_km"]} for w in wilayas],
        "lignes": [{"nom": l["nom"], "mode": l["mode"], "wilaya": l["wilaya"], "longueur_km": l["longueur_km"], "nb_stations": l["nb_stations"]} for l in tableau],
        "nb_lignes": {"lignes": len(entites), "lignes-tableau": len(lignes_plates), "stations": len(points), "transports-wilayas": len(wilayas)},
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return rapport


def localisateur(cache: Path) -> Localiser:
    """Wilaya et commune d'un point, d'après la grille des communes de scripts/routes."""
    communes = _r.charger_communes(cache)
    grille = _r.Grille(communes)

    def localiser(lon: float, lat: float):
        i = int(grille.indices(np.array([lon]), np.array([lat]))[0])
        if i == 0:
            return None
        p = communes.proprietes(i - 1)
        return {"commune": p["commune"], "wilaya": p["wilaya"], "wilaya_ar": p["wilaya_ar"], "code_wilaya": p["code_wilaya"]}

    return localiser


def calculer(options) -> dict:
    chemin = options.pbf or telecharger(URL_PBF, options.cache / "algeria-latest.osm.pbf")
    localiser = localisateur(options.cache)
    rel = lire_relations(chemin)
    obj, date = lire_objets(chemin, rel)
    tableau = lignes(rel, obj, localiser)
    return publier(tableau, stations(obj, localiser), date, options.sortie)


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--pbf", type=Path, default=None, help="extrait OpenStreetMap déjà téléchargé")
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie")
    options = arguments.parse_args()
    rapport = calculer(options)
    print(json.dumps(rapport, ensure_ascii=False, indent=1)[:4000])


if __name__ == "__main__":
    main()
