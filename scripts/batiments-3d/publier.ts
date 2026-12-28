// Publication de « Alger, Oran et Constantine en 3D » (Google Open Buildings) sur data-dz, avec le
// module commun scripts/commun/publication.ts : brouillon à la création, version seulement si les fichiers changent.
//
//   npx tsx scripts/batiments-3d/publier.ts --verifier
//   npx tsx scripts/batiments-3d/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/batiments-3d/publier.ts --sortie DOSSIER
//   npx tsx scripts/batiments-3d/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportBatiments3D } from "./contenu.js";

await lancerPublication<RapportBatiments3D>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "des bâtiments en 3D",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ batiments: r.batiments, villes: Object.fromEntries(r.villes.map((v) => [v.ville, v.batiments])) }),
});
