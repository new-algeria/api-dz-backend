// Textes des données « Végétation par wilaya » et « Barrage vert : la verdure de la steppe » à partir de rapport.json
// (fonctions pures, testées dans test/vegetation.test.ts).

export interface RapportVegetation {
  annees: number[];
  premier_mois: string;
  dernier_mois: string;
  nb_wilayas: number;
  annees_pluie: number[];
  isohyetes: [number, number];
  seuil_vert: number;
  ndvi_national: Record<string, number | null>;
  ndvi_zone: Record<string, number | null>;
  pluie_zone: Record<string, number | null>;
  surface_verte_zone: Record<string, number | null>;
  evolution_nationale_pct: number | null;
  evolution_zone_pct: number | null;
  evolution_pluie_zone_pct: number | null;
  periodes_comparees: [[number, number], [number, number]];
  surface_zone_km2: number;
  wilayas_zone: { wilaya: string; surface_km2: number; part_de_la_zone_pct: number }[];
  wilayas_les_plus_vertes: { wilaya: string; ndvi: number | null }[];
  plus_fortes_progressions: { wilaya: string; evolution_pct: number | null }[];
  nb_lignes: Record<string, number>;
}

export const SLUG_VEGETATION = "vegetation-wilayas";
export const SLUG_BARRAGE = "barrage-vert-algerie";

type Format = "json" | "csv" | "geojson";
export interface FichierPublie {
  nom: string;
  formats: Format[];
  principal?: Format;
}

export const FICHIERS: Record<typeof SLUG_VEGETATION | typeof SLUG_BARRAGE, FichierPublie[]> = {
  [SLUG_VEGETATION]: [
    { nom: "vegetation-wilayas", formats: ["json", "csv"], principal: "json" },
    { nom: "vegetation-mensuelle-wilayas", formats: ["json", "csv"] },
    { nom: "vegetation-nationale", formats: ["json", "csv"] },
  ],
  [SLUG_BARRAGE]: [
    { nom: "barrage-vert-annuel", formats: ["json", "csv"], principal: "json" },
    { nom: "barrage-vert-mensuel", formats: ["json", "csv"] },
    { nom: "barrage-vert-wilayas", formats: ["json", "csv"] },
    { nom: "zone-barrage-vert", formats: ["geojson"] },
  ],
};

const nombre = (n: number, decimales = 0) => n.toLocaleString("fr-FR", { maximumFractionDigits: decimales }).replace(/[\u202f\u00a0]/g, " ");
/** « +23,5 % » ou « −4 % ». */
export const variation = (pct: number) => `${pct >= 0 ? "+" : "−"}${nombre(Math.abs(pct), 1)} %`;
/** NDVI avec virgule : « 0,135 ». */
export const ndvi = (valeur: number | null | undefined) => (valeur == null ? "—" : valeur.toLocaleString("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 }));

const periodes = (r: RapportVegetation) => {
  const [[a, b], [c, d]] = r.periodes_comparees;
  return { avant: `${a}–${b}`, apres: `${c}–${d}` };
};

const sourcesReadme = [
  "### Sources et licences",
  "- NDVI : NASA MODIS Terra, produit MOD13C2 collection 6.1 (Didan, K., 2021, https://doi.org/10.5067/MODIS/MOD13C2.061), LAADS DAAC — données de la NASA, sans restriction d'utilisation.",
  "- Pluie : CHIRPS 2.0 (Funk, C. et al., 2015, Scientific Data 2, 150066), Climate Hazards Center, université de Californie à Santa Barbara — domaine public.",
  "- Contours des wilayas : GeoAlgeria (ODbL), via data-dz.",
];

const lecture = [
  "### Lire le NDVI",
  "Le NDVI (indice de végétation par différence normalisée) va de −1 à 1 : moins de 0,1 pour le sable, la roche ou l'eau, 0,1 à 0,2 pour une végétation clairsemée comme la steppe, 0,2 à 0,5 pour les cultures, les maquis et les prairies, au-delà de 0,5 pour les forêts denses et les cultures en pleine croissance.",
];

export function champsVegetation(r: RapportVegetation) {
  const premiere = r.annees[0];
  const derniere = r.annees.at(-1)!;
  const { avant, apres } = periodes(r);
  const vertes = r.wilayas_les_plus_vertes.slice(0, 3).map((w) => w.wilaya).join(", ");
  const evolution = r.evolution_nationale_pct;
  const phraseEvolution =
    evolution == null ? "" : ` Verdure moyenne du pays en ${apres} par rapport à ${avant} : ${variation(evolution)}.`;
  return {
    titre: {
      fr: `Végétation par wilaya (${premiere}–${derniere})`,
      en: `Vegetation by wilaya (${premiere}–${derniere})`,
      ar: `الغطاء النباتي حسب الولاية (${premiere}–${derniere})`,
    },
    description: {
      fr: `Verdure de chacune des 69 wilayas, mois par mois depuis ${r.premier_mois.slice(0, 4)}, mesurée par le satellite MODIS de la NASA (indice NDVI) : moyenne de l'année, mois le plus vert, écart à la normale, surface végétalisée et pluie de l'année. Wilayas les plus vertes en ${derniere} : ${vertes}.${phraseEvolution}`,
      en: `Greenness of each of the 69 wilayas, month by month since ${r.premier_mois.slice(0, 4)}, measured by NASA's MODIS satellite (NDVI): yearly mean, greenest month, departure from normal, vegetated area and yearly rainfall.`,
      ar: `اخضرار كل ولاية من الولايات الـ69، شهرا بشهر منذ ${r.premier_mois.slice(0, 4)}، مقيسا بالقمر الصناعي MODIS التابع لناسا (مؤشر NDVI): المتوسط السنوي، الشهر الأكثر اخضرارا، الفارق عن المعدل، المساحة المغطاة بالنبات والأمطار السنوية.`,
    },
    readme: [
      `## Végétation par wilaya (${premiere}–${derniere})`,
      "",
      "Verdure des 69 wilayas d'après l'indice de végétation NDVI mensuel du satellite Terra (instrument MODIS de la NASA), sur une grille d'environ 5 km.",
      "",
      "| Année | NDVI moyen de l'Algérie |",
      "|---|---|",
      ...r.annees.map((a) => `| ${a} | ${ndvi(r.ndvi_national[String(a)])} |`),
      "",
      `Wilayas les plus vertes en ${derniere} : ${r.wilayas_les_plus_vertes.map((w) => `${w.wilaya} (${ndvi(w.ndvi)})`).join(", ")}.`,
      ...(evolution == null ? [] : [`Verdure moyenne du pays en ${apres} par rapport à ${avant} : ${variation(evolution)}.`]),
      "",
      "### Fichiers",
      `- \`vegetation-wilayas\` (principal) : une ligne par wilaya et par année complète : \`ndvi_moyen\` (moyenne des 12 mois), \`ndvi_pic\` et \`mois_le_plus_vert\`, \`ecart_normale_pct\` (par rapport à la moyenne 2001–2020 de la wilaya), \`surface_vegetalisee_km2\` et \`part_vegetalisee_pct\` (cellules dont le NDVI moyen de l'année atteint ${nombre(r.seuil_vert, 1)}), \`pluie_annuelle_mm\` (CHIRPS), \`part_surface_mesuree_pct\`. Carte des wilayas colorée, avec un sélecteur d'année.`,
      "- `vegetation-mensuelle-wilayas` : NDVI moyen de chaque wilaya, chaque mois (`date` AAAA-MM), y compris les mois de l'année en cours.",
      "- `vegetation-nationale` : totaux de l'Algérie en format long (courbe avec sélecteur d'indicateur).",
      "",
      ...lecture,
      "",
      "### À savoir",
      "- La verdure suit d'abord la pluie : une année sèche fait baisser le NDVI partout. Pour juger d'une évolution, comparer plusieurs années et regarder la colonne `pluie_annuelle_mm`.",
      "- Le Sahara couvre la plus grande partie du pays : le NDVI moyen de l'Algérie est donc bas. Les comparaisons parlantes se font entre années pour une même wilaya.",
      "- Les cellules enneigées ou nuageuses du mois sont écartées ; la moyenne de l'année d'une cellule demande au moins 6 mois valides.",
      "",
      "### Méthode",
      "Le robot télécharge chaque mois le fichier mondial MOD13C2 (0,05°), garde le cadre de l'Algérie, écarte les valeurs de fiabilité « neige » ou « nuages », puis fait la moyenne des cellules de chaque wilaya, pondérée par leur surface.",
      "",
      ...sourcesReadme,
      "",
      "Source : NASA MODIS (MOD13C2) et CHIRPS. Calcul par wilaya par data-dz, licence CC BY 4.0.",
    ].join("\n"),
    categorie_slug: "environnement",
    source_slug: "nasa-modis",
    licence_code: "CC-BY-4.0",
    licence_details:
      "NDVI NASA MODIS MOD13C2 (domaine public de la NASA) ; pluie CHIRPS 2.0 (domaine public) ; contours GeoAlgeria (ODbL). Calcul par wilaya publié par data-dz sous CC BY 4.0 : citer la NASA (Didan, 2021), CHIRPS (Funk et al., 2015) et data-dz.",
    url_source: "https://lpdaac.usgs.gov/products/mod13c2v061/",
    mots_cles: ["végétation", "NDVI", "verdure", "satellite", "MODIS", "NASA", "pluie", "steppe", "wilayas", "الغطاء النباتي", "vegetation"],
    frequence_maj: "mensuelle",
    infos_source: {
      nb_indicateurs: 7,
      premiere_annee_observee: premiere,
      derniere_annee_observee: derniere,
      dernier_mois: r.dernier_mois,
      produit: "MOD13C2 collection 6.1 (NDVI mensuel, 0,05°)",
      seuil_vegetalise: r.seuil_vert,
      evolution_pct: r.evolution_nationale_pct,
      methode: "Moyenne pondérée par la surface des cellules MOD13C2 (fiabilité bonne ou acceptable) dans les contours des 69 wilayas.",
    },
  };
}

export function champsBarrage(r: RapportVegetation) {
  const premiere = r.annees[0];
  const derniere = r.annees.at(-1)!;
  const { avant, apres } = periodes(r);
  const [bas, haut] = r.isohyetes;
  const principales = r.wilayas_zone.slice(0, 5).map((w) => w.wilaya).join(", ");
  const evolution = r.evolution_zone_pct;
  const pluie = r.evolution_pluie_zone_pct;
  const phraseEvolution =
    evolution == null
      ? ""
      : ` Verdure moyenne de la zone en ${apres} par rapport à ${avant} : ${variation(evolution)}${pluie == null ? "" : ` (pluie : ${variation(pluie)})`}.`;
  return {
    titre: {
      fr: `Barrage vert : la verdure de la steppe (${premiere}–${derniere})`,
      en: `Green Dam: greenness of the steppe (${premiere}–${derniere})`,
      ar: `السد الأخضر: اخضرار السهوب (${premiere}–${derniere})`,
    },
    description: {
      fr: `Le Barrage vert, grand projet national lancé dans les années 1970 et relancé en 2023, protège la steppe de l'avancée du désert. Cette donnée suit, mois par mois depuis ${r.premier_mois.slice(0, 4)}, la verdure de sa zone vue par le satellite MODIS de la NASA, avec la pluie de chaque année. Zone retenue : la bande steppique entre ${bas} et ${haut} mm de pluie par an (${nombre(r.surface_zone_km2)} km², surtout ${principales}).${phraseEvolution}`,
      en: `The Green Dam, Algeria's national project launched in the 1970s and relaunched in 2023, protects the steppe from desert encroachment. This dataset tracks, month by month since ${r.premier_mois.slice(0, 4)}, the greenness of its zone seen by NASA's MODIS satellite, with each year's rainfall. Zone used: the steppe belt between ${bas} and ${haut} mm of yearly rainfall.`,
      ar: `السد الأخضر مشروع وطني كبير انطلق في سبعينيات القرن الماضي وأُعيد إطلاقه سنة 2023 لحماية السهوب من زحف الصحراء. تتابع هذه البيانات، شهرا بشهر منذ ${r.premier_mois.slice(0, 4)}، اخضرار منطقته كما يرصده القمر الصناعي MODIS التابع لناسا، مع أمطار كل سنة.`,
    },
    readme: [
      `## Barrage vert : la verdure de la steppe (${premiere}–${derniere})`,
      "",
      "Le Barrage vert est une ceinture de reboisement et de restauration de la steppe qui traverse l'Algérie de la frontière ouest à la frontière est. Lancé dans les années 1970, il a été relancé en 2023. Cette donnée suit la verdure de sa zone d'après le satellite Terra de la NASA.",
      "",
      "| Année | NDVI moyen de la zone | Pluie (mm) |",
      "|---|---|---|",
      ...r.annees.map((a) => `| ${a} | ${ndvi(r.ndvi_zone[String(a)])} | ${r.pluie_zone[String(a)] == null ? "—" : nombre(r.pluie_zone[String(a)]!)} |`),
      "",
      ...(evolution == null
        ? []
        : [`Verdure moyenne de la zone en ${apres} par rapport à ${avant} : ${variation(evolution)}${pluie == null ? "" : ` ; pluie : ${variation(pluie)}`}.`, ""]),
      "### La zone retenue",
      `La liste officielle des communes du Barrage vert n'est pas publiée sous une forme exploitable. La zone suit donc sa définition historique : la bande steppique comprise entre les isohyètes ${bas} et ${haut} mm (pluie annuelle moyenne CHIRPS 1991–2020), au nord du 31e parallèle, sans les îlots de moins de 500 km². Elle couvre ${nombre(r.surface_zone_km2)} km² ; c'est une approximation, plus large que les seules surfaces plantées.`,
      "",
      "| Wilaya | Surface dans la zone (km²) | Part de la zone |",
      "|---|---|---|",
      ...r.wilayas_zone.map((w) => `| ${w.wilaya} | ${nombre(w.surface_km2)} | ${nombre(w.part_de_la_zone_pct, 1)} % |`),
      "",
      "### Fichiers",
      "- `barrage-vert-annuel` (principal) : format long, une ligne par année complète et par indicateur : verdure moyenne (NDVI), surface végétalisée (km²), écart de verdure à la normale 2001–2020 (%), pluie annuelle (mm).",
      "- `barrage-vert-mensuel` : NDVI moyen de la zone, chaque mois (`date` AAAA-MM).",
      `- \`barrage-vert-wilayas\` : part de chaque wilaya dans la zone et verdure de sa partie de la zone (normale 2001–2020 et ${derniere}).`,
      "- `zone-barrage-vert` (GeoJSON) : contour de la zone retenue.",
      "",
      ...lecture,
      "",
      "### À savoir",
      "- La verdure de la steppe dépend d'abord de la pluie : une bonne année de pluie la fait monter, une sécheresse la fait baisser. La pluie de chaque année est donnée à côté pour lire les courbes.",
      "- Avec une grille d'environ 5 km, le satellite voit l'état d'ensemble de la steppe, pas chaque parcelle plantée : cette donnée ne mesure pas, à elle seule, l'effet des plantations.",
      "",
      "### Méthode",
      "Moyenne des cellules MOD13C2 (0,05°) de la zone, pondérée par leur surface, chaque mois ; les valeurs de fiabilité « neige » ou « nuages » sont écartées. Moyenne de l'année d'une cellule avec au moins 6 mois valides.",
      "",
      ...sourcesReadme,
      "",
      "Source : NASA MODIS (MOD13C2) et CHIRPS. Calcul par data-dz, licence CC BY 4.0.",
    ].join("\n"),
    categorie_slug: "environnement",
    source_slug: "nasa-modis",
    licence_code: "CC-BY-4.0",
    licence_details:
      "NDVI NASA MODIS MOD13C2 (domaine public de la NASA) ; pluie CHIRPS 2.0 (domaine public) ; contours GeoAlgeria (ODbL). Calcul publié par data-dz sous CC BY 4.0 : citer la NASA (Didan, 2021), CHIRPS (Funk et al., 2015) et data-dz.",
    url_source: "https://lpdaac.usgs.gov/products/mod13c2v061/",
    mots_cles: ["Barrage vert", "steppe", "reboisement", "désertification", "végétation", "NDVI", "satellite", "NASA", "السد الأخضر", "Green Dam"],
    frequence_maj: "mensuelle",
    infos_source: {
      nb_indicateurs: 4,
      premiere_annee_observee: premiere,
      derniere_annee_observee: derniere,
      dernier_mois: r.dernier_mois,
      produit: "MOD13C2 collection 6.1 (NDVI mensuel, 0,05°) ; CHIRPS 2.0 (pluie annuelle)",
      zone: `Isohyètes ${bas}–${haut} mm (CHIRPS 1991–2020), au nord de 31° N`,
      surface_zone_km2: r.surface_zone_km2,
      evolution_pct: r.evolution_zone_pct,
      methode: "Moyenne pondérée par la surface des cellules MOD13C2 de la zone ; zone tirée de la pluie annuelle moyenne CHIRPS.",
    },
  };
}
