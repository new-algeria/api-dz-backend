/**
 * Fichier des satellites algériens : liste tenue à la main (`satellites.ts`) + orbite lue sur SatNOGS.
 *
 *   npx tsx scripts/satellites/calculer.ts [--sortie DOSSIER]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { lireSatnogs } from "../../src/lib/satellites.js";
import { enCsv } from "../commun/publication.js";
import { erreursListe, lignesSatellites, rapportSatellites } from "./contenu.js";

const arguments_ = process.argv.slice(2);
const sortie = arguments_.includes("--sortie") ? arguments_[arguments_.indexOf("--sortie") + 1] : join(import.meta.dirname, "sortie");

const erreurs = erreursListe();
if (erreurs.length > 0) throw new Error(`Liste des satellites :\n${erreurs.join("\n")}`);

const lignes = lignesSatellites(await lireSatnogs());
const rapport = rapportSatellites(lignes, new Date().toISOString().slice(0, 10));
await mkdir(sortie, { recursive: true });
await writeFile(join(sortie, "satellites.json"), JSON.stringify(lignes));
await writeFile(join(sortie, "satellites.csv"), enCsv(lignes));
await writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
console.log(`${rapport.nb_satellites} satellites, dont ${rapport.nb_suivis} avec leur orbite → ${sortie}`);
