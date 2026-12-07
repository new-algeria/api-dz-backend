// « La terre sous nos pieds » : relief (Copernicus DEM), surfaces brûlées (NASA MODIS MCD64A1) et sols (SoilGrids),
// textes des fiches et contrôles avant publication, calculés à partir des rapports de scripts/terre/*.py.
// Testé par test/terre.test.ts.

import { nombre, type FichierPublie } from "../commun/publication.js";

export const MIGRATION = "20261219000058";
export type Calcul = "relief" | "brulures" | "sols";
export const CALCULS: readonly Calcul[] = ["relief", "brulures", "sols"];

const jsonCsv = (nom: string, principal = false): FichierPublie => ({ nom, formats: ["json", "csv"], ...(principal ? { principal: "json" as const } : {}) });
const liste = (noms: string[]) => (noms.length < 2 ? noms.join("") : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`);
const metres = (n: number) => `${nombre(n)} m`;
const signe = (n: number) => (n < 0 ? `−${nombre(Math.abs(n))}` : nombre(n));
const CONTOURS = "Contours des communes et des wilayas : `divisions-administratives` (GeoAlgeria par Yasser's studio, ODbL).";
const LICENCE_ODBL = "Les noms et contours des communes venant de GeoAlgeria (ODbL), la donnée publiée est sous ODbL 1.0.";

const nettoyer = (lignes: string[]) => lignes.filter((ligne, i, tout) => !(ligne === "" && tout[i - 1] === "")).join("\n");

// --- Relief ---------------------------------------------------------------------------------------------------------

export interface RapportRelief {
  nb_communes: number;
  communes_sans_valeur: number;
  nb_wilayas: number;
  surface_km2: number;
  altitude_moyenne_m: number;
  altitude_mediane_m: number;
  pente_moyenne_deg: number;
  tranches: Record<"moins_200m" | "200_500m" | "500_1000m" | "1000_1500m" | "plus_1500m", number>;
  point_culminant: { altitude_m: number; commune: string; wilaya: string } | null;
  point_le_plus_bas_m: number;
  wilayas_les_plus_hautes: { wilaya: string; altitude_moyenne_m: number }[];
  wilayas_les_plus_basses: { wilaya: string; altitude_moyenne_m: number }[];
  wilayas_les_plus_pentues: { wilaya: string; pente_moyenne_deg: number }[];
  communes_les_plus_hautes: { commune: string; wilaya: string; altitude_moyenne_m: number }[];
  nb_lignes: Record<string, number>;
}

export function champsRelief(r: RapportRelief) {
  const t = r.tranches;
  const sommet = r.point_culminant;
  const readme = nettoyer([
    "# Le relief de l'Algérie, wilaya par wilaya",
    "",
    "À quelle altitude vit ta commune ? Quelle wilaya est la plus montagneuse ? Ces chiffres viennent du modèle numérique d'altitude Copernicus DEM, qui donne l'altitude du sol tous les 90 m environ, mesurée depuis l'espace par les satellites radar TanDEM-X.",
    "",
    `L'Algérie a une altitude moyenne de **${metres(r.altitude_moyenne_m)}** (médiane ${metres(r.altitude_mediane_m)}). ` +
      `${nombre(t["200_500m"] + t["500_1000m"], 1)} % du territoire se situe entre 200 et 1 000 m, ${nombre(t.moins_200m, 1)} % sous 200 m et ${nombre(t["1000_1500m"] + t.plus_1500m, 1)} % au-dessus de 1 000 m.`,
    "",
    sommet
      ? `Le point le plus haut du modèle est à **${metres(sommet.altitude_m)}**, dans la commune de ${sommet.commune} (wilaya de ${sommet.wilaya})` +
        (sommet.wilaya === "Tamanrasset" ? " : c'est le massif de l'Atakor, dans le Hoggar, dont le mont Tahat culmine à 2 908 m selon les cartes topographiques." : ".") +
        ` Le point le plus bas est à ${signe(r.point_le_plus_bas_m)} m, sous le niveau de la mer.`
      : "",
    "",
    "## Les wilayas",
    "",
    `Les plus hautes (altitude moyenne) : ${liste(r.wilayas_les_plus_hautes.map((w) => `${w.wilaya} (${metres(w.altitude_moyenne_m)})`))}.`,
    "",
    `Les plus basses : ${liste(r.wilayas_les_plus_basses.map((w) => `${w.wilaya} (${metres(w.altitude_moyenne_m)})`))}.`,
    "",
    `Les plus accidentées (pente moyenne) : ${liste(r.wilayas_les_plus_pentues.map((w) => `${w.wilaya} (${nombre(w.pente_moyenne_deg, 1)}°)`))}, contre ${nombre(r.pente_moyenne_deg, 1)}° pour l'ensemble du pays.`,
    "",
    `Les communes les plus hautes : ${liste(r.communes_les_plus_hautes.map((c) => `${c.commune} (${c.wilaya}, ${metres(c.altitude_moyenne_m)})`))}.`,
    "",
    "## Fichiers",
    "",
    "- `relief-wilayas` (principal) : une ligne par wilaya : altitude moyenne, médiane, minimale et maximale, pente moyenne en degrés, part du territoire en pente (10° ou plus) et part de chaque tranche d'altitude (moins de 200 m, 200–500, 500–1 000, 1 000–1 500, plus de 1 500 m).",
    `- \`relief-communes\` : les mêmes colonnes pour les ${nombre(r.nb_communes)} communes, avec leur daïra.`,
    "- `relief-national` : surface et part du pays dans chaque tranche d'altitude.",
    "- `points-culminants` (GeoJSON) : le point le plus haut de chaque wilaya, avec sa commune.",
    "",
    "## À savoir",
    "",
    "- Copernicus DEM est un modèle de **surface** : il mesure le dessus des bâtiments et des arbres. À l'échelle d'une commune, l'écart est faible ; pour un point précis, il peut atteindre quelques mètres.",
    "- Chaque cellule fait environ 90 m de côté : les sommets pointus sont un peu arrondis vers le bas, et le point le plus haut d'une wilaya peut différer de quelques dizaines de mètres de l'altitude officielle d'un sommet.",
    "- Les moyennes sont pondérées par la surface ; une wilaya qui s'étend sur une plaine et une montagne a une moyenne entre les deux.",
    "- Pente calculée entre cellules voisines de 90 m : les falaises et ravins plus petits ne sont pas vus.",
    "",
    "## Source et licence",
    "",
    "Copernicus DEM GLO-90 : © DLR e.V. 2010-2014 et © Airbus Defence and Space GmbH 2014-2018, fourni dans le cadre de COPERNICUS par l'Union européenne et l'ESA ; tous droits réservés. Données libres et gratuites, redistribution autorisée avec cette mention.",
    `${CONTOURS} Calcul data-dz. ${LICENCE_ODBL}`,
  ]);
  const plusHaute = r.wilayas_les_plus_hautes[0];
  return {
    titre: { fr: "Le relief de l'Algérie, wilaya par wilaya", en: "Algeria's terrain, wilaya by wilaya", ar: "تضاريس الجزائر، ولاية بولاية" },
    description: {
      fr: `À quelle altitude vit ta commune ? Altitude moyenne, point le plus haut, pentes et tranches d'altitude des 69 wilayas et des ${nombre(r.nb_communes)} communes, d'après le modèle Copernicus DEM (90 m). L'Algérie : ${metres(r.altitude_moyenne_m)} en moyenne, ${plusHaute.wilaya} la plus haute.`,
      en: `How high is your commune? Mean elevation, highest point, slopes and elevation bands for all 69 wilayas and ${r.nb_communes} communes, from the Copernicus DEM (90 m). Algeria: ${r.altitude_moyenne_m} m on average.`,
      ar: `على أي ارتفاع تقع بلديتك؟ متوسط الارتفاع وأعلى نقطة والانحدارات في 69 ولاية و${r.nb_communes} بلدية، حسب نموذج Copernicus DEM (90 م). متوسط ارتفاع الجزائر ${r.altitude_moyenne_m} م.`,
    },
    readme,
    categorie_slug: "environnement",
    source_slug: "copernicus-dem",
    licence_code: "ODbL-1.0",
    licence_details: "Copernicus DEM GLO-90 © DLR e.V. 2010-2014 et © Airbus Defence and Space GmbH 2014-2018, fourni dans le cadre de COPERNICUS par l'UE et l'ESA. Contours : GeoAlgeria (ODbL).",
    url_source: "https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM",
    mots_cles: ["relief", "altitude", "montagnes", "pente", "topographie", "Hoggar", "Atlas", "Copernicus", "communes"],
    wilayas: [],
    infos_source: {
      producteur: "ESA, DLR et Airbus (Copernicus DEM GLO-90)",
      nb_enregistrements: r.nb_communes,
      unite: "m",
      methode: "Moyennes pondérées par la surface des cellules de 90 m dans chaque commune",
    },
  };
}

// --- Surfaces brûlées -----------------------------------------------------------------------------------------------

export interface RapportBrulures {
  premiere_annee: number;
  derniere_annee: number;
  nb_annees: number;
  surface_derniere_annee_ha: number;
  moyenne_annuelle_ha: number;
  annee_max: number;
  surface_annee_max_ha: number;
  surface_totale_ha: number;
  part_ete_pct: number | null;
  mois_le_plus_touche: string;
  wilayas_les_plus_touchees: { wilaya: string; surface_totale_ha: number }[];
  communes_les_plus_touchees: { commune: string; wilaya: string; surface_totale_ha: number }[];
  par_annee: Record<string, number>;
  nb_lignes: Record<string, number>;
}

export function champsBrulures(r: RapportBrulures) {
  const d = r.derniere_annee;
  const p = r.premiere_annee;
  const annees = Object.entries(r.par_annee).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const readme = nettoyer([
    "# Les surfaces brûlées en Algérie, commune par commune",
    "",
    `Chaque été, des incendies touchent les forêts et les maquis du Nord. Vus de l'espace par les satellites Terra et Aqua de la NASA, les sols brûlés permettent de mesurer, mois par mois depuis ${p}, la surface parcourue par le feu dans chaque commune.`,
    "",
    `D'après ces estimations satellite, **${nombre(r.surface_totale_ha)} hectares** ont brûlé en Algérie de ${p} à ${d}, soit ${nombre(r.moyenne_annuelle_ha)} ha par an en moyenne. ` +
      `Les années les plus touchées : ${liste(annees.map(([a, ha]) => `${a} (${nombre(ha)} ha)`))}. En ${d}, ${nombre(r.surface_derniere_annee_ha)} ha ont brûlé.`,
    "",
    r.part_ete_pct !== null ? `Le feu est d'abord estival : ${nombre(r.part_ete_pct, 1)} % des surfaces brûlées le sont de juin à septembre, et ${r.mois_le_plus_touche} est le mois le plus touché.` : "",
    "",
    "## Où",
    "",
    `Les wilayas les plus touchées depuis ${p} : ${liste(r.wilayas_les_plus_touchees.map((w) => `${w.wilaya} (${nombre(w.surface_totale_ha)} ha)`))}.`,
    "",
    `Les communes les plus touchées : ${liste(r.communes_les_plus_touchees.map((c) => `${c.commune} (${c.wilaya}, ${nombre(c.surface_totale_ha)} ha)`))}.`,
    "",
    "Ces totaux additionnent toutes les années : une même parcelle qui brûle plusieurs fois est comptée à chaque fois. Dans les plaines céréalières, une partie des surfaces correspond à des chaumes brûlés après la moisson.",
    "",
    "## Fichiers",
    "",
    `- \`surfaces-brulees-wilayas\` (principal) : une ligne par wilaya et par année (${p}–${d}) : surface brûlée en hectares, part du territoire, mois le plus touché, nombre de communes touchées.`,
    "- `surfaces-brulees-communes` : bilan de chaque commune depuis le début : surface brûlée totale et moyenne par an, années touchées, année la plus touchée, part du territoire brûlée en cumulé (une même parcelle peut brûler plusieurs fois).",
    "- `surfaces-brulees-communes-annuelles` : surface brûlée par commune et par année (seulement les années où la commune a brûlé).",
    "- `surfaces-brulees-mensuelles` : surface brûlée dans tout le pays, mois par mois.",
    "- `surfaces-brulees-nationale` : par année, surface brûlée, surface brûlée de juin à septembre et nombre de communes touchées.",
    "",
    "## À savoir",
    "",
    "- Ce sont des **estimations satellite** (pixels de 500 m, soit 21,5 ha) : les petits feux, de quelques hectares, passent souvent inaperçus, et les surfaces sont arrondies au pixel.",
    "- Le satellite voit tout sol brûlé : forêts et maquis, mais aussi chaumes et broussailles brûlés dans les champs et les steppes. Ce n'est pas la surface de forêt détruite.",
    "- Les chiffres diffèrent de ceux de la Direction générale des forêts (DGF), qui recense les incendies sur le terrain et ne compte que les forêts, maquis et broussailles.",
    "- Un feu est daté du mois où le satellite a vu la brûlure ; la fumée et les nuages peuvent décaler la détection de quelques jours.",
    "",
    "## Source et licence",
    "",
    `NASA, produit MODIS MCD64A1 version 6.1 (Giglio et al., LP DAAC / LAADS DAAC), données de la NASA libres de droits. ${CONTOURS} Calcul data-dz. ${LICENCE_ODBL}`,
  ]);
  return {
    titre: { fr: "Les surfaces brûlées en Algérie, commune par commune", en: "Burned areas in Algeria, commune by commune", ar: "المساحات المحروقة في الجزائر، بلدية ببلدية" },
    description: {
      fr: `Combien d'hectares brûlent chaque année, et où ? ${nombre(r.surface_totale_ha)} ha de ${p} à ${d} d'après les satellites de la NASA, ${nombre(r.surface_annee_max_ha)} ha en ${r.annee_max}. Mois par mois, pour les 69 wilayas et les 1 541 communes.`,
      en: `How many hectares burn each year, and where? ${Math.round(r.surface_totale_ha).toLocaleString("en-US")} ha from ${p} to ${d} according to NASA satellites, ${Math.round(r.surface_annee_max_ha).toLocaleString("en-US")} ha in ${r.annee_max}. Month by month, for all 69 wilayas and 1,541 communes.`,
      ar: `كم هكتارًا يحترق كل سنة وأين؟ ${Math.round(r.surface_totale_ha)} هكتار من ${p} إلى ${d} حسب أقمار ناسا، منها ${Math.round(r.surface_annee_max_ha)} هكتار في ${r.annee_max}. شهرًا بشهر في 69 ولاية و1541 بلدية.`,
    },
    readme,
    categorie_slug: "environnement",
    source_slug: "nasa-modis",
    licence_code: "ODbL-1.0",
    licence_details: "NASA MODIS MCD64A1 v6.1 (domaine public de fait, citation demandée). Contours : GeoAlgeria (ODbL).",
    url_source: "https://ladsweb.modaps.eosdis.nasa.gov/missions-and-measurements/products/MCD64A1",
    mots_cles: ["incendies", "feux de forêt", "surfaces brûlées", "forêts", "Kabylie", "été", "satellite", "MODIS", "NASA", "communes"],
    wilayas: [],
    infos_source: {
      producteur: "NASA (MODIS MCD64A1)",
      premiere_annee_observee: p,
      derniere_annee_observee: d,
      nb_enregistrements: r.surface_totale_ha,
      unite: "ha",
      methode: "Pixels brûlés de 500 m (21,5 ha) rangés par commune, mois par mois",
    },
  };
}

// --- Sols -----------------------------------------------------------------------------------------------------------

export interface RapportSols {
  nb_communes: number;
  communes_sans_valeur: number;
  nb_wilayas: number;
  couverture_pct: number;
  national: {
    ph_eau: number; carbone_organique_g_kg: number; argile_pct: number; sable_pct: number; limon_pct: number;
    azote_g_kg: number; densite_apparente_kg_dm3: number; cec_cmol_kg: number; stock_carbone_t_ha: number; texture: string; texture_en?: string; texture_ar?: string;
  };
  stock_carbone_total_mt: number;
  textures_communes: Record<string, number>;
  wilayas_plus_carbone: { wilaya: string; carbone_organique_g_kg: number }[];
  wilayas_moins_carbone: { wilaya: string; carbone_organique_g_kg: number }[];
  wilayas_ph_le_plus_bas: { wilaya: string; ph_eau: number }[];
  wilayas_ph_le_plus_haut: { wilaya: string; ph_eau: number }[];
  wilayas_plus_argileuses: { wilaya: string; argile_pct: number }[];
  nb_lignes: Record<string, number>;
}

export function champsSols(r: RapportSols) {
  const n = r.national;
  const [texture1, nb1] = Object.entries(r.textures_communes)[0] ?? ["—", 0];
  const readme = nettoyer([
    "# Les sols de l'Algérie, wilaya par wilaya",
    "",
    "Acide ou calcaire, sableux ou argileux, riche ou pauvre en matière organique ? Ces chiffres décrivent la couche de surface du sol (0 à 30 cm), celle que l'on cultive, d'après les cartes mondiales SoilGrids de l'ISRIC.",
    "",
    `En moyenne, le sol algérien a un **pH de ${nombre(n.ph_eau, 1)}** (basique), ${nombre(n.carbone_organique_g_kg, 1)} g de carbone organique par kg, et une texture ${n.texture.toLowerCase()} ` +
      `(${nombre(n.argile_pct, 1)} % d'argile, ${nombre(n.sable_pct, 1)} % de sable, ${nombre(n.limon_pct, 1)} % de limon). ` +
      `Les 30 premiers centimètres stockent environ **${nombre(r.stock_carbone_total_mt)} millions de tonnes de carbone organique** (${nombre(n.stock_carbone_t_ha, 1)} t par hectare en moyenne).`,
    "",
    "## Les wilayas",
    "",
    `Les sols les plus riches en matière organique sont ceux du Tell humide : ${liste(r.wilayas_plus_carbone.map((w) => `${w.wilaya} (${nombre(w.carbone_organique_g_kg, 1)} g/kg)`))}. ` +
      `Les plus pauvres sont au Sahara : ${liste(r.wilayas_moins_carbone.map((w) => `${w.wilaya} (${nombre(w.carbone_organique_g_kg, 1)} g/kg)`))}.`,
    "",
    `Les sols les moins basiques : ${liste(r.wilayas_ph_le_plus_bas.map((w) => `${w.wilaya} (pH ${nombre(w.ph_eau, 1)})`))} ; les plus basiques : ${liste(r.wilayas_ph_le_plus_haut.map((w) => `${w.wilaya} (pH ${nombre(w.ph_eau, 1)})`))}.`,
    "",
    `Les plus argileux : ${liste(r.wilayas_plus_argileuses.map((w) => `${w.wilaya} (${nombre(w.argile_pct, 1)} % d'argile)`))}. La texture la plus fréquente est « ${texture1.toLowerCase()} » (${nombre(nb1 as number)} communes).`,
    "",
    "## Fichiers",
    "",
    "- `sols-wilayas` (principal) : une ligne par wilaya : pH dans l'eau, carbone organique (g/kg), argile, sable et limon (%), azote (g/kg), densité apparente (kg/dm³), capacité d'échange cationique (cmol(c)/kg), stock de carbone organique (t/ha et total en millions de tonnes) et classe de texture (triangle de l'USDA, en français, anglais et arabe).",
    `- \`sols-communes\` : les mêmes propriétés pour les ${nombre(r.nb_communes)} communes, avec leur daïra.`,
    "- `sols-national` : les moyennes de l'Algérie.",
    "",
    "## À savoir",
    "",
    "- SoilGrids **prédit** les propriétés des sols par apprentissage automatique, à partir de profils de sol analysés dans le monde et de cartes du climat, du relief et de la végétation. Les profils sont rares en Algérie, surtout au Sahara : les valeurs sont des estimations, avec une incertitude importante.",
    "- Ce sont des moyennes sur des communes entières, à partir de cellules de 1 km : elles ne remplacent pas une analyse de sol pour une parcelle.",
    `- Les cartes ne donnent pas de valeur sous les villes : ${r.communes_sans_valeur} communes très urbanisées (centre d'Alger surtout) n'ont pas de valeur.`,
    "- Couche 0–30 cm : moyenne des couches 0–5, 5–15 et 15–30 cm pondérée par leur épaisseur.",
    "",
    "## Source et licence",
    "",
    `ISRIC — World Soil Information, SoilGrids 2.0 (Poggio et al., 2021), cartes agrégées à 1 km, sous licence Creative Commons Attribution 4.0 (CC BY 4.0). ${CONTOURS} Calcul data-dz. ${LICENCE_ODBL}`,
  ]);
  return {
    titre: { fr: "Les sols de l'Algérie, wilaya par wilaya", en: "Algeria's soils, wilaya by wilaya", ar: "تربة الجزائر، ولاية بولاية" },
    description: {
      fr: `Acide ou calcaire, sableux ou argileux ? pH, carbone organique, argile, sable, limon, azote et texture de la couche de surface (0–30 cm) des 69 wilayas et des ${nombre(r.nb_communes)} communes, d'après SoilGrids (ISRIC). Estimations par modèle.`,
      en: `Acidic or chalky, sandy or clayey? pH, organic carbon, clay, sand, silt, nitrogen and texture of the topsoil (0–30 cm) for all 69 wilayas and ${r.nb_communes} communes, from SoilGrids (ISRIC). Model estimates.`,
      ar: `حمضية أم كلسية، رملية أم طينية؟ درجة الحموضة والكربون العضوي والطين والرمل والطمي والآزوت وقوام الطبقة السطحية (0–30 سم) في 69 ولاية و${r.nb_communes} بلدية، حسب SoilGrids. تقديرات نموذجية.`,
    },
    readme,
    categorie_slug: "agriculture",
    source_slug: "soilgrids",
    licence_code: "ODbL-1.0",
    licence_details: "ISRIC SoilGrids 2.0 (CC BY 4.0). Contours : GeoAlgeria (ODbL).",
    url_source: "https://soilgrids.org/",
    mots_cles: ["sols", "pédologie", "pH", "carbone organique", "argile", "texture", "agriculture", "SoilGrids", "communes"],
    wilayas: [],
    infos_source: {
      producteur: "ISRIC — World Soil Information (SoilGrids 2.0)",
      nb_enregistrements: r.nb_communes,
      methode: "Moyennes des cellules de 1 km dans chaque commune, couche 0–30 cm",
    },
  };
}

// --- Configurations -------------------------------------------------------------------------------------------------

export const CONFIG = {
  relief: {
    code: "relief",
    slug: "relief-wilayas",
    libelle: "le relief",
    fichiers: [jsonCsv("relief-wilayas", true), jsonCsv("relief-communes"), jsonCsv("relief-national"), { nom: "points-culminants", formats: ["geojson"] }] as FichierPublie[],
    champs: champsRelief,
    resume: (r: RapportRelief) => `Altitude moyenne ${r.altitude_moyenne_m} m, point le plus haut ${r.point_culminant?.altitude_m ?? "—"} m`,
    controler: (r: RapportRelief) => {
      if (r.nb_wilayas !== 69 || r.nb_lignes["relief-wilayas"] !== 69) throw new Error("relief-wilayas : 69 wilayas attendues.");
      if (r.communes_sans_valeur > 5) throw new Error(`${r.communes_sans_valeur} communes sans altitude : tuiles manquantes ?`);
      if (r.altitude_moyenne_m < 300 || r.altitude_moyenne_m > 900) throw new Error(`Altitude moyenne invraisemblable : ${r.altitude_moyenne_m} m.`);
      if (!r.point_culminant || r.point_culminant.altitude_m < 2500 || r.point_culminant.altitude_m > 3100) throw new Error("Point culminant invraisemblable.");
      const total = Object.values(r.tranches).reduce((s, v) => s + v, 0);
      if (Math.abs(total - 100) > 0.5) throw new Error(`Tranches d'altitude : ${total} % au lieu de 100 %.`);
    },
  },
  brulures: {
    code: "surfaces-brulees",
    slug: "surfaces-brulees-algerie",
    libelle: "les surfaces brûlées",
    fichiers: [
      jsonCsv("surfaces-brulees-wilayas", true),
      jsonCsv("surfaces-brulees-communes"),
      jsonCsv("surfaces-brulees-communes-annuelles"),
      jsonCsv("surfaces-brulees-mensuelles"),
      jsonCsv("surfaces-brulees-nationale"),
    ] as FichierPublie[],
    champs: champsBrulures,
    resume: (r: RapportBrulures) => `${nombre(r.surface_derniere_annee_ha)} ha brûlés en ${r.derniere_annee}, ${nombre(r.surface_totale_ha)} ha depuis ${r.premiere_annee}`,
    controler: (r: RapportBrulures) => {
      if (r.nb_annees < 15 || r.premiere_annee !== 2001) throw new Error(`Série incomplète (${r.premiere_annee}–${r.derniere_annee}).`);
      if (r.nb_lignes["surfaces-brulees-wilayas"] !== 69 * r.nb_annees) throw new Error("surfaces-brulees-wilayas : wilayas ou années manquantes.");
      if (r.moyenne_annuelle_ha < 5_000 || r.moyenne_annuelle_ha > 500_000) throw new Error(`Moyenne annuelle invraisemblable : ${r.moyenne_annuelle_ha} ha.`);
      if (r.part_ete_pct === null || r.part_ete_pct < 50) throw new Error("Moins de la moitié des surfaces brûlées en été : lecture des dates à vérifier.");
    },
  },
  sols: {
    code: "sols",
    slug: "sols-wilayas",
    libelle: "les sols",
    fichiers: [jsonCsv("sols-wilayas", true), jsonCsv("sols-communes"), jsonCsv("sols-national")] as FichierPublie[],
    champs: champsSols,
    resume: (r: RapportSols) => `pH moyen ${nombre(r.national.ph_eau, 1)}, ${nombre(r.national.carbone_organique_g_kg, 1)} g/kg de carbone organique`,
    controler: (r: RapportSols) => {
      if (r.nb_wilayas !== 69 || r.nb_lignes["sols-wilayas"] !== 69) throw new Error("sols-wilayas : 69 wilayas attendues.");
      if (r.couverture_pct < 95) throw new Error(`Couverture de ${r.couverture_pct} % seulement.`);
      if (r.communes_sans_valeur > 40) throw new Error(`${r.communes_sans_valeur} communes sans valeur.`);
      if (r.national.ph_eau < 6 || r.national.ph_eau > 9) throw new Error(`pH moyen invraisemblable : ${r.national.ph_eau}.`);
      const total = r.national.argile_pct + r.national.sable_pct + r.national.limon_pct;
      if (Math.abs(total - 100) > 2) throw new Error(`Argile + sable + limon = ${total} %.`);
    },
  },
} as const;
