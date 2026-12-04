// Publication du dataset « Surface en eau des grands barrages » (Sentinel-2, Copernicus) sur data-dz.
// La nouvelle donnée est créée en brouillon ; une donnée existante conserve son statut.
// Une version n'est ajoutée que si les fichiers calculés ont changé.
//
//   npx tsx scripts/barrages/publier.ts --verifier
//   npx tsx scripts/barrages/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/barrages/publier.ts --sortie DOSSIER
//   npx tsx scripts/barrages/publier.ts --echec "message"

import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ClientApi, ErreurAppel } from "../osm/api.js";

const CODE = "barrages";
const SLUG = "barrages-surface-eau";
const PRINCIPAL = "surface-eau-barrages";
const TABLEAUX = [PRINCIPAL, "mesures-detaillees"] as const;
const POINTS = "barrages";

interface LignePrincipale {
  date: string;
  barrage: string;
  code_wilaya: string;
  valeur: number;
  unite: string;
  part_surface_max_pct: number | null;
  nb_images: number;
}
interface ProprietesBarrage {
  nom: string;
  wilaya: string;
  derniere_mesure: string;
  surface_km2: number;
  part_surface_max_pct: number | null;
  surface_max_km2: number;
  mois_max: string;
  surface_min_km2: number;
  mois_min: string;
}
interface Rapport {
  barrages: Record<string, { nom: string; mois_mesures: number; mois_aberrants: number; surface_max_km2: number }>;
  premier_mois: string;
  dernier_mois: string;
  nb_lignes: number;
  nb_lignes_detaillees: number;
  nb_barrages: number;
}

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
      raison = `synchronisation inconnue de l'API (${erreur.statut}) : migration barrages à appliquer`;
    }
  } else if (forcer) raison = "forcée";
  console.log(`${aFaire ? "À faire" : "Rien à faire"} : ${raison}.`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `a_faire=${aFaire}\n`);
  process.exit(0);
}

if (arguments_.includes("--echec")) {
  await rapporter("echec", valeurDe("--echec") || "Le calcul de la surface en eau des barrages a échoué (voir les journaux de la GitHub Action).");
  process.exit(0);
}

const lire = async (nom: string) => readFile(join(sortie, nom), "utf8");
const principale = JSON.parse(await lire(`${PRINCIPAL}.json`)) as LignePrincipale[];
const detaillee = JSON.parse(await lire("mesures-detaillees.json")) as object[];
const points = JSON.parse(await lire(`${POINTS}.geojson`)) as { features: { properties: ProprietesBarrage }[] };
const rapport = JSON.parse(await lire("rapport.json")) as Rapport;
if (principale.length !== rapport.nb_lignes || detaillee.length !== rapport.nb_lignes_detaillees || points.features.length !== rapport.nb_barrages || !principale.length) {
  throw new Error("Sorties vides ou incohérentes avec rapport.json.");
}
for (const ligne of principale) {
  if (!/^\d{4}-\d{2}$/.test(ligne.date) || !/^\d{2}$/.test(ligne.code_wilaya) || !Number.isFinite(ligne.valeur) || ligne.valeur < 0 || ligne.valeur > 200) {
    throw new Error(`Ligne invalide : ${ligne.barrage}, ${ligne.date}.`);
  }
}

const barrages = points.features.map((f) => f.properties);
const nombre = (n: number, decimales = 1) => n.toLocaleString("fr-FR", { maximumFractionDigits: decimales });
const annee = (mois: string) => Number(mois.slice(0, 4));
const premiere = annee(rapport.premier_mois);
const derniere = annee(principale.reduce((max, l) => (l.date > max ? l.date : max), principale[0].date));
const plusGrand = [...barrages].sort((a, b) => b.surface_max_km2 - a.surface_max_km2)[0];
const chiffres = `${barrages.length} barrages, ${principale.length} mois mesurés, ${rapport.premier_mois} → ${rapport.dernier_mois}`;
const liste = barrages.map((b) => `${b.nom.replace(/^Barrage de /, "")} (${b.wilaya})`).join(", ");

const champs = {
  titre: {
    fr: "Grands barrages : surface en eau mois par mois, vue du ciel",
    en: "Large dams: monthly water surface seen from space",
    ar: "السدود الكبرى: مساحة المياه شهرياً من الأقمار الصناعية",
  },
  description: {
    fr: `Surface en eau de ${barrages.length} grands lacs de barrage d'Algérie, chaque mois depuis ${premiere}, mesurée sur les images du satellite Sentinel-2 (Copernicus). Le plus grand, ${plusGrand.nom.replace(/^Barrage de /, "")}, a couvert jusqu'à ${nombre(plusGrand.surface_max_km2)} km². De quoi suivre, mois après mois, les sécheresses et les remontées des réservoirs. Ce sont des estimations satellites de la surface, pas des volumes.`,
    en: `Water surface of ${barrages.length} large dam reservoirs in Algeria, every month since ${premiere}, measured on Sentinel-2 satellite images (Copernicus). The largest, ${plusGrand.nom.replace(/^Barrage de /, "")}, covered up to ${nombre(plusGrand.surface_max_km2)} km². Satellite estimates of surface area, not volumes.`,
    ar: `مساحة المياه في ${barrages.length} من بحيرات السدود الكبرى في الجزائر، كل شهر منذ ${premiere}، مقيسة على صور القمر الصناعي Sentinel-2 (كوبرنيكوس). تقديرات للمساحة بالأقمار الصناعية، وليست أحجاماً.`,
  },
  readme: [
    "## Grands barrages : surface en eau mois par mois",
    "",
    `Surface en eau (km²) de ${barrages.length} grands lacs de barrage, chaque mois de ${rapport.premier_mois} à ${rapport.dernier_mois}, mesurée sur les images Sentinel-2 du programme européen Copernicus.`,
    "",
    "| Barrage | Wilaya | Dernière mesure | Surface (km²) | Maximum observé (km²) | Minimum observé (km²) |",
    "|---|---|---|---|---|---|",
    ...barrages.map(
      (b) => `| ${b.nom.replace(/^Barrage de /, "")} | ${b.wilaya} | ${b.derniere_mesure} | ${nombre(b.surface_km2)} | ${nombre(b.surface_max_km2)} (${b.mois_max}) | ${nombre(b.surface_min_km2)} (${b.mois_min}) |`
    ),
    "",
    "### Fichiers",
    "- `surface-eau-barrages` (principal) : une ligne par barrage et par mois : `date` (AAAA-MM), `barrage`, `code_wilaya`, `valeur` (surface en eau, km²), `part_surface_max_pct` (en % du maximum observé depuis " + premiere + "), `nb_images` (images sans nuage utilisées). Courbe par barrage sur la fiche.",
    "- `mesures-detaillees` : tous les mois mesurés, avec les dates des images, l'écart entre elles et les mois écartés (`aberrant`).",
    "- `barrages` (GeoJSON) : un point par barrage (coordonnées Wikidata), dernière surface, maximum et minimum observés.",
    "",
    "### À savoir",
    "- On mesure une **surface en eau**, pas un volume ni un taux de remplissage : la relation entre la hauteur d'eau et le volume de chaque barrage n'est pas publiée. Une même baisse de surface ne correspond pas au même volume d'un barrage à l'autre.",
    "- `part_surface_max_pct` compare au maximum observé par satellite depuis " + premiere + ", pas à la capacité du barrage.",
    "- Un mois manque quand le lac n'a jamais été entièrement visible sans nuage (fréquent en hiver). Les mois mesurés sur une seule image (`nb_images` = 1) sont moins sûrs.",
    "- Images à 20 m : les bords du lac et les petites anses sont approximatifs (de l'ordre de 0,1 à 0,5 km² selon le lac).",
    "",
    "### Méthode",
    "1. Pour chaque barrage, un cadre fixe autour de l'ouvrage (grille UTM de 20 m des tuiles Sentinel-2). Contour du lac : plus grand plan d'eau qui touche le barrage, sur une image claire de chaque printemps, réunion de toutes les années.",
    "2. Eau = la bande verte (B03) dépasse l'infrarouge moyen (B11), c'est-à-dire indice MNDWI positif, ou classe « eau » de la classification de scène. Nuages, ombres et cirrus sont écartés.",
    `3. Chaque mois : médiane de 3 images au plus où le lac est entièrement visible (98 % de pixels valides). Une chute isolée, qui remonte aussitôt, est écartée (fichier détaillé).`,
    "",
    "### Sources et licences",
    `- Contient des données Copernicus Sentinel modifiées (${premiere}–${derniere}), traitées par data-dz. Images Sentinel-2 L2A (ESA), lues dans les COG publics d'AWS (Registry of Open Data, « Sentinel-2 Cloud-Optimized GeoTIFFs », Element 84). Accès libre et gratuit, tout usage permis avec cette mention.`,
    "- Coordonnées des barrages : Wikidata (CC0). Wilaya : contours GeoAlgeria (ODbL), via data-dz.",
    "",
    "Source : Copernicus Sentinel-2 (ESA). Calcul de la surface en eau par data-dz. Licence CC BY 4.0 : citer « data-dz, d'après des données Copernicus Sentinel modifiées ».",
  ].join("\n"),
  categorie_slug: "environnement",
  source_slug: "copernicus-sentinel-2",
  licence_code: "CC-BY-4.0",
  licence_details: `Calcul data-dz sous CC BY 4.0. Contient des données Copernicus Sentinel modifiées (${premiere}–${derniere}) : mention obligatoire. Coordonnées des barrages : Wikidata (CC0).`,
  url_source: "https://registry.opendata.aws/sentinel-2-l2a-cogs/",
  mots_cles: ["barrages", "eau", "sécheresse", "réservoirs", "satellite", "Sentinel-2", "Copernicus", "MNDWI", "سدود", "مياه"],
  frequence_maj: "mensuelle",
  infos_source: {
    nb_enregistrements: barrages.length,
    premiere_annee_observee: premiere,
    derniere_annee_observee: derniere,
    premier_mois: rapport.premier_mois,
    dernier_mois: rapport.dernier_mois,
    barrages: barrages.map((b) => b.nom.replace(/^Barrage de /, "")),
    methode: "Surface en eau (MNDWI > 0 ou classe eau du SCL) dans le contour du lac, médiane de 3 images Sentinel-2 L2A sans nuage par mois.",
  },
};

const rapportDonnee = (resultat: Record<string, unknown>) => ({
  barrages: rapport.barrages,
  premier_mois: rapport.premier_mois,
  dernier_mois: rapport.dernier_mois,
  donnees: {
    [SLUG]: {
      fichiers: { [PRINCIPAL]: { total: principale.length }, "mesures-detaillees": { total: detaillee.length }, [POINTS]: { total: barrages.length } },
      ...resultat,
    },
  },
});

if (essai || !cle) {
  console.log(`Essai : aucune publication. ${chiffres}.`);
  console.log(champs.description.fr);
  console.log(liste);
  await rapporter("essai", `Essai : ${chiffres}.`, rapportDonnee({ creee: false, publiee: false }));
  process.exit(0);
}

const { creee } = await api.enregistrerDonnee(SLUG, { ...champs, statut: "brouillon" });
console.log(creee ? "Donnée créée en brouillon." : "Donnée existante mise à jour (statut inchangé).");
const cibles: Record<string, { format: "json" | "geojson"; contenu: unknown }> = {
  [PRINCIPAL]: { format: "json", contenu: principale },
  "mesures-detaillees": { format: "json", contenu: detaillee },
  [POINTS]: { format: "geojson", contenu: points },
};
const identique = (texte: string | null, cible: unknown) => texte !== null && JSON.stringify(JSON.parse(texte)) === JSON.stringify(cible);
const actuels = creee ? [] : await Promise.all(Object.entries(cibles).map(([nom, { format }]) => api.lireFichier(SLUG, nom, format)));
if (!creee && Object.values(cibles).every(({ contenu }, index) => identique(actuels[index], contenu))) {
  await rapporter("reussie", `Inchangée : ${chiffres}.`, rapportDonnee({ creee, publiee: false }));
  process.exit(0);
}

const envois = await Promise.all([
  ...TABLEAUX.flatMap((nom) =>
    (["json", "csv"] as const).map(async (format) => ({
      cle: await api.envoyerFichier(SLUG, nom, await lire(`${nom}.${format}`), format),
      nom,
      format,
      principal: nom === PRINCIPAL && format === "json",
    }))
  ),
  (async () => ({ cle: await api.envoyerFichier(SLUG, POINTS, await lire(`${POINTS}.geojson`), "geojson"), nom: POINTS, format: "geojson" as const, principal: false }))(),
]);
const version = await api.publierVersion(SLUG, { notes: `Sentinel-2 L2A, ${rapport.premier_mois} → ${rapport.dernier_mois}, ${barrages.length} barrages.`, fichiers: envois });
console.log(`Version ${version.numero} publiée (${version.nb_lignes} lignes principales).`);
await rapporter("reussie", `Version ${version.numero} publiée : ${chiffres}.`, rapportDonnee({ creee, publiee: true, version: version.numero }));
