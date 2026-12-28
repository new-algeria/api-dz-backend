/**
 * Fichiers « Les salaires en Algérie » à partir du relevé des publications de l'ONS gardé dans `releve-ons.json`.
 * Aucun téléchargement.
 *
 *   npx tsx scripts/salaires/calculer.ts [--sortie DOSSIER]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import { erreursReleve, lignesDerniereEnquete, lignesDetail, lignesEnquetes, lignesParSecteur, rapportSalaires, resume, type Releve } from "./contenu.js";

const arguments_ = process.argv.slice(2);
const sortie = arguments_.includes("--sortie") ? arguments_[arguments_.indexOf("--sortie") + 1] : join(import.meta.dirname, "sortie");
await mkdir(sortie, { recursive: true });

const releve = JSON.parse(await readFile(join(import.meta.dirname, "releve-ons.json"), "utf8")) as Releve;
const erreurs = erreursReleve(releve);
if (erreurs.length) throw new Error(`Relevé à revoir :\n${erreurs.join("\n")}`);

const tableaux: Record<string, object[]> = {
  "salaires-par-secteur": lignesParSecteur(releve),
  "salaires-derniere-enquete": lignesDerniereEnquete(releve),
  "salaires-detail": lignesDetail(releve),
  enquetes: lignesEnquetes(),
};
for (const [nom, lignes] of Object.entries(tableaux)) {
  await writeFile(join(sortie, `${nom}.json`), JSON.stringify(lignes));
  await writeFile(join(sortie, `${nom}.csv`), enCsv(lignes as Record<string, unknown>[]));
}
const rapport = rapportSalaires(releve, Object.fromEntries(Object.entries(tableaux).map(([nom, l]) => [nom, l.length])));
await writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
console.log(`${resume(rapport)} → ${sortie}`);
