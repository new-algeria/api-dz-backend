// Le réseau routier de l'Algérie d'après OpenStreetMap (ODbL) : textes de la fiche et contrôles avant publication,
// calculés à partir du rapport de scripts/routes/calculer.py. Testé par test/routes.test.ts.

import { nombre } from "../commun/publication.js";

export const CODE = "routes";
export const SLUG = "routes-algerie";
export const MIGRATION = "20261219000058";

export const FICHIERS = [
  { nom: "routes-wilayas", formats: ["json", "csv"], principal: "json" },
  { nom: "routes-communes", formats: ["json", "csv"] },
  { nom: "routes-nationale", formats: ["json", "csv"] },
  { nom: "grands-axes", formats: ["geojson"] },
] as const;

type Classe = "autoroutes" | "voies_express" | "routes_principales" | "routes_secondaires" | "routes_tertiaires" | "voies_locales" | "pistes";

export interface RapportRoutes {
  genere_le: string;
  date_extrait: string | null;
  nb_communes: number;
  nb_wilayas: number;
  surface_km2: number;
  km_par_classe: Record<Classe, number>;
  routes_km: number;
  routes_nationales_km: number;
  densite_km_pour_100km2: number | null;
  annee_population: number | null;
  routes_km_pour_1000_hab: number | null;
  hors_communes_km: number;
  nb_troncons_grands_axes: number;
  wilayas_les_plus_denses: { wilaya: string; densite_km_pour_100km2: number }[];
  wilayas_les_moins_denses: { wilaya: string; densite_km_pour_100km2: number }[];
  wilayas_plus_d_autoroutes: { wilaya: string; autoroutes_km: number }[];
  nb_lignes: Record<string, number>;
}

const km = (n: number) => `${nombre(n)} km`;
const dateFr = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso)) : null;

export function champs(r: RapportRoutes) {
  const c = r.km_par_classe;
  const grandes = c.autoroutes + c.voies_express + c.routes_principales;
  const date = dateFr(r.date_extrait);
  const readme = [
    `# Le réseau routier de l'Algérie`,
    "",
    `Combien de kilomètres de routes compte chaque wilaya, et chaque commune ? Cette donnée additionne, tronçon par tronçon, les routes cartographiées dans OpenStreetMap${date ? ` (extrait du ${date})` : ""}.`,
    "",
    `L'Algérie compte environ **${km(r.routes_km)} de routes et de rues** estimés dans OpenStreetMap, sans les pistes, dont ${km(c.autoroutes)} d'autoroutes, ` +
      `${km(c.voies_express)} de voies express et ${km(c.routes_principales)} de routes principales. S'y ajoutent ${km(c.pistes)} de pistes.` +
      (r.densite_km_pour_100km2 !== null ? ` Cela fait ${nombre(r.densite_km_pour_100km2, 1)} km de routes pour 100 km² de territoire.` : ""),
    "",
    `Les tronçons qui portent un numéro de route nationale (RN) totalisent ${km(r.routes_nationales_km)}.`,
    "",
    `## Les wilayas`,
    "",
    `Les wilayas où le réseau est le plus dense (km de routes pour 100 km²) :`,
    "",
    ...r.wilayas_les_plus_denses.map((w) => `- ${w.wilaya} : ${nombre(w.densite_km_pour_100km2, 1)} km`),
    "",
    `Les wilayas du Grand Sud, immenses et peu peuplées, ont naturellement un réseau bien moins dense : ` +
      r.wilayas_les_moins_denses.map((w) => `${w.wilaya} (${nombre(w.densite_km_pour_100km2, 1)} km)`).join(", ") + ".",
    "",
    `Les wilayas qui comptent le plus d'autoroutes : ` + r.wilayas_plus_d_autoroutes.map((w) => `${w.wilaya} (${km(w.autoroutes_km)})`).join(", ") + ".",
    "",
    `## Fichiers`,
    "",
    `- \`routes-wilayas\` (principal) : une ligne par wilaya, avec la longueur de chaque type de voie (\`autoroutes_km\`, \`voies_express_km\`, \`routes_principales_km\`, \`routes_secondaires_km\`, \`routes_tertiaires_km\`, \`voies_locales_km\`, \`pistes_km\`), le total sans les pistes (\`routes_km\`), les routes nationales, la densité pour 100 km²` +
      (r.annee_population ? ` et les km de routes pour 1 000 habitants (population ${r.annee_population}).` : "."),
    `- \`routes-communes\` : les mêmes colonnes pour les ${nombre(r.nb_communes)} communes, avec leur daïra, et les grandes routes (autoroutes, voies express, routes principales).`,
    `- \`routes-nationale\` : la longueur de chaque type de voie à l'échelle du pays et sa part du réseau.`,
    `- \`grands-axes\` (GeoJSON) : le tracé des autoroutes et des voies express, avec leur nom et leur numéro.`,
    "",
    `## À savoir`,
    "",
    `- Ce sont des **longueurs estimées** d'après OpenStreetMap, une carte collaborative : une route absente de la carte n'est pas comptée, et la couverture varie d'une région à l'autre (les rues des villes et les pistes du Sud sont les moins complètes).`,
    `- Une route à deux chaussées dessinées séparément (autoroutes, voies express) est comptée deux fois : ${km(grandes)} de grandes routes ne veut donc pas dire autant de kilomètres d'itinéraire.`,
    `- Le type de voie est celui choisi par les contributeurs (étiquette \`highway\`) : il suit l'importance de la route, pas toujours son classement officiel (route nationale, chemin de wilaya, chemin communal).`,
    `- Chaque tronçon est rangé dans la commune qui contient son milieu ; ${km(r.hors_communes_km)} tombent hors des contours des communes (côte, frontières) et ne sont comptés dans aucune commune.`,
    `- Ce n'est pas le chiffre officiel du ministère des Travaux publics.`,
    "",
    `## Source et licence`,
    "",
    `© contributeurs OpenStreetMap, sous licence Open Database License (ODbL 1.0), extrait Geofabrik. Contours des communes et des wilayas : \`divisions-administratives\` (GeoAlgeria par Yasser's studio, ODbL). Calcul data-dz, publié sous ODbL 1.0.`,
  ]
    .filter((ligne, i, lignes) => !(ligne === "" && lignes[i - 1] === ""))
    .join("\n");

  return {
    titre: { fr: "Le réseau routier de l'Algérie, wilaya par wilaya", en: "Algeria's road network, wilaya by wilaya", ar: "شبكة الطرق في الجزائر، ولاية بولاية" },
    description: {
      fr: `Combien de kilomètres de routes dans ta wilaya et ta commune ? Environ ${km(r.routes_km)} de routes estimés d'après OpenStreetMap, dont ${km(c.autoroutes)} d'autoroutes, détaillés par type de voie pour les 69 wilayas et les ${nombre(r.nb_communes)} communes.`,
      en: `How many kilometres of roads in your wilaya and commune? About ${Math.round(r.routes_km).toLocaleString("en-US")} km of roads estimated from OpenStreetMap, including ${Math.round(c.autoroutes).toLocaleString("en-US")} km of motorways, by road type for all 69 wilayas and ${r.nb_communes} communes.`,
      ar: `كم كيلومترًا من الطرق في ولايتك وبلديتك؟ نحو ${Math.round(r.routes_km)} كم من الطرق حسب تقدير OpenStreetMap، منها ${Math.round(c.autoroutes)} كم من الطرق السريعة، حسب نوع الطريق في 69 ولاية و${r.nb_communes} بلدية.`,
    },
    readme,
    categorie_slug: "transport",
    source_slug: "openstreetmap",
    licence_code: "ODbL-1.0",
    licence_details: "© contributeurs OpenStreetMap (ODbL 1.0). Contours : GeoAlgeria (ODbL). Longueurs calculées par data-dz.",
    url_source: "https://www.openstreetmap.org/",
    mots_cles: ["routes", "réseau routier", "autoroutes", "routes nationales", "pistes", "transport", "infrastructures", "OpenStreetMap", "communes"],
    wilayas: [],
    infos_source: {
      producteur: "Contributeurs OpenStreetMap",
      date_extrait: r.date_extrait,
      nb_enregistrements: Math.round(r.routes_km),
      unite: "km",
      methode: "Longueur des voies highway d'OpenStreetMap, rangées par commune (milieu de chaque tronçon)",
    },
  };
}

export const resume = (r: RapportRoutes) =>
  `${nombre(r.routes_km)} km de routes (hors pistes), dont ${nombre(r.km_par_classe.autoroutes)} km d'autoroutes`;

export function controler(r: RapportRoutes) {
  if (r.nb_wilayas !== 69) throw new Error(`${r.nb_wilayas} wilayas au lieu de 69.`);
  if (r.routes_km < 50_000 || r.routes_km > 1_000_000) throw new Error(`${r.routes_km} km de routes : total invraisemblable.`);
  if (r.km_par_classe.autoroutes < 1_000 || r.km_par_classe.autoroutes > 10_000) throw new Error(`${r.km_par_classe.autoroutes} km d'autoroutes : invraisemblable.`);
  if (r.hors_communes_km > (r.routes_km + r.km_par_classe.pistes) * 0.02) throw new Error(`${r.hors_communes_km} km hors des communes : contours mal lus ?`);
  if (r.nb_troncons_grands_axes < 100) throw new Error(`${r.nb_troncons_grands_axes} tronçons de grands axes : trop peu.`);
}
