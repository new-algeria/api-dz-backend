/**
 * Ce qu'on mange en Algérie : bilans alimentaires de la FAO (FAOSTAT, CC BY 4.0, sans clé).
 * Trois archives groupées (Afrique détaillée, Afrique par famille, monde), lues en flux ; seules les lignes de
 * l'Algérie et du monde sont gardées.
 *
 *   npx tsx scripts/alimentation/calculer.ts [--sortie DOSSIER] [--cache DOSSIER]
 */
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import Papa from "papaparse";
import { enCsv } from "../commun/publication.js";
import { ARCHIVES, construire, type LigneFao, resume, type SourcesFao } from "./contenu.js";

const AGENT = "data-dz-alimentation/1.0 (+https://github.com/new-algeria/api-dz-backend)";
const arguments_ = process.argv.slice(2);
const option = (nom: string, defaut: string) => (arguments_.includes(nom) ? arguments_[arguments_.indexOf(nom) + 1] : defaut);
const sortie = option("--sortie", join(import.meta.dirname, "sortie"));
const cache = option("--cache", join(sortie, "cache"));

/** Télécharge une archive (ou la reprend du cache) ; renvoie son chemin et la date annoncée par la FAO. */
async function telecharger(nom: string, url: string) {
  const chemin = join(cache, `${nom}.zip`);
  const meta = join(cache, `${nom}.date`);
  if (arguments_.includes("--cache")) {
    const date = await readFile(meta, "utf8").catch(() => null);
    if (date !== null) return { chemin, date: date || null };
  }
  for (let essai = 1; ; essai++) {
    try {
      const reponse = await fetch(url, { headers: { "User-Agent": AGENT } });
      if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
      const contenu = Buffer.from(await reponse.arrayBuffer());
      if (contenu.length < 500_000) throw new Error(`archive anormalement petite (${contenu.length} octets)`);
      const date = reponse.headers.get("last-modified");
      await writeFile(chemin, contenu);
      await writeFile(meta, date ?? "");
      return { chemin, date };
    } catch (erreur) {
      if (essai >= 4) throw new Error(`FAOSTAT, ${nom} : ${(erreur as Error).message}`);
      console.warn(`Nouvel essai (${essai}) pour ${nom} : ${(erreur as Error).message}`);
      await new Promise((r) => setTimeout(r, 5000 * essai));
    }
  }
}

/** Lignes d'une zone (code FAO) dans le CSV d'une archive. */
async function lireZone(chemin: string, csv: string, zone: string): Promise<LigneFao[]> {
  const processus = spawn("unzip", ["-p", chemin, csv], { stdio: ["ignore", "pipe", "inherit"] });
  const fin = new Promise<void>((resoudre, rejeter) => {
    processus.on("error", rejeter);
    processus.on("close", (code) => (code === 0 ? resoudre() : rejeter(new Error(`unzip a échoué sur ${csv} (code ${code}).`))));
  });
  let entete: string[] | null = null;
  const lignes: LigneFao[] = [];
  for await (const brute of createInterface({ input: processus.stdout, crlfDelay: Infinity })) {
    if (!entete) {
      entete = Papa.parse<string[]>(brute.replace(/^\uFEFF/, "")).data[0];
      if (entete?.[0] !== "Area Code" || !entete.includes("Item Code") || !entete.includes("Element Code")) throw new Error(`En-tête inattendu dans ${csv}.`);
    } else if (brute.startsWith(`"${zone}",`) || brute.startsWith(`${zone},`)) {
      const cellules = Papa.parse<string[]>(brute).data[0] ?? [];
      lignes.push(Object.fromEntries(entete.map((nom, i) => [nom, cellules[i] ?? ""])));
    }
  }
  await fin;
  if (lignes.length === 0) throw new Error(`Aucune ligne pour la zone ${zone} dans ${csv}.`);
  return lignes;
}

// `--cache` peut être hors du dossier de sortie (c'est le cas dans la GitHub Action) : les deux sont créés.
await Promise.all([sortie, cache].map((dossier) => mkdir(dossier, { recursive: true })));
const lues = await Promise.all(
  Object.entries(ARCHIVES).map(async ([nom, { url, csv, zone }]) => {
    const { chemin, date } = await telecharger(nom, url);
    return { nom, date, lignes: await lireZone(chemin, csv, zone) };
  })
);
const sources = Object.fromEntries(lues.map((l) => [l.nom, l.lignes])) as unknown as SourcesFao;
const { rapport, tableaux } = construire(sources, Object.fromEntries(lues.map((l) => [l.nom, l.date])));

await Promise.all([
  ...Object.entries(tableaux).flatMap(([nom, donnees]) => [
    writeFile(join(sortie, `${nom}.json`), JSON.stringify(donnees, null, 1)),
    writeFile(join(sortie, `${nom}.csv`), enCsv(donnees as Record<string, unknown>[])),
  ]),
  writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2)),
]);
console.log(`${resume(rapport)}. Fichiers dans ${sortie}.`);
