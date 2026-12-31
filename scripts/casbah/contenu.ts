// « La Casbah d'Alger en 3D » (OpenStreetMap par Overture Maps, hauteurs Google, relief Copernicus) : textes de la
// fiche et contrôles avant publication, d'après le rapport de calculer.py. Testé par test/casbah.test.ts.

import { nombre, type FichierPublie } from "../commun/publication.js";

export const CODE = "casbah-3d";
export const SLUG = "casbah-alger-3d";
export const MIGRATION = "20270123000093";

/** Le modèle affiché sur la fiche, et la même en maquette pour les logiciels de 3D et l'impression. Rien d'autre : pas de tableau. */
export const FICHIERS: FichierPublie[] = [
  { nom: "modele-3d-casbah", formats: ["3tz"], principal: "3tz" },
  { nom: "casbah-maquette", formats: ["glb", "obj", "stl"] },
];

/** STL : même valeur que dans modele.py. */
const ECHELLE_IMPRESSION = 6_000;

export interface RapportCasbah {
  edition: string;
  annee_hauteur: number;
  rayon_m: number;
  batiments: number;
  batiments_autour: number;
  patios: number;
  perimetre_ha: number;
  part_avec_hauteur_pct: number;
  hauteur_mediane_m: number;
  altitude_min_m: number;
  altitude_max_m: number;
  grands_contours: number;
  part_grands_contours_pct: number;
  monuments: string[];
  monuments_absents: string[];
  octets_max: number;
  nb_lignes: Record<string, number>;
}

const number = (n: number) => n.toLocaleString("en-US");

export function champs(r: RapportCasbah) {
  const readme = `## La Casbah d'Alger en 3D

La Casbah posée sur sa colline, face à la mer : **${nombre(r.batiments)} bâtiments, ${nombre(r.patios)} cours et patios**, et le relief qui monte d'environ ${nombre(r.altitude_min_m)} à ${nombre(r.altitude_max_m)} m d'altitude. Les ${nombre(r.batiments_autour)} bâtiments voisins et ${r.monuments.length} monuments nommés complètent la maquette. La Casbah d'Alger est inscrite au patrimoine mondial de l'UNESCO depuis 1992.

### Fichiers
**Maquette à ouvrir dans un logiciel de 3D** : \`casbah-maquette\`, dans trois formats :

| Format | Pour |
|---|---|
| \`.glb\` | Blender, SketchUp et les moteurs de jeu (Unreal, Godot, Unity avec glTFast) : le plus léger, avec ses couleurs |
| \`.obj\` | 3ds Max, Maya, Cinema 4D, Rhino et la plupart des autres logiciels |
| \`.stl\` | Impression 3D : un disque de ${nombre((2 * r.rayon_m * 1000) / ECHELLE_IMPRESSION / 10)} cm, à l'échelle 1:${nombre(ECHELLE_IMPRESSION)}, avec son relief et son socle |

- Dans Blender : Fichier, Importer, glTF 2.0, puis choisir le \`.glb\`.
- GLB et OBJ sont en mètres. Altitude 0 : le niveau de la mer. Le nord est vers +Y dans Blender.
- Un objet pour la Casbah, un pour les quartiers autour, un par monument, un pour le relief et un pour la mer : on peut masquer, isoler ou modifier chacun.
- Chaque bâtiment est un volume fermé, comme le socle.

**Modèle pour le web et les globes 3D** : \`modele-3d-casbah\` (3D Tiles 1.1 dans une archive \`.3tz\`), affiché sur cette page. Chaque bâtiment porte son \`id\` OpenStreetMap, sa \`hauteur\` estimée en mètres (0 si elle est inconnue), sa \`surface\` au sol en m² et, pour un monument, son nom en français, en anglais et en arabe.

### Monuments nommés
${r.monuments.map((m) => `- ${m}`).join("\n")}

### Méthode
1. **Contours des bâtiments, patios et trait de côte** : dessinés par les contributeurs d'OpenStreetMap, repris du jeu ouvert d'Overture Maps (édition ${r.edition}). Les détections automatiques, peu fiables dans un quartier aussi serré, ne sont pas utilisées.
2. **Hauteurs** : médiane, dans le contour de chaque bâtiment, des hauteurs *Open Buildings 2.5D Temporal* de Google (${r.annee_hauteur}), calculées par un modèle à partir d'images Sentinel-2.
3. **Relief** : Copernicus DEM GLO-30 (30 m par pixel). Ce modèle passe sur les toits ; nous retirons ces bosses pour estimer le sol.
4. **Maquette** : un disque de ${nombre(2 * r.rayon_m)} m de diamètre. Chaque contour est élevé du sol jusqu'à un toit plat.

### À savoir
- **C'est une maquette de volumes, pas un relevé d'architecte** : ni façades, ni portes, ni terrasses, ni minarets, ni passages couverts. Rien n'a été inventé pour faire joli. À ne pas utiliser pour un projet de restauration, un calcul ou une décision de sécurité.
- **Hauteurs et relief sont des estimations par satellite**, jamais des mesures. ${nombre(r.part_avec_hauteur_pct)} % des bâtiments de la Casbah ont une hauteur estimée ; les autres prennent celle de leurs voisins, et leur fiche affiche « hauteur inconnue ».
- **Une partie de la haute Casbah est dessinée par pâtés de maisons**, pas maison par maison, dans OpenStreetMap : ${nombre(r.grands_contours)} grands contours, soit ${nombre(r.part_grands_contours_pct)} % de la surface bâtie. Le nombre de bâtiments est donc inférieur au nombre de maisons.
- **Le périmètre (${nombre(r.perimetre_ha)} ha) est celui d'OpenStreetMap**, plus petit que le site classé par l'UNESCO, et n'a rien d'officiel.
- Un contour ne dit rien de l'état d'un bâtiment, ni s'il est habité. Quelques cours peuvent manquer.
- Une erreur ou une maison qui manque ? Dis-le-nous en commentaire.

### Sources et licences
- Bâtiments, patios, noms, périmètre et trait de côte : © contributeurs OpenStreetMap, ODbL 1.0, https://www.openstreetmap.org/copyright, par Overture Maps Foundation, https://overturemaps.org
- Hauteurs : Google Open Buildings 2.5D Temporal, CC BY 4.0, https://sites.research.google/open-buildings/
- Relief : Copernicus DEM GLO-30, © DLR e.V. 2010-2014 et © Airbus Defence and Space GmbH 2014-2018, fourni dans le cadre de COPERNICUS par l'Union européenne et l'ESA ; tous droits réservés.
- Contient des données Copernicus Sentinel modifiées.
- Maquette publiée sous ODbL 1.0 : citez « © contributeurs OpenStreetMap, Google Open Buildings, Copernicus DEM, calcul data-dz ».
`;
  return {
    titre: { fr: "La Casbah d'Alger en 3D", en: "The Casbah of Algiers in 3D", ar: "قصبة الجزائر بالأبعاد الثلاثية" },
    description: {
      fr: `La maquette de la Casbah sur son vrai relief : ${nombre(r.batiments)} bâtiments, ${nombre(r.patios)} patios et ${r.monuments.length} monuments nommés, à explorer ou à ouvrir dans Blender. Contours OpenStreetMap, hauteurs et relief estimés par satellite.`,
      en: `A model of the Casbah on its real hillside: ${number(r.batiments)} buildings, ${number(r.patios)} courtyards and ${r.monuments.length} named monuments, to explore or open in Blender. OpenStreetMap outlines, heights and terrain estimated from satellite.`,
      ar: `مجسّم للقصبة على تضاريسها الحقيقية: ${r.batiments} مبنى و${r.patios} فناءً و${r.monuments.length} معلمًا بأسمائها، للاستكشاف أو للفتح في Blender. حدود المباني من OpenStreetMap، والارتفاعات والتضاريس مقدّرة بالأقمار الصناعية.`,
    },
    readme,
    categorie_slug: "culture-tourisme",
    source_slug: "openstreetmap",
    licence_code: "ODbL-1.0",
    licence_details:
      "Contours © contributeurs OpenStreetMap (ODbL 1.0), par Overture Maps ; hauteurs Google Open Buildings 2.5D Temporal (CC BY 4.0) ; relief Copernicus DEM GLO-30 © DLR e.V. 2010-2014 et © Airbus Defence and Space GmbH 2014-2018 ; contient des données Copernicus Sentinel modifiées ; maquette publiée sous ODbL 1.0.",
    url_source: "https://www.openstreetmap.org/copyright",
    mots_cles: ["Casbah", "Casbah d'Alger", "3D", "maquette", "modèle 3D", "GLB", "OBJ", "STL", "3D Tiles", "Blender", "SketchUp", "impression 3D", "architecture", "patrimoine", "UNESCO", "médina", "patio", "Ketchaoua", "Alger", "relief", "OpenStreetMap"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_enregistrements: r.batiments,
      annee_hauteur: r.annee_hauteur,
      edition_overture: r.edition,
      methode: "Contours OpenStreetMap (par Overture Maps) élevés à la hauteur médiane du produit Open Buildings 2.5D Temporal, posés sur le relief Copernicus DEM GLO-30 débarrassé des toits.",
    },
  };
}

export const resume = (r: RapportCasbah) => `La Casbah en 3D : ${nombre(r.batiments)} bâtiments, ${nombre(r.patios)} patios, ${r.monuments.length} monuments (Overture ${r.edition})`;

/** Ordres de grandeur de décembre 2026 (1 077 bâtiments, 385 patios, 20 ha), avec une large marge : OpenStreetMap évolue. */
const BATIMENTS: [number, number] = [800, 3_000];
const TAILLE_MAX = 100 * 1024 * 1024;

export function controler(r: RapportCasbah) {
  if (r.batiments < BATIMENTS[0] || r.batiments > BATIMENTS[1]) throw new Error(`${r.batiments} bâtiments dans la Casbah, hors de l'ordre de grandeur attendu.`);
  if (r.patios < 200) throw new Error(`Seulement ${r.patios} patios : contours remplacés par des blocs ?`);
  if (r.perimetre_ha < 12 || r.perimetre_ha > 80) throw new Error(`Périmètre de ${r.perimetre_ha} ha : contour changé dans OpenStreetMap, à vérifier.`);
  if (r.part_avec_hauteur_pct < 70) throw new Error(`Seulement ${r.part_avec_hauteur_pct} % des bâtiments ont une hauteur (raster manquant ?).`);
  if (r.hauteur_mediane_m < 6 || r.hauteur_mediane_m > 20) throw new Error(`Hauteur médiane invraisemblable (${r.hauteur_mediane_m} m).`);
  if (r.altitude_min_m < 5 || r.altitude_max_m > 160 || r.altitude_max_m - r.altitude_min_m < 40) throw new Error(`Relief invraisemblable (${r.altitude_min_m} à ${r.altitude_max_m} m).`);
  // Un contour redessiné change d'identifiant : on le corrige à la main dans monuments.py, sans publier une maquette muette.
  if (r.monuments_absents.length > 0) throw new Error(`Monuments introuvables dans OpenStreetMap : ${r.monuments_absents.join(", ")} (identifiants à revoir dans monuments.py).`);
  if (r.octets_max > TAILLE_MAX) throw new Error("Un fichier dépasse 100 Mo : l'API le refuserait.");
}
