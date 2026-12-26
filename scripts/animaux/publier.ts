// Publication de « Les animaux d'Algérie » sur data-dz.
//
//   npx tsx scripts/animaux/publier.ts --verifier
//   npx tsx scripts/animaux/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/animaux/publier.ts --sortie DOSSIER
//   npx tsx scripts/animaux/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, FICHIERS, MIGRATION, SLUG, type RapportAnimaux } from "./contenu.js";

await lancerPublication<RapportAnimaux>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "les animaux d'Algérie",
  champs,
  resume: (r) => `${r.nb_animaux} animaux (${r.nb_menaces} menacés, ${r.nb_disparus} disparus ou presque)`,
  controler: (r) => {
    // La liste est écrite à la main, mais les signalements viennent d'une autre donnée : une lecture ratée ne doit pas les effacer.
    if (r.nb_avec_signalements < r.nb_animaux * 0.7) throw new Error(`Signalements trouvés pour ${r.nb_avec_signalements} animaux seulement.`);
  },
  rapportSynchro: ({ nb_lignes: _nbLignes, ...r }) => ({ ...r }),
});
