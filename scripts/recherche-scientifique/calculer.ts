/**
 * La recherche scientifique algérienne d'après OpenAlex (CC0) : publications par année, domaine, pays partenaire,
 * et établissements algériens avec leur wilaya.
 *
 * API publique d'OpenAlex, sans clé (une clé gratuite est utilisée si OPENALEX_API_KEY est définie : budget plus large).
 * Une soixantaine d'appels « group_by », très légers.
 *
 *   npx tsx scripts/recherche-scientifique/calculer.ts [--sortie DOSSIER] [--derniere-annee AAAA]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ClientApi } from "../osm/api.js";
import { preparerWilayas } from "../osm/nettoyage.js";
import {
  enCsv,
  etablissements,
  FILTRE_BASE,
  INDICATEURS,
  paysDeCopublication,
  parAnnee,
  PREMIERE_ANNEE,
  publicationsAnnuelles,
  publicationsParDomaine,
  type Groupe,
  type InstitutionOpenAlex,
  type RapportRecherche,
} from "./contenu.js";

const AGENT = "data-dz-recherche-scientifique/1.0 (+https://github.com/new-algeria/api-dz-backend)";
const URL_OPENALEX = "https://api.openalex.org";
const arguments_ = process.argv.slice(2);
const valeurDe = (option: string) => (arguments_.includes(option) ? arguments_[arguments_.indexOf(option) + 1] : undefined);
const sortie = valeurDe("--sortie") ?? join(import.meta.dirname, "sortie");
// Dernière année complète : l'année en cours est encore incomplète.
const derniere = Number(valeurDe("--derniere-annee") ?? new Date().getUTCFullYear() - 1);
const cleOpenAlex = process.env.OPENALEX_API_KEY?.trim();

async function openalex<T>(chemin: string, parametres: Record<string, string>): Promise<T> {
  const url = new URL(`${URL_OPENALEX}${chemin}`);
  for (const [cle, valeur] of Object.entries(parametres)) url.searchParams.set(cle, valeur);
  if (cleOpenAlex) url.searchParams.set("api_key", cleOpenAlex);
  for (let essai = 1; ; essai++) {
    const reponse = await fetch(url, { headers: { "User-Agent": AGENT, Accept: "application/json" } });
    if (reponse.ok) return (await reponse.json()) as T;
    if (essai < 5 && (reponse.status === 429 || reponse.status >= 500)) {
      await new Promise((r) => setTimeout(r, 2000 * essai));
      continue;
    }
    throw new Error(`OpenAlex ${reponse.status} sur ${chemin}?${url.searchParams.get("filter")} : ${(await reponse.text()).slice(0, 300)}`);
  }
}

const grouper = async (filtre: string, groupe: string) =>
  (await openalex<{ group_by: Groupe[] }>("/works", { filter: filtre, group_by: groupe, per_page: "200" })).group_by;

const annees = Array.from({ length: derniere - PREMIERE_ANNEE + 1 }, (_, i) => PREMIERE_ANNEE + i);
const periode = `publication_year:${PREMIERE_ANNEE}-${derniere}`;

console.log(`OpenAlex : publications ${PREMIERE_ANNEE}–${derniere}${cleOpenAlex ? " (avec clé)" : ""}.`);
const [total, ouvert, international] = await Promise.all(
  [FILTRE_BASE, `${FILTRE_BASE},open_access.is_oa:true`, `${FILTRE_BASE},countries_distinct_count:>1`].map(async (filtre) =>
    parAnnee(await grouper(`${filtre},${periode}`, "publication_year"), PREMIERE_ANNEE, derniere)
  )
);

// Domaines et pays : un appel par année (group_by sur une seule dimension), quatre à la fois.
const domainesParAnnee = new Map<number, Groupe[]>();
const paysParAnnee = new Map<number, Groupe[]>();
for (let i = 0; i < annees.length; i += 4) {
  await Promise.all(
    annees.slice(i, i + 4).map(async (annee) => {
      const filtre = `${FILTRE_BASE},publication_year:${annee}`;
      const [domaines, pays] = await Promise.all([grouper(filtre, "primary_topic.field.id"), grouper(filtre, "authorships.countries")]);
      domainesParAnnee.set(annee, domaines);
      paysParAnnee.set(annee, pays);
    })
  );
}
const trier = <T>(m: Map<number, T>) => new Map([...m].sort(([a], [b]) => a - b));

const { results: institutions, meta } = await openalex<{ results: InstitutionOpenAlex[]; meta: { count: number } }>("/institutions", {
  filter: "country_code:DZ",
  sort: "works_count:desc",
  per_page: "200",
});
if (meta.count > institutions.length) throw new Error(`${meta.count} établissements, ${institutions.length} lus : ajouter la pagination.`);

const api = new ClientApi((process.env.API_URL?.trim() || "https://api.data-dz.com").replace(/\/+$/, ""), null);
const [texteContours, texteNoms] = await Promise.all([
  api.lireFichier("divisions-administratives", "wilaya-boundaries", "geojson"),
  api.lireFichier("divisions-administratives", "wilayas", "json"),
]);
if (!texteContours || !texteNoms) throw new Error("Contours ou noms des wilayas introuvables (divisions-administratives).");
const wilayas = preparerWilayas(JSON.parse(texteContours), JSON.parse(texteNoms));

const annuelles = publicationsAnnuelles(total, ouvert, international);
const domaines = publicationsParDomaine(trier(domainesParAnnee));
const pays = paysDeCopublication(trier(paysParAnnee));
const carte = etablissements(institutions, wilayas, derniere);

// Contrôles : séries plausibles avant d'écrire quoi que ce soit.
const n = (annee: number) => total.get(annee) ?? 0;
if (n(derniere) < 5000 || n(derniere) > 200000) throw new Error(`${n(derniere)} publications en ${derniere} : valeur invraisemblable.`);
for (const annee of annees) {
  if ((ouvert.get(annee) ?? 0) > n(annee) || (international.get(annee) ?? 0) > n(annee)) throw new Error(`Sous-total supérieur au total en ${annee}.`);
}
if (carte.features.length < 50) throw new Error(`${carte.features.length} établissements localisés seulement.`);
const sansWilaya = carte.features.filter((f) => !f.properties.code_wilaya).map((f) => f.properties.nom);
if (sansWilaya.length > 0) console.warn(`Établissements sans wilaya (${sansWilaya.length}) : ${sansWilaya.join(" ; ")}`);

const valeur = (indicateur: string, annee: number) => annuelles.find((l) => l.annee === annee && l.indicateur === indicateur)?.valeur ?? null;
const rapport: RapportRecherche = {
  premiere_annee: PREMIERE_ANNEE,
  derniere_annee: derniere,
  total_publications: annees.reduce((s, a) => s + n(a), 0),
  publications_derniere_annee: n(derniere),
  publications_premiere_annee: n(PREMIERE_ANNEE),
  part_ouvert_derniere_annee: valeur(INDICATEURS.partOuvert, derniere),
  part_international_derniere_annee: valeur(INDICATEURS.partInternational, derniere),
  international_derniere_annee: international.get(derniere) ?? 0,
  international_10_ans_avant: international.get(derniere - 10) ?? 0,
  domaines_derniere_annee: domaines.filter((l) => l.annee === derniere).map((l) => ({ domaine: l.domaine, publications: l.publications })),
  pays_derniere_annee: pays.filter((l) => l.annee === derniere).slice(0, 10).map((l) => ({ pays: l.pays, copublications: l.copublications })),
  nb_etablissements: carte.features.length,
  etablissements_en_tete: carte.features.slice(0, 10).map((f) => ({ nom: String(f.properties.nom), publications: Number(f.properties.publications) })),
  nb_lignes: { "publications-annuelles": annuelles.length, "publications-par-domaine": domaines.length, "pays-de-copublication": pays.length },
};

await mkdir(sortie, { recursive: true });
const tableaux: Record<string, Record<string, unknown>[]> = {
  "publications-annuelles": annuelles as unknown as Record<string, unknown>[],
  "publications-par-domaine": domaines as unknown as Record<string, unknown>[],
  "pays-de-copublication": pays as unknown as Record<string, unknown>[],
};
await Promise.all([
  ...Object.entries(tableaux).flatMap(([nom, lignes]) => [
    writeFile(join(sortie, `${nom}.json`), JSON.stringify(lignes, null, 1)),
    writeFile(join(sortie, `${nom}.csv`), enCsv(lignes)),
  ]),
  writeFile(join(sortie, "etablissements.geojson"), JSON.stringify(carte)),
  writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2)),
]);
console.log(
  `${rapport.total_publications} publications ${PREMIERE_ANNEE}–${derniere} (${rapport.publications_derniere_annee} en ${derniere}, ` +
    `${rapport.part_ouvert_derniere_annee} % en accès ouvert, ${rapport.part_international_derniere_annee} % internationales), ` +
    `${rapport.nb_etablissements} établissements. Fichiers dans ${sortie}.`
);
