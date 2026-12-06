// Publication de « Antennes mobiles en Algérie » (OpenCelliD) sur data-dz, avec le module commun
// scripts/commun/publication.ts : brouillon à la création, version seulement si les fichiers changent.
//
//   npx tsx scripts/antennes/publier.ts --verifier
//   npx tsx scripts/antennes/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/antennes/publier.ts --sortie DOSSIER
//   npx tsx scripts/antennes/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportAntennes } from "./contenu.js";

await lancerPublication<RapportAntennes>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "des antennes mobiles",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ nb_cellules: r.nb_cellules, par_generation: r.par_generation, par_operateur: r.par_operateur }),
});
