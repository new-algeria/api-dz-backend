// Publication de « Nappes et réserves d'eau vues par satellite (GRACE) » sur data-dz, avec le module commun
// scripts/commun/publication.ts : brouillon à la création, version seulement si les fichiers changent.
//
//   npx tsx scripts/grace/publier.ts --verifier
//   npx tsx scripts/grace/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/grace/publier.ts --sortie DOSSIER
//   npx tsx scripts/grace/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportGrace } from "./contenu.js";

await lancerPublication<RapportGrace>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "des réserves d'eau (GRACE)",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ fichier: r.fichier, dernier_mois: r.dernier_mois, nb_mois: r.nb_mois, tendance_km3_par_an: r.tendance_nationale_km3_par_an }),
});
