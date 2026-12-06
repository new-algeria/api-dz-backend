/**
 * Population de l'Algérie par âge et par sexe d'après les World Population Prospects de l'ONU (CC BY 3.0 IGO).
 * Deux fichiers CSV compressés du site de l'ONU (≈ 17 et 30 Mo, sans clé), lus en flux : seules les lignes de
 * l'Algérie (LocID 12) sont gardées. La révision la plus récente disponible est prise automatiquement.
 *
 *   npx tsx scripts/population-ages/calculer.ts [--sortie DOSSIER] [--revision AAAA]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { createGunzip } from "node:zlib";
import { enCsv } from "../commun/publication.js";
import {
  fichierAges,
  fichierIndicateurs,
  groupesAges,
  indicateursAnnuels,
  LOC_ALGERIE,
  objets,
  pyramide,
  rapportPopulation,
  revisionsCandidates,
  URL_WPP,
} from "./contenu.js";

const AGENT = "data-dz-population-ages/1.0 (+https://github.com/new-algeria/api-dz-backend)";
const arguments_ = process.argv.slice(2);
const valeurDe = (option: string) => (arguments_.includes(option) ? arguments_[arguments_.indexOf(option) + 1] : undefined);
const sortie = valeurDe("--sortie") ?? join(import.meta.dirname, "sortie");
const anneeCourante = new Date().getUTCFullYear();

async function existe(url: string) {
  const reponse = await fetch(url, { method: "HEAD", headers: { "User-Agent": AGENT } });
  return reponse.ok;
}

/** Lignes d'un CSV compressé dont la 2e colonne (LocID) est celle de l'Algérie, avec l'en-tête. */
async function lignesAlgerie(url: string): Promise<Record<string, string>[]> {
  for (let essai = 1; ; essai++) {
    try {
      const reponse = await fetch(url, { headers: { "User-Agent": AGENT } });
      if (!reponse.ok || !reponse.body) throw new Error(`${reponse.status} sur ${url}`);
      const flux = Readable.fromWeb(reponse.body as import("node:stream/web").ReadableStream).pipe(createGunzip());
      let entete = "";
      const gardees: string[] = [];
      for await (const ligne of createInterface({ input: flux, crlfDelay: Infinity })) {
        if (!entete) entete = ligne;
        else if (ligne.split(",", 3)[1] === LOC_ALGERIE) gardees.push(ligne);
      }
      return objets(entete, gardees);
    } catch (erreur) {
      if (essai >= 4) throw erreur;
      console.warn(`Nouvel essai (${essai}) : ${(erreur as Error).message}`);
      await new Promise((r) => setTimeout(r, 5000 * essai));
    }
  }
}

let revision = valeurDe("--revision") ? Number(valeurDe("--revision")) : null;
if (!revision) {
  for (const candidate of revisionsCandidates(anneeCourante)) {
    if (await existe(`${URL_WPP}/${fichierIndicateurs(candidate)}`)) {
      revision = candidate;
      break;
    }
  }
}
if (!revision) throw new Error("Aucune révision des World Population Prospects trouvée.");
console.log(`World Population Prospects ${revision}.`);

const [demographie, ages] = await Promise.all([lignesAlgerie(`${URL_WPP}/${fichierIndicateurs(revision)}`), lignesAlgerie(`${URL_WPP}/${fichierAges(revision)}`)]);
const groupes = groupesAges(ages);
const derniereEstimee = revision - 1;
const indicateurs = indicateursAnnuels(demographie, groupes, derniereEstimee);
const pyr = pyramide(groupes, derniereEstimee);
const rapport = rapportPopulation(indicateurs, pyr, revision, anneeCourante);

// Contrôles : 1950 → 2100 complet, 21 groupes d'âge par année, population plausible.
const annees = rapport.derniere_annee - rapport.premiere_annee + 1;
if (rapport.premiere_annee !== 1950 || annees < 140) throw new Error(`Années ${rapport.premiere_annee}–${rapport.derniere_annee} : fichier incomplet.`);
if (pyr.length !== annees * 21) throw new Error(`${pyr.length} lignes de pyramide pour ${annees} années (21 groupes attendus par année).`);
const pop = rapport.reperes[anneeCourante]?.Population ?? null;
if (pop === null || pop < 30 || pop > 80) throw new Error(`Population ${anneeCourante} invraisemblable : ${pop} millions.`);
for (const annee of new Set(pyr.map((l) => l.annee))) {
  const somme = pyr.filter((l) => l.annee === annee).reduce((s, l) => s + l.total, 0) / 1e6;
  const officielle = indicateurs.find((l) => l.annee === annee && l.indicateur === "Population")?.valeur ?? 0;
  if (Math.abs(somme - officielle) / officielle > 0.01) throw new Error(`${annee} : somme des âges ${somme} ≠ population ${officielle}.`);
}

await mkdir(sortie, { recursive: true });
await Promise.all([
  writeFile(join(sortie, "indicateurs-demographiques.json"), JSON.stringify(indicateurs, null, 1)),
  writeFile(join(sortie, "indicateurs-demographiques.csv"), enCsv(indicateurs as unknown as Record<string, unknown>[])),
  writeFile(join(sortie, "pyramide-des-ages.json"), JSON.stringify(pyr, null, 1)),
  writeFile(join(sortie, "pyramide-des-ages.csv"), enCsv(pyr as unknown as Record<string, unknown>[])),
  writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2)),
]);
console.log(`${annees} années, ${rapport.nb_indicateurs} indicateurs, ${pop} millions d'habitants en ${anneeCourante}. Fichiers dans ${sortie}.`);
