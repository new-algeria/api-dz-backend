// Publication de « Le cinéma algérien, film par film » sur data-dz.
//
//   npx tsx scripts/cinema/publier.ts --verifier
//   npx tsx scripts/cinema/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/cinema/publier.ts --sortie DOSSIER
//   npx tsx scripts/cinema/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, FICHIERS, MIGRATION, resume, SLUG, type RapportCinema } from "./contenu.js";

await lancerPublication<RapportCinema>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "le cinéma algérien",
  champs,
  resume,
  rapportSynchro: ({ nb_lignes: _nbLignes, ...r }) => ({ ...r }),
});
