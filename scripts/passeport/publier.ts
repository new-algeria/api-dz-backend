// Publication de « Où aller avec un passeport algérien ? » sur data-dz.
//
//   npx tsx scripts/passeport/publier.ts --verifier
//   npx tsx scripts/passeport/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/passeport/publier.ts --sortie DOSSIER
//   npx tsx scripts/passeport/publier.ts --signaler --sortie DOSSIER   → échoue si des pays sont à relire
//   npx tsx scripts/passeport/publier.ts --echec "message"
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { lancerPublication } from "../commun/publication.js";
import { champs, CODE, FICHIERS, MIGRATION, resumeChangements, SLUG, type RapportPasseport } from "./contenu.js";

const arguments_ = process.argv.slice(2);
if (arguments_.includes("--signaler")) {
  // La liste relue est déjà publiée : la GitHub Action passe en rouge pour qu'un humain relise les pays signalés.
  const rapport = JSON.parse(await readFile(join(arguments_[arguments_.indexOf("--sortie") + 1], "rapport.json"), "utf8")) as RapportPasseport;
  console.log(resumeChangements(rapport));
  if (!rapport.page_lue || rapport.changements.length > 0) process.exitCode = 1;
} else {
  await lancerPublication<RapportPasseport>({
    code: CODE,
    slug: SLUG,
    migration: MIGRATION,
    fichiers: FICHIERS,
    libelle: "les destinations du passeport algérien",
    champs,
    resume: (r) => `${r.nb_destinations} destinations (${r.par_acces.libre} sans visa) ; ${resumeChangements(r)}`,
    rapportSynchro: ({ nb_lignes: _nbLignes, ...r }) => ({ ...r }),
  });
}
