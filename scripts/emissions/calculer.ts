/**
 * Émissions de gaz à effet de serre de l'Algérie d'après l'API publique de Climate TRACE (v7, CC BY 4.0, sans clé) :
 * bilans annuels et mensuels par secteur depuis 2015, trois gaz, et sites émetteurs (2021 →) rattachés à leur wilaya.
 * Une soixantaine d'appels légers, un à la fois.
 *
 *   npx tsx scripts/emissions/calculer.ts [--sortie DOSSIER] [--derniere-annee AAAA]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import { ClientApi } from "../osm/api.js";
import { preparerWilayas } from "../osm/nettoyage.js";
import {
  GAZ,
  lignesAnnuelles,
  lignesMensuelles,
  lignesSousSecteurs,
  moisPublies,
  nomSecteur,
  PREMIERE_ANNEE,
  PREMIERE_ANNEE_SITES,
  SECTEURS,
  SECTEURS_SITES,
  sitesEmetteurs,
  type BilanAnnee,
  type BilanApi,
  type RapportEmissions,
  type SourceApi,
} from "./contenu.js";

const AGENT = "data-dz-emissions/1.0 (+https://github.com/new-algeria/api-dz-backend)";
const URL_CT = "https://api.climatetrace.org/v7";
const arguments_ = process.argv.slice(2);
const valeurDe = (option: string) => (arguments_.includes(option) ? arguments_[arguments_.indexOf(option) + 1] : undefined);
const sortie = valeurDe("--sortie") ?? join(import.meta.dirname, "sortie");

async function ct<T>(chemin: string, parametres: Record<string, string | number> = {}): Promise<T> {
  const url = new URL(`${URL_CT}${chemin}`);
  for (const [cle, valeur] of Object.entries(parametres)) url.searchParams.set(cle, String(valeur));
  for (let essai = 1; ; essai++) {
    const reponse = await fetch(url, { headers: { "User-Agent": AGENT, Accept: "application/json" } });
    if (reponse.ok) return (await reponse.json()) as T;
    if (essai < 5 && (reponse.status === 429 || reponse.status >= 500)) {
      await new Promise((r) => setTimeout(r, 3000 * essai));
      continue;
    }
    throw new Error(`Climate TRACE ${reponse.status} sur ${url.pathname}${url.search} : ${(await reponse.text()).slice(0, 300)}`);
  }
}

const bilan = (annee: number, gaz: string) => ct<BilanApi>("/sources/emissions", { year: annee, gas: gaz, gadmId: "DZA" });

const metadonnees = await ct<{ dataVersion: string; temporalCoverage: { end: string } }>("/metadata");
// Dernière année complète : celle de la couverture si elle finit en décembre, sinon la précédente (vérifiée plus bas).
const [anneeFin, moisFin] = metadonnees.temporalCoverage.end.split("-").map(Number);
let derniere = Number(valeurDe("--derniere-annee") ?? (moisFin === 12 ? anneeFin : anneeFin - 1));
console.log(`Climate TRACE ${metadonnees.dataVersion} : bilans ${PREMIERE_ANNEE}–${derniere}.`);

const bilans = new Map<number, BilanAnnee>();
const methanePetroleGaz = new Map<number, number>();
for (let annee = PREMIERE_ANNEE; annee <= derniere; annee++) {
  const co2e = await bilan(annee, "co2e_100yr");
  if (moisPublies(co2e) < 12) {
    if (annee === derniere) {
      console.log(`${annee} : ${moisPublies(co2e)} mois seulement, année écartée.`);
      derniere = annee - 1;
      break;
    }
    throw new Error(`${annee} : ${moisPublies(co2e)} mois publiés.`);
  }
  const gaz: BilanAnnee["gaz"] = {};
  for (const g of GAZ) {
    const reponse = await bilan(annee, g.gaz);
    gaz[g.gaz] = reponse.totals.summaries[0]?.emissionsQuantity;
    if (g.gaz === "ch4") methanePetroleGaz.set(annee, reponse.sectors.summaries.find((s) => s.sector === "fossil-fuel-operations")?.emissionsQuantity ?? 0);
  }
  bilans.set(annee, { co2e, gaz });
  console.log(`${annee} : ${(co2e.totals.summaries[0].emissionsQuantity / 1e6).toFixed(1)} Mt CO₂e.`);
}

// Secteur de chaque sous-secteur (pour le fichier détaillé).
const secteurDe: Record<string, string> = {};
for (const secteur of Object.keys(SECTEURS)) {
  const definition = await ct<{ subSectors: string[] }>(`/definitions/sectors/${secteur}`);
  for (const sous of definition.subSectors) secteurDe[sous] = secteur;
}

// Sites : une liste par année et par secteur (pagination par 1000).
const sources = new Map<number, SourceApi[]>();
for (let annee = PREMIERE_ANNEE_SITES; annee <= derniere; annee++) {
  const liste: SourceApi[] = [];
  for (const secteur of SECTEURS_SITES) {
    for (let decalage = 0; ; decalage += 1000) {
      const page = (await ct<SourceApi[] | null>("/sources", { year: annee, gas: "co2e_100yr", gadmId: "DZA", sectors: secteur, limit: 1000, offset: decalage })) ?? [];
      liste.push(...page);
      if (page.length < 1000) break;
    }
  }
  sources.set(annee, liste);
  console.log(`Sites ${annee} : ${liste.length} sources.`);
}

const api = new ClientApi((process.env.API_URL?.trim() || "https://api.data-dz.com").replace(/\/+$/, ""), null);
const [texteContours, texteNoms] = await Promise.all([
  api.lireFichier("divisions-administratives", "wilaya-boundaries", "geojson"),
  api.lireFichier("divisions-administratives", "wilayas", "json"),
]);
if (!texteContours || !texteNoms) throw new Error("Contours ou noms des wilayas introuvables (divisions-administratives).");
const wilayas = preparerWilayas(JSON.parse(texteContours), JSON.parse(texteNoms));

const annuelles = lignesAnnuelles(bilans);
const sousSecteurs = lignesSousSecteurs(bilans, secteurDe);
const mensuelles = lignesMensuelles(bilans);
const { carte, tableau, horsAlgerie } = sitesEmetteurs(sources, wilayas, derniere);
if (horsAlgerie.length > 0) console.warn(`Sites hors des contours, écartés (${horsAlgerie.length}) : ${horsAlgerie.join(" ; ")}`);

const total = (annee: number) => (bilans.get(annee)?.co2e.totals.summaries[0]?.emissionsQuantity ?? 0) / 1e6;
const dernierBilan = bilans.get(derniere)!;
const secteurs = dernierBilan.co2e.sectors.summaries
  .map((s) => ({ secteur: nomSecteur(s.sector), mt: Math.round((s.emissionsQuantity / 1e6) * 100) / 100, part_pct: Math.round((s.emissionsQuantity / 1e6 / total(derniere)) * 1000) / 10 }))
  .sort((a, b) => b.mt - a.mt);
const cle = `emissions_${derniere}_t_co2e`;
const types = new Map<string, { nombre: number; t: number }>();
for (const f of carte.features) {
  const t = types.get(String(f.properties.type)) ?? { nombre: 0, t: 0 };
  t.nombre += 1;
  t.t += Number(f.properties[cle]);
  types.set(String(f.properties.type), t);
}

const rapport: RapportEmissions = {
  version_climate_trace: metadonnees.dataVersion,
  premiere_annee: PREMIERE_ANNEE,
  derniere_annee: derniere,
  premiere_annee_sites: PREMIERE_ANNEE_SITES,
  total_derniere_annee_mt: Math.round(total(derniere) * 10) / 10,
  total_premiere_annee_mt: Math.round(total(PREMIERE_ANNEE) * 10) / 10,
  total_annee_precedente_mt: Math.round(total(derniere - 1) * 10) / 10,
  secteurs_derniere_annee: secteurs,
  methane_derniere_annee_mt: dernierBilan.gaz.ch4 ? Math.round((dernierBilan.gaz.ch4 / 1e6) * 100) / 100 : null,
  methane_petrole_gaz_pct: dernierBilan.gaz.ch4 ? Math.round(((methanePetroleGaz.get(derniere) ?? 0) / dernierBilan.gaz.ch4) * 1000) / 10 : null,
  nb_sites: carte.features.length,
  emissions_sites_mt: Math.round(carte.features.reduce((s, f) => s + Number(f.properties[cle]), 0) / 1e5) / 10,
  sites_en_tete: carte.features.slice(0, 10).map((f) => ({ nom: String(f.properties.nom), type: String(f.properties.type), wilaya: String(f.properties.wilaya), t_co2e: Number(f.properties[cle]) })),
  types_sites: [...types].map(([type, v]) => ({ type, nombre: v.nombre, mt: Math.round(v.t / 1e5) / 10 })).sort((a, b) => b.mt - a.mt),
  nb_lignes: {
    "emissions-annuelles": annuelles.length,
    "emissions-par-sous-secteur": sousSecteurs.length,
    "emissions-mensuelles": mensuelles.length,
    "sites-emetteurs": carte.features.length,
    "sites-emetteurs-par-annee": tableau.length,
  },
};

await mkdir(sortie, { recursive: true });
const tableaux: Record<string, Record<string, unknown>[]> = {
  "emissions-annuelles": annuelles as unknown as Record<string, unknown>[],
  "emissions-par-sous-secteur": sousSecteurs,
  "emissions-mensuelles": mensuelles,
  "sites-emetteurs-par-annee": tableau,
};
await Promise.all([
  ...Object.entries(tableaux).flatMap(([nom, lignes]) => [
    writeFile(join(sortie, `${nom}.json`), JSON.stringify(lignes, null, 1)),
    writeFile(join(sortie, `${nom}.csv`), enCsv(lignes)),
  ]),
  writeFile(join(sortie, "sites-emetteurs.geojson"), JSON.stringify(carte)),
  writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2)),
]);
console.log(JSON.stringify(rapport, null, 2));
