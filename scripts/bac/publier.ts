// Publication de « Moyennes minimales d'orientation du BAC » sur data-dz.
//
//   npx tsx scripts/bac/publier.ts --verifier
//   npx tsx scripts/bac/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/bac/publier.ts --sortie DOSSIER
//   npx tsx scripts/bac/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controlerRapport, FICHIERS, MIGRATION, resume, SLUG, type RapportBac } from "./contenu.js";

await lancerPublication<RapportBac>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "les moyennes minimales du BAC",
  champs,
  resume,
  controler: (r) => controlerRapport(r),
  rapportSynchro: (r) => ({ lignes_par_annee: r.lignes_par_annee, nb_series: r.nb_series }),
});
