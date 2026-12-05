// Publication de la donnée « Lumières de la nuit par wilaya » (NASA Black Marble) sur data-dz.
// La nouvelle donnée est créée en brouillon ; une donnée existante conserve son statut.
// Une version n'est ajoutée que si les fichiers calculés ont changé.
//
//   npx tsx scripts/lumieres-nuit/publier.ts --verifier
//   npx tsx scripts/lumieres-nuit/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/lumieres-nuit/publier.ts --sortie DOSSIER
//   npx tsx scripts/lumieres-nuit/publier.ts --echec "message"

import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ClientApi, ErreurAppel } from "../osm/api.js";
import { FICHIERS, SLUG, champsNuit, type RapportNuit } from "./contenu.js";

const CODE = "lumieres-nuit";
const arguments_ = process.argv.slice(2);
const valeurDe = (option: string) => (arguments_.includes(option) ? arguments_[arguments_.indexOf(option) + 1] : undefined);
const sortie = valeurDe("--sortie") ?? join(import.meta.dirname, "sortie");
const essai = arguments_.includes("--essai") || process.env.SYNCHRO_ESSAI === "true";
const forcer = process.env.SYNCHRO_FORCER === "true";
const declencheur = forcer ? "forcer" : process.env.GITHUB_EVENT_NAME === "workflow_dispatch" ? "manuel" : "planifie";
const debut = process.env.SYNCHRO_DEBUT?.trim() || new Date().toISOString();
const cle = process.env.CLE_SYNCHRO?.trim() || null;
const api = new ClientApi((process.env.API_URL?.trim() || "https://api.data-dz.com").replace(/\/+$/, ""), cle);

async function rapporter(statut: "reussie" | "echec" | "essai", resume: string, donnees: Record<string, unknown> = {}) {
  console.log(`[${statut}] ${resume}`);
  if (cle) await api.rapporter(CODE, { statut, declencheur, debut, fin: new Date().toISOString(), resume, rapport: donnees });
}

if (arguments_.includes("--verifier")) {
  let aFaire = true;
  let raison = "aucune clé : calcul local";
  if (cle && !forcer) {
    try {
      const synchro = await api.lireSynchro(CODE);
      aFaire = synchro.a_faire;
      raison = aFaire ? "échéance atteinte" : synchro.actif ? `prochain passage le ${synchro.prochaine_execution}` : "synchronisation désactivée";
    } catch (erreur) {
      if (!(erreur instanceof ErreurAppel) || (erreur.statut !== 404 && erreur.statut !== 503)) throw erreur;
      aFaire = false;
      raison = `synchronisation inconnue de l'API (${erreur.statut}) : migration 20261210000049 à appliquer`;
    }
  } else if (forcer) raison = "forcée";
  console.log(`${aFaire ? "À faire" : "Rien à faire"} : ${raison}.`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `a_faire=${aFaire}\n`);
  process.exit(0);
}

if (arguments_.includes("--echec")) {
  await rapporter("echec", valeurDe("--echec") || "Le calcul des lumières de la nuit a échoué (voir les journaux de la GitHub Action).");
  process.exit(0);
}

const lireJson = async <T>(nom: string) => JSON.parse(await readFile(join(sortie, `${nom}.json`), "utf8")) as T;
const rapport = await lireJson<RapportNuit>("rapport");
const wilayas = await lireJson<Record<string, unknown>[]>("lumieres-nuit-wilayas");
const nationales = await lireJson<Record<string, unknown>[]>("lumieres-nuit-nationales");
if (rapport.nb_wilayas !== 69 || wilayas.length !== rapport.nb_lignes_wilayas || nationales.length !== rapport.nb_lignes_nationales) {
  throw new Error("Sorties vides ou incohérentes avec rapport.json.");
}
if (wilayas.length !== 69 * rapport.annees.length) throw new Error(`${wilayas.length} lignes au lieu de ${69 * rapport.annees.length}.`);
for (const ligne of wilayas) {
  const valeur = ligne.lumiere_zones_peuplees;
  if (!/^\d{2}$/.test(String(ligne.code_wilaya)) || typeof valeur !== "number" || !Number.isFinite(valeur) || valeur < 0) {
    throw new Error(`Ligne invalide : wilaya ${String(ligne.code_wilaya)}, ${String(ligne.annee)}.`);
  }
}

const champs = champsNuit(rapport);
const chiffres = `${wilayas.length} lignes, 69 wilayas, ${rapport.annees[0]}–${rapport.annees.at(-1)}`;
const rapportDonnee = (resultat: Record<string, unknown>) => ({
  annees: rapport.annees,
  lumiere_nationale: rapport.lumiere_nationale,
  evolution_pct: rapport.evolution_pct,
  donnees: { [SLUG]: { fichiers: { "lumieres-nuit-wilayas": { total: wilayas.length }, "lumieres-nuit-nationales": { total: nationales.length } }, ...resultat } },
});

if (essai || !cle) {
  console.log(`Essai : aucune publication. ${chiffres}.`);
  console.log(champs.description.fr);
  await rapporter("essai", `Essai : ${chiffres}.`, rapportDonnee({ creee: false, publiee: false }));
  process.exit(0);
}

const { creee } = await api.enregistrerDonnee(SLUG, { ...champs, statut: "brouillon" });
console.log(creee ? "Donnée créée en brouillon." : "Donnée existante mise à jour (statut inchangé).");
const cibles: Record<(typeof FICHIERS)[number], unknown> = { "lumieres-nuit-wilayas": wilayas, "lumieres-nuit-nationales": nationales };
const actuels = creee ? FICHIERS.map(() => null) : await Promise.all(FICHIERS.map((nom) => api.lireFichier(SLUG, nom, "json")));
const identique = (contenu: string | null, cible: unknown) => contenu !== null && JSON.stringify(JSON.parse(contenu)) === JSON.stringify(cible);
if (FICHIERS.every((nom, index) => identique(actuels[index], cibles[nom]))) {
  await rapporter("reussie", `Inchangée : ${chiffres}.`, rapportDonnee({ creee, publiee: false }));
  process.exit(0);
}

const envois = await Promise.all(
  FICHIERS.flatMap((nom) =>
    (["json", "csv"] as const).map(async (format) => ({
      cle: await api.envoyerFichier(SLUG, nom, await readFile(join(sortie, `${nom}.${format}`), "utf8"), format),
      nom,
      format,
      principal: nom === "lumieres-nuit-wilayas" && format === "json",
    }))
  )
);
const version = await api.publierVersion(SLUG, { notes: `NASA Black Marble VNP46A4, ${rapport.annees[0]}–${rapport.annees.at(-1)}, 69 wilayas.`, fichiers: envois });
console.log(`Version ${version.numero} publiée (${version.nb_lignes} lignes principales).`);
await rapporter("reussie", `Version ${version.numero} publiée : ${chiffres}.`, rapportDonnee({ creee, publiee: true, version: version.numero }));
