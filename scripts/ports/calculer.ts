/**
 * Fichiers « Les ports algériens » à partir de l'extrait mensuel de PortWatch gardé dans `trafic-mensuel.csv`.
 * Aucun téléchargement (voir README.md).
 *
 *   npx tsx scripts/ports/calculer.ts [--sortie DOSSIER]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import { carte, lireExtrait, parAnnee, parMois, rapportPorts, seriesMensuelles } from "./contenu.js";

const arguments_ = process.argv.slice(2);
const sortie = arguments_.includes("--sortie") ? arguments_[arguments_.indexOf("--sortie") + 1] : join(import.meta.dirname, "sortie");
await mkdir(sortie, { recursive: true });

const lignes = lireExtrait(await readFile(join(import.meta.dirname, "trafic-mensuel.csv"), "utf8"));
const tableaux: Record<string, Record<string, unknown>[]> = {
  "trafic-mensuel": seriesMensuelles(lignes),
  "trafic-mensuel-par-port": parMois(lignes),
  "trafic-annuel-par-port": parAnnee(lignes),
};
for (const [nom, tableau] of Object.entries(tableaux)) {
  await writeFile(join(sortie, `${nom}.json`), JSON.stringify(tableau));
  await writeFile(join(sortie, `${nom}.csv`), enCsv(tableau));
}
const ports = carte(lignes);
await writeFile(join(sortie, "ports.geojson"), JSON.stringify(ports));

const nbLignes = { ...Object.fromEntries(Object.entries(tableaux).map(([nom, t]) => [nom, t.length])), ports: ports.features.length };
const rapport = rapportPorts(lignes, nbLignes);
await writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
console.log(JSON.stringify(rapport, null, 2));
