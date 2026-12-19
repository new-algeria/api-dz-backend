// Publication de « L'école en Algérie en chiffres » (UNESCO, UIS) sur data-dz.
//
//   npx tsx scripts/education/publier.ts --verifier
//   npx tsx scripts/education/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/education/publier.ts --sortie DOSSIER
//   npx tsx scripts/education/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportEducation } from "./contenu.js";

await lancerPublication<RapportEducation>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "l'école en chiffres",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ version_uis: r.version_uis, nb_indicateurs: r.nb_indicateurs, derniere_annee: r.derniere_annee, sans_valeur: r.sans_valeur }),
});
