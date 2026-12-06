// Publication des données « Végétation par wilaya » et « Barrage vert : la verdure de la steppe » sur data-dz.
// Une nouvelle donnée est créée en brouillon ; une donnée existante conserve son statut.
// Une version n'est ajoutée que si les fichiers calculés de la donnée ont changé.
//
//   npx tsx scripts/vegetation/publier.ts --verifier
//   npx tsx scripts/vegetation/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/vegetation/publier.ts --sortie DOSSIER
//   npx tsx scripts/vegetation/publier.ts --echec "message"

import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ClientApi, ErreurAppel } from "../osm/api.js";
import { FICHIERS, SLUG_BARRAGE, SLUG_VEGETATION, champsBarrage, champsVegetation, type RapportVegetation } from "./contenu.js";

const CODE = "vegetation";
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
      raison = `synchronisation inconnue de l'API (${erreur.statut}) : migration 20261211000050 à appliquer`;
    }
  } else if (forcer) raison = "forcée";
  console.log(`${aFaire ? "À faire" : "Rien à faire"} : ${raison}.`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `a_faire=${aFaire}\n`);
  process.exit(0);
}

if (arguments_.includes("--echec")) {
  await rapporter("echec", valeurDe("--echec") || "Le calcul de la végétation a échoué (voir les journaux de la GitHub Action).");
  process.exit(0);
}

const lire = (nom: string, format: string) => readFile(join(sortie, `${nom}.${format}`), "utf8");
const rapport = JSON.parse(await lire("rapport", "json")) as RapportVegetation;

// Contrôles avant toute publication.
const vegetation = JSON.parse(await lire("vegetation-wilayas", "json")) as Record<string, unknown>[];
if (rapport.nb_wilayas !== 69 || vegetation.length !== 69 * rapport.annees.length) {
  throw new Error(`vegetation-wilayas : ${vegetation.length} lignes au lieu de ${69 * rapport.annees.length}.`);
}
for (const ligne of vegetation) {
  const valeur = ligne.ndvi_moyen;
  if (!/^\d{2}$/.test(String(ligne.code_wilaya)) || typeof valeur !== "number" || valeur < -0.2 || valeur > 1) {
    throw new Error(`Ligne invalide : wilaya ${String(ligne.code_wilaya)}, ${String(ligne.annee)}.`);
  }
}
for (const [nom, total] of Object.entries(rapport.nb_lignes)) {
  const lignes = JSON.parse(await lire(nom, "json")) as unknown[];
  if (lignes.length !== total || total === 0) throw new Error(`${nom} : ${lignes.length} lignes, ${total} attendues.`);
}
const zone = JSON.parse(await lire("zone-barrage-vert", "geojson")) as { features: unknown[] };
if (zone.features.length !== 1 || rapport.surface_zone_km2 < 10_000) throw new Error("Zone du Barrage vert vide ou trop petite.");

const periode = `${rapport.annees[0]}–${rapport.annees.at(-1)}`;
const DONNEES = [
  { slug: SLUG_VEGETATION, champs: champsVegetation(rapport), notes: `NASA MODIS MOD13C2, ${rapport.premier_mois} → ${rapport.dernier_mois}, 69 wilayas.` },
  { slug: SLUG_BARRAGE, champs: champsBarrage(rapport), notes: `NASA MODIS MOD13C2 et CHIRPS, ${rapport.premier_mois} → ${rapport.dernier_mois}, zone du Barrage vert (${rapport.surface_zone_km2} km²).` },
] as const;
const resume = `${periode} (dernier mois ${rapport.dernier_mois}), zone du Barrage vert ${rapport.surface_zone_km2} km²`;
const rapportBase = {
  annees: rapport.annees,
  dernier_mois: rapport.dernier_mois,
  evolution_nationale_pct: rapport.evolution_nationale_pct,
  evolution_zone_pct: rapport.evolution_zone_pct,
  surface_zone_km2: rapport.surface_zone_km2,
  wilayas_zone: rapport.wilayas_zone,
};

if (essai || !cle) {
  console.log(`Essai : aucune publication. ${resume}.`);
  for (const { champs } of DONNEES) console.log(`\n${champs.titre.fr}\n${champs.description.fr}`);
  await rapporter("essai", `Essai : ${resume}.`, { ...rapportBase, donnees: Object.fromEntries(DONNEES.map(({ slug }) => [slug, { creee: false, publiee: false }])) });
  process.exit(0);
}

const resultats: Record<string, Record<string, unknown>> = {};
const identique = (contenu: string | null, cible: string) => contenu !== null && JSON.stringify(JSON.parse(contenu)) === JSON.stringify(JSON.parse(cible));
for (const { slug, champs, notes } of DONNEES) {
  const { creee } = await api.enregistrerDonnee(slug, { ...champs, statut: "brouillon" });
  console.log(`${slug} : ${creee ? "donnée créée en brouillon" : "donnée existante mise à jour (statut inchangé)"}.`);
  const fichiers = FICHIERS[slug];
  const comparables = fichiers.map((f) => ({ nom: f.nom, format: f.formats[0] }));
  const actuels = creee ? comparables.map(() => null) : await Promise.all(comparables.map((f) => api.lireFichier(slug, f.nom, f.format)));
  const cibles = await Promise.all(comparables.map((f) => lire(f.nom, f.format)));
  if (comparables.every((_, i) => identique(actuels[i], cibles[i]))) {
    resultats[slug] = { creee, publiee: false };
    continue;
  }
  const envois = await Promise.all(
    fichiers.flatMap((fichier) =>
      fichier.formats.map(async (format) => ({
        cle: await api.envoyerFichier(slug, fichier.nom, await lire(fichier.nom, format), format),
        nom: fichier.nom,
        format,
        principal: fichier.principal === format,
      }))
    )
  );
  const version = await api.publierVersion(slug, { notes, fichiers: envois });
  console.log(`${slug} : version ${version.numero} publiée (${version.nb_lignes} lignes principales).`);
  resultats[slug] = { creee, publiee: true, version: version.numero };
}

const publiees = Object.entries(resultats).filter(([, r]) => r.publiee).map(([slug, r]) => `${slug} v${String(r.version)}`);
await rapporter("reussie", publiees.length ? `Publiées : ${publiees.join(", ")} — ${resume}.` : `Inchangées : ${resume}.`, { ...rapportBase, donnees: resultats });
