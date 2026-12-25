// Publication de « Les diplômés en Algérie : quels domaines d'études ? » (UNESCO, UIS ; effectifs du MESRS) sur data-dz.
//
//   npx tsx scripts/diplomes/publier.ts --verifier
//   npx tsx scripts/diplomes/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/diplomes/publier.ts --sortie DOSSIER
//   npx tsx scripts/diplomes/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { AUTRES_SOURCES, champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportDiplomes } from "./contenu.js";

await lancerPublication<RapportDiplomes>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  autresSources: AUTRES_SOURCES,
  libelle: "les diplômés par domaine",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ version_uis: r.version_uis, nb_domaines: r.nb_domaines, derniere_annee: r.derniere_annee, annees_incompletes: r.annees_incompletes }),
});
