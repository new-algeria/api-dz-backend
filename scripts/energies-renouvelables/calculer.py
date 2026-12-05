"""
Potentiel solaire et potentiel éolien des 69 wilayas, à partir des deux atlas de la Banque mondiale (ESMAP),
publiés sous licence CC BY 4.0 :

- solaire : Global Solar Atlas 2.0 (Solargis), moyennes de long terme 1994–2018 ;
- éolien : Global Wind Atlas 4.0 (Université technique du Danemark, DTU), données Vortex.

    python -m venv .venv && .venv/bin/pip install -r scripts/energies-renouvelables/requirements.txt
    .venv/bin/python scripts/energies-renouvelables/calculer.py solaire [--cache DOSSIER] [--sortie DOSSIER]
    .venv/bin/python scripts/energies-renouvelables/calculer.py eolien  [--cache DOSSIER] [--sortie DOSSIER]

Solaire (≈ 230 Mo téléchargés) : potentiel-solaire-wilayas, production-solaire-mensuelle,
production-solaire-mensuelle-wilayas, rapport.json.
Éolien (≈ 1 Go téléchargé) : potentiel-eolien-wilayas, repartition-vitesse-vent, rapport.json.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

from commun import Masques, arrondi, charger_wilayas, ecrire, statistiques, surfaces_wilayas, telecharger

DOSSIER = Path(__file__).resolve().parent

# --- Global Solar Atlas -------------------------------------------------------------------------------------------
# L'API du site renvoie une redirection vers un lien signé (S3) ; HEAD répond 404, seul GET fonctionne.
URL_GSA = "https://api.globalsolaratlas.info/download/Algeria/Algeria_GISdata_LTAym_YearlyMonthlyTotals_GlobalSolarAtlas-v2_GEOTIFF.zip"
DOSSIER_GSA = "Algeria_GISdata_LTAy_YearlyMonthlyTotals_GlobalSolarAtlas-v2_GEOTIFF"
# Couche → (colonne publiée, plage plausible, décimales). Valeurs annuelles de long terme.
COUCHES_SOLAIRES = {
    "PVOUT": ("production_pv_kwh_kwc_an", (500.0, 2600.0), 0),
    "GHI": ("rayonnement_global_kwh_m2_an", (1000.0, 2800.0), 0),
    "DNI": ("rayonnement_direct_kwh_m2_an", (500.0, 3500.0), 0),
    "DIF": ("rayonnement_diffus_kwh_m2_an", (200.0, 1500.0), 0),
    "GTI": ("rayonnement_incline_optimal_kwh_m2_an", (1000.0, 3200.0), 0),
    "TEMP": ("temperature_moyenne_c", (-10.0, 45.0), 1),
    "OPTA": ("inclinaison_optimale_deg", (0.0, 60.0), 0),
}
SEUIL_PV = 1800.0  # kWh/kWc par an : part de la wilaya au-dessus (très bon gisement)
PLAGE_PV_NATIONALE = (1500.0, 2300.0)

# --- Global Wind Atlas --------------------------------------------------------------------------------------------
# L'API renvoie une redirection vers le CDN de l'atlas (gwa.cdn.nazkamapps.com/country_tifs_v4/…).
URL_GWA = "https://globalwindatlas.info/api/gis/country/DZA/{couche}"
COUCHES_EOLIENNES = {
    "wind-speed/50": ("vitesse_vent_50m_ms", (0.0, 25.0), 1.0, 2),
    "wind-speed/100": ("vitesse_vent_100m_ms", (0.0, 25.0), 1.0, 2),
    "wind-speed/150": ("vitesse_vent_150m_ms", (0.0, 25.0), 1.0, 2),
    "power-density/100": ("densite_puissance_100m_w_m2", (0.0, 5000.0), 1.0, 0),
    # Facteur de capacité d'une éolienne de référence de classe IEC I, II ou III (fraction → %).
    "capacity-factor_IEC1": ("facteur_capacite_iec1_pct", (0.0, 100.0), 100.0, 1),
    "capacity-factor_IEC2": ("facteur_capacite_iec2_pct", (0.0, 100.0), 100.0, 1),
    "capacity-factor_IEC3": ("facteur_capacite_iec3_pct", (0.0, 100.0), 100.0, 1),
}
SEUIL_VENT = 7.0  # m/s à 100 m : seuil courant d'un site éolien intéressant
CLASSES_VENT = [(0, 5), (5, 6), (6, 7), (7, 8), (8, 9), (9, None)]
PLAGE_VENT_NATIONALE = (4.0, 9.0)


def ligne_wilaya(code: int, noms: dict) -> dict:
    return {"code_wilaya": f"{code:02d}", "wilaya": noms[code]["name_fr"], "wilaya_ar": noms[code]["name_ar"]}


def solaire(cache: Path, sortie: Path) -> None:
    entites, noms = charger_wilayas(cache)
    archive = telecharger(URL_GSA, cache / "gsa-algeria-geotiff.zip")
    masques = Masques(entites)
    chemin = lambda nom: f"zip://{archive}!{DOSSIER_GSA}/{nom}.tif"

    resultats = {}
    for couche, (_, plage, _) in COUCHES_SOLAIRES.items():
        resultats[couche] = statistiques(chemin(couche), masques, plage, seuils=(SEUIL_PV,) if couche == "PVOUT" else ())
        print(f"{couche} lu.")
    mois = {m: statistiques(chemin(f"monthly/PVOUT_{m:02d}"), masques, (0.0, 300.0)) for m in range(1, 13)}
    superficies = surfaces_wilayas(chemin("PVOUT"), masques)

    codes = sorted(noms)
    lignes = []
    for code in codes:
        ligne = ligne_wilaya(code, noms)
        for couche, (colonne, _, decimales) in COUCHES_SOLAIRES.items():
            ligne[colonne] = arrondi(resultats[couche].moyenne(code), decimales)
        pv = resultats["PVOUT"]
        ligne["production_pv_kwh_kwc_jour"] = arrondi(pv.moyenne(code) / 365, 2) if pv.moyenne(code) else None
        ligne["part_au_dessus_1800_kwh_pct"] = arrondi(100 * pv.au_dessus[SEUIL_PV][code] / pv.surface[code], 1) if pv.surface[code] else None
        lignes.append(ligne)
    vides = [l["wilaya"] for l in lignes if l["production_pv_kwh_kwc_an"] is None]
    if vides:
        sys.exit(f"Wilayas sans valeur solaire : {', '.join(vides)}.")

    national = {colonne: arrondi(resultats[c].moyenne_ensemble(codes), d) for c, (colonne, _, d) in COUCHES_SOLAIRES.items()}
    pv_national = national["production_pv_kwh_kwc_an"]
    if not PLAGE_PV_NATIONALE[0] <= pv_national <= PLAGE_PV_NATIONALE[1]:
        sys.exit(f"Production photovoltaïque moyenne invraisemblable : {pv_national} kWh/kWc par an.")

    mensuel = []
    for m in range(1, 13):
        par_wilaya = [mois[m].moyenne(code) for code in codes]
        mensuel.append(
            {
                "mois": m,
                "production_pv_moyenne_kwh_kwc": arrondi(mois[m].moyenne_ensemble(codes), 1),
                "production_pv_wilaya_min_kwh_kwc": arrondi(min(par_wilaya), 1),
                "production_pv_wilaya_max_kwh_kwc": arrondi(max(par_wilaya), 1),
            }
        )
    mensuel_wilayas = [
        {**ligne_wilaya(code, noms), **{f"mois_{m:02d}_kwh_kwc": arrondi(mois[m].moyenne(code), 1) for m in range(1, 13)}}
        for code in codes
    ]

    ecrire(sortie, "potentiel-solaire-wilayas", lignes)
    ecrire(sortie, "production-solaire-mensuelle", mensuel)
    ecrire(sortie, "production-solaire-mensuelle-wilayas", mensuel_wilayas)
    classement = sorted(lignes, key=lambda l: -l["production_pv_kwh_kwc_an"])
    pv = resultats["PVOUT"]
    surface_totale = float(sum(pv.surface[c] for c in codes))
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "atlas": "Global Solar Atlas 2.0 (Solargis), moyennes 1994–2018",
        "nb_wilayas": len(lignes),
        "national": national,
        "part_au_dessus_1800_kwh_pct": round(100 * float(sum(pv.au_dessus[SEUIL_PV][c] for c in codes)) / surface_totale, 1),
        "superficie_km2": round(float(sum(superficies[c] for c in codes))),
        "premiere_wilaya": {k: classement[0][k] for k in ("code_wilaya", "wilaya", "production_pv_kwh_kwc_an")},
        "derniere_wilaya": {k: classement[-1][k] for k in ("code_wilaya", "wilaya", "production_pv_kwh_kwc_an")},
        "mois_max": max(mensuel, key=lambda l: l["production_pv_moyenne_kwh_kwc"])["mois"],
        "mois_min": min(mensuel, key=lambda l: l["production_pv_moyenne_kwh_kwc"])["mois"],
        "nb_lignes": {"potentiel-solaire-wilayas": len(lignes), "production-solaire-mensuelle": len(mensuel), "production-solaire-mensuelle-wilayas": len(mensuel_wilayas)},
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(rapport, ensure_ascii=False, indent=1))


def eolien(cache: Path, sortie: Path) -> None:
    entites, noms = charger_wilayas(cache)
    masques = Masques(entites)
    resultats = {}
    for couche, (_, plage, facteur, _) in COUCHES_EOLIENNES.items():
        fichier = telecharger(URL_GWA.format(couche=couche), cache / f"gwa-{couche.replace('/', '-')}.tif")
        options = {"seuils": (SEUIL_VENT,), "pas_histogramme": 0.05} if couche == "wind-speed/100" else {}
        resultats[couche] = statistiques(str(fichier), masques, plage, facteur=facteur, **options)
        print(f"{couche} lu.")

    codes = sorted(noms)
    vent = resultats["wind-speed/100"]
    lignes = []
    for code in codes:
        ligne = ligne_wilaya(code, noms)
        for couche, (colonne, _, _, decimales) in COUCHES_EOLIENNES.items():
            ligne[colonne] = arrondi(resultats[couche].moyenne(code), decimales)
        ligne["vitesse_vent_100m_zones_plus_ventees_ms"] = arrondi(vent.moyenne_haute(code, 0.1), 2)
        ligne["part_au_dessus_7ms_pct"] = arrondi(100 * vent.au_dessus[SEUIL_VENT][code] / vent.surface[code], 1) if vent.surface[code] else None
        ligne["surface_au_dessus_7ms_km2"] = round(float(vent.au_dessus[SEUIL_VENT][code]))
        lignes.append(ligne)
    vides = [l["wilaya"] for l in lignes if l["vitesse_vent_100m_ms"] is None]
    if vides:
        sys.exit(f"Wilayas sans valeur de vent : {', '.join(vides)}.")

    national = {colonne: arrondi(resultats[c].moyenne_ensemble(codes), d) for c, (colonne, _, _, d) in COUCHES_EOLIENNES.items()}
    if not PLAGE_VENT_NATIONALE[0] <= national["vitesse_vent_100m_ms"] <= PLAGE_VENT_NATIONALE[1]:
        sys.exit(f"Vitesse moyenne du vent invraisemblable : {national['vitesse_vent_100m_ms']} m/s.")

    surface_totale = float(sum(vent.surface[c] for c in codes))
    repartition = []
    for bas, haut in CLASSES_VENT:
        debut = int(round(bas / vent.pas_histogramme))
        fin = vent.histogramme.shape[1] if haut is None else int(round(haut / vent.pas_histogramme))
        surface = float(sum(vent.histogramme[c, debut:fin].sum() for c in codes))
        repartition.append(
            {
                "classe_vent_100m": f"{bas} à {haut} m/s" if haut is not None else f"{bas} m/s et plus",
                "surface_km2": round(surface),
                "part_territoire_pct": round(100 * surface / surface_totale, 1),
            }
        )

    ecrire(sortie, "potentiel-eolien-wilayas", lignes)
    ecrire(sortie, "repartition-vitesse-vent", repartition)
    classement = sorted(lignes, key=lambda l: -l["vitesse_vent_100m_ms"])
    rapport = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "atlas": "Global Wind Atlas 4.0 (DTU, données Vortex)",
        "nb_wilayas": len(lignes),
        "national": national,
        "surface_au_dessus_7ms_km2": round(float(sum(vent.au_dessus[SEUIL_VENT][c] for c in codes))),
        "part_au_dessus_7ms_pct": round(100 * float(sum(vent.au_dessus[SEUIL_VENT][c] for c in codes)) / surface_totale, 1),
        "superficie_km2": round(surface_totale),
        "premiere_wilaya": {k: classement[0][k] for k in ("code_wilaya", "wilaya", "vitesse_vent_100m_ms")},
        "derniere_wilaya": {k: classement[-1][k] for k in ("code_wilaya", "wilaya", "vitesse_vent_100m_ms")},
        "nb_lignes": {"potentiel-eolien-wilayas": len(lignes), "repartition-vitesse-vent": len(repartition)},
    }
    (sortie / "rapport.json").write_text(json.dumps(rapport, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(rapport, ensure_ascii=False, indent=1))


def main() -> None:
    arguments = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    arguments.add_argument("atlas", choices=["solaire", "eolien"])
    arguments.add_argument("--cache", type=Path, default=DOSSIER / "cache")
    arguments.add_argument("--sortie", type=Path, default=None)
    options = arguments.parse_args()
    sortie = options.sortie or DOSSIER / "sortie" / options.atlas
    (solaire if options.atlas == "solaire" else eolien)(options.cache, sortie)


if __name__ == "__main__":
    main()
