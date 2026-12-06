/**
 * Fichiers des médailles de l'Algérie aux Jeux olympiques et paralympiques, à partir de la liste tenue à la main
 * (`contenu.ts`). Aucun téléchargement.
 *
 *   npx tsx scripts/medailles/calculer.ts [--sortie DOSSIER]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import { bilanParEdition, bilanParSport, medaillesOlympiques, medaillesParAnnee, rapportMedailles } from "./contenu.js";

const arguments_ = process.argv.slice(2);
const sortie = arguments_.includes("--sortie") ? arguments_[arguments_.indexOf("--sortie") + 1] : join(import.meta.dirname, "sortie");
await mkdir(sortie, { recursive: true });

const tableaux: Record<string, Record<string, unknown>[]> = {
  "medailles-par-annee": medaillesParAnnee(),
  "medailles-olympiques": medaillesOlympiques(),
  "bilan-par-edition": bilanParEdition(),
  "bilan-par-sport": bilanParSport(),
};
for (const [nom, lignes] of Object.entries(tableaux)) {
  await writeFile(join(sortie, `${nom}.json`), JSON.stringify(lignes));
  await writeFile(join(sortie, `${nom}.csv`), enCsv(lignes));
}
const rapport = rapportMedailles();
await writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
console.log(`${rapport.nb_medailles} médailles : ${rapport.olympiques.total} olympiques, ${rapport.paralympiques.total} paralympiques → ${sortie}`);
