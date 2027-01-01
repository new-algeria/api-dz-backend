// Publication de « Les ports algériens » (PortWatch, FMI et université d'Oxford) sur data-dz.
//
//   npx tsx scripts/ports/publier.ts --verifier
//   npx tsx scripts/ports/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/ports/publier.ts --sortie DOSSIER
//   npx tsx scripts/ports/publier.ts --echec "message"
import { lancerPublication, nombre } from "../commun/publication.js";
import { champs, CODE, FICHIERS, MIGRATION, SLUG, type RapportPorts } from "./contenu.js";

await lancerPublication<RapportPorts>({
  code: CODE,
  slug: SLUG,
  migration: MIGRATION,
  fichiers: FICHIERS,
  libelle: "l'activité des ports",
  champs,
  resume: (r) => `${r.nb_ports} ports de ${r.premier_mois} à ${r.dernier_mois} : ${nombre(r.fin.escales)} escales en ${r.fin.annee}`,
  controler: (r) => {
    if (r.fin.escales < 3_000 || r.fin.escales > 15_000) throw new Error(`Nombre d'escales improbable : ${r.fin.escales}.`);
    for (const t of [r.fin.dechargees_t, r.fin.chargees_t]) if (t < 15e6 || t > 150e6) throw new Error(`Tonnage improbable : ${t}.`);
  },
  rapportSynchro: (r) => ({ dernier_mois: r.dernier_mois, debut: r.debut, fin: r.fin }),
});
