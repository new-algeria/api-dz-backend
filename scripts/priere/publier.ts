// Publication de « Heures de prière et du Ramadan dans chaque wilaya » (calcul astronomique data-dz) sur data-dz.
//
//   npx tsx scripts/priere/publier.ts --verifier
//   npx tsx scripts/priere/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/priere/publier.ts --sortie DOSSIER
//   npx tsx scripts/priere/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportPriere } from "./contenu.js";

await lancerPublication<RapportPriere>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "des heures de prière",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ annee_hegire: r.annee_hegire, premier_jour: r.premier_jour, nb_jours: r.nb_jours, annees: r.annees, iftar_alger: r.alger.iftar_premier_jour }),
});
