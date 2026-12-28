// « Alger, Oran et Constantine en 3D » (Google Open Buildings) : textes de la fiche et contrôles avant publication,
// calculés à partir du rapport de calculer.py. Testé par test/batiments-3d.test.ts.

import { nombre } from "../commun/publication.js";

export const CODE = "batiments-3d";
export const SLUG = "batiments-3d";
export const MIGRATION = "20270117000087";

const VILLES = ["alger", "oran", "constantine"] as const;

export const FICHIERS = [
  { nom: "hauteurs-communes", formats: ["json", "csv"], principal: "json" },
  { nom: "contours-agglomerations", formats: ["geojson"] },
  // Empreintes des fichiers binaires : c'est leur changement qui fait publier une nouvelle version.
  { nom: "fichiers-3d", formats: ["json", "csv"] },
  ...VILLES.map((ville) => ({ nom: `batiments-${ville}`, formats: ["parquet"] as const })),
  ...VILLES.map((ville) => ({ nom: `modele-3d-${ville}`, formats: ["3tz"] as const })),
] as const;

/** Contrôle fait une fois (verifier_hauteurs.py) sur les bâtiments d'Alger dont OpenStreetMap donne le nombre d'étages. */
export const CONTROLE = { batiments: 8518, ecart_moyen_m: 4, date: "décembre 2026" };

export interface VilleRapport {
  code: string;
  ville: string;
  batiments: number;
  part_avec_hauteur_pct: number;
  hauteur_mediane_m: number;
  hauteur_p90_m: number;
  immeubles_19m_et_plus: number;
  emprise_km2: number;
  surface_km2: number;
  communes: number;
  satellites: string[];
  tuiles: number;
}

export interface RapportBatiments3D {
  annee_hauteur: number;
  seuil_confiance: number;
  seuil_presence: number;
  ecart_max_m: number;
  satellite_batiments_min: number;
  satellite_ecart_max_m: number;
  batiments: number;
  octets_max: number;
  villes: VilleRapport[];
  nb_lignes: Record<string, number>;
}

const number = (n: number) => n.toLocaleString("en-US");
const liste = (noms: string[]) => (noms.length < 2 ? noms.join("") : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`);

export function champs(r: RapportBatiments3D) {
  const satellites = r.villes.filter((v) => v.satellites.length > 0).map((v) => `${liste(v.satellites)} pour ${v.ville}`);
  const tableau = r.villes
    .map((v) => `| ${v.ville} | ${nombre(v.batiments)} | ${nombre(v.surface_km2)} km² | ${nombre(v.hauteur_mediane_m, 1)} m | ${nombre(v.immeubles_19m_et_plus)} | ${nombre(v.part_avec_hauteur_pct, 1)} % |`)
    .join("\n");
  const readme = `## Alger, Oran et Constantine en 3D

**${nombre(r.batiments)} bâtiments**, un par un : leur contour au sol, leur surface et une **estimation de leur hauteur en ${r.annee_hauteur}**. À explorer en 3D sur cette page, ou à télécharger pour un SIG, un projet d'urbanisme ou de data science.

| Agglomération | Bâtiments | Surface | Hauteur médiane | Immeubles de 19 m et plus | Hauteur connue |
|---|---|---|---|---|---|
${tableau}

### Fichiers
- \`batiments-alger\`, \`batiments-oran\`, \`batiments-constantine\` (GeoParquet, WGS 84) : une ligne par bâtiment, avec son contour, \`id_batiment\`, son agglomération (\`ville\`), l'ensemble bâti dont il fait partie (\`ensemble\`, \`zone\` principale ou satellite), sa commune, sa surface au sol, la confiance de la détection, \`hauteur_m\` (médiane), \`hauteur_p90_m\`, \`hauteur_ecart_type_m\` et \`nb_pixels\` (nombre de pixels de 2 m utilisés). S'ouvre avec QGIS, GeoPandas ou DuckDB.
- \`modele-3d-alger\`, \`modele-3d-oran\`, \`modele-3d-constantine\` (3D Tiles 1.1 dans une archive \`.3tz\`) : le modèle affiché sur cette page, pour CesiumJS, Cesium for Unreal ou Unity. Chaque volume porte l'\`id\` du bâtiment, le même que dans le GeoParquet.
- \`hauteurs-communes\` (principal) : par commune de chaque agglomération, nombre de bâtiments, hauteur médiane, neuvième décile, immeubles de 19 m et plus (environ six étages), emprise au sol.
- \`contours-agglomerations\` (GeoJSON) : le périmètre calculé.
- \`fichiers-3d\` : taille et empreinte SHA-256 de chaque gros fichier.

### Méthode
1. **Contours** : bâtiments détectés par Google Research sur des images satellite de 50 cm (*Open Buildings* v3), confiance ≥ ${nombre(r.seuil_confiance, 2)}.
2. **Périmètre** : la règle que l'ONS utilise pour une agglomération (*Armature urbaine 2008*), appliquée au bâti d'aujourd'hui : deux constructions séparées d'au plus ${r.ecart_max_m} m sont dans le même ensemble, sans tenir compte des limites de communes. Nous ajoutons les villes satellites d'au moins ${nombre(r.satellite_batiments_min)} bâtiments à moins de ${nombre(r.satellite_ecart_max_m / 1000, 1)} km${satellites.length ? ` (${satellites.join(" ; ")})` : ""} : ce choix est le nôtre, la colonne \`zone\` permet de les retirer.
3. **Hauteurs** : médiane, dans le contour de chaque bâtiment, des hauteurs du produit *Open Buildings 2.5D Temporal* de Google (${r.annee_hauteur}), calculées par un modèle à partir d'images Sentinel-2. Pixels de présence ≥ ${nombre(r.seuil_presence, 1)} seulement.
4. **Modèle 3D** : le contour au sol élevé à la hauteur estimée.

### À savoir
- Les hauteurs sont des **estimations, jamais des mesures**. Contrôle fait à Alger (${CONTROLE.date}) sur ${nombre(CONTROLE.batiments)} bâtiments dont OpenStreetMap donne le nombre d'étages : **${CONTROLE.ecart_moyen_m} m d'écart en moyenne**, un peu plus d'un étage. À ne pas utiliser pour un calcul de structure, un permis de construire ou une décision de sécurité.
- Les tours et les monuments sont mal rendus : le modèle de Google ne dépasse pas une centaine de mètres.
- Un bâtiment sans hauteur exploitable garde une valeur vide ; il apparaît en gris et bas dans le modèle 3D.
- Les volumes sont **simplifiés** : toits plats, façades droites, **sol plat** (ni les collines d'Alger, ni les gorges du Rhumel).
- Une détection n'est pas un logement ; des bâtiments accolés peuvent être comptés ensemble, une construction récente peut manquer.
- Le périmètre est **calculé, pas officiel**. Il n'est pas celui des cartes de l'ONS de 2008, ni une limite administrative.

### Sources et licences
- Sirko, W. et al. (2021), *Continental-scale building detection from high resolution satellite imagery*, et (2023) *High-resolution building and road detection from Sentinel-2* : Google Open Buildings v3 et 2.5D Temporal, https://sites.research.google/open-buildings/, sous CC BY 4.0 ou ODbL 1.0 au choix (ODbL retenue ici).
- Communes : GeoAlgeria par Yasser's studio, ODbL 1.0, https://geoalgeria.com
- Contient des données Copernicus Sentinel modifiées.
- Base publiée sous ODbL 1.0 : citez « Google Open Buildings, GeoAlgeria, calcul data-dz ».
`;
  return {
    titre: {
      fr: "Alger, Oran et Constantine en 3D",
      en: "Algiers, Oran and Constantine in 3D",
      ar: "الجزائر العاصمة ووهران وقسنطينة بالأبعاد الثلاثية",
    },
    description: {
      fr: `${nombre(r.batiments)} bâtiments à explorer en 3D : contour, surface et hauteur estimée de chaque bâtiment de trois grandes agglomérations. Hauteurs estimées par satellite en ${r.annee_hauteur} (Google Open Buildings).`,
      en: `${number(r.batiments)} buildings to explore in 3D: footprint, area and estimated height of every building in three large Algerian urban areas. Heights estimated from satellite in ${r.annee_hauteur} (Google Open Buildings).`,
      ar: `${r.batiments} مبنى للاستكشاف بالأبعاد الثلاثية: المخطط والمساحة والارتفاع المقدّر لكل مبنى في ثلاثة تجمعات حضرية كبرى. ارتفاعات مقدّرة بالأقمار الصناعية سنة ${r.annee_hauteur} (Google Open Buildings).`,
    },
    readme,
    categorie_slug: "administratif",
    source_slug: "google-open-buildings",
    licence_code: "ODbL-1.0",
    licence_details:
      "Contours et hauteurs des bâtiments © Google Open Buildings v3 et 2.5D Temporal (CC BY 4.0 ou ODbL 1.0, ODbL retenue) ; communes © GeoAlgeria (Yasser's studio), ODbL 1.0 ; contient des données Copernicus Sentinel modifiées ; base publiée sous ODbL 1.0.",
    url_source: "https://sites.research.google/open-buildings/",
    mots_cles: ["bâtiments", "3D", "hauteur des bâtiments", "3D Tiles", "GeoParquet", "urbanisme", "Alger", "Oran", "Constantine", "agglomération", "jumeau numérique", "Google Open Buildings"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_enregistrements: r.batiments,
      annee_hauteur: r.annee_hauteur,
      seuil_confiance: r.seuil_confiance,
      ecart_moyen_controle_m: CONTROLE.ecart_moyen_m,
      methode: "Empreintes Google Open Buildings v3 (confiance ≥ 0,75), agglomérations par continuité du bâti (200 m), hauteur médiane du produit 2.5D Temporal dans chaque empreinte.",
    },
  };
}

export const resume = (r: RapportBatiments3D) => `${nombre(r.batiments)} bâtiments en 3D (${r.villes.map((v) => `${v.ville} ${nombre(v.batiments)}`).join(", ")})`;

/** Ordres de grandeur relevés en décembre 2026, avec une large marge : hors de là, une tuile manque ou une règle a dévié. */
const ATTENDUS: Record<(typeof VILLES)[number], [number, number]> = { alger: [500_000, 1_100_000], oran: [110_000, 260_000], constantine: [65_000, 160_000] };
/** Limite de l'API pour un fichier. */
const TAILLE_MAX = 100 * 1024 * 1024;

export function controler(r: RapportBatiments3D) {
  for (const code of VILLES) {
    const ville = r.villes.find((v) => v.code === code);
    if (!ville) throw new Error(`Ville absente du calcul : ${code}.`);
    const [min, max] = ATTENDUS[code];
    if (ville.batiments < min || ville.batiments > max) throw new Error(`${ville.ville} : ${ville.batiments} bâtiments, hors de l'ordre de grandeur attendu.`);
    if (ville.part_avec_hauteur_pct < 75) throw new Error(`${ville.ville} : seulement ${ville.part_avec_hauteur_pct} % des bâtiments ont une hauteur (raster manquant ?).`);
    if (ville.hauteur_mediane_m < 4 || ville.hauteur_mediane_m > 15) throw new Error(`${ville.ville} : hauteur médiane invraisemblable (${ville.hauteur_mediane_m} m).`);
  }
  if (r.octets_max > TAILLE_MAX) throw new Error(`Un fichier dépasse 100 Mo (${Math.round(r.octets_max / 1e6)} Mo) : l'API le refuserait.`);
}
