// Textes des deux données (titre, description, readme, champs) à partir des sorties de calculer.py.
// Fonctions pures, testées dans test/energies-renouvelables.test.ts.

export type Atlas = "solaire" | "eolien";

export interface RapportSolaire {
  nb_wilayas: number;
  national: Record<string, number>;
  part_au_dessus_1800_kwh_pct: number;
  premiere_wilaya: { code_wilaya: string; wilaya: string; production_pv_kwh_kwc_an: number };
  derniere_wilaya: { code_wilaya: string; wilaya: string; production_pv_kwh_kwc_an: number };
  mois_max: number;
  mois_min: number;
  nb_lignes: Record<string, number>;
}

export interface RapportEolien {
  nb_wilayas: number;
  national: Record<string, number>;
  surface_au_dessus_7ms_km2: number;
  part_au_dessus_7ms_pct: number;
  premiere_wilaya: { code_wilaya: string; wilaya: string; vitesse_vent_100m_ms: number };
  derniere_wilaya: { code_wilaya: string; wilaya: string; vitesse_vent_100m_ms: number };
  nb_lignes: Record<string, number>;
}

export const CONFIG = {
  solaire: {
    code: "solaire",
    slug: "potentiel-solaire-wilayas",
    principal: "potentiel-solaire-wilayas",
    fichiers: ["potentiel-solaire-wilayas", "production-solaire-mensuelle", "production-solaire-mensuelle-wilayas"],
  },
  eolien: {
    code: "eolien",
    slug: "potentiel-eolien-wilayas",
    principal: "potentiel-eolien-wilayas",
    fichiers: ["potentiel-eolien-wilayas", "repartition-vitesse-vent"],
  },
} as const;

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const nombre = (n: number, decimales = 0) =>
  n.toLocaleString("fr-FR", { maximumFractionDigits: decimales }).replace(/ /g, " ");
const number = (n: number, decimales = 0) => n.toLocaleString("en-US", { maximumFractionDigits: decimales });
/** Une décimale toujours affichée (« 7,0 m/s », pas « 7 m/s »). */
export const virgule1 = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const point1 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** « de Sétif », « d'Adrar », « d'In Salah » : élision devant une voyelle. */
export const deWilaya = (nom: string) => (/^[aeiouyàâéèêîïôûAEIOUYÀÂÉÈÊÎÏÔÛ]/.test(nom) ? `d'${nom}` : `de ${nom}`);

export function champsSolaire(r: RapportSolaire) {
  const pv = r.national.production_pv_kwh_kwc_an;
  const ghi = r.national.rayonnement_global_kwh_m2_an;
  const tete = r.premiere_wilaya;
  const fin = r.derniere_wilaya;
  return {
    titre: {
      fr: "Potentiel solaire par wilaya",
      en: "Solar potential by wilaya",
      ar: "الإمكانات الشمسية حسب الولاية",
    },
    description: {
      fr: `Production photovoltaïque attendue, rayonnement solaire, température et inclinaison optimale des panneaux pour chacune des 69 wilayas, moyennes de long terme 1994–2018 du Global Solar Atlas (Banque mondiale, Solargis, CC BY 4.0). En Algérie, 1 kWc de panneaux bien orientés produit en moyenne ${nombre(pv)} kWh par an, et ${nombre(r.part_au_dessus_1800_kwh_pct, 1)} % du territoire dépasse 1 800 kWh. La wilaya ${deWilaya(tete.wilaya)} arrive en tête avec ${nombre(tete.production_pv_kwh_kwc_an)} kWh par kWc et par an.`,
      en: `Expected photovoltaic output, solar irradiation, temperature and optimal panel tilt for each of the 69 wilayas, long-term averages 1994–2018 from the Global Solar Atlas (World Bank, Solargis, CC BY 4.0). In Algeria, 1 kWp of well-oriented panels produces ${number(pv)} kWh per year on average, and ${number(r.part_au_dessus_1800_kwh_pct, 1)}% of the territory exceeds 1,800 kWh. ${tete.wilaya} ranks first with ${number(tete.production_pv_kwh_kwc_an)} kWh per kWp per year.`,
      ar: `الإنتاج الكهروضوئي المتوقع والإشعاع الشمسي ودرجة الحرارة والميل الأمثل للألواح في كل ولاية من الولايات الـ69، متوسطات طويلة المدى 1994–2018 من الأطلس الشمسي العالمي (البنك الدولي، Solargis، CC BY 4.0). في الجزائر، ينتج 1 كيلوواط ذروة من الألواح في المتوسط ${pv} كيلوواط ساعي في السنة.`,
    },
    readme: [
      "## Potentiel solaire par wilaya",
      "",
      "Moyennes de long terme (1994–2018) du Global Solar Atlas 2.0 pour chacune des 69 wilayas : ce que produirait une centrale photovoltaïque au sol, et le rayonnement solaire qui la rend possible.",
      "",
      "| Indicateur (moyenne nationale) | Valeur |",
      "|---|---|",
      `| Production photovoltaïque | ${nombre(pv)} kWh par kWc et par an (≈ ${nombre(pv / 365, 1)} kWh par jour) |`,
      `| Rayonnement global horizontal (GHI) | ${nombre(ghi)} kWh/m² par an |`,
      `| Rayonnement direct normal (DNI) | ${nombre(r.national.rayonnement_direct_kwh_m2_an)} kWh/m² par an |`,
      `| Température moyenne de l'air | ${nombre(r.national.temperature_moyenne_c, 1)} °C |`,
      `| Part du territoire au-dessus de 1 800 kWh/kWc | ${nombre(r.part_au_dessus_1800_kwh_pct, 1)} % |`,
      "",
      `En tête : ${tete.wilaya} (${nombre(tete.production_pv_kwh_kwc_an)} kWh/kWc). Wilaya la moins ensoleillée : ${fin.wilaya} (${nombre(fin.production_pv_kwh_kwc_an)} kWh/kWc), un niveau qui reste élevé. Mois le plus productif : ${MOIS[r.mois_max - 1]} ; le moins productif : ${MOIS[r.mois_min - 1]}.`,
      "",
      "### Fichiers",
      "- `potentiel-solaire-wilayas` (principal) : une ligne par wilaya : `production_pv_kwh_kwc_an` (et par jour), rayonnements global (`GHI`), direct (`DNI`), diffus (`DIF`) et sur un plan incliné à l'angle optimal (`GTI`), `temperature_moyenne_c`, `inclinaison_optimale_deg`, `part_au_dessus_1800_kwh_pct`. Carte des wilayas colorée sur la fiche.",
      "- `production-solaire-mensuelle` : production photovoltaïque de chaque mois (kWh par kWc), moyenne nationale et wilayas minimale et maximale.",
      "- `production-solaire-mensuelle-wilayas` : production de chaque mois, par wilaya.",
      "",
      "### À savoir",
      "- « kWc » (kilowatt-crête) : puissance d'un panneau dans des conditions standard. La production en kWh par kWc et par an équivaut au nombre d'heures de fonctionnement à pleine puissance.",
      "- Production calculée par Solargis pour une centrale au sol, panneaux en silicium cristallin fixes à l'inclinaison optimale, pertes habituelles comprises. Une installation réelle peut produire plus ou moins (poussière, ombre, orientation, matériel).",
      "- Moyennes de toutes les cellules de la wilaya (≈ 1 km pour la production, ≈ 250 m pour le rayonnement), pondérées par leur surface. À l'intérieur d'une grande wilaya, les valeurs varient.",
      "",
      "### Sources et licences",
      "- Global Solar Atlas 2.0, application web gratuite développée et exploitée par Solargis s.r.o. pour le compte de la Banque mondiale, avec les données Solargis et un financement de l'ESMAP. https://globalsolaratlas.info — données © 2019 Solargis, licence CC BY 4.0.",
      "- Contours des wilayas : GeoAlgeria (ODbL), via data-dz.",
      "",
      "Source : Global Solar Atlas 2.0 (Banque mondiale, Solargis). Licence CC BY 4.0. Moyennes par wilaya calculées par data-dz.",
    ].join("\n"),
    categorie_slug: "energie",
    source_slug: "global-solar-atlas",
    licence_code: "CC-BY-4.0",
    licence_details:
      "Global Solar Atlas 2.0, données © 2019 Solargis, publiées par la Banque mondiale sous CC BY 4.0. Moyennes par wilaya calculées par data-dz avec les contours GeoAlgeria (ODbL). Attribution requise.",
    url_source: "https://globalsolaratlas.info/download/algeria",
    mots_cles: ["solaire", "photovoltaïque", "énergie renouvelable", "ensoleillement", "rayonnement", "Global Solar Atlas", "wilayas", "طاقة شمسية", "solar"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_indicateurs: 9,
      periode: "1994–2018",
      production_pv_moyenne_kwh_kwc_an: pv,
      part_au_dessus_1800_kwh_pct: r.part_au_dessus_1800_kwh_pct,
      methode: "Moyenne, pondérée par la surface, des cellules du Global Solar Atlas 2.0 à l'intérieur des contours des 69 wilayas.",
    },
  };
}

export function champsEolien(r: RapportEolien) {
  const v100 = r.national.vitesse_vent_100m_ms;
  const tete = r.premiere_wilaya;
  const fin = r.derniere_wilaya;
  return {
    titre: {
      fr: "Potentiel éolien par wilaya",
      en: "Wind potential by wilaya",
      ar: "إمكانات طاقة الرياح حسب الولاية",
    },
    description: {
      fr: `Vitesse moyenne du vent à 50, 100 et 150 m, densité de puissance et facteur de capacité des éoliennes pour chacune des 69 wilayas, d'après le Global Wind Atlas 4.0 (Université technique du Danemark, Banque mondiale, CC BY 4.0). À 100 m de hauteur, le vent souffle en moyenne à ${virgule1(v100)} m/s en Algérie, et ${nombre(r.part_au_dessus_7ms_pct, 1)} % du territoire dépasse 7 m/s. La wilaya ${deWilaya(tete.wilaya)} arrive en tête avec ${virgule1(tete.vitesse_vent_100m_ms)} m/s.`,
      en: `Mean wind speed at 50, 100 and 150 m, power density and wind turbine capacity factor for each of the 69 wilayas, from the Global Wind Atlas 4.0 (Technical University of Denmark, World Bank, CC BY 4.0). At 100 m, the mean wind speed in Algeria is ${point1(v100)} m/s, and ${number(r.part_au_dessus_7ms_pct, 1)}% of the territory exceeds 7 m/s. ${tete.wilaya} ranks first with ${point1(tete.vitesse_vent_100m_ms)} m/s.`,
      ar: `متوسط سرعة الرياح على ارتفاع 50 و100 و150 مترا وكثافة الطاقة ومعامل قدرة التوربينات في كل ولاية من الولايات الـ69، حسب الأطلس العالمي للرياح 4.0 (الجامعة التقنية في الدنمارك، البنك الدولي، CC BY 4.0). على ارتفاع 100 متر، يبلغ متوسط سرعة الرياح في الجزائر ${point1(v100)} م/ث.`,
    },
    readme: [
      "## Potentiel éolien par wilaya",
      "",
      "Vent moyen de long terme du Global Wind Atlas 4.0 pour chacune des 69 wilayas : vitesse à plusieurs hauteurs, énergie disponible et production attendue d'une éolienne de référence.",
      "",
      "| Indicateur (moyenne nationale) | Valeur |",
      "|---|---|",
      `| Vitesse du vent à 50 m | ${virgule1(r.national.vitesse_vent_50m_ms)} m/s |`,
      `| Vitesse du vent à 100 m | ${virgule1(v100)} m/s |`,
      `| Vitesse du vent à 150 m | ${virgule1(r.national.vitesse_vent_150m_ms)} m/s |`,
      `| Densité de puissance à 100 m | ${nombre(r.national.densite_puissance_100m_w_m2)} W/m² |`,
      `| Facteur de capacité (éolienne IEC classe II) | ${nombre(r.national.facteur_capacite_iec2_pct, 1)} % |`,
      `| Surface où le vent dépasse 7 m/s à 100 m | ${nombre(r.surface_au_dessus_7ms_km2)} km² (${nombre(r.part_au_dessus_7ms_pct, 1)} % du territoire) |`,
      "",
      `En tête : ${tete.wilaya} (${virgule1(tete.vitesse_vent_100m_ms)} m/s à 100 m). Wilaya la moins ventée : ${fin.wilaya} (${virgule1(fin.vitesse_vent_100m_ms)} m/s). La colonne des zones les plus ventées (10 % de la surface) montre les meilleurs sites de chaque wilaya.`,
      "",
      "### Fichiers",
      "- `potentiel-eolien-wilayas` (principal) : une ligne par wilaya : `vitesse_vent_50m_ms`, `vitesse_vent_100m_ms`, `vitesse_vent_150m_ms`, `densite_puissance_100m_w_m2`, `facteur_capacite_iec1_pct` / `iec2` / `iec3`, `vitesse_vent_100m_zones_plus_ventees_ms` (moyenne des 10 % de la surface les plus ventés), `part_au_dessus_7ms_pct`, `surface_au_dessus_7ms_km2`. Carte des wilayas colorée sur la fiche.",
      "- `repartition-vitesse-vent` : surface du pays par classe de vitesse du vent à 100 m.",
      "",
      "### À savoir",
      "- 7 m/s à 100 m est un repère courant pour un site éolien intéressant ; le choix réel d'un site demande des mesures sur place (mât de mesure ou lidar) et tient compte du réseau électrique, des routes et des zones protégées.",
      "- Facteur de capacité : production annuelle d'une éolienne de référence rapportée à ce qu'elle produirait à pleine puissance toute l'année. Les classes IEC I, II et III correspondent à des éoliennes conçues pour des vents forts, moyens et faibles.",
      "- Valeurs modélisées (≈ 250 m de résolution), moyennes de toutes les cellules de la wilaya, pondérées par leur surface.",
      "",
      "### Sources et licences",
      "- Données obtenues du Global Wind Atlas version 4.0, application web gratuite développée, détenue et exploitée par l'Université technique du Danemark (DTU), publiée en partenariat avec la Banque mondiale, avec des données de Vortex et un financement de l'ESMAP. https://globalwindatlas.info — licence CC BY 4.0.",
      "- Contours des wilayas : GeoAlgeria (ODbL), via data-dz.",
      "",
      "Source : Global Wind Atlas 4.0 (DTU, Banque mondiale). Licence CC BY 4.0. Moyennes par wilaya calculées par data-dz.",
    ].join("\n"),
    categorie_slug: "energie",
    source_slug: "global-wind-atlas",
    licence_code: "CC-BY-4.0",
    licence_details:
      "Global Wind Atlas 4.0 (DTU, en partenariat avec la Banque mondiale, données Vortex), CC BY 4.0. Moyennes par wilaya calculées par data-dz avec les contours GeoAlgeria (ODbL). Attribution requise.",
    url_source: "https://globalwindatlas.info/fr/area/Algeria",
    mots_cles: ["éolien", "vent", "énergie renouvelable", "éoliennes", "Global Wind Atlas", "wilayas", "طاقة الرياح", "wind"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_indicateurs: 10,
      version_atlas: "4.0",
      vitesse_vent_100m_moyenne_ms: v100,
      part_au_dessus_7ms_pct: r.part_au_dessus_7ms_pct,
      methode: "Moyenne, pondérée par la surface, des cellules du Global Wind Atlas 4.0 à l'intérieur des contours des 69 wilayas.",
    },
  };
}

export const moisAnglais = (m: number) => MONTHS[m - 1];
