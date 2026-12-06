/**
 * La Méditerranée au large des côtes algériennes : température de surface de la mer (NOAA OISST v2.1, 0,25°, quotidienne,
 * domaine public) devant chacune des 14 wilayas côtières, depuis 1982. Fonctions pures : lecture du CSV d'ERDDAP,
 * rattachement des mailles de mer aux wilayas, climatologie 1991–2020, vagues de chaleur marines (Hobday et al., 2016),
 * synthèses et textes de la fiche.
 */
import { nombre } from "../commun/publication.js";
import type { Wilaya } from "../osm/nettoyage.js";

export const SLUG = "temperature-mer-algerie";
export const CODE = "temperature-mer";
export const MIGRATION = "20261213000052";
export const PREMIERE_ANNEE = 1982;
export const NORMALE = { debut: 1991, fin: 2020 };
/** Distance maximale entre une maille de mer et la côte de la wilaya. */
export const DISTANCE_MAX_KM = 60;
/** Cadre demandé à ERDDAP : de la frontière marocaine (−2,2°) à la frontière tunisienne (8,6°). */
export const CADRE = { sud: 35.0, nord: 37.75, ouest: -2.0, est: 8.625 };
/** Serveur ERDDAP (remplaçable par la variable ERDDAP_URL, par exemple un miroir, si celui-ci refuse le runner). */
export const ERDDAP = (process.env.ERDDAP_URL?.trim() || "https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21Agg_LonPM180").replace(/\/+$/, "");

/** ERDDAP met sur liste noire les adresses qui envoient plusieurs requêtes à la fois : inutile d'insister. */
export const estListeNoire = (statut: number, texte: string) => statut === 403 && /blacklist/i.test(texte);

export const urlAnnee = (annee: number) =>
  `${ERDDAP}.csv?sst%5B(${annee}-01-01T12:00:00Z):1:(${annee}-12-31T12:00:00Z)%5D%5B(0.0)%5D%5B(${CADRE.sud}):1:(${CADRE.nord})%5D%5B(${CADRE.ouest}):1:(${CADRE.est})%5D`;

// ---------------------------------------------------------------- Lecture

/** Une année d'ERDDAP : jours (AAAA-MM-JJ) et, pour chaque maille « lat,lon », la température de chaque jour (NaN = terre). */
export interface AnneeMer {
  annee: number;
  jours: string[];
  mailles: Map<string, Float32Array>;
}

export function lireCsvErddap(annee: number, texte: string): AnneeMer {
  const lignes = texte.split("\n");
  const jours: string[] = [];
  const indexJour = new Map<string, number>();
  const brutes: [string, number, number][] = [];
  for (let i = 2; i < lignes.length; i++) {
    const ligne = lignes[i];
    if (!ligne) continue;
    const [temps, , lat, lon, sst] = ligne.split(",");
    const jour = temps.slice(0, 10);
    if (!indexJour.has(jour)) {
      indexJour.set(jour, jours.length);
      jours.push(jour);
    }
    brutes.push([`${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`, indexJour.get(jour)!, sst === "NaN" || sst === "" ? NaN : Number(sst)]);
  }
  const mailles = new Map<string, Float32Array>();
  for (const [cle, j, valeur] of brutes) {
    let serie = mailles.get(cle);
    if (!serie) {
      serie = new Float32Array(jours.length).fill(NaN);
      mailles.set(cle, serie);
    }
    serie[j] = valeur;
  }
  return { annee, jours, mailles };
}

// ---------------------------------------------------------------- Mailles → wilayas

const RAYON_TERRE = 6371;
export function distanceKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * RAYON_TERRE * Math.asin(Math.sqrt(a));
}

/** Distance d'un point au contour d'une wilaya (sommets du contour, assez précis pour des mailles de 25 km). */
export function distanceWilaya(lon: number, lat: number, wilaya: Wilaya): number {
  let min = Infinity;
  for (const polygone of wilaya.polygones) {
    for (const anneau of polygone) {
      for (const [x, y] of anneau) {
        if (Math.abs(y - lat) > 1 || Math.abs(x - lon) > 1.3) continue;
        const d = distanceKm(lon, lat, x, y);
        if (d < min) min = d;
      }
    }
  }
  return min;
}

/** Maille de mer → wilaya la plus proche, si sa côte est à moins de DISTANCE_MAX_KM. */
export function rattacherMailles(mailles: Iterable<string>, wilayas: Wilaya[]): Map<string, Wilaya> {
  const resultat = new Map<string, Wilaya>();
  for (const cle of mailles) {
    const [lat, lon] = cle.split(",").map(Number);
    let meilleure: Wilaya | null = null;
    let distance = Infinity;
    for (const wilaya of wilayas) {
      const { ouest, est, sud, nord } = wilaya.limites;
      if (lon < ouest - 1 || lon > est + 1 || lat < sud - 1 || lat > nord + 1) continue;
      const d = distanceWilaya(lon, lat, wilaya);
      if (d < distance) {
        distance = d;
        meilleure = wilaya;
      }
    }
    if (meilleure && distance <= DISTANCE_MAX_KM) resultat.set(cle, meilleure);
  }
  return resultat;
}

/** Moyenne quotidienne d'un ensemble de mailles (mailles de terre et jours manquants ignorés). */
export function moyenneZone(annee: AnneeMer, cles: string[]): Float64Array {
  const serie = new Float64Array(annee.jours.length);
  for (let j = 0; j < annee.jours.length; j++) {
    let somme = 0;
    let n = 0;
    for (const cle of cles) {
      const v = annee.mailles.get(cle)?.[j];
      if (v !== undefined && Number.isFinite(v)) {
        somme += v;
        n++;
      }
    }
    serie[j] = n > 0 ? somme / n : NaN;
  }
  return serie;
}

// ---------------------------------------------------------------- Climatologie et vagues de chaleur

/** Jour de l'année sur 365 jours (le 29 février reprend le 28). */
export function jour365(date: string): number {
  const [a, m, j] = date.split("-").map(Number);
  const debut = Date.UTC(a, 0, 1);
  let n = Math.round((Date.UTC(a, m - 1, j) - debut) / 86400000);
  const bissextile = (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
  if (bissextile && m > 2) n -= 1;
  if (bissextile && m === 2 && j === 29) n = 58;
  return n; // 0 → 364
}

export interface Serie {
  dates: string[];
  valeurs: number[];
}

/** Percentile (interpolation linéaire) d'un tableau trié. */
const percentile = (tries: number[], p: number) => {
  if (tries.length === 0) return NaN;
  const pos = (tries.length - 1) * p;
  const bas = Math.floor(pos);
  return tries[bas] + (tries[Math.min(bas + 1, tries.length - 1)] - tries[bas]) * (pos - bas);
};

/** Lissage circulaire sur 31 jours, comme Hobday et al. (2016). */
function lisser(valeurs: number[], fenetre = 31): number[] {
  const demi = Math.floor(fenetre / 2);
  return valeurs.map((_, i) => {
    let s = 0;
    for (let k = -demi; k <= demi; k++) s += valeurs[(i + k + 365) % 365];
    return s / fenetre;
  });
}

/** Climatologie quotidienne (moyenne et seuil du 90e centile, fenêtre de ±5 jours, lissées) sur la période normale. */
export function climatologie(serie: Serie, periode = NORMALE): { moyenne: number[]; seuil: number[] } {
  const parJour: number[][] = Array.from({ length: 365 }, () => []);
  serie.dates.forEach((date, i) => {
    const annee = Number(date.slice(0, 4));
    const v = serie.valeurs[i];
    if (annee < periode.debut || annee > periode.fin || !Number.isFinite(v)) return;
    const d = jour365(date);
    for (let k = -5; k <= 5; k++) parJour[(d + k + 365) % 365].push(v);
  });
  const moyenne = parJour.map((vs) => vs.reduce((s, v) => s + v, 0) / vs.length);
  const seuil = parJour.map((vs) => percentile([...vs].sort((a, b) => a - b), 0.9));
  return { moyenne: lisser(moyenne), seuil: lisser(seuil) };
}

export interface VagueChaleur {
  debut: string;
  fin: string;
  duree_jours: number;
  /** Écart maximal à la moyenne de saison (°C). */
  intensite_max_c: number;
  temperature_max_c: number;
}

/** Vagues de chaleur marines : au moins 5 jours au-dessus du seuil, deux épisodes séparés de 2 jours ou moins fusionnés. */
export function vaguesDeChaleur(serie: Serie, clim: { moyenne: number[]; seuil: number[] }): VagueChaleur[] {
  const episodes: [number, number][] = [];
  let debut = -1;
  serie.valeurs.forEach((v, i) => {
    const au = Number.isFinite(v) && v > clim.seuil[jour365(serie.dates[i])];
    if (au && debut < 0) debut = i;
    if (!au && debut >= 0) {
      episodes.push([debut, i - 1]);
      debut = -1;
    }
  });
  if (debut >= 0) episodes.push([debut, serie.valeurs.length - 1]);
  const longs = episodes.filter(([a, b]) => b - a + 1 >= 5);
  const fusionnes: [number, number][] = [];
  for (const e of longs) {
    const dernier = fusionnes[fusionnes.length - 1];
    if (dernier && e[0] - dernier[1] - 1 <= 2) dernier[1] = e[1];
    else fusionnes.push([...e]);
  }
  return fusionnes.map(([a, b]) => {
    let intensite = -Infinity;
    let max = -Infinity;
    for (let i = a; i <= b; i++) {
      const v = serie.valeurs[i];
      if (!Number.isFinite(v)) continue;
      intensite = Math.max(intensite, v - clim.moyenne[jour365(serie.dates[i])]);
      max = Math.max(max, v);
    }
    return { debut: serie.dates[a], fin: serie.dates[b], duree_jours: b - a + 1, intensite_max_c: arrondi(intensite, 2), temperature_max_c: arrondi(max, 2) };
  });
}

export const arrondi = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const moyenne = (vs: number[]) => {
  const ok = vs.filter(Number.isFinite);
  return ok.length ? ok.reduce((s, v) => s + v, 0) / ok.length : NaN;
};

/** Jours de vague de chaleur par année. */
function joursVague(vagues: VagueChaleur[]): Map<number, number> {
  const parAnnee = new Map<number, number>();
  for (const v of vagues) {
    for (let t = Date.parse(v.debut); t <= Date.parse(v.fin); t += 86400000) {
      const annee = new Date(t).getUTCFullYear();
      parAnnee.set(annee, (parAnnee.get(annee) ?? 0) + 1);
    }
  }
  return parAnnee;
}

// ---------------------------------------------------------------- Synthèses

export interface LigneWilaya {
  code_wilaya: string;
  wilaya: string;
  wilaya_ar: string;
  annee: number;
  temperature_moyenne_c: number;
  temperature_ete_c: number;
  temperature_max_c: number;
  ecart_normale_c: number;
  jours_vague_chaleur: number;
  jours_au_dessus_26_c: number;
}

export interface LigneMensuelle {
  date: string;
  code_wilaya: string;
  wilaya: string;
  temperature_c: number;
  ecart_normale_c: number;
}

export interface LigneNationale {
  annee: number;
  indicateur: string;
  valeur: number;
  unite: string;
}

export const INDICATEURS_NATIONAUX = {
  moyenne: "Température moyenne de la mer",
  ete: "Température de la mer en été (juillet–septembre)",
  ecart: "Écart à la normale 1991–2020",
  vague: "Jours de vague de chaleur marine",
  max: "Température maximale de l'année",
} as const;

/** Synthèses annuelles et mensuelles d'une série quotidienne de zone. */
export function synthese(serie: Serie, clim: { moyenne: number[]; seuil: number[] }) {
  const vagues = vaguesDeChaleur(serie, clim);
  const jours = joursVague(vagues);
  const annees = new Map<number, number[]>();
  const etes = new Map<number, number[]>();
  const au26 = new Map<number, number>();
  const ecarts = new Map<number, number[]>();
  const mois = new Map<string, { v: number[]; e: number[] }>();
  serie.dates.forEach((date, i) => {
    const v = serie.valeurs[i];
    if (!Number.isFinite(v)) return;
    const annee = Number(date.slice(0, 4));
    const m = Number(date.slice(5, 7));
    const e = v - clim.moyenne[jour365(date)];
    annees.set(annee, [...(annees.get(annee) ?? []), v]);
    ecarts.set(annee, [...(ecarts.get(annee) ?? []), e]);
    if (m >= 7 && m <= 9) etes.set(annee, [...(etes.get(annee) ?? []), v]);
    if (v > 26) au26.set(annee, (au26.get(annee) ?? 0) + 1);
    const cle = date.slice(0, 7);
    const entree = mois.get(cle) ?? { v: [], e: [] };
    entree.v.push(v);
    entree.e.push(e);
    mois.set(cle, entree);
  });
  const parAnnee = [...annees].map(([annee, vs]) => ({
    annee,
    moyenne: arrondi(moyenne(vs)),
    ete: arrondi(moyenne(etes.get(annee) ?? [])),
    max: arrondi(Math.max(...vs)),
    ecart: arrondi(moyenne(ecarts.get(annee) ?? [])),
    vague: jours.get(annee) ?? 0,
    au26: au26.get(annee) ?? 0,
  }));
  const parMois = [...mois].map(([date, { v, e }]) => ({ date, moyenne: arrondi(moyenne(v)), ecart: arrondi(moyenne(e)) }));
  return { vagues, parAnnee, parMois };
}

export function lignesNationales(parAnnee: ReturnType<typeof synthese>["parAnnee"]): LigneNationale[] {
  return parAnnee.flatMap((a) => [
    { annee: a.annee, indicateur: INDICATEURS_NATIONAUX.moyenne, valeur: a.moyenne, unite: "°C" },
    { annee: a.annee, indicateur: INDICATEURS_NATIONAUX.ete, valeur: a.ete, unite: "°C" },
    { annee: a.annee, indicateur: INDICATEURS_NATIONAUX.max, valeur: a.max, unite: "°C" },
    { annee: a.annee, indicateur: INDICATEURS_NATIONAUX.ecart, valeur: a.ecart, unite: "°C" },
    { annee: a.annee, indicateur: INDICATEURS_NATIONAUX.vague, valeur: a.vague, unite: "jours" },
  ]);
}

// ---------------------------------------------------------------- Rapport et fiche

export interface RapportMer {
  premiere_annee: number;
  derniere_annee: number;
  nb_wilayas: number;
  nb_mailles: number;
  wilayas: string[];
  derniere: { moyenne: number; ete: number; ecart: number; vague: number; max: number };
  rechauffement_par_decennie_c: number;
  annee_la_plus_chaude: { annee: number; moyenne: number };
  plus_longue_vague: VagueChaleur | null;
  wilaya_la_plus_chaude: { wilaya: string; temperature: number };
  nb_lignes: Record<string, number>;
}

/** Pente des moindres carrés (°C par an). */
export function pente(points: { x: number; y: number }[]): number {
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  const num = points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const den = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  return den === 0 ? 0 : num / den;
}

export const FICHIERS = [
  { nom: "temperature-mer-wilayas", formats: ["json", "csv"], principal: "json" },
  { nom: "temperature-mer-nationale", formats: ["json", "csv"] },
  { nom: "temperature-mer-mensuelle", formats: ["json", "csv"] },
  { nom: "vagues-de-chaleur-marines", formats: ["json", "csv"] },
] as const;

const fr = (n: number, d = 1) => nombre(n, d);
/** « 2024-11-02 » → « 2 novembre 2024 ». */
export const dateFr = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function champs(r: RapportMer) {
  const d = r.derniere;
  const titre = {
    fr: "La Méditerranée au large des côtes algériennes",
    en: "The Mediterranean off the Algerian coast",
    ar: "البحر المتوسط قبالة السواحل الجزائرية",
  };
  const description = {
    fr: `Température de surface de la mer devant les ${r.nb_wilayas} wilayas côtières depuis ${r.premiere_annee} (NOAA OISST, mesures satellites et bouées) : moyenne annuelle, été, écart à la normale et vagues de chaleur marines. En ${r.derniere_annee} : ${fr(d.moyenne)} °C en moyenne, ${d.vague} jours de vague de chaleur marine.`,
    en: `Sea surface temperature off Algeria's ${r.nb_wilayas} coastal wilayas since ${r.premiere_annee} (NOAA OISST, satellites and buoys): yearly and summer means, anomaly and marine heatwaves. In ${r.derniere_annee}: ${d.moyenne.toFixed(1)} °C on average, ${d.vague} marine heatwave days.`,
    ar: `درجة حرارة سطح البحر قبالة الولايات الساحلية الـ${r.nb_wilayas} منذ ${r.premiere_annee} (NOAA OISST، أقمار صناعية وعوامات): المتوسط السنوي والصيفي، الانحراف عن المعدل وموجات الحر البحرية. في ${r.derniere_annee}: ${d.moyenne.toFixed(1)} °م في المتوسط و${d.vague} يومًا من موجات الحر البحرية.`,
  };
  const vague = r.plus_longue_vague
    ? `La plus longue vague de chaleur marine relevée au large de l'Algérie a duré **${r.plus_longue_vague.duree_jours} jours** (du ${dateFr(r.plus_longue_vague.debut)} au ${dateFr(r.plus_longue_vague.fin)}), avec une mer jusqu'à ${fr(r.plus_longue_vague.intensite_max_c)} °C au-dessus de la normale de saison.`
    : "";
  const readme = `## La Méditerranée au large des côtes algériennes

En ${r.derniere_annee}, la mer au large de l'Algérie affiche **${fr(d.moyenne)} °C en moyenne** sur l'année (${fr(d.ete)} °C en été, jusqu'à ${fr(d.max)} °C), soit ${d.ecart >= 0 ? "+" : ""}${fr(d.ecart, 2)} °C par rapport à la normale 1991–2020.
Depuis ${r.premiere_annee}, elle s'est réchauffée d'environ **${fr(r.rechauffement_par_decennie_c, 2)} °C par décennie**. L'année la plus chaude est ${r.annee_la_plus_chaude.annee} (${fr(r.annee_la_plus_chaude.moyenne)} °C).
${vague}

### Fichiers
- \`temperature-mer-wilayas\` (principal) : une ligne par wilaya côtière et par année : température moyenne, été (juillet–septembre), maximum, écart à la normale, jours de vague de chaleur marine, jours au-dessus de 26 °C.
- \`temperature-mer-nationale\` : les mêmes indicateurs pour toute la côte algérienne, en format long.
- \`temperature-mer-mensuelle\` : température et écart à la normale par mois et par wilaya côtière.
- \`vagues-de-chaleur-marines\` : chaque vague de chaleur marine au large de l'Algérie (début, fin, durée, intensité).

### Méthode
Température quotidienne de surface de la mer du produit NOAA OISST v2.1 (grille de 0,25°, ≈ 25 km), qui combine satellites, navires et bouées. Chaque maille de mer est rattachée à la wilaya côtière la plus proche si elle est à moins de ${DISTANCE_MAX_KM} km de sa côte (${r.nb_mailles} mailles, de la frontière marocaine à la frontière tunisienne). Normale : moyenne 1991–2020 jour par jour. **Vague de chaleur marine** (définition de Hobday et al., 2016) : au moins 5 jours de suite au-dessus du 90e centile de la saison sur 1991–2020.

### À savoir
- C'est la température de **surface**, estimée sur des mailles de 25 km : elle ne remplace pas une mesure sur une plage précise.
- Les dernières semaines du produit sont provisoires et peuvent être légèrement révisées par la NOAA.

### Source et licence
NOAA National Centers for Environmental Information, *Daily Optimum Interpolation Sea Surface Temperature (OISST) v2.1* (Huang et al., 2021), via l'ERDDAP de NOAA CoastWatch. Domaine public (données du gouvernement américain), citation demandée.
`;
  return {
    titre,
    description,
    readme,
    categorie_slug: "environnement",
    source_slug: "noaa-oisst",
    licence_code: "PDM-1.0",
    licence_details: "NOAA NCEI, Daily OISST v2.1 — domaine public (gouvernement des États-Unis), citer Huang et al. (2021), https://doi.org/10.1175/JCLI-D-20-0166.1",
    url_source: "https://www.ncei.noaa.gov/products/optimum-interpolation-sst",
    mots_cles: ["mer", "Méditerranée", "température", "vague de chaleur marine", "climat", "littoral", "wilayas côtières", "NOAA"],
    frequence_maj: "mensuelle",
    infos_source: {
      nb_indicateurs: 6,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: r.derniere_annee,
      nb_wilayas_cotieres: r.nb_wilayas,
      temperature_moyenne_derniere_annee_c: d.moyenne,
      rechauffement_par_decennie_c: r.rechauffement_par_decennie_c,
      normale: `${NORMALE.debut}–${NORMALE.fin}`,
      methode: `NOAA OISST v2.1 quotidienne (0,25°), mailles de mer à moins de ${DISTANCE_MAX_KM} km de la côte de chaque wilaya ; vagues de chaleur marines selon Hobday et al. (2016).`,
    },
  };
}
