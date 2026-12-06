// Publication de « Émissions de gaz à effet de serre de l'Algérie » (Climate TRACE) sur data-dz, avec le module commun
// scripts/commun/publication.ts : brouillon à la création, version seulement si les fichiers changent.
//
//   npx tsx scripts/emissions/publier.ts --verifier
//   npx tsx scripts/emissions/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/emissions/publier.ts --sortie DOSSIER
//   npx tsx scripts/emissions/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportEmissions } from "./contenu.js";

await lancerPublication<RapportEmissions>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "des émissions de gaz à effet de serre",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ derniere_annee: r.derniere_annee, total_mt_co2e: r.total_derniere_annee_mt, nb_sites: r.nb_sites, version: r.version_climate_trace }),
});
