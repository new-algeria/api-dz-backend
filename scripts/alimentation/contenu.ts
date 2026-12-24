/**
 * Ce qu'on mange en Algérie : 41 aliments en kilos par habitant, part produite dans le pays, comparaison avec le monde
 * et origine des calories, d'après les bilans alimentaires de la FAO (FAOSTAT, CC BY 4.0).
 * Fonctions pures : liste des aliments, lecture des lignes FAOSTAT, fichiers et textes de la fiche.
 *
 * Deux domaines de FAOSTAT :
 *  - SCL (comptes disponibilités-utilisations) : détaillé, aliment par aliment ;
 *  - FBS (bilans alimentaires) : familles exprimées en équivalent produit de base (lait, viande bovine, poisson).
 */
import { nombre } from "../commun/publication.js";

export const SLUG = "alimentation-algerie";
export const CODE = "alimentation";
export const MIGRATION = "20270109000079";

export const ALGERIE = "4";
export const MONDE = "5000";
export const PAGE_FAO = "https://www.fao.org/faostat/en/#data/FBS";
const BASE = "https://bulks-faostat.fao.org/production";

export const ARCHIVES = {
  scl: { url: `${BASE}/SUA_Crops_Livestock_E_Africa.zip`, csv: "SUA_Crops_Livestock_E_Africa.csv", zone: ALGERIE },
  fbs: { url: `${BASE}/FoodBalanceSheets_E_Africa.zip`, csv: "FoodBalanceSheets_E_Africa.csv", zone: ALGERIE },
  monde: { url: `${BASE}/FoodBalanceSheets_E_All_Area_Groups.zip`, csv: "FoodBalanceSheets_E_All_Area_Groups.csv", zone: MONDE },
} as const;

/** Codes « Element » de FAOSTAT. */
const EL = {
  sclGrammes: "665", // g par habitant et par jour
  sclProduction: "5510",
  fbsKilos: "645", // kg par habitant et par an
  fbsCalories: "664", // kcal par habitant et par jour
  fbsProduction: "5511", // milliers de tonnes, comme les trois suivants
  fbsImportations: "5611",
  fbsExportations: "5911",
  fbsDisponible: "5301",
} as const;

export type Famille = "céréales et pommes de terre" | "légumes" | "légumes secs" | "fruits" | "viande, poisson et œufs" | "lait" | "huiles et olives" | "sucre et café";

export interface Aliment {
  /** Code « Item » de FAOSTAT dans le domaine indiqué. */
  code: string;
  domaine: "scl" | "fbs";
  nom: string;
  nom_en: string;
  nom_ar: string;
  famille: Famille;
}

const a = (domaine: "scl" | "fbs", code: string, famille: Famille, nom: string, nom_en: string, nom_ar: string): Aliment => ({ code, domaine, famille, nom, nom_en, nom_ar });

// Aliments reconnaissables et stables (moyenne sur 3 ans). Écartés : ingrédients (amidon, germe de blé…), fourre-tout
// (« autres fruits »), doublons (concentré de tomate) et séries trop irrégulières pour l'Algérie (banane, lentilles,
// dinde, chèvre, chameau).
export const ALIMENTS: Aliment[] = [
  a("scl", "16", "céréales et pommes de terre", "Farine et semoule de blé", "Wheat flour and semolina", "فرينة وسميد القمح"),
  a("scl", "31", "céréales et pommes de terre", "Riz", "Rice", "الأرز"),
  a("scl", "116", "céréales et pommes de terre", "Pommes de terre", "Potatoes", "البطاطا"),
  a("scl", "388", "légumes", "Tomates fraîches", "Fresh tomatoes", "الطماطم الطازجة"),
  a("scl", "403", "légumes", "Oignons", "Onions", "البصل"),
  a("scl", "406", "légumes", "Ail", "Garlic", "الثوم"),
  a("scl", "401", "légumes", "Poivrons et piments", "Peppers and chillies", "الفلفل"),
  a("scl", "394", "légumes", "Courgettes et courges", "Courgettes, squash and pumpkins", "الكوسة والقرع"),
  a("scl", "426", "légumes", "Carottes et navets", "Carrots and turnips", "الجزر واللفت"),
  a("scl", "399", "légumes", "Aubergines", "Aubergines", "الباذنجان"),
  a("scl", "397", "légumes", "Concombres", "Cucumbers", "الخيار"),
  a("scl", "393", "légumes", "Choux-fleurs et brocolis", "Cauliflower and broccoli", "القرنبيط والبروكلي"),
  a("scl", "358", "légumes", "Choux", "Cabbages", "الملفوف"),
  a("scl", "366", "légumes", "Artichauts", "Artichokes", "الخرشوف"),
  a("scl", "417", "légumes", "Petits pois", "Green peas", "البازلاء (الجلبانة)"),
  a("scl", "420", "légumes", "Fèves fraîches", "Fresh broad beans", "الفول الأخضر"),
  a("scl", "191", "légumes secs", "Pois chiches", "Chickpeas", "الحمص"),
  a("scl", "176", "légumes secs", "Haricots secs", "Dry beans", "الفاصولياء الجافة"),
  a("scl", "577", "fruits", "Dattes", "Dates", "التمر"),
  a("scl", "567", "fruits", "Pastèques", "Watermelons", "البطيخ الأحمر (الدلاع)"),
  a("scl", "490", "fruits", "Oranges", "Oranges", "البرتقال"),
  a("scl", "495", "fruits", "Mandarines et clémentines", "Mandarins and clementines", "اليوسفي والكليمونتين"),
  a("scl", "497", "fruits", "Citrons", "Lemons and limes", "الليمون"),
  a("scl", "560", "fruits", "Raisins", "Grapes", "العنب"),
  a("scl", "515", "fruits", "Pommes", "Apples", "التفاح"),
  a("scl", "521", "fruits", "Poires", "Pears", "الإجاص"),
  a("scl", "526", "fruits", "Abricots", "Apricots", "المشمش"),
  a("scl", "534", "fruits", "Pêches et nectarines", "Peaches and nectarines", "الخوخ والنكتارين"),
  a("scl", "536", "fruits", "Prunes", "Plums", "البرقوق"),
  a("scl", "569", "fruits", "Figues", "Figs", "التين"),
  a("scl", "1058", "viande, poisson et œufs", "Poulet", "Chicken", "لحم الدجاج"),
  a("scl", "977", "viande, poisson et œufs", "Viande de mouton", "Sheep meat", "لحم الغنم"),
  a("fbs", "2731", "viande, poisson et œufs", "Viande bovine", "Beef", "لحم البقر"),
  a("fbs", "2960", "viande, poisson et œufs", "Poissons et fruits de mer", "Fish and seafood", "الأسماك وفواكه البحر"),
  a("scl", "1062", "viande, poisson et œufs", "Œufs", "Eggs", "البيض"),
  a("fbs", "2948", "lait", "Lait et produits laitiers (sans le beurre)", "Milk and dairy (excluding butter)", "الحليب ومشتقاته (دون الزبدة)"),
  a("scl", "261", "huiles et olives", "Huile d'olive", "Olive oil", "زيت الزيتون"),
  a("scl", "237", "huiles et olives", "Huile de soja", "Soybean oil", "زيت الصوجا"),
  a("scl", "262", "huiles et olives", "Olives de table", "Table olives", "زيتون المائدة"),
  a("scl", "164", "sucre et café", "Sucre", "Sugar", "السكر"),
  a("scl", "656", "sucre et café", "Café", "Coffee", "القهوة"),
];

/** Familles des bilans alimentaires : part produite ici et comparaison avec le monde. */
export const PRODUITS: { code: string; nom: string }[] = [
  { code: "2511", nom: "Blé" },
  { code: "2807", nom: "Riz" },
  { code: "2531", nom: "Pommes de terre" },
  { code: "2601", nom: "Tomates" },
  { code: "2602", nom: "Oignons" },
  { code: "2911", nom: "Légumes secs" },
  { code: "2619", nom: "Dattes" },
  { code: "2611", nom: "Oranges et mandarines" },
  { code: "2617", nom: "Pommes" },
  { code: "2620", nom: "Raisins" },
  { code: "2615", nom: "Bananes" },
  { code: "2948", nom: "Lait" },
  { code: "2949", nom: "Œufs" },
  { code: "2734", nom: "Volaille" },
  { code: "2732", nom: "Viande de mouton et de chèvre" },
  { code: "2731", nom: "Viande bovine" },
  { code: "2960", nom: "Poissons et fruits de mer" },
  { code: "2580", nom: "Huile d'olive" },
  { code: "2542", nom: "Sucre" },
  { code: "2630", nom: "Café" },
];
/** En plus dans la comparaison avec le monde : l'olive de table et toutes les viandes ensemble. */
const PRODUITS_MONDE = [...PRODUITS, { code: "2563", nom: "Olives" }, { code: "2943", nom: "Viande (toutes)" }];

const GROUPES_CALORIES: { codes: string[]; nom: string }[] = [
  { codes: ["2905"], nom: "Céréales (blé, orge, riz, maïs)" },
  { codes: ["2914"], nom: "Huiles végétales" },
  { codes: ["2909"], nom: "Sucre et produits sucrés" },
  { codes: ["2948"], nom: "Lait et produits laitiers" },
  { codes: ["2919"], nom: "Fruits" },
  { codes: ["2918"], nom: "Légumes" },
  { codes: ["2907"], nom: "Pommes de terre et racines" },
  { codes: ["2943"], nom: "Viande" },
  { codes: ["2911"], nom: "Légumes secs" },
  { codes: ["2949"], nom: "Œufs" },
  { codes: ["2960"], nom: "Poissons et fruits de mer" },
];
const TOTAL_CALORIES = "2901";
const AUTRES_CALORIES = "Autres (olives, fruits à coque, abats, café…)";

// ---------------------------------------------------------------- Lecture

export type LigneFao = Record<string, string>;
export interface SourcesFao {
  scl: LigneFao[];
  fbs: LigneFao[];
  monde: LigneFao[];
}

const arrondi = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;
const moyenne = (valeurs: number[]) => valeurs.reduce((s, v) => s + v, 0) / valeurs.length;

/** Années (`Y2010`, `Y2011`…) présentes dans l'en-tête et renseignées au moins une fois. */
export function anneesDe(lignes: LigneFao[]): number[] {
  const annees = Object.keys(lignes[0] ?? {}).flatMap((c) => (/^Y\d{4}$/.test(c) ? [Number(c.slice(1))] : []));
  return annees.filter((y) => lignes.some((l) => l[`Y${y}`] !== "")).sort((x, y) => x - y);
}

/** Valeur d'un produit, d'un élément et d'une année ; `null` si la FAO n'a rien (jamais zéro à la place). */
function valeur(lignes: LigneFao[], produit: string, element: string, annee: number): number | null {
  const texte = lignes.find((l) => l["Item Code"] === produit && l["Element Code"] === element)?.[`Y${annee}`];
  if (texte === undefined || texte === "") return null;
  const n = Number(texte);
  return Number.isFinite(n) ? n : null;
}

/**
 * Dernière année où l'Algérie a transmis des chiffres officiels de production : au moins 20 % des valeurs de production
 * portent le statut « A ». Les années suivantes sont des estimations de la FAO.
 */
export function derniereAnneeOfficielle(scl: LigneFao[]): number {
  const production = scl.filter((l) => l["Element Code"] === EL.sclProduction);
  const officielles = anneesDe(scl).filter((y) => {
    const renseignees = production.filter((l) => l[`Y${y}`] !== "");
    return renseignees.length > 0 && renseignees.filter((l) => l[`Y${y}F`] === "A").length / renseignees.length >= 0.2;
  });
  const derniere = officielles.at(-1);
  if (derniere === undefined) throw new Error("Aucune année de production officielle dans le fichier de la FAO.");
  return derniere;
}

export const ESTIMATION = "estimation-fao";
const statut = (annee: number, officielle: number) => (annee > officielle ? ESTIMATION : null);

// ---------------------------------------------------------------- Fichiers

export interface LigneConsommation {
  annee: number;
  indicateur: string;
  valeur: number;
  unite: string;
  code_fao: string;
  /** `estimation-fao` après la dernière année de production officielle, sinon vide. */
  code_statut: string | null;
}

/** Fichier principal : une ligne par aliment et par année, en kilos par habitant et par an. */
export function consommation(s: SourcesFao, officielle: number): LigneConsommation[] {
  return ALIMENTS.flatMap((aliment) =>
    anneesDe(s[aliment.domaine]).flatMap((annee) => {
      const brute = aliment.domaine === "scl" ? valeur(s.scl, aliment.code, EL.sclGrammes, annee) : valeur(s.fbs, aliment.code, EL.fbsKilos, annee);
      if (brute === null) return [];
      const kilos = aliment.domaine === "scl" ? (brute * 365) / 1000 : brute;
      return [{ annee, indicateur: aliment.nom, valeur: arrondi(kilos, 2), unite: "kg par habitant et par an", code_fao: aliment.code, code_statut: statut(annee, officielle) }];
    })
  );
}

export interface Periodes {
  debut: number[];
  reference: number[];
  recente: number[];
}

/** Trois périodes de 3 ans : les premières années, les dernières années officielles, les dernières années publiées. */
export function periodes(annees: number[], officielle: number): Periodes {
  return { debut: annees.slice(0, 3), reference: annees.filter((y) => y <= officielle).slice(-3), recente: annees.slice(-3) };
}
export const texteDePeriode = (annees: number[]) => `${annees[0]}-${annees.at(-1)}`;

export function aliments(lignes: LigneConsommation[], p: Periodes) {
  return ALIMENTS.map((aliment) => {
    const de = (annees: number[]) => {
      const valeurs = lignes.filter((l) => l.indicateur === aliment.nom && annees.includes(l.annee)).map((l) => l.valeur);
      return valeurs.length ? moyenne(valeurs) : null;
    };
    const [debut, reference, recente] = [de(p.debut), de(p.reference), de(p.recente)];
    return {
      aliment: aliment.nom,
      aliment_en: aliment.nom_en,
      aliment_ar: aliment.nom_ar,
      famille: aliment.famille,
      periode_reference: texteDePeriode(p.reference),
      reference_kg: reference === null ? null : arrondi(reference, 2),
      reference_g_par_jour: reference === null ? null : arrondi((reference * 1000) / 365, 0),
      periode_debut: texteDePeriode(p.debut),
      debut_kg: debut === null ? null : arrondi(debut, 2),
      evolution_pct: debut && reference !== null ? arrondi((reference / debut - 1) * 100, 0) : null,
      periode_recente: texteDePeriode(p.recente),
      recente_estimee_kg: recente === null ? null : arrondi(recente, 2),
      code_fao: aliment.code,
      domaine_fao: aliment.domaine.toUpperCase(),
    };
  });
}
export type LigneAliment = ReturnType<typeof aliments>[number];

/** Production, échanges et part produite dans le pays, famille par famille (la FAO publie en milliers de tonnes). */
export function partProduite(s: SourcesFao, officielle: number) {
  return PRODUITS.flatMap(({ code, nom }) =>
    anneesDe(s.fbs).flatMap((annee) => {
      const tonnes = (element: string) => {
        const v = valeur(s.fbs, code, element, annee);
        return v === null ? null : Math.round(v * 1000);
      };
      const disponible = tonnes(EL.fbsDisponible);
      if (!disponible) return [];
      // Pas de ligne « Production » dans le fichier : le pays n'en produit pas (café).
      const production = tonnes(EL.fbsProduction) ?? 0;
      return [
        {
          annee,
          aliment: nom,
          production_t: production,
          importations_t: tonnes(EL.fbsImportations) ?? 0,
          exportations_t: tonnes(EL.fbsExportations) ?? 0,
          disponible_t: disponible,
          part_produite_pct: arrondi((production / disponible) * 100, 1),
          code_fao: code,
          code_statut: statut(annee, officielle),
        },
      ];
    })
  );
}
export type LignePart = ReturnType<typeof partProduite>[number];

/** Part produite sur plusieurs années : somme de la production / somme des quantités disponibles. */
export function partSur(lignes: LignePart[], nom: string, annees: number[]): number {
  const choisies = lignes.filter((l) => l.aliment === nom && annees.includes(l.annee));
  return (choisies.reduce((t, l) => t + l.production_t, 0) / choisies.reduce((t, l) => t + l.disponible_t, 0)) * 100;
}

export function comparaisonMonde(s: SourcesFao, p: Periodes) {
  return PRODUITS_MONDE.map(({ code, nom }) => {
    const kilos = (lignes: LigneFao[]) => {
      const valeurs = p.reference.map((y) => valeur(lignes, code, EL.fbsKilos, y));
      if (valeurs.some((v) => v === null)) throw new Error(`${nom} (${code}) : kilos par habitant absents sur ${texteDePeriode(p.reference)}.`);
      return moyenne(valeurs as number[]);
    };
    const [algerie, monde] = [kilos(s.fbs), kilos(s.monde)];
    return { aliment: nom, periode: texteDePeriode(p.reference), algerie_kg: arrondi(algerie, 2), monde_kg: arrondi(monde, 2), rapport_au_monde: arrondi(algerie / monde, 2), code_fao: code };
  }).sort((x, y) => y.rapport_au_monde - x.rapport_au_monde);
}
export type LigneMonde = ReturnType<typeof comparaisonMonde>[number];

export function calories(s: SourcesFao, officielle: number) {
  return anneesDe(s.fbs).flatMap((annee) => {
    const total = valeur(s.fbs, TOTAL_CALORIES, EL.fbsCalories, annee);
    if (total === null) return [];
    const groupes = GROUPES_CALORIES.map(({ codes, nom }) => ({ nom, kcal: codes.reduce((t, c) => t + (valeur(s.fbs, c, EL.fbsCalories, annee) ?? 0), 0) }));
    groupes.push({ nom: AUTRES_CALORIES, kcal: total - groupes.reduce((t, g) => t + g.kcal, 0) });
    return groupes.map((g) => ({ annee, groupe: g.nom, kcal_par_jour: arrondi(g.kcal, 0), part_calories_pct: arrondi((g.kcal / total) * 100, 1), code_statut: statut(annee, officielle) }));
  });
}
export type LigneCalories = ReturnType<typeof calories>[number];

// ---------------------------------------------------------------- Rapport et fiche

export const FICHIERS = [
  { nom: "consommation-par-aliment", formats: ["json", "csv"], principal: "json" },
  { nom: "aliments", formats: ["json", "csv"] },
  { nom: "part-produite-en-algerie", formats: ["json", "csv"] },
  { nom: "comparaison-monde", formats: ["json", "csv"] },
  { nom: "calories", formats: ["json", "csv"] },
] as const;

export interface RapportAlimentation {
  premiere_annee: number;
  derniere_annee: number;
  derniere_annee_officielle: number;
  periodes: Periodes;
  /** Date des trois fichiers de la FAO (en-tête `last-modified`). */
  fichiers_source: Record<string, string | null>;
  /** Kilos par habitant (période de référence) et évolution depuis la première période. */
  kilos: Record<string, { debut: number | null; reference: number | null; evolution_pct: number | null }>;
  /** Part produite dans le pays : première période et période de référence. */
  parts: Record<string, { debut: number; reference: number }>;
  monde: Record<string, { algerie: number; monde: number; rapport: number }>;
  kcal: number;
  part_calories: Record<string, number>;
  /** Part des calories qui vient du blé seul. */
  part_ble: number;
  sans_valeur: string[];
  nb_lignes: Record<string, number>;
}

export function construire(s: SourcesFao, fichiersSource: Record<string, string | null> = {}) {
  const officielle = derniereAnneeOfficielle(s.scl);
  const principal = consommation(s, officielle);
  const annees = [...new Set(principal.map((l) => l.annee))].sort((x, y) => x - y);
  const p = periodes(annees, officielle);
  const fiches = aliments(principal, p);
  const parts = partProduite(s, officielle);
  const monde = comparaisonMonde(s, p);
  const cal = calories(s, officielle);
  const kcalDe = (code: string) => moyenne(p.reference.map((y) => valeur(s.fbs, code, EL.fbsCalories, y) ?? 0));
  const calReference = cal.filter((l) => p.reference.includes(l.annee));
  const rapport: RapportAlimentation = {
    premiere_annee: annees[0],
    derniere_annee: annees.at(-1)!,
    derniere_annee_officielle: officielle,
    periodes: p,
    fichiers_source: fichiersSource,
    kilos: Object.fromEntries(fiches.map((f) => [f.aliment, { debut: f.debut_kg, reference: f.reference_kg, evolution_pct: f.evolution_pct }])),
    parts: Object.fromEntries(PRODUITS.map(({ nom }) => [nom, { debut: arrondi(partSur(parts, nom, p.debut), 0), reference: arrondi(partSur(parts, nom, p.reference), 0) }])),
    monde: Object.fromEntries(monde.map((m) => [m.aliment, { algerie: m.algerie_kg, monde: m.monde_kg, rapport: m.rapport_au_monde }])),
    kcal: Math.round(kcalDe(TOTAL_CALORIES)),
    part_calories: Object.fromEntries([...new Set(cal.map((l) => l.groupe))].map((g) => [g, arrondi(moyenne(calReference.filter((l) => l.groupe === g).map((l) => l.part_calories_pct)), 1)])),
    part_ble: arrondi((kcalDe("2511") / kcalDe(TOTAL_CALORIES)) * 100, 1),
    sans_valeur: ALIMENTS.filter((x) => !principal.some((l) => l.code_fao === x.code && l.annee === annees.at(-1))).map((x) => x.nom),
    nb_lignes: { "consommation-par-aliment": principal.length, aliments: fiches.length, "part-produite-en-algerie": parts.length, "comparaison-monde": monde.length, calories: cal.length },
  };
  return { rapport, tableaux: { "consommation-par-aliment": principal, aliments: fiches, "part-produite-en-algerie": parts, "comparaison-monde": monde, calories: cal } };
}

export function champs(r: RapportAlimentation) {
  const n = ALIMENTS.length;
  const p = r.periodes;
  const [ref, debut] = [texteDePeriode(p.reference), texteDePeriode(p.debut)];
  const kg = (nom: string) => {
    const k = r.kilos[nom];
    return `${nombre(k.reference ?? 0, 1)} kg (${nombre(k.debut ?? 0, 1)} kg en ${debut})`;
  };
  const part = (nom: string) => `${nombre(r.parts[nom].reference)} % (${nombre(r.parts[nom].debut)} % en ${debut})`;
  const monde = (nom: string) => {
    const m = r.monde[nom];
    return `${nombre(m.algerie, 1)} kg par habitant, contre ${nombre(m.monde, 1)} kg dans le monde`;
  };
  const cal = (groupe: string) => nombre(r.part_calories[groupe], 0);
  const titre = {
    fr: `Ce qu'on mange en Algérie : ${n} aliments, du blé aux dattes`,
    en: `What Algeria eats: ${n} foods, from wheat to dates`,
    ar: `ماذا نأكل في الجزائر: ${n} مادة غذائية، من القمح إلى التمر`,
  };
  const description = {
    fr: `Kilos disponibles par habitant pour ${n} aliments, de ${r.premiere_annee} à ${r.derniere_annee} : blé, pommes de terre, lait, viande, fruits, légumes, huile, sucre… Avec la part produite en Algérie, la comparaison avec la moyenne mondiale et l'origine des calories. Estimations de la FAO.`,
    en: `Kilos available per person for ${n} foods, from ${r.premiere_annee} to ${r.derniere_annee}: wheat, potatoes, milk, meat, fruit, vegetables, oil, sugar… With the share produced in Algeria, a comparison with the world average and where calories come from. FAO estimates.`,
    ar: `الكميات المتاحة لكل فرد بالكيلوغرام من ${n} مادة غذائية، من ${r.premiere_annee} إلى ${r.derniere_annee}: القمح والبطاطا والحليب واللحوم والفواكه والخضر والزيت والسكر… مع الحصة المنتجة في الجزائر، والمقارنة بالمتوسط العالمي، ومصدر السعرات الحرارية. تقديرات منظمة الأغذية والزراعة (الفاو).`,
  };
  const readme = `## Ce qu'on mange en Algérie

Combien de blé, de lait, de dattes ou de viande pour chaque habitant ? Cette donnée suit **${n} aliments** de ${r.premiere_annee} à ${r.derniere_annee}, d'après les bilans alimentaires de la FAO.

> **Nourriture disponible, pas une enquête.** La FAO additionne la production et les importations, puis retire les exportations, les semences, l'alimentation animale et les pertes avant la vente. Le résultat est divisé par la population : ce qui est jeté à la maison ou au restaurant est donc compté.

### Quelques repères (moyenne ${ref}, par habitant et par an)
- Farine et semoule de blé : ${kg("Farine et semoule de blé")}
- Pommes de terre : ${kg("Pommes de terre")}
- Pastèques : ${kg("Pastèques")}
- Tomates fraîches : ${kg("Tomates fraîches")}
- Dattes : ${kg("Dattes")}

Le blé fournit à lui seul ${nombre(r.part_ble, 0)} % des ${nombre(r.kcal)} kilocalories disponibles par habitant et par jour, les huiles végétales ${cal("Huiles végétales")} % et le sucre et les produits sucrés ${cal("Sucre et produits sucrés")} %.

### Ce que le pays produit lui-même (${ref})
- Œufs : ${part("Œufs")}
- Pommes de terre : ${part("Pommes de terre")}
- Tomates : ${part("Tomates")}
- Lait : ${part("Lait")}
- Légumes secs : ${part("Légumes secs")}
- Blé : ${part("Blé")}

### Face à la moyenne mondiale (${ref})
- Dattes : ${monde("Dattes")}
- Blé : ${monde("Blé")}
- Viande, toutes viandes confondues : ${monde("Viande (toutes)")}
- Poissons et fruits de mer : ${monde("Poissons et fruits de mer")}

### Fichiers
- \`consommation-par-aliment\` (principal) : une ligne par aliment et par année (\`annee\`, \`indicateur\` = aliment, \`valeur\`, \`unite\`, \`code_fao\`, \`code_statut\`).
- \`aliments\` : une ligne par aliment, avec son nom en français, anglais et arabe, sa famille, ses moyennes sur 3 ans et son évolution.
- \`part-produite-en-algerie\` : production, importations, exportations et quantité disponible en tonnes, et part produite dans le pays, pour ${PRODUITS.length} familles d'aliments.
- \`comparaison-monde\` : kilos par habitant en Algérie et dans le monde (${ref}).
- \`calories\` : kilocalories par habitant et par jour, par groupe d'aliments et par année.

### À lire avant d'utiliser ces chiffres
- **Après ${r.derniere_annee_officielle}, la production est estimée par la FAO** : l'Algérie n'a pas de chiffre officiel dans ce fichier pour les années suivantes. Ces lignes portent \`code_statut\` = \`${ESTIMATION}\`. Une hausse ou une baisse qui commence après ${r.derniere_annee_officielle} (le poulet, par exemple) est à prendre avec prudence.
- Même avant, certains produits n'ont jamais de chiffre officiel dans ce fichier (poulet, huiles, farine) : la FAO les calcule.
- **Préférez une moyenne sur 3 ans** à une année seule : les stocks et les importations font bouger certains aliments, comme le café.
- **Moyennes nationales** : rien par wilaya, par plat, par âge ou par revenu.
- **Part produite** = production divisée par la quantité disponible dans le pays. Elle peut dépasser 100 % quand on exporte ou qu'on stocke (dattes). Elle ne dit rien des aliments du bétail : la volaille et les œufs sont produits ici, mais en partie avec du maïs et du soja importés. L'huile de soja n'y figure pas, car elle peut être fabriquée sur place avec des graines importées.
- Le lait est compté en équivalent lait frais (la poudre de lait est reconvertie), le poisson en poids frais entier et la viande en poids de carcasse, os compris.
- Aliments écartés : les ingrédients (amidon, germe de blé…), les catégories fourre-tout (« autres fruits ») et ceux dont les chiffres sont trop irréguliers (banane, lentilles, dinde, chèvre, chameau).

### Source et licence
FAO, FAOSTAT : « Food Balances » (FBS) et « Supply Utilization Accounts » (SCL), ${PAGE_FAO}. Licence CC BY 4.0. Sélection, traduction, conversion en kilos par an, moyennes et parts calculées par data-dz.
`;
  return {
    titre,
    description,
    readme,
    categorie_slug: "agriculture",
    source_slug: "fao",
    licence_code: "CC-BY-4.0",
    licence_details: "FAO, FAOSTAT (Food Balances et Supply Utilization Accounts), CC BY 4.0. Sélection et calculs par data-dz. Attribution à la FAO requise.",
    url_source: PAGE_FAO,
    mots_cles: ["alimentation", "nourriture", "consommation", "manger", "aliments", "blé", "lait", "viande", "dattes", "calories", "importations", "autosuffisance", "FAO"],
    frequence_maj: "annuelle",
    infos_source: {
      producteur: "FAO (FAOSTAT)",
      // Chiffre de la carte du catalogue : « 41 aliments ».
      nb_enregistrements: n,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: r.derniere_annee,
      derniere_annee_officielle: r.derniere_annee_officielle,
      fichiers_source: r.fichiers_source,
      methode: "Bilans alimentaires et comptes disponibilités-utilisations de la FAO pour l'Algérie : grammes par jour convertis en kilos par an, valeurs absentes jamais complétées.",
    },
  };
}

export const resume = (r: RapportAlimentation) =>
  `FAO ${r.premiere_annee}–${r.derniere_annee} (production officielle jusqu'en ${r.derniere_annee_officielle}) : ${ALIMENTS.length} aliments, ${nombre(r.kilos["Farine et semoule de blé"].reference ?? 0, 0)} kg de farine et semoule par habitant, ${nombre(r.kcal)} kcal par jour`;

/** Plages plausibles : une valeur dehors signale une erreur d'unité ou de lecture et bloque la publication. */
export function controler(r: RapportAlimentation) {
  if (r.sans_valeur.length) throw new Error(`Aliments sans valeur en ${r.derniere_annee} : ${r.sans_valeur.join(", ")}.`);
  if (r.periodes.reference.length !== 3) throw new Error("Moins de trois années de production officielle.");
  const dans = (nom: string, v: number | null, min: number, max: number) => {
    if (v === null || !Number.isFinite(v) || v < min || v > max) throw new Error(`${nom} : ${v} hors de la plage ${min}–${max}.`);
  };
  dans("Calories par jour", r.kcal, 2500, 4500);
  dans("Farine et semoule de blé (kg)", r.kilos["Farine et semoule de blé"].reference, 80, 220);
  dans("Lait (kg)", r.kilos["Lait et produits laitiers (sans le beurre)"].reference, 70, 260);
  dans("Dattes (kg)", r.kilos.Dattes.reference, 8, 50);
  dans("Blé produit en Algérie (%)", r.parts["Blé"].reference, 5, 90);
  for (const [nom, k] of Object.entries(r.kilos)) dans(`${nom} (kg)`, k.reference, 0.2, 250);
  for (const [nom, part] of Object.entries(r.part_calories)) dans(`Calories, ${nom} (%)`, part, 0, 70);
}
