/**
 * Refait `trafic-mensuel.csv` (totaux par port et par mois) à partir du fichier quotidien de l'Algérie, téléchargé
 * À LA MAIN sur la page HDX de PortWatch (voir README.md). Aucun téléchargement ici : le FMI n'autorise pas les
 * téléchargements automatisés sans accord.
 *
 *   npx tsx scripts/ports/extraire.ts FICHIER_QUOTIDIEN.csv
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import { lireCsv, regrouperParMois } from "./contenu.js";

const fichier = process.argv[2];
if (!fichier) throw new Error("Usage : npx tsx scripts/ports/extraire.ts FICHIER_QUOTIDIEN.csv");
const lignes = regrouperParMois(lireCsv(await readFile(fichier, "utf8")));
await writeFile(join(import.meta.dirname, "trafic-mensuel.csv"), enCsv(lignes));
console.log(`${lignes.length} lignes, de ${lignes[0].mois} à ${lignes.at(-1)!.mois}.`);
