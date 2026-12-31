/**
 * Fichier des destinations : relevé de Wikipédia (`releve.ts`), corrections et notes de data-dz (`destinations.ts`).
 * La page est relue pour signaler ce qui a changé ; ses changements ne sont jamais publiés sans relecture.
 *
 *   npx tsx scripts/passeport/calculer.ts [--sortie DOSSIER] [--page FICHIER]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import { erreursListe, lignesDestinations, lirePage, rapportPasseport, resumeChangements, URL_PAGE } from "./contenu.js";

const arguments_ = process.argv.slice(2);
const valeurDe = (option: string) => (arguments_.includes(option) ? arguments_[arguments_.indexOf(option) + 1] : undefined);
const sortie = valeurDe("--sortie") ?? join(import.meta.dirname, "sortie");

const erreurs = erreursListe();
if (erreurs.length > 0) throw new Error(`Liste des destinations :\n${erreurs.join("\n")}`);

/** Page brute, ou `null` si Wikipédia ne répond pas : la liste relue reste publiable, le rapport le dit. */
async function telechargerPage(): Promise<string | null> {
  const fichier = valeurDe("--page");
  if (fichier) return readFile(fichier, "utf8");
  for (let essai = 1; essai <= 3; essai++) {
    try {
      const reponse = await fetch(URL_PAGE, { headers: { "User-Agent": "data-dz-passeport/1.0 (+https://data-dz.com)" }, signal: AbortSignal.timeout(30_000) });
      if (reponse.ok) return await reponse.text();
      console.warn(`Wikipédia répond ${reponse.status} (essai ${essai}).`);
    } catch (erreur) {
      console.warn(`Wikipédia ne répond pas (essai ${essai}) : ${(erreur as Error).message}`);
    }
    if (essai < 3) await new Promise((suite) => setTimeout(suite, essai * 20_000));
  }
  return null;
}

const texte = await telechargerPage();
const page = texte ? lirePage(texte) : null;
if (page && page.size < 150) throw new Error(`Page Wikipédia : ${page.size} pays lus seulement, sa forme a changé.`);

const lignes = lignesDestinations();
const rapport = rapportPasseport(lignes, page);
await mkdir(sortie, { recursive: true });
await writeFile(join(sortie, "destinations.json"), JSON.stringify(lignes));
await writeFile(join(sortie, "destinations.csv"), enCsv(lignes));
await writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
console.log(`${rapport.nb_destinations} destinations, ${rapport.par_acces.libre} sans visa ; ${resumeChangements(rapport)} → ${sortie}`);
