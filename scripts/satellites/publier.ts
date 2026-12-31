// Publication de « Les satellites algériens en direct » sur data-dz.
//
//   npx tsx scripts/satellites/publier.ts --verifier
//   npx tsx scripts/satellites/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/satellites/publier.ts --sortie DOSSIER
//   npx tsx scripts/satellites/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, FICHIERS, MIGRATION, SLUG, type RapportSatellites } from "./contenu.js";

await lancerPublication<RapportSatellites>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "les satellites algériens",
  champs,
  resume: (r) => `${r.nb_satellites} satellites, dont ${r.nb_suivis} avec leur orbite`,
  controler: (r) => {
    // Une lecture incomplète effacerait l'altitude et la vitesse déjà publiées.
    if (r.nb_suivis < r.nb_a_suivre) throw new Error(`Orbite trouvée pour ${r.nb_suivis} satellites sur ${r.nb_a_suivre}.`);
  },
  rapportSynchro: ({ nb_lignes: _nbLignes, ...r }) => ({ ...r }),
});
