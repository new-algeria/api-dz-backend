// Publication des quatre données « la Terre vue du ciel » sur data-dz (module commun scripts/commun/publication.ts) :
// une nouvelle donnée est créée en brouillon, une donnée existante garde son statut, une version n'est ajoutée que si
// les fichiers ont changé.
//
//   npx tsx scripts/teledetection/publier.ts forets --verifier
//   npx tsx scripts/teledetection/publier.ts neige --essai --sortie DOSSIER
//   npx tsx scripts/teledetection/publier.ts poussieres --sortie DOSSIER
//   npx tsx scripts/teledetection/publier.ts occupation-sol --echec "message"
import { lancerPublication } from "../commun/publication.js";
import { CALCULS, CONFIG, MIGRATION, type Calcul } from "./contenu.js";

const calcul = process.argv[2] as Calcul;
if (!CALCULS.includes(calcul)) {
  console.error(`Premier argument attendu : ${CALCULS.join(", ")}.`);
  process.exit(1);
}
// Typage commun aux quatre configurations (chacune a son propre type de rapport).
const config = CONFIG[calcul] as unknown as {
  code: string;
  slug: string;
  libelle: string;
  fichiers: (typeof CONFIG)["forets"]["fichiers"];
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
