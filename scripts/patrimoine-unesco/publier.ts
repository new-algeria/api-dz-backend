// Publication du dataset « Patrimoine de l'Algérie à l'UNESCO » sur data-dz.
// Liste tenue à la main dans inscriptions.ts (vérifiée sur les listes officielles de l'UNESCO), wilaya de chaque lieu
// calculée sur les contours de `divisions-administratives`. Nouvelle donnée créée en brouillon ; une version n'est
// ajoutée que si les fichiers ont changé.
//
//   npx tsx scripts/patrimoine-unesco/publier.ts --verifier
//   npx tsx scripts/patrimoine-unesco/publier.ts --essai [--sortie DOSSIER]
//   npx tsx scripts/patrimoine-unesco/publier.ts [--sortie DOSSIER]
//   npx tsx scripts/patrimoine-unesco/publier.ts --echec "message"

import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ClientApi, ErreurAppel } from "../osm/api.js";
import { preparerWilayas } from "../osm/nettoyage.js";
import { construireFichiers, enCsv, INSCRIPTIONS } from "./inscriptions.js";

export const CODE = "patrimoine-unesco";
export const SLUG = "patrimoine-unesco-algerie";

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
      raison = `synchronisation inconnue de l'API (${erreur.statut}) : migration ${CODE} à appliquer`;
    }
  } else if (forcer) raison = "forcée";
  console.log(`${aFaire ? "À faire" : "Rien à faire"} : ${raison}.`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `a_faire=${aFaire}\n`);
  process.exit(0);
}

if (arguments_.includes("--echec")) {
  await rapporter("echec", valeurDe("--echec") || "La publication du patrimoine UNESCO a échoué (voir les journaux de la GitHub Action).");
  process.exit(0);
}

const [texteContours, texteNoms] = await Promise.all([
  api.lireFichier("divisions-administratives", "wilaya-boundaries", "geojson"),
  api.lireFichier("divisions-administratives", "wilayas", "json"),
]);
if (!texteContours || !texteNoms) throw new Error("Contours ou noms des wilayas introuvables (divisions-administratives) : rien n'est publié.");
const { inscriptions, lieux, rapport } = construireFichiers(preparerWilayas(JSON.parse(texteContours), JSON.parse(texteNoms)));

const contenus = {
  inscriptions: { json: JSON.stringify(inscriptions, null, 1), csv: enCsv(inscriptions) },
  lieux: { geojson: JSON.stringify(lieux) },
};
await mkdir(sortie, { recursive: true });
await Promise.all([
  writeFile(join(sortie, "inscriptions-unesco.json"), contenus.inscriptions.json),
  writeFile(join(sortie, "inscriptions-unesco.csv"), contenus.inscriptions.csv),
  writeFile(join(sortie, "lieux-unesco.geojson"), contenus.lieux.geojson),
  writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2)),
]);

const derniereAnnee = INSCRIPTIONS.filter((i) => i.annee === rapport.derniere_annee);
const chiffres = `${rapport.nb_inscriptions} inscriptions : ${rapport.nb_patrimoine_mondial} biens du patrimoine mondial, ${rapport.nb_immateriel} éléments immatériels (${rapport.premiere_annee}–${rapport.derniere_annee})`;
const rapportDonnee = (resultat: Record<string, unknown>) => ({ ...rapport, donnees: { [SLUG]: resultat } });

const champs = {
  titre: {
    fr: "Patrimoine de l'Algérie à l'UNESCO",
    en: "Algeria's UNESCO heritage",
    ar: "تراث الجزائر المسجَّل لدى اليونسكو",
  },
  description: {
    fr: `Les ${rapport.nb_inscriptions} inscriptions de l'Algérie à l'UNESCO : ${rapport.nb_patrimoine_mondial} biens du patrimoine mondial (Casbah d'Alger, Tassili n'Ajjer, Timgad…) et ${rapport.nb_immateriel} éléments du patrimoine culturel immatériel (Ahellil, raï, couscous, zellige…), avec l'année d'inscription, la liste, la wilaya et une carte.`,
    en: `Algeria's ${rapport.nb_inscriptions} UNESCO inscriptions: ${rapport.nb_patrimoine_mondial} World Heritage properties (Kasbah of Algiers, Tassili n'Ajjer, Timgad…) and ${rapport.nb_immateriel} intangible cultural heritage elements (Ahellil, raï, couscous, zellige…), with year of inscription, list, wilaya and a map.`,
    ar: `${rapport.nb_inscriptions} تسجيلًا للجزائر لدى اليونسكو: ${rapport.nb_patrimoine_mondial} مواقع في قائمة التراث العالمي (قصبة الجزائر، طاسيلي ناجر، تيمقاد…) و${rapport.nb_immateriel} عنصرًا من التراث الثقافي غير المادي (أهليل، الراي، الكسكس، الزليج…)، مع سنة التسجيل والقائمة والولاية وخريطة.`,
  },
  readme: [
    "## Patrimoine de l'Algérie à l'UNESCO",
    "",
    `${chiffres}. Dernières inscriptions (${rapport.derniere_annee}) : ${derniereAnnee.map((i) => i.nom).join(" ; ")}.`,
    "",
    "### Fichiers",
    "- `inscriptions-unesco` (principal) : une ligne par inscription, de la plus ancienne à la plus récente : nom, année, type (patrimoine mondial ou immatériel), liste, catégorie (biens du patrimoine mondial : culturel ou mixte), région citée, wilaya(s), coordonnées du lieu principal, titre officiel anglais (`nom_en`), lien vers la page de l'UNESCO, identifiant UNESCO et Wikidata.",
    "- `lieux-unesco` (GeoJSON) : un point par lieu, avec sa wilaya. Les biens du patrimoine mondial sont placés sur le bien lui-même ; un élément immatériel localisé (Gourara, Djanet, Touat et Tidikelt, Tlemcen, El Abiodh Sidi Cheikh) sur la ville principale de la région citée par l'UNESCO (`precision`).",
    "",
    "### À savoir",
    `- ${rapport.nb_sauvegarde_urgente} élément figure sur la liste de sauvegarde urgente : les mesureurs d'eau des foggaras du Touat et du Tidikelt.`,
    "- Les éléments nationaux (raï, couscous, calligraphie arabe, gravure sur métaux, zellige…) n'ont pas de point sur la carte. Plusieurs sont partagés avec d'autres pays (dossiers multinationaux) : voir leur page à l'UNESCO.",
    "- Titres français : traduction des titres officiels anglais de l'UNESCO, repris tels quels dans `nom_en`.",
    "- Liste mise à jour après chaque session du Comité du patrimoine mondial et du Comité du patrimoine immatériel.",
    "",
    "### Source et licence",
    "- UNESCO, Liste du patrimoine mondial (whc.unesco.org) et listes du patrimoine culturel immatériel (ich.unesco.org, page « Algérie »).",
    "- Coordonnées : Wikidata (CC0). Wilayas : contours de `divisions-administratives`.",
    "- Compilation data-dz sous CC BY 4.0 : citer « data-dz, d'après l'UNESCO ».",
  ].join("\n"),
  categorie_slug: "culture-tourisme",
  source_slug: "unesco",
  licence_code: "CC-BY-4.0",
  licence_details: "Compilation data-dz d'après les listes officielles de l'UNESCO (patrimoine mondial et patrimoine culturel immatériel), coordonnées Wikidata (CC0). Citer « data-dz, d'après l'UNESCO ».",
  url_source: "https://ich.unesco.org/en/state/algeria-DZ?info=elements-on-the-lists",
  mots_cles: ["UNESCO", "patrimoine mondial", "patrimoine immatériel", "Casbah", "Tassili", "Timgad", "Djémila", "Tipasa", "M'Zab", "raï", "couscous", "zellige", "Ahellil", "اليونسكو", "التراث العالمي", "التراث غير المادي"],
  frequence_maj: "annuelle",
  infos_source: {
    // Chiffre de la carte du catalogue : « 24 inscriptions ».
    nb_enregistrements: rapport.nb_inscriptions,
    nb_patrimoine_mondial: rapport.nb_patrimoine_mondial,
    nb_immateriel: rapport.nb_immateriel,
    nb_sauvegarde_urgente: rapport.nb_sauvegarde_urgente,
    premiere_annee_observee: rapport.premiere_annee,
    derniere_annee_observee: rapport.derniere_annee,
    nb_wilayas: rapport.nb_wilayas,
    methode: "Liste vérifiée sur les pages officielles de l'UNESCO pour l'Algérie ; coordonnées Wikidata ; wilaya calculée sur les contours officiels.",
  },
};

if (essai || !cle) {
  console.log(`Essai : aucune publication (fichiers dans ${sortie}). ${chiffres}.`);
  await rapporter("essai", `Essai : ${chiffres}.`, rapportDonnee({ creee: false, publiee: false }));
  process.exit(0);
}

const { creee } = await api.enregistrerDonnee(SLUG, { ...champs, statut: "brouillon" });
console.log(creee ? "Donnée créée en brouillon." : "Donnée existante mise à jour (statut inchangé).");
if (!creee) {
  const [table, carte] = await Promise.all([api.lireFichier(SLUG, "inscriptions-unesco", "json"), api.lireFichier(SLUG, "lieux-unesco", "geojson")]);
  const identiques =
    table !== null && carte !== null && JSON.stringify(JSON.parse(table)) === JSON.stringify(inscriptions) && JSON.stringify(JSON.parse(carte)) === JSON.stringify(lieux);
  if (identiques) {
    await rapporter("reussie", `Inchangée : ${chiffres}.`, rapportDonnee({ creee, publiee: false }));
    process.exit(0);
  }
}

const [cleJson, cleCsv, cleGeo] = await Promise.all([
  api.envoyerFichier(SLUG, "inscriptions-unesco", contenus.inscriptions.json, "json"),
  api.envoyerFichier(SLUG, "inscriptions-unesco", contenus.inscriptions.csv, "csv"),
  api.envoyerFichier(SLUG, "lieux-unesco", contenus.lieux.geojson, "geojson"),
]);
const version = await api.publierVersion(SLUG, {
  notes: `Listes de l'UNESCO pour l'Algérie : ${chiffres}.`,
  fichiers: [
    { cle: cleJson, nom: "inscriptions-unesco", format: "json", principal: true },
    { cle: cleCsv, nom: "inscriptions-unesco", format: "csv", principal: false },
    { cle: cleGeo, nom: "lieux-unesco", format: "geojson", principal: false },
  ],
});
console.log(`Version ${version.numero} publiée (${version.nb_lignes} lignes principales).`);
await rapporter("reussie", `Version ${version.numero} publiée : ${chiffres}.`, rapportDonnee({ creee, publiee: true, version: version.numero }));
