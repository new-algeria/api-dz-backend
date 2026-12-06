"""
Torchères de gaz en Algérie d'après les estimations satellite de la Banque mondiale (Global Flaring and Methane
Reduction Partnership, ex-GGFR ; volumes VIIRS calibrés par la Colorado School of Mines ; CC BY 4.0).

Deux classeurs publiés chaque année sur la page « Global Gas Flaring Data » :
- volumes, intensité du torchage et production de pétrole par pays (2012 → dernière année) ;
- volumes par torchère (identifiant, coordonnées, champ, opérateur, type de champ), une ligne par torchère et par année.

Chaque torchère est rattachée à sa wilaya (contours `wilaya-boundaries` de `divisions-administratives`).

    python scripts/torcheres/calculer.py [--sortie DOSSIER] [--cache DOSSIER]
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import openpyxl

URL_PAGE = "https://www.worldbank.org/en/programs/gasflaringreduction/global-flaring-data"
URL_API = "https://api.data-dz.com"
AGENT = "data-dz-torcheres/1.0 (+https://github.com/new-algeria/api-dz-backend)"
MOTIF_SITES = re.compile(r'https://thedocs\.worldbank\.org/[^"\'\s<>]+/Flare-Volume-Estimates-by-individual-Flare-Location-(\d{4})-(\d{4})\.xlsx')
MOTIF_PAYS = re.compile(r'https://thedocs\.worldbank\.org/[^"\'\s<>]+/Flare-volume-and-intensity-estimates-(\d{4})-(\d{4})\.xlsx')
PAYS = "Algeria"
MARGE_KM = 25  # torchère juste hors d'un contour simplifié (frontière libyenne ou tunisienne)

TYPES_CHAMP = {"OIL": ("Champ de pétrole", "حقل نفط"), "GAS": ("Champ de gaz", "حقل غاز"), "LNG": ("Usine de GNL", "مصنع غاز طبيعي مسال")}
TAILLES = {"Small": "petite", "Medium": "moyenne", "Large": "grande"}
INDICATEURS = {
    "volume": ("Gaz brûlé à la torche", "milliards de m³"),
    "intensite": ("Intensité du torchage", "m³ par baril de pétrole"),
    "production": ("Production de pétrole", "milliers de barils par jour"),
    "torcheres": ("Torchères détectées", "torchères"),
    "part_monde": ("Part de l'Algérie dans le torchage mondial", "%"),
    "OIL": ("Gaz brûlé : champs de pétrole", "milliards de m³"),
    "GAS": ("Gaz brûlé : champs de gaz", "milliards de m³"),
    "LNG": ("Gaz brûlé : usines de GNL", "milliards de m³"),
    "NA": ("Gaz brûlé : torchères non attribuées", "milliards de m³"),
}


# --- Réseau -------------------------------------------------------------------------------------------------------


def ouvrir(url: str, delai: int = 300, essais: int = 4):
    for essai in range(1, essais + 1):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=delai)
        except urllib.error.HTTPError as erreur:
            if erreur.code < 500 or essai == essais:
                raise
            cause = f"HTTP {erreur.code}"
        except (urllib.error.URLError, TimeoutError, ConnectionError) as erreur:
            if essai == essais:
                raise
            cause = str(getattr(erreur, "reason", erreur))
        print(f"{url} : {cause}, nouvel essai dans {20 * essai} s.")
        time.sleep(20 * essai)
    raise RuntimeError("inaccessible")


def telecharger(url: str, destination: Path) -> Path:
    if destination.exists() and destination.stat().st_size > 0:
        return destination
    destination.parent.mkdir(parents=True, exist_ok=True)
    print(f"Téléchargement de {url}")
    temporaire = destination.with_suffix(destination.suffix + ".part")
    with ouvrir(url, delai=900) as reponse, open(temporaire, "wb") as fichier:
        while bloc := reponse.read(1 << 20):
            fichier.write(bloc)
    temporaire.replace(destination)
    return destination


def adresses_classeurs(page: str) -> tuple[str, str, int]:
    """Adresses des deux classeurs les plus récents cités par la page, et leur dernière année."""
    def plus_recent(motif: re.Pattern) -> tuple[str, int]:
        trouves = [(m.group(0), int(m.group(2))) for m in motif.finditer(page)]
        if not trouves:
            sys.exit(f"Aucun classeur « {motif.pattern.split('/')[-1]} » sur {URL_PAGE} : la page a changé.")
        return max(trouves, key=lambda t: t[1])
    sites, fin_sites = plus_recent(MOTIF_SITES)
    pays, fin_pays = plus_recent(MOTIF_PAYS)
    if fin_sites != fin_pays:
        sys.exit(f"Classeurs de fins différentes ({fin_sites} et {fin_pays}).")
    return sites, pays, fin_sites


# --- Wilayas ------------------------------------------------------------------------------------------------------


def _anneaux(geometrie: dict):
    polygones = [geometrie["coordinates"]] if geometrie["type"] == "Polygon" else geometrie["coordinates"]
    for polygone in polygones:
        yield polygone


def dans_polygone(lon: float, lat: float, polygone: list) -> bool:
    """Test pair-impair : dans l'anneau extérieur et hors des trous."""
    def dans_anneau(anneau) -> bool:
        dedans = False
        for (x1, y1), (x2, y2) in zip(anneau, anneau[1:] + anneau[:1]):
            if (y1 > lat) != (y2 > lat) and lon < x1 + (lat - y1) * (x2 - x1) / (y2 - y1):
                dedans = not dedans
        return dedans
    return dans_anneau(polygone[0]) and not any(dans_anneau(trou) for trou in polygone[1:])


def distance_segment_km(lon: float, lat: float, a: list, b: list) -> float:
    """Distance d'un point à un segment, en projection locale (suffisant à quelques dizaines de kilomètres)."""
    kx, ky = 111.32 * math.cos(math.radians(lat)), 110.57
    ax, ay = (a[0] - lon) * kx, (a[1] - lat) * ky
    bx, by = (b[0] - lon) * kx, (b[1] - lat) * ky
    dx, dy = bx - ax, by - ay
    longueur = dx * dx + dy * dy
    t = 0 if longueur == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / longueur))
    return math.hypot(ax + t * dx, ay + t * dy)


class Wilayas:
    def __init__(self, entites: list[dict], noms: dict[int, dict]):
        self.liste = []
        for entite in entites:
            code = int(entite["properties"]["code"])
            polygones = list(_anneaux(entite["geometry"]))
            points = [p for poly in polygones for p in poly[0]]
            limites = (min(p[0] for p in points), min(p[1] for p in points), max(p[0] for p in points), max(p[1] for p in points))
            self.liste.append({"code": code, "nom": noms[code]["name_fr"], "nom_ar": noms[code].get("name_ar"), "polygones": polygones, "limites": limites})

    def localiser(self, lon: float, lat: float) -> dict | None:
        for w in self.liste:
            o, s, e, n = w["limites"]
            if o <= lon <= e and s <= lat <= n and any(dans_polygone(lon, lat, p) for p in w["polygones"]):
                return w
        # Hors des contours simplifiés : la wilaya dont le bord est le plus proche, jusqu'à MARGE_KM.
        meilleure, distance, degres = None, math.inf, MARGE_KM / 100 + 0.01
        for w in self.liste:
            o, s, e, n = w["limites"]
            if lon < o - degres or lon > e + degres or lat < s - degres or lat > n + degres:
                continue
            for poly in w["polygones"]:
                anneau = poly[0]
                for a, b in zip(anneau, anneau[1:]):
                    d = distance_segment_km(lon, lat, a, b)
                    if d < distance:
                        meilleure, distance = w, d
        return meilleure if distance <= MARGE_KM else None


def charger_wilayas(cache: Path) -> Wilayas:
    base = f"{URL_API}/v1/datasets/divisions-administratives/download"
    contours = telecharger(f"{base}?format=geojson&file=wilaya-boundaries&inline=1", cache / "wilaya-boundaries.geojson")
    noms = telecharger(f"{base}?format=json&file=wilayas&inline=1", cache / "wilayas.json")
    par_code = {int(w["code"]): w for w in json.loads(noms.read_text(encoding="utf-8"))["wilayas"]}
    entites = json.loads(contours.read_text(encoding="utf-8"))["features"]
    if len(entites) != 69 or len(par_code) != 69:
        sys.exit(f"{len(entites)} contours et {len(par_code)} noms de wilayas au lieu de 69.")
    return Wilayas(entites, par_code)


# --- Lecture des classeurs ----------------------------------------------------------------------------------------


def lire_pays(chemin: Path) -> dict[str, dict]:
    """{feuille: {"annees": [...], "pays": {nom: [valeurs]}}} pour les trois feuilles par pays."""
    classeur = openpyxl.load_workbook(chemin, read_only=True, data_only=True)
    feuilles = {}
    for cle, nom in (("volume", "Flare volume"), ("intensite", "Flaring intensity"), ("production", "Oil production")):
        if nom not in classeur.sheetnames:
            sys.exit(f"Feuille « {nom} » absente du classeur par pays.")
        lignes = list(classeur[nom].iter_rows(values_only=True))
        annees = [int(a) for a in lignes[0][1:] if isinstance(a, (int, float))]
        pays = {}
        for ligne in lignes[1:]:
            if ligne and isinstance(ligne[0], str) and ligne[0].strip():
                pays[ligne[0].strip()] = [float(v) if isinstance(v, (int, float)) else None for v in ligne[1 : 1 + len(annees)]]
        feuilles[cle] = {"annees": annees, "pays": pays}
    return feuilles


COLONNES_SITES = {"id": "id", "lat": "lat", "lon": "lon", "Country": "pays", "BCM": "bcm", "Year": "annee", "Field type": "type", "Operator": "operateur", "Field name": "champ", "Flare Level": "taille"}


def lire_sites(chemin: Path, pays: str = PAYS) -> list[dict]:
    """Lignes (torchère × année) d'un pays, de la feuille « Dashboard_file » (la seule en format long)."""
    classeur = openpyxl.load_workbook(chemin, read_only=True, data_only=True)
    feuille = classeur["Dashboard_file"] if "Dashboard_file" in classeur.sheetnames else classeur.worksheets[0]
    lignes = feuille.iter_rows(values_only=True)
    entete = [str(c).strip() if c is not None else "" for c in next(lignes)]
    manquantes = [c for c in COLONNES_SITES if c not in entete]
    if manquantes:
        sys.exit(f"Colonnes absentes du classeur des torchères : {', '.join(manquantes)}.")
    indices = {COLONNES_SITES[c]: entete.index(c) for c in COLONNES_SITES}
    resultat = []
    for ligne in lignes:
        if ligne[indices["pays"]] != pays:
            continue
        r = {cle: ligne[i] for cle, i in indices.items()}
        r["bcm"] = float(r["bcm"] or 0)
        r["annee"] = int(r["annee"])
        for cle in ("type", "operateur", "champ"):
            valeur = str(r[cle] or "").strip()
            r[cle] = None if valeur in ("", "NA", "N/A") else valeur
        resultat.append(r)
    return resultat


# --- Calculs ------------------------------------------------------------------------------------------------------


def arrondi(valeur, decimales: int):
    if valeur is None or (isinstance(valeur, float) and not math.isfinite(valeur)):
        return None
    return int(round(valeur)) if decimales == 0 else round(float(valeur), decimales)


def nombre_fr(valeur: float, decimales: int = 0) -> str:
    texte = f"{valeur:,.{decimales}f}".replace(",", " ").replace(".", ",")
    return texte


def par_annee(feuilles: dict, lignes_sites: list[dict]) -> list[dict]:
    """Fichier principal en format long : une ligne par année et par indicateur."""
    annees = feuilles["volume"]["annees"]
    algerie = {cle: feuilles[cle]["pays"].get(PAYS) for cle in ("volume", "intensite", "production")}
    if not all(algerie.values()):
        sys.exit("L'Algérie est absente d'une feuille du classeur par pays.")
    lignes = []
    for i, annee in enumerate(annees):
        du_jour = [r for r in lignes_sites if r["annee"] == annee]
        monde = sum(v[i] or 0 for v in feuilles["volume"]["pays"].values())
        valeurs = {
            "volume": arrondi(algerie["volume"][i], 3),
            "intensite": arrondi(algerie["intensite"][i], 1),
            "production": arrondi(algerie["production"][i], 0),
            "torcheres": sum(1 for r in du_jour if r["bcm"] > 0),
            "part_monde": arrondi((algerie["volume"][i] or 0) / monde * 100, 2) if monde else None,
        }
        for type_ in ("OIL", "GAS", "LNG", "NA"):
            valeurs[type_] = arrondi(sum(r["bcm"] for r in du_jour if (r["type"] or "NA") == type_), 3)
        for cle, valeur in valeurs.items():
            if valeur is not None:
                nom, unite = INDICATEURS[cle]
                lignes.append({"annee": annee, "indicateur": nom, "valeur": valeur, "unite": unite})
    return lignes


def torcheres(lignes_sites: list[dict], wilayas: Wilayas, derniere: int):
    """Carte (une entité par torchère), tableau torchère × année et liste des torchères sans wilaya."""
    par_site: dict[str, dict] = {}
    for r in lignes_sites:
        site = par_site.setdefault(r["id"], {"info": r, "volumes": {}})
        site["volumes"][r["annee"]] = r["bcm"] * 1000  # millions de m³
        if r["annee"] >= site["info"]["annee"]:
            site["info"] = r
    premiere = min(r["annee"] for r in lignes_sites)
    sites = sorted(par_site.items(), key=lambda kv: (-kv[1]["volumes"].get(derniere, 0), -sum(kv[1]["volumes"].values()), kv[0]))

    entites, tableau, sans_wilaya = [], [], []
    for identifiant, site in sites:
        info, volumes = site["info"], site["volumes"]
        lon, lat = float(info["lon"]), float(info["lat"])
        wilaya = wilayas.localiser(lon, lat)
        if wilaya is None:
            sans_wilaya.append(identifiant)
            continue
        actives = sorted(a for a, v in volumes.items() if v > 0)
        if not actives:
            continue
        type_fr, type_ar = TYPES_CHAMP.get(info["type"] or "", ("Type non précisé", "نوع غير محدد"))
        champ = info["champ"]
        volume = volumes.get(derniere, 0)
        nom = f"Torchère de {champ}" if champ else "Torchère sans champ attribué"
        statut = f"{nombre_fr(volume, 1)} millions de m³ brûlés en {derniere}" if volume > 0 else f"non détectée en {derniere} (dernière détection en {actives[-1]})"
        statut_ar = f"{nombre_fr(volume, 1)} مليون م³ محروقة في {derniere}" if volume > 0 else f"لم تُرصد في {derniere} (آخر رصد في {actives[-1]})"
        moyenne = sum(volumes.values()) / len(volumes)
        entites.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [round(lon, 5), round(lat, 5)]},
            "properties": {
                "nom": nom,
                "resume": f"{statut} · {type_fr}" + (f" · {info['operateur']}" if info["operateur"] else ""),
                "nom_ar": f"شعلة {champ}" if champ else "شعلة غير منسوبة إلى حقل",
                "resume_ar": f"{statut_ar} · {type_ar}",
                "champ": champ,
                "operateur": info["operateur"],
                "type_champ": type_fr,
                "taille": TAILLES.get(str(info["taille"]), None),
                "code_wilaya": f"{wilaya['code']:02d}",
                "wilaya": wilaya["nom"],
                "wilaya_ar": wilaya["nom_ar"],
                f"volume_{derniere}_millions_m3": arrondi(volume, 2),
                f"volume_moyen_{premiere}_{derniere}_millions_m3": arrondi(moyenne, 2),
                "active": volume > 0,
                "premiere_detection": actives[0],
                "derniere_detection": actives[-1],
                "identifiant": identifiant,
            },
        })
        for annee in sorted(volumes):
            tableau.append({
                "identifiant": identifiant,
                "champ": champ,
                "operateur": info["operateur"],
                "type_champ": type_fr,
                "code_wilaya": f"{wilaya['code']:02d}",
                "wilaya": wilaya["nom"],
                "annee": annee,
                "volume_millions_m3": arrondi(volumes[annee], 3),
            })
    return entites, tableau, sans_wilaya


def par_wilaya(tableau: list[dict], noms_ar: dict[str, str]) -> list[dict]:
    """Une ligne par wilaya qui a des torchères et par année (carte colorée)."""
    cumul: dict[tuple, dict] = {}
    for t in tableau:
        cle = (t["code_wilaya"], t["annee"])
        c = cumul.setdefault(cle, {"wilaya": t["wilaya"], "volume": 0.0, "torcheres": 0})
        c["volume"] += t["volume_millions_m3"] or 0
        c["torcheres"] += 1 if (t["volume_millions_m3"] or 0) > 0 else 0
    totaux: dict[int, float] = {}
    for (_, annee), c in cumul.items():
        totaux[annee] = totaux.get(annee, 0) + c["volume"]
    lignes = []
    for (code, annee), c in sorted(cumul.items()):
        lignes.append({
            "code_wilaya": code,
            "wilaya": c["wilaya"],
            "wilaya_ar": noms_ar.get(code),
            "annee": annee,
            "volume_millions_m3": arrondi(c["volume"], 2),
            "nb_torcheres": c["torcheres"],
            "part_nationale_pct": arrondi(c["volume"] / totaux[annee] * 100, 1) if totaux[annee] else None,
        })
    return lignes


def par_champ(tableau: list[dict], derniere: int) -> list[dict]:
    """Une ligne par champ (ou usine) : volume de la dernière année, moyenne, nombre de torchères, wilaya(s)."""
    champs: dict[str, dict] = {}
    for t in tableau:
        if not t["champ"]:
            continue
        c = champs.setdefault(t["champ"], {"operateur": t["operateur"], "type": t["type_champ"], "wilayas": set(), "volumes": {}, "torcheres": set()})
        c["wilayas"].add(t["wilaya"])
        c["volumes"][t["annee"]] = c["volumes"].get(t["annee"], 0) + (t["volume_millions_m3"] or 0)
        c["torcheres"].add(t["identifiant"])
    premiere = min(t["annee"] for t in tableau)
    lignes = []
    for champ, c in champs.items():
        lignes.append({
            "champ": champ,
            "operateur": c["operateur"],
            "type_champ": c["type"],
            "wilaya": ", ".join(sorted(c["wilayas"])),
            f"volume_{derniere}_millions_m3": arrondi(c["volumes"].get(derniere, 0), 2),
            f"volume_{premiere}_millions_m3": arrondi(c["volumes"].get(premiere, 0), 2),
            f"volume_cumule_{premiere}_{derniere}_millions_m3": arrondi(sum(c["volumes"].values()), 1),
            "nb_torcheres": len(c["torcheres"]),
        })
    lignes.sort(key=lambda l: (-l[f"volume_{derniere}_millions_m3"], l["champ"]))
    for rang, ligne in enumerate(lignes, 1):
        ligne["rang"] = rang
    return lignes


# --- Écriture -----------------------------------------------------------------------------------------------------


def ecrire(sortie: Path, nom: str, lignes: list[dict]) -> None:
    if not lignes:
        sys.exit(f"Fichier {nom} vide.")
    (sortie / f"{nom}.json").write_text(json.dumps(lignes, ensure_ascii=False) + "\n", encoding="utf-8")
    with open(sortie / f"{nom}.csv", "w", newline="", encoding="utf-8") as fichier:
        ecrivain = csv.DictWriter(fichier, fieldnames=list(lignes[0]))
        ecrivain.writeheader()
        ecrivain.writerows(lignes)


def rapport_de(annuelles: list[dict], entites: list[dict], wilayas_lignes: list[dict], champs: list[dict], derniere: int, sources: dict) -> dict:
    def valeur(indicateur: str, annee: int):
        return next((l["valeur"] for l in annuelles if l["annee"] == annee and l["indicateur"] == INDICATEURS[indicateur][0]), None)
    annees = sorted({l["annee"] for l in annuelles})
    volumes = {a: valeur("volume", a) for a in annees}
    pic = max(volumes, key=lambda a: volumes[a] or 0)
    wil = sorted((l for l in wilayas_lignes if l["annee"] == derniere), key=lambda l: -(l["volume_millions_m3"] or 0))
    return {
        **sources,
        "premiere_annee": annees[0],
        "derniere_annee": derniere,
        "volume_derniere_annee_mds_m3": volumes[derniere],
        "volume_premiere_annee_mds_m3": volumes[annees[0]],
        "annee_pic": pic,
        "volume_pic_mds_m3": volumes[pic],
        "intensite_derniere_annee": valeur("intensite", derniere),
        "intensite_premiere_annee": valeur("intensite", annees[0]),
        "part_monde_derniere_annee_pct": valeur("part_monde", derniere),
        "torcheres_actives_derniere_annee": valeur("torcheres", derniere),
        "torcheres_actives_premiere_annee": valeur("torcheres", annees[0]),
        "nb_torcheres": len(entites),
        "part_usines_gnl_pct": arrondi((valeur("LNG", derniere) or 0) / volumes[derniere] * 100, 1) if volumes[derniere] else None,
        "wilayas_en_tete": [{"wilaya": l["wilaya"], "volume_millions_m3": l["volume_millions_m3"], "part_pct": l["part_nationale_pct"]} for l in wil[:5]],
        "nb_wilayas": len(wil),
        "champs_en_tete": [{"champ": c["champ"], "operateur": c["operateur"], "wilaya": c["wilaya"], "volume_millions_m3": c[f"volume_{derniere}_millions_m3"]} for c in champs[:5]],
        "nb_lignes": {},
    }


def main() -> None:
    analyseur = argparse.ArgumentParser(description=__doc__)
    analyseur.add_argument("--sortie", default=str(Path(__file__).with_name("sortie")))
    analyseur.add_argument("--cache", default=str(Path(__file__).with_name("cache")))
    arguments = analyseur.parse_args()
    sortie, cache = Path(arguments.sortie), Path(arguments.cache)
    sortie.mkdir(parents=True, exist_ok=True)

    with ouvrir(URL_PAGE) as reponse:
        page = reponse.read().decode("utf-8", "replace")
    url_sites, url_pays, derniere = adresses_classeurs(page)
    print(f"Classeurs jusqu'à {derniere} :\n  {url_sites}\n  {url_pays}")
    feuilles = lire_pays(telecharger(url_pays, cache / url_pays.rsplit("/", 1)[1]))
    lignes_sites = lire_sites(telecharger(url_sites, cache / url_sites.rsplit("/", 1)[1]))
    if feuilles["volume"]["annees"][-1] != derniere:
        sys.exit(f"Le classeur par pays finit en {feuilles['volume']['annees'][-1]}, pas en {derniere}.")
    print(f"{len(lignes_sites)} lignes torchère × année pour l'Algérie.")

    wilayas = charger_wilayas(cache)
    annuelles = par_annee(feuilles, lignes_sites)
    entites, tableau, sans_wilaya = torcheres(lignes_sites, wilayas, derniere)
    if sans_wilaya:
        print(f"Torchères hors des contours (> {MARGE_KM} km), écartées : {', '.join(sans_wilaya)}")
    noms_ar = {f"{w['code']:02d}": w["nom_ar"] for w in wilayas.liste}
    wilayas_lignes = par_wilaya(tableau, noms_ar)
    champs = par_champ(tableau, derniere)

    ecrire(sortie, "torcheres-par-annee", annuelles)
    ecrire(sortie, "torcheres-wilayas", wilayas_lignes)
    ecrire(sortie, "torcheres-par-site", tableau)
    ecrire(sortie, "champs-torcheres", champs)
    (sortie / "torcheres.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": entites}, ensure_ascii=False) + "\n", encoding="utf-8")

    rapport = rapport_de(annuelles, entites, wilayas_lignes, champs, derniere, {"url_classeur_sites": url_sites, "url_classeur_pays": url_pays, "torcheres_sans_wilaya": len(sans_wilaya)})
    rapport["nb_lignes"] = {"torcheres": len(entites), "torcheres-par-annee": len(annuelles), "torcheres-wilayas": len(wilayas_lignes), "torcheres-par-site": len(tableau), "champs-torcheres": len(champs)}
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(rapport, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
