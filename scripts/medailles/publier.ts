// Publication de « Les médailles de l'Algérie aux Jeux olympiques et paralympiques » sur data-dz.
//
//   npx tsx scripts/medailles/publier.ts --verifier
//   npx tsx scripts/medailles/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/medailles/publier.ts --sortie DOSSIER
//   npx tsx scripts/medailles/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, FICHIERS, MIGRATION, SLUG, type RapportMedailles } from "./contenu.js";

await lancerPublication<RapportMedailles>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "les médailles olympiques",
  champs,
  resume: (r) => `${r.nb_medailles} médailles (${r.olympiques.total} olympiques, ${r.paralympiques.total} paralympiques) jusqu'en ${r.derniere_annee}`,
  rapportSynchro: (r) => ({ olympiques: r.olympiques, paralympiques: r.paralympiques }),
});
