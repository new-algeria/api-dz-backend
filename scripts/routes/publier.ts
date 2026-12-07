// Publication du « Réseau routier de l'Algérie » (OpenStreetMap) sur data-dz, avec le module commun
// scripts/commun/publication.ts : brouillon à la création, version seulement si les fichiers changent.
//
//   npx tsx scripts/routes/publier.ts --verifier
//   npx tsx scripts/routes/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/routes/publier.ts --sortie DOSSIER
//   npx tsx scripts/routes/publier.ts --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, controler, FICHIERS, MIGRATION, resume, SLUG, type RapportRoutes } from "./contenu.js";

await lancerPublication<RapportRoutes>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "du réseau routier",
  champs,
  resume,
  controler,
  rapportSynchro: (r) => ({ date_extrait: r.date_extrait, routes_km: r.routes_km, autoroutes_km: r.km_par_classe.autoroutes, hors_communes_km: r.hors_communes_km }),
});
