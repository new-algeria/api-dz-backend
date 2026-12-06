// Torchères de gaz en Algérie (Banque mondiale, GFMR, CC BY 4.0) : textes de la fiche et contrôles avant publication,
// calculés à partir du rapport de scripts/torcheres/calculer.py. Testé par test/torcheres.test.ts.

import { nombre } from "../commun/publication.js";

export const CODE = "torcheres";
export const SLUG = "torcheres-gaz-algerie";
export const MIGRATION = "20261217000056";

export const FICHIERS = [
  { nom: "torcheres", formats: ["geojson"], principal: "geojson" },
  { nom: "torcheres-par-annee", formats: ["json", "csv"] },
  { nom: "torcheres-wilayas", formats: ["json", "csv"] },
  { nom: "champs-torcheres", formats: ["json", "csv"] },
  { nom: "torcheres-par-site", formats: ["json", "csv"] },
] as const;

export interface RapportTorcheres {
  url_classeur_sites: string;
  url_classeur_pays: string;
  torcheres_sans_wilaya: number;
  premiere_annee: number;
  derniere_annee: number;
  volume_derniere_annee_mds_m3: number;
  volume_premiere_annee_mds_m3: number;
  annee_pic: number;
  volume_pic_mds_m3: number;
  intensite_derniere_annee: number;
  intensite_premiere_annee: number;
  part_monde_derniere_annee_pct: number;
  torcheres_actives_derniere_annee: number;
  torcheres_actives_premiere_annee: number;
  nb_torcheres: number;
  part_usines_gnl_pct: number | null;
  wilayas_en_tete: { wilaya: string; volume_millions_m3: number; part_pct: number }[];
  nb_wilayas: number;
  champs_en_tete: { champ: string; operateur: string | null; wilaya: string; volume_millions_m3: number }[];
  nb_lignes: Record<string, number>;
}

const mds = (n: number) => `${nombre(n, 1)} milliards de m³`;

export function champs(r: RapportTorcheres) {
  const d = r.derniere_annee;
  const baissePic = ((r.volume_derniere_annee_mds_m3 - r.volume_pic_mds_m3) / r.volume_pic_mds_m3) * 100;
  const [w1, w2] = r.wilayas_en_tete;
  const readme = [
    `# Torchères de gaz en Algérie`,
    "",
    `Sur les champs de pétrole et de gaz, le gaz qui ne peut pas être récupéré est brûlé à la torche. Vues de l'espace, ces flammes permettent d'estimer, torchère par torchère, le volume de gaz perdu chaque année.`,
    "",
    `D'après les estimations satellite de la Banque mondiale, l'Algérie a brûlé **${mds(r.volume_derniere_annee_mds_m3)} de gaz en ${d}**, ` +
      `contre ${mds(r.volume_pic_mds_m3)} en ${r.annee_pic}, année la plus haute de la série (${nombre(baissePic, 1)} %), et ${mds(r.volume_premiere_annee_mds_m3)} en ${r.premiere_annee}. ` +
      `C'est ${nombre(r.part_monde_derniere_annee_pct, 1)} % du gaz brûlé à la torche dans le monde.`,
    "",
    `Rapporté à la production de pétrole, le torchage atteint **${nombre(r.intensite_derniere_annee, 1)} m³ par baril en ${d}** (${nombre(r.intensite_premiere_annee, 1)} m³ en ${r.premiere_annee}).`,
    "",
    `## Où sont les torchères`,
    "",
    `La carte montre **${r.nb_torcheres} torchères** repérées depuis ${r.premiere_annee}, dont **${r.torcheres_actives_derniere_annee} détectées en ${d}**, dans ${r.nb_wilayas} wilayas. ` +
      `${w1.wilaya} et ${w2.wilaya} concentrent ${nombre(w1.part_pct + w2.part_pct, 1)} % du gaz brûlé en ${d}.`,
    "",
    `Les champs qui brûlent le plus de gaz en ${d} :`,
    "",
    ...r.champs_en_tete.map((c) => `- ${c.champ} (${c.wilaya}${c.operateur ? `, ${c.operateur}` : ""}) : ${nombre(c.volume_millions_m3)} millions de m³`),
    "",
    r.part_usines_gnl_pct !== null ? `Les usines de liquéfaction du gaz (GNL) de la côte en représentent ${nombre(r.part_usines_gnl_pct, 1)} %.` : "",
    "",
    `## Fichiers`,
    "",
    `- \`torcheres\` (principal, GeoJSON) : une entité par torchère, avec son champ, son opérateur, le type de champ, sa wilaya, le volume brûlé en ${d} et en moyenne depuis ${r.premiere_annee}, et ses années de première et de dernière détection.`,
    `- \`torcheres-par-annee\` : une ligne par année et par indicateur (${r.premiere_annee}–${d}) : gaz brûlé, intensité du torchage, production de pétrole, nombre de torchères détectées, part du torchage mondial, gaz brûlé par type de champ.`,
    `- \`torcheres-wilayas\` : gaz brûlé et nombre de torchères par wilaya et par année.`,
    `- \`champs-torcheres\` : classement des champs et des usines selon le gaz brûlé en ${d}.`,
    `- \`torcheres-par-site\` : volume de chaque torchère, année par année.`,
    "",
    `## À savoir`,
    "",
    `- Ce sont des **estimations satellite** (instrument VIIRS des satellites de la NOAA), calibrées par la Colorado School of Mines, pas des mesures déclarées par les opérateurs.`,
    `- Le nombre de torchères détectées dépend aussi de la capacité des satellites à repérer les petites flammes : son évolution est à lire avec prudence, mieux vaut suivre le volume brûlé.`,
    `- Chaque édition annuelle peut réviser toute la série (nouvelle méthode, satellites supplémentaires) : les chiffres d'une année peuvent changer d'une édition à l'autre.`,
    `- Une torchère « non détectée » une année n'est pas forcément éteinte : elle peut être trop petite ou masquée.`,
    `- Le total par pays et la somme des torchères diffèrent légèrement : les chiffres nationaux (\`Gaz brûlé à la torche\`) sont ceux du Global Gas Flaring Tracker.`,
    `- Le champ et l'opérateur sont ceux attribués par la Banque mondiale ; certaines torchères n'ont pas de champ attribué.`,
    "",
    `## Source et licence`,
    "",
    `Banque mondiale, Global Flaring and Methane Reduction Partnership (GFMR, ex-GGFR), estimations des volumes de torchage ${r.premiere_annee}–${d} (Colorado School of Mines, Earth Observation Group), sous licence Creative Commons Attribution 4.0 (CC BY 4.0). Rattachement de chaque torchère à sa wilaya par data-dz (contours de \`divisions-administratives\`, GeoAlgeria, ODbL).`,
  ]
    .filter((ligne, i, lignes) => !(ligne === "" && lignes[i - 1] === ""))
    .join("\n");

  return {
    titre: { fr: "Torchères de gaz en Algérie", en: "Gas flares in Algeria", ar: "شعلات الغاز في الجزائر" },
    description: {
      fr: `Combien de gaz l'Algérie brûle-t-elle à la torche, et où ? ${mds(r.volume_derniere_annee_mds_m3)} en ${d} d'après les satellites (${nombre(r.volume_pic_mds_m3, 1)} en ${r.annee_pic}). Les ${r.nb_torcheres} torchères sur une carte, avec leur champ, leur opérateur et leur wilaya, de ${r.premiere_annee} à ${d}.`,
      en: `How much gas does Algeria flare, and where? ${r.volume_derniere_annee_mds_m3.toFixed(1)} billion m³ in ${d} according to satellites (${r.volume_pic_mds_m3.toFixed(1)} in ${r.annee_pic}). All ${r.nb_torcheres} flares on a map, with their field, operator and wilaya, ${r.premiere_annee}–${d}.`,
      ar: `كم من الغاز تحرق الجزائر في الشعلات وأين؟ ${r.volume_derniere_annee_mds_m3.toFixed(1)} مليار م³ في ${d} حسب الأقمار الصناعية (${r.volume_pic_mds_m3.toFixed(1)} في ${r.annee_pic}). ${r.nb_torcheres} شعلة على الخريطة مع الحقل والمشغل والولاية، من ${r.premiere_annee} إلى ${d}.`,
    },
    readme,
    categorie_slug: "energie",
    source_slug: "banque-mondiale",
    licence_code: "CC-BY-4.0",
    licence_details: "Banque mondiale, GFMR (estimations VIIRS, Colorado School of Mines), CC BY 4.0. Wilayas : contours GeoAlgeria (ODbL).",
    url_source: "https://www.worldbank.org/en/programs/gasflaringreduction/global-flaring-data",
    mots_cles: ["torchères", "torchage", "gaz", "pétrole", "énergie", "méthane", "satellite", "VIIRS", "Sonatrach", "Banque mondiale"],
    wilayas: [],
    infos_source: {
      producteur: "Banque mondiale (GFMR) et Colorado School of Mines",
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: d,
      nb_enregistrements: r.torcheres_actives_derniere_annee,
      nb_torcheres: r.nb_torcheres,
      unite: "millions de m³",
      methode: "Estimations satellite (VIIRS), torchère par torchère",
    },
  };
}

export const resume = (r: RapportTorcheres) =>
  `${nombre(r.volume_derniere_annee_mds_m3, 1)} milliards de m³ brûlés en ${r.derniere_annee}, ${r.torcheres_actives_derniere_annee} torchères détectées`;

export function controler(r: RapportTorcheres) {
  if (r.volume_derniere_annee_mds_m3 < 2 || r.volume_derniere_annee_mds_m3 > 30) throw new Error(`${r.volume_derniere_annee_mds_m3} milliards de m³ : volume invraisemblable.`);
  if (r.derniere_annee - r.premiere_annee < 10) throw new Error(`Série trop courte (${r.premiere_annee}–${r.derniere_annee}).`);
  if (r.nb_torcheres < 200 || r.torcheres_actives_derniere_annee < 100) throw new Error(`${r.nb_torcheres} torchères (${r.torcheres_actives_derniere_annee} actives) : trop peu.`);
  if (r.torcheres_sans_wilaya > r.nb_torcheres * 0.02) throw new Error(`${r.torcheres_sans_wilaya} torchères hors des contours des wilayas.`);
  if (r.wilayas_en_tete.length < 2) throw new Error("Moins de deux wilayas avec des torchères.");
}
