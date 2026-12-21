/**
 * Heures de prière et du Ramadan dans chaque wilaya : calcul astronomique au chef-lieu des 69 wilayas.
 * Fonctions pures : position du soleil, heures du jour, dates du Ramadan, fichiers, textes de la fiche.
 *
 * Convention retenue, celle des calendriers algériens (ministère des Affaires religieuses et des Wakfs) :
 *   - Fajr : soleil à 18° sous l'horizon ; Isha : 17° ;
 *   - Asr : ombre d'un objet = sa longueur + l'ombre de midi (rite malékite, facteur 1) ;
 *   - lever et coucher (Maghrib) : bord haut du soleil à l'horizon, réfraction comprise (0,833°) ;
 *   - heure légale de l'Algérie : UTC+1 toute l'année, sans heure d'été.
 * Calcul brut : aucune minute de précaution (ihtiyat) n'est ajoutée, à la différence de certains calendriers.
 */
export const SLUG = "horaires-priere-ramadan";
export const CODE = "priere";
export const MIGRATION = "20270102000072";
export const URL_SCRIPT = "https://github.com/new-algeria/api-dz-backend/tree/main/scripts/priere";

export const ANGLE_FAJR = 18;
export const ANGLE_ISHA = 17;
export const FACTEUR_ASR = 1;
/** Hauteur du centre du soleil au lever et au coucher : demi-diamètre (0,267°) + réfraction (0,567°). */
export const ANGLE_LEVER = 0.833;
export const FUSEAU_HEURES = 1;

// ---------------------------------------------------------------------------------------------------------------
// Astronomie (formules de l'Almanach nautique de l'USNO, précises à la minute près sur la période utile)
// ---------------------------------------------------------------------------------------------------------------

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const modulo = (a: number, b: number) => ((a % b) + b) % b;

/** Jour julien à 0 h TU d'une date du calendrier grégorien. */
export function jourJulien(annee: number, mois: number, jour: number): number {
  if (mois <= 2) {
    annee -= 1;
    mois += 12;
  }
  const a = Math.floor(annee / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (annee + 4716)) + Math.floor(30.6001 * (mois + 1)) + jour + b - 1524.5;
}

/** Déclinaison du soleil (degrés) et équation du temps (heures) à un jour julien donné. */
export function positionSoleil(jj: number): { declinaison: number; equation: number } {
  const d = jj - 2451545.0;
  const g = modulo(357.529 + 0.98560028 * d, 360);
  const q = modulo(280.459 + 0.98564736 * d, 360);
  const l = modulo(q + 1.915 * Math.sin(rad(g)) + 0.02 * Math.sin(rad(2 * g)), 360);
  const e = 23.439 - 0.00000036 * d;
  const ascension = modulo(deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(l)), Math.cos(rad(l)))) / 15, 24);
  let equation = q / 15 - ascension;
  equation = modulo(equation + 12, 24) - 12;
  return { declinaison: deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(l)))), equation };
}

export interface Horaires {
  fajr: number;
  lever: number;
  dhuhr: number;
  asr: number;
  maghrib: number;
  isha: number;
}

/**
 * Heures de la journée en heures décimales, heure légale de l'Algérie (UTC+1).
 * Chaque heure est recalculée avec la position du soleil à ce moment-là (deux passes).
 */
export function horairesDuJour(annee: number, mois: number, jour: number, lat: number, lng: number): Horaires {
  const jj = jourJulien(annee, mois, jour) - lng / 360;
  // Heures en temps solaire local, en fraction de journée.
  const midi = (t: number) => modulo(12 - positionSoleil(jj + t).equation, 24);
  const angleHoraire = (angle: number, t: number) => {
    const { declinaison } = positionSoleil(jj + t);
    const cosinus = (-Math.sin(rad(angle)) - Math.sin(rad(declinaison)) * Math.sin(rad(lat))) / (Math.cos(rad(declinaison)) * Math.cos(rad(lat)));
    if (cosinus < -1 || cosinus > 1) throw new Error(`Soleil jamais à ${angle}° le ${annee}-${mois}-${jour} (lat ${lat}).`);
    return deg(Math.acos(cosinus)) / 15;
  };
  const avant = (angle: number, t: number) => midi(t) - angleHoraire(angle, t);
  const apres = (angle: number, t: number) => midi(t) + angleHoraire(angle, t);
  const angleAsr = (t: number) => {
    const { declinaison } = positionSoleil(jj + t);
    return -deg(Math.atan(1 / (FACTEUR_ASR + Math.tan(rad(Math.abs(lat - declinaison))))));
  };

  let h: Horaires = { fajr: 5, lever: 6, dhuhr: 12, asr: 13, maghrib: 18, isha: 19 };
  for (let passe = 0; passe < 2; passe++) {
    const t = (x: number) => x / 24;
    h = {
      fajr: avant(ANGLE_FAJR, t(h.fajr)),
      lever: avant(ANGLE_LEVER, t(h.lever)),
      dhuhr: midi(t(h.dhuhr)),
      asr: apres(angleAsr(t(h.asr)), t(h.asr)),
      maghrib: apres(ANGLE_LEVER, t(h.maghrib)),
      isha: apres(ANGLE_ISHA, t(h.isha)),
    };
  }
  const decalage = FUSEAU_HEURES - lng / 15;
  return Object.fromEntries(Object.entries(h).map(([cle, valeur]) => [cle, valeur + decalage])) as unknown as Horaires;
}

/** Heure décimale → minutes depuis minuit, arrondies à la minute la plus proche. */
export const enMinutes = (heure: number) => Math.round(heure * 60);
/** Minutes depuis minuit → « HH:MM ». */
export const enTexte = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

// ---------------------------------------------------------------------------------------------------------------
// Dates : Ramadan et années couvertes
// ---------------------------------------------------------------------------------------------------------------

export interface DateSimple {
  annee: number;
  mois: number;
  jour: number;
  iso: string;
}

const versDate = (ms: number): DateSimple => {
  const d = new Date(ms);
  return { annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1, jour: d.getUTCDate(), iso: d.toISOString().slice(0, 10) };
};

const HEGIRIEN = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });

/** Jour, mois et année du calendrier hégirien Umm al-Qura. */
export function hegirien(ms: number): { jour: number; mois: number; annee: number } {
  const parties = Object.fromEntries(HEGIRIEN.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  return { jour: Number(parties.day), mois: Number(parties.month), annee: Number(parties.year ?? parties.relatedYear) };
}

export interface Ramadan {
  annee_hegire: number;
  jours: DateSimple[];
}

/**
 * Ramadan en cours ou à venir à une date donnée, d'après le calendrier Umm al-Qura (calcul).
 * En Algérie, le début est fixé par l'observation du croissant : il peut arriver un jour plus tard.
 */
export function prochainRamadan(depuis: Date): Ramadan {
  const debut = Date.UTC(depuis.getUTCFullYear(), depuis.getUTCMonth(), depuis.getUTCDate());
  for (let ms = debut; ms < debut + 400 * 86_400_000; ms += 86_400_000) {
    const h = hegirien(ms);
    if (h.mois !== 9) continue;
    // Revenir au premier jour s'il est déjà commencé.
    let premier = ms;
    while (hegirien(premier - 86_400_000).mois === 9) premier -= 86_400_000;
    const jours: DateSimple[] = [];
    for (let j = premier; hegirien(j).mois === 9; j += 86_400_000) jours.push(versDate(j));
    return { annee_hegire: h.annee, jours };
  }
  throw new Error("Aucun Ramadan trouvé dans les 400 prochains jours.");
}

/** Tous les jours d'une année civile. */
export function joursDeLAnnee(annee: number): DateSimple[] {
  const jours: DateSimple[] = [];
  for (let ms = Date.UTC(annee, 0, 1); ms < Date.UTC(annee + 1, 0, 1); ms += 86_400_000) jours.push(versDate(ms));
  return jours;
}

// ---------------------------------------------------------------------------------------------------------------
// Points (chef-lieu de chaque wilaya, fichier ouvert `wilayas` de « Divisions administratives »)
// ---------------------------------------------------------------------------------------------------------------

export interface WilayasGeoJson {
  features: {
    geometry: { type: string; coordinates: [number, number] } | null;
    properties: { code: number | string; name_fr: string; name_ar: string };
  }[];
}

export interface Point {
  code_wilaya: string;
  wilaya: string;
  wilaya_ar: string;
  lat: number;
  lng: number;
}

/** Un point par wilaya, au chef-lieu ; erreur si une wilaya n'a pas de point ou si le compte n'est pas 69. */
export function choisirPoints(wilayas: WilayasGeoJson): Point[] {
  const points = wilayas.features
    .map((f) => {
      const c = f.geometry?.type === "Point" ? f.geometry.coordinates : null;
      if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) throw new Error(`Aucun point de chef-lieu pour la wilaya ${f.properties.code}.`);
      if (c[1] < 18 || c[1] > 38 || c[0] < -9 || c[0] > 12.5) throw new Error(`Chef-lieu hors d'Algérie pour la wilaya ${f.properties.code}.`);
      return { code_wilaya: String(f.properties.code).padStart(2, "0"), wilaya: f.properties.name_fr, wilaya_ar: f.properties.name_ar, lat: c[1], lng: c[0] };
    })
    .sort((a, b) => a.code_wilaya.localeCompare(b.code_wilaya));
  if (points.length !== 69) throw new Error(`${points.length} chefs-lieux au lieu de 69.`);
  return points;
}

// ---------------------------------------------------------------------------------------------------------------
// Fichiers
// ---------------------------------------------------------------------------------------------------------------

export interface LigneHoraires {
  code_wilaya: string;
  wilaya: string;
  date: string;
  fajr: string;
  lever_soleil: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
}

export interface LigneRamadanJour {
  code_wilaya: string;
  wilaya: string;
  wilaya_ar: string;
  date: string;
  jour_ramadan: number;
  fajr: string;
  lever_soleil: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
  duree_jeune_minutes: number;
}

export interface LigneRamadanWilaya {
  code_wilaya: string;
  wilaya: string;
  wilaya_ar: string;
  premier_jour: string;
  dernier_jour: string;
  fajr_premier_jour: string;
  iftar_premier_jour: string;
  fajr_dernier_jour: string;
  iftar_dernier_jour: string;
  duree_jeune_premier_jour_minutes: number;
  duree_jeune_dernier_jour_minutes: number;
  duree_jeune_moyenne_minutes: number;
  decalage_iftar_alger_minutes: number;
}

type Minutes = Record<keyof Horaires, number>;

const minutesDu = (p: Point, d: DateSimple): Minutes => {
  const h = horairesDuJour(d.annee, d.mois, d.jour, p.lat, p.lng);
  return { fajr: enMinutes(h.fajr), lever: enMinutes(h.lever), dhuhr: enMinutes(h.dhuhr), asr: enMinutes(h.asr), maghrib: enMinutes(h.maghrib), isha: enMinutes(h.isha) };
};

const textes = (m: Minutes) => ({
  fajr: enTexte(m.fajr),
  lever_soleil: enTexte(m.lever),
  dhuhr: enTexte(m.dhuhr),
  asr: enTexte(m.asr),
  maghrib: enTexte(m.maghrib),
  isha: enTexte(m.isha),
});

/** Horaires de chaque wilaya pour chaque jour des années demandées. */
export function horairesAnnuels(points: Point[], annees: number[]): LigneHoraires[] {
  const jours = annees.flatMap(joursDeLAnnee);
  return points.flatMap((p) => jours.map((d) => ({ code_wilaya: p.code_wilaya, wilaya: p.wilaya, date: d.iso, ...textes(minutesDu(p, d)) })));
}

/** Horaires de chaque jour du Ramadan dans chaque wilaya ; le jeûne va du Fajr au Maghrib. */
export function ramadanParJour(points: Point[], ramadan: Ramadan): LigneRamadanJour[] {
  return points.flatMap((p) =>
    ramadan.jours.map((d, i) => {
      const m = minutesDu(p, d);
      return { code_wilaya: p.code_wilaya, wilaya: p.wilaya, wilaya_ar: p.wilaya_ar, date: d.iso, jour_ramadan: i + 1, ...textes(m), duree_jeune_minutes: m.maghrib - m.fajr };
    })
  );
}

/** Une ligne par wilaya : premier et dernier jour, durée du jeûne, décalage de l'iftar avec Alger (premier jour). */
export function ramadanParWilaya(points: Point[], ramadan: Ramadan): LigneRamadanWilaya[] {
  const premier = ramadan.jours[0];
  const dernier = ramadan.jours.at(-1)!;
  const alger = points.find((p) => p.code_wilaya === "16");
  if (!alger) throw new Error("Alger (16) absente des chefs-lieux.");
  const iftarAlger = minutesDu(alger, premier).maghrib;
  return points.map((p) => {
    const jours = ramadan.jours.map((d) => minutesDu(p, d));
    const durees = jours.map((m) => m.maghrib - m.fajr);
    const [a, z] = [jours[0], jours.at(-1)!];
    return {
      code_wilaya: p.code_wilaya,
      wilaya: p.wilaya,
      wilaya_ar: p.wilaya_ar,
      premier_jour: premier.iso,
      dernier_jour: dernier.iso,
      fajr_premier_jour: enTexte(a.fajr),
      iftar_premier_jour: enTexte(a.maghrib),
      fajr_dernier_jour: enTexte(z.fajr),
      iftar_dernier_jour: enTexte(z.maghrib),
      duree_jeune_premier_jour_minutes: durees[0],
      duree_jeune_dernier_jour_minutes: durees.at(-1)!,
      duree_jeune_moyenne_minutes: Math.round(durees.reduce((s, x) => s + x, 0) / durees.length),
      decalage_iftar_alger_minutes: a.maghrib - iftarAlger,
    };
  });
}

/** Contrôle de vraisemblance : chaque heure dans sa plage et dans le bon ordre. Liste des anomalies. */
export function anomalies(lignes: { code_wilaya: string; date: string; fajr: string; lever_soleil: string; dhuhr: string; asr: string; maghrib: string; isha: string }[]): string[] {
  const enMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const fautes: string[] = [];
  for (const l of lignes) {
    const suite = [l.fajr, l.lever_soleil, l.dhuhr, l.asr, l.maghrib, l.isha].map(enMin);
    const ordonne = suite.every((v, i) => i === 0 || v > suite[i - 1]);
    // Plages larges pour l'Algérie (UTC+1, de 8,6° O à 12° E, de 19° à 37° N).
    const plages: [number, number][] = [[2 * 60 + 45, 7 * 60 + 30], [4 * 60 + 30, 9 * 60], [11 * 60 + 30, 14 * 60 + 15], [14 * 60, 17 * 60 + 45], [16 * 60 + 30, 21 * 60], [18 * 60, 22 * 60 + 45]];
    if (!ordonne || suite.some((v, i) => v < plages[i][0] || v > plages[i][1])) fautes.push(`${l.code_wilaya} ${l.date}`);
  }
  return fautes;
}

// ---------------------------------------------------------------------------------------------------------------
// Rapport et fiche
// ---------------------------------------------------------------------------------------------------------------

export const FICHIERS = [
  { nom: "ramadan-wilayas", formats: ["json", "csv"], principal: "json" },
  { nom: "ramadan-par-jour", formats: ["json", "csv"] },
  { nom: "horaires-priere", formats: ["csv"] },
] as const;

export interface RapportPriere {
  annee_hegire: number;
  premier_jour: string;
  dernier_jour: string;
  nb_jours: number;
  annees: number[];
  /** Iftar le plus tôt et le plus tard du premier jour (wilaya, heure). */
  iftar_plus_tot: { wilaya: string; heure: string };
  iftar_plus_tard: { wilaya: string; heure: string };
  alger: { fajr_premier_jour: string; iftar_premier_jour: string; iftar_dernier_jour: string; duree_premier_jour: number; duree_dernier_jour: number };
  duree_min: { wilaya: string; minutes: number };
  duree_max: { wilaya: string; minutes: number };
  nb_lignes: Record<string, number>;
}

export function rapportPriere(ramadan: Ramadan, parWilaya: LigneRamadanWilaya[], parJour: LigneRamadanJour[], annees: number[]): RapportPriere {
  const tri = (cle: (l: LigneRamadanWilaya) => number) => [...parWilaya].sort((a, b) => cle(a) - cle(b) || a.code_wilaya.localeCompare(b.code_wilaya));
  const parIftar = tri((l) => l.decalage_iftar_alger_minutes);
  const parDuree = tri((l) => l.duree_jeune_moyenne_minutes);
  const alger = parWilaya.find((l) => l.code_wilaya === "16")!;
  return {
    annee_hegire: ramadan.annee_hegire,
    premier_jour: ramadan.jours[0].iso,
    dernier_jour: ramadan.jours.at(-1)!.iso,
    nb_jours: ramadan.jours.length,
    annees,
    iftar_plus_tot: { wilaya: parIftar[0].wilaya, heure: parIftar[0].iftar_premier_jour },
    iftar_plus_tard: { wilaya: parIftar.at(-1)!.wilaya, heure: parIftar.at(-1)!.iftar_premier_jour },
    alger: {
      fajr_premier_jour: alger.fajr_premier_jour,
      iftar_premier_jour: alger.iftar_premier_jour,
      iftar_dernier_jour: alger.iftar_dernier_jour,
      duree_premier_jour: alger.duree_jeune_premier_jour_minutes,
      duree_dernier_jour: alger.duree_jeune_dernier_jour_minutes,
    },
    duree_min: { wilaya: parDuree[0].wilaya, minutes: parDuree[0].duree_jeune_moyenne_minutes },
    duree_max: { wilaya: parDuree.at(-1)!.wilaya, minutes: parDuree.at(-1)!.duree_jeune_moyenne_minutes },
    nb_lignes: { "ramadan-wilayas": parWilaya.length, "ramadan-par-jour": parJour.length },
  };
}

const duree = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
const dateFr = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function champs(r: RapportPriere) {
  const ecart = Math.round((Date.parse(`2000-01-01T${r.iftar_plus_tard.heure}:00Z`) - Date.parse(`2000-01-01T${r.iftar_plus_tot.heure}:00Z`)) / 60_000);
  const titre = { fr: "Heures de prière et du Ramadan dans chaque wilaya", en: "Prayer and Ramadan times in every wilaya", ar: "مواقيت الصلاة ورمضان في كل ولاية" };
  const description = {
    fr: `Heures du Fajr, du lever du soleil, du Dhuhr, de l'Asr, du Maghrib (iftar) et de l'Isha au chef-lieu des 69 wilayas, chaque jour de ${r.annees.join(" et ")}, et calendrier du Ramadan ${r.annee_hegire} (à partir du ${dateFr(r.premier_jour)}, date prévue) avec la durée du jeûne. Calcul astronomique selon la convention algérienne (Fajr 18°, Isha 17°, Asr malékite).`,
    en: `Fajr, sunrise, Dhuhr, Asr, Maghrib (iftar) and Isha times at the capital of each of the 69 wilayas, every day of ${r.annees.join(" and ")}, and the Ramadan ${r.annee_hegire} calendar (from ${r.premier_jour}, expected date) with fasting duration. Astronomical calculation with the Algerian convention (Fajr 18°, Isha 17°, Maliki Asr).`,
    ar: `أوقات الفجر والشروق والظهر والعصر والمغرب (الإفطار) والعشاء في مقر كل ولاية من الولايات الـ69، لكل يوم من ${r.annees.join(" و")}، وإمساكية رمضان ${r.annee_hegire} (ابتداءً من ${r.premier_jour}، تاريخ متوقع) مع مدة الصيام. حساب فلكي وفق الاتفاقية الجزائرية (الفجر 18°، العشاء 17°، العصر على المذهب المالكي).`,
  };
  const readme = `## Heures de prière et du Ramadan dans chaque wilaya

Le Ramadan ${r.annee_hegire} devrait commencer le **${dateFr(r.premier_jour)}** (${r.nb_jours} jours prévus, jusqu'au ${dateFr(r.dernier_jour)}). La date exacte est annoncée par la commission d'observation du croissant du ministère des Affaires religieuses et des Wakfs : le début peut arriver un jour plus tard.

À Alger, le premier jour, le jeûne commence au Fajr à **${r.alger.fajr_premier_jour}** et l'iftar tombe à **${r.alger.iftar_premier_jour}** (${duree(r.alger.duree_premier_jour)} de jeûne) ; le dernier jour, l'iftar est à ${r.alger.iftar_dernier_jour} (${duree(r.alger.duree_dernier_jour)}).
L'Algérie est grande : le premier jour, l'iftar arrive d'abord à ${r.iftar_plus_tot.wilaya} (${r.iftar_plus_tot.heure}) et en dernier à ${r.iftar_plus_tard.wilaya} (${r.iftar_plus_tard.heure}), soit **${ecart} minutes d'écart** pour une même heure légale. Le jeûne le plus court en moyenne est à ${r.duree_min.wilaya} (${duree(r.duree_min.minutes)}), le plus long à ${r.duree_max.wilaya} (${duree(r.duree_max.minutes)}).

### Fichiers
- \`ramadan-wilayas\` (principal) : une ligne par wilaya, Fajr et iftar du premier et du dernier jour, durée du jeûne (premier jour, dernier jour, moyenne, en minutes) et décalage de l'iftar avec Alger le premier jour (\`decalage_iftar_alger_minutes\` : négatif = plus tôt qu'à Alger).
- \`ramadan-par-jour\` : chaque jour du Ramadan dans chaque wilaya (Fajr, lever du soleil, Dhuhr, Asr, Maghrib, Isha, durée du jeûne).
- \`horaires-priere\` (CSV) : les six heures de chaque jour de ${r.annees.join(" et ")} dans chaque wilaya.

### Comment ces heures sont calculées
- Position du soleil calculée pour chaque jour au **chef-lieu** de la wilaya (point du fichier \`wilayas\` de la donnée « Divisions administratives »). Une commune éloignée du chef-lieu peut avoir quelques minutes d'écart, surtout dans les grandes wilayas du Sud.
- **Fajr** : soleil à 18° sous l'horizon. **Isha** : 17°. **Asr** : rite malékite (ombre égale à la hauteur de l'objet, plus l'ombre de midi). **Maghrib** = coucher du soleil (bord haut à l'horizon, réfraction comprise). **Dhuhr** : passage du soleil au plus haut.
- Le jeûne va du Fajr au Maghrib : c'est la durée publiée. L'imsak affiché par certains calendriers quelques minutes avant le Fajr est une précaution, il n'est pas repris ici.
- Heure légale de l'Algérie (UTC+1, sans heure d'été), arrondie à la minute la plus proche.
- Date du Ramadan : calendrier Umm al-Qura (calcul). En Algérie, le mois commence après l'observation du croissant.

### À savoir
- C'est un **calcul astronomique indicatif** : les calendriers officiels (ministère, mosquées) peuvent différer d'une à trois minutes, en particulier quand ils ajoutent des minutes de précaution (ihtiyat) au Maghrib ou au Fajr. Pour la prière, suivre l'appel de sa mosquée et le calendrier officiel.
- Altitude et relief ne sont pas pris en compte.

### Source et licence
Calcul data-dz (${URL_SCRIPT}), formules de position du soleil de l'Almanach nautique de l'US Naval Observatory. Coordonnées des chefs-lieux : donnée « Divisions administratives » (GeoAlgeria par Yasser's studio, ODbL), non republiées ici. Licence CC BY 4.0 : citer data-dz.
`;
  return {
    titre,
    description,
    readme,
    categorie_slug: "culture-tourisme",
    source_slug: "calcul-data-dz",
    licence_code: "CC-BY-4.0",
    licence_details: "Calcul astronomique data-dz — CC BY 4.0",
    url_source: URL_SCRIPT,
    mots_cles: ["prière", "Ramadan", "iftar", "imsakiya", "Fajr", "Maghrib", "horaires", "jeûne", "مواقيت الصلاة", "إمساكية", "wilayas"],
    frequence_maj: "annuelle",
    infos_source: {
      producteur: "data-dz (calcul astronomique)",
      nb_enregistrements: 69,
      convention: `Fajr ${ANGLE_FAJR}°, Isha ${ANGLE_ISHA}°, Asr facteur ${FACTEUR_ASR} (malékite), lever et coucher à ${ANGLE_LEVER}°, UTC+1`,
      ramadan_annee_hegire: r.annee_hegire,
      ramadan_premier_jour: r.premier_jour,
      ramadan_dernier_jour: r.dernier_jour,
      annees: r.annees,
      methode: "Position du soleil (USNO) calculée chaque jour au chef-lieu des 69 wilayas ; date du Ramadan d'après le calendrier Umm al-Qura, à confirmer par l'observation du croissant.",
    },
  };
}

export const resume = (r: RapportPriere) =>
  `Ramadan ${r.annee_hegire} du ${r.premier_jour} (${r.nb_jours} jours), iftar à Alger ${r.alger.iftar_premier_jour}, horaires ${r.annees.join("–")}`;

export function controler(r: RapportPriere) {
  if (r.nb_jours < 29 || r.nb_jours > 30) throw new Error(`Ramadan de ${r.nb_jours} jours.`);
  if (r.alger.duree_premier_jour < 10 * 60 || r.alger.duree_premier_jour > 17 * 60) throw new Error(`Durée du jeûne à Alger invraisemblable (${r.alger.duree_premier_jour} min).`);
  if (r.nb_lignes["ramadan-par-jour"] !== 69 * r.nb_jours) throw new Error("Calendrier du Ramadan incomplet.");
}
