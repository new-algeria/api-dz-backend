// Bâtiments par commune (Google Open Buildings v3) : textes de la fiche et contrôles avant publication, calculés à
// partir du rapport de scripts/batiments/calculer.py. Testé par test/batiments.test.ts.

import { nombre } from "../commun/publication.js";

export const CODE = "batiments";
export const SLUG = "batiments-communes";
export const MIGRATION = "20261218000057";

export const FICHIERS = [
  { nom: "batiments-communes", formats: ["geojson"], principal: "geojson" },
  { nom: "batiments-communes-tableau", formats: ["json", "csv"] },
  { nom: "batiments-wilayas", formats: ["json", "csv"] },
  { nom: "batiments-par-taille", formats: ["json", "csv"] },
] as const;

export interface TailleBatiments {
  taille: string;
  batiments: number;
  part_batiments_pct: number | null;
  surface_batiments_km2: number;
  part_surface_pct: number | null;
}

type Classement<C extends string> = { nom: string; wilaya: string } & Record<C, number>;

export interface RapportBatiments {
  nb_communes: number;
  nb_wilayas: number;
  seuil_confiance: number;
  batiments: number;
  detections_toutes_confiances: number;
  surface_batiments_km2: number;
  surface_moyenne_m2: number | null;
  /** Bâtiments du cadre rectangulaire autour de l'Algérie qui ne tombent dans aucune commune : surtout ceux des pays
   * voisins, jamais publiés. */
  hors_communes: number;
  communes_sans_batiment: number;
  annee_population: number | null;
  communes_avec_population: number;
  tailles: TailleBatiments[];
  premieres_communes: Classement<"batiments">[];
  communes_les_plus_denses: Classement<"batiments_par_km2">[];
  premieres_wilayas: Classement<"batiments">[];
  nb_lignes: Record<string, number>;
}

const number = (n: number, d = 0) => n.toLocaleString("en-US", { maximumFractionDigits: d });
const liste = (noms: string[]) => (noms.length < 2 ? noms.join("") : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`);
/** « 12,3 millions » au-delà du million, sinon le nombre en entier. */
export function grandNombre(n: number): string {
  if (n >= 1_000_000) return `${nombre(Math.round(n / 100_000) / 10, 1)} million${n >= 2_000_000 ? "s" : ""}`;
  return nombre(n);
}

/** « 10,9 millions de bâtiments », « 484 503 bâtiments ». */
export const batiments = (n: number) => `${grandNombre(n)}${n >= 1_000_000 ? " de" : ""} bâtiments`;

export function champs(r: RapportBatiments) {
  const wilayas = liste(r.premieres_wilayas.slice(0, 3).map((w) => `${w.wilaya} (${grandNombre(w.batiments)})`));
  const denses = liste(r.communes_les_plus_denses.slice(0, 3).map((c) => `${c.nom} (${c.wilaya}, ${nombre(c.batiments_par_km2)} bâtiments au km²)`));
  const communes = liste(r.premieres_communes.slice(0, 3).map((c) => `${c.nom} (${c.wilaya}, ${nombre(c.batiments)})`));
  const tailles = r.tailles.map((t) => `${t.taille.toLowerCase()} : ${nombre(t.part_batiments_pct ?? 0, 1)} %`).join(", ");
  const population = r.annee_population
    ? `, le nombre de bâtiments pour 1 000 habitants (population WorldPop ${r.annee_population}, donnée \`population-communes\`)`
    : "";
  const readme = `## Les bâtiments de chaque commune, vus du ciel

**${batiments(r.batiments)}** ont été détectés sur les images satellite dans les ${nombre(r.nb_communes)} communes de l'Algérie, pour une emprise au sol de **${nombre(r.surface_batiments_km2)} km²**${r.surface_moyenne_m2 ? ` (${nombre(r.surface_moyenne_m2)} m² par bâtiment en moyenne)` : ""}.
Les wilayas qui en comptent le plus : ${wilayas}. Les communes les plus denses : ${denses}. Les communes qui en comptent le plus : ${communes}.
Par taille au sol : ${tailles}.

### Fichiers
- \`batiments-communes\` (principal, GeoJSON) : contour de chaque commune avec son nombre de bâtiments, leur emprise totale et moyenne, la densité (bâtiments au km²), la part du territoire couverte de bâtiments${population}, le nombre de bâtiments par taille, sa daïra, sa wilaya et son code postal.
- \`batiments-communes-tableau\` : les mêmes colonnes, sans les contours (Excel, CSV).
- \`batiments-wilayas\` : les mêmes mesures pour chacune des ${r.nb_wilayas} wilayas.
- \`batiments-par-taille\` : pour tout le pays, nombre et emprise des bâtiments de moins de 50 m², de 50 à 150 m², de 150 à 500 m² et de 500 m² et plus.

### Méthode
Google Research a détecté par apprentissage automatique le contour de chaque bâtiment sur des images satellite de 50 cm (*Open Buildings*, version 3, images jusqu'en 2023). Chaque bâtiment est rattaché à la commune où tombe son centre, d'après une grille des communes d'environ 200 m. Seules les détections de confiance ≥ ${nombre(r.seuil_confiance, 2)} sont comptées, comme le conseille Google pour un usage général ; la colonne \`detections_toutes_confiances\` donne le nombre de toutes les détections publiées (confiance ≥ 0,65 : ${grandNombre(r.detections_toutes_confiances)} au total), qui contient davantage de fausses détections. Contours, noms, daïras et codes postaux des communes : donnée \`divisions-administratives\` de data-dz, fichier \`commune-boundaries\` (Données : GeoAlgeria par Yasser's studio, https://geoalgeria.com, ODbL 1.0).

### À savoir
- Ce sont des **détections automatiques**, pas un recensement des constructions : un bâtiment collé à un autre peut être compté avec lui, une cour, une serre ou un abri peut être pris pour un bâtiment, et une construction récente peut manquer.
- Un **bâtiment n'est pas un logement** : un immeuble de 40 appartements compte pour un, comme une villa ou un hangar.
- L'emprise est la **surface au sol** vue du ciel : elle ne dit rien de la hauteur ni du nombre d'étages.
- La date des images varie d'un endroit à l'autre ; elles vont jusqu'en 2023.
- Près des limites de commune, un bâtiment peut être rangé dans la commune voisine (grille de 200 m).
- Les communes très étendues du Sud (Tindouf, Tamanrasset…) arrivent en tête du nombre de bâtiments par leur taille ; à Tindouf, les camps de réfugiés sahraouis sont compris. Pour comparer les communes, préférer la densité.
- ${nombre(r.communes_sans_batiment)} communes n'ont aucun bâtiment détecté avec ce seuil de confiance.

### Sources et licences
- Sirko, W. et al. (2021). *Continental-scale building detection from high resolution satellite imagery*. Google Open Buildings v3, https://sites.research.google/open-buildings/, sous CC BY 4.0 ou ODbL 1.0 au choix (ODbL retenue ici).
- Contours, noms et codes postaux des communes : GeoAlgeria (Yasser's studio), ODbL 1.0, https://geoalgeria.com
${r.annee_population ? "- Population : WorldPop, université de Southampton, CC BY 4.0 (donnée `population-communes` de data-dz).\n" : ""}- Base publiée sous ODbL 1.0.
`;
  return {
    titre: {
      fr: "Les bâtiments de chaque commune, vus du ciel",
      en: "Buildings of every municipality, seen from space",
      ar: "مباني كل بلدية كما تُرى من السماء",
    },
    description: {
      fr: `${batiments(r.batiments)} détectés sur les images satellite (Google Open Buildings) et comptés dans les ${nombre(r.nb_communes)} communes et les ${r.nb_wilayas} wilayas d'Algérie : nombre, emprise au sol, densité et taille des bâtiments, sur une carte.`,
      en: `${number(r.batiments)} buildings detected on satellite imagery (Google Open Buildings) and counted in Algeria's ${number(r.nb_communes)} municipalities and ${r.nb_wilayas} wilayas: number, footprint, density and size of buildings, on a map.`,
      ar: `${r.batiments} مبنى مرصود على صور الأقمار الصناعية (Google Open Buildings) ومحسوب في بلديات الجزائر الـ${r.nb_communes} وولاياتها الـ${r.nb_wilayas}: العدد والمساحة المبنية والكثافة وحجم المباني، على خريطة.`,
    },
    readme,
    categorie_slug: "administratif",
    source_slug: "google-open-buildings",
    licence_code: "ODbL-1.0",
    licence_details:
      "Empreintes des bâtiments © Google Open Buildings v3 (CC BY 4.0 ou ODbL 1.0, ODbL retenue) ; contours, noms et codes postaux des communes © GeoAlgeria (Yasser's studio), ODbL 1.0 ; base publiée sous ODbL 1.0.",
    url_source: "https://sites.research.google/open-buildings/",
    mots_cles: ["bâtiments", "constructions", "communes", "urbanisation", "densité", "images satellite", "Google Open Buildings", "emprise au sol"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_enregistrements: r.batiments,
      nb_communes: r.nb_communes,
      surface_batiments_km2: r.surface_batiments_km2,
      seuil_confiance: r.seuil_confiance,
      version_open_buildings: "v3",
      methode: "Empreintes Google Open Buildings v3 (confiance ≥ 0,75) rattachées aux communes GeoAlgeria par leur centre (grille de 0,002°).",
    },
  };
}

export const resume = (r: RapportBatiments) =>
  `${batiments(r.batiments)} dans ${nombre(r.nb_communes)} communes, ${nombre(r.surface_batiments_km2)} km² bâtis`;

export function controler(r: RapportBatiments) {
  if (r.nb_communes < 1500 || r.nb_lignes["batiments-communes"] !== r.nb_communes) throw new Error(`Nombre de communes inattendu : ${r.nb_communes}.`);
  if (r.nb_wilayas !== 69 || r.nb_lignes["batiments-wilayas"] !== 69) throw new Error(`Wilayas manquantes : ${r.nb_wilayas}.`);
  if (r.batiments < 3_000_000 || r.batiments > 30_000_000) throw new Error(`Nombre de bâtiments invraisemblable : ${r.batiments} (tuile manquante ?).`);
  const moyenne = r.surface_moyenne_m2 ?? 0;
  if (moyenne < 40 || moyenne > 400) throw new Error(`Surface moyenne invraisemblable : ${moyenne} m².`);
  if (r.communes_sans_batiment > r.nb_communes * 0.1) throw new Error(`Trop de communes sans bâtiment : ${r.communes_sans_batiment} (tuile manquante ?).`);
}
