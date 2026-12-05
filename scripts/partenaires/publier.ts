// Publication du dataset « L'Algérie et ses partenaires, pays par pays » sur data-dz.
// La nouvelle donnée est créée en brouillon ; une donnée existante conserve son statut.
// Trois groupes de fichiers, chacun avec sa source et sa licence :
// - la carte des pays et la vue pays × année (source de la donnée, CEPII BACI ; licence CC BY-SA 4.0 car elles
//   reprennent aussi les chiffres de l'UIS) ;
// - l'aide au développement (OCDE, CC BY 4.0) ;
// - les étudiants à l'étranger (UNESCO-UIS, CC BY-SA 3.0 IGO).
//
//   npx tsx scripts/partenaires/publier.ts --verifier
//   npx tsx scripts/partenaires/publier.ts --essai --sortie DOSSIER
//   npx tsx scripts/partenaires/publier.ts --sortie DOSSIER
//   npx tsx scripts/partenaires/publier.ts --echec "message"

import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ClientApi, ErreurAppel } from "../osm/api.js";
import { PAGE_OCDE, PAGE_UIS, type LigneAide, type LigneEtudiants, type LignePays, type ResultatCalcul } from "./calculer.js";

const CODE = "partenaires";
const SLUG = "partenaires-algerie";

type Format = "geojson" | "json" | "csv";
interface Groupe {
  nom: string;
  source_slug?: string;
  licence_code?: string;
  notes: string;
  fichiers: { nom: string; formats: Format[]; principal?: Format }[];
}

const GROUPES: Groupe[] = [
  {
    nom: "carte et vue par pays",
    notes: "Carte des pays et vue pays × année : commerce (CEPII BACI), aide (OCDE), étudiants (UNESCO-UIS), contours Natural Earth, drapeaux Wikidata.",
    fichiers: [
      { nom: "partenaires", formats: ["geojson"], principal: "geojson" },
      { nom: "pays-par-annee", formats: ["json", "csv"] },
    ],
  },
  {
    nom: "aide au développement",
    source_slug: "ocde",
    licence_code: "CC-BY-4.0",
    notes: "OCDE, tableau CAD 2a : aide publique au développement reçue par l'Algérie, par donneur, dollars courants. CC BY 4.0.",
    fichiers: [{ nom: "aide-au-developpement", formats: ["json", "csv"] }],
  },
  {
    nom: "étudiants à l'étranger",
    source_slug: "unesco",
    licence_code: "CC-BY-SA-3.0-IGO",
    notes: "Institut de statistique de l'UNESCO, indicateur 26421 : étudiants en mobilité internationale venant d'Algérie, par pays d'accueil. CC BY-SA 3.0 IGO.",
    fichiers: [{ nom: "etudiants-a-l-etranger", formats: ["json", "csv"] }],
  },
];

const arguments_ = process.argv.slice(2);
const valeurDe = (option: string) => (arguments_.includes(option) ? arguments_[arguments_.indexOf(option) + 1] : undefined);
const sortie = valeurDe("--sortie") ?? join(import.meta.dirname, "sortie");
const essai = arguments_.includes("--essai") || process.env.SYNCHRO_ESSAI === "true";
const forcer = process.env.SYNCHRO_FORCER === "true";
const declencheur = forcer ? "forcer" : process.env.GITHUB_EVENT_NAME === "workflow_dispatch" ? "manuel" : "planifie";
const debut = process.env.SYNCHRO_DEBUT?.trim() || new Date().toISOString();
const cle = process.env.CLE_SYNCHRO?.trim() || null;
const urlApi = (process.env.API_URL?.trim() || "https://api.data-dz.com").replace(/\/+$/, "");
const api = new ClientApi(urlApi, cle);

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
      raison = `synchronisation inconnue de l'API (${erreur.statut}) : migration partenaires à appliquer`;
    }
  } else if (forcer) raison = "forcée";
  console.log(`${aFaire ? "À faire" : "Rien à faire"} : ${raison}.`);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `a_faire=${aFaire}\n`);
  process.exit(0);
}

if (arguments_.includes("--echec")) {
  await rapporter("echec", valeurDe("--echec") || "Le calcul des partenaires a échoué (voir les journaux de la GitHub Action).");
  process.exit(0);
}

const lire = (nom: string, format: Format) => readFile(join(sortie, `${nom}.${format}`), "utf8");
const carte = JSON.parse(await lire("partenaires", "geojson")) as ResultatCalcul["carte"];
const parAnnee = JSON.parse(await lire("pays-par-annee", "json")) as LignePays[];
const aide = JSON.parse(await lire("aide-au-developpement", "json")) as LigneAide[];
const etudiants = JSON.parse(await lire("etudiants-a-l-etranger", "json")) as LigneEtudiants[];
const rapport = JSON.parse(await readFile(join(sortie, "rapport.json"), "utf8")) as ResultatCalcul["rapport"] & { genere_le: string };
if (!carte.features?.length || !parAnnee.length || !aide.length || !etudiants.length) throw new Error("Sorties vides.");

const nombre = (n: number, decimales = 0) => n.toLocaleString("fr-FR", { maximumFractionDigits: decimales });
const r = rapport;
const chiffres = `${r.nb_pays} pays (${r.nb_pays_avec_drapeau} drapeaux), commerce ${r.premiere_annee_commerce}–${r.annee_commerce}, aide ${r.premiere_annee_aide}–${r.derniere_annee_aide}, étudiants ${r.premiere_annee_etudiants}–${r.derniere_annee_etudiants}`;
const champs = {
  titre: {
    fr: "L'Algérie et ses partenaires, pays par pays",
    en: "Algeria and its partners, country by country",
    ar: "الجزائر وشركاؤها، بلدًا بلدًا",
  },
  description: {
    fr: `Pour ${r.nb_pays} pays : échanges de biens avec l'Algérie (${r.premiere_annee_commerce}–${r.annee_commerce}), aide publique au développement versée à l'Algérie (OCDE, depuis ${r.premiere_annee_aide}) et étudiants algériens accueillis (UNESCO, depuis ${r.premiere_annee_etudiants}), avec la carte, le drapeau et l'identifiant Wikidata de chaque pays. En ${r.annee_commerce}, premier partenaire commercial : ${r.premier_partenaire} ; en ${r.derniere_annee_etudiants}, premier pays d'accueil des étudiants algériens : ${r.premier_pays_accueil}.`,
    en: `For ${r.nb_pays} countries: trade in goods with Algeria (${r.premiere_annee_commerce}–${r.annee_commerce}), official development assistance to Algeria (OECD, since ${r.premiere_annee_aide}) and Algerian students hosted (UNESCO, since ${r.premiere_annee_etudiants}), with each country's map outline, flag and Wikidata identifier.`,
    ar: `لـ${r.nb_pays} بلدًا: المبادلات التجارية للسلع مع الجزائر (${r.premiere_annee_commerce}–${r.annee_commerce})، والمساعدة الإنمائية الرسمية المقدمة للجزائر (منظمة التعاون الاقتصادي والتنمية، منذ ${r.premiere_annee_aide})، والطلبة الجزائريون المستقبَلون (اليونسكو، منذ ${r.premiere_annee_etudiants})، مع خريطة كل بلد وعلمه ومعرّفه في ويكي بيانات.`,
  },
  readme: [
    "## L'Algérie et ses partenaires, pays par pays",
    "",
    `Une ligne par pays et par année pour suivre la relation de l'Algérie avec chacun de ses partenaires : commerce, aide au développement et étudiants. ${chiffres}.`,
    "",
    `En ${r.annee_commerce}, premier partenaire commercial : ${r.premier_partenaire}. En ${r.derniere_annee_etudiants}, ${nombre(r.etudiants_derniere_annee)} étudiants algériens recensés dans les pays qui ont transmis leurs chiffres à l'UNESCO ; premier pays d'accueil : ${r.premier_pays_accueil}.`,
    "",
    "### Fichiers",
    "- `partenaires` (principal, GeoJSON) : contour de chaque pays qui a au moins une relation enregistrée, avec la dernière valeur connue de chaque relation (échanges, aide, étudiants) et son année, son identifiant Wikidata et son drapeau (fichier Wikimedia Commons).",
    "- `pays-par-annee` : une ligne par pays et par année : exportations et importations de biens, total des échanges et solde (millions de dollars courants), rang comme client et comme fournisseur, aide publique au développement nette versée par ce pays (millions de dollars courants), étudiants algériens accueillis.",
    "- `aide-au-developpement` : aide reçue par l'Algérie de chaque donneur (pays, organisations internationales, et le total des donneurs officiels), nette et brute, depuis 1960.",
    "- `etudiants-a-l-etranger` : étudiants de l'enseignement supérieur venus d'Algérie, par pays d'accueil, avec la mention des estimations de l'UNESCO.",
    "",
    "### À savoir",
    "- **Commerce** : biens seulement, d'après BACI (données miroir, valeurs FAB), repris de la donnée « Commerce extérieur de l'Algérie » ; différent des chiffres des Douanes algériennes.",
    "- **Aide** : versements nets (mesure 206 du CAD : dons et prêts, moins les remboursements), qui peuvent donc être négatifs une année. Seuls les donneurs qui déclarent à l'OCDE y figurent.",
    "- **Étudiants** : comptés par le pays d'accueil (étudiants qui ont obtenu leur diplôme du secondaire en Algérie). Tous les pays ne transmettent pas leurs chiffres chaque année : un total mondial serait incomplet. Certaines valeurs sont des estimations de l'UNESCO (colonne `estimation`).",
    "- Un pays n'apparaît sur la carte que s'il a au moins une relation enregistrée. Les chiffres viennent tels quels de leurs sources : rien n'est estimé par data-dz.",
    "- **Drapeaux** : drapeau actuel de chaque pays (propriété P41 de Wikidata), affiché par le site avec son auteur et sa licence.",
    "",
    "### Sources et licences",
    "- CEPII, base BACI, via la donnée data-dz « Commerce extérieur de l'Algérie » : Licence Ouverte Etalab 2.0.",
    `- OCDE, statistiques du CAD, tableau 2a : CC BY 4.0. ${PAGE_OCDE}`,
    `- Institut de statistique de l'UNESCO (UIS), indicateur 26421 : CC BY-SA 3.0 IGO. ${PAGE_UIS}`,
    "- Natural Earth, pays au 1:50 m : domaine public. https://www.naturalearthdata.com/",
    "- Wikidata (identifiants et drapeaux) : CC0. Images des drapeaux : Wikimedia Commons, licence de chaque fichier.",
    "",
    "La carte et la vue par pays reprennent les chiffres de l'UNESCO : elles sont diffusées sous CC BY-SA 4.0 (partage dans les mêmes conditions). Citer chaque source.",
  ].join("\n"),
  categorie_slug: "economie",
  source_slug: "cepii-baci",
  licence_code: "CC-BY-SA-4.0",
  licence_details:
    "Compilation data-dz sous CC BY-SA 4.0 : commerce CEPII BACI (Etalab 2.0), aide OCDE (CC BY 4.0), étudiants UNESCO-UIS (CC BY-SA 3.0 IGO), contours Natural Earth (domaine public), identifiants et drapeaux Wikidata (CC0). Source et licence précisées sur chaque fichier.",
  url_source: PAGE_OCDE,
  mots_cles: ["partenaires", "relations bilatérales", "commerce extérieur", "aide au développement", "étudiants à l'étranger", "diaspora étudiante", "drapeaux", "pays", "OCDE", "UNESCO", "شركاء", "علاقات ثنائية", "طلبة في الخارج"],
  frequence_maj: "annuelle",
  infos_source: {
    nb_enregistrements: r.nb_pays,
    nb_pays_commerce: r.nb_pays_commerce,
    nb_donneurs_pays: r.nb_donneurs_pays,
    nb_pays_accueil: r.nb_pays_accueil,
    premiere_annee_observee: r.premiere_annee_aide,
    derniere_annee_observee: r.annee_commerce,
    derniere_annee_aide: r.derniere_annee_aide,
    derniere_annee_etudiants: r.derniere_annee_etudiants,
    methode: "Commerce repris de commerce-exterieur-algerie (BACI) ; aide : OCDE CAD 2a, mesures 206 et 240, dollars courants ; étudiants : UIS 26421 ; contours Natural Earth 1:50 m ; drapeaux Wikidata P41.",
  },
};

const contenus: Record<string, unknown> = {
  partenaires: carte,
  "pays-par-annee": parAnnee,
  "aide-au-developpement": aide,
  "etudiants-a-l-etranger": etudiants,
};
const rapportDonnee = (resultat: Record<string, unknown>) => ({
  ...r,
  donnees: { [SLUG]: { fichiers: Object.fromEntries(Object.entries(contenus).map(([nom, c]) => [nom, { total: Array.isArray(c) ? c.length : carte.features.length }])), ...resultat } },
});

if (essai || !cle) {
  console.log(`Essai : aucune publication. ${chiffres}.`);
  console.log(champs.description.fr);
  await rapporter("essai", `Essai : ${chiffres}.`, rapportDonnee({ creee: false, publiee: false }));
  process.exit(0);
}

const { creee } = await api.enregistrerDonnee(SLUG, { ...champs, statut: "brouillon" });
console.log(creee ? "Donnée créée en brouillon." : "Donnée existante mise à jour (statut inchangé).");

const identique = (texte: string | null, cible: unknown) => texte !== null && JSON.stringify(JSON.parse(texte)) === JSON.stringify(cible);
const versions: string[] = [];
for (const groupe of GROUPES) {
  // Comparaison sur le premier format de chaque fichier (GeoJSON ou JSON) : le CSV suit.
  const actuels = creee ? groupe.fichiers.map(() => null) : await Promise.all(groupe.fichiers.map((f) => api.lireFichier(SLUG, f.nom, f.formats[0])));
  if (groupe.fichiers.every((f, i) => identique(actuels[i], contenus[f.nom]))) {
    console.log(`Inchangé : ${groupe.nom}.`);
    continue;
  }
  const envois = await Promise.all(
    groupe.fichiers.flatMap((f) =>
      f.formats.map(async (format) => ({
        cle: await api.envoyerFichier(SLUG, f.nom, await lire(f.nom, format), format),
        nom: f.nom,
        format,
        ...(f.principal === format ? { principal: true } : {}),
      }))
    )
  );
  const version = await api.publierVersion(SLUG, {
    notes: groupe.notes,
    ...(groupe.source_slug ? { source_slug: groupe.source_slug, licence_code: groupe.licence_code } : {}),
    fichiers: envois,
  });
  versions.push(version.numero);
  console.log(`Version ${version.numero} publiée : ${groupe.nom}.`);
}

await rapporter(
  "reussie",
  versions.length ? `Versions ${versions.join(", ")} publiées : ${chiffres}.` : `Inchangée : ${chiffres}.`,
  rapportDonnee({ creee, publiee: versions.length > 0, versions })
);
