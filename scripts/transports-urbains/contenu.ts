// Métro, tramways et téléphériques de l'Algérie d'après OpenStreetMap (ODbL) : textes de la fiche et contrôles avant
// publication, calculés à partir du rapport de scripts/transports-urbains/calculer.py. Testé par test/transports-urbains.test.ts.

import { nombre } from "../commun/publication.js";

export const CODE = "transports-urbains";
export const SLUG = "transports-urbains-algerie";
export const MIGRATION = "20270101000071";

export const FICHIERS = [
  { nom: "lignes", formats: ["geojson"], principal: "geojson" },
  { nom: "lignes-tableau", formats: ["json", "csv"] },
  { nom: "stations", formats: ["geojson"] },
  { nom: "transports-wilayas", formats: ["json", "csv"] },
] as const;

type Mode = "metro" | "tramway" | "telepherique";

export interface RapportTransports {
  genere_le: string;
  date_extrait: string | null;
  nb_lignes_total: number;
  lignes_par_mode: Record<Mode, number>;
  km_par_mode: Record<Mode, number>;
  stations_par_mode: Record<Mode, number>;
  nb_lignes_sans_relation: number;
  wilayas: { wilaya: string; code_wilaya: string; total_km: number }[];
  lignes: { nom: string; mode: string; wilaya: string | null; longueur_km: number; nb_stations: number | null }[];
  nb_lignes: Record<string, number>;
}

const km = (n: number) => `${nombre(n, 1)} km`;
const dateFr = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso)) : null;
const pluriel = (n: number, un: string, plusieurs: string) => `${nombre(n)} ${n > 1 ? plusieurs : un}`;

/** « Tramway de Sétif (Sétif, 15,2 km, 26 stations) » */
const decrire = (l: RapportTransports["lignes"][number]) =>
  `${l.nom}${l.wilaya && !l.nom.includes(l.wilaya) ? ` (${l.wilaya})` : ""} : ${km(l.longueur_km)}${l.nb_stations ? `, ${pluriel(l.nb_stations, "station", "stations")}` : ""}`;

export function champs(r: RapportTransports) {
  const date = dateFr(r.date_extrait);
  const n = r.lignes_par_mode;
  const parMode = (libelle: string, mode: string) => {
    const lignes = r.lignes.filter((l) => l.mode === mode);
    return lignes.length ? [`### ${libelle}`, "", ...lignes.map((l) => `- ${decrire(l)}`), ""] : [];
  };
  const villes = r.wilayas.map((w) => w.wilaya);
  const readme = [
    `# Métro, tramways et téléphériques de l'Algérie`,
    "",
    `Où passent le métro, les tramways et les téléphériques des villes algériennes ? Cette donnée rassemble leur tracé, leurs stations et leur longueur, ligne par ligne, d'après OpenStreetMap${date ? ` (extrait du ${date})` : ""}.`,
    "",
    `On y compte **${pluriel(r.nb_lignes_total, "ligne", "lignes")}** dans ${pluriel(villes.length, "wilaya", "wilayas")} : ` +
      `${pluriel(n.metro, "ligne de métro", "lignes de métro")} (${km(r.km_par_mode.metro)}), ${pluriel(n.tramway, "ligne de tramway", "lignes de tramway")} (${km(r.km_par_mode.tramway)}) ` +
      `et ${pluriel(n.telepherique, "téléphérique", "téléphériques")} (${km(r.km_par_mode.telepherique)}).`,
    "",
    `## Les lignes`,
    "",
    ...parMode("Métro", "Métro"),
    ...parMode("Tramways", "Tramway"),
    ...parMode("Téléphériques", "Téléphérique"),
    `## Fichiers`,
    "",
    `- \`lignes\` (principal, GeoJSON) : le tracé de chaque ligne, avec son nom, son mode, sa wilaya, sa longueur, son nombre de stations, son exploitant et sa couleur quand ils sont renseignés.`,
    `- \`lignes-tableau\` : les mêmes informations sans le tracé, à ouvrir dans un tableur.`,
    `- \`stations\` (GeoJSON) : ${pluriel(r.nb_lignes.stations ?? 0, "station", "stations")} de métro, de tramway et de téléphérique, avec leur commune et leur wilaya.`,
    `- \`transports-wilayas\` : une ligne par wilaya desservie, avec les kilomètres et le nombre de lignes de chaque mode, et le nombre de stations.`,
    "",
    `## À savoir`,
    "",
    `- Ce sont des **longueurs estimées** d'après OpenStreetMap, une carte collaborative : la longueur d'une ligne est celle de son plus long trajet dans un sens, mesurée sur son tracé (les deux voies d'un tramway ne sont pas comptées deux fois). Elle peut différer de quelques centaines de mètres des chiffres des exploitants.`,
    `- Une ligne ou une station qui n'est pas encore cartographiée n'apparaît pas, et les lignes en travaux ne sont pas comptées.` +
      (r.nb_lignes_sans_relation ? ` ${pluriel(r.nb_lignes_sans_relation, "ligne n'est", "lignes ne sont")} connue${r.nb_lignes_sans_relation > 1 ? "s" : ""} que par ses voies (\`ligne_nommee\` à faux) : sa longueur additionne alors toutes ses voies et peut être surestimée.` : ""),
    `- Une station qui a un arrêt par quai ou par sens n'est comptée qu'une fois (même nom, même mode, même wilaya).`,
    `- Les trains de banlieue de la SNTF ne sont pas dans cette donnée.`,
    "",
    `## Source et licence`,
    "",
    `© contributeurs OpenStreetMap, sous licence Open Database License (ODbL 1.0), extrait Geofabrik. Contours des communes et des wilayas : \`divisions-administratives\` (GeoAlgeria par Yasser's studio, ODbL). Calcul data-dz, publié sous ODbL 1.0.`,
  ]
    .filter((ligne, i, lignes) => !(ligne === "" && lignes[i - 1] === ""))
    .join("\n");

  return {
    titre: { fr: "Métro, tramways et téléphériques de l'Algérie", en: "Metro, trams and cable cars in Algeria", ar: "المترو والترامواي والتلفريك في الجزائر" },
    description: {
      fr: `Le tracé, les stations et la longueur des ${pluriel(r.nb_lignes_total, "ligne", "lignes")} de métro, de tramway et de téléphérique des villes algériennes, d'après OpenStreetMap, dans ${pluriel(villes.length, "wilaya", "wilayas")}.`,
      en: `Route, stations and length of the ${r.nb_lignes_total} metro, tram and cable car lines of Algerian cities, from OpenStreetMap, in ${villes.length} wilayas.`,
      ar: `مسار ومحطات وطول ${r.nb_lignes_total} خطًا للمترو والترامواي والتلفريك في المدن الجزائرية، حسب OpenStreetMap، في ${villes.length} ولاية.`,
    },
    readme,
    categorie_slug: "transport",
    source_slug: "openstreetmap",
    licence_code: "ODbL-1.0",
    licence_details: "© contributeurs OpenStreetMap (ODbL 1.0). Contours : GeoAlgeria (ODbL). Longueurs calculées par data-dz.",
    url_source: "https://www.openstreetmap.org/",
    mots_cles: ["métro", "tramway", "téléphérique", "transports en commun", "transport urbain", "stations", "mobilité", "OpenStreetMap"],
    wilayas: r.wilayas.map((w) => w.code_wilaya),
    infos_source: {
      producteur: "Contributeurs OpenStreetMap",
      date_extrait: r.date_extrait,
      nb_enregistrements: r.nb_lignes_total,
      unite: "lignes",
      methode: "Relations route=subway|tram|light_rail (une ligne par route_master), voies aerialway, stations ; longueur du plus long trajet dans un sens",
    },
  };
}

export const resume = (r: RapportTransports) =>
  `${r.nb_lignes_total} lignes (${r.lignes_par_mode.metro} métro, ${r.lignes_par_mode.tramway} tramway, ${r.lignes_par_mode.telepherique} téléphérique), ` +
  `${nombre(r.km_par_mode.metro + r.km_par_mode.tramway + r.km_par_mode.telepherique, 1)} km`;

export function controler(r: RapportTransports) {
  if (r.lignes_par_mode.metro < 1 || !r.lignes.some((l) => l.mode === "Métro" && l.wilaya === "Alger")) throw new Error("Pas de ligne de métro à Alger : extrait incomplet ?");
  if (r.lignes_par_mode.tramway < 4) throw new Error(`Seulement ${r.lignes_par_mode.tramway} lignes de tramway.`);
  const trop = r.lignes.filter((l) => l.longueur_km > 60 || l.longueur_km < 0.2);
  if (trop.length) throw new Error(`Longueurs invraisemblables : ${trop.map((l) => `${l.nom} ${l.longueur_km} km`).join(", ")}`);
  const stations = r.stations_par_mode.metro + r.stations_par_mode.tramway;
  if (stations < 30) throw new Error(`Seulement ${stations} stations de métro et de tramway.`);
}
