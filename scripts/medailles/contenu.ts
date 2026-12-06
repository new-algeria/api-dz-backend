// Médailles de l'Algérie aux Jeux olympiques et paralympiques : liste tenue à la main.
//
// Jeux olympiques : chaque médaille (20 de 1984 à 2024) vérifiée sur deux sources indépendantes, Wikidata
// (participants des épreuves avec leur rang, P710 / P1352) et l'article « Algérie aux Jeux olympiques » de Wikipédia.
// Jeux paralympiques : bilans par édition et par sport du Comité international paralympique (IPC), le détail
// médaille par médaille n'est pas publié de façon fiable. À compléter après chaque olympiade (Los Angeles 2028).

export const SLUG = "medailles-olympiques-algerie";
export const CODE = "medailles";
export const MIGRATION = "20261214000053";

export type Medaille = "or" | "argent" | "bronze";
export type Jeux = "olympiques" | "paralympiques";

export interface MedailleOlympique {
  annee: number;
  sport: string;
  epreuve: string;
  athlete: string;
  sexe: "femmes" | "hommes";
  medaille: Medaille;
}

/** Les 20 médailles olympiques de l'Algérie, dans l'ordre chronologique. */
export const MEDAILLES_OLYMPIQUES: readonly MedailleOlympique[] = [
  { annee: 1984, sport: "Boxe", epreuve: "Mi-lourds (81 kg)", athlete: "Mustapha Moussa", sexe: "hommes", medaille: "bronze" },
  { annee: 1984, sport: "Boxe", epreuve: "Poids moyens (75 kg)", athlete: "Mohamed Zaoui", sexe: "hommes", medaille: "bronze" },
  { annee: 1992, sport: "Athlétisme", epreuve: "1 500 m", athlete: "Hassiba Boulmerka", sexe: "femmes", medaille: "or" },
  { annee: 1992, sport: "Boxe", epreuve: "Poids plumes (57 kg)", athlete: "Hocine Soltani", sexe: "hommes", medaille: "bronze" },
  { annee: 1996, sport: "Athlétisme", epreuve: "1 500 m", athlete: "Noureddine Morceli", sexe: "hommes", medaille: "or" },
  { annee: 1996, sport: "Boxe", epreuve: "Poids légers (60 kg)", athlete: "Hocine Soltani", sexe: "hommes", medaille: "or" },
  { annee: 1996, sport: "Boxe", epreuve: "Poids moyens (75 kg)", athlete: "Mohamed Bahari", sexe: "hommes", medaille: "bronze" },
  { annee: 2000, sport: "Athlétisme", epreuve: "1 500 m", athlete: "Nouria Mérah-Benida", sexe: "femmes", medaille: "or" },
  { annee: 2000, sport: "Athlétisme", epreuve: "5 000 m", athlete: "Ali Saïdi-Sief", sexe: "hommes", medaille: "argent" },
  { annee: 2000, sport: "Athlétisme", epreuve: "800 m", athlete: "Djabir Saïd-Guerni", sexe: "hommes", medaille: "bronze" },
  { annee: 2000, sport: "Athlétisme", epreuve: "Saut en hauteur", athlete: "Abderrahmane Hammad", sexe: "hommes", medaille: "bronze" },
  { annee: 2000, sport: "Boxe", epreuve: "Super-légers (63,5 kg)", athlete: "Mohamed Allalou", sexe: "hommes", medaille: "bronze" },
  { annee: 2008, sport: "Judo", epreuve: "Moins de 90 kg", athlete: "Amar Benikhlef", sexe: "hommes", medaille: "argent" },
  { annee: 2008, sport: "Judo", epreuve: "Moins de 52 kg", athlete: "Soraya Haddad", sexe: "femmes", medaille: "bronze" },
  { annee: 2012, sport: "Athlétisme", epreuve: "1 500 m", athlete: "Taoufik Makhloufi", sexe: "hommes", medaille: "or" },
  { annee: 2016, sport: "Athlétisme", epreuve: "800 m", athlete: "Taoufik Makhloufi", sexe: "hommes", medaille: "argent" },
  { annee: 2016, sport: "Athlétisme", epreuve: "1 500 m", athlete: "Taoufik Makhloufi", sexe: "hommes", medaille: "argent" },
  { annee: 2024, sport: "Boxe", epreuve: "66 kg", athlete: "Imane Khelif", sexe: "femmes", medaille: "or" },
  { annee: 2024, sport: "Gymnastique artistique", epreuve: "Barres asymétriques", athlete: "Kaylia Nemour", sexe: "femmes", medaille: "or" },
  { annee: 2024, sport: "Athlétisme", epreuve: "800 m", athlete: "Djamel Sedjati", sexe: "hommes", medaille: "bronze" },
];

export interface Edition {
  jeux: Jeux;
  saison: "ete" | "hiver";
  annee: number;
  ville: string;
}

/** Éditions auxquelles l'Algérie a participé (boycott de Montréal 1976 ; Jeux paralympiques depuis 1992). */
export const EDITIONS: readonly Edition[] = [
  ...(
    [
      [1964, "Tokyo"], [1968, "Mexico"], [1972, "Munich"], [1980, "Moscou"], [1984, "Los Angeles"], [1988, "Séoul"],
      [1992, "Barcelone"], [1996, "Atlanta"], [2000, "Sydney"], [2004, "Athènes"], [2008, "Pékin"], [2012, "Londres"],
      [2016, "Rio de Janeiro"], [2020, "Tokyo"], [2024, "Paris"],
    ] as const
  ).map(([annee, ville]) => ({ jeux: "olympiques" as const, saison: "ete" as const, annee, ville })),
  ...([[1992, "Albertville"], [2006, "Turin"], [2010, "Vancouver"]] as const).map(([annee, ville]) => ({ jeux: "olympiques" as const, saison: "hiver" as const, annee, ville })),
  ...(
    [
      [1992, "Barcelone"], [1996, "Atlanta"], [2000, "Sydney"], [2004, "Athènes"], [2008, "Pékin"], [2012, "Londres"],
      [2016, "Rio de Janeiro"], [2020, "Tokyo"], [2024, "Paris"],
    ] as const
  ).map(([annee, ville]) => ({ jeux: "paralympiques" as const, saison: "ete" as const, annee, ville })),
];

type Bilan = { or: number; argent: number; bronze: number };

/** Bilan paralympique par édition (IPC). */
export const PARALYMPIQUES_PAR_ANNEE: Readonly<Record<number, Bilan>> = {
  1992: { or: 0, argent: 0, bronze: 0 },
  1996: { or: 2, argent: 2, bronze: 3 },
  2000: { or: 3, argent: 0, bronze: 0 },
  2004: { or: 6, argent: 2, bronze: 5 },
  2008: { or: 4, argent: 3, bronze: 8 },
  2012: { or: 4, argent: 6, bronze: 9 },
  2016: { or: 4, argent: 5, bronze: 7 },
  2020: { or: 4, argent: 4, bronze: 4 },
  2024: { or: 6, argent: 0, bronze: 5 },
};

/** Bilan paralympique par sport (IPC), toutes éditions. */
export const PARALYMPIQUES_PAR_SPORT: Readonly<Record<string, Bilan>> = {
  "Para-athlétisme": { or: 27, argent: 22, bronze: 33 },
  "Para-judo": { or: 5, argent: 0, bronze: 6 },
  "Paracanoë": { or: 1, argent: 0, bronze: 0 },
  "Para-haltérophilie (force athlétique)": { or: 0, argent: 0, bronze: 2 },
};

export const FICHIERS = [
  { nom: "medailles-par-annee", formats: ["json", "csv"], principal: "json" },
  { nom: "medailles-olympiques", formats: ["json", "csv"] },
  { nom: "bilan-par-edition", formats: ["json", "csv"] },
  { nom: "bilan-par-sport", formats: ["json", "csv"] },
] as const;

const total = (b: Bilan) => b.or + b.argent + b.bronze;

function bilanOlympique(annee: number, saison: "ete" | "hiver"): Bilan {
  const b: Bilan = { or: 0, argent: 0, bronze: 0 };
  if (saison === "ete") for (const m of MEDAILLES_OLYMPIQUES) if (m.annee === annee) b[m.medaille]++;
  return b;
}

export function bilanParEdition() {
  return EDITIONS.map((e) => {
    const b = e.jeux === "olympiques" ? bilanOlympique(e.annee, e.saison) : PARALYMPIQUES_PAR_ANNEE[e.annee];
    if (!b) throw new Error(`Bilan paralympique manquant pour ${e.annee}.`);
    return { jeux: e.jeux, saison: e.saison, annee: e.annee, ville: e.ville, or: b.or, argent: b.argent, bronze: b.bronze, total: total(b) };
  }).sort((a, b) => a.jeux.localeCompare(b.jeux) || a.annee - b.annee || a.saison.localeCompare(b.saison));
}

export function bilanParSport() {
  const olympiques = new Map<string, Bilan>();
  for (const m of MEDAILLES_OLYMPIQUES) {
    const b = olympiques.get(m.sport) ?? { or: 0, argent: 0, bronze: 0 };
    b[m.medaille]++;
    olympiques.set(m.sport, b);
  }
  const lignes = (jeux: Jeux, entrees: [string, Bilan][]) =>
    entrees.map(([sport, b]) => ({ jeux, sport, or: b.or, argent: b.argent, bronze: b.bronze, total: total(b) })).sort((a, b) => b.total - a.total || b.or - a.or);
  return [...lignes("olympiques", [...olympiques]), ...lignes("paralympiques", Object.entries(PARALYMPIQUES_PAR_SPORT))];
}

export function medaillesOlympiques() {
  const ville = (annee: number) => EDITIONS.find((e) => e.jeux === "olympiques" && e.saison === "ete" && e.annee === annee)?.ville ?? null;
  return MEDAILLES_OLYMPIQUES.map((m) => ({ annee: m.annee, ville: ville(m.annee), sport: m.sport, epreuve: m.epreuve, sexe: m.sexe, athlete: m.athlete, medaille: m.medaille }));
}

/** Fichier principal en format long : une courbe par indicateur, Jeux d'été seulement. */
export function medaillesParAnnee() {
  const lignes: { annee: number; indicateur: string; valeur: number; unite: string }[] = [];
  for (const e of bilanParEdition().filter((l) => l.saison === "ete")) {
    const nom = e.jeux === "olympiques" ? "Jeux olympiques" : "Jeux paralympiques";
    lignes.push({ annee: e.annee, indicateur: `${nom} : médailles`, valeur: e.total, unite: "médailles" });
    lignes.push({ annee: e.annee, indicateur: `${nom} : médailles d'or`, valeur: e.or, unite: "médailles" });
  }
  return lignes.sort((a, b) => a.annee - b.annee || a.indicateur.localeCompare(b.indicateur));
}

export interface RapportMedailles {
  nb_lignes: Record<string, number>;
  olympiques: Bilan & { total: number };
  paralympiques: Bilan & { total: number };
  nb_medailles: number;
  premiere_annee: number;
  derniere_annee: number;
  meilleure_olympiade: { annee: number; total: number };
  meilleure_paralympiade: { annee: number; total: number };
}

export function rapportMedailles(): RapportMedailles {
  const editions = bilanParEdition();
  const somme = (jeux: Jeux) => {
    const b = editions.filter((e) => e.jeux === jeux).reduce((s, e) => ({ or: s.or + e.or, argent: s.argent + e.argent, bronze: s.bronze + e.bronze }), { or: 0, argent: 0, bronze: 0 });
    return { ...b, total: total(b) };
  };
  const meilleure = (jeux: Jeux) => {
    const e = editions.filter((l) => l.jeux === jeux).reduce((a, b) => (b.total > a.total || (b.total === a.total && b.or > a.or) ? b : a));
    return { annee: e.annee, total: e.total };
  };
  const olympiques = somme("olympiques");
  const paralympiques = somme("paralympiques");
  const annees = editions.map((e) => e.annee);
  return {
    nb_lignes: {
      "medailles-par-annee": medaillesParAnnee().length,
      "medailles-olympiques": MEDAILLES_OLYMPIQUES.length,
      "bilan-par-edition": editions.length,
      "bilan-par-sport": bilanParSport().length,
    },
    olympiques,
    paralympiques,
    nb_medailles: olympiques.total + paralympiques.total,
    premiere_annee: Math.min(...annees),
    derniere_annee: Math.max(...annees),
    meilleure_olympiade: meilleure("olympiques"),
    meilleure_paralympiade: meilleure("paralympiques"),
  };
}

const ville = (jeux: Jeux, annee: number) => EDITIONS.find((e) => e.jeux === jeux && e.saison === "ete" && e.annee === annee)?.ville ?? "";

export function champs(r: RapportMedailles) {
  const o = r.olympiques;
  const p = r.paralympiques;
  const titre = {
    fr: "Les médailles de l'Algérie aux Jeux olympiques et paralympiques",
    en: "Algeria's medals at the Olympic and Paralympic Games",
    ar: "ميداليات الجزائر في الألعاب الأولمبية والبارالمبية",
  };
  const description = {
    fr: `${r.nb_medailles} médailles : ${o.total} aux Jeux olympiques (${o.or} en or) depuis 1984 et ${p.total} aux Jeux paralympiques (${p.or} en or) depuis 1996. Chaque médaille olympique avec son athlète et son épreuve, bilans par édition et par sport.`,
    en: `${r.nb_medailles} medals: ${o.total} at the Olympic Games (${o.or} gold) since 1984 and ${p.total} at the Paralympic Games (${p.or} gold) since 1996. Every Olympic medal with its athlete and event, totals by edition and by sport.`,
    ar: `${r.nb_medailles} ميدالية: ${o.total} في الألعاب الأولمبية (${o.or} ذهبية) منذ 1984 و${p.total} في الألعاب البارالمبية (${p.or} ذهبية) منذ 1996. كل ميدالية أولمبية مع الرياضي والمنافسة، وحصيلة كل دورة وكل رياضة.`,
  };
  const readme = `## Les médailles de l'Algérie aux Jeux olympiques et paralympiques

L'Algérie compte **${o.total} médailles olympiques** (${o.or} en or, ${o.argent} en argent, ${o.bronze} en bronze) et **${p.total} médailles paralympiques** (${p.or} en or, ${p.argent} en argent, ${p.bronze} en bronze).
La première médaille olympique est celle du boxeur Mustapha Moussa, en bronze à Los Angeles en 1984 ; le premier titre, celui de Hassiba Boulmerka sur 1 500 m à Barcelone en 1992.
L'édition la plus riche aux Jeux olympiques reste ${ville("olympiques", r.meilleure_olympiade.annee)} ${r.meilleure_olympiade.annee} (${r.meilleure_olympiade.total} médailles) ; aux Jeux paralympiques, ${ville("paralympiques", r.meilleure_paralympiade.annee)} ${r.meilleure_paralympiade.annee} (${r.meilleure_paralympiade.total} médailles).
Taoufik Makhloufi est l'athlète algérien le plus médaillé aux Jeux olympiques (1 or, 2 argent).

### Fichiers
- \`medailles-par-annee\` (principal) : pour chaque édition d'été, nombre de médailles et de médailles d'or aux Jeux olympiques et aux Jeux paralympiques.
- \`medailles-olympiques\` : une ligne par médaille olympique (année, ville, sport, épreuve, femmes / hommes, athlète, métal).
- \`bilan-par-edition\` : or, argent, bronze et total pour chaque édition à laquelle l'Algérie a participé, y compris les Jeux d'hiver (1992, 2006, 2010) et les éditions sans médaille.
- \`bilan-par-sport\` : or, argent, bronze et total par sport, aux Jeux olympiques et aux Jeux paralympiques.

### Méthode
Liste tenue à la main. Chaque médaille olympique a été vérifiée sur deux sources indépendantes : Wikidata (participants des épreuves et leur rang) et l'article « Algérie aux Jeux olympiques » de Wikipédia, d'après les résultats officiels du CIO. Les bilans paralympiques par édition et par sport sont ceux du Comité international paralympique (IPC) ; le détail médaille par médaille n'y est pas repris.

### À savoir
- L'Algérie a boycotté les Jeux de Montréal en 1976. Elle participe aux Jeux paralympiques depuis 1992 (Barcelone), sans médaille cette année-là.
- Les Jeux de Tokyo « 2020 » se sont tenus en 2021 (pandémie) : ils restent rangés en 2020.
- La liste est complétée après chaque olympiade (prochaine : Los Angeles 2028).

### Source et licence
Résultats officiels du Comité international olympique (olympics.com) et du Comité international paralympique (paralympic.org), vérifiés avec Wikidata. Compilation data-dz sous licence CC BY 4.0.
`;
  return {
    titre,
    description,
    readme,
    categorie_slug: "sport-jeunesse",
    source_slug: "cio-ipc",
    licence_code: "CC-BY-4.0",
    licence_details: "Compilation data-dz d'après les résultats officiels du CIO et de l'IPC — CC BY 4.0",
    url_source: "https://www.olympics.com/fr/olympic-games/olympic-results",
    mots_cles: ["jeux olympiques", "jeux paralympiques", "médailles", "sport", "athlétisme", "boxe", "judo", "handisport"],
    frequence_maj: "quadriennale",
    infos_source: {
      nb_enregistrements: r.nb_medailles,
      medailles_olympiques: o.total,
      medailles_paralympiques: p.total,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: r.derniere_annee,
      methode: "Liste tenue à la main : médailles olympiques vérifiées sur Wikidata et Wikipédia (résultats officiels du CIO), bilans paralympiques de l'IPC.",
    },
  };
}
