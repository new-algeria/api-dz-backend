/**
 * Population de l'Algérie par âge et par sexe, 1950–2100, d'après les World Population Prospects (WPP) des Nations unies
 * (CC BY 3.0 IGO). Fonctions pures : lecture des lignes de l'Algérie, indicateurs, pyramide des âges, textes de la fiche.
 */
import { nombre } from "../commun/publication.js";

export const SLUG = "population-ages-algerie";
export const CODE = "population-ages";
export const MIGRATION = "20261213000052";
/** Code ONU de l'Algérie (LocID). */
export const LOC_ALGERIE = "12";

export const URL_WPP = "https://population.un.org/wpp/assets/Excel%20Files/1_Indicator%20(Standard)/CSV_FILES";
export const fichierIndicateurs = (revision: number) => `WPP${revision}_Demographic_Indicators_Medium.csv.gz`;
export const fichierAges = (revision: number) => `WPP${revision}_PopulationByAge5GroupSex_Medium.csv.gz`;

/** Révisions à essayer, de la plus récente à la plus ancienne (l'ONU publie une révision tous les deux ans). */
export function revisionsCandidates(anneeCourante: number): number[] {
  return Array.from({ length: 5 }, (_, i) => anneeCourante - i).filter((a) => a >= 2024);
}

// ---------------------------------------------------------------- Lecture du CSV

/** Découpe une ligne CSV (champs éventuellement entre guillemets). */
export function decouperCsv(ligne: string): string[] {
  const champs: string[] = [];
  let courant = "";
  let guillemets = false;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (guillemets) {
      if (c === '"' && ligne[i + 1] === '"') {
        courant += '"';
        i++;
      } else if (c === '"') guillemets = false;
      else courant += c;
    } else if (c === '"') guillemets = true;
    else if (c === ",") {
      champs.push(courant);
      courant = "";
    } else courant += c;
  }
  champs.push(courant);
  return champs;
}

/** En-tête + lignes → objets (BOM retiré). */
export function objets(entete: string, lignes: string[]): Record<string, string>[] {
  const colonnes = decouperCsv(entete.replace(/^﻿/, ""));
  return lignes.map((l) => {
    const valeurs = decouperCsv(l);
    return Object.fromEntries(colonnes.map((c, i) => [c, valeurs[i] ?? ""]));
  });
}

const num = (texte: string | undefined) => {
  if (texte === undefined || texte.trim() === "") return null;
  const n = Number(texte);
  return Number.isFinite(n) ? n : null;
};
const arrondi = (n: number | null, decimales: number) => (n === null ? null : Math.round(n * 10 ** decimales) / 10 ** decimales);

// ---------------------------------------------------------------- Indicateurs

export type TypeValeur = "estimation" | "projection";

export interface LigneIndicateur {
  annee: number;
  indicateur: string;
  valeur: number | null;
  unite: string;
  type: TypeValeur;
}

interface DefinitionIndicateur {
  nom: string;
  unite: string;
  decimales: number;
  /** Colonne du fichier des indicateurs démographiques, ou calcul à partir des âges. */
  colonne?: string;
  diviseur?: number;
  ages?: (groupes: GroupeAge[]) => number | null;
}

export interface GroupeAge {
  annee: number;
  groupe: string;
  debut: number;
  hommes: number;
  femmes: number;
  total: number;
}

const partAges = (filtre: (debut: number) => boolean) => (groupes: GroupeAge[]) => {
  const total = groupes.reduce((s, g) => s + g.total, 0);
  return total > 0 ? (100 * groupes.filter((g) => filtre(g.debut)).reduce((s, g) => s + g.total, 0)) / total : null;
};

export const INDICATEURS: DefinitionIndicateur[] = [
  { nom: "Population", unite: "millions d'habitants", decimales: 2, colonne: "TPopulation1July", diviseur: 1000 },
  { nom: "Âge médian", unite: "ans", decimales: 1, colonne: "MedianAgePop" },
  { nom: "Espérance de vie à la naissance", unite: "ans", decimales: 1, colonne: "LEx" },
  { nom: "Espérance de vie des femmes", unite: "ans", decimales: 1, colonne: "LExFemale" },
  { nom: "Espérance de vie des hommes", unite: "ans", decimales: 1, colonne: "LExMale" },
  { nom: "Enfants par femme", unite: "enfants par femme", decimales: 2, colonne: "TFR" },
  { nom: "Naissances", unite: "milliers", decimales: 1, colonne: "Births" },
  { nom: "Décès", unite: "milliers", decimales: 1, colonne: "Deaths" },
  { nom: "Mortalité infantile", unite: "décès pour 1 000 naissances", decimales: 1, colonne: "IMR" },
  { nom: "Croissance de la population", unite: "%", decimales: 2, colonne: "PopGrowthRate" },
  { nom: "Solde migratoire", unite: "milliers", decimales: 1, colonne: "NetMigrations" },
  { nom: "Part des moins de 15 ans", unite: "%", decimales: 1, ages: partAges((d) => d < 15) },
  { nom: "Part des 15–64 ans", unite: "%", decimales: 1, ages: partAges((d) => d >= 15 && d < 65) },
  { nom: "Part des 65 ans et plus", unite: "%", decimales: 1, ages: partAges((d) => d >= 65) },
];

/** Lignes du fichier des âges (milliers) → groupes de 5 ans en personnes, triés par année puis par âge. */
export function groupesAges(lignes: Record<string, string>[]): GroupeAge[] {
  return lignes
    .filter((l) => l.LocID === LOC_ALGERIE && l.Variant === "Medium")
    .map((l) => ({
      annee: Number(l.Time),
      groupe: l.AgeGrp === "100+" ? "100 ans et plus" : `${l.AgeGrp.replace("-", "–")} ans`,
      debut: Number(l.AgeGrpStart),
      hommes: Math.round((num(l.PopMale) ?? 0) * 1000),
      femmes: Math.round((num(l.PopFemale) ?? 0) * 1000),
      total: Math.round((num(l.PopTotal) ?? 0) * 1000),
    }))
    .sort((a, b) => a.annee - b.annee || a.debut - b.debut);
}

/** Dernière année estimée : l'année qui précède la révision (WPP 2024 → estimations jusqu'en 2023). */
export const typeDe = (annee: number, derniereEstimee: number): TypeValeur => (annee <= derniereEstimee ? "estimation" : "projection");

/** Fichier principal en format long : une ligne par année et par indicateur, `type` marque les projections. */
export function indicateursAnnuels(demographie: Record<string, string>[], groupes: GroupeAge[], derniereEstimee: number): LigneIndicateur[] {
  const parAnnee = new Map<number, GroupeAge[]>();
  for (const g of groupes) parAnnee.set(g.annee, [...(parAnnee.get(g.annee) ?? []), g]);
  const lignes: LigneIndicateur[] = [];
  const algerie = demographie.filter((l) => l.LocID === LOC_ALGERIE && l.Variant === "Medium").sort((a, b) => Number(a.Time) - Number(b.Time));
  for (const ligne of algerie) {
    const annee = Number(ligne.Time);
    // Le fichier des indicateurs va jusqu'en 2101 (population au 1er janvier) ; on s'arrête aux années de la pyramide.
    if (!parAnnee.has(annee)) continue;
    for (const def of INDICATEURS) {
      let valeur: number | null;
      if (def.colonne) {
        const brut = num(ligne[def.colonne]);
        valeur = brut === null ? null : brut / (def.diviseur ?? 1);
      } else valeur = def.ages?.(parAnnee.get(annee) ?? []) ?? null;
      lignes.push({ annee, indicateur: def.nom, valeur: arrondi(valeur, def.decimales), unite: def.unite, type: typeDe(annee, derniereEstimee) });
    }
  }
  return lignes;
}

export interface LignePyramide {
  annee: number;
  groupe_age: string;
  age_debut: number;
  hommes: number;
  femmes: number;
  total: number;
  type: TypeValeur;
}

export const pyramide = (groupes: GroupeAge[], derniereEstimee: number): LignePyramide[] =>
  groupes.map((g) => ({ annee: g.annee, groupe_age: g.groupe, age_debut: g.debut, hommes: g.hommes, femmes: g.femmes, total: g.total, type: typeDe(g.annee, derniereEstimee) }));

// ---------------------------------------------------------------- Rapport et fiche

export interface RapportPopulation {
  revision: number;
  premiere_annee: number;
  derniere_annee_estimee: number;
  derniere_annee: number;
  nb_indicateurs: number;
  /** Valeurs clés par année repère (1950, 2000, année en cours, 2050, 2100). */
  reperes: Record<string, Record<string, number | null>>;
  /** Année où la population est la plus haute (projection), et sa valeur en millions. */
  pic: { annee: number; population: number } | null;
  nb_lignes: Record<string, number>;
}

export const FICHIERS = [
  { nom: "indicateurs-demographiques", formats: ["json", "csv"], principal: "json" },
  { nom: "pyramide-des-ages", formats: ["json", "csv"] },
] as const;

export function rapportPopulation(lignes: LigneIndicateur[], pyramideLignes: LignePyramide[], revision: number, anneeCourante: number): RapportPopulation {
  const annees = [...new Set(lignes.map((l) => l.annee))].sort((a, b) => a - b);
  const valeur = (indicateur: string, annee: number) => lignes.find((l) => l.annee === annee && l.indicateur === indicateur)?.valeur ?? null;
  const reperes: RapportPopulation["reperes"] = {};
  for (const annee of [1950, 2000, anneeCourante, 2050, 2100]) {
    if (!annees.includes(annee)) continue;
    reperes[annee] = Object.fromEntries(INDICATEURS.map((d) => [d.nom, valeur(d.nom, annee)]));
  }
  const population = lignes.filter((l) => l.indicateur === "Population" && l.valeur !== null);
  const max = population.reduce<LigneIndicateur | null>((m, l) => (m === null || (l.valeur ?? 0) > (m.valeur ?? 0) ? l : m), null);
  return {
    revision,
    premiere_annee: annees[0],
    derniere_annee_estimee: revision - 1,
    derniere_annee: annees[annees.length - 1],
    nb_indicateurs: INDICATEURS.length,
    reperes,
    pic: max && max.annee < annees[annees.length - 1] ? { annee: max.annee, population: max.valeur ?? 0 } : null,
    nb_lignes: { "indicateurs-demographiques": lignes.length, "pyramide-des-ages": pyramideLignes.length },
  };
}

const v = (r: RapportPopulation, annee: number, indicateur: string) => r.reperes[annee]?.[indicateur] ?? null;
const fr = (n: number | null, d = 1) => (n === null ? "—" : nombre(n, d));

export function champs(r: RapportPopulation, anneeCourante: number) {
  const a = anneeCourante;
  const pop = v(r, a, "Population");
  const titre = {
    fr: "La population de l'Algérie par âge et par sexe",
    en: "Algeria's population by age and sex",
    ar: "سكان الجزائر حسب العمر والجنس",
  };
  const description = {
    fr: `Pyramide des âges et ${r.nb_indicateurs} indicateurs démographiques de l'Algérie de ${r.premiere_annee} à ${r.derniere_annee} (Nations unies, World Population Prospects ${r.revision}) : population, âge médian, espérance de vie, enfants par femme, naissances, part des jeunes et des seniors. Estimations jusqu'en ${r.derniere_annee_estimee}, projections ensuite.`,
    en: `Population pyramid and ${r.nb_indicateurs} demographic indicators for Algeria from ${r.premiere_annee} to ${r.derniere_annee} (United Nations, World Population Prospects ${r.revision}): population, median age, life expectancy, fertility, births, shares of young and older people. Estimates up to ${r.derniere_annee_estimee}, projections afterwards.`,
    ar: `هرم الأعمار و${r.nb_indicateurs} مؤشرًا ديمغرافيًا للجزائر من ${r.premiere_annee} إلى ${r.derniere_annee} (الأمم المتحدة، التوقعات السكانية العالمية ${r.revision}): عدد السكان، العمر الوسيط، أمل الحياة، معدل الخصوبة، الولادات، ونسبة الشباب وكبار السن. تقديرات حتى ${r.derniere_annee_estimee} ثم إسقاطات.`,
  };
  const pic = r.pic ? `Selon le scénario moyen de l'ONU, la population atteindrait un maximum d'environ ${fr(r.pic.population)} millions vers ${r.pic.annee}, puis diminuerait doucement.` : `Selon le scénario moyen de l'ONU, la population continuerait d'augmenter jusqu'en ${r.derniere_annee}.`;
  const readme = `## La population de l'Algérie par âge et par sexe

En ${a}, l'Algérie compte environ **${fr(pop, 1)} millions d'habitants** (${a > r.derniere_annee_estimee ? "projection" : "estimation"} de l'ONU, révision ${r.revision}), contre ${fr(v(r, 1950, "Population"), 1)} millions en 1950 et ${fr(v(r, 2000, "Population"), 1)} millions en 2000.
L'âge médian passe de ${fr(v(r, 1950, "Âge médian"))} ans en 1950 à ${fr(v(r, a, "Âge médian"))} ans en ${a}, et l'espérance de vie de ${fr(v(r, 1950, "Espérance de vie à la naissance"))} à ${fr(v(r, a, "Espérance de vie à la naissance"))} ans.
${pic}

### Fichiers
- \`indicateurs-demographiques\` (principal) : une ligne par année (${r.premiere_annee}–${r.derniere_annee}) et par indicateur : ${INDICATEURS.map((d) => d.nom.toLowerCase()).join(", ")}. Colonne \`type\` : \`estimation\` jusqu'en ${r.derniere_annee_estimee}, \`projection\` ensuite.
- \`pyramide-des-ages\` : population par groupe de 5 ans (0–4 ans … 100 ans et plus), hommes et femmes, pour chaque année : de quoi tracer la pyramide des âges de n'importe quelle année.

### Méthode
Données des World Population Prospects ${r.revision} de la Division de la population des Nations unies (DESA), **variante moyenne**, population au 1er juillet. Les effectifs par âge, publiés en milliers, sont convertis en personnes. Les parts des moins de 15 ans, des 15–64 ans et des 65 ans et plus sont calculées à partir de ces effectifs.

### À savoir
- Ce sont des **estimations et des projections** de l'ONU, harmonisées pour tous les pays : elles peuvent différer des chiffres de l'ONS (Office national des statistiques), qui restent la référence officielle pour l'Algérie.
- Les projections (après ${r.derniere_annee_estimee}) reposent sur des hypothèses de fécondité, de mortalité et de migrations : plus on s'éloigne, plus l'incertitude est grande.
- La révision suivante des WPP (tous les deux ans) est reprise automatiquement.

### Source et licence
Nations unies, Département des affaires économiques et sociales, Division de la population (${r.revision}). *World Population Prospects ${r.revision}*. Licence CC BY 3.0 IGO.
`;
  return {
    titre,
    description,
    readme,
    categorie_slug: "administratif",
    source_slug: "onu-population",
    licence_code: "CC-BY-3.0-IGO",
    licence_details: "Nations unies, DESA, Division de la population, World Population Prospects — CC BY 3.0 IGO",
    url_source: "https://population.un.org/wpp/",
    mots_cles: ["population", "démographie", "pyramide des âges", "espérance de vie", "fécondité", "projections", "ONU", "WPP"],
    frequence_maj: "bisannuelle",
    infos_source: {
      nb_indicateurs: r.nb_indicateurs,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: r.derniere_annee_estimee,
      derniere_annee_projetee: r.derniere_annee,
      revision_wpp: r.revision,
      variante: "moyenne",
      population_annee_courante: pop,
      methode: "World Population Prospects (ONU), variante moyenne : indicateurs démographiques et population par groupe de 5 ans et par sexe au 1er juillet.",
    },
  };
}
