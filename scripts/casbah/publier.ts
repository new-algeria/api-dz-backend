// Publication de « La Casbah d'Alger en 3D » sur data-dz, avec le module commun scripts/commun/publication.ts :
// brouillon à la création, version seulement si les fichiers changent.
//
//   npx tsx scripts/casbah/publier.ts --verifier
//   npx tsx scripts/casbah/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/casbah/publier.ts --sortie DOSSIER
//   npx tsx scripts/casbah/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportCasbah } from "./contenu.js";

await lancerPublication<RapportCasbah>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "de la Casbah en 3D",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ batiments: r.batiments, patios: r.patios, monuments: r.monuments.length, edition: r.edition }),
});
