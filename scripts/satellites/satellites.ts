// Les satellites algériens, liste tenue à la main. Dates, fusées et caractéristiques relevées sur Wikipédia (français et
// anglais) en décembre 2026 ; une valeur sur laquelle les sources ne s'accordent pas, ou que l'ASAL n'a pas publiée,
// reste à `null`. L'orbite n'est pas ici : elle est calculée.

type Textes = readonly [fr: string, en: string, ar: string];

export const STATUTS = ["En orbite", "Mission terminée", "Activité non confirmée"] as const;
export const TYPES = ["Observation de la Terre", "Télécommunications", "Nanosatellite éducatif"] as const;

export interface Satellite {
  norad: number;
  nom: string;
  type: (typeof TYPES)[number];
  statut: (typeof STATUTS)[number];
  /** Date de lancement en temps universel. */
  lance_le: string;
  fusee: Textes;
  base: Textes;
  /** Détail le plus fin de ses images, en mètres par point. */
  resolution_m: number | null;
  masse_kg: number | null;
  fin_mission: string | null;
  mission: Textes;
}

const SRIHARIKOTA: Textes = ["Sriharikota, Inde", "Sriharikota, India", "سريهاريكوتا، الهند"];
const JIUQUAN: Textes = ["Jiuquan, Chine", "Jiuquan, China", "جيوتشيوان، الصين"];

export const SATELLITES: readonly Satellite[] = [
  {
    norad: 27559,
    nom: "Alsat-1",
    type: "Observation de la Terre",
    statut: "Mission terminée",
    lance_le: "2002-11-28",
    fusee: ["Kosmos-3M", "Kosmos-3M", "كوسموس-3إم"],
    base: ["Plessetsk, Russie", "Plesetsk, Russia", "بليسيتسك، روسيا"],
    resolution_m: 32,
    masse_kg: 88,
    fin_mission: "2010-08",
    mission: [
      "Le tout premier satellite algérien. Prévu pour cinq ans, il a travaillé presque huit ans, notamment pour suivre les catastrophes naturelles. Il s'est tu en août 2010.",
      "Algeria's very first satellite. Built to last five years, it worked for almost eight, notably to monitor natural disasters. It went silent in August 2010.",
      "أول قمر صناعي جزائري على الإطلاق. صُمم ليعمل خمس سنوات فعمل ثماني سنوات تقريبًا، خاصة لمتابعة الكوارث الطبيعية. توقف في أوت 2010.",
    ],
  },
  {
    norad: 36798,
    nom: "Alsat-2A",
    type: "Observation de la Terre",
    statut: "En orbite",
    lance_le: "2010-07-12",
    fusee: ["PSLV-C15", "PSLV-C15", "PSLV-C15"],
    base: SRIHARIKOTA,
    resolution_m: 2.5,
    masse_kg: 117,
    fin_mission: null,
    mission: [
      "Il photographie la Terre avec un détail de 2,5 m : de quoi distinguer un bâtiment ou une route. Ses images servent aux cartes, à l'agriculture et à l'aménagement du territoire.",
      "It photographs the Earth in 2.5 m detail: enough to make out a building or a road. Its images are used for maps, farming and land planning.",
      "يصوّر الأرض بدقة 2.5 متر، ما يكفي لتمييز مبنى أو طريق. تُستعمل صوره في الخرائط والفلاحة وتهيئة الإقليم.",
    ],
  },
  {
    norad: 41785,
    nom: "Alsat-1B",
    type: "Observation de la Terre",
    statut: "En orbite",
    lance_le: "2016-09-26",
    fusee: ["PSLV-C35", "PSLV-C35", "PSLV-C35"],
    base: SRIHARIKOTA,
    resolution_m: 12,
    masse_kg: 103,
    fin_mission: null,
    mission: [
      "Il voit large : des images de 150 km de côté pour suivre l'agriculture, l'environnement et la désertification.",
      "It sees wide: images 150 km across to monitor farming, the environment and desertification.",
      "يرى مساحات واسعة: صور بعرض 150 كم لمتابعة الفلاحة والبيئة والتصحر.",
    ],
  },
  {
    norad: 41786,
    nom: "Alsat-2B",
    type: "Observation de la Terre",
    statut: "En orbite",
    lance_le: "2016-09-26",
    fusee: ["PSLV-C35", "PSLV-C35", "PSLV-C35"],
    base: SRIHARIKOTA,
    resolution_m: 2.5,
    masse_kg: 117,
    fin_mission: null,
    mission: [
      "Le jumeau d'Alsat-2A, assemblé en Algérie par les ingénieurs et ingénieures de l'ASAL, au Centre de développement des satellites d'Oran.",
      "Alsat-2A's twin, assembled in Algeria by ASAL's engineers at the Satellite Development Centre in Oran.",
      "توأم ألسات-2أ، جُمّع في الجزائر على يد مهندسي الوكالة الفضائية الجزائرية في مركز تطوير الأقمار الصناعية بوهران.",
    ],
  },
  {
    norad: 41789,
    nom: "Alsat-1N",
    type: "Nanosatellite éducatif",
    statut: "Activité non confirmée",
    lance_le: "2016-09-26",
    fusee: ["PSLV-C35", "PSLV-C35", "PSLV-C35"],
    base: SRIHARIKOTA,
    resolution_m: null,
    masse_kg: null,
    fin_mission: null,
    mission: [
      "Un nanosatellite de la taille d'une boîte à chaussures, conçu avec des universitaires britanniques pour former de jeunes scientifiques algériens.",
      "A nanosatellite the size of a shoebox, designed with British academics to train young Algerian scientists.",
      "قمر نانوي بحجم علبة أحذية، صُمم مع جامعيين بريطانيين لتكوين علماء جزائريين شباب.",
    ],
  },
  {
    norad: 43039,
    nom: "Alcomsat-1",
    type: "Télécommunications",
    statut: "En orbite",
    lance_le: "2017-12-10",
    fusee: ["Longue Marche 3B", "Long March 3B", "المسيرة الطويلة 3B"],
    base: ["Xichang, Chine", "Xichang, China", "شيتشانغ، الصين"],
    resolution_m: null,
    masse_kg: 5225,
    fin_mission: null,
    mission: [
      "Télévision, internet et téléphone. À près de 36 000 km de haut, il tourne exactement au rythme de la Terre : vu d'Algérie, il ne bouge jamais.",
      "TV, internet and phone. Almost 36,000 km up, it turns exactly as fast as the Earth: seen from Algeria, it never moves.",
      "التلفزيون والإنترنت والهاتف. على ارتفاع يقارب 36 ألف كم، يدور بسرعة دوران الأرض تمامًا: من الجزائر يبدو ثابتًا لا يتحرك.",
    ],
  },
  {
    norad: 67474,
    nom: "Alsat-3A",
    type: "Observation de la Terre",
    statut: "En orbite",
    lance_le: "2026-01-15",
    fusee: ["Longue Marche 2C", "Long March 2C", "المسيرة الطويلة 2C"],
    base: JIUQUAN,
    resolution_m: null,
    masse_kg: 500,
    fin_mission: null,
    mission: [
      "La nouvelle génération, lancée en janvier 2026 et annoncée à très haute résolution. Le détail exact n'a pas été confirmé officiellement.",
      "The new generation, launched in January 2026 and announced as very high resolution. The exact level of detail has not been officially confirmed.",
      "الجيل الجديد، أُطلق في جانفي 2026 وأُعلن أنه عالي الدقة جدًا. لم تُؤكَّد الدقة الفعلية رسميًا.",
    ],
  },
  {
    norad: 67646,
    nom: "Alsat-3B",
    type: "Observation de la Terre",
    statut: "En orbite",
    lance_le: "2026-01-31",
    fusee: ["Longue Marche 2C", "Long March 2C", "المسيرة الطويلة 2C"],
    base: JIUQUAN,
    resolution_m: null,
    masse_kg: null,
    fin_mission: null,
    mission: [
      "Lancé seize jours après Alsat-3A. À deux, ils repassent plus souvent au-dessus d'un même endroit.",
      "Launched sixteen days after Alsat-3A. Together, they fly over the same place more often.",
      "أُطلق بعد ستة عشر يومًا من ألسات-3أ. معًا يمران أكثر فوق المكان نفسه.",
    ],
  },
];
