// Publication de « La production minière de l'Algérie » (USGS) sur data-dz, avec le module commun
// scripts/commun/publication.ts : brouillon à la création, version seulement si les fichiers changent.
//
//   npx tsx scripts/mines/publier.ts --verifier
//   npx tsx scripts/mines/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/mines/publier.ts --sortie DOSSIER
//   npx tsx scripts/mines/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportMines } from "./contenu.js";

await lancerPublication<RapportMines>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "de la production minière",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ derniere_annee: r.derniere_annee, derniere_edition: r.derniere_edition, nb_series: r.nb_series, revisions_importantes: r.revisions_importantes.length }),
});
