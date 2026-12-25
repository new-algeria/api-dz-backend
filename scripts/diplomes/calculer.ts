/**
 * Les diplômés du supérieur en Algérie par domaine d'études : Institut de statistique de l'UNESCO (UIS, CC BY-SA 3.0 IGO,
 * sans clé). Une requête à l'API publique, pays DZA. Les effectifs du ministère sont dans `contenu.ts` (relevé manuel).
 *
 *   npx tsx scripts/diplomes/calculer.ts [--sortie DOSSIER]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import { EFFECTIFS_MESRS, lignesDomaines, lignesIndicateurs, lignesParSexe, lireValeurs, rapportDiplomes, URL_UIS, urlDonnees, type ReponseUis } from "./contenu.js";

const AGENT = "data-dz-diplomes/1.0 (+https://github.com/new-algeria/api-dz-backend)";
const arguments_ = process.argv.slice(2);
const sortie = arguments_.includes("--sortie") ? arguments_[arguments_.indexOf("--sortie") + 1] : join(import.meta.dirname, "sortie");

async function lireJson(url: string): Promise<unknown> {
  for (let essai = 1; ; essai++) {
    try {
      const reponse = await fetch(url, { headers: { "User-Agent": AGENT, Accept: "application/json" } });
      if (!reponse.ok) throw new Error(`${reponse.status} sur ${url.slice(0, 120)}`);
      return await reponse.json();
    } catch (erreur) {
      if (essai >= 4) throw erreur;
      console.warn(`Nouvel essai (${essai}) : ${(erreur as Error).message}`);
      await new Promise((r) => setTimeout(r, 5000 * essai));
    }
  }
}

const [reponse, version] = await Promise.all([lireJson(urlDonnees()), lireJson(`${URL_UIS}/versions/default`).catch(() => null)]);
const valeurs = lireValeurs(reponse as ReponseUis);
const rapport = rapportDiplomes(valeurs, (version as { version?: string } | null)?.version ?? null);

await mkdir(sortie, { recursive: true });
const ecrire = (nom: string, donnees: object[]) =>
  Promise.all([writeFile(join(sortie, `${nom}.json`), JSON.stringify(donnees, null, 1)), writeFile(join(sortie, `${nom}.csv`), enCsv(donnees as Record<string, unknown>[]))]);
await Promise.all([
  ecrire("diplomes-par-domaine", lignesDomaines(valeurs)),
  ecrire("diplomes-femmes-hommes", lignesParSexe(valeurs)),
  ecrire("indicateurs-diplomes", lignesIndicateurs(valeurs)),
  ecrire("effectifs-diplomes-ministere", EFFECTIFS_MESRS),
  writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2)),
]);
console.log(`${rapport.nb_domaines} domaines, ${rapport.nb_annees} années (${rapport.premiere_annee}–${rapport.derniere_annee}). Fichiers dans ${sortie}.`);
