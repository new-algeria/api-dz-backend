// Textes des quatre données « la Terre vue du ciel » à partir des rapport.json des calculs Python
// (fonctions pures, testées dans test/teledetection.test.ts).
//
//   forets          → forets-wilayas          (Global Forest Change, université du Maryland)
//   occupation-sol  → occupation-sol-wilayas  (ESA WorldCover)
//   neige           → neige-algerie           (NASA MODIS MOD10CM)
//   poussieres      → poussieres-wilayas      (NASA MODIS MOD08_M3)

import type { FichierPublie } from "../commun/publication.js";
import { nombre } from "../commun/publication.js";

export const MIGRATION = "20261215000054";
export type Calcul = "forets" | "occupation-sol" | "neige" | "poussieres";
export const CALCULS: readonly Calcul[] = ["forets", "occupation-sol", "neige", "poussieres"];

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const number = (n: number, d = 0) => n.toLocaleString("en-US", { maximumFractionDigits: d });
/** « +23,5 % » ou « −4 % ». */
export const variation = (pct: number | null | undefined) => (pct == null ? "—" : `${pct >= 0 ? "+" : "−"}${nombre(Math.abs(pct), 1)} %`);
/** AOD avec virgule et 2 décimales : « 0,25 ». */
const aod = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const liste = (noms: string[]) => (noms.length < 2 ? noms.join("") : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`);

const PRECISION_CONTOURS = "Contours des wilayas : donnée `divisions-administratives` de data-dz (GeoAlgeria, ODbL), 69 wilayas.";

// --- Forêts -------------------------------------------------------------------------------------------------------

export interface RapportForets {
  version: string;
  premiere_annee: number;
  derniere_annee: number;
  seuil_couvert_pct: number;
  nb_wilayas: number;
  couvert_2000_ha: number;
  perte_totale_ha: number;
  part_perdue_pct: number;
  gain_2000_2012_ha: number;
  annee_de_plus_forte_perte: number;
  plus_forte_perte_ha: number;
  derniere_perte_ha: number;
  pertes_par_annee: Record<string, number>;
  wilayas_les_plus_boisees: { wilaya: string; couvert_2000_ha: number; part_du_territoire_pct: number }[];
  wilayas_les_plus_touchees: { wilaya: string; perte_ha: number }[];
  nb_lignes: Record<string, number>;
}

export function champsForets(r: RapportForets) {
  const periode = `${r.premiere_annee}–${r.derniere_annee}`;
  const touchees = r.wilayas_les_plus_touchees.slice(0, 3);
  const boisees = r.wilayas_les_plus_boisees.slice(0, 3);
  const readme = `## Forêts : le couvert arboré perdu wilaya par wilaya

En 2000, les arbres de plus de 5 mètres couvraient au moins ${r.seuil_couvert_pct} % du sol sur **${nombre(r.couvert_2000_ha)} hectares** en Algérie. De ${r.premiere_annee} à ${r.derniere_annee}, **${nombre(r.perte_totale_ha)} hectares** de ce couvert ont été perdus, soit ${nombre(r.part_perdue_pct, 1)} %.
L'année la plus lourde est ${r.annee_de_plus_forte_perte} (${nombre(r.plus_forte_perte_ha)} ha), et les wilayas les plus touchées sont ${liste(touchees.map((w) => `${w.wilaya} (${nombre(w.perte_ha)} ha)`))}.
Les wilayas les plus boisées en 2000 : ${liste(boisees.map((w) => `${w.wilaya} (${nombre(w.couvert_2000_ha)} ha, ${nombre(w.part_du_territoire_pct, 1)} % du territoire)`))}.

### Fichiers
- \`forets-wilayas\` (principal) : une ligne par wilaya et par année (${periode}) : perte de couvert arboré de l'année (ha), perte cumulée depuis ${r.premiere_annee}, part du couvert de 2000 perdue, couvert de 2000.
- \`forets-bilan-wilayas\` : une ligne par wilaya : couvert de 2000 et part du territoire, perte totale ${periode}, année de la plus forte perte, gain d'arbres 2000–2012.
- \`forets-nationale\` : pour tout le pays, perte de chaque année, perte cumulée et part perdue.

### Méthode
Grilles Global Forest Change ${r.version} (≈ 30 m) de l'université du Maryland, tirées des images Landsat. Une cellule compte comme « couvert arboré » si les arbres y couvraient au moins ${r.seuil_couvert_pct} % du sol en 2000 (seuil par défaut de Global Forest Watch) ; sa perte est datée de l'année où elle a été détectée. Chaque cellule est rangée dans sa wilaya et pondérée par sa surface réelle. ${PRECISION_CONTOURS}

### À savoir
- **Perte de couvert arboré ne veut pas dire déforestation** : en Algérie, l'essentiel vient des **incendies** (2017, 2021, 2023…), mais aussi des coupes et des maladies. Une forêt brûlée peut repousser : la perte n'est pas forcément définitive.
- Le gain d'arbres n'est publié que pour 2000–2012 : on ne peut donc pas faire un bilan net jusqu'à aujourd'hui.
- La méthode de détection a été améliorée au fil des versions (2011, 2015) : comparer deux années proches est plus sûr que comparer 2001 et ${r.derniere_annee}.
- Le maquis et les forêts claires couvrent souvent moins de ${r.seuil_couvert_pct} % du sol : ils n'entrent pas dans ce chiffre, plus bas que les surfaces forestières officielles de la Direction générale des forêts.

### Source et licence
Hansen, M. C. et al. (2013). *High-Resolution Global Maps of 21st-Century Forest Cover Change*. Science 342, 850–853. Données Global Forest Change ${r.version}, université du Maryland, CC BY 4.0. Calcul par wilaya : data-dz, CC BY 4.0.
`;
  return {
    titre: {
      fr: "Forêts : le couvert arboré perdu par wilaya",
      en: "Forests: tree cover loss by wilaya",
      ar: "الغابات: فقدان الغطاء الشجري حسب الولاية",
    },
    description: {
      fr: `Couvert arboré de 2000 et pertes de couvert arboré chaque année de ${r.premiere_annee} à ${r.derniere_annee} dans les 69 wilayas, d'après les images satellite Landsat (Global Forest Change, université du Maryland). ${nombre(r.perte_totale_ha)} hectares perdus depuis ${r.premiere_annee}, soit ${nombre(r.part_perdue_pct, 1)} % du couvert de 2000, surtout à cause des incendies.`,
      en: `Tree cover in 2000 and tree cover loss each year from ${r.premiere_annee} to ${r.derniere_annee} in all 69 wilayas, from Landsat satellite imagery (Global Forest Change, University of Maryland). ${number(r.perte_totale_ha)} hectares lost since ${r.premiere_annee}, or ${number(r.part_perdue_pct, 1)}% of the 2000 tree cover, mostly due to wildfires.`,
      ar: `الغطاء الشجري سنة 2000 وفقدانه كل سنة من ${r.premiere_annee} إلى ${r.derniere_annee} في الولايات الـ69، حسب صور القمر الصناعي لاندسات (Global Forest Change، جامعة ماريلاند). فُقد ${r.perte_totale_ha} هكتار منذ ${r.premiere_annee}، أي ${r.part_perdue_pct}% من غطاء سنة 2000، بسبب الحرائق أساسًا.`,
    },
    readme,
    categorie_slug: "environnement",
    source_slug: "global-forest-change",
    licence_code: "CC-BY-4.0",
    licence_details: `Hansen et al. (2013), Global Forest Change ${r.version}, université du Maryland — CC BY 4.0 ; calcul par wilaya data-dz`,
    url_source: "https://glad.earthengine.app/view/global-forest-change",
    mots_cles: ["forêts", "couvert arboré", "incendies", "déforestation", "Landsat", "Global Forest Change", "environnement"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_enregistrements: r.perte_totale_ha,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: r.derniere_annee,
      version: r.version,
      seuil_couvert_pct: r.seuil_couvert_pct,
      couvert_2000_ha: r.couvert_2000_ha,
      part_perdue_pct: r.part_perdue_pct,
      methode: `Global Forest Change ${r.version} (≈ 30 m) : couvert ≥ ${r.seuil_couvert_pct} % en 2000 et année de perte, surfaces réelles des cellules additionnées par wilaya.`,
    },
  };
}

// --- Occupation du sol --------------------------------------------------------------------------------------------

type Classement = { wilaya: string; part_pct: number; surface_km2: number }[];
export interface RapportOccupationSol {
  version: string;
  annee: number;
  nb_wilayas: number;
  nb_tuiles: number;
  resolution_lue_m: number;
  surface_totale_km2: number;
  national: Record<string, { surface_km2: number; part_pct: number }>;
  plus_cultivees: Classement;
  plus_boisees: Classement;
  plus_baties: Classement;
  nb_lignes: Record<string, number>;
}

export function champsOccupationSol(r: RapportOccupationSol) {
  const n = (cle: string) => r.national[cle] ?? { surface_km2: 0, part_pct: 0 };
  const vert = n("arbres").part_pct + n("arbustes").part_pct + n("prairies").part_pct + n("cultures").part_pct;
  const premiers = (c: Classement) => liste(c.slice(0, 3).map((w) => `${w.wilaya} (${nombre(w.part_pct, 1)} %)`));
  const readme = `## Occupation du sol par wilaya

D'après la carte ESA WorldCover de ${r.annee}, le **sol nu ou à végétation clairsemée** (désert, regs, ergs, roche) couvre ${nombre(n("sol_nu").part_pct, 1)} % de l'Algérie. Les cultures occupent ${nombre(n("cultures").surface_km2)} km² (${nombre(n("cultures").part_pct, 1)} %), les prairies et steppes ${nombre(n("prairies").surface_km2)} km², le couvert arboré ${nombre(n("arbres").surface_km2)} km² et le bâti ${nombre(n("bati").surface_km2)} km².
Wilayas les plus cultivées : ${premiers(r.plus_cultivees)}. Les plus boisées : ${premiers(r.plus_boisees)}. Les plus bâties : ${premiers(r.plus_baties)}.

### Fichiers
- \`occupation-sol-wilayas\` (principal) : une ligne par wilaya : surface cartographiée, part (%) du couvert arboré, des broussailles et maquis, des prairies et steppes, des cultures, du bâti, du sol nu, de l'eau et des zones humides, et surfaces (km²) des arbres, des cultures et du bâti.
- \`occupation-sol-detail\` : une ligne par wilaya et par classe (surface et part).
- \`occupation-sol-nationale\` : surface et part de chaque classe pour tout le pays (noms en français, anglais et arabe).

### Méthode
ESA WorldCover ${r.version} (${r.annee}) classe chaque parcelle de 10 m × 10 m du globe en 11 types, à partir des satellites Sentinel-1 et Sentinel-2. Les ${r.nb_tuiles} tuiles qui couvrent l'Algérie sont lues à environ ${r.resolution_lue_m} m (aperçus intégrés aux fichiers), ce qui ne change pas les parts à l'échelle d'une wilaya. Chaque cellule est rangée dans sa wilaya et pondérée par sa surface réelle. ${PRECISION_CONTOURS}

### À savoir
- C'est une **photographie de ${r.annee}**, pas une série : ESA déconseille de comparer sa carte 2020 (v100) et sa carte 2021 (v200), faites avec des méthodes différentes. Une nouvelle version sera reprise automatiquement.
- La carte est juste à environ 77 % au niveau mondial. Les confusions les plus fréquentes en Algérie : steppe clairsemée ↔ sol nu, maquis ↔ forêt claire, jachère ↔ prairie.
- « Cultures » = terres cultivées au moment des images (céréales, maraîchage…) ; les vergers et les palmeraies peuvent être classés en couvert arboré.
- La surface cartographiée suit les contours GeoAlgeria (≈ ${nombre(r.surface_totale_km2)} km² au total), un peu différente de la superficie officielle du pays.
- Les ${nombre(vert, 1)} % « verts » (arbres, maquis, prairies, cultures) se concentrent au nord des Hauts Plateaux.

### Source et licence
© ESA WorldCover project ${r.annee} / Contient des données Copernicus Sentinel modifiées (${r.annee}) traitées par le consortium ESA WorldCover. Zanaga, D. et al. (2022). *ESA WorldCover 10 m 2021 v200*. doi:10.5281/zenodo.7254221. Licence CC BY 4.0. Calcul par wilaya : data-dz, CC BY 4.0.
`;
  return {
    titre: {
      fr: "Occupation du sol par wilaya : cultures, forêts, bâti, désert",
      en: "Land cover by wilaya: cropland, forests, built-up, desert",
      ar: "استخدام الأراضي حسب الولاية: زراعة، غابات، مبانٍ، صحراء",
    },
    description: {
      fr: `Part des cultures, des forêts, du maquis, des steppes, du bâti, du sol nu, de l'eau et des zones humides dans chacune des 69 wilayas, d'après la carte satellite ESA WorldCover ${r.annee} (Sentinel-1 et Sentinel-2, 10 m). En Algérie, les cultures couvrent ${nombre(n("cultures").surface_km2)} km² et le bâti ${nombre(n("bati").surface_km2)} km².`,
      en: `Share of cropland, tree cover, shrubland, grassland, built-up areas, bare land, water and wetlands in each of the 69 wilayas, from the ESA WorldCover ${r.annee} satellite map (Sentinel-1 and Sentinel-2, 10 m). In Algeria, cropland covers ${number(n("cultures").surface_km2)} km² and built-up areas ${number(n("bati").surface_km2)} km².`,
      ar: `نسبة الأراضي الزراعية والغابات والشجيرات والسهوب والمناطق المبنية والأراضي الجرداء والمياه والأراضي الرطبة في كل ولاية من الولايات الـ69، حسب خريطة ESA WorldCover ${r.annee} (القمران Sentinel-1 وSentinel-2، دقة 10 أمتار).`,
    },
    readme,
    categorie_slug: "environnement",
    source_slug: "esa-worldcover",
    licence_code: "CC-BY-4.0",
    licence_details: `© ESA WorldCover project ${r.annee} / Contient des données Copernicus Sentinel modifiées, traitées par le consortium ESA WorldCover — CC BY 4.0 ; calcul par wilaya data-dz`,
    url_source: "https://esa-worldcover.org/",
    mots_cles: ["occupation du sol", "cultures", "forêts", "bâti", "désert", "steppe", "Sentinel", "WorldCover", "ESA"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_enregistrements: r.nb_wilayas,
      annee_carte: r.annee,
      version: r.version,
      resolution_lue_m: r.resolution_lue_m,
      methode: `ESA WorldCover ${r.version} (${r.annee}), lue à ≈ ${r.resolution_lue_m} m, surfaces réelles des cellules additionnées par wilaya et par classe.`,
    },
  };
}

// --- Neige --------------------------------------------------------------------------------------------------------

export interface RapportNeige {
  premier_mois: string;
  dernier_mois: string;
  hivers: number[];
  nb_wilayas: number;
  nb_wilayas_enneigees: number;
  normale: [number, number];
  neige_cumulee_normale_km2_mois: number;
  surface_max_par_hiver: Record<string, number>;
  neige_cumulee_par_hiver: Record<string, number>;
  hiver_le_plus_enneige: number;
  hiver_le_moins_enneige: number;
  dernier_hiver: number;
  ecart_dernier_hiver_pct: number | null;
  mois_record: { mois: string; surface_km2: number };
  wilayas_les_plus_enneigees: { wilaya: string; neige_cumulee_normale_km2_mois: number }[];
  nb_lignes: Record<string, number>;
}

const hiver = (h: number) => `${h - 1}-${h}`;
const moisNom = (cle: string) => `${MOIS[Number(cle.slice(5, 7)) - 1]} ${cle.slice(0, 4)}`;

export function champsNeige(r: RapportNeige) {
  const premier = r.hivers[0];
  const dernier = r.dernier_hiver;
  const [n0, n1] = r.normale;
  const readme = `## La neige sur les montagnes de l'Algérie

Vue par le satellite Terra de la NASA, la neige touche en moyenne **${r.nb_wilayas_enneigees} wilayas** chaque hiver (${n0}–${n1}). Les plus enneigées : ${liste(r.wilayas_les_plus_enneigees.slice(0, 4).map((w) => w.wilaya))}.
L'hiver le plus enneigé depuis ${premier} est ${hiver(r.hiver_le_plus_enneige)}, le moins enneigé ${hiver(r.hiver_le_moins_enneige)}. Le mois record est ${moisNom(r.mois_record.mois)}, avec ${nombre(r.mois_record.surface_km2)} km² enneigés en moyenne sur le mois.
L'hiver ${hiver(dernier)} se situe à ${variation(r.ecart_dernier_hiver_pct)} de la normale ${n0}–${n1} (neige cumulée).

### Fichiers
- \`neige-wilayas\` (principal) : une ligne par wilaya et par hiver (${hiver(premier)} → ${hiver(dernier)}) : surface enneigée du mois le plus enneigé (km² et part de la wilaya), neige cumulée de l'hiver, mois le plus enneigé, écart à la normale ${n0}–${n1} (wilayas où il neige vraiment).
- \`neige-mensuelle\` : surface enneigée de tout le pays, chaque mois depuis ${moisNom(r.premier_mois)}.
- \`neige-mensuelle-wilayas\` : surface enneigée de chaque wilaya, d'octobre à mai.
- \`neige-nationale\` : par hiver, surface maximale, neige cumulée et écart à la normale.

### Méthode
Produit MODIS MOD10CM (collection 6.1) de la NASA, diffusé par le NSIDC : pour chaque cellule de 0,05° (≈ 5 km), part du sol vue enneigée les jours sans nuages du mois. Surface enneigée d'une wilaya = somme des surfaces des cellules × leur part enneigée. Hiver « ${hiver(dernier)} » = d'octobre ${dernier - 1} à mai ${dernier} ; **neige cumulée** = somme des surfaces enneigées des 8 mois (km² × mois), qui tient compte de l'étendue et de la durée. ${PRECISION_CONTOURS}

### À savoir
- Ce sont des **moyennes mensuelles vues du ciel** : une chute de neige qui fond en deux jours pèse peu, et une neige cachée par les nuages tout le mois n'est pas vue.
- Une cellule de 5 km mélange sommets et vallées : les surfaces sont des ordres de grandeur, pas l'épaisseur ni la quantité d'eau de la neige.
- La neige du Hoggar et du Tassili, rare et brève, est presque toujours invisible à cette échelle.

### Source et licence
Hall, D. K. et Riggs, G. A. (2021). *MODIS/Terra Snow Cover Monthly L3 Global 0.05Deg CMG, Version 61*. NASA National Snow and Ice Data Center DAAC. doi:10.5067/MODIS/MOD10CM.061. Données de la NASA, sans restriction de réutilisation. Calcul par wilaya : data-dz, CC BY 4.0.
`;
  return {
    titre: {
      fr: "La neige sur les montagnes de l'Algérie, hiver par hiver",
      en: "Snow on Algeria's mountains, winter by winter",
      ar: "الثلوج على جبال الجزائر، شتاءً بعد شتاء",
    },
    description: {
      fr: `Surface enneigée de chaque wilaya, chaque mois depuis ${moisNom(r.premier_mois)}, vue par le satellite Terra de la NASA (MODIS) : Djurdjura, Aurès, Atlas tellien et saharien. Hiver le plus enneigé : ${hiver(r.hiver_le_plus_enneige)} ; dernier hiver (${hiver(dernier)}) : ${variation(r.ecart_dernier_hiver_pct)} par rapport à la normale ${n0}–${n1}.`,
      en: `Snow-covered area in each wilaya, every month since ${MONTHS[Number(r.premier_mois.slice(5, 7)) - 1]} ${r.premier_mois.slice(0, 4)}, seen by NASA's Terra satellite (MODIS): Djurdjura, Aurès, Tell and Saharan Atlas. Snowiest winter: ${hiver(r.hiver_le_plus_enneige)}.`,
      ar: `المساحة المغطاة بالثلوج في كل ولاية، كل شهر منذ ${r.premier_mois.slice(0, 4)}، كما يراها القمر الصناعي Terra التابع لناسا (MODIS): جرجرة، الأوراس، الأطلس التلي والصحراوي. أكثر الشتاءات ثلجًا: ${hiver(r.hiver_le_plus_enneige)}.`,
    },
    readme,
    categorie_slug: "environnement",
    source_slug: "nasa-modis",
    licence_code: "CC-BY-4.0",
    licence_details: "NASA, MODIS MOD10CM collection 6.1 (NSIDC), données sans restriction ; calcul par wilaya data-dz sous CC BY 4.0",
    url_source: "https://nsidc.org/data/mod10cm/versions/61",
    mots_cles: ["neige", "montagnes", "Djurdjura", "Aurès", "hiver", "climat", "MODIS", "NASA", "satellite"],
    frequence_maj: "mensuelle",
    infos_source: {
      nb_indicateurs: 4,
      premiere_annee_observee: premier,
      derniere_annee_observee: dernier,
      dernier_mois: r.dernier_mois,
      produit: "MOD10CM collection 6.1 (couverture neigeuse mensuelle, 0,05°)",
      nb_wilayas_enneigees: r.nb_wilayas_enneigees,
      methode: "Somme par wilaya des surfaces des cellules MOD10CM × leur part enneigée ; hiver d'octobre à mai.",
    },
  };
}

// --- Poussières ---------------------------------------------------------------------------------------------------

export interface RapportPoussieres {
  premier_mois: string;
  dernier_mois: string;
  annees: number[];
  nb_wilayas: number;
  normale: [number, number];
  aod_normale_nationale: number;
  aod_nationale: Record<string, number>;
  derniere_annee: number;
  ecart_derniere_annee_pct: number | null;
  annee_la_plus_chargee: number;
  annee_la_plus_claire: number;
  mois_le_plus_charge: { mois: number; aod: number };
  mois_le_plus_clair: { mois: number; aod: number };
  mois_record: { mois: string; aod: number };
  wilayas_les_plus_chargees: { wilaya: string; aod_normale: number }[];
  wilayas_les_plus_claires: { wilaya: string; aod_normale: number }[];
  nb_lignes: Record<string, number>;
}

export function champsPoussieres(r: RapportPoussieres) {
  const [n0, n1] = r.normale;
  const premiere = r.annees[0];
  const chargees = r.wilayas_les_plus_chargees.slice(0, 3);
  const readme = `## Poussières et aérosols dans le ciel de chaque wilaya

L'**épaisseur optique des aérosols** (AOD) dit à quel point l'air est chargé de particules entre le sol et l'espace : 0,1 pour un ciel très clair, 0,5 et plus pour un ciel laiteux, au-delà de 1 pendant un vent de sable. En Algérie, ces particules sont surtout des **poussières du Sahara**.
En moyenne (${n0}–${n1}), l'AOD vaut ${aod(r.aod_normale_nationale)} sur le pays. Le ciel est le plus chargé en ${MOIS[r.mois_le_plus_charge.mois - 1]} (${aod(r.mois_le_plus_charge.aod)}) et le plus clair en ${MOIS[r.mois_le_plus_clair.mois - 1]} (${aod(r.mois_le_plus_clair.aod)}). Les wilayas au ciel le plus chargé : ${liste(chargees.map((w) => `${w.wilaya} (${aod(w.aod_normale)})`))}.
Année la plus poussiéreuse depuis ${premiere} : ${r.annee_la_plus_chargee} ; la plus claire : ${r.annee_la_plus_claire}. En ${r.derniere_annee}, l'AOD est à ${variation(r.ecart_derniere_annee_pct)} de la normale.

### Fichiers
- \`poussieres-wilayas\` (principal) : une ligne par wilaya et par année complète (${premiere} → ${r.derniere_annee}) : AOD moyenne, AOD du mois le plus chargé et ce mois, nombre de mois au ciel nettement chargé (AOD ≥ 0,4), écart à la normale ${n0}–${n1}.
- \`poussieres-mensuelle-wilayas\` : AOD de chaque wilaya, chaque mois depuis ${moisNom(r.premier_mois)}.
- \`poussieres-nationale\` : par année, AOD du pays, écart à la normale et exposant d'Ångström (plus il est petit, plus les particules sont grosses : signe des poussières).
- \`poussieres-saisons\` : AOD moyenne de chaque mois de l'année (${n0}–${n1}), pour voir la saison des vents de sable.

### Méthode
Produit MODIS MOD08_M3 (collection 6.1) du satellite Terra de la NASA : AOD à 550 nm, algorithmes Dark Target et Deep Blue combinés (Deep Blue voit les aérosols au-dessus des déserts brillants), moyenne mensuelle sur une grille de 1° (≈ 100 km). Seul le cadre de l'Algérie est demandé au serveur OPeNDAP du LAADS DAAC. Chaque cellule de 1° est répartie sur une grille de 0,05° pour peser chaque wilaya selon la surface réellement couverte. ${PRECISION_CONTOURS}

### À savoir
- L'AOD mesure **toute la colonne d'air**, vue d'en haut, les jours sans nuages : ce n'est **pas la qualité de l'air respiré au sol** (PM10, PM2,5), même si les deux vont souvent ensemble pendant un vent de sable. Les particules au sol sont estimées par d'autres sources, comme les réanalyses CAMS de Copernicus.
- Une cellule de 100 km dépasse souvent les petites wilayas du littoral : leurs valeurs mêlent la côte, la mer et l'arrière-pays.
- Fumées d'incendies et pollution urbaine comptent aussi dans l'AOD, mais pèsent peu face aux poussières, sauf l'été dans le Nord.

### Source et licence
Platnick, S. et al. (2017). *MODIS Atmosphere L3 Monthly Product* (MOD08_M3), collection 6.1. NASA MODIS Adaptive Processing System, Goddard Space Flight Center. doi:10.5067/MODIS/MOD08_M3.061. Données de la NASA, sans restriction de réutilisation. Calcul par wilaya : data-dz, CC BY 4.0.
`;
  return {
    titre: {
      fr: "Poussières du Sahara : le ciel de chaque wilaya, mois par mois",
      en: "Saharan dust: the sky over each wilaya, month by month",
      ar: "غبار الصحراء: سماء كل ولاية، شهرًا بشهر",
    },
    description: {
      fr: `Épaisseur optique des aérosols (surtout des poussières du Sahara) au-dessus de chacune des 69 wilayas, chaque mois depuis ${moisNom(r.premier_mois)}, vue par le satellite Terra de la NASA (MODIS). Ciel le plus chargé en ${MOIS[r.mois_le_plus_charge.mois - 1]}, le plus clair en ${MOIS[r.mois_le_plus_clair.mois - 1]} ; année la plus poussiéreuse : ${r.annee_la_plus_chargee}.`,
      en: `Aerosol optical depth (mostly Saharan dust) over each of the 69 wilayas, every month since ${r.premier_mois.slice(0, 4)}, seen by NASA's Terra satellite (MODIS). Dustiest month: ${MONTHS[r.mois_le_plus_charge.mois - 1]}; clearest: ${MONTHS[r.mois_le_plus_clair.mois - 1]}; dustiest year: ${r.annee_la_plus_chargee}.`,
      ar: `السُّمك البصري للهباء الجوي (غبار الصحراء أساسًا) فوق كل ولاية من الولايات الـ69، كل شهر منذ ${r.premier_mois.slice(0, 4)}، كما يراه القمر الصناعي Terra التابع لناسا (MODIS). أكثر السنوات غبارًا: ${r.annee_la_plus_chargee}.`,
    },
    readme,
    categorie_slug: "environnement",
    source_slug: "nasa-modis",
    licence_code: "CC-BY-4.0",
    licence_details: "NASA, MODIS MOD08_M3 collection 6.1 (LAADS DAAC), données sans restriction ; calcul par wilaya data-dz sous CC BY 4.0",
    url_source: "https://ladsweb.modaps.eosdis.nasa.gov/missions-and-measurements/products/MOD08_M3",
    mots_cles: ["poussières", "vents de sable", "aérosols", "Sahara", "qualité de l'air", "climat", "MODIS", "NASA", "satellite"],
    frequence_maj: "mensuelle",
    infos_source: {
      nb_indicateurs: 4,
      premiere_annee_observee: premiere,
      derniere_annee_observee: r.derniere_annee,
      dernier_mois: r.dernier_mois,
      produit: "MOD08_M3 collection 6.1 (AOD 550 nm Dark Target + Deep Blue, mensuelle, 1°)",
      aod_normale_nationale: r.aod_normale_nationale,
      methode: "Moyenne pondérée par la surface (cellules de 1° réparties sur une grille de 0,05°) dans les contours des 69 wilayas.",
    },
  };
}

// --- Configuration de la publication ------------------------------------------------------------------------------

const jsonCsv = (nom: string, principal = false): FichierPublie => ({ nom, formats: ["json", "csv"], ...(principal ? { principal: "json" as const } : {}) });

export const CONFIG = {
  forets: {
    code: "forets",
    slug: "forets-wilayas",
    libelle: "les forêts",
    fichiers: [jsonCsv("forets-wilayas", true), jsonCsv("forets-bilan-wilayas"), jsonCsv("forets-nationale")],
    champs: champsForets,
    resume: (r: RapportForets) => `${r.version} : ${nombre(r.perte_totale_ha)} ha de couvert arboré perdus de ${r.premiere_annee} à ${r.derniere_annee} (${nombre(r.part_perdue_pct, 1)} %)`,
    controler: (r: RapportForets) => {
      const annees = r.derniere_annee - r.premiere_annee + 1;
      if (r.nb_wilayas !== 69 || r.nb_lignes["forets-wilayas"] !== 69 * annees) throw new Error("forets-wilayas : wilayas ou années manquantes.");
      if (r.couvert_2000_ha < 500_000 || r.couvert_2000_ha > 5_000_000) throw new Error(`Couvert arboré de 2000 invraisemblable : ${r.couvert_2000_ha} ha.`);
      if (r.perte_totale_ha <= 0 || r.perte_totale_ha >= r.couvert_2000_ha) throw new Error(`Perte totale invraisemblable : ${r.perte_totale_ha} ha.`);
    },
  },
  "occupation-sol": {
    code: "occupation-sol",
    slug: "occupation-sol-wilayas",
    libelle: "l'occupation du sol",
    fichiers: [jsonCsv("occupation-sol-wilayas", true), jsonCsv("occupation-sol-detail"), jsonCsv("occupation-sol-nationale")],
    champs: champsOccupationSol,
    resume: (r: RapportOccupationSol) => `WorldCover ${r.version} (${r.annee}) : 69 wilayas, ${nombre(r.national.cultures?.surface_km2 ?? 0)} km² de cultures, ${nombre(r.national.bati?.surface_km2 ?? 0)} km² de bâti`,
    controler: (r: RapportOccupationSol) => {
      if (r.nb_wilayas !== 69 || r.nb_lignes["occupation-sol-wilayas"] !== 69) throw new Error("occupation-sol-wilayas : 69 wilayas attendues.");
      const total = Object.values(r.national).reduce((s, c) => s + c.part_pct, 0);
      if (Math.abs(total - 100) > 0.1) throw new Error(`Parts nationales : ${total} % au lieu de 100 %.`);
      if ((r.national.sol_nu?.part_pct ?? 0) < 70) throw new Error("Part du sol nu invraisemblable (moins de 70 %).");
    },
  },
  neige: {
    code: "neige",
    slug: "neige-algerie",
    libelle: "la neige",
    fichiers: [jsonCsv("neige-wilayas", true), jsonCsv("neige-mensuelle"), jsonCsv("neige-mensuelle-wilayas"), jsonCsv("neige-nationale")],
    champs: champsNeige,
    resume: (r: RapportNeige) => `MOD10CM jusqu'à ${r.dernier_mois} : ${r.hivers.length} hivers, ${r.nb_wilayas_enneigees} wilayas enneigées en moyenne`,
    controler: (r: RapportNeige) => {
      if (r.nb_wilayas !== 69 || r.nb_lignes["neige-wilayas"] !== 69 * r.hivers.length) throw new Error("neige-wilayas : wilayas ou hivers manquants.");
      if (r.nb_wilayas_enneigees < 5 || r.nb_wilayas_enneigees > 50) throw new Error(`Nombre de wilayas enneigées invraisemblable : ${r.nb_wilayas_enneigees}.`);
    },
  },
  poussieres: {
    code: "poussieres",
    slug: "poussieres-wilayas",
    libelle: "les poussières",
    fichiers: [jsonCsv("poussieres-wilayas", true), jsonCsv("poussieres-mensuelle-wilayas"), jsonCsv("poussieres-nationale"), jsonCsv("poussieres-saisons")],
    champs: champsPoussieres,
    resume: (r: RapportPoussieres) => `MOD08_M3 jusqu'à ${r.dernier_mois} : AOD normale ${aod(r.aod_normale_nationale)}, ${r.derniere_annee} à ${variation(r.ecart_derniere_annee_pct)}`,
    controler: (r: RapportPoussieres) => {
      if (r.nb_wilayas !== 69 || r.nb_lignes["poussieres-wilayas"] !== 69 * r.annees.length) throw new Error("poussieres-wilayas : wilayas ou années manquantes.");
      if (r.aod_normale_nationale < 0.05 || r.aod_normale_nationale > 1) throw new Error(`AOD normale invraisemblable : ${r.aod_normale_nationale}.`);
    },
  },
} as const;
