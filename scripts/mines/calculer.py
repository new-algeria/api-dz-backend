"""
Production minière de l'Algérie, d'après les tableaux « Production of mineral commodities » de l'USGS (National
Minerals Information Center, Minerals Yearbook, volume III, chapitre Algérie ; domaine public des États-Unis).

- La page Algérie de l'USGS liste un classeur Excel par édition (2006 → la plus récente). Chaque classeur couvre
  5 années ; les éditions sont assemblées année par année, la plus récente l'emportant (elle corrige les précédentes).
- Les libellés anglais changent d'une édition à l'autre : seules les séries de SERIES, reconnues par des expressions
  régulières sur « parent > libellé », forment le fichier principal ; toutes les lignes lues restent dans
  `production-miniere-detail`, avec leur libellé d'origine.
- Unités ramenées à la tonne (kilogramme pour l'or et l'argent, million de m³ pour l'hélium). « e » = estimation de
  l'USGS, « r » = révisé, « p » = provisoire (colonne `code_statut`).

    python scripts/mines/calculer.py [--cache DOSSIER] [--sortie DOSSIER] [--dossier-classeurs DOSSIER]

Écrit : production-miniere (principal, format long), production-miniere-tableau (une colonne par série),
production-miniere-detail, rapport.json.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

DOSSIER = Path(__file__).resolve().parent
PAGE = "https://www.usgs.gov/centers/national-minerals-information-center/algeria"
AGENT = "data-dz-mines/1.0 (+https://github.com/new-algeria/api-dz-backend)"


@dataclass(frozen=True)
class Serie:
    code: str
    nom: str
    nom_ar: str
    motif: str  # expression régulière cherchée dans « parent > libellé » en minuscules
    nature: str  # masse | volume
    unite: str  # unité publiée
    facteur: float  # tonnes (ou m³) → unité publiée
    hors_hydrocarbures: bool = True


SERIES = [
    Serie("phosphate", "Phosphate (minerai)", "الفوسفات (خام)", r"phosphate rock.*gross weight|phosphate rock, gross", "masse", "tonnes", 1),
    Serie("fer", "Minerai de fer", "خام الحديد", r"iron ore.*gross weight", "masse", "tonnes", 1),
    Serie("acier", "Acier brut", "الصلب الخام", r"steel, crude|raw steel|crude steel", "masse", "tonnes", 1),
    Serie("fonte", "Fonte", "حديد الزهر", r"pig iron", "masse", "tonnes", 1),
    Serie("fer_reduit", "Fer de réduction directe", "الحديد المختزل مباشرة", r"direct.reduced iron", "masse", "tonnes", 1),
    Serie("ciment", "Ciment", "الإسمنت", r"(^|> )cement", "masse", "tonnes", 1),
    Serie("calcaire_ciment", "Calcaire pour ciment", "الحجر الجيري للإسمنت", r"limestone,? for cement", "masse", "tonnes", 1),
    Serie("or", "Or", "الذهب", r"(^|> )gold", "masse", "kilogrammes", 1000),
    Serie("argent", "Argent", "الفضة", r"(^|> )silver", "masse", "kilogrammes", 1000),
    Serie("zinc", "Zinc (contenu du minerai)", "الزنك (في الخام)", r"zinc.*(concentrate|mine).*zn content", "masse", "tonnes", 1),
    Serie("plomb", "Plomb (contenu du minerai)", "الرصاص (في الخام)", r"lead.*(concentrate|mine).*pb content", "masse", "tonnes", 1),
    Serie("mercure", "Mercure", "الزئبق", r"(^|> )mercury", "masse", "tonnes", 1),
    Serie("baryte", "Baryte", "الباريت", r"(^|> )barite", "masse", "tonnes", 1),
    Serie("bentonite", "Bentonite", "البنتونيت", r"bentonite", "masse", "tonnes", 1),
    Serie("kaolin", "Kaolin", "الكاولين", r"(^|> )kaolin", "masse", "tonnes", 1),
    Serie("gypse", "Gypse", "الجبس", r"(^|> )gypsum", "masse", "tonnes", 1),
    Serie("sel", "Sel", "الملح", r"(^|> )salt", "masse", "tonnes", 1),
    Serie("pouzzolane", "Pouzzolane", "البوزولان", r"pozzolan", "masse", "tonnes", 1),
    Serie("ammoniac", "Ammoniac (azote contenu)", "الأمونيا (النيتروجين)", r"ammonia", "masse", "tonnes", 1),
    Serie("helium", "Hélium", "الهيليوم", r"(^|> )helium", "volume", "millions de m³", 1e-6, False),
]

# Unités des tableaux : (nature, facteur vers la tonne ou le m³).
UNITES = {
    "metric tons": ("masse", 1.0),
    "thousand metric tons": ("masse", 1e3),
    "million metric tons": ("masse", 1e6),
    "kilograms": ("masse", 1e-3),
    "cubic meters": ("volume", 1.0),
    "thousand cubic meters": ("volume", 1e3),
    "million cubic meters": ("volume", 1e6),
    "thousand square meters": ("surface", 1e3),
    "thousand 42-gallon barrels": ("barils", 1e3),
    "42-gallon barrels": ("barils", 1.0),
}


# --- Réseau -------------------------------------------------------------------------------------------------------


def ouvrir(url: str, essais: int = 4) -> bytes:
    for essai in range(essais):
        try:
            requete = urllib.request.Request(url, headers={"User-Agent": AGENT})
            with urllib.request.urlopen(requete, timeout=120) as reponse:
                return reponse.read()
        except Exception as erreur:  # noqa: BLE001
            if essai == essais - 1:
                raise RuntimeError(f"{url} : {erreur}") from erreur
            time.sleep(5 * (essai + 1))
    raise AssertionError


def liens_classeurs(page: str) -> list[str]:
    """Classeurs Excel des tableaux de l'Algérie cités par la page (une adresse par édition, sans doublon)."""
    liens = re.findall(r'href="([^"]+\.xlsx?)"', page, flags=re.I)
    retenus: dict[str, str] = {}
    for lien in liens:
        nom = lien.rsplit("/", 1)[-1]
        if not re.match(r"myb3-\d{4}", nom, re.I) or not re.search(r"-(ag|algeria)\b", nom, re.I):
            continue
        if "assetspalladium" in lien:  # lien cassé de la page (barre oblique manquante)
            continue
        edition = edition_du_nom(nom)
        if edition and edition not in retenus:
            retenus[edition] = urllib.parse.urljoin(PAGE, lien)
    return [retenus[e] for e in sorted(retenus)]


def edition_du_nom(nom: str) -> str | None:
    """« myb3-2020-21-Algeria-advrel.xlsx » → « 2020-21 » ; « myb3-2014-ag.xls » → « 2014 »."""
    trouve = re.match(r"myb3-(\d{4}(?:-\d{2})?)", nom, re.I)
    return trouve.group(1) if trouve else None


# --- Lecture des classeurs ----------------------------------------------------------------------------------------


def feuilles(chemin: Path) -> dict[str, list[list]]:
    """Toutes les feuilles d'un classeur .xls ou .xlsx (reconnu à son contenu, pas à son extension)."""
    if chemin.read_bytes()[:2] == b"PK":
        import openpyxl

        classeur = openpyxl.load_workbook(chemin, data_only=True, read_only=True)
        return {nom: [list(r) for r in classeur[nom].iter_rows(values_only=True)] for nom in classeur.sheetnames}
    import xlrd

    classeur = xlrd.open_workbook(chemin)
    return {f.name: [f.row_values(i) for i in range(f.nrows)] for f in classeur.sheets()}


def table_production(classeur: dict[str, list[list]]) -> list[list]:
    for nom, lignes in classeur.items():
        if re.fullmatch(r"\s*table\s*0?1\s*", nom, re.I):
            return lignes
    for lignes in classeur.values():
        if any(isinstance(l[0] if l else None, str) and "PRODUCTION OF MINERAL COMMODITIES" in l[0].upper() for l in lignes[:6]):
            return lignes
    raise ValueError("tableau 1 introuvable")


def texte(valeur) -> str:
    return "" if valeur is None else str(valeur).strip()


def nombre(valeur) -> float | None:
    if isinstance(valeur, (int, float)) and not isinstance(valeur, bool):
        return float(valeur)
    t = texte(valeur).replace(",", "")
    if t in ("--", "-", "—"):
        return 0.0
    try:
        return float(t)
    except ValueError:
        return None


def libelle_propre(libelle: str) -> str:
    """Retire les renvois de note collés à la fin (« Gypsum5 », « Commodity2, 3 ») et les espaces."""
    libelle = re.sub(r"\s+", " ", libelle).strip()
    return re.sub(r"(?<=[a-z\)])\d+(,\s*\d+)*$", "", libelle).strip()


def unite_de(texte_unite: str) -> tuple[str, float] | None:
    t = re.sub(r"\s+", " ", texte_unite.lower()).strip().rstrip(".")
    t = re.sub(r",? ?gross weight", "", t)
    t = re.sub(r"\bmet\w*c tons?\b", "metric tons", t)  # « metirc tons » (édition 2022)
    return UNITES.get(t)


def lire_table(lignes: list[list]) -> list[dict]:
    """Lignes de production : libellé (avec ses parents), unité, année, valeur et statut (e, r, p)."""
    colonnes: dict[int, tuple[int, str]] = {}
    unite_defaut = ("masse", 1.0)
    unite_precedente = unite_defaut
    parents: list[str] = []
    precedente_parent = False
    sortie: list[dict] = []
    for ligne in lignes:
        cellules = list(ligne) + [None] * 16
        premiere = texte(cellules[0])
        if not premiere:
            continue
        bas = premiere.lower()
        if "unless otherwise specified" in bas:
            trouve = re.search(r"\(([^,)]*?)(?:,[^)]*)? unless", bas)
            if trouve and unite_de(trouve.group(1)):
                unite_defaut = unite_de(trouve.group(1))
            continue
        if bas.startswith("commodity"):
            colonnes = {}
            for j, c in enumerate(cellules[1:], start=1):
                trouve = re.match(r"^(\d{4})\s*(p?)", texte(c).replace(".0", ""))
                if trouve:
                    colonnes[j] = (int(trouve.group(1)), trouve.group(2))
            # Certains classeurs gardent des colonnes cachées d'une édition plus ancienne : seules les 5 dernières
            # années consécutives forment le tableau.
            if colonnes:
                fin = max(a for a, _ in colonnes.values())
                colonnes = {j: v for j, v in colonnes.items() if fin - 4 <= v[0] <= fin}
            continue
        if not colonnes:
            continue
        if premiere.isupper() and not any(nombre(cellules[j]) is not None for j in colonnes):
            parents, precedente_parent = [], False  # METALS, INDUSTRIAL MINERALS…
            continue
        valeurs = {j: nombre(cellules[j]) for j in colonnes}
        if all(v is None for v in valeurs.values()):
            if premiere.rstrip().endswith(":") or re.search(r":\s*\w?$", premiere):
                nom = libelle_propre(re.sub(r":\s*\w?$", "", premiere))
                if precedente_parent:
                    parents.append(nom)
                else:
                    parents = parents[:-1] + [nom] if parents else [nom]
                precedente_parent = True
            continue
        precedente_parent = False
        brut_unite = texte(cellules[2]) if not isinstance(cellules[2], (int, float)) else ""
        if brut_unite.lower().startswith("do"):
            unite = unite_precedente
        elif brut_unite and brut_unite.upper() != "NA" and unite_de(brut_unite):
            unite = unite_de(brut_unite)
        else:
            unite = unite_defaut
        unite_precedente = unite
        libelle = libelle_propre(premiere)
        chemin = " > ".join(parents + [libelle])
        for j, (annee, provisoire) in colonnes.items():
            valeur = valeurs[j]
            if valeur is None:
                continue
            drapeau = texte(cellules[j + 1]).lower() if j + 1 < len(cellules) and not isinstance(cellules[j + 1], (int, float)) else ""
            statut = "".join(sorted({c for c in drapeau + provisoire if c in "erp"}))
            sortie.append({"chemin": chemin, "nature": unite[0], "facteur": unite[1], "annee": annee, "valeur": valeur, "statut": statut})
    return sortie


# --- Assemblage ---------------------------------------------------------------------------------------------------


def serie_de(chemin: str) -> Serie | None:
    bas = chemin.lower()
    for serie in SERIES:
        if re.search(serie.motif, bas):
            return serie
    return None


def assembler(editions: list[tuple[str, list[dict]]]) -> tuple[dict, list[dict]]:
    """{code: {annee: (valeur, statut, edition)}} — la dernière édition l'emporte — et le détail de toutes les lignes."""
    series: dict[str, dict[int, tuple[float, str, str]]] = {}
    detail: dict[tuple[str, int], dict] = {}
    for edition, lignes in sorted(editions, key=lambda e: e[0]):
        vues: set[tuple[str, int]] = set()
        for l in lignes:
            cle = (l["chemin"], l["annee"])
            if cle not in vues:
                detail[cle] = {**l, "edition": edition}
            serie = serie_de(l["chemin"])
            if serie is None or l["nature"] != serie.nature or (serie.code, l["annee"]) in vues:
                continue
            vues.add((serie.code, l["annee"]))
            vues.add(cle)
            series.setdefault(serie.code, {})[l["annee"]] = (l["valeur"] * l["facteur"] * serie.facteur, l["statut"], edition)
    return series, sorted(detail.values(), key=lambda d: (d["chemin"], d["annee"]))


def incoherences(editions: list[tuple[str, list[dict]]], ecart_max: float = 4.0) -> list[dict]:
    """Même série, même année, deux éditions dont les valeurs diffèrent de plus d'un facteur `ecart_max` : presque
    toujours une unité mal lue (tonnes et milliers de tonnes), qui fausserait la série."""
    vues: dict[tuple[str, int], tuple[float, str]] = {}
    alertes = []
    for edition, lignes in sorted(editions, key=lambda e: e[0]):
        for l in lignes:
            serie = serie_de(l["chemin"])
            if serie is None or l["nature"] != serie.nature:
                continue
            valeur = l["valeur"] * l["facteur"]
            cle = (serie.code, l["annee"])
            if cle in vues:
                avant, edition_avant = vues[cle]
                if avant > 0 and valeur > 0 and max(avant, valeur) / min(avant, valeur) > ecart_max:
                    alertes.append({"serie": serie.code, "annee": l["annee"], "edition": edition, "valeur": valeur, "edition_precedente": edition_avant, "valeur_precedente": avant})
            vues[cle] = (valeur, edition)
    return alertes


def arrondi(valeur: float):
    if abs(valeur) >= 100:
        return int(round(valeur))
    return round(valeur, 2)


def fichiers(series: dict, detail: list[dict]) -> tuple[list[dict], list[dict], list[dict]]:
    par_code = {s.code: s for s in SERIES}
    long = []
    for code, annees in series.items():
        s = par_code[code]
        for annee in sorted(annees):
            valeur, statut, edition = annees[annee]
            long.append({"annee": annee, "indicateur": s.nom, "valeur": arrondi(valeur), "unite": s.unite, "code_statut": statut or None, "code_serie": s.code})
    long.sort(key=lambda l: (l["indicateur"], l["annee"]))
    annees = sorted({a for v in series.values() for a in v})
    tableau = []
    for annee in annees:
        ligne = {"annee": annee}
        for s in SERIES:
            if s.code in series:
                suffixe = {"tonnes": "t", "kilogrammes": "kg", "millions de m³": "millions_m3"}[s.unite]
                v = series[s.code].get(annee)
                ligne[f"{s.code}_{suffixe}"] = arrondi(v[0]) if v else None
        tableau.append(ligne)
    lignes_detail = [
        {
            "annee": d["annee"],
            "produit": d["chemin"],
            "valeur": arrondi(d["valeur"] * d["facteur"]),
            "unite": {"masse": "tonnes", "volume": "m³", "surface": "m²", "barils": "barils de 42 gallons"}[d["nature"]],
            "code_statut": d["statut"] or None,
            "edition_usgs": d["edition"],
        }
        for d in detail
    ]
    return long, tableau, lignes_detail


def rapport_de(series: dict, editions: list[str], adresses: list[str], detail: list[dict]) -> dict:
    par_code = {s.code: s for s in SERIES}
    derniere = max(a for v in series.values() for a in v)
    premiere = min(a for v in series.values() for a in v)

    def valeur(code, annee):
        v = series.get(code, {}).get(annee)
        return arrondi(v[0]) if v else None

    def premiere_annee_de(code):
        return min(series[code]) if code in series else None

    chiffres = {}
    for code in ("phosphate", "fer", "acier", "ciment", "or", "helium", "baryte", "zinc", "mercure", "fer_reduit", "ammoniac", "sel"):
        if code not in series:
            continue
        annees = sorted(series[code])
        positives = [a for a in annees if series[code][a][0] > 0] or annees
        debut, fin = positives[0], annees[-1]
        pic = max(annees, key=lambda a: series[code][a][0])
        chiffres[code] = {
            "nom": par_code[code].nom,
            "unite": par_code[code].unite,
            "premiere_annee": debut,
            "derniere_annee": fin,
            "valeur_debut": valeur(code, debut),
            "valeur_fin": valeur(code, fin),
            "annee_pic": pic,
            "valeur_pic": valeur(code, pic),
            "estimation_fin": "e" in series[code][fin][1],
            "derniere_annee_positive": max((a for a in annees if series[code][a][0] > 0), default=None),
        }
    return {
        "date_calcul": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "page": PAGE,
        "classeurs": adresses,
        "editions": editions,
        "derniere_edition": editions[-1],
        "premiere_annee": premiere,
        "derniere_annee": derniere,
        "nb_series": len(series),
        "nb_produits_detail": len({d["chemin"] for d in detail}),
        "series": chiffres,
        "series_absentes": [s.code for s in SERIES if s.code not in series],
        "nb_lignes": {},
        "_premiere_annee_phosphate": premiere_annee_de("phosphate"),
    }


def ecrire(sortie: Path, nom: str, lignes: list[dict]) -> None:
    sortie.mkdir(parents=True, exist_ok=True)
    (sortie / f"{nom}.json").write_text(json.dumps(lignes, ensure_ascii=False) + "\n", encoding="utf-8")
    with open(sortie / f"{nom}.csv", "w", newline="", encoding="utf-8") as f:
        ecrivain = csv.DictWriter(f, fieldnames=list(lignes[0]))
        ecrivain.writeheader()
        ecrivain.writerows(lignes)


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    p.add_argument("--sortie", type=Path, default=DOSSIER / "sortie")
    p.add_argument("--dossier-classeurs", type=Path, help="classeurs déjà téléchargés (essai hors ligne)")
    o = p.parse_args()

    if o.dossier_classeurs:
        chemins = sorted(c for c in o.dossier_classeurs.iterdir() if c.suffix.lower() in (".xls", ".xlsx"))
        adresses = [c.name for c in chemins]
    else:
        page = ouvrir(PAGE).decode("utf-8", "replace")
        adresses = liens_classeurs(page)
        if len(adresses) < 8:
            sys.exit(f"Seulement {len(adresses)} classeurs trouvés sur {PAGE} : page modifiée ?")
        o.cache.mkdir(parents=True, exist_ok=True)
        chemins = []
        for adresse in adresses:
            chemin = o.cache / adresse.rsplit("/", 1)[-1]
            if not chemin.exists():
                try:
                    chemin.write_bytes(ouvrir(adresse))
                except RuntimeError as erreur:
                    print(f"Classeur ignoré : {erreur}", file=sys.stderr)
                    continue
            chemins.append(chemin)

    editions = []
    for chemin in chemins:
        edition = edition_du_nom(chemin.name)
        try:
            lignes = lire_table(table_production(feuilles(chemin)))
        except Exception as erreur:  # noqa: BLE001
            print(f"{chemin.name} illisible ({erreur}) : ignoré.", file=sys.stderr)
            continue
        print(f"{chemin.name} : édition {edition}, {len(lignes)} valeurs.")
        editions.append((edition, lignes))
    if len(editions) < 8:
        sys.exit(f"Seulement {len(editions)} éditions lisibles.")

    series, detail = assembler(editions)
    long, tableau, lignes_detail = fichiers(series, detail)
    rapport = rapport_de(series, sorted(e for e, _ in editions), adresses, detail)
    rapport.pop("_premiere_annee_phosphate", None)
    # Écarts de plus d'un facteur 4 entre éditions : vraies révisions de l'USGS le plus souvent (gardées pour
    # information) ; au-delà d'un facteur 100, c'est une unité mal lue et la publication est bloquée par contenu.ts.
    rapport["revisions_importantes"] = incoherences(editions)
    ecrire(o.sortie, "production-miniere", long)
    ecrire(o.sortie, "production-miniere-tableau", tableau)
    ecrire(o.sortie, "production-miniere-detail", lignes_detail)
    rapport["nb_lignes"] = {"production-miniere": len(long), "production-miniere-tableau": len(tableau), "production-miniere-detail": len(lignes_detail)}
    (o.sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(rapport, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
