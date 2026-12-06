// Publication de « Torchères de gaz en Algérie » (Banque mondiale, GFMR) sur data-dz, avec le module commun
// scripts/commun/publication.ts : brouillon à la création, version seulement si les fichiers changent.
//
//   npx tsx scripts/torcheres/publier.ts --verifier
//   npx tsx scripts/torcheres/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/torcheres/publier.ts --sortie DOSSIER
//   npx tsx scripts/torcheres/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportTorcheres } from "./contenu.js";

await lancerPublication<RapportTorcheres>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "des torchères de gaz",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ derniere_annee: r.derniere_annee, volume_mds_m3: r.volume_derniere_annee_mds_m3, torcheres_actives: r.torcheres_actives_derniere_annee }),
});
