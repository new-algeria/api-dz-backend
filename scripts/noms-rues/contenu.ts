// Les noms de rues de l'Algérie d'après OpenStreetMap (ODbL) : textes de la fiche et contrôles avant publication,
// calculés à partir du rapport de scripts/noms-rues/calculer.py. Testé par test/noms-rues.test.ts.

import { nombre } from "../commun/publication.js";

export const CODE = "noms-rues";
export const SLUG = "noms-de-rues";
export const MIGRATION = "20270127000097";

export const FICHIERS = [
  { nom: "noms-les-plus-portes", formats: ["json", "csv"], principal: "json" },
  { nom: "tous-les-noms", formats: ["json", "csv"] },
  { nom: "rues", formats: ["json", "csv"] },
  { nom: "noms-par-wilaya", formats: ["json", "csv"] },
  { nom: "couverture-wilayas", formats: ["json", "csv"] },
  { nom: "themes", formats: ["json", "csv"] },
] as const;

interface Nom {
  nom: string;
  nb_communes: number;
  nb_rues: number;
  nb_wilayas?: number;
}

export interface RapportNomsRues {
  genere_le: string;
  edition: string;
  date_osm: string | null;
  nb_rues: number;
  nb_noms: number;
  nb_communes: number;
  nb_wilayas: number;
  nb_ecritures: number;
  part_nommee_pct: number | null;
  premiers: Nom[];
  premiers_personnages: Nom[];
  premieres_femmes: Nom[];
  rues_femmes: number;
  rues_hommes: number;
  part_femmes_pct: number | null;
  wilayas_mieux_couvertes: { wilaya: string; part_nommee_pct: number | null }[];
  nb_lignes: Record<string, number>;
}

const dateFr = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso)) : null;
const pct = (n: number | null) => (n === null ? "une faible part" : `${nombre(n, 1)} %`);
const liste = (noms: Nom[]) => noms.map((n, i) => `${i + 1}. **${n.nom}** : ${nombre(n.nb_communes)} communes${n.nb_wilayas ? `, ${nombre(n.nb_wilayas)} wilayas` : ""}`);

export function champs(r: RapportNomsRues) {
  const date = dateFr(r.date_osm);
  const premier = r.premiers[0];
  const personne = r.premiers_personnages[0];
  const femme = r.premieres_femmes[0];
  const readme = [
    `# Les noms de rues de l'Algérie`,
    "",
    `Quel nom revient le plus dans les rues d'Algérie ? Cette donnée rassemble **${nombre(r.nb_rues)} rues** et **${nombre(r.nb_noms)} noms différents**, relevés dans ${nombre(r.nb_communes)} communes d'après OpenStreetMap${date ? ` (données du ${date})` : ""}.`,
    "",
    `Le nom le plus porté est **${premier.nom}**, présent dans ${nombre(premier.nb_communes)} communes. La personne la plus honorée est **${personne.nom}** (${nombre(personne.nb_communes)} communes).`,
    "",
    `## Les noms les plus portés`,
    "",
    ...liste(r.premiers.slice(0, 10)),
    "",
    `### Les personnes les plus honorées`,
    "",
    ...liste(r.premiers_personnages.slice(0, 10)),
    "",
    `### Et les femmes ?`,
    "",
    `Parmi les rues qui portent le nom d'une personne au prénom reconnu, **${pct(r.part_femmes_pct)}** honorent une femme (${nombre(r.rues_femmes)} rues sur ${nombre(r.rues_femmes + r.rues_hommes)}). La plus présente est **${femme.nom}** (${nombre(femme.nb_communes)} communes).`,
    "",
    `## Fichiers`,
    "",
    `- \`noms-les-plus-portes\` (principal) : les 50 personnes, dates et symboles qui reviennent dans le plus de communes, avec leur nom en arabe et, pour les plus connus, qui ils sont.`,
    `- \`tous-les-noms\` : tous les noms, avec leur rang, leur thème, le genre de la personne quand son prénom est reconnu, et les écritures regroupées.`,
    `- \`rues\` : chaque rue, avec son nom en français et en arabe, son type, sa commune, sa wilaya, sa longueur et sa position (\`lat\`, \`lon\`).`,
    `- \`noms-par-wilaya\` : les 20 premiers noms de chaque wilaya.`,
    `- \`couverture-wilayas\` : la part des rues qui ont un nom sur la carte, wilaya par wilaya.`,
    `- \`themes\` : les personnes, dates, lieux, équipements…`,
    "",
    `## À savoir avant de citer un chiffre`,
    "",
    `- **La plupart des rues n'ont pas encore de nom sur OpenStreetMap** : seulement ${pct(r.part_nommee_pct)} des kilomètres de rues. Ces chiffres décrivent les rues déjà renseignées, pas toutes les rues du pays. Dire « dans au moins ${nombre(premier.nb_communes)} communes ».`,
    `- **Ne pas comparer deux wilayas sans regarder la couverture** : une wilaya peut avoir peu de noms simplement parce que personne ne les a encore saisis. Les mieux renseignées sont ${r.wilayas_mieux_couvertes.slice(0, 3).map((w) => `${w.wilaya} (${pct(w.part_nommee_pct)})`).join(", ")}.`,
    `- Une rue est comptée une fois par commune : « Rue Didouche Mourad » et « Boulevard Didouche Mourad » dans la même commune font deux rues, mais une seule commune. Une longue route qui traverse plusieurs communes compte dans chacune.`,
    `- **Même nom ne veut pas toujours dire même personne** : deux « Rue Benali Mohamed » peuvent honorer deux chahids différents. Seuls les noms les plus portés ont été relus à la main.`,
    `- Le thème et le genre sont déduits du nom, par des règles prudentes : un nom douteux reste « Non classé », et le genre est vide si le prénom n'est pas reconnu.`,
    `- Les numéros de route, évitements, autoroutes, pistes et noms de cités sont écartés. Les rues numérotées (« Rue 12 ») restent dans \`rues\`, mais ne comptent pas comme des noms.`,
    "",
    `## Comment les écritures sont regroupées`,
    "",
    `Sur la carte, un même nom s'écrit de beaucoup de façons : « Rue 1er Novembre », « Avenue du 1er Novembre 1954 », « شارع أول نوفمبر »… Les ${nombre(r.nb_ecritures)} écritures relevées sont rapprochées en retirant le type de voie, les titres (chahid, colonel…) et les dates de vie, puis en comparant la prononciation, dans n'importe quel ordre (« Boudiaf Mohamed » = « Mohamed Boudiaf »). Le français et l'arabe sont reliés par les rues qui portent les deux. La colonne \`ecritures\` permet de vérifier chaque regroupement.`,
    "",
    `Il manque une rue près de chez toi ? Ajoute son nom sur [OpenStreetMap](https://www.openstreetmap.org/) : il apparaîtra ici à une prochaine mise à jour.`,
    "",
    `## Source et licence`,
    "",
    `© contributeurs OpenStreetMap, sous licence Open Database License (ODbL 1.0), par Overture Maps (édition ${r.edition}). Contours des communes et des wilayas : \`divisions-administratives\` (GeoAlgeria par Yasser's studio, ODbL). Regroupement et calcul data-dz, publiés sous ODbL 1.0.`,
  ].join("\n");

  return {
    titre: { fr: "Les noms de rues de l'Algérie", en: "Street names in Algeria", ar: "أسماء شوارع الجزائر" },
    description: {
      fr: `Quel nom revient le plus dans les rues d'Algérie ? ${nombre(r.nb_noms)} noms et ${nombre(r.nb_rues)} rues d'OpenStreetMap, en français et en arabe, avec leur commune. Seules les rues déjà nommées sur la carte sont comptées.`,
      en: `Which name comes up most often on Algerian streets? ${r.nb_noms.toLocaleString("en-US")} names and ${r.nb_rues.toLocaleString("en-US")} streets from OpenStreetMap, in French and Arabic, with their municipality. Only streets already named on the map are counted.`,
      ar: `ما هو الاسم الأكثر تكرارًا في شوارع الجزائر؟ ${r.nb_noms} اسمًا و${r.nb_rues} شارعًا من OpenStreetMap، بالفرنسية والعربية، مع البلدية. تُحتسب فقط الشوارع المسمّاة على الخريطة.`,
    },
    readme,
    categorie_slug: "culture-tourisme",
    source_slug: "openstreetmap",
    licence_code: "ODbL-1.0",
    licence_details: "© contributeurs OpenStreetMap (ODbL 1.0), par Overture Maps. Contours : GeoAlgeria (ODbL). Regroupement des noms par data-dz.",
    url_source: "https://www.openstreetmap.org/",
    mots_cles: ["noms de rues", "rues", "odonymie", "toponymie", "histoire", "mémoire", "chahid", "1er novembre", "avenues", "boulevards", "femmes", "OpenStreetMap"],
    wilayas: [],
    infos_source: {
      producteur: "Contributeurs OpenStreetMap",
      date_extrait: r.date_osm,
      nb_enregistrements: r.nb_noms,
      unite: "noms de rues",
      methode: "Voies nommées d'OpenStreetMap (Overture Maps) ; écritures regroupées par prononciation, français et arabe reliés ; une rue comptée une fois par commune",
    },
  };
}

export const resume = (r: RapportNomsRues) =>
  `${nombre(r.nb_noms)} noms, ${nombre(r.nb_rues)} rues dans ${nombre(r.nb_communes)} communes ; premier : ${r.premiers[0]?.nom} (${nombre(r.premiers[0]?.nb_communes ?? 0)} communes)`;

export function controler(r: RapportNomsRues) {
  if (r.nb_rues < 8_000 || r.nb_communes < 400) throw new Error(`Seulement ${r.nb_rues} rues dans ${r.nb_communes} communes : lecture incomplète ?`);
  if (r.nb_noms > r.nb_rues || r.nb_noms < 5_000) throw new Error(`${r.nb_noms} noms pour ${r.nb_rues} rues : regroupement anormal.`);
  // Trois noms qu'aucune mise à jour ne devrait faire sortir du haut du classement.
  const premiers = new Set(r.premiers.map((n) => n.nom));
  const absents = ["1er Novembre 1954", "Émir Abdelkader", "Colonel Amirouche"].filter((n) => !premiers.has(n));
  if (absents.length) throw new Error(`Absents des 15 premiers noms : ${absents.join(", ")}.`);
  if (r.part_nommee_pct === null || r.part_nommee_pct <= 0 || r.part_nommee_pct > 100) throw new Error(`Part des rues nommées invraisemblable : ${r.part_nommee_pct} %.`);
  if (!r.premieres_femmes.length || !r.premiers_personnages.length) throw new Error("Aucune personne reconnue.");
}
