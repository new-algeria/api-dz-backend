// « Les villes d'Algérie en 3D » (Google Open Buildings) : textes de la fiche et contrôles avant publication,
// calculés à partir du rapport de calculer.py. Testé par test/batiments-3d.test.ts.

import { nombre, type FichierPublie } from "../commun/publication.js";

export const CODE = "batiments-3d";
export const SLUG = "batiments-3d";
export const MIGRATION = "20270123000093";

const VILLES = ["alger", "oran", "constantine", "bejaia"] as const;

/**
 * Par ville, le modèle 3D de l'agglomération (celui de la page) et la maquette du centre dans trois formats (Blender et
 * SketchUp, autres logiciels de 3D, impression) ;
 * rien d'autre : ni tableau, ni contour, ni liste de bâtiments.
 */
export const FICHIERS: FichierPublie[] = [
  ...VILLES.map((ville): FichierPublie => ({ nom: `modele-3d-${ville}`, formats: ["3tz"], ...(ville === "alger" ? { principal: "3tz" } : {}) })),
  ...VILLES.map((ville): FichierPublie => ({ nom: `centre-${ville}`, formats: ["glb", "obj", "stl"] })),
];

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
  satellites: string[];
  tuiles: number;
  /** Tuiles du sol dessiné (mode réaliste du site). */
  tuiles_sol: number;
  centre_batiments: number;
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
  centre_cote_m: number;
  /** STL : échelle 1:20 000. */
  echelle_impression: number;
  /** Année des images Sentinel-2 qui donnent les couleurs. */
  annee_couleurs: number;
  villes: VilleRapport[];
  nb_lignes: Record<string, number>;
}

const number = (n: number) => n.toLocaleString("en-US");
const liste = (noms: string[], et = " et ") => (noms.length < 2 ? noms.join("") : `${noms.slice(0, -1).join(", ")}${et}${noms[noms.length - 1]}`);
const NOMS: Record<(typeof VILLES)[number], Record<"fr" | "en" | "ar", string>> = {
  alger: { fr: "Alger", en: "Algiers", ar: "الجزائر العاصمة" },
  oran: { fr: "Oran", en: "Oran", ar: "وهران" },
  constantine: { fr: "Constantine", en: "Constantine", ar: "قسنطينة" },
  bejaia: { fr: "Béjaïa", en: "Béjaïa", ar: "بجاية" },
};

export function champs(r: RapportBatiments3D) {
  const satellites = r.villes.filter((v) => v.satellites.length > 0).map((v) => `${liste(v.satellites)} pour ${v.ville}`);
  const tableau = r.villes
    .map((v) => `| ${v.ville} | ${nombre(v.batiments)} | ${nombre(v.surface_km2)} km² | ${nombre(v.hauteur_mediane_m, 1)} m | ${nombre(v.immeubles_19m_et_plus)} | ${nombre(v.part_avec_hauteur_pct, 1)} % |`)
    .join("\n");
  const centres = r.villes.map((v) => `${nombre(v.centre_batiments)} bâtiments à ${v.ville}`).join(", ");
  const nomsVilles = (langue: "fr" | "en" | "ar") => r.villes.map((v) => NOMS[v.code as (typeof VILLES)[number]][langue]);
  const villes = liste(nomsVilles("fr"));
  const cities = liste(nomsVilles("en"), " and ");
  const mudun = nomsVilles("ar").join(" و");
  const readme = `## Les villes d'Algérie en 3D

**${nombre(r.batiments)} bâtiments** à ${villes}, un par un : leur emprise au sol et une **estimation de leur hauteur en ${r.annee_hauteur}**. À explorer en 3D sur cette page, ou à télécharger pour un projet d'urbanisme, de jeu vidéo ou de visualisation.

| Agglomération | Bâtiments | Surface | Hauteur médiane | Immeubles de 19 m et plus | Hauteur connue |
|---|---|---|---|---|---|
${tableau}

### Fichiers
**Maquettes à ouvrir dans un logiciel de 3D** : \`centre-<ville>\`. Le centre de chaque ville, un carré de ${nombre(r.centre_cote_m / 1000)} km de côté (${centres}), dans trois formats :

| Format | Pour |
|---|---|
| \`.glb\` | Blender, SketchUp et les moteurs de jeu (Unreal, Godot, Unity avec glTFast) : le plus léger, avec ses couleurs |
| \`.obj\` | 3ds Max, Maya, Cinema 4D, Rhino et la plupart des autres logiciels |
| \`.stl\` | Impression 3D : ${nombre((r.centre_cote_m * 1000) / r.echelle_impression / 10)} cm de côté, à l'échelle 1:${nombre(r.echelle_impression)}, déjà posé sur un socle |

- Dans Blender : Fichier, Importer, glTF 2.0, puis choisir le \`.glb\`.
- GLB et OBJ sont en mètres, l'origine au centre du carré, le nord vers +Y dans Blender.
- Chaque bâtiment est un volume fermé, séparé de ses voisins : on peut en isoler un ou le modifier.
- Les bâtiments sont rangés par hauteur, un objet et une couleur par classe. Le sol, les rues et la mer n'y sont pas.
- À l'échelle du STL, un immeuble de 20 m ne fait que ${nombre(20_000 / r.echelle_impression, 1)} mm de haut : agrandissez-le, ou imprimez un quartier, pour plus de détail.

**Modèles pour le web et les globes 3D** : \`modele-3d-<ville>\` (3D Tiles 1.1 dans une archive \`.3tz\`), l'agglomération entière, celle affichée sur cette page. Ils s'ouvrent avec CesiumJS, Cesium for Unreal ou Unity. Chaque bâtiment porte son \`id\`, sa \`hauteur\` estimée en mètres (0 si elle est inconnue) sa \`surface\` au sol en m² et la couleur de son \`toit\` (rouge, vert, bleu, relevée par satellite en ${r.annee_couleurs}).

### Méthode
1. **Contours** : bâtiments détectés par Google Research sur des images satellite de 50 cm (*Open Buildings* v3), confiance ≥ ${nombre(r.seuil_confiance, 2)}.
2. **Périmètre** : la règle que l'ONS utilise pour une agglomération (*Armature urbaine 2008*), appliquée au bâti d'aujourd'hui : deux constructions séparées d'au plus ${r.ecart_max_m} m sont dans le même ensemble, sans tenir compte des limites de communes. Nous ajoutons les villes satellites d'au moins ${nombre(r.satellite_batiments_min)} bâtiments à moins de ${nombre(r.satellite_ecart_max_m / 1000, 1)} km${satellites.length ? ` (${satellites.join(" ; ")})` : ""} : ce choix est le nôtre.
3. **Hauteurs** : médiane, dans le contour de chaque bâtiment, des hauteurs du produit *Open Buildings 2.5D Temporal* de Google (${r.annee_hauteur}), calculées par un modèle à partir d'images Sentinel-2. Pixels de présence ≥ ${nombre(r.seuil_presence, 1)} seulement.
4. **Modèle 3D** : le contour au sol élevé à la hauteur estimée.
5. **Mode « Réaliste »** : la couleur de chaque toit est relevée sur une image Copernicus Sentinel-2 du printemps ${r.annee_couleurs}, sans nuage. Les rues, les parcs et la mer sont dessinés d'après OpenStreetMap.

### À savoir
- Les hauteurs sont des **estimations, jamais des mesures**. Contrôle fait à Alger (${CONTROLE.date}) sur ${nombre(CONTROLE.batiments)} bâtiments dont OpenStreetMap donne le nombre d'étages : **${CONTROLE.ecart_moyen_m} m d'écart en moyenne**, un peu plus d'un étage. À ne pas utiliser pour un calcul de structure, un permis de construire ou une décision de sécurité.
- Les tours et les monuments sont mal rendus : le modèle de Google ne dépasse pas une centaine de mètres.
- Un bâtiment sans hauteur exploitable apparaît en gris et bas.
- Les volumes sont **simplifiés** : toits plats, façades droites, **sol plat** (ni les collines d'Alger, ni les gorges du Rhumel, ni la montagne au-dessus de Béjaïa).
- **En mode réaliste, les façades et leurs fenêtres sont illustratives** : aucune donnée libre ne décrit les vraies. La couleur d'un toit vient de pixels de 10 m : celle d'une petite maison est mêlée à celle de ses voisines. La largeur des rues est approximative.
- Une détection n'est pas un logement ; des bâtiments accolés peuvent être comptés ensemble, une construction récente peut manquer. Dans un port, un navire ou une grue peut être pris pour un bâtiment.
- Le périmètre est **calculé, pas officiel**. Il n'est pas celui des cartes de l'ONS de 2008, ni une limite administrative.

### Sources et licences
- Sirko, W. et al. (2021), *Continental-scale building detection from high resolution satellite imagery*, et (2023) *High-resolution building and road detection from Sentinel-2* : Google Open Buildings v3 et 2.5D Temporal, https://sites.research.google/open-buildings/, sous CC BY 4.0 ou ODbL 1.0 au choix (ODbL retenue ici).
- Noms des villes satellites : communes de GeoAlgeria par Yasser's studio, ODbL 1.0, https://geoalgeria.com
- Couleurs des toits et du sol : contient des données Copernicus Sentinel modifiées (${r.annee_couleurs}).
- Rues, parcs, eau et mer du mode réaliste : © contributeurs OpenStreetMap, ODbL 1.0, lus dans Overture Maps.
- Base publiée sous ODbL 1.0 : citez « Google Open Buildings, OpenStreetMap, GeoAlgeria, calcul data-dz ».
`;
  return {
    titre: {
      fr: "Les villes d'Algérie en 3D",
      en: "Algerian cities in 3D",
      ar: "مدن الجزائر بالأبعاد الثلاثية",
    },
    description: {
      fr: `${nombre(r.batiments)} bâtiments à explorer en 3D à ${villes}, avec la hauteur estimée de chaque bâtiment. Maquettes pour Blender, SketchUp et l'impression 3D. Hauteurs estimées par satellite en ${r.annee_hauteur} (Google Open Buildings).`,
      en: `${number(r.batiments)} buildings to explore in 3D in ${cities}, with the estimated height of every building. Models for Blender, SketchUp and 3D printing. Heights estimated from satellite in ${r.annee_hauteur} (Google Open Buildings).`,
      ar: `${r.batiments} مبنى للاستكشاف بالأبعاد الثلاثية في ${mudun}، مع الارتفاع المقدّر لكل مبنى. مجسمات لبرامج Blender وSketchUp والطباعة ثلاثية الأبعاد. ارتفاعات مقدّرة بالأقمار الصناعية سنة ${r.annee_hauteur} (Google Open Buildings).`,
    },
    readme,
    categorie_slug: "administratif",
    source_slug: "google-open-buildings",
    licence_code: "ODbL-1.0",
    licence_details:
      "Contours et hauteurs des bâtiments © Google Open Buildings v3 et 2.5D Temporal (CC BY 4.0 ou ODbL 1.0, ODbL retenue) ; noms des villes satellites © GeoAlgeria (Yasser's studio), ODbL 1.0 ; sol © contributeurs OpenStreetMap, ODbL 1.0 ; contient des données Copernicus Sentinel modifiées ; base publiée sous ODbL 1.0.",
    url_source: "https://sites.research.google/open-buildings/",
    mots_cles: ["bâtiments", "3D", "hauteur des bâtiments", "3D Tiles", "GLB", "OBJ", "STL", "Blender", "SketchUp", "maquette", "impression 3D", "architecture", "urbanisme", "Alger", "Oran", "Constantine", "Béjaïa", "agglomération", "jumeau numérique", "Google Open Buildings"],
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
const ATTENDUS: Record<(typeof VILLES)[number], [number, number]> = { alger: [500_000, 1_100_000], oran: [110_000, 260_000], constantine: [65_000, 160_000], bejaia: [30_000, 80_000] };
/** Bâtiments au moins dans le carré du centre : 11 000 à 17 000 en décembre 2026. */
const CENTRE_MIN = 5_000;
/** Tuiles de sol au moins : 111 à Béjaïa, la plus petite, en décembre 2026. */
const SOL_MIN = 60;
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
    if (!(ville.tuiles_sol >= SOL_MIN)) throw new Error(`${ville.ville} : ${ville.tuiles_sol} tuiles de sol (OpenStreetMap ou Sentinel-2 manquant ?).`);
    if (!(ville.centre_batiments >= CENTRE_MIN)) throw new Error(`${ville.ville} : ${ville.centre_batiments} bâtiments dans la maquette du centre (mauvais emplacement ?).`);
  }
  if (r.octets_max > TAILLE_MAX) throw new Error(`Un fichier dépasse 100 Mo (${Math.round(r.octets_max / 1e6)} Mo) : l'API le refuserait.`);
}
