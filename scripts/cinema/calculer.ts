/**
 * Fichiers du cinéma algérien, d'après les listes tenues à la main de ce dossier.
 * Wikidata est relu à chaque passage, seulement pour signaler les films nouveaux : rien n'est ajouté sans relecture.
 *
 *   npx tsx scripts/cinema/calculer.ts [--sortie DOSSIER]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import { ECARTES, erreursImages, erreursListes, FILMS, lignesFilms, lignesOscars, lignesParAnnee, lignesPrix, lignesRealisateurs, rapportCinema, resume, type RapportCinema } from "./contenu.js";

const arguments_ = process.argv.slice(2);
const sortie = arguments_.includes("--sortie") ? arguments_[arguments_.indexOf("--sortie") + 1] : join(import.meta.dirname, "sortie");

const erreurs = [...erreursListes(), ...erreursImages()];
if (erreurs.length > 0) throw new Error(`Listes du cinéma :\n${erreurs.join("\n")}`);

// Films (Q11424 et sous-classes) dont l'Algérie (Q262) est un pays de production, avec une date depuis 1962.
const REQUETE = `SELECT DISTINCT ?f ?nom WHERE {
  ?f wdt:P495 wd:Q262; wdt:P31/wdt:P279* wd:Q11424; wdt:P577 ?date.
  FILTER(YEAR(?date) >= 1962)
  OPTIONAL { ?f rdfs:label ?fr FILTER(LANG(?fr) = "fr") }
  OPTIONAL { ?f rdfs:label ?en FILTER(LANG(?en) = "en") }
  BIND(COALESCE(?fr, ?en, "") AS ?nom)
}`;

async function filmsARelire(): Promise<RapportCinema["a_relire"]> {
  try {
    const reponse = await fetch(`https://query.wikidata.org/sparql?${new URLSearchParams({ query: REQUETE, format: "json" })}`, {
      headers: { "User-Agent": "data-dz-robot/1.0 (https://data-dz.com)", Accept: "application/sparql-results+json" },
      signal: AbortSignal.timeout(60_000),
    });
    if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
    const { results } = (await reponse.json()) as { results: { bindings: { f: { value: string }; nom?: { value: string } }[] } };
    if (results.bindings.length < 100) throw new Error(`${results.bindings.length} films seulement`);
    const connus = new Set([...FILMS, ...ECARTES].map((f) => f.wikidata));
    return results.bindings.map((b) => ({ wikidata: b.f.value.split("/").at(-1) ?? "", titre: b.nom?.value ?? "" })).filter((f) => !connus.has(f.wikidata));
  } catch (erreur) {
    // Sans conséquence sur les fichiers, qui viennent des listes : signalé, jamais présenté comme « rien de nouveau ».
    console.warn(`Wikidata injoignable, nouveaux films non vérifiés : ${erreur instanceof Error ? erreur.message : String(erreur)}`);
    return null;
  }
}

const rapport = rapportCinema(await filmsARelire());
const tableaux: Record<string, Record<string, unknown>[]> = {
  "films-par-annee": lignesParAnnee(),
  films: lignesFilms(),
  realisateurs: lignesRealisateurs(),
  prix: lignesPrix(),
  "algerie-aux-oscars": lignesOscars(),
};
await mkdir(sortie, { recursive: true });
for (const [nom, lignes] of Object.entries(tableaux)) {
  await writeFile(join(sortie, `${nom}.json`), JSON.stringify(lignes));
  await writeFile(join(sortie, `${nom}.csv`), enCsv(lignes));
}
await writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
console.log(`${resume(rapport)} → ${sortie}`);
if (rapport.a_relire?.length) console.log(`À relire (${rapport.a_relire.length}) :\n${rapport.a_relire.map((f) => `- ${f.wikidata} ${f.titre}`).join("\n")}`);
