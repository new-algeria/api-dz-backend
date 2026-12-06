// Publication de « La population de l'Algérie par âge et par sexe » (ONU, WPP) sur data-dz.
//
//   npx tsx scripts/population-ages/publier.ts --verifier
//   npx tsx scripts/population-ages/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/population-ages/publier.ts --sortie DOSSIER
//   npx tsx scripts/population-ages/publier.ts --echec "message"
import { lancerPublication, nombre } from "../commun/publication.js";
import { champs, CODE, FICHIERS, MIGRATION, SLUG, type RapportPopulation } from "./contenu.js";

const anneeCourante = new Date().getUTCFullYear();

await lancerPublication<RapportPopulation>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "la population par âge",
  champs: (r) => champs(r, anneeCourante),
  resume: (r) => `WPP ${r.revision} : ${r.nb_indicateurs} indicateurs ${r.premiere_annee}–${r.derniere_annee}, ${nombre(r.reperes[anneeCourante]?.Population ?? 0, 1)} millions d'habitants en ${anneeCourante}`,
  controler: (r) => {
    const annees = r.derniere_annee - r.premiere_annee + 1;
    if (r.nb_lignes["indicateurs-demographiques"] !== annees * r.nb_indicateurs) throw new Error("indicateurs-demographiques : années ou indicateurs manquants.");
  },
  rapportSynchro: (r) => ({ revision: r.revision, population_annee_courante: r.reperes[anneeCourante]?.Population ?? null, pic: r.pic }),
});
