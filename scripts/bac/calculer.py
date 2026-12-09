"""Moyennes minimales d'orientation des bacheliers : lecture des listes officielles (PDF du MESRS).

Le ministère publie chaque été un PDF « Moyennes minimales BAC AAAA » (affectation des nouveaux bacheliers),
repris par les universités. Les éditions 2023 à 2026 ont la même mise en page et les mêmes codes
d'établissement et de filière : on peut suivre une filière d'une année à l'autre. Avant 2023 (BAC 2021 et
plus anciens), les codes de filière étaient différents (« 700 » pour Médecine) : pas de comparaison directe.

    python scripts/bac/calculer.py --cache DOSSIER --sortie DOSSIER

Écrit `moyennes-minimales` (toutes les lignes), `series-phares` (format long, quelques filières suivies) et
`rapport.json`.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import urllib.request
from pathlib import Path

AGENT = "data-dz/1.0 (+https://data-dz.com)"

# Une ligne par édition. Ajouter la nouvelle chaque été (même mise en page), puis lancer l'action avec « forcer ».
# phase : phase d'affectation annoncée par la page qui publie le PDF (le PDF lui-même ne la donne pas).
EDITIONS = [
    {"annee": 2023, "phase": "2", "url": "https://www.esi.dz/wp-content/uploads/2023/08/Moyennes-minimales-BAC2023.pdf"},
    {"annee": 2024, "phase": "", "url": "https://www.ummto.dz/vrp/wp-content/uploads/moy_min_bac2024.pdf"},
    {"annee": 2025, "phase": "2", "url": "https://www.esi.dz/wp-content/uploads/2025/08/Moyennes-minimales-BAC-2025.pdf"},
    {"annee": 2026, "phase": "2", "url": "https://www.esi.dz/wp-content/uploads/2026/08/BAC-2026-Moyennes-minimales-2026.pdf"},
]

# Filières suivies dans le fichier principal (courbe de la fiche) : (code établissement, code filière, libellé).
# Min1 = moyenne minimale du premier choix.
SERIES_PHARES = [
    ("C99", "P01MAL01", "Médecine (recrutement national)"),
    ("C99", "P02MAL01", "Pharmacie (recrutement national)"),
    ("C99", "P03MAL01", "Médecine dentaire (recrutement national)"),
    ("P07", "C00CAN04", "École nationale supérieure en intelligence artificielle (ENSIA), Alger"),
    ("P04", "C00CAN01", "École nationale supérieure d'informatique (ESI), Alger"),
    ("P42", "C00CAN02", "École supérieure en informatique (ESI), Sidi Bel Abbès"),
    ("W93", "C00CAN03", "École supérieure en sciences et technologies de l'informatique et du numérique (ESTIN), Béjaïa"),
    ("P05", "C00CAN06", "École nationale supérieure des technologies avancées (ENSTA), Alger : informatique"),
    ("P05", "A00CAN15", "École nationale supérieure des technologies avancées (ENSTA), Alger : sciences et technologies"),
    ("P09", "A00CAN13", "École nationale supérieure des systèmes autonomes (ENSSA), Alger"),
    ("P10", "A00CAN14", "École nationale supérieure des nanosciences et nanotechnologies (ENSNN), Alger"),
    ("P08", "C00CAN05", "École nationale supérieure de mathématiques (ENSM), Alger"),
    ("C05", "A00CAN04", "École nationale polytechnique (ENP), Alger"),
    ("P27", "A00CAN08", "École nationale polytechnique d'Oran (ENPO)"),
    ("E37", "A00CAN07", "École nationale supérieure polytechnique de Constantine (ENSPC)"),
    ("P03", "N00CAN01", "École polytechnique d'architecture et d'urbanisme (EPAU), Alger"),
    ("C04", "F00CAN06", "École des hautes études commerciales (EHEC), Koléa"),
    ("C27", "A03LAN01", "Université M'Hamed Bougara de Boumerdès : hydrocarbures"),
    ("C27", "A17LAN01", "Université M'Hamed Bougara de Boumerdès : électronique (enseignement en anglais)"),
    ("C01", "C01TCL02", "Université des sciences et de la technologie Houari Boumediene (USTHB), Alger : informatique"),
    ("C01", "A00LAL03", "Université des sciences et de la technologie Houari Boumediene (USTHB), Alger : sciences et technologies"),
]

CODE_FIL = re.compile(r"^(?=.*\d)(?=.*[A-Z])[A-Z0-9]{7,9}$")
CODE_ETB = re.compile(r"^[A-Z0-9]{3}$")
MOYENNE = re.compile(r"^(\d{1,2},\d{2}|--|NC|)$")
# Bornes des colonnes du tableau (points PDF, identiques de 2023 à 2026) :
# code étab. | établissement | code filière | filière | Min1 | Min2 | Min3
BORNES = [27, 64, 293, 350, 630, 661, 692, 729]
COLONNES = ["annee_bac", "phase_affectation", "code_etablissement", "etablissement", "code_filiere", "filiere",
            "Min1", "Min2", "Min3", "page_pdf", "source_pdf"]


def colonne(x: float) -> int:
    """Indice de la colonne (0 à 6) d'un mot d'après sa position horizontale."""
    for i, borne in enumerate(BORNES[1:]):
        if x < borne - 1:
            return i
    return len(BORNES) - 2


def lignes_de_page(mots: list[dict], hauteur: float) -> list[dict]:
    """Regroupe les mots d'une page en lignes du tableau.

    Chaque ligne commence au code de filière (toujours sur la première ligne de la case) et s'arrête au code
    suivant ou au pied de page (« Pour les moyennes minimales… », « 12/350 E.S.I. … »). Les noms longs qui
    passent sur deux lignes restent ainsi dans leur case, même pour la dernière ligne de la page, qui n'a pas
    de bordure basse dans le PDF.
    """
    pied = min([m["top"] for m in mots if m["text"] in ("Pour", "E.S.I.") and m["top"] > 500] or [hauteur])
    ancres = sorted(m["top"] for m in mots if 290 < m["x0"] < 345 and m["top"] < pied and CODE_FIL.match(m["text"]))
    sortie = []
    for i, haut in enumerate(ancres):
        bas = ancres[i + 1] if i + 1 < len(ancres) else pied
        cols: dict[int, list[str]] = {}
        for m in sorted((m for m in mots if haut - 1 <= m["top"] < bas - 1), key=lambda m: (round(m["top"]), m["x0"])):
            cols.setdefault(colonne(m["x0"]), []).append(m["text"])
        texte = lambda j: " ".join(cols.get(j, []))
        code_fil = texte(2).split()
        sortie.append({
            "code_etablissement": texte(0),
            "etablissement": texte(1),
            "code_filiere": code_fil[0],
            # Le code peut être suivi d'un sigle sur la même case (« A00CAN04 FB ST ») : il reste dans la filière.
            "filiere": " ".join(code_fil[1:] + cols.get(3, [])),
            "Min1": texte(4).replace(".", ","),
            "Min2": texte(5).replace(".", ","),
            "Min3": texte(6).replace(".", ","),
        })
    return sortie


def lire_pdf(chemin: Path, edition: dict) -> list[dict]:
    import pdfplumber

    lignes = []
    precedent = ""
    with pdfplumber.open(chemin) as pdf:
        for numero, page in enumerate(pdf.pages, start=1):
            for ligne in lignes_de_page(page.extract_words(), page.height):
                # Une case d'établissement vide reprend celle du dessus (fusion de cellules).
                ligne["code_etablissement"] = ligne["code_etablissement"] or precedent
                precedent = ligne["code_etablissement"]
                lignes.append({"annee_bac": str(edition["annee"]), "phase_affectation": edition["phase"], **ligne,
                               "page_pdf": str(numero), "source_pdf": edition["url"]})
    return lignes


def controler(lignes: list[dict], annee: int) -> None:
    if len(lignes) < 1000:
        raise ValueError(f"BAC {annee} : {len(lignes)} lignes seulement, mise en page changée ?")
    for ligne in lignes:
        if not CODE_ETB.match(ligne["code_etablissement"]):
            raise ValueError(f"BAC {annee}, page {ligne['page_pdf']} : code d'établissement illisible {ligne['code_etablissement']!r}")
        for cle in ("Min1", "Min2", "Min3"):
            if not MOYENNE.match(ligne[cle]):
                raise ValueError(f"BAC {annee}, page {ligne['page_pdf']} : {cle} illisible {ligne[cle]!r}")


def nombre(valeur: str) -> float | None:
    try:
        return float(valeur.replace(",", "."))
    except ValueError:
        return None


def series_phares(lignes: list[dict]) -> list[dict]:
    """Format long annee / indicateur / valeur / unite pour les filières de SERIES_PHARES (Min1)."""
    index: dict[tuple[str, str, str], dict] = {}
    for ligne in lignes:
        index.setdefault((ligne["annee_bac"], ligne["code_etablissement"], ligne["code_filiere"]), ligne)
    annees = sorted({ligne["annee_bac"] for ligne in lignes})
    sortie = []
    for etab, fil, libelle in SERIES_PHARES:
        points = 0
        for annee in annees:
            ligne = index.get((annee, etab, fil))
            valeur = nombre(ligne["Min1"]) if ligne else None
            if valeur is None:
                continue
            points += 1
            sortie.append({"annee": int(annee), "indicateur": libelle, "valeur": valeur, "unite": "/20",
                           "code_etablissement": etab, "code_filiere": fil})
        if points < 2:
            raise ValueError(f"Série « {libelle} » : {points} année(s) seulement (code changé ?)")
    return sortie


def ecrire(dossier: Path, nom: str, lignes: list[dict]) -> None:
    (dossier / f"{nom}.json").write_text(json.dumps(lignes, ensure_ascii=False), encoding="utf-8")
    with open(dossier / f"{nom}.csv", "w", newline="", encoding="utf-8") as fichier:
        ecrivain = csv.DictWriter(fichier, list(lignes[0]))
        ecrivain.writeheader()
        ecrivain.writerows(lignes)


def telecharger(url: str, chemin: Path) -> None:
    if chemin.exists() and chemin.stat().st_size > 0:
        return
    requete = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(requete, timeout=120) as reponse:
        contenu = reponse.read()
    if not contenu.startswith(b"%PDF"):
        raise ValueError(f"{url} n'a pas renvoyé un PDF")
    chemin.write_bytes(contenu)


def main() -> None:
    parametres = argparse.ArgumentParser()
    parametres.add_argument("--cache", default="cache")
    parametres.add_argument("--sortie", default="sortie")
    args = parametres.parse_args()
    cache, sortie = Path(args.cache), Path(args.sortie)
    cache.mkdir(parents=True, exist_ok=True)
    sortie.mkdir(parents=True, exist_ok=True)

    toutes: list[dict] = []
    par_annee = {}
    for edition in EDITIONS:
        chemin = cache / f"bac-{edition['annee']}.pdf"
        telecharger(edition["url"], chemin)
        lignes = lire_pdf(chemin, edition)
        controler(lignes, edition["annee"])
        par_annee[str(edition["annee"])] = len(lignes)
        print(f"BAC {edition['annee']} : {len(lignes)} lignes", file=sys.stderr)
        toutes.extend(lignes)
    # La plus récente en premier : c'est elle que montre l'aperçu de la fiche.
    toutes.sort(key=lambda l: -int(l["annee_bac"]))
    phares = series_phares(toutes)

    ecrire(sortie, "moyennes-minimales", toutes)
    ecrire(sortie, "series-phares", phares)
    annees = sorted(int(a) for a in par_annee)
    rapport = {
        "nb_lignes": {"moyennes-minimales": len(toutes), "series-phares": len(phares)},
        "lignes_par_annee": par_annee,
        "premiere_annee": annees[0],
        "derniere_annee": annees[-1],
        "nb_series": len(SERIES_PHARES),
        "nb_etablissements_derniere_annee": len({l["code_etablissement"] for l in toutes if l["annee_bac"] == str(annees[-1])}),
        "editions": EDITIONS,
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{len(toutes)} lignes, {len(phares)} points de séries → {sortie}", file=sys.stderr)


if __name__ == "__main__":
    main()
