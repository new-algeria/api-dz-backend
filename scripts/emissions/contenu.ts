// Émissions de gaz à effet de serre de l'Algérie d'après Climate TRACE (CC BY 4.0) : fonctions pures (mise en forme
// des réponses de l'API, textes de la fiche, contrôles), testées par test/emissions.test.ts.

import { localiser, type Wilaya } from "../osm/nettoyage.js";
import { nombre } from "../commun/publication.js";

export const CODE = "emissions";
export const SLUG = "emissions-gaz-effet-de-serre-algerie";
export const MIGRATION = "20261217000056";
export const PREMIERE_ANNEE = 2015;
/** Les émissions site par site ne sont publiées par Climate TRACE qu'à partir de 2021. */
export const PREMIERE_ANNEE_SITES = 2021;

export const FICHIERS = [
  { nom: "emissions-annuelles", formats: ["json", "csv"], principal: "json" },
  { nom: "emissions-par-sous-secteur", formats: ["json", "csv"] },
  { nom: "emissions-mensuelles", formats: ["json", "csv"] },
  { nom: "sites-emetteurs", formats: ["geojson"] },
  { nom: "sites-emetteurs-par-annee", formats: ["json", "csv"] },
] as const;

/** Secteurs de Climate TRACE : nom affiché en français et en arabe. */
export const SECTEURS: Record<string, { fr: string; ar: string }> = {
  "fossil-fuel-operations": { fr: "Pétrole et gaz", ar: "النفط والغاز" },
  power: { fr: "Production d'électricité", ar: "إنتاج الكهرباء" },
  transportation: { fr: "Transports", ar: "النقل" },
  manufacturing: { fr: "Industrie", ar: "الصناعة" },
  buildings: { fr: "Bâtiments", ar: "المباني" },
  waste: { fr: "Déchets", ar: "النفايات" },
  agriculture: { fr: "Agriculture et élevage", ar: "الزراعة وتربية المواشي" },
  "forestry-and-land-use": { fr: "Forêts et usage des sols", ar: "الغابات واستخدام الأراضي" },
  "fluorinated-gases": { fr: "Gaz fluorés", ar: "الغازات المفلورة" },
  "mineral-extraction": { fr: "Mines et carrières", ar: "المناجم والمحاجر" },
};

/** Sous-secteurs les plus courants ; les autres gardent leur nom anglais, tirets remplacés par des espaces. */
export const SOUS_SECTEURS: Record<string, string> = {
  "oil-and-gas-production": "Extraction de pétrole et de gaz",
  "oil-and-gas-transport": "Transport de pétrole et de gaz",
  "oil-and-gas-refining": "Raffinage",
  "electricity-generation": "Centrales électriques",
  "road-transportation": "Transport routier",
  "residential-onsite-fuel-usage": "Logements (chauffage, cuisson)",
  "non-residential-onsite-fuel-usage": "Bâtiments non résidentiels",
  "other-onsite-fuel-usage": "Autres combustions sur place",
  cement: "Cimenteries",
  "iron-and-steel": "Sidérurgie",
  chemicals: "Chimie",
  "other-chemicals": "Autres industries chimiques",
  "petrochemical-steam-cracking": "Pétrochimie (vapocraquage)",
  lime: "Chaux",
  aluminum: "Aluminium",
  "food-beverage-tobacco": "Agroalimentaire",
  "textiles-leather-apparel": "Textile et cuir",
  "pulp-and-paper": "Papier",
  "other-manufacturing": "Autres industries",
  "iron-mining": "Mines de fer",
  "solid-waste-disposal": "Décharges",
  "domestic-wastewater-treatment-and-discharge": "Eaux usées domestiques",
  "industrial-wastewater-treatment-and-discharge": "Eaux usées industrielles",
  "incineration-and-open-burning-of-waste": "Incinération et brûlage des déchets",
  "enteric-fermentation-cattle-operation": "Fermentation entérique (bovins en élevage)",
  "enteric-fermentation-cattle-pasture": "Fermentation entérique (bovins au pâturage)",
  "enteric-fermentation-other": "Fermentation entérique (ovins, caprins…)",
  "manure-management-cattle-operation": "Fumier (bovins)",
  "manure-management-other": "Fumier (autres animaux)",
  "synthetic-fertilizer-application": "Engrais de synthèse",
  "international-aviation": "Aviation internationale",
  "domestic-aviation": "Aviation intérieure",
  "international-shipping": "Navigation internationale",
  "domestic-shipping": "Navigation intérieure",
  railways: "Chemins de fer",
  "fluorinated-gases": "Gaz fluorés",
  "water-reservoirs": "Retenues de barrages",
  "forest-land-clearing": "Défrichement",
  "forest-land-fires": "Incendies de forêt",
  "net-forest-land": "Forêts (bilan net)",
  removals: "Absorptions",
};

/** Ce que montre chaque type de site sur la carte (au singulier). */
const TYPES_SITE: Record<string, { fr: string; ar: string }> = {
  "electricity-generation": { fr: "Centrale électrique", ar: "محطة كهرباء" },
  cement: { fr: "Cimenterie", ar: "مصنع إسمنت" },
  "oil-and-gas-refining": { fr: "Raffinerie", ar: "مصفاة" },
  "iron-and-steel": { fr: "Sidérurgie", ar: "مصنع حديد وصلب" },
  "iron-mining": { fr: "Mine de fer", ar: "منجم حديد" },
  "petrochemical-steam-cracking": { fr: "Pétrochimie", ar: "بتروكيمياء" },
  chemicals: { fr: "Usine chimique", ar: "مصنع كيميائي" },
  "textiles-leather-apparel": { fr: "Textile", ar: "نسيج" },
  "pulp-and-paper": { fr: "Papeterie", ar: "مصنع ورق" },
  "solid-waste-disposal": { fr: "Décharge", ar: "مكب نفايات" },
  "domestic-wastewater-treatment-and-discharge": { fr: "Station d'épuration", ar: "محطة معالجة المياه" },
  "industrial-wastewater-treatment-and-discharge": { fr: "Épuration industrielle", ar: "معالجة مياه صناعية" },
};

/**
 * Secteurs dont les sites sont demandés. Les « sites » d'extraction et de transport de pétrole et de gaz sont des
 * bassins entiers (un point au milieu du Sahara) : ils restent dans les totaux, jamais sur la carte des sites.
 */
export const SECTEURS_SITES = ["power", "manufacturing", "fossil-fuel-operations", "mineral-extraction", "waste"] as const;
const SOUS_SECTEURS_BASSINS = new Set(["oil-and-gas-production", "oil-and-gas-transport"]);

export const GAZ = [
  { gaz: "co2", indicateur: "Dioxyde de carbone (CO₂)", unite: "Mt de CO₂", diviseur: 1e6 },
  { gaz: "ch4", indicateur: "Méthane (CH₄)", unite: "Mt de CH₄", diviseur: 1e6 },
  { gaz: "n2o", indicateur: "Protoxyde d'azote (N₂O)", unite: "kt de N₂O", diviseur: 1e3 },
] as const;

export const INDICATEUR_TOTAL = "Total des émissions";
export const UNITE_CO2E = "Mt CO₂e";

// --- Réponses de l'API Climate TRACE (v7) ----------------------------------------------------------------------

interface Resume {
  emissionsQuantity: number;
}
export interface BilanApi {
  totals: { summaries: Resume[]; timeseries: { year: number; month: number; emissionsQuantity: number }[] };
  sectors: { summaries: (Resume & { sector: string })[]; timeseries: { year: number; month: number; sector: string; emissionsQuantity: number }[] };
  subsectors: { summaries: (Resume & { subsector: string })[] };
}
export interface SourceApi {
  id: number;
  name: string;
  sector: string;
  subsector: string;
  sourceType: string;
  assetType?: string;
  centroid: { longitude: number; latitude: number };
  emissionsQuantity: number | null;
  year: number;
}

/** Bilan d'une année : total et secteurs en équivalent CO₂ (100 ans), plus les trois gaz en masse. */
export interface BilanAnnee {
  co2e: BilanApi;
  gaz: Partial<Record<(typeof GAZ)[number]["gaz"], number>>;
}

const arrondi = (n: number, decimales: number) => Math.round(n * 10 ** decimales) / 10 ** decimales;
const mt = (tonnes: number) => arrondi(tonnes / 1e6, 2);
export const nomSecteur = (secteur: string) => SECTEURS[secteur]?.fr ?? secteur;
export const nomSousSecteur = (sous: string) => SOUS_SECTEURS[sous] ?? sous.replace(/-/g, " ");

/** Nombre de mois publiés pour une année (une année n'est complète qu'avec 12 mois). */
export const moisPublies = (bilan: BilanApi) => new Set(bilan.totals.timeseries.map((t) => t.month)).size;

export interface LigneAnnuelle {
  annee: number;
  indicateur: string;
  valeur: number;
  unite: string;
}

/** Fichier principal, format long : total, secteurs (Mt CO₂e) et gaz (en masse), une ligne par année et indicateur. */
export function lignesAnnuelles(bilans: Map<number, BilanAnnee>): LigneAnnuelle[] {
  const lignes: LigneAnnuelle[] = [];
  for (const [annee, { co2e, gaz }] of [...bilans].sort(([a], [b]) => a - b)) {
    lignes.push({ annee, indicateur: INDICATEUR_TOTAL, valeur: mt(co2e.totals.summaries[0]?.emissionsQuantity ?? 0), unite: UNITE_CO2E });
    for (const secteur of Object.keys(SECTEURS)) {
      const trouve = co2e.sectors.summaries.find((s) => s.sector === secteur);
      if (trouve) lignes.push({ annee, indicateur: nomSecteur(secteur), valeur: mt(trouve.emissionsQuantity), unite: UNITE_CO2E });
    }
    for (const g of GAZ) {
      const valeur = gaz[g.gaz];
      if (typeof valeur === "number") lignes.push({ annee, indicateur: g.indicateur, valeur: arrondi(valeur / g.diviseur, 2), unite: g.unite });
    }
  }
  return lignes;
}

/** Sous-secteur du bilan : son secteur, d'après le préfixe connu ou la liste fournie par l'API. */
export function lignesSousSecteurs(bilans: Map<number, BilanAnnee>, secteurDe: Record<string, string>) {
  const lignes: { annee: number; secteur: string; sous_secteur: string; code_sous_secteur: string; emissions_mt_co2e: number }[] = [];
  for (const [annee, { co2e }] of [...bilans].sort(([a], [b]) => a - b)) {
    const tries = [...co2e.subsectors.summaries].sort((a, b) => b.emissionsQuantity - a.emissionsQuantity);
    for (const s of tries) {
      if (Math.abs(s.emissionsQuantity) < 500) continue; // moins de 500 t : bruit du modèle
      lignes.push({
        annee,
        secteur: nomSecteur(secteurDe[s.subsector] ?? ""),
        sous_secteur: nomSousSecteur(s.subsector),
        code_sous_secteur: s.subsector,
        emissions_mt_co2e: arrondi(s.emissionsQuantity / 1e6, 3),
      });
    }
  }
  return lignes;
}

/** Émissions mensuelles par secteur (Mt CO₂e), format long. */
export function lignesMensuelles(bilans: Map<number, BilanAnnee>) {
  const lignes: { date: string; annee: number; mois: number; secteur: string; emissions_mt_co2e: number }[] = [];
  for (const [annee, { co2e }] of [...bilans].sort(([a], [b]) => a - b)) {
    const parMois = new Map<number, number>();
    for (const t of co2e.totals.timeseries) parMois.set(t.month, t.emissionsQuantity);
    for (const mois of [...parMois.keys()].sort((a, b) => a - b)) {
      const date = `${annee}-${String(mois).padStart(2, "0")}`;
      lignes.push({ date, annee, mois, secteur: INDICATEUR_TOTAL, emissions_mt_co2e: arrondi((parMois.get(mois) ?? 0) / 1e6, 3) });
      for (const secteur of Object.keys(SECTEURS)) {
        const t = co2e.sectors.timeseries.find((x) => x.sector === secteur && x.month === mois && x.year === annee);
        if (t) lignes.push({ date, annee, mois, secteur: nomSecteur(secteur), emissions_mt_co2e: arrondi(t.emissionsQuantity / 1e6, 3) });
      }
    }
  }
  return lignes;
}

const COMBUSTIBLES: Record<string, string> = { gas: "gaz", oil: "fioul", coal: "charbon", diesel: "gazole", biomass: "biomasse", solar: "solaire", other_fossil: "autre combustible fossile" };

/** « gas, oil » → « gaz, fioul » (types de combustible des centrales) ; null pour les autres sites. */
export function combustible(type: string | undefined): string | null {
  const morceaux = (type ?? "").split(",").map((m) => m.trim().toLowerCase()).filter((m) => m && m !== "others");
  if (morceaux.length === 0 || morceaux.some((m) => !(m in COMBUSTIBLES))) return null;
  return morceaux.map((m) => COMBUSTIBLES[m]).join(", ");
}

export interface EntiteSite {
  type: "Feature";
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: Record<string, string | number | null>;
}

/** Site retenu sur la carte : point réel (pas un bassin), en Algérie, avec des émissions la dernière année. */
export const estSiteCarte = (s: SourceApi) => s.sourceType === "point-source" && !SOUS_SECTEURS_BASSINS.has(s.subsector);

/**
 * Carte des sites (dernière année) et tableau site × année. `sources` : réponses de /v7/sources par année.
 * Sites triés du plus émetteur au moins émetteur la dernière année.
 */
export function sitesEmetteurs(sources: Map<number, SourceApi[]>, wilayas: Wilaya[], derniere: number) {
  const parSite = new Map<number, { site: SourceApi; annees: Map<number, number> }>();
  for (const [annee, liste] of sources) {
    for (const s of liste) {
      if (!estSiteCarte(s) || s.emissionsQuantity === null) continue;
      const entree = parSite.get(s.id) ?? { site: s, annees: new Map<number, number>() };
      if (annee >= entree.site.year) entree.site = s; // description la plus récente
      entree.annees.set(annee, s.emissionsQuantity);
      parSite.set(s.id, entree);
    }
  }
  const premiere = Math.min(...sources.keys());
  const retenus = [...parSite.values()]
    .filter((e) => (e.annees.get(derniere) ?? 0) > 0)
    .sort((a, b) => (b.annees.get(derniere) ?? 0) - (a.annees.get(derniere) ?? 0));

  const features: EntiteSite[] = [];
  const tableau: Record<string, string | number | null>[] = [];
  const horsAlgerie: string[] = [];
  for (const [rang, { site, annees }] of retenus.entries()) {
    const { longitude: lon, latitude: lat } = site.centroid;
    const trouve = localiser([lon, lat], wilayas);
    if (!trouve) {
      horsAlgerie.push(site.name);
      continue;
    }
    const type = TYPES_SITE[site.subsector] ?? { fr: nomSousSecteur(site.subsector), ar: SECTEURS[site.sector]?.ar ?? "" };
    const tonnes = Math.round(annees.get(derniere) ?? 0);
    const debut = annees.get(premiere);
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [arrondi(lon, 5), arrondi(lat, 5)] },
      properties: {
        nom: site.name,
        resume: `${type.fr} · ${nombre(tonnes)} t CO₂e estimées en ${derniere} · ${trouve.wilaya.nom_fr}`,
        nom_ar: site.name,
        resume_ar: `${type.ar} · ${nombre(tonnes)} طن مكافئ ثاني أكسيد الكربون (تقدير ${derniere}) · ${trouve.wilaya.nom_ar}`,
        type: type.fr,
        secteur: nomSecteur(site.sector),
        sous_secteur: nomSousSecteur(site.subsector),
        combustible: combustible(site.assetType),
        code_wilaya: trouve.wilaya.code,
        wilaya: trouve.wilaya.nom_fr,
        wilaya_ar: trouve.wilaya.nom_ar,
        [`emissions_${derniere}_t_co2e`]: tonnes,
        rang_national: rang + 1,
        [`evolution_${premiere}_${derniere}_pct`]: debut && debut > 0 ? arrondi(((tonnes - debut) / debut) * 100, 1) : null,
        identifiant_climate_trace: site.id,
      },
    });
    for (const annee of [...annees.keys()].sort((a, b) => a - b)) {
      tableau.push({
        identifiant_climate_trace: site.id,
        nom: site.name,
        type: type.fr,
        code_wilaya: trouve.wilaya.code,
        wilaya: trouve.wilaya.nom_fr,
        annee,
        emissions_t_co2e: Math.round(annees.get(annee) ?? 0),
      });
    }
  }
  return { carte: { type: "FeatureCollection" as const, features }, tableau, horsAlgerie };
}

// --- Rapport, textes et contrôles -------------------------------------------------------------------------------

export interface RapportEmissions {
  version_climate_trace: string;
  premiere_annee: number;
  derniere_annee: number;
  premiere_annee_sites: number;
  total_derniere_annee_mt: number;
  total_premiere_annee_mt: number;
  total_annee_precedente_mt: number;
  secteurs_derniere_annee: { secteur: string; mt: number; part_pct: number }[];
  methane_derniere_annee_mt: number | null;
  /** Part du méthane émis par le secteur pétrolier et gazier, la dernière année. */
  methane_petrole_gaz_pct: number | null;
  nb_sites: number;
  emissions_sites_mt: number;
  sites_en_tete: { nom: string; type: string; wilaya: string; t_co2e: number }[];
  types_sites: { type: string; nombre: number; mt: number }[];
  nb_lignes: Record<string, number>;
}

const pct = (n: number) => `${nombre(n, 1)} %`;

export function champs(r: RapportEmissions) {
  const d = r.derniere_annee;
  const [premier, deuxieme, troisieme] = r.secteurs_derniere_annee;
  const petroleGaz = r.secteurs_derniere_annee.find((s) => s.secteur === SECTEURS["fossil-fuel-operations"].fr);
  const variation = ((r.total_derniere_annee_mt - r.total_premiere_annee_mt) / r.total_premiere_annee_mt) * 100;
  const resumeFr = `Combien de gaz à effet de serre l'Algérie émet-elle, et d'où viennent-ils ? Estimations indépendantes de Climate TRACE, de ${r.premiere_annee} à ${d} : ${nombre(r.total_derniere_annee_mt)} millions de tonnes équivalent CO₂ en ${d}, dont ${pct(petroleGaz?.part_pct ?? 0)} pour le pétrole et le gaz. Par secteur, par mois, et ${r.nb_sites} sites (centrales, cimenteries, raffineries…) sur une carte.`;
  const readme = [
    `# Émissions de gaz à effet de serre de l'Algérie`,
    "",
    `D'après **Climate TRACE**, l'Algérie a émis environ **${nombre(r.total_derniere_annee_mt)} millions de tonnes équivalent CO₂ (Mt CO₂e) en ${d}**, ` +
      `contre ${nombre(r.total_premiere_annee_mt)} Mt en ${r.premiere_annee} (${variation >= 0 ? "+" : ""}${nombre(variation, 1)} %) et ${nombre(r.total_annee_precedente_mt)} Mt en ${d - 1}.`,
    "",
    `## D'où viennent les émissions (${d})`,
    "",
    ...r.secteurs_derniere_annee.map((s) =>
      s.mt < 0 ? `- **${s.secteur}** : ${nombre(s.mt, 1)} Mt CO₂e (les sols et la végétation absorbent plus qu'ils n'émettent)` : `- **${s.secteur}** : ${nombre(s.mt, 1)} Mt CO₂e (${pct(s.part_pct)})`
    ),
    "",
    `Les trois premiers secteurs (${premier.secteur.toLowerCase()}, ${deuxieme.secteur.toLowerCase()}, ${troisieme.secteur.toLowerCase()}) font ${pct(premier.part_pct + deuxieme.part_pct + troisieme.part_pct)} du total.` +
      (r.methane_derniere_annee_mt
        ? ` Climate TRACE estime aussi ${nombre(r.methane_derniere_annee_mt, 1)} millions de tonnes de méthane (CH₄) en ${d}` +
          (r.methane_petrole_gaz_pct ? `, dont ${pct(r.methane_petrole_gaz_pct)} venues du pétrole et du gaz (fuites, dégazage, torchage incomplet).` : ".")
        : ""),
    "",
    `## Les sites émetteurs`,
    "",
    `La carte montre **${r.nb_sites} sites** dont Climate TRACE estime les émissions une à une (${nombre(r.emissions_sites_mt, 1)} Mt CO₂e en ${d}) :`,
    "",
    ...r.types_sites.map((t) => `- ${t.type} : ${t.nombre} (${t.mt >= 0.1 ? `${nombre(t.mt, 1)} Mt CO₂e` : "moins de 0,1 Mt CO₂e"})`),
    "",
    `Les plus émetteurs en ${d} : ${r.sites_en_tete
      .slice(0, 5)
      .map((s) => `${s.nom} (${s.type.toLowerCase()}, ${s.wilaya}, ${nombre(s.t_co2e / 1e6, 2)} Mt)`)
      .join(", ")}.`,
    "",
    `Les gisements de pétrole et de gaz n'apparaissent pas sur la carte : Climate TRACE les estime par grand bassin sédimentaire, avec un seul point au milieu de chaque bassin. Leurs émissions restent comptées dans les totaux.`,
    "",
    `## Fichiers`,
    "",
    `- \`emissions-annuelles\` (principal) : une ligne par année et par indicateur (${r.premiere_annee}–${d}) : total et 10 secteurs en Mt CO₂e, puis le CO₂ et le méthane en millions de tonnes et le protoxyde d'azote en milliers de tonnes.`,
    `- \`emissions-par-sous-secteur\` : détail par activité (routes, logements, cimenteries, décharges…).`,
    `- \`emissions-mensuelles\` : chaque mois depuis janvier ${r.premiere_annee}, au total et par secteur.`,
    `- \`sites-emetteurs\` (GeoJSON) : les ${r.nb_sites} sites, avec leur type, leur wilaya, leurs émissions de ${d} et leur évolution depuis ${r.premiere_annee_sites}.`,
    `- \`sites-emetteurs-par-annee\` : émissions de chaque site de ${r.premiere_annee_sites} à ${d}.`,
    "",
    `## À savoir`,
    "",
    `- Ce sont des **estimations indépendantes**, faites par modèles à partir d'images satellite, de capteurs et de données publiques. Elles ne remplacent pas l'inventaire national que l'Algérie transmet à la Convention-cadre des Nations unies sur les changements climatiques, et peuvent s'en écarter nettement.`,
    `- Les émissions du pétrole et du gaz (surtout le méthane) sont les plus incertaines ; les écarts d'une année sur l'autre reflètent aussi les révisions du modèle.`,
    `- Équivalent CO₂ calculé sur 100 ans (« CO₂e 100 ans »). Les totaux comprennent la navigation et l'aviation internationales rattachées aux ports et aux aéroports algériens, ainsi que les forêts et l'usage des sols (absorptions déduites).`,
    `- Les émissions d'un site sont celles de l'installation elle-même : l'électricité consommée ailleurs n'est pas comptée chez son utilisateur.`,
    "",
    `## Source et licence`,
    "",
    `Climate TRACE, données ${r.version_climate_trace} (climatetrace.org), sous licence Creative Commons Attribution 4.0 (CC BY 4.0). Mise en forme, noms en français et rattachement de chaque site à sa wilaya par data-dz (contours de \`divisions-administratives\`, GeoAlgeria, ODbL).`,
  ].join("\n");

  return {
    titre: {
      fr: "Émissions de gaz à effet de serre de l'Algérie",
      en: "Greenhouse gas emissions of Algeria",
      ar: "انبعاثات الغازات الدفيئة في الجزائر",
    },
    description: {
      fr: resumeFr,
      en: `How much greenhouse gas does Algeria emit, and where from? Independent Climate TRACE estimates, ${r.premiere_annee}–${d}: ${r.total_derniere_annee_mt.toFixed(0)} million tonnes CO₂-equivalent in ${d}, ${(petroleGaz?.part_pct ?? 0).toFixed(1)}% from oil and gas. By sector, by month, and ${r.nb_sites} emitting sites on a map.`,
      ar: `كم تنبعث الجزائر من الغازات الدفيئة ومن أين؟ تقديرات مستقلة من Climate TRACE من ${r.premiere_annee} إلى ${d}: ${r.total_derniere_annee_mt.toFixed(0)} مليون طن مكافئ ثاني أكسيد الكربون في ${d}، منها ${(petroleGaz?.part_pct ?? 0).toFixed(1)}٪ من النفط والغاز. حسب القطاع والشهر، و${r.nb_sites} موقعًا على الخريطة.`,
    },
    readme,
    categorie_slug: "environnement",
    source_slug: "climate-trace",
    licence_code: "CC-BY-4.0",
    licence_details: "Climate TRACE (climatetrace.org), CC BY 4.0. Rattachement aux wilayas : contours GeoAlgeria (ODbL).",
    url_source: "https://climatetrace.org/",
    mots_cles: ["émissions", "gaz à effet de serre", "CO2", "méthane", "climat", "Climate TRACE", "pétrole", "gaz", "centrales", "cimenteries"],
    wilayas: [],
    infos_source: {
      producteur: "Climate TRACE",
      version_climate_trace: r.version_climate_trace,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: d,
      premiere_annee_sites: r.premiere_annee_sites,
      nb_indicateurs: 14,
      nb_sites: r.nb_sites,
      unite: UNITE_CO2E,
      methode: "Estimations indépendantes par modèles et satellites, équivalent CO₂ sur 100 ans",
    },
  };
}

export const resume = (r: RapportEmissions) =>
  `${nombre(r.total_derniere_annee_mt)} Mt CO₂e en ${r.derniere_annee} (${r.premiere_annee}–${r.derniere_annee}), ${r.nb_sites} sites`;

export function controler(r: RapportEmissions) {
  if (r.total_derniere_annee_mt < 150 || r.total_derniere_annee_mt > 900) throw new Error(`${r.total_derniere_annee_mt} Mt CO₂e : total invraisemblable.`);
  if (r.derniere_annee - r.premiere_annee < 8) throw new Error(`Série trop courte (${r.premiere_annee}–${r.derniere_annee}).`);
  if (r.secteurs_derniere_annee.length < 8) throw new Error(`${r.secteurs_derniere_annee.length} secteurs seulement.`);
  const somme = r.secteurs_derniere_annee.reduce((s, x) => s + x.mt, 0);
  if (Math.abs(somme - r.total_derniere_annee_mt) > r.total_derniere_annee_mt * 0.02) throw new Error(`Secteurs (${somme}) ≠ total (${r.total_derniere_annee_mt}).`);
  if (r.nb_sites < 50) throw new Error(`${r.nb_sites} sites seulement.`);
}
