// Publication de « Les noms de rues de l'Algérie » (OpenStreetMap) sur data-dz, avec le module commun
// scripts/commun/publication.ts : brouillon à la création, version seulement si les fichiers changent.
//
//   npx tsx scripts/noms-rues/publier.ts --verifier
//   npx tsx scripts/noms-rues/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/noms-rues/publier.ts --sortie DOSSIER
//   npx tsx scripts/noms-rues/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportNomsRues } from "./contenu.js";

await lancerPublication<RapportNomsRues>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "des noms de rues",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ date_osm: r.date_osm, nb_rues: r.nb_rues, nb_noms: r.nb_noms, part_nommee_pct: r.part_nommee_pct, premier: r.premiers[0]?.nom }),
});
