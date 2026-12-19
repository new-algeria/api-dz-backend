// Publication de « Métro, tramways et téléphériques de l'Algérie » (OpenStreetMap) sur data-dz, avec le module commun
// scripts/commun/publication.ts : brouillon à la création, version seulement si les fichiers changent.
//
//   npx tsx scripts/transports-urbains/publier.ts --verifier
//   npx tsx scripts/transports-urbains/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/transports-urbains/publier.ts --sortie DOSSIER
//   npx tsx scripts/transports-urbains/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportTransports } from "./contenu.js";

await lancerPublication<RapportTransports>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "des transports urbains",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ date_extrait: r.date_extrait, lignes_par_mode: r.lignes_par_mode, km_par_mode: r.km_par_mode, nb_lignes_sans_relation: r.nb_lignes_sans_relation }),
});
