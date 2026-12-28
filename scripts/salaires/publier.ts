// Publication de « Les salaires en Algérie, par secteur et par niveau » sur data-dz.
//
//   npx tsx scripts/salaires/publier.ts --verifier
//   npx tsx scripts/salaires/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/salaires/publier.ts --sortie DOSSIER
//   npx tsx scripts/salaires/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, FICHIERS, MIGRATION, resume, SLUG, type RapportSalaires } from "./contenu.js";

await lancerPublication<RapportSalaires>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "les salaires",
  champs,
  resume,
  rapportSynchro: (r) => ({ annees: r.annees, salaire_moyen: r.dernier[3], entreprises_publiques: r.publiques, entreprises_privees: r.privees }),
});
