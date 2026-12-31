"""
Les noms de rues de l'Algérie, d'après OpenStreetMap : quel nom revient le plus, et où ?

    python scripts/noms-rues/calculer.py [--cache DOSSIER] [--sortie DOSSIER]

1. Lit les voies d'OpenStreetMap dans la dernière édition d'Overture Maps (stockage public, sans clé, ≈ 1 minute pour
   tout le pays : jamais Overpass) et la commune de chacune (contours GeoAlgeria, grille de scripts/routes).
2. Retire ce qui n'est pas un nom de rue : numéros de route, évitements, bretelles, pistes, cités, « vers … ».
3. Regroupe les écritures d'un même nom (noms.py) : français et arabe, accents, ordre des mots, transcriptions ; les noms
   les plus portés sont dans reference.txt, tenu à la main.
4. Compte les communes, les wilayas, les rues et les kilomètres de chaque nom.

Écrit dans le dossier de sortie les fichiers de la donnée `noms-de-rues` et rapport.json, lu par publier.ts.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.parse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

DOSSIER = Path(__file__).resolve().parent
sys.path.insert(0, str(DOSSIER))
import classer  # noqa: E402
import noms as N  # noqa: E402


def _module_routes():
    """Module scripts/routes/calculer.py (grille des communes, longueurs, écriture), chargé sous un autre nom."""
    import importlib.util

    spec = importlib.util.spec_from_file_location("routes_calculer", DOSSIER.parent / "routes" / "calculer.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


_r = _module_routes()
arrondi, charger_communes, ecrire, Grille, longueurs_km, CADRE = _r.arrondi, _r.charger_communes, _r.ecrire, _r.Grille, _r.longueurs_km, _r.CADRE

SEAU, REGION = "overturemaps-us-west-2", "us-west-2"
RUES = {"residential", "living_street", "pedestrian"}
"""Classes qui comptent dans la part des rues nommées."""
RAPIDES = {"motorway", "trunk"}
TOP_PRINCIPAL = 50
TOP_WILAYA = 20
MAX_ECRITURES = 8


# --- Lecture --------------------------------------------------------------------------------------------------------


def _stockage():
    import pyarrow.fs as fs

    options = {}
    if adresse := os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy"):
        p = urllib.parse.urlparse(adresse)
        options["proxy_options"] = {"scheme": p.scheme, "host": p.hostname, "port": p.port}
        if p.username:
            options["proxy_options"] |= {"username": urllib.parse.unquote(p.username), "password": urllib.parse.unquote(p.password or "")}
    return fs.S3FileSystem(anonymous=True, region=REGION, **options)


def telecharger_voies(cache: Path) -> tuple[str, Path]:
    """Voies routières du cadre de l'Algérie ; relues du cache si l'édition n'a pas changé."""
    import pyarrow.compute as pc
    import pyarrow.dataset as ds
    import pyarrow.fs as fs
    import pyarrow.parquet as pq

    stockage = _stockage()
    editions = [i.base_name for i in stockage.get_file_info(fs.FileSelector(f"{SEAU}/release")) if i.type == fs.FileType.Directory]
    if not editions:
        sys.exit("Aucune édition d'Overture Maps trouvée.")
    edition = max(editions)
    chemin = cache / f"voies-{edition}.parquet"
    if not chemin.exists():
        cache.mkdir(parents=True, exist_ok=True)
        print(f"Lecture des voies d'Overture Maps {edition}", flush=True)
        ouest, sud, est, nord = CADRE
        b = lambda champ: pc.field("bbox", champ)  # noqa: E731
        filtre = (b("xmin") < est) & (b("xmax") > ouest) & (b("ymin") < nord) & (b("ymax") > sud) & (pc.field("subtype") == "road")
        jeu = ds.dataset(f"{SEAU}/release/{edition}/theme=transportation/type=segment/", filesystem=stockage, format="parquet")
        table = jeu.to_table(filter=filtre, columns=["geometry", "names", "class", "sources"])
        temporaire = chemin.with_suffix(".part")
        pq.write_table(table, temporaire)
        temporaire.replace(chemin)
    return edition, chemin


def lire_voies(chemin: Path, grille, nb_communes: int) -> tuple[list[dict], np.ndarray, str | None]:
    """(voies nommées, km de rues par commune, date des données OpenStreetMap)."""
    import pyarrow.parquet as pq
    import shapely

    table = pq.read_table(chemin)
    geometries = shapely.from_wkb(table["geometry"].to_numpy(zero_copy_only=False))
    milieux = shapely.line_interpolate_point(geometries, 0.5, normalized=True)
    lons, lats = shapely.get_x(milieux), shapely.get_y(milieux)
    communes = grille.indices(lons, lats)
    classes = np.array(table["class"].to_pylist(), dtype=object)
    dedans = np.nonzero(communes)[0]

    coords, index = shapely.get_coordinates(geometries[dedans], return_index=True)
    segments = longueurs_km(coords[:, 0], coords[:, 1])
    km = np.bincount(index[:-1], weights=np.where(index[:-1] == index[1:], segments, 0), minlength=len(dedans))

    colonnes = table.select(["names", "sources"]).take(dedans).to_pylist()
    est_rue = np.isin(classes[dedans], list(RUES))
    total = np.bincount(communes[dedans][est_rue], weights=km[est_rue], minlength=nb_communes + 1)
    voies, dates = [], []
    for k, (i, ligne) in enumerate(zip(dedans, colonnes)):
        osm = next((s for s in ligne["sources"] or [] if s.get("dataset") == "OpenStreetMap"), None)
        nom = (ligne["names"] or {}).get("primary")
        if not nom or not osm:
            continue
        dates.append(osm.get("version") or "")
        langues = dict((ligne["names"] or {}).get("common") or [])
        voies.append({
            "nom": nom, "fr": langues.get("fr"), "ar": langues.get("ar") or langues.get("arq"), "classe": classes[i],
            "commune": int(communes[i]), "km": float(km[k]), "lon": float(lons[i]), "lat": float(lats[i]),
        })
    return voies, total, max(dates, default=None) or None


# --- Regroupement ---------------------------------------------------------------------------------------------------


def charger_reference(chemin: Path = DOSSIER / "reference.txt") -> tuple[dict[str, dict], dict[str, str]]:
    """(noms de référence par identifiant, identifiant de chaque clé latine ou arabe)."""
    fiches, cles = {}, {}
    for ligne in chemin.read_text(encoding="utf-8").splitlines():
        if not ligne.strip() or ligne.startswith("#"):
            continue
        nom, nom_ar, theme, genre, qui, latines, arabes = (c.strip() for c in ligne.split("|"))
        fiches[nom] = {"nom": nom, "nom_ar": nom_ar, "theme": theme, "genre": {"f": "Femme", "h": "Homme"}.get(genre), "qui": qui or None}
        for ecritures, cle in ((f"{nom};{latines}", lambda e: N.cle_latine(N.aplatir(e))[0]), (f"{nom_ar};{arabes}", lambda e: N.cle_arabe(N.aplatir_arabe(e))[0])):
            for ecriture in filter(None, ecritures.split(";")):
                cles.setdefault(("*" if ecriture.startswith("*") else "") + cle(ecriture), nom)
    return fiches, cles


def lire_nom(voie: dict) -> dict | None:
    """Type, clés et écritures d'une voie ; None si ce n'est pas un nom de rue."""
    latin, arabe = N.separer(voie["nom"])
    if voie["fr"]:
        latin = N.separer(voie["fr"])[0] or latin
    if voie["ar"]:
        arabe = N.separer(voie["ar"])[1] or arabe
    type_ = type_ar = None
    reste = reste_ar = ""
    if latin:
        type_, reste, hors = N.lire_latin(latin)
        if hors or not reste or N.QUARTIER.match(reste):
            return None
    if arabe:
        type_ar, reste_ar, hors = N.lire_arabe(arabe)
        if hors or N.QUARTIER_AR.match(reste_ar):
            return None
    if not reste and not reste_ar:
        return None
    if voie["classe"] in RAPIDES and type_ not in ("Rue", "Avenue", "Boulevard"):
        return None
    cle, freres = N.cle_latine(reste) if reste else ("", False)
    cle_ar, freres_ar = N.cle_arabe(reste_ar) if reste_ar else ("", False)
    if (freres or freres_ar):  # « Frères Boudiaf » n'est pas « Boudiaf »
        cle, cle_ar = cle and "+" + cle, cle_ar and "+" + cle_ar
    mots = set(reste.split()) | {N.replier_arabe(m) for m in reste_ar.split()}
    return {**voie, "latin": latin, "arabe": arabe, "type": type_, "type_ar": type_ar, "reste": reste, "reste_ar": reste_ar, "cle": cle, "cle_ar": cle_ar,
            "freres": freres or freres_ar, "titre": bool(mots & (N.TITRES | N._TITRES_AR)), "liaison": liaison(latin)}


def liaison(latin: str | None) -> str:
    """« Rue de la Gare » → « de la » : un nom commun ou un lieu plutôt qu'une personne."""
    m = re.match(r"\S+ (de la|de l|du|des|de)\b", N.aplatir(latin or ""))
    return m.group(1) if m else ""


class Unions:
    def __init__(self):
        self.parent: dict = {}

    def trouver(self, x):
        self.parent.setdefault(x, x)
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def unir(self, a, b):
        a, b = self.trouver(a), self.trouver(b)
        if a != b:
            self.parent[b] = a


def regrouper(voies: list[dict], cles_reference: dict[str, str]) -> None:
    """Ajoute `groupe` à chaque voie : un identifiant par nom, le même dans tout le pays."""
    def ref(v):
        for cle in filter(None, (v["cle"], v["cle_ar"])):
            if nom := cles_reference.get(cle) or (v["titre"] and cles_reference.get("*" + cle)):
                return nom
        return None

    par_commune: dict[int, list[dict]] = defaultdict(list)
    for v in voies:
        # « Docteur El Mokrani » n'est pas le cheikh : un titre de médecin écarte la référence.
        v["ref"] = None if re.search(r"\b(dr|docteur)\b", v["reste"]) and "frantz" not in v["reste"] and "fanon" not in v["reste"] else ref(v)
        par_commune[v["commune"]].append(v)

    # 1. Dans une commune : même clé, même objet bilingue, ou une lettre d'écart.
    for groupe in par_commune.values():
        u = Unions()
        libres = [v for v in groupe if not v["ref"]]
        # Un tronçon bilingue relie ses deux noms, sauf si chacun va plus souvent avec un autre (erreur de saisie).
        paires = Counter((v["cle"], v["cle_ar"]) for v in libres if v["cle"] and v["cle_ar"])
        meilleur_ar, meilleur_la = defaultdict(int), defaultdict(int)
        for (la, ar), n in paires.items():
            meilleur_ar[la], meilleur_la[ar] = max(meilleur_ar[la], n), max(meilleur_la[ar], n)
        for (la, ar), n in paires.items():
            if n == meilleur_ar[la] or n == meilleur_la[ar]:
                u.unir(("la", la), ("ar", ar))
        cles = sorted({("la", v["cle"]) for v in libres if v["cle"]} | {("ar", v["cle_ar"]) for v in libres if v["cle_ar"]})
        for k, a in enumerate(cles):
            for b in cles[k + 1:]:
                if a[0] == b[0] and N.ecritures_proches(a[1], b[1]):
                    u.unir(a, b)
        noms_: dict = defaultdict(Counter)
        for v in libres:
            v["racine"] = u.trouver(("la", v["cle"]) if v["cle"] else ("ar", v["cle_ar"]))
            if v["cle"]:
                noms_[v["racine"]][v["cle"]] += v["km"] + 1e-6
        for v in libres:
            v["cle_locale"] = noms_[v["racine"]].most_common(1)[0][0] if noms_[v["racine"]] else None

    # 2. Dans tout le pays : un nom connu seulement en arabe ici est relié à son écriture latine la plus fréquente ailleurs.
    traductions: dict[str, Counter] = defaultdict(Counter)
    for v in voies:
        if v["cle_ar"] and not v["ref"] and v["cle_locale"]:
            traductions[v["cle_ar"]][v["cle_locale"]] += 1
    traduire = {}
    for arabe, compte in traductions.items():
        latine, n = compte.most_common(1)[0]
        if n / sum(compte.values()) >= 0.6:
            traduire[arabe] = latine
    for v in voies:
        v["groupe"] = v["ref"] or v["cle_locale"] or traduire.get(v["cle_ar"]) or v["cle_ar"]


# --- Rues ------------------------------------------------------------------------------------------------------------


def type_de(voies: list[dict]) -> str | None:
    """Type le plus long en français ; à défaut, celui de l'arabe (نهج vaut avenue ou boulevard : moins sûr)."""
    for champ in ("type", "type_ar"):
        km = Counter()
        for v in voies:
            if v[champ]:
                km[v[champ]] += v["km"] + 1e-6
        if km:
            return km.most_common(1)[0][0]
    return None


def former_rues(voies: list[dict]) -> list[dict]:
    """Une rue = un nom et un type dans une commune. Les tronçons sans type français rejoignent le type dominant."""
    par_nom: dict[tuple, list[dict]] = defaultdict(list)
    for v in voies:
        par_nom[(v["commune"], v["groupe"])].append(v)
    rues = []
    for (commune, groupe), troncons in par_nom.items():
        dominant = type_de(troncons)
        par_type: dict[str | None, list[dict]] = defaultdict(list)
        for v in troncons:
            par_type[v["type"] or dominant].append(v)
        for type_, membres in par_type.items():
            plus_long = max(membres, key=lambda v: v["km"])
            rues.append({"commune": commune, "groupe": groupe, "type": type_, "troncons": membres, "km": sum(v["km"] for v in membres), "lat": plus_long["lat"], "lon": plus_long["lon"]})
    return rues


def plus_frequent(valeurs) -> str | None:
    """Écriture qui revient le plus ; à égalité, celle qui a des accents et une casse soignée, puis l'ordre alphabétique."""
    compte = Counter(v for v in valeurs if v)
    if not compte:
        return None
    soin = lambda t: (any(ord(c) > 127 for c in t), not t.isupper() and not t.islower())  # noqa: E731
    return max(sorted(compte), key=lambda t: (compte[t], soin(t)))


def decrire(groupe: str, rues: list[dict], fiches: dict[str, dict], lieux: set[str], lieux_ar: set[str]) -> dict:
    """Nom affiché, version arabe, thème et genre d'un groupe."""
    if fiche := fiches.get(groupe):
        return {**fiche, "reference": True}
    troncons = [v for r in rues for v in r["troncons"]]
    latin = plus_frequent(N.sans_type(v["latin"]) for v in troncons if v["latin"] and v["cle"])
    arabe = plus_frequent(N.sans_type_arabe(v["arabe"]) for v in troncons if v["arabe"] and v["cle_ar"])
    if latin and any(v["freres"] for v in troncons) and not re.search(r"(?i)fr[eè]re", latin):
        latin = f"Frères {latin}"
    reste = plus_frequent(v["reste"] for v in troncons) or ""
    reste_ar = plus_frequent(v["reste_ar"] for v in troncons) or ""
    liaisons = Counter(v["liaison"] for v in troncons if v["latin"])
    code = classer.theme(groupe, any(v["freres"] for v in troncons), type_de(troncons), reste, reste_ar, liaisons.most_common(1)[0][0] if liaisons else "",
                         any(v["titre"] for v in troncons), lieux, lieux_ar)
    freres = any(v["freres"] for v in troncons)
    return {"nom": latin or arabe, "nom_ar": arabe, "theme": code, "genre": classer.genre(reste, reste_ar) if code == "P" and not freres else None, "qui": None, "reference": False}


def garder(rues: list[dict], infos: dict) -> bool:
    """Un nom sans aucun type de voie (« Melha », « REZ DE CHAUSSE ») n'est gardé que s'il désigne sûrement une rue."""
    if any(r["type"] for r in rues):
        return True
    return infos["reference"] or (infos["theme"] == "P" and infos["genre"] is not None)


# --- Fichiers --------------------------------------------------------------------------------------------------------


def calculer(options) -> dict:
    communes = charger_communes(options.cache)
    edition, chemin = telecharger_voies(options.cache)
    voies, km_rues, date_osm = lire_voies(chemin, Grille(communes), len(communes))
    return publier(communes, voies, km_rues, edition, date_osm, options.sortie)


def publier(communes, voies_brutes: list[dict], km_rues: np.ndarray, edition: str, date_osm: str | None, sortie: Path) -> dict:
    sortie.mkdir(parents=True, exist_ok=True)
    identites = [communes.proprietes(i) for i in range(len(communes))]
    fiches, cles_reference = charger_reference()
    lieux, lieux_ar = classer.cles_lieux(identites), classer.cles_lieux_arabes(identites)

    voies = [v for v in map(lire_nom, voies_brutes) if v]
    regrouper(voies, cles_reference)
    par_groupe: dict[str, list[dict]] = defaultdict(list)
    for r in former_rues(voies):
        par_groupe[r["groupe"]].append(r)
    infos = {g: decrire(g, rues, fiches, lieux, lieux_ar) for g, rues in par_groupe.items()}
    sans_type = [g for g, rues in par_groupe.items() if not garder(rues, infos[g])]
    for g in sans_type:
        del par_groupe[g]

    def compter(rues: list[dict]) -> dict:
        return {"nb_communes": len({r["commune"] for r in rues}), "nb_wilayas": len({identites[r["commune"] - 1]["code_wilaya"] for r in rues}), "nb_rues": len(rues), "longueur_km": arrondi(sum(r["km"] for r in rues), 1)}

    lignes = []
    for g, rues in par_groupe.items():
        i = infos[g]
        ecritures = Counter(e for r in rues for v in r["troncons"] for e in {N.sans_type(v["latin"]) if v["latin"] else None, N.sans_type_arabe(v["arabe"]) if v["arabe"] else None} if e)
        lignes.append({"groupe": g, "nom": i["nom"], "nom_ar": i["nom_ar"], "theme": classer.THEMES[i["theme"]], "genre": i["genre"], "qui": i["qui"], **compter(rues),
                       "type_courant": Counter(r["type"] for r in rues if r["type"]).most_common(1)[0][0] if any(r["type"] for r in rues) else None,
                       "nb_ecritures": len(ecritures), "ecritures": " | ".join(e for e, _ in sorted(ecritures.items(), key=lambda e: (-e[1], e[0]))[:MAX_ECRITURES]), "code": i["theme"]})
    # Les numéros et les lettres (« Rue 12 ») ne sont pas des noms : ils restent dans le fichier des rues.
    classement = sorted((l for l in lignes if l["code"] != "X"), key=lambda l: (-l["nb_communes"], -l["nb_rues"], -l["longueur_km"], l["nom"]))
    rang = 0
    for k, l in enumerate(classement):
        if k == 0 or l["nb_communes"] < classement[k - 1]["nb_communes"]:
            rang = k + 1
        l["rang"] = rang

    colonnes = ("nom", "nom_ar", "rang", "nb_communes", "nb_wilayas", "nb_rues", "longueur_km", "theme", "genre", "type_courant", "nb_ecritures", "ecritures", "qui")
    propre = lambda l, cles: {c: l[c] for c in cles}  # noqa: E731
    # Fichier principal (graphique) : les noms qui honorent quelqu'un ou quelque chose, pas « Route de l'aéroport ».
    honneurs = [l for l in classement if l["code"] in "PDR" or l["nom"] in ("Palestine", "Jérusalem (El Qods)")]
    principal = [propre(l, ("nom", "nom_ar", "nb_communes", "nb_wilayas", "nb_rues", "longueur_km", "theme", "qui")) for l in honneurs[:TOP_PRINCIPAL]]
    ecrire(sortie, "noms-les-plus-portes", principal)
    ecrire(sortie, "tous-les-noms", [propre(l, colonnes) for l in classement])

    noms_ = {l["groupe"]: l for l in lignes}
    toutes, km_nommees = [], np.zeros(len(communes) + 1)
    for g, rues in par_groupe.items():
        l = noms_[g]
        for r in rues:
            c = identites[r["commune"] - 1]
            latin = plus_frequent(N.casse(v["latin"]) for v in r["troncons"] if v["latin"])
            toutes.append({"rue": latin or plus_frequent(v["arabe"] for v in r["troncons"]), "rue_ar": plus_frequent(v["arabe"] for v in r["troncons"]), "type": r["type"], "nom": l["nom"], "theme": l["theme"], "genre": l["genre"],
                           "commune": c["commune"], "commune_ar": c["commune_ar"], "wilaya": c["wilaya"], "wilaya_ar": c["wilaya_ar"], "code_wilaya": c["code_wilaya"], "code_commune": c["code_commune"],
                           "longueur_m": max(1, round(r["km"] * 1000)), "lat": round(r["lat"], 5), "lon": round(r["lon"], 5)})
            for v in r["troncons"]:
                if v["classe"] in RUES:
                    km_nommees[r["commune"]] += v["km"]
    toutes.sort(key=lambda r: (r["code_wilaya"], r["commune"], r["rue"], r["type"] or ""))
    ecrire(sortie, "rues", toutes)

    par_wilaya: dict[str, list[dict]] = defaultdict(list)
    for g, rues in par_groupe.items():
        for r in rues:
            par_wilaya[identites[r["commune"] - 1]["code_wilaya"]].append({**r, "ligne": noms_[g]})
    indices: dict[str, list[int]] = defaultdict(list)
    for k, c in enumerate(identites):
        indices[c["code_wilaya"]].append(k + 1)
    wilayas, tops = [], []
    for code in sorted(indices):
        c = identites[indices[code][0] - 1]
        rues = par_wilaya.get(code, [])
        groupes: dict[str, list[dict]] = defaultdict(list)
        for r in rues:
            if r["ligne"]["code"] != "X":
                groupes[r["groupe"]].append(r)
        ordre = sorted(groupes, key=lambda g: (-len({r["commune"] for r in groupes[g]}), -len(groupes[g]), -sum(r["km"] for r in groupes[g]), noms_[g]["nom"]))
        premiers = [g for g in ordre if noms_[g]["code"] in "PDR"]
        total, nommes = float(km_rues[indices[code]].sum()), float(km_nommees[indices[code]].sum())
        wilayas.append({"code_wilaya": code, "wilaya": c["wilaya"], "wilaya_ar": c["wilaya_ar"], "nb_rues_nommees": len(rues), "nb_noms": len(groupes),
                        "nom_le_plus_porte": noms_[premiers[0]]["nom"] if premiers else None,
                        "rues_km": arrondi(total, 0), "rues_nommees_km": arrondi(nommes, 1), "part_nommee_pct": arrondi(nommes / total * 100, 1) if total else None})
        for k, g in enumerate(premiers[:TOP_WILAYA]):
            tops.append({"code_wilaya": code, "wilaya": c["wilaya"], "wilaya_ar": c["wilaya_ar"], "ordre": k + 1, "nom": noms_[g]["nom"], "nom_ar": noms_[g]["nom_ar"],
                         "nb_communes": len({r["commune"] for r in groupes[g]}), "nb_rues": len(groupes[g]), "longueur_km": arrondi(sum(r["km"] for r in groupes[g]), 1)})
    ecrire(sortie, "couverture-wilayas", wilayas)
    ecrire(sortie, "noms-par-wilaya", tops)

    themes = []
    for code, libelle in classer.THEMES.items():
        choisis = [l for l in lignes if l["code"] == code]
        if choisis:
            n = sum(l["nb_rues"] for l in choisis)
            themes.append({"theme": libelle, "nb_noms": len(choisis), "nb_rues": n, "part_des_rues_pct": arrondi(n / len(toutes) * 100, 1), "longueur_km": arrondi(sum(l["longueur_km"] for l in choisis), 0)})
    themes.sort(key=lambda t: -t["nb_rues"])
    ecrire(sortie, "themes", themes)

    femmes = [l for l in classement if l["genre"] == "Femme"]
    hommes = [l for l in classement if l["genre"] == "Homme"]
    rues_f, rues_h = sum(l["nb_rues"] for l in femmes), sum(l["nb_rues"] for l in hommes)
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "edition": edition, "date_osm": date_osm,
        "nb_rues": len(toutes), "nb_noms": len(classement), "nb_communes": len({r["code_commune"] for r in toutes}), "nb_wilayas": len({r["code_wilaya"] for r in toutes}),
        "nb_ecritures": len({v["nom"] for v in voies_brutes}), "nb_voies_lues": len(voies_brutes), "nb_voies_ecartees": len(voies_brutes) - len(voies), "nb_noms_sans_type_ecartes": len(sans_type),
        "part_nommee_pct": arrondi(float(km_nommees[1:].sum() / km_rues[1:].sum() * 100), 1) if km_rues[1:].sum() else None,
        "premiers": [propre(l, ("nom", "nb_communes", "nb_wilayas", "nb_rues")) for l in honneurs[:15]],
        "premiers_personnages": [propre(l, ("nom", "nb_communes", "nb_wilayas", "nb_rues")) for l in honneurs if l["code"] == "P"][:10],
        "premieres_femmes": [propre(l, ("nom", "nb_communes", "nb_rues")) for l in sorted(femmes, key=lambda l: (-l["nb_communes"], -l["nb_rues"], l["nom"]))[:8]],
        "rues_femmes": rues_f, "rues_hommes": rues_h, "part_femmes_pct": arrondi(rues_f / (rues_f + rues_h) * 100, 1) if rues_f + rues_h else None,
        "wilayas_mieux_couvertes": [propre(w, ("wilaya", "part_nommee_pct")) for w in sorted(wilayas, key=lambda w: -(w["part_nommee_pct"] or 0))[:5]],
        "nb_lignes": {"noms-les-plus-portes": len(principal), "tous-les-noms": len(classement), "rues": len(toutes), "noms-par-wilaya": len(tops), "couverture-wilayas": len(wilayas), "themes": len(themes)},
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return rapport


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    arguments.add_argument("--sortie", type=Path, default=DOSSIER / "sortie")
    print(json.dumps(calculer(arguments.parse_args()), ensure_ascii=False, indent=1)[:6000])


if __name__ == "__main__":
    main()
