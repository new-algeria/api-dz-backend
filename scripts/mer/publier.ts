// Publication de « La Méditerranée au large des côtes algériennes » (NOAA OISST) sur data-dz.
//
//   npx tsx scripts/mer/publier.ts --verifier
//   npx tsx scripts/mer/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/mer/publier.ts --sortie DOSSIER
//   npx tsx scripts/mer/publier.ts --echec "message"
import { lancerPublication, nombre } from "../commun/publication.js";
import { champs, CODE, FICHIERS, MIGRATION, SLUG, type RapportMer } from "./contenu.js";

await lancerPublication<RapportMer>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "la température de la mer",
  champs,
  resume: (r) => `OISST ${r.premiere_annee}–${r.derniere_annee}, ${r.nb_wilayas} wilayas côtières : ${nombre(r.derniere.moyenne, 1)} °C en ${r.derniere_annee}, ${r.derniere.vague} jours de vague de chaleur marine`,
  controler: (r) => {
    const annees = r.derniere_annee - r.premiere_annee + 1;
    if (r.nb_lignes["temperature-mer-wilayas"] !== annees * r.nb_wilayas) throw new Error("temperature-mer-wilayas : années ou wilayas manquantes.");
  },
  rapportSynchro: (r) => ({ derniere_annee: r.derniere_annee, ...r.derniere, rechauffement_par_decennie_c: r.rechauffement_par_decennie_c }),
});
