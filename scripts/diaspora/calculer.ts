/**
 * Fichiers « Les Algériens dans le monde » à partir de l'extrait de l'International Migrant Stock de l'ONU gardé
 * dans `ims-2024-algerie.json` (le site de l'ONU refuse les téléchargements automatiques). Aucun téléchargement.
 *
 *   npx tsx scripts/diaspora/calculer.ts [--sortie DOSSIER]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import { emigresParAnnee, parPays, paysDerniereAnnee, rapportDiaspora, retirerExclus, type ExtraitOnu } from "./contenu.js";

const arguments_ = process.argv.slice(2);
const sortie = arguments_.includes("--sortie") ? arguments_[arguments_.indexOf("--sortie") + 1] : join(import.meta.dirname, "sortie");
await mkdir(sortie, { recursive: true });

const extrait = JSON.parse(await readFile(join(import.meta.dirname, "ims-2024-algerie.json"), "utf8")) as ExtraitOnu;
const emigres = retirerExclus(extrait.origine_algerie);
const immigres = retirerExclus(extrait.destination_algerie);

const tableaux: Record<string, Record<string, unknown>[]> = {
  "emigres-par-annee": emigresParAnnee(emigres, extrait.annees),
  "emigres-par-pays": parPays(emigres, extrait.annees),
  "pays-de-residence": paysDerniereAnnee(emigres, extrait.annees),
  "immigres-en-algerie": parPays(immigres, extrait.annees).map(({ code_iso, pays, pays_ar, ...reste }) => ({ code_iso_origine: code_iso, pays_origine: pays, pays_origine_ar: pays_ar, ...reste })),
};
for (const [nom, lignes] of Object.entries(tableaux)) {
  await writeFile(join(sortie, `${nom}.json`), JSON.stringify(lignes));
  await writeFile(join(sortie, `${nom}.csv`), enCsv(lignes));
}
const rapport = rapportDiaspora(extrait, Object.fromEntries(Object.entries(tableaux).map(([nom, l]) => [nom, l.length])));
await writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
console.log(`${rapport.emigres} émigrés dans ${rapport.nb_pays} pays en ${rapport.derniere_annee}, ${rapport.immigres} immigrés en Algérie → ${sortie}`);
