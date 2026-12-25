/**
 * L'emploi en Algérie par secteur et par métier : Organisation internationale du travail (OIT, ILOSTAT, CC BY 4.0, sans clé).
 * Un appel par indicateur à l'API de téléchargement d'ILOSTAT, pays DZA.
 *
 *   npx tsx scripts/emploi/calculer.ts [--sortie DOSSIER]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import {
  anneeEdition, IND_ENQUETES, IND_METIERS, IND_SECTEURS, INDICATEURS_OIT, lignesEmploi, lignesEnquetes, lignesFemmesHommes, lignesMarche, lireOit, rapportEmploi, urlIndicateur, type LigneOit,
} from "./contenu.js";

const AGENT = "data-dz-emploi/1.0 (+https://github.com/new-algeria/api-dz-backend)";
const arguments_ = process.argv.slice(2);
const sortie = arguments_.includes("--sortie") ? arguments_[arguments_.indexOf("--sortie") + 1] : join(import.meta.dirname, "sortie");

async function lireTexte(url: string): Promise<string> {
  for (let essai = 1; ; essai++) {
    try {
      const reponse = await fetch(url, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(90_000) });
      if (!reponse.ok) throw new Error(`${reponse.status} sur ${url}`);
      return await reponse.text();
    } catch (erreur) {
      if (essai >= 4) throw erreur;
      console.warn(`Nouvel essai (${essai}) : ${(erreur as Error).message}`);
      await new Promise((r) => setTimeout(r, 5000 * essai));
    }
  }
}

// Un indicateur à la fois : service public, sans clé.
const donnees: Record<string, LigneOit[]> = {};
for (const indicateur of INDICATEURS_OIT) donnees[indicateur] = lireOit(await lireTexte(urlIndicateur(indicateur)), indicateur);

const fichiers = {
  secteurs: lignesEmploi(donnees[IND_SECTEURS], "secteurs"),
  metiers: lignesEmploi(donnees[IND_METIERS], "metiers"),
  sexes: lignesFemmesHommes(donnees[IND_SECTEURS]),
  marche: lignesMarche(donnees),
  enquetes: lignesEnquetes(donnees[IND_ENQUETES]),
};
const rapport = rapportEmploi(anneeEdition(donnees[IND_SECTEURS]), fichiers);

await mkdir(sortie, { recursive: true });
const ecrire = (nom: string, lignes: object[]) =>
  Promise.all([writeFile(join(sortie, `${nom}.json`), JSON.stringify(lignes, null, 1)), writeFile(join(sortie, `${nom}.csv`), enCsv(lignes as Record<string, unknown>[]))]);
await Promise.all([
  ecrire("emploi-par-secteur", fichiers.secteurs),
  ecrire("emploi-par-metier", fichiers.metiers),
  ecrire("emploi-femmes-hommes", fichiers.sexes),
  ecrire("chomage-et-activite", fichiers.marche),
  ecrire("enquetes-emploi", fichiers.enquetes),
  writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2)),
]);
console.log(`${rapport.nb_secteurs} secteurs, ${rapport.nb_metiers} groupes de métiers, ${rapport.premiere_annee}–${rapport.derniere_annee}. Fichiers dans ${sortie}.`);
