// Publication de « L'emploi en Algérie, par secteur et par métier » (OIT, ILOSTAT) sur data-dz.
//
//   npx tsx scripts/emploi/publier.ts --verifier
//   npx tsx scripts/emploi/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/emploi/publier.ts --sortie DOSSIER
//   npx tsx scripts/emploi/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportEmploi } from "./contenu.js";

await lancerPublication<RapportEmploi>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "l'emploi par secteur",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ edition: r.edition, nb_secteurs: r.nb_secteurs, derniere_annee: r.derniere_annee, derniere_enquete: r.derniere_enquete, total: r.total }),
});
