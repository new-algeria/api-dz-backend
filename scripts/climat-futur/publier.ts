// Publication de « Le climat de demain dans chaque wilaya » (NASA NEX-GDDP-CMIP6) sur data-dz, avec le module commun
// scripts/commun/publication.ts : brouillon à la création, version seulement si les fichiers changent.
//
//   npx tsx scripts/climat-futur/publier.ts --verifier
//   npx tsx scripts/climat-futur/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/climat-futur/publier.ts --sortie DOSSIER
//   npx tsx scripts/climat-futur/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportClimatFutur } from "./contenu.js";

await lancerPublication<RapportClimatFutur>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "du climat de demain",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ modeles: r.nb_modeles, ecart_2050_intermediaire: r.national.intermediaire_2050.tmax_moyenne.ecart, ecart_2090_fort: r.national.fort_2090.tmax_moyenne.ecart }),
});
