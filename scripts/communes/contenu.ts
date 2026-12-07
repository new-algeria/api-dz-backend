// Textes des deux données « par commune » à partir des rapport.json de calculer.py
// (fonctions pures, testées dans test/communes.test.ts).
//
//   population   → population-communes   (WorldPop, contours et codes postaux GeoAlgeria)
//   acces-soins  → acces-soins-communes  (Malaria Atlas Project, pondéré par la population WorldPop)
//   acces-villes → acces-villes-communes (Malaria Atlas Project 2015, pondéré par la population WorldPop)

import type { FichierPublie } from "../commun/publication.js";
import { nombre } from "../commun/publication.js";

export const MIGRATION = "20261216000055";
export type Calcul = "population" | "acces-soins" | "acces-villes";
export const CALCULS: readonly Calcul[] = ["population", "acces-soins", "acces-villes"];
/** Migration qui crée la synchronisation de chaque calcul. */
export const MIGRATIONS: Record<Calcul, string> = { population: "20261216000055", "acces-soins": "20261216000055", "acces-villes": "20261219000058" };

const number = (n: number, d = 0) => n.toLocaleString("en-US", { maximumFractionDigits: d });
const liste = (noms: string[]) => (noms.length < 2 ? noms.join("") : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`);
/** « 9 min », « 1 h 17 », « 8 h ». */
export function duree(minutes: number | null | undefined): string {
  if (minutes == null) return "—";
  if (minutes < 60) return `${nombre(minutes, 0)} min`;
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

const MENTION_GEOALGERIA =
  "Contours, noms, daïras et codes postaux des communes : donnée `divisions-administratives` de data-dz, fichier `commune-boundaries` (Données : GeoAlgeria par Yasser's studio, https://geoalgeria.com, ODbL 1.0).";

// --- Population ---------------------------------------------------------------------------------------------------

type Commune = { commune: string; wilaya: string };
export interface RapportPopulation {
  premiere_annee: number;
  derniere_annee: number;
  annee_reference: number;
  derniere_annee_estimee: number;
  nb_communes: number;
  nb_codes_postaux: number;
  population_reference: number;
  part_hors_communes_pct: number | null;
  surface_totale_km2: number;
  communes_plus_100000: number;
  communes_moins_5000: number;
  mediane_population: number;
  plus_peuplees: (Commune & Record<string, number | string>)[];
  moins_peuplees: (Commune & Record<string, number | string>)[];
  plus_denses: (Commune & { densite_hab_km2: number })[];
  plus_forte_croissance: (Commune & Record<string, number | string>)[];
  nb_lignes: Record<string, number>;
}

export function champsPopulation(r: RapportPopulation) {
  const a = r.annee_reference;
  const cle = `population_${a}`;
  const avec = (c: Commune & Record<string, number | string>, valeur: string) => `${c.commune} (${c.wilaya}, ${valeur})`;
  const peuplees = liste(r.plus_peuplees.slice(0, 5).map((c) => avec(c, `${nombre(Number(c[cle]))} hab.`)));
  const denses = liste(r.plus_denses.slice(0, 3).map((c) => avec(c, `${nombre(c.densite_hab_km2)} hab./km²`)));
  const readme = `## Population et code postal de chaque commune

Les **${nombre(r.nb_communes)} communes** de l'Algérie avec, pour chacune, sa population estimée de ${r.premiere_annee} à ${r.derniere_annee}, sa surface, sa densité, sa daïra, sa wilaya et son **code postal** (${nombre(r.nb_codes_postaux)} communes sur ${nombre(r.nb_communes)}).

En ${a}, la moitié des communes compte moins de ${nombre(r.mediane_population)} habitants. ${r.communes_plus_100000} communes dépassent 100 000 habitants et ${r.communes_moins_5000} en comptent moins de 5 000.
Les plus peuplées : ${peuplees}. Les plus denses : ${denses}.

### Fichiers
- \`population-communes\` (principal, GeoJSON) : contour de chaque commune avec sa population en ${r.premiere_annee}, ${a} et ${r.derniere_annee}, son évolution, sa surface, sa densité, son rang national, sa daïra, sa wilaya et son code postal.
- \`population-communes-tableau\` : les mêmes colonnes, sans les contours (Excel, CSV).
- \`population-communes-annuelle\` : une ligne par commune et par année (${r.premiere_annee}–${r.derniere_annee}), colonne \`type\` « estimation » ou « projection ».
- \`population-communes-nationale\` : pour tout le pays, population totale, nombre de communes de plus de 100 000 et de moins de 5 000 habitants, chaque année.

### Méthode
Les grilles WorldPop (cellules de 100 m, population répartie sur les zones bâties) sont additionnées à l'intérieur du contour de chaque commune. ${MENTION_GEOALGERIA} Surfaces calculées sur la sphère terrestre à partir des contours, qui sont simplifiés : ${nombre(r.surface_totale_km2)} km² au total, un peu moins que la superficie officielle de l'Algérie (2 381 741 km²) ; les densités sont donc légèrement surestimées. ${r.part_hors_communes_pct != null ? `${nombre(r.part_hors_communes_pct, 2)} % de la population des grilles tombe hors des contours (côtes, frontières) et n'est rangée dans aucune commune.` : ""}

### À savoir
- Ce sont des **estimations par modèle**, pas les chiffres d'un recensement de l'ONS : WorldPop part de recensements et d'images satellite pour répartir la population. Elles peuvent s'écarter des chiffres officiels, surtout pour les petites communes et les communes qui grandissent vite.
- Les années après ${r.derniere_annee_estimee} sont des **projections**.
- L'évolution d'une année à l'autre suit surtout la tendance nationale du modèle : elle ne permet pas de classer les communes selon leur croissance réelle (seul un recensement le peut).
- Un code postal par commune : celui de son bureau principal. Les grandes villes ont d'autres codes pour leurs quartiers, qui ne sont pas listés ici.
- Les codes de commune (\`code_commune\`) suivent l'ancien découpage en 48 wilayas ; \`code_wilaya\` suit le découpage actuel en 69 wilayas.

### Sources et licences
- Population : WorldPop, université de Southampton, *Global 2 (R2025A v1)*, CC BY 4.0, ${"https://doi.org/10.5258/SOTON/WP00839"}
- Contours, noms et codes postaux : GeoAlgeria (Yasser's studio), ODbL 1.0, https://geoalgeria.com
- Base publiée sous ODbL 1.0 (elle contient les contours et les codes postaux de GeoAlgeria).
`;
  return {
    titre: {
      fr: "Population et code postal de chaque commune",
      en: "Population and postal code of every municipality",
      ar: "عدد السكان والرمز البريدي لكل بلدية",
    },
    description: {
      fr: `Les ${nombre(r.nb_communes)} communes d'Algérie avec leur population estimée de ${r.premiere_annee} à ${r.derniere_annee} (WorldPop), leur surface, leur densité, leur daïra, leur wilaya et leur code postal, sur une carte. ${r.communes_plus_100000} communes dépassent 100 000 habitants en ${a}.`,
      en: `All ${number(r.nb_communes)} Algerian municipalities with their estimated population from ${r.premiere_annee} to ${r.derniere_annee} (WorldPop), area, density, daïra, wilaya and postal code, on a map. ${r.communes_plus_100000} municipalities have more than 100,000 inhabitants in ${a}.`,
      ar: `بلديات الجزائر الـ${r.nb_communes} مع عدد سكانها المقدّر من ${r.premiere_annee} إلى ${r.derniere_annee} (WorldPop)، ومساحتها وكثافتها ودائرتها وولايتها ورمزها البريدي، على خريطة.`,
    },
    readme,
    categorie_slug: "administratif",
    source_slug: "worldpop",
    licence_code: "ODbL-1.0",
    licence_details: "Population © WorldPop (université de Southampton), CC BY 4.0 ; contours, noms et codes postaux © GeoAlgeria (Yasser's studio), ODbL 1.0 ; base publiée sous ODbL 1.0.",
    url_source: "https://hub.worldpop.org/geodata/listing?id=135",
    mots_cles: ["population", "communes", "code postal", "codes postaux", "densité", "daïra", "WorldPop", "démographie"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_enregistrements: r.nb_communes,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: r.derniere_annee_estimee,
      derniere_annee_projetee: r.derniere_annee,
      annee_reference: a,
      population_reference: r.population_reference,
      nb_codes_postaux: r.nb_codes_postaux,
      methode: "Grilles WorldPop R2025A (100 m, contraintes aux zones bâties) additionnées dans les contours des communes GeoAlgeria.",
    },
  };
}

// --- Accès aux soins ----------------------------------------------------------------------------------------------

type Metriques = {
  temps_voiture_minutes: number | null;
  temps_pied_minutes: number | null;
  part_voiture_plus_30min_pct: number | null;
  part_voiture_plus_60min_pct: number | null;
  part_pied_plus_60min_pct: number | null;
  part_pied_plus_120min_pct: number | null;
};
export interface RapportAccesSoins {
  annee_etablissements: number;
  annee_population: number;
  nb_communes: number;
  population: number;
  part_population_sans_estimation_pct: number | null;
  national: Metriques;
  population_voiture_plus_60min: number;
  population_voiture_plus_30min: number;
  communes_moyenne_plus_60min: number;
  communes_les_plus_eloignees: (Commune & { temps_voiture_minutes: number })[];
  wilayas_les_plus_eloignees: { wilaya: string; temps_voiture_minutes: number; part_voiture_plus_60min_pct: number }[];
  wilayas_les_mieux_desservies: { wilaya: string; temps_voiture_minutes: number; part_voiture_plus_30min_pct: number }[];
  nb_lignes: Record<string, number>;
}

export function champsAccesSoins(r: RapportAccesSoins) {
  const n = r.national;
  const loin = liste(r.wilayas_les_plus_eloignees.slice(0, 3).map((w) => `${w.wilaya} (${duree(w.temps_voiture_minutes)} en moyenne)`));
  const pres = liste(r.wilayas_les_mieux_desservies.slice(0, 3).map((w) => `${w.wilaya} (${duree(w.temps_voiture_minutes)})`));
  const communes = liste(r.communes_les_plus_eloignees.slice(0, 3).map((c) => `${c.commune} (${c.wilaya}, ${duree(c.temps_voiture_minutes)})`));
  const readme = `## Temps de trajet jusqu'à l'hôpital ou la clinique le plus proche

En moyenne, un habitant de l'Algérie est à **${duree(n.temps_voiture_minutes)} en voiture** de l'hôpital ou de la clinique le plus proche, et à **${duree(n.temps_pied_minutes)} à pied**.
**${nombre(r.population_voiture_plus_60min)} personnes** (${nombre(n.part_voiture_plus_60min_pct ?? 0, 1)} %) vivent à plus d'une heure de route, et ${nombre(n.part_pied_plus_60min_pct ?? 0, 1)} % à plus d'une heure de marche.
Les wilayas où le trajet est le plus long : ${loin}. Les mieux desservies : ${pres}.
Communes les plus éloignées (plus de 1 000 habitants) : ${communes}.

### Fichiers
- \`acces-soins-communes\` (principal, GeoJSON) : contour de chaque commune avec la population ${r.annee_population}, le temps moyen en voiture et à pied, et la part des habitants à plus de 30 min et 1 h de route, à plus de 1 h et 2 h de marche.
- \`acces-soins-communes-tableau\` : les mêmes colonnes, sans les contours (Excel, CSV).
- \`acces-soins-wilayas\` : les mêmes mesures pour chacune des 69 wilayas.
- \`acces-soins-nationale\` : population par tranche de temps de trajet (moins de 15 min, 15 à 30 min, 30 min à 1 h, 1 à 2 h, plus de 2 h), en voiture et à pied.

### Méthode
Le Malaria Atlas Project a calculé, pour chaque carré d'environ 1 km de la planète, le temps de trajet jusqu'à l'hôpital ou la clinique le plus proche, en voiture (routes, voies ferrées) et à pied (5 km/h sur les routes), d'après les établissements recensés mi-${r.annee_etablissements} dans OpenStreetMap (healthsites.io), Google Maps et la base des établissements de santé publics d'Afrique (Maina et al., 2019). Chaque carré est pondéré par sa population WorldPop ${r.annee_population} (100 m) : le temps d'une commune est celui de ses habitants, pas celui de son désert. ${MENTION_GEOALGERIA}

### À savoir
- Ce sont des **estimations par modèle** : on suppose que chacun se déplace à la vitesse optimale (voiture disponible, routes praticables, pas d'embouteillage) ; la réalité est souvent plus longue.
- Seuls les **hôpitaux et cliniques** recensés en ${r.annee_etablissements} comptent, pas les pharmacies ni les salles de soins. Un établissement absent de ces listes ou ouvert depuis rallonge le temps calculé : pour les communes très isolées du Grand Sud, le chiffre peut être surestimé.
- Le temps dit où se trouve l'établissement le plus proche, pas s'il offre le soin recherché (urgences, maternité, spécialiste).
- ${r.part_population_sans_estimation_pct != null ? `${nombre(r.part_population_sans_estimation_pct, 1)} % de la population tombe sur des cellules sans estimation (bord de mer) et n'entre pas dans les moyennes.` : ""}

### Sources et licences
- Weiss, D. J. et al. (2020). *Global maps of travel time to healthcare facilities*. Nature Medicine 26, 1835–1838. Cartes du Malaria Atlas Project, CC BY 3.0 (adaptées : moyennes par commune).
- Population : WorldPop, université de Southampton, *Global 2 (R2025A v1)*, CC BY 4.0, https://doi.org/10.5258/SOTON/WP00839
- Contours des communes : GeoAlgeria (Yasser's studio), ODbL 1.0, https://geoalgeria.com — base publiée sous ODbL 1.0.
`;
  return {
    titre: {
      fr: "Accès aux soins : temps de trajet jusqu'à l'hôpital, commune par commune",
      en: "Access to healthcare: travel time to the nearest hospital, by municipality",
      ar: "الوصول إلى العلاج: مدة التنقل إلى أقرب مستشفى، حسب البلدية",
    },
    description: {
      fr: `Temps de trajet moyen des habitants de chaque commune jusqu'à l'hôpital ou la clinique le plus proche, en voiture et à pied (Malaria Atlas Project, pondéré par la population WorldPop). ${nombre(r.population_voiture_plus_60min)} personnes vivent à plus d'une heure de route d'un établissement de santé.`,
      en: `Average travel time of the inhabitants of every municipality to the nearest hospital or clinic, by car and on foot (Malaria Atlas Project, weighted by WorldPop population). ${number(r.population_voiture_plus_60min)} people live more than an hour's drive from a healthcare facility.`,
      ar: `متوسط مدة تنقل سكان كل بلدية إلى أقرب مستشفى أو عيادة، بالسيارة ومشيًا (Malaria Atlas Project، مرجّح بعدد السكان WorldPop). يعيش ${r.population_voiture_plus_60min} شخص على بعد أكثر من ساعة بالسيارة من مؤسسة صحية.`,
    },
    readme,
    categorie_slug: "sante",
    source_slug: "malaria-atlas-project",
    licence_code: "ODbL-1.0",
    licence_details:
      "Temps de trajet © Malaria Atlas Project (Weiss et al., 2020), CC BY 3.0, adaptés ; population © WorldPop, CC BY 4.0 ; contours © GeoAlgeria (Yasser's studio), ODbL 1.0 ; base publiée sous ODbL 1.0.",
    url_source: "https://data.malariaatlas.org/",
    mots_cles: ["santé", "accès aux soins", "hôpitaux", "temps de trajet", "communes", "désert médical", "Malaria Atlas Project"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_enregistrements: r.nb_communes,
      annee_etablissements: r.annee_etablissements,
      annee_population: r.annee_population,
      temps_voiture_minutes: n.temps_voiture_minutes,
      temps_pied_minutes: n.temps_pied_minutes,
      population_voiture_plus_60min: r.population_voiture_plus_60min,
      methode: "Cartes Malaria Atlas Project 2019 (≈ 1 km) moyennées dans chaque commune, pondérées par la population WorldPop (100 m).",
    },
  };
}

// --- Accès aux villes ---------------------------------------------------------------------------------------------

type MetriquesVilles = { temps_ville_minutes: number | null; part_plus_30min_pct: number | null; part_plus_60min_pct: number | null; part_plus_120min_pct: number | null };
export interface RapportAccesVilles {
  annee_reseau: number;
  annee_population: number;
  nb_communes: number;
  population: number;
  part_population_sans_estimation_pct: number | null;
  national: MetriquesVilles;
  population_plus_60min: number;
  population_plus_120min: number;
  population_moins_30min: number;
  communes_moyenne_plus_60min: number;
  communes_les_plus_eloignees: (Commune & { temps_ville_minutes: number })[];
  wilayas_les_plus_eloignees: { wilaya: string; temps_ville_minutes: number; part_plus_60min_pct: number }[];
  wilayas_les_mieux_reliees: { wilaya: string; temps_ville_minutes: number; part_plus_30min_pct: number }[];
  nb_lignes: Record<string, number>;
}

export function champsAccesVilles(r: RapportAccesVilles) {
  const n = r.national;
  const loin = liste(r.wilayas_les_plus_eloignees.slice(0, 3).map((w) => `${w.wilaya} (${duree(w.temps_ville_minutes)})`));
  const court = (t: number) => (t < 1 ? "moins d'une minute" : duree(t));
  const pres = liste(r.wilayas_les_mieux_reliees.slice(0, 3).map((w) => `${w.wilaya} (${court(w.temps_ville_minutes)})`));
  const communes = liste(r.communes_les_plus_eloignees.slice(0, 3).map((c) => `${c.commune} (${c.wilaya}, ${duree(c.temps_ville_minutes)})`));
  const partMoins30 = r.population ? (r.population_moins_30min / r.population) * 100 : 0;
  const readme = `## Temps de trajet jusqu'à la ville la plus proche

En moyenne, un habitant de l'Algérie est à **${duree(n.temps_ville_minutes)}** d'une ville de 50 000 habitants ou plus. **${nombre(r.population_moins_30min)} personnes** (${nombre(partMoins30, 1)} %) y sont en moins d'une demi-heure, mais **${nombre(r.population_plus_60min)}** (${nombre(n.part_plus_60min_pct ?? 0, 1)} %) vivent à plus d'une heure, dont ${nombre(r.population_plus_120min)} à plus de deux heures.
Les wilayas les plus éloignées d'une grande ville : ${loin}. Les mieux reliées : ${pres}.
Communes les plus isolées (plus de 1 000 habitants) : ${communes}.

### Fichiers
- \`acces-villes-communes\` (principal, GeoJSON) : contour de chaque commune avec sa population ${r.annee_population}, le temps de trajet moyen de ses habitants jusqu'à la ville la plus proche et la part d'entre eux à plus de 30 min, 1 h et 2 h.
- \`acces-villes-communes-tableau\` : les mêmes colonnes, sans les contours (Excel, CSV).
- \`acces-villes-wilayas\` : les mêmes mesures pour chacune des 69 wilayas.
- \`acces-villes-nationale\` : population par tranche de temps de trajet (moins de 15 min, 15 à 30 min, 30 min à 1 h, 1 à 2 h, plus de 2 h).

### Méthode
Le Malaria Atlas Project a calculé, pour chaque carré d'environ 1 km de la planète, le temps de trajet le plus court jusqu'au centre urbain de **50 000 habitants ou plus** le plus proche, d'après les routes (OpenStreetMap, Google), les voies ferrées, les fleuves, le relief et l'occupation du sol de ${r.annee_reseau} (Weiss et al., 2018). Chaque carré est pondéré par sa population WorldPop ${r.annee_population} (100 m) : le temps d'une commune est celui de ses habitants, pas celui de son désert. ${MENTION_GEOALGERIA}

### À savoir
- Ce sont des **estimations par modèle**, pour la situation de ${r.annee_reseau} : vitesse optimale (voiture sur les routes, marche ailleurs), sans embouteillage. Les routes ouvertes depuis (autoroutes, rocades, route transsaharienne) ne sont pas prises en compte.
- Une « ville » est un centre urbain de 50 000 habitants ou plus selon les données mondiales de ${r.annee_reseau} : un chef-lieu plus petit, même important pour sa région, ne compte pas. C'est pourquoi certaines communes du Grand Sud affichent plusieurs heures de trajet.
- Le temps est mesuré jusqu'au centre urbain, pas jusqu'à un service précis (hôpital, université, administration). Pour l'hôpital, voir la donnée \`acces-soins-communes\`.
- ${r.part_population_sans_estimation_pct != null ? `${nombre(r.part_population_sans_estimation_pct, 1)} % de la population tombe sur des cellules sans estimation (bord de mer) et n'entre pas dans les moyennes.` : ""}

### Sources et licences
- Weiss, D. J. et al. (2018). *A global map of travel time to cities to assess inequalities in accessibility in 2015*. Nature 553, 333–336. Carte du Malaria Atlas Project, CC BY 3.0 (adaptée : moyennes par commune).
- Population : WorldPop, université de Southampton, *Global 2 (R2025A v1)*, CC BY 4.0, https://doi.org/10.5258/SOTON/WP00839
- Contours des communes : GeoAlgeria (Yasser's studio), ODbL 1.0, https://geoalgeria.com — base publiée sous ODbL 1.0.
`;
  return {
    titre: {
      fr: "Accès aux villes : temps de trajet jusqu'à la ville la plus proche, commune par commune",
      en: "Access to cities: travel time to the nearest city, by municipality",
      ar: "الوصول إلى المدن: مدة التنقل إلى أقرب مدينة، حسب البلدية",
    },
    description: {
      fr: `Temps de trajet moyen des habitants de chaque commune jusqu'à la ville de 50 000 habitants ou plus la plus proche (Malaria Atlas Project, ${r.annee_reseau}, pondéré par la population WorldPop). ${nombre(r.population_plus_60min)} personnes vivent à plus d'une heure d'une grande ville.`,
      en: `Average travel time of the inhabitants of every municipality to the nearest city of 50,000 people or more (Malaria Atlas Project, ${r.annee_reseau}, weighted by WorldPop population). ${number(r.population_plus_60min)} people live more than an hour from a large city.`,
      ar: `متوسط مدة تنقل سكان كل بلدية إلى أقرب مدينة يفوق عدد سكانها 50 ألف نسمة (Malaria Atlas Project، ${r.annee_reseau}، مرجّح بعدد السكان WorldPop). يعيش ${r.population_plus_60min} شخص على بعد أكثر من ساعة من مدينة كبيرة.`,
    },
    readme,
    categorie_slug: "transport",
    source_slug: "malaria-atlas-project",
    licence_code: "ODbL-1.0",
    licence_details:
      "Temps de trajet © Malaria Atlas Project (Weiss et al., 2018), CC BY 3.0, adaptés ; population © WorldPop, CC BY 4.0 ; contours © GeoAlgeria (Yasser's studio), ODbL 1.0 ; base publiée sous ODbL 1.0.",
    url_source: "https://data.malariaatlas.org/",
    mots_cles: ["transport", "accessibilité", "villes", "temps de trajet", "communes", "isolement", "routes", "Malaria Atlas Project"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_enregistrements: r.nb_communes,
      annee_reseau: r.annee_reseau,
      annee_population: r.annee_population,
      temps_ville_minutes: n.temps_ville_minutes,
      population_plus_60min: r.population_plus_60min,
      methode: "Carte Malaria Atlas Project 2015 (≈ 1 km, villes de 50 000 habitants ou plus) moyennée dans chaque commune, pondérée par la population WorldPop (100 m).",
    },
  };
}

// --- Configuration de la publication ------------------------------------------------------------------------------

const jsonCsv = (nom: string): FichierPublie => ({ nom, formats: ["json", "csv"] });
const carte = (nom: string): FichierPublie => ({ nom, formats: ["geojson"], principal: "geojson" });

export const CONFIG = {
  population: {
    code: "population-communes",
    slug: "population-communes",
    libelle: "la population par commune",
    fichiers: [carte("population-communes"), jsonCsv("population-communes-tableau"), jsonCsv("population-communes-annuelle"), jsonCsv("population-communes-nationale")],
    champs: champsPopulation,
    resume: (r: RapportPopulation) => `${nombre(r.nb_communes)} communes, ${nombre(r.population_reference)} habitants en ${r.annee_reference}, ${r.communes_plus_100000} communes de plus de 100 000 habitants`,
    controler: (r: RapportPopulation) => {
      if (r.nb_communes < 1500 || r.nb_lignes["population-communes"] !== r.nb_communes) throw new Error(`Nombre de communes inattendu : ${r.nb_communes}.`);
      if (r.population_reference < 35_000_000 || r.population_reference > 60_000_000) throw new Error(`Population totale invraisemblable : ${r.population_reference}.`);
      if ((r.part_hors_communes_pct ?? 0) > 2) throw new Error(`Trop de population hors des communes : ${r.part_hors_communes_pct} %.`);
      if (r.nb_codes_postaux < r.nb_communes * 0.95) throw new Error(`Codes postaux manquants : ${r.nb_codes_postaux} sur ${r.nb_communes}.`);
    },
  },
  "acces-soins": {
    code: "acces-soins",
    slug: "acces-soins-communes",
    libelle: "l'accès aux soins",
    fichiers: [carte("acces-soins-communes"), jsonCsv("acces-soins-communes-tableau"), jsonCsv("acces-soins-wilayas"), jsonCsv("acces-soins-nationale")],
    champs: champsAccesSoins,
    resume: (r: RapportAccesSoins) => `${nombre(r.nb_communes)} communes : ${duree(r.national.temps_voiture_minutes)} en voiture en moyenne, ${nombre(r.population_voiture_plus_60min)} personnes à plus d'une heure`,
    controler: (r: RapportAccesSoins) => {
      if (r.nb_communes < 1500 || r.nb_lignes["acces-soins-wilayas"] !== 69) throw new Error("Communes ou wilayas manquantes.");
      const t = r.national.temps_voiture_minutes ?? -1;
      if (t <= 0 || t > 120) throw new Error(`Temps moyen en voiture invraisemblable : ${t} min.`);
      if ((r.part_population_sans_estimation_pct ?? 0) > 5) throw new Error(`Trop de population sans estimation : ${r.part_population_sans_estimation_pct} %.`);
    },
  },
  "acces-villes": {
    code: "acces-villes",
    slug: "acces-villes-communes",
    libelle: "l'accès aux villes",
    fichiers: [carte("acces-villes-communes"), jsonCsv("acces-villes-communes-tableau"), jsonCsv("acces-villes-wilayas"), jsonCsv("acces-villes-nationale")],
    champs: champsAccesVilles,
    resume: (r: RapportAccesVilles) => `${nombre(r.nb_communes)} communes : ${duree(r.national.temps_ville_minutes)} jusqu'à une ville en moyenne, ${nombre(r.population_plus_60min)} personnes à plus d'une heure`,
    controler: (r: RapportAccesVilles) => {
      if (r.nb_communes < 1500 || r.nb_lignes["acces-villes-wilayas"] !== 69) throw new Error("Communes ou wilayas manquantes.");
      const t = r.national.temps_ville_minutes ?? -1;
      if (t <= 0 || t > 180) throw new Error(`Temps moyen jusqu'à une ville invraisemblable : ${t} min.`);
      if ((r.part_population_sans_estimation_pct ?? 0) > 5) throw new Error(`Trop de population sans estimation : ${r.part_population_sans_estimation_pct} %.`);
    },
  },
} as const;
