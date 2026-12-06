// Publication de « Les bâtiments de chaque commune, vus du ciel » (Google Open Buildings v3) sur data-dz, avec le
// module commun scripts/commun/publication.ts : brouillon à la création, version seulement si les fichiers changent.
//
//   npx tsx scripts/batiments/publier.ts --verifier
//   npx tsx scripts/batiments/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/batiments/publier.ts --sortie DOSSIER
//   npx tsx scripts/batiments/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportBatiments } from "./contenu.js";

await lancerPublication<RapportBatiments>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "des bâtiments par commune",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ batiments: r.batiments, surface_batiments_km2: r.surface_batiments_km2, hors_communes: r.hors_communes }),
});
