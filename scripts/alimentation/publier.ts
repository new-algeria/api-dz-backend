// Publication de « Ce qu'on mange en Algérie » (FAO, FAOSTAT) sur data-dz.
//
//   npx tsx scripts/alimentation/publier.ts --verifier
//   npx tsx scripts/alimentation/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/alimentation/publier.ts --sortie DOSSIER
//   npx tsx scripts/alimentation/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportAlimentation } from "./contenu.js";

await lancerPublication<RapportAlimentation>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "l'alimentation",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ derniere_annee: r.derniere_annee, derniere_annee_officielle: r.derniere_annee_officielle, fichiers_source: r.fichiers_source, kcal: r.kcal, parts: r.parts }),
});
