// Publication de « Les Algériens dans le monde » (ONU, International Migrant Stock) sur data-dz.
//
//   npx tsx scripts/diaspora/publier.ts --verifier
//   npx tsx scripts/diaspora/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/diaspora/publier.ts --sortie DOSSIER
//   npx tsx scripts/diaspora/publier.ts --echec "message"
import { lancerPublication, nombre } from "../commun/publication.js";
import { champs, CODE, FICHIERS, MIGRATION, SLUG, type RapportDiaspora } from "./contenu.js";

await lancerPublication<RapportDiaspora>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "la diaspora algérienne",
  champs,
  resume: (r) => `IMS ${r.revision} : ${nombre(r.emigres)} émigrés algériens dans ${r.nb_pays} pays en ${r.derniere_annee}, ${nombre(r.immigres)} immigrés en Algérie`,
  controler: async (r, lire) => {
    if (r.emigres < 1_000_000 || r.emigres > 4_000_000) throw new Error(`Total improbable : ${r.emigres}.`);
    for (const nom of ["emigres-par-pays", "pays-de-residence", "immigres-en-algerie"]) {
      if (/"(code_iso|code_iso_origine)":"IL"/.test(await lire(nom, "json"))) throw new Error(`${nom} : Israël doit être exclu.`);
    }
  },
  rapportSynchro: (r) => ({ revision: r.revision, emigres: r.emigres, immigres: r.immigres, premiers_pays: r.premiers_pays }),
});
