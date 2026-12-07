// Publication des trois données « la terre sous nos pieds » (relief, surfaces brûlées, sols) sur data-dz (module commun scripts/commun/publication.ts) :
// une nouvelle donnée est créée en brouillon, une donnée existante garde son statut, une version n'est ajoutée que si
// les fichiers ont changé.
//
//   npx tsx scripts/terre/publier.ts relief --verifier
//   npx tsx scripts/terre/publier.ts sols --essai --sortie DOSSIER
//   npx tsx scripts/terre/publier.ts brulures --sortie DOSSIER
import { lancerPublication } from "../commun/publication.js";
import { CALCULS, CONFIG, MIGRATION, type Calcul } from "./contenu.js";

const calcul = process.argv[2] as Calcul;
if (!CALCULS.includes(calcul)) {
  console.error(`Premier argument attendu : ${CALCULS.join(", ")}.`);
  process.exit(1);
}
// Typage commun aux trois configurations (chacune a son propre type de rapport).
const config = CONFIG[calcul] as unknown as {
  code: string;
  slug: string;
  libelle: string;
  fichiers: (typeof CONFIG)["relief"]["fichiers"];
  champs: (r: never) => Record<string, unknown>;
  resume: (r: never) => string;
  controler: (r: never) => void;
};

await lancerPublication<{ nb_lignes: Record<string, number> }>({
  code: config.code,
  slug: config.slug,
  migration: MIGRATION,
  fichiers: config.fichiers,
  libelle: config.libelle,
  champs: (r) => config.champs(r as never),
  resume: (r) => config.resume(r as never),
  controler: (r) => config.controler(r as never),
});
