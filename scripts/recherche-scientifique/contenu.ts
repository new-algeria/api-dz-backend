// Donnée « La recherche scientifique algérienne » d'après OpenAlex (CC0) : transformations et textes
// (fonctions pures, testées dans test/recherche-scientifique.test.ts).

import { localiser, type Wilaya } from "../osm/nettoyage.js";

export const SLUG = "recherche-scientifique-algerie";
export const CODE = "recherche-scientifique";
export const PREMIERE_ANNEE = 2000;

/**
 * Publications retenues : articles, revues de littérature, communications de conférence, chapitres et livres.
 * Les thèses, prépublications, résumés de congrès, errata et jeux de données sont écartés (doublons ou hors publication).
 */
export const TYPES_RETENUS = ["article", "review", "conference-paper", "book-chapter", "book"];
export const FILTRE_BASE = `authorships.institutions.country_code:DZ,is_paratext:false,type:${TYPES_RETENUS.join("|")}`;

/** Les 26 domaines (« fields ») d'OpenAlex, traduits. */
export const DOMAINES: Record<string, string> = {
  "11": "Agriculture et biologie",
  "12": "Arts et sciences humaines",
  "13": "Biochimie, génétique et biologie moléculaire",
  "14": "Gestion et comptabilité",
  "15": "Génie chimique",
  "16": "Chimie",
  "17": "Informatique",
  "18": "Sciences de la décision",
  "19": "Sciences de la Terre et des planètes",
  "20": "Économie et finance",
  "21": "Énergie",
  "22": "Ingénierie",
  "23": "Sciences de l'environnement",
  "24": "Immunologie et microbiologie",
  "25": "Science des matériaux",
  "26": "Mathématiques",
  "27": "Médecine",
  "28": "Neurosciences",
  "29": "Soins infirmiers",
  "30": "Pharmacologie et toxicologie",
  "31": "Physique et astronomie",
  "32": "Psychologie",
  "33": "Sciences sociales",
  "34": "Médecine vétérinaire",
  "35": "Médecine dentaire",
  "36": "Professions de santé",
};

export const TYPES_ETABLISSEMENT: Record<string, string> = {
  education: "Enseignement supérieur",
  facility: "Centre de recherche",
  government: "Organisme public",
  healthcare: "Établissement de santé",
  company: "Entreprise",
  nonprofit: "Association",
  archive: "Archives",
  other: "Autre",
};

/** Pays jamais présentés comme partenaires (demande du responsable, comme pour `partenaires-algerie`). */
export const PAYS_EXCLUS = new Set(["IL"]);
/** L'Algérie reconnaît l'État de Palestine (Intl dit « Territoires palestiniens »). */
const NOMS_IMPOSES: Record<string, { fr: string; ar: string }> = { PS: { fr: "Palestine", ar: "فلسطين" } };
const nomsFr = new Intl.DisplayNames(["fr"], { type: "region" });
const nomsAr = new Intl.DisplayNames(["ar"], { type: "region" });

export function nomPays(iso2: string): { fr: string; ar: string } {
  if (NOMS_IMPOSES[iso2]) return NOMS_IMPOSES[iso2];
  const lire = (affichage: Intl.DisplayNames) => {
    try {
      return affichage.of(iso2) ?? iso2;
    } catch {
      return iso2;
    }
  };
  return { fr: lire(nomsFr), ar: lire(nomsAr) };
}

// ---------------------------------------------------------------- Réponses d'OpenAlex

export interface Groupe {
  key: string;
  key_display_name?: string;
  count: number;
}

export interface InstitutionOpenAlex {
  id: string;
  display_name: string;
  display_name_alternatives?: string[];
  display_name_acronyms?: string[];
  type?: string | null;
  homepage_url?: string | null;
  ror?: string | null;
  geo?: { city?: string | null; latitude?: number | null; longitude?: number | null } | null;
  ids?: { wikidata?: string | null } | null;
  works_count: number;
  cited_by_count: number;
  summary_stats?: { h_index?: number | null } | null;
  counts_by_year?: { year: number; works_count: number; oa_works_count?: number; cited_by_count?: number }[];
}

/** Dernier segment d'une clé OpenAlex : « https://openalex.org/fields/17 » → « 17 ». */
export const finCle = (cle: string) => cle.slice(cle.lastIndexOf("/") + 1);

/** Groupes par année → nombre par année, de `premiere` à `derniere` (0 pour une année absente). */
export function parAnnee(groupes: Groupe[], premiere: number, derniere: number): Map<number, number> {
  const valeurs = new Map(groupes.map((g) => [Number(g.key), g.count]));
  return new Map(Array.from({ length: derniere - premiere + 1 }, (_, i) => [premiere + i, valeurs.get(premiere + i) ?? 0]));
}

const pourcentage = (partie: number, total: number) => (total > 0 ? Math.round((1000 * partie) / total) / 10 : null);

export interface LigneAnnuelle {
  annee: number;
  indicateur: string;
  valeur: number | null;
  unite: string;
}

export const INDICATEURS = {
  total: "Publications scientifiques",
  ouvert: "Publications en accès ouvert",
  international: "Copublications internationales",
  partOuvert: "Part en accès ouvert",
  partInternational: "Part de copublications internationales",
} as const;

/** Fichier principal en format long : une ligne par année et par indicateur, une seule colonne texte (`indicateur`). */
export function publicationsAnnuelles(total: Map<number, number>, ouvert: Map<number, number>, international: Map<number, number>): LigneAnnuelle[] {
  const lignes: LigneAnnuelle[] = [];
  for (const [annee, n] of total) {
    const o = ouvert.get(annee) ?? 0;
    const i = international.get(annee) ?? 0;
    lignes.push(
      { annee, indicateur: INDICATEURS.total, valeur: n, unite: "publications" },
      { annee, indicateur: INDICATEURS.ouvert, valeur: o, unite: "publications" },
      { annee, indicateur: INDICATEURS.international, valeur: i, unite: "publications" },
      { annee, indicateur: INDICATEURS.partOuvert, valeur: pourcentage(o, n), unite: "%" },
      { annee, indicateur: INDICATEURS.partInternational, valeur: pourcentage(i, n), unite: "%" }
    );
  }
  return lignes;
}

export interface LigneDomaine {
  annee: number;
  domaine: string;
  publications: number;
  part_pct: number | null;
}

/** Publications par domaine principal (classement d'OpenAlex) et par année, domaines inconnus écartés. */
export function publicationsParDomaine(groupesParAnnee: Map<number, Groupe[]>): LigneDomaine[] {
  const lignes: LigneDomaine[] = [];
  for (const [annee, groupes] of groupesParAnnee) {
    const connus = groupes.filter((g) => DOMAINES[finCle(g.key)]);
    const total = connus.reduce((s, g) => s + g.count, 0);
    for (const g of [...connus].sort((a, b) => b.count - a.count)) {
      lignes.push({ annee, domaine: DOMAINES[finCle(g.key)], publications: g.count, part_pct: pourcentage(g.count, total) });
    }
  }
  return lignes;
}

export interface LignePays {
  annee: number;
  pays: string;
  pays_ar: string;
  code_pays: string;
  copublications: number;
}

/** Copublications avec chaque pays et par année (l'Algérie elle-même et les pays exclus écartés), `max` pays par année. */
export function paysDeCopublication(groupesParAnnee: Map<number, Groupe[]>, max = 40): LignePays[] {
  const lignes: LignePays[] = [];
  for (const [annee, groupes] of groupesParAnnee) {
    const pays = groupes
      .map((g) => ({ code: finCle(g.key).toUpperCase(), n: g.count }))
      .filter((p) => /^[A-Z]{2}$/.test(p.code) && p.code !== "DZ" && !PAYS_EXCLUS.has(p.code))
      .sort((a, b) => b.n - a.n)
      .slice(0, max);
    for (const p of pays) {
      const noms = nomPays(p.code);
      lignes.push({ annee, pays: noms.fr, pays_ar: noms.ar, code_pays: p.code, copublications: p.n });
    }
  }
  return lignes;
}

const DEBUT_FRANCAIS = /^(Universit[ée]|[ÉE]cole|Centre|Institut|Laboratoire|Agence|Observatoire|Unit[ée]|Commissariat|[ÉE]tablissement|Haut|Direction|Biblioth[èe]que|Office|Soci[ée]t[ée]|Entreprise|Minist[èe]re|CHU|Mus[ée]e)(?=[\s'’-]|$)/;

const de = (lieu: string) => (/^[aeiouyhàâéèêîôûAEIOUYHÀÂÉÈÊÎÔÛ]/.test(lieu) ? `d'${lieu}` : `de ${lieu}`);
const ville = (texte: string) => texte.replace(/\bAlgiers\b/g, "Alger");

/** Noms anglais les plus courants d'OpenAlex mis en français (« University of Biskra » → « Université de Biskra »). */
export function franciser(nom: string): string {
  const n = nom.trim();
  if (n === "University of Sciences and Technology Houari Boumediene") return "Université des Sciences et de la Technologie Houari Boumediene";
  let m: RegExpMatchArray | null;
  if ((m = n.match(/^University Cent(?:er|re) of (.+)$/))) return `Centre universitaire ${de(ville(m[1]))}`;
  if ((m = n.match(/^University Hospital of (.+)$/))) return `CHU ${de(ville(m[1]))}`;
  if ((m = n.match(/^University of (.+)$/))) return `Université ${de(ville(m[1]))}`;
  if ((m = n.match(/^University (.+) of (.+)$/))) return `Université ${m[1]} ${de(ville(m[2]))}`;
  if ((m = n.match(/^(.+) University of (.+)$/))) return `Université ${m[1]} ${de(ville(m[2]))}`;
  if ((m = n.match(/^(.+) University$/))) return `Université ${ville(m[1])}`;
  if ((m = n.match(/^University (.+)$/))) return `Université ${m[1]}`;
  return n;
}

/** Nom français d'un établissement : celui d'OpenAlex s'il en connaît un, sinon son nom anglais mis en français. */
export function nomFrancais(institution: Pick<InstitutionOpenAlex, "display_name" | "display_name_alternatives">): string {
  if (DEBUT_FRANCAIS.test(institution.display_name)) return institution.display_name;
  const connu = institution.display_name_alternatives?.find((n) => DEBUT_FRANCAIS.test(n));
  // Certains noms « français » d'OpenAlex gardent des « of » : « Université of 20 août 1955 of Skikda ».
  return connu ? connu.replace(/^(Universit[ée]) of (\d)/, "$1 du $2").replace(/ of (?=\S)/g, " de ") : franciser(institution.display_name);
}

export interface EntiteEtablissement {
  type: "Feature";
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: Record<string, string | number | null>;
}

/**
 * Établissements algériens connus d'OpenAlex, avec leur position (ville), leur wilaya et leurs chiffres. Les plus
 * productifs d'abord. `derniere` = dernière année complète : « publications sur 5 ans » = derniere-4 → derniere.
 */
export function etablissements(institutions: InstitutionOpenAlex[], wilayas: Wilaya[], derniere: number): { type: "FeatureCollection"; features: EntiteEtablissement[] } {
  const features: EntiteEtablissement[] = [];
  for (const inst of [...institutions].sort((a, b) => b.works_count - a.works_count)) {
    const lon = inst.geo?.longitude;
    const lat = inst.geo?.latitude;
    if (typeof lon !== "number" || typeof lat !== "number") continue;
    const recentes = (inst.counts_by_year ?? []).filter((c) => c.year > derniere - 5 && c.year <= derniere);
    const cinqAns = recentes.reduce((s, c) => s + c.works_count, 0);
    const ouvertes = recentes.reduce((s, c) => s + (c.oa_works_count ?? 0), 0);
    const trouve = localiser([lon, lat], wilayas);
    const nom = nomFrancais(inst);
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5] },
      properties: {
        nom,
        resume: `${inst.works_count.toLocaleString("fr-FR").replace(/[  ]/g, " ")} publications indexées · ${TYPES_ETABLISSEMENT[inst.type ?? "other"] ?? "Autre"}`,
        type: TYPES_ETABLISSEMENT[inst.type ?? "other"] ?? "Autre",
        sigle: inst.display_name_acronyms?.[0] ?? null,
        nom_openalex: inst.display_name === nom ? null : inst.display_name,
        ville: inst.geo?.city ?? null,
        code_wilaya: trouve?.wilaya.code ?? null,
        wilaya: trouve?.wilaya.nom_fr ?? null,
        wilaya_ar: trouve?.wilaya.nom_ar ?? null,
        publications: inst.works_count,
        [`publications_${derniere - 4}_${derniere}`]: cinqAns,
        [`part_acces_ouvert_${derniere - 4}_${derniere}_pct`]: pourcentage(ouvertes, cinqAns),
        citations: inst.cited_by_count,
        indice_h: inst.summary_stats?.h_index ?? null,
        site_web: inst.homepage_url ?? null,
        ror: inst.ror ?? null,
        openalex: finCle(inst.id),
        wikidata: inst.ids?.wikidata ? finCle(inst.ids.wikidata) : null,
      },
    });
  }
  return { type: "FeatureCollection", features };
}

export function enCsv(lignes: Record<string, unknown>[]): string {
  if (lignes.length === 0) return "";
  const colonnes = Object.keys(lignes[0]);
  const cellule = (v: unknown) => {
    const texte = v === null || v === undefined ? "" : String(v);
    return /[",\n;]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
  };
  return [colonnes.join(","), ...lignes.map((l) => colonnes.map((c) => cellule(l[c])).join(","))].join("\n") + "\n";
}

// ---------------------------------------------------------------- Rapport et textes

export interface RapportRecherche {
  premiere_annee: number;
  derniere_annee: number;
  total_publications: number;
  publications_derniere_annee: number;
  publications_premiere_annee: number;
  part_ouvert_derniere_annee: number | null;
  part_international_derniere_annee: number | null;
  /** Copublications internationales : dernière année et 10 ans avant. */
  international_derniere_annee: number;
  international_10_ans_avant: number;
  domaines_derniere_annee: { domaine: string; publications: number }[];
  pays_derniere_annee: { pays: string; copublications: number }[];
  nb_etablissements: number;
  etablissements_en_tete: { nom: string; publications: number }[];
  nb_lignes: Record<string, number>;
}

export const FICHIERS = [
  { nom: "publications-annuelles", formats: ["json", "csv"], principal: "json" },
  { nom: "publications-par-domaine", formats: ["json", "csv"] },
  { nom: "pays-de-copublication", formats: ["json", "csv"] },
  { nom: "etablissements", formats: ["geojson"] },
] as const;

export const nombre = (n: number, decimales = 0) => n.toLocaleString("fr-FR", { maximumFractionDigits: decimales }).replace(/[  ]/g, " ");
const nombreEn = (n: number) => n.toLocaleString("en-US");

export function champs(r: RapportRecherche) {
  const periode = `${r.premiere_annee}–${r.derniere_annee}`;
  const domaines = r.domaines_derniere_annee.slice(0, 3).map((d) => d.domaine.toLowerCase()).join(", ");
  const pays = r.pays_derniere_annee.slice(0, 5).map((p) => p.pays).join(", ");
  const tete = r.etablissements_en_tete.slice(0, 5).map((e) => e.nom).join(" ; ");
  const multiplie = r.international_10_ans_avant > 0 ? r.international_derniere_annee / r.international_10_ans_avant : null;
  return {
    titre: {
      fr: "La recherche scientifique algérienne",
      en: "Algerian scientific research",
      ar: "البحث العلمي الجزائري",
    },
    description: {
      fr: `Les publications scientifiques des chercheurs des universités et centres de recherche algériens depuis ${r.premiere_annee} d'après OpenAlex : ${nombre(r.total_publications)} articles, communications et chapitres, ${nombre(r.publications_derniere_annee)} en ${r.derniere_annee}. Par année, par domaine, par pays partenaire et par établissement, avec la part en accès ouvert et une carte des ${r.nb_etablissements} établissements.`,
      en: `Scientific publications by researchers at Algerian universities and research centres since ${r.premiere_annee}, from OpenAlex: ${nombreEn(r.total_publications)} articles, conference papers and chapters, ${nombreEn(r.publications_derniere_annee)} in ${r.derniere_annee}. By year, field, partner country and institution, with the open-access share and a map of ${r.nb_etablissements} institutions.`,
      ar: `المنشورات العلمية لباحثي الجامعات ومراكز البحث الجزائرية منذ ${r.premiere_annee} حسب OpenAlex: ${nombreEn(r.total_publications)} مقالًا ومداخلة وفصلًا، منها ${nombreEn(r.publications_derniere_annee)} في ${r.derniere_annee}. حسب السنة والمجال والبلد الشريك والمؤسسة، مع نسبة الوصول المفتوح وخريطة لـ${r.nb_etablissements} مؤسسة.`,
    },
    readme: [
      "## La recherche scientifique algérienne",
      "",
      `De ${r.premiere_annee} à ${r.derniere_annee}, OpenAlex recense ${nombre(r.total_publications)} publications scientifiques dont au moins un auteur est rattaché à un établissement algérien : ${nombre(r.publications_premiere_annee)} en ${r.premiere_annee}, ${nombre(r.publications_derniere_annee)} en ${r.derniere_annee}.`,
      r.part_ouvert_derniere_annee !== null ? `En ${r.derniere_annee}, ${nombre(r.part_ouvert_derniere_annee, 1)} % sont en accès ouvert (lisibles gratuitement) et ${nombre(r.part_international_derniere_annee ?? 0, 1)} % sont cosignées avec des chercheurs d'autres pays.` : "",
      multiplie !== null ? `Les copublications internationales ont été multipliées par ${nombre(multiplie, 1)} en dix ans (${nombre(r.international_10_ans_avant)} en ${r.derniere_annee - 10}, ${nombre(r.international_derniere_annee)} en ${r.derniere_annee}).` : "",
      "",
      `Domaines les plus actifs en ${r.derniere_annee} : ${domaines}. Premiers pays de copublication : ${pays}. Établissements les plus productifs : ${tete}.`,
      "",
      "### Fichiers",
      `- \`publications-annuelles\` (principal) : une ligne par année (${periode}) et par indicateur : publications, publications en accès ouvert, copublications internationales (au moins un auteur dans un autre pays), et leurs parts en %.`,
      "- `publications-par-domaine` : publications par domaine principal (26 domaines du classement d'OpenAlex) et par année, avec la part de chaque domaine.",
      "- `pays-de-copublication` : nombre de publications cosignées avec des chercheurs de chaque pays, par année (40 premiers pays par année).",
      `- \`etablissements\` (GeoJSON) : les ${r.nb_etablissements} établissements algériens connus d'OpenAlex (universités, écoles, centres de recherche, hôpitaux…) avec leur ville, leur wilaya, leurs publications (toutes années et 5 dernières années), la part en accès ouvert, les citations et l'indice h.`,
      "",
      "### Méthode",
      `- Publications retenues : articles, revues de littérature, communications de conférence, chapitres et livres (${TYPES_RETENUS.join(", ")}), dont au moins un auteur a une affiliation algérienne. Les thèses, prépublications, résumés de congrès, errata et pages annexes sont écartés.`,
      "- Une publication cosignée par plusieurs établissements ou pays est comptée une fois dans chaque total, et une fois pour chaque pays partenaire.",
      "- L'année en cours n'est pas incluse : elle est encore incomplète.",
      "- Domaine : domaine principal attribué automatiquement par OpenAlex à chaque publication.",
      "- Établissements : la position est celle de la ville de l'établissement, pas de son campus. Leurs chiffres sont ceux d'OpenAlex, tous types de documents compris (thèses incluses), donc plus élevés que les totaux du fichier principal.",
      "",
      "### À savoir",
      "- OpenAlex couvre très bien les revues et conférences internationales, moins bien certaines revues nationales (dont celles de la plateforme ASJP). Une partie des variations d'une année à l'autre vient de cette couverture : la baisse visible en 2022 correspond surtout à des revues nationales moins bien indexées cette année-là, alors que les publications chez les grands éditeurs internationaux et les copublications internationales continuent d'augmenter.",
      "- Les chiffres des années récentes peuvent encore augmenter un peu, le temps que les publications soient indexées.",
      "- Les affiliations sont reconnues automatiquement par OpenAlex : quelques erreurs de rattachement sont possibles.",
      "",
      "### Source et licence",
      "- OpenAlex (OurResearch), https://openalex.org — données sous licence CC0 (domaine public). Citer : Priem, J., Piwowar, H., & Orr, R. (2022). OpenAlex: A fully-open index of scholarly works, authors, venues, institutions, and concepts. arXiv:2205.01833.",
      "- Wilayas : contours de `divisions-administratives` (GeoAlgeria, ODbL).",
    ]
      .filter((ligne, i, tout) => ligne !== "" || tout[i - 1] !== "")
      .join("\n"),
    categorie_slug: "education",
    source_slug: "openalex",
    licence_code: "CC0-1.0",
    licence_details: "Données OpenAlex sous CC0 (domaine public). Citer « data-dz, d'après OpenAlex ».",
    url_source: "https://openalex.org/works?filter=authorships.institutions.country_code:dz",
    mots_cles: ["recherche scientifique", "publications", "universités", "OpenAlex", "accès ouvert", "bibliométrie", "copublications", "enseignement supérieur", "البحث العلمي", "الجامعات", "منشورات علمية"],
    frequence_maj: "mensuelle",
    infos_source: {
      // Chiffre de la carte du catalogue : « 230 000 publications scientifiques ».
      nb_enregistrements: r.total_publications,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: r.derniere_annee,
      publications_derniere_annee: r.publications_derniere_annee,
      part_acces_ouvert_pct: r.part_ouvert_derniere_annee,
      part_copublications_internationales_pct: r.part_international_derniere_annee,
      nb_etablissements: r.nb_etablissements,
      types_retenus: TYPES_RETENUS,
      methode: "Publications OpenAlex dont au moins un auteur a une affiliation algérienne (articles, revues, communications, chapitres, livres), comptées par année de publication ; année en cours exclue.",
    },
  };
}
