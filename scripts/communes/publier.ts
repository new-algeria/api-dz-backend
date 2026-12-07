// Publication des données « par commune » sur data-dz (module commun scripts/commun/publication.ts) :
// une nouvelle donnée est créée en brouillon, une donnée existante garde son statut, une version n'est ajoutée que si
// les fichiers ont changé.
//
//   npx tsx scripts/communes/publier.ts population --verifier
//   npx tsx scripts/communes/publier.ts acces-soins --essai --sortie DOSSIER
//   npx tsx scripts/communes/publier.ts population --sortie DOSSIER
//   npx tsx scripts/communes/publier.ts acces-soins --echec "message"
//   npx tsx scripts/communes/publier.ts acces-villes --essai --sortie DOSSIER
import { lancerPublication } from "../commun/publication.js";
import { CALCULS, CONFIG, MIGRATIONS, type Calcul } from "./contenu.js";

const calcul = process.argv[2] as Calcul;
if (!CALCULS.includes(calcul)) {
  console.error(`Premier argument attendu : ${CALCULS.join(", ")}.`);
  process.exit(1);
}
// Typage commun aux deux configurations (chacune a son propre type de rapport).
const config = CONFIG[calcul] as unknown as {
  code: string;
  slug: string;
  libelle: string;
  fichiers: (typeof CONFIG)["population"]["fichiers"];
  champs: (r: never) => Record<string, unknown>;
  resume: (r: never) => string;
  controler: (r: never) => void;
};

await lancerPublication<{ nb_lignes: Record<string, number> }>({
  code: config.code,
  slug: config.slug,
  migration: MIGRATIONS[calcul],
  fichiers: config.fichiers,
  libelle: config.libelle,
  champs: (r) => config.champs(r as never),
  resume: (r) => config.resume(r as never),
  controler: (r) => config.controler(r as never),
});
