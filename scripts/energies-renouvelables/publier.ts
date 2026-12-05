// Publication des données « Potentiel solaire par wilaya » et « Potentiel éolien par wilaya » sur data-dz.
// Une nouvelle donnée est créée en brouillon ; une donnée existante conserve son statut.
// Une version n'est ajoutée que si les fichiers calculés ont changé.
//
//   npx tsx scripts/energies-renouvelables/publier.ts solaire --verifier
//   npx tsx scripts/energies-renouvelables/publier.ts eolien --essai --sortie DOSSIER
//   npx tsx scripts/energies-renouvelables/publier.ts solaire --sortie DOSSIER
//   npx tsx scripts/energies-renouvelables/publier.ts eolien --echec "message"

import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ClientApi, ErreurAppel } from "../osm/api.js";
import { CONFIG, champsEolien, champsSolaire, type Atlas, type RapportEolien, type RapportSolaire } from "./contenu.js";

const arguments_ = process.argv.slice(2);
const atlas = arguments_[0] as Atlas;
if (atlas !== "solaire" && atlas !== "eolien") {
  console.error("Premier argument attendu : solaire ou eolien.");
  process.exit(1);
}
const { code, slug, principal, fichiers } = CONFIG[atlas];
const valeurDe = (option: string) => (arguments_.includes(option) ? arguments_[arguments_.indexOf(option) + 1] : undefined);
const sortie = valeurDe("--sortie") ?? join(import.meta.dirname, "sortie", atlas);
const essai = arguments_.includes("--essai") || process.env.SYNCHRO_ESSAI === "true";
const forcer = process.env.SYNCHRO_FORCER === "true";
const declencheur = forcer ? "forcer" : process.env.GITHUB_EVENT_NAME === "workflow_dispatch" ? "manuel" : "planifie";
const debut = process.env.SYNCHRO_DEBUT?.trim() || new Date().toISOString();
const cle = process.env.CLE_SYNCHRO?.trim() || null;
const api = new ClientApi((process.env.API_URL?.trim() || "https://api.data-dz.com").replace(/\/+$/, ""), cle);

async function rapporter(statut: "reussie" | "echec" | "essai", resume: string, donnees: Record<string, unknown> = {}) {
  console.log(`[${statut}] ${resume}`);
  if (cle) await api.rapporter(code, { statut, declencheur, debut, fin: new Date().toISOString(), resume, rapport: donnees });
}

if (arguments_.includes("--verifier")) {
  let aFaire = true;
  let raison = "aucune clé : calcul local";
  if (cle && !forcer) {
    try {
      const synchro = await api.lireSynchro(code);
      aFaire = synchro.a_faire;
      raison = aFaire ? "échéance atteinte" : synchro.actif ? `prochain passage le ${synchro.prochaine_execution}` : "synchronisation désactivée";
    } catch (erreur) {
      if (!(erreur instanceof ErreurAppel) || (erreur.statut !== 404 && erreur.statut !== 503)) throw erreur;
      aFaire = false;
      raison = `synchronisation inconnue de l'API (${erreur.statut}) : migration 20261209000048 à appliquer`;
    }
  } else if (forcer) raison = "forcée";
  console.log(`${aFaire ? "À faire" : "Rien à faire"} : ${raison}.`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `a_faire=${aFaire}\n`);
  process.exit(0);
}

if (arguments_.includes("--echec")) {
  await rapporter("echec", valeurDe("--echec") || `Le calcul du potentiel ${atlas === "solaire" ? "solaire" : "éolien"} a échoué (voir les journaux de la GitHub Action).`);
  process.exit(0);
}

const lireJson = async <T>(nom: string) => JSON.parse(await readFile(join(sortie, `${nom}.json`), "utf8")) as T;
const rapport = await lireJson<RapportSolaire & RapportEolien>("rapport");
const contenus = Object.fromEntries(await Promise.all(fichiers.map(async (nom) => [nom, await lireJson<Record<string, unknown>[]>(nom)] as const)));
if (rapport.nb_wilayas !== 69) throw new Error(`${rapport.nb_wilayas} wilayas au lieu de 69.`);
for (const nom of fichiers) {
  if (!contenus[nom].length || contenus[nom].length !== rapport.nb_lignes[nom]) throw new Error(`Fichier ${nom} vide ou incohérent avec rapport.json.`);
}
const colonneCle = atlas === "solaire" ? "production_pv_kwh_kwc_an" : "vitesse_vent_100m_ms";
for (const ligne of contenus[principal]) {
  if (!/^\d{2}$/.test(String(ligne.code_wilaya)) || typeof ligne[colonneCle] !== "number" || !Number.isFinite(ligne[colonneCle])) {
    throw new Error(`Ligne invalide : wilaya ${String(ligne.code_wilaya)}.`);
  }
}

const champs = atlas === "solaire" ? champsSolaire(rapport) : champsEolien(rapport);
const chiffres = `69 wilayas, ${fichiers.length} fichiers`;
const rapportDonnee = (resultat: Record<string, unknown>) => ({
  national: rapport.national,
  premiere_wilaya: rapport.premiere_wilaya,
  donnees: { [slug]: { fichiers: Object.fromEntries(fichiers.map((nom) => [nom, { total: contenus[nom].length }])), ...resultat } },
});

if (essai || !cle) {
  console.log(`Essai : aucune publication. ${chiffres}.`);
  console.log(champs.description.fr);
  await rapporter("essai", `Essai : ${chiffres}.`, rapportDonnee({ creee: false, publiee: false }));
  process.exit(0);
}

const { creee } = await api.enregistrerDonnee(slug, { ...champs, statut: "brouillon" });
console.log(creee ? "Donnée créée en brouillon." : "Donnée existante mise à jour (statut inchangé).");
const actuels = creee ? fichiers.map(() => null) : await Promise.all(fichiers.map((nom) => api.lireFichier(slug, nom, "json")));
const identique = (contenu: string | null, cible: unknown) => contenu !== null && JSON.stringify(JSON.parse(contenu)) === JSON.stringify(cible);
if (fichiers.every((nom, index) => identique(actuels[index], contenus[nom]))) {
  await rapporter("reussie", `Inchangée : ${chiffres}.`, rapportDonnee({ creee, publiee: false }));
  process.exit(0);
}

const envois = await Promise.all(
  fichiers.flatMap((nom) =>
    (["json", "csv"] as const).map(async (format) => ({
      cle: await api.envoyerFichier(slug, nom, await readFile(join(sortie, `${nom}.${format}`), "utf8"), format),
      nom,
      format,
      principal: nom === principal && format === "json",
    }))
  )
);
const notes = atlas === "solaire" ? "Global Solar Atlas 2.0 (1994–2018), 69 wilayas." : "Global Wind Atlas 4.0, 69 wilayas.";
const version = await api.publierVersion(slug, { notes, fichiers: envois });
console.log(`Version ${version.numero} publiée (${version.nb_lignes} lignes principales).`);
await rapporter("reussie", `Version ${version.numero} publiée : ${chiffres}.`, rapportDonnee({ creee, publiee: true, version: version.numero }));
