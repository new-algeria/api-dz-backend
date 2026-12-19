/**
 * L'école en Algérie en chiffres : indicateurs de l'Institut de statistique de l'UNESCO (UIS, CC BY-SA 3.0 IGO, sans clé).
 * Une requête à l'API publique de l'UIS pour tous les indicateurs de `INDICATEURS`, pays DZA.
 *
 *   npx tsx scripts/education/calculer.ts [--sortie DOSSIER]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import { dictionnaire, effectifs, lignesIndicateurs, rapportEducation, URL_UIS, urlDonnees, valeursImplausibles } from "./contenu.js";

const AGENT = "data-dz-education/1.0 (+https://github.com/new-algeria/api-dz-backend)";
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

const [reponse, version] = await Promise.all([
  lireJson(urlDonnees()),
  lireJson(`${URL_UIS}/versions/default`).catch(() => null),
]);
const lignes = lignesIndicateurs(reponse as Parameters<typeof lignesIndicateurs>[0]);
const fautives = valeursImplausibles(lignes);
if (fautives.length) throw new Error(`Valeurs hors plage : ${fautives.slice(0, 10).join(", ")}`);
const eff = effectifs(lignes);
const dico = dictionnaire(lignes);
const rapport = rapportEducation(lignes, eff, dico, (version as { version?: string } | null)?.version ?? null);
if (rapport.sans_valeur.length) console.warn(`Indicateurs sans valeur pour l'Algérie : ${rapport.sans_valeur.join(", ")}`);

await mkdir(sortie, { recursive: true });
const ecrire = (nom: string, donnees: object[]) =>
  Promise.all([writeFile(join(sortie, `${nom}.json`), JSON.stringify(donnees, null, 1)), writeFile(join(sortie, `${nom}.csv`), enCsv(donnees as Record<string, unknown>[]))]);
await Promise.all([
  ecrire("indicateurs-education", lignes),
  ecrire("effectifs-scolaires", eff),
  ecrire("dictionnaire", dico),
  writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2)),
]);
console.log(`${rapport.nb_indicateurs} indicateurs, ${lignes.length} valeurs, ${rapport.premiere_annee}–${rapport.derniere_annee}. Fichiers dans ${sortie}.`);
