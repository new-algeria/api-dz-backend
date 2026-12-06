// Publication de la donnée « La recherche scientifique algérienne » (OpenAlex) sur data-dz.
// Une nouvelle donnée est créée en brouillon ; une donnée existante conserve son statut.
// Une version n'est ajoutée que si les fichiers calculés ont changé.
//
//   npx tsx scripts/recherche-scientifique/publier.ts --verifier
//   npx tsx scripts/recherche-scientifique/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/recherche-scientifique/publier.ts --sortie DOSSIER
//   npx tsx scripts/recherche-scientifique/publier.ts --echec "message"

import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ClientApi, ErreurAppel } from "../osm/api.js";
import { champs, CODE, FICHIERS, nombre, SLUG, type RapportRecherche } from "./contenu.js";

const MIGRATION = "20261212000051";
const arguments_ = process.argv.slice(2);
const valeurDe = (option: string) => (arguments_.includes(option) ? arguments_[arguments_.indexOf(option) + 1] : undefined);
const sortie = valeurDe("--sortie") ?? join(import.meta.dirname, "sortie");
const essai = arguments_.includes("--essai") || process.env.SYNCHRO_ESSAI === "true";
const forcer = process.env.SYNCHRO_FORCER === "true";
const declencheur = forcer ? "forcer" : process.env.GITHUB_EVENT_NAME === "workflow_dispatch" ? "manuel" : "planifie";
const debut = process.env.SYNCHRO_DEBUT?.trim() || new Date().toISOString();
const cle = process.env.CLE_SYNCHRO?.trim() || null;
const api = new ClientApi((process.env.API_URL?.trim() || "https://api.data-dz.com").replace(/\/+$/, ""), cle);

async function rapporter(statut: "reussie" | "echec" | "essai", resume: string, donnees: Record<string, unknown> = {}) {
  console.log(`[${statut}] ${resume}`);
  if (cle) await api.rapporter(CODE, { statut, declencheur, debut, fin: new Date().toISOString(), resume, rapport: donnees });
}

if (arguments_.includes("--verifier")) {
  let aFaire = true;
  let raison = "aucune clé : calcul local";
  if (cle && !forcer) {
    try {
      const synchro = await api.lireSynchro(CODE);
      aFaire = synchro.a_faire;
      raison = aFaire ? "échéance atteinte" : synchro.actif ? `prochain passage le ${synchro.prochaine_execution}` : "synchronisation désactivée";
    } catch (erreur) {
      if (!(erreur instanceof ErreurAppel) || (erreur.statut !== 404 && erreur.statut !== 503)) throw erreur;
      aFaire = false;
      raison = `synchronisation inconnue de l'API (${erreur.statut}) : migration ${MIGRATION} à appliquer`;
    }
  } else if (forcer) raison = "forcée";
  console.log(`${aFaire ? "À faire" : "Rien à faire"} : ${raison}.`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `a_faire=${aFaire}\n`);
  process.exit(0);
}

if (arguments_.includes("--echec")) {
  await rapporter("echec", valeurDe("--echec") || "Le calcul de la recherche scientifique a échoué (voir les journaux de la GitHub Action).");
  process.exit(0);
}

const lire = (nom: string, format: string) => readFile(join(sortie, `${nom}.${format}`), "utf8");
const rapport = JSON.parse(await lire("rapport", "json")) as RapportRecherche;

// Contrôles avant toute publication.
for (const [nom, total] of Object.entries(rapport.nb_lignes)) {
  const lignes = JSON.parse(await lire(nom, "json")) as unknown[];
  if (lignes.length !== total || total === 0) throw new Error(`${nom} : ${lignes.length} lignes, ${total} attendues.`);
}
const annees = rapport.derniere_annee - rapport.premiere_annee + 1;
if (rapport.nb_lignes["publications-annuelles"] !== annees * 5) throw new Error("publications-annuelles : il manque des années ou des indicateurs.");
const carte = JSON.parse(await lire("etablissements", "geojson")) as { features: unknown[] };
if (carte.features.length !== rapport.nb_etablissements) throw new Error("etablissements : nombre d'établissements incohérent.");

const resume = `${nombre(rapport.total_publications)} publications ${rapport.premiere_annee}–${rapport.derniere_annee} (${nombre(rapport.publications_derniere_annee)} en ${rapport.derniere_annee}), ${rapport.nb_etablissements} établissements`;
const rapportBase = {
  derniere_annee: rapport.derniere_annee,
  total_publications: rapport.total_publications,
  publications_derniere_annee: rapport.publications_derniere_annee,
  part_ouvert_derniere_annee: rapport.part_ouvert_derniere_annee,
  part_international_derniere_annee: rapport.part_international_derniere_annee,
  nb_etablissements: rapport.nb_etablissements,
};
const textes = champs(rapport);

if (essai || !cle) {
  console.log(`Essai : aucune publication. ${resume}.\n\n${textes.titre.fr}\n${textes.description.fr}\n\n${textes.readme}`);
  await rapporter("essai", `Essai : ${resume}.`, { ...rapportBase, donnees: { [SLUG]: { creee: false, publiee: false } } });
  process.exit(0);
}

const { creee } = await api.enregistrerDonnee(SLUG, { ...textes, statut: "brouillon" });
console.log(creee ? "Donnée créée en brouillon." : "Donnée existante mise à jour (statut inchangé).");
const comparables = FICHIERS.map((f) => ({ nom: f.nom, format: f.formats[0] }));
const actuels = creee ? comparables.map(() => null) : await Promise.all(comparables.map((f) => api.lireFichier(SLUG, f.nom, f.format)));
const cibles = await Promise.all(comparables.map((f) => lire(f.nom, f.format)));
const identique = (contenu: string | null, cible: string) => contenu !== null && JSON.stringify(JSON.parse(contenu)) === JSON.stringify(JSON.parse(cible));
if (comparables.every((_, i) => identique(actuels[i], cibles[i]))) {
  await rapporter("reussie", `Inchangée : ${resume}.`, { ...rapportBase, donnees: { [SLUG]: { creee, publiee: false } } });
  process.exit(0);
}

const envois = await Promise.all(
  FICHIERS.flatMap((fichier) =>
    fichier.formats.map(async (format) => ({
      cle: await api.envoyerFichier(SLUG, fichier.nom, await lire(fichier.nom, format), format),
      nom: fichier.nom,
      format,
      principal: "principal" in fichier && fichier.principal === format,
    }))
  )
);
const version = await api.publierVersion(SLUG, {
  notes: `OpenAlex : ${resume}.`,
  fichiers: envois,
});
console.log(`Version ${version.numero} publiée (${version.nb_lignes} lignes principales).`);
await rapporter("reussie", `Version ${version.numero} publiée : ${resume}.`, { ...rapportBase, donnees: { [SLUG]: { creee, publiee: true, version: version.numero } } });
