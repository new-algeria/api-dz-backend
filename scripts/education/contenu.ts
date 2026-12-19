/**
 * L'école en Algérie en chiffres, d'après l'Institut de statistique de l'UNESCO (UIS, CC BY-SA 3.0 IGO).
 * Fonctions pures : liste des indicateurs, lecture de la réponse de l'API, fichiers et textes de la fiche.
 */
import { nombre } from "../commun/publication.js";

export const SLUG = "education-algerie";
export const CODE = "education";
export const MIGRATION = "20270101000071";

export const URL_UIS = "https://api.uis.unesco.org/api/public";
export const PAGE_UIS = "https://databrowser.uis.unesco.org/";
export const PAYS = "DZA";

export type Theme = "scolarisation" | "filles et garçons" | "encadrement" | "effectifs" | "parcours" | "alphabétisation" | "dépenses";

export interface Indicateur {
  /** Code de l'indicateur dans l'API de l'UIS (vérifié sur /definitions/indicators). */
  code: string;
  nom: string;
  nom_en: string;
  unite: string;
  theme: Theme;
  decimales: number;
  /** Plage plausible : une valeur dehors bloque la publication (erreur de l'API ou d'unité). */
  plage: [number, number];
  /** Estimation modélisée par l'UIS (et non relevé administratif). */
  modele?: boolean;
}

const pct = { unite: "%", decimales: 1 } as const;
const ratio = { unite: "élèves par enseignant", decimales: 1, theme: "encadrement" as const, plage: [3, 80] as [number, number] };
const parite = { unite: "indice", decimales: 2, theme: "filles et garçons" as const, plage: [0.1, 3] as [number, number] };
const effectif = { decimales: 0, theme: "effectifs" as const };

// Niveaux : primaire (5 ans), cycle moyen (CEM, 4 ans), lycée (3 ans), supérieur. « Moyen et lycée » = secondaire de l'UIS.
export const INDICATEURS: Indicateur[] = [
  { code: "GER.1", nom: "Taux brut de scolarisation, primaire", nom_en: "Gross enrolment ratio, primary", ...pct, theme: "scolarisation", plage: [10, 160] },
  { code: "GER.2", nom: "Taux brut de scolarisation, cycle moyen", nom_en: "Gross enrolment ratio, lower secondary", ...pct, theme: "scolarisation", plage: [10, 160] },
  { code: "GER.3", nom: "Taux brut de scolarisation, lycée", nom_en: "Gross enrolment ratio, upper secondary", ...pct, theme: "scolarisation", plage: [5, 160] },
  { code: "GER.2T3", nom: "Taux brut de scolarisation, moyen et lycée", nom_en: "Gross enrolment ratio, secondary", ...pct, theme: "scolarisation", plage: [5, 160] },
  { code: "GER.5T8", nom: "Taux brut de scolarisation, supérieur", nom_en: "Gross enrolment ratio, tertiary", ...pct, theme: "scolarisation", plage: [0.5, 120] },
  { code: "GER.1.F", nom: "Taux brut de scolarisation des filles, primaire", nom_en: "Gross enrolment ratio, primary, female", ...pct, theme: "filles et garçons", plage: [10, 160] },
  { code: "GER.1.M", nom: "Taux brut de scolarisation des garçons, primaire", nom_en: "Gross enrolment ratio, primary, male", ...pct, theme: "filles et garçons", plage: [10, 160] },
  { code: "GER.2T3.F", nom: "Taux brut de scolarisation des filles, moyen et lycée", nom_en: "Gross enrolment ratio, secondary, female", ...pct, theme: "filles et garçons", plage: [2, 160] },
  { code: "GER.2T3.M", nom: "Taux brut de scolarisation des garçons, moyen et lycée", nom_en: "Gross enrolment ratio, secondary, male", ...pct, theme: "filles et garçons", plage: [2, 160] },
  { code: "GER.5T8.F", nom: "Taux brut de scolarisation des femmes, supérieur", nom_en: "Gross enrolment ratio, tertiary, female", ...pct, theme: "filles et garçons", plage: [0.5, 140] },
  { code: "GER.5T8.M", nom: "Taux brut de scolarisation des hommes, supérieur", nom_en: "Gross enrolment ratio, tertiary, male", ...pct, theme: "filles et garçons", plage: [0.5, 140] },
  { code: "GER.1.GPIA", nom: "Indice de parité filles / garçons, primaire", nom_en: "Gender parity index (GER), primary", ...parite },
  { code: "GER.2T3.GPIA", nom: "Indice de parité filles / garçons, moyen et lycée", nom_en: "Gender parity index (GER), secondary", ...parite },
  { code: "GER.5T8.GPIA", nom: "Indice de parité femmes / hommes, supérieur", nom_en: "Gender parity index (GER), tertiary", ...parite },
  { code: "PTRHC.02", nom: "Élèves par enseignant, préscolaire", nom_en: "Pupil-teacher ratio, pre-primary", ...ratio },
  { code: "PTRHC.1", nom: "Élèves par enseignant, primaire", nom_en: "Pupil-teacher ratio, primary", ...ratio },
  { code: "PTRHC.2", nom: "Élèves par enseignant, cycle moyen", nom_en: "Pupil-teacher ratio, lower secondary", ...ratio },
  { code: "PTRHC.3", nom: "Élèves par enseignant, lycée", nom_en: "Pupil-teacher ratio, upper secondary", ...ratio },
  { code: "FTP.1", nom: "Part des femmes parmi les enseignants, primaire", nom_en: "Female teachers, primary", ...pct, theme: "encadrement", plage: [1, 100] },
  { code: "FTP.2T3", nom: "Part des femmes parmi les enseignants, moyen et lycée", nom_en: "Female teachers, secondary", ...pct, theme: "encadrement", plage: [1, 100] },
  { code: "20060", nom: "Élèves du préscolaire", nom_en: "Enrolment, pre-primary", unite: "élèves", ...effectif, plage: [1_000, 3_000_000] },
  { code: "20062", nom: "Élèves du primaire", nom_en: "Enrolment, primary", unite: "élèves", ...effectif, plage: [500_000, 12_000_000] },
  { code: "20063", nom: "Filles au primaire", nom_en: "Enrolment, primary, female", unite: "élèves", ...effectif, plage: [100_000, 6_000_000] },
  { code: "20082", nom: "Élèves du moyen et du lycée", nom_en: "Enrolment, secondary", unite: "élèves", ...effectif, plage: [50_000, 15_000_000] },
  { code: "20083", nom: "Filles au moyen et au lycée", nom_en: "Enrolment, secondary, female", unite: "élèves", ...effectif, plage: [10_000, 8_000_000] },
  { code: "25053", nom: "Étudiants du supérieur", nom_en: "Enrolment, tertiary", unite: "étudiants", ...effectif, plage: [10_000, 5_000_000] },
  { code: "20160", nom: "Enseignants du préscolaire", nom_en: "Teachers, pre-primary", unite: "enseignants", ...effectif, plage: [100, 200_000] },
  { code: "20162", nom: "Enseignants du primaire", nom_en: "Teachers, primary", unite: "enseignants", ...effectif, plage: [10_000, 800_000] },
  { code: "20182", nom: "Enseignants du moyen et du lycée", nom_en: "Teachers, secondary", unite: "enseignants", ...effectif, plage: [5_000, 1_000_000] },
  { code: "CR.1", nom: "Taux d'achèvement, primaire", nom_en: "Completion rate, primary", ...pct, theme: "parcours", plage: [10, 100] },
  { code: "CR.2", nom: "Taux d'achèvement, cycle moyen", nom_en: "Completion rate, lower secondary", ...pct, theme: "parcours", plage: [5, 100] },
  { code: "CR.3", nom: "Taux d'achèvement, lycée", nom_en: "Completion rate, upper secondary", ...pct, theme: "parcours", plage: [2, 100] },
  { code: "CR.3.F", nom: "Taux d'achèvement des filles, lycée", nom_en: "Completion rate, upper secondary, female", ...pct, theme: "parcours", plage: [2, 100] },
  { code: "CR.3.M", nom: "Taux d'achèvement des garçons, lycée", nom_en: "Completion rate, upper secondary, male", ...pct, theme: "parcours", plage: [2, 100] },
  { code: "ROFST.MOD.1", nom: "Enfants hors de l'école, âge du primaire", nom_en: "Out-of-school rate, primary age (modelled)", ...pct, theme: "parcours", plage: [0, 80], modele: true },
  { code: "ROFST.MOD.2", nom: "Adolescents hors de l'école, âge du cycle moyen", nom_en: "Out-of-school rate, lower secondary age (modelled)", ...pct, theme: "parcours", plage: [0, 90], modele: true },
  { code: "ROFST.MOD.3", nom: "Jeunes hors de l'école, âge du lycée", nom_en: "Out-of-school rate, upper secondary age (modelled)", ...pct, theme: "parcours", plage: [0, 95], modele: true },
  { code: "LR.AG15T99", nom: "Taux d'alphabétisation des adultes (15 ans et plus)", nom_en: "Adult literacy rate (15+)", ...pct, theme: "alphabétisation", plage: [10, 100] },
  { code: "LR.AG15T99.F", nom: "Taux d'alphabétisation des femmes (15 ans et plus)", nom_en: "Adult literacy rate (15+), female", ...pct, theme: "alphabétisation", plage: [5, 100] },
  { code: "LR.AG15T99.M", nom: "Taux d'alphabétisation des hommes (15 ans et plus)", nom_en: "Adult literacy rate (15+), male", ...pct, theme: "alphabétisation", plage: [10, 100] },
  { code: "LR.AG15T24", nom: "Taux d'alphabétisation des jeunes (15–24 ans)", nom_en: "Youth literacy rate (15–24)", ...pct, theme: "alphabétisation", plage: [20, 100] },
  { code: "XGDP.FSGOV", nom: "Dépenses publiques d'éducation", nom_en: "Government expenditure on education", unite: "% du PIB", decimales: 2, theme: "dépenses", plage: [0.5, 20] },
];

const PAR_CODE = new Map(INDICATEURS.map((i) => [i.code, i]));

/** Adresse des valeurs de l'Algérie pour tous les indicateurs (une seule requête). */
export const urlDonnees = () =>
  `${URL_UIS}/data/indicators?geoUnit=${PAYS}&indicatorMetadata=false&footnotes=false&${INDICATEURS.map((i) => `indicator=${encodeURIComponent(i.code)}`).join("&")}`;

export interface EnregistrementUis {
  indicatorId: string;
  geoUnit: string;
  year: number;
  value: number | string | null;
  qualifier?: string | null;
}

export interface LigneIndicateur {
  annee: number;
  indicateur: string;
  valeur: number;
  unite: string;
  code_indicateur: string;
  /** `estimation-uis` (valeur estimée par l'UIS), `modelise` (série modélisée), sinon vide. */
  code_statut: string | null;
}

const arrondi = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** Réponse de l'API → lignes en format long, triées par indicateur (ordre de la liste) puis par année. */
export function lignesIndicateurs(reponse: { records?: EnregistrementUis[]; hints?: { message: string }[] }): LigneIndicateur[] {
  const introuvables = (reponse.hints ?? []).map((h) => h.message).filter((m) => /could not be found/i.test(m));
  if (introuvables.length) throw new Error(`Indicateurs inconnus de l'UIS : ${introuvables.join(" ; ")}`);
  const lignes: LigneIndicateur[] = [];
  for (const e of reponse.records ?? []) {
    const def = PAR_CODE.get(e.indicatorId);
    const valeur = typeof e.value === "number" ? e.value : Number(e.value);
    if (!def || e.geoUnit !== PAYS || e.value === null || e.value === "" || !Number.isFinite(valeur)) continue;
    const statut = def.modele ? "modelise" : e.qualifier === "UIS_EST" ? "estimation-uis" : null;
    lignes.push({ annee: e.year, indicateur: def.nom, valeur: arrondi(valeur, def.decimales), unite: def.unite, code_indicateur: def.code, code_statut: statut });
  }
  const ordre = new Map(INDICATEURS.map((i, k) => [i.code, k]));
  return lignes.sort((a, b) => (ordre.get(a.code_indicateur) ?? 0) - (ordre.get(b.code_indicateur) ?? 0) || a.annee - b.annee);
}

/** Valeurs hors de leur plage plausible (liste vide si tout va bien). */
export function valeursImplausibles(lignes: LigneIndicateur[]): string[] {
  return lignes
    .filter((l) => {
      const [min, max] = PAR_CODE.get(l.code_indicateur)?.plage ?? [-Infinity, Infinity];
      return l.valeur < min || l.valeur > max;
    })
    .map((l) => `${l.code_indicateur} ${l.annee} = ${l.valeur}`);
}

export interface LigneEffectifs {
  annee: number;
  eleves_prescolaire: number | null;
  eleves_primaire: number | null;
  filles_primaire: number | null;
  eleves_moyen_lycee: number | null;
  filles_moyen_lycee: number | null;
  etudiants_superieur: number | null;
  enseignants_prescolaire: number | null;
  enseignants_primaire: number | null;
  enseignants_moyen_lycee: number | null;
}

const COLONNES_EFFECTIFS: [keyof Omit<LigneEffectifs, "annee">, string][] = [
  ["eleves_prescolaire", "20060"],
  ["eleves_primaire", "20062"],
  ["filles_primaire", "20063"],
  ["eleves_moyen_lycee", "20082"],
  ["filles_moyen_lycee", "20083"],
  ["etudiants_superieur", "25053"],
  ["enseignants_prescolaire", "20160"],
  ["enseignants_primaire", "20162"],
  ["enseignants_moyen_lycee", "20182"],
];

/** Effectifs en format large : une ligne par année où au moins un effectif est connu. */
export function effectifs(lignes: LigneIndicateur[]): LigneEffectifs[] {
  const valeur = new Map(lignes.map((l) => [`${l.code_indicateur}|${l.annee}`, l.valeur]));
  const annees = [...new Set(lignes.filter((l) => COLONNES_EFFECTIFS.some(([, c]) => c === l.code_indicateur)).map((l) => l.annee))].sort((a, b) => a - b);
  return annees.map((annee) => {
    const ligne = { annee } as LigneEffectifs;
    for (const [colonne, code] of COLONNES_EFFECTIFS) ligne[colonne] = valeur.get(`${code}|${annee}`) ?? null;
    return ligne;
  });
}

export interface LigneDictionnaire {
  code_indicateur: string;
  indicateur: string;
  indicateur_en: string;
  unite: string;
  theme: string;
  estimation_modelisee: boolean;
  nb_annees: number;
  premiere_annee: number | null;
  derniere_annee: number | null;
}

export function dictionnaire(lignes: LigneIndicateur[]): LigneDictionnaire[] {
  return INDICATEURS.map((i) => {
    const annees = lignes.filter((l) => l.code_indicateur === i.code).map((l) => l.annee);
    return {
      code_indicateur: i.code,
      indicateur: i.nom,
      indicateur_en: i.nom_en,
      unite: i.unite,
      theme: i.theme,
      estimation_modelisee: Boolean(i.modele),
      nb_annees: annees.length,
      premiere_annee: annees.length ? Math.min(...annees) : null,
      derniere_annee: annees.length ? Math.max(...annees) : null,
    };
  });
}

// ---------------------------------------------------------------- Rapport et fiche

export const FICHIERS = [
  { nom: "indicateurs-education", formats: ["json", "csv"], principal: "json" },
  { nom: "effectifs-scolaires", formats: ["json", "csv"] },
  { nom: "dictionnaire", formats: ["json", "csv"] },
] as const;

export interface RapportEducation {
  version_uis: string | null;
  premiere_annee: number;
  derniere_annee: number;
  nb_indicateurs: number;
  /** Indicateurs de la liste sans aucune valeur pour l'Algérie. */
  sans_valeur: string[];
  /** Dernière valeur connue de quelques indicateurs (code → { annee, valeur }). */
  dernieres: Record<string, { annee: number; valeur: number } | null>;
  /** Première valeur connue, pour comparer. */
  premieres: Record<string, { annee: number; valeur: number } | null>;
  nb_lignes: Record<string, number>;
}

const REPERES = ["GER.1", "GER.2T3", "GER.5T8", "GER.5T8.F", "GER.5T8.M", "GER.1.GPIA", "PTRHC.1", "20062", "20082", "25053", "FTP.1", "LR.AG15T99", "XGDP.FSGOV"];

export function rapportEducation(lignes: LigneIndicateur[], eff: LigneEffectifs[], dico: LigneDictionnaire[], version: string | null): RapportEducation {
  const de = (code: string) => lignes.filter((l) => l.code_indicateur === code);
  const annees = lignes.map((l) => l.annee);
  const presents = new Set(lignes.map((l) => l.code_indicateur));
  return {
    version_uis: version,
    premiere_annee: Math.min(...annees),
    derniere_annee: Math.max(...annees),
    nb_indicateurs: presents.size,
    sans_valeur: INDICATEURS.filter((i) => !presents.has(i.code)).map((i) => i.code),
    dernieres: Object.fromEntries(REPERES.map((c) => [c, de(c).at(-1) ? { annee: de(c).at(-1)!.annee, valeur: de(c).at(-1)!.valeur } : null])),
    premieres: Object.fromEntries(REPERES.map((c) => [c, de(c)[0] ? { annee: de(c)[0].annee, valeur: de(c)[0].valeur } : null])),
    nb_lignes: { "indicateurs-education": lignes.length, "effectifs-scolaires": eff.length, dictionnaire: dico.length },
  };
}

const val = (x: { annee: number; valeur: number } | null | undefined, d = 1) => (x ? nombre(x.valeur, d) : "—");
const an = (x: { annee: number; valeur: number } | null | undefined) => (x ? String(x.annee) : "—");
const millions = (x: { annee: number; valeur: number } | null | undefined) => (x ? nombre(x.valeur / 1e6, 1) : "—");

export function champs(r: RapportEducation) {
  const d = r.dernieres;
  const p = r.premieres;
  const titre = { fr: "L'école en Algérie en chiffres", en: "Education in Algeria in figures", ar: "التعليم في الجزائر بالأرقام" };
  const description = {
    fr: `${r.nb_indicateurs} indicateurs de l'éducation en Algérie de ${r.premiere_annee} à ${r.derniere_annee} (Institut de statistique de l'UNESCO) : scolarisation du primaire au supérieur, filles et garçons, élèves par enseignant, effectifs, achèvement, enfants hors de l'école, alphabétisation et dépenses publiques d'éducation.`,
    en: `${r.nb_indicateurs} education indicators for Algeria from ${r.premiere_annee} to ${r.derniere_annee} (UNESCO Institute for Statistics): enrolment from primary to tertiary, girls and boys, pupils per teacher, enrolment numbers, completion, out-of-school children, literacy and public spending on education.`,
    ar: `${r.nb_indicateurs} مؤشرًا للتعليم في الجزائر من ${r.premiere_annee} إلى ${r.derniere_annee} (معهد اليونسكو للإحصاء): التمدرس من الابتدائي إلى التعليم العالي، الإناث والذكور، عدد التلاميذ لكل معلم، أعداد المتمدرسين، إتمام الدراسة، الأطفال خارج المدرسة، محو الأمية والإنفاق العام على التعليم.`,
  };
  const readme = `## L'école en Algérie en chiffres

En ${an(d["20062"])}, l'Algérie compte environ **${millions(d["20062"])} millions d'élèves au primaire**, ${millions(d["20082"])} millions au cycle moyen et au lycée, et ${millions(d["25053"])} millions d'étudiants dans le supérieur (${an(d["25053"])}).
Au primaire, on compte ${val(d["PTRHC.1"])} élèves par enseignant en ${an(d["PTRHC.1"])} (contre ${val(p["PTRHC.1"])} en ${an(p["PTRHC.1"])}), et ${val(d["FTP.1"], 0)} % des enseignants sont des femmes.
Dans le supérieur, le taux brut de scolarisation des femmes (${val(d["GER.5T8.F"])} %) dépasse celui des hommes (${val(d["GER.5T8.M"])} %) en ${an(d["GER.5T8.F"])}.

### Fichiers
- \`indicateurs-education\` (principal) : une ligne par année et par indicateur (\`annee\`, \`indicateur\`, \`valeur\`, \`unite\`, \`code_indicateur\` de l'UIS, \`code_statut\` : \`estimation-uis\` pour une valeur estimée par l'UIS, \`modelise\` pour les séries modélisées).
- \`effectifs-scolaires\` : une ligne par année, élèves du préscolaire, du primaire (dont filles), du moyen et du lycée (dont filles), étudiants du supérieur, enseignants par niveau.
- \`dictionnaire\` : chaque indicateur avec son code UIS, son nom en anglais, son unité, son thème et les années couvertes.

### Comment lire ces chiffres
- **Niveaux** : primaire (5 ans), cycle moyen (CEM, 4 ans), lycée (3 ans). « Moyen et lycée » correspond à l'enseignement secondaire de l'UNESCO.
- **Taux brut de scolarisation** : élèves inscrits dans un niveau, quel que soit leur âge, rapportés aux enfants qui ont l'âge officiel de ce niveau. Il **peut dépasser 100 %** (redoublements, entrées tardives) : ce n'est pas une erreur.
- **Indice de parité** : taux des filles divisé par celui des garçons (ajusté par l'UIS). 1 = égalité ; au-dessus de 1, les filles sont plus scolarisées.
- **Enfants hors de l'école** : estimations modélisées de l'UIS (séries cohérentes depuis 2000), à prendre comme des ordres de grandeur.
- Les taux d'achèvement et d'alphabétisation reposent sur quelques enquêtes ou recensements seulement : peu d'années sont disponibles.
- Une année correspond à l'année où finit l'année scolaire (2025 = 2024-2025).

### À savoir
- Ce sont les chiffres transmis par l'Algérie à l'UNESCO puis harmonisés pour comparer les pays : ils peuvent différer de ceux du ministère de l'Éducation nationale, du ministère de l'Enseignement supérieur ou de l'ONS, qui restent les références nationales.
- Des années manquent pour certains indicateurs : elles ne sont jamais complétées ni mises à zéro.

### Source et licence
Institut de statistique de l'UNESCO (UIS)${r.version_uis ? `, version des données ${r.version_uis}` : ""}, ${PAGE_UIS}. Licence CC BY-SA 3.0 IGO : toute réutilisation cite l'UIS et se partage sous la même licence.
`;
  return {
    titre,
    description,
    readme,
    categorie_slug: "education",
    source_slug: "unesco",
    licence_code: "CC-BY-SA-3.0-IGO",
    licence_details: "Institut de statistique de l'UNESCO (UIS) — CC BY-SA 3.0 IGO",
    url_source: PAGE_UIS,
    mots_cles: ["éducation", "école", "scolarisation", "élèves", "enseignants", "université", "filles", "alphabétisation", "UNESCO", "UIS"],
    frequence_maj: "annuelle",
    infos_source: {
      producteur: "Institut de statistique de l'UNESCO (UIS)",
      nb_indicateurs: r.nb_indicateurs,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: r.derniere_annee,
      version_uis: r.version_uis,
      methode: "API publique de l'UIS : indicateurs nationaux de l'Algérie (DZA), valeurs absentes jamais complétées.",
    },
  };
}

export const resume = (r: RapportEducation) =>
  `UIS ${r.version_uis ?? "?"} : ${r.nb_indicateurs} indicateurs ${r.premiere_annee}–${r.derniere_annee}, ${nombre((r.dernieres["20062"]?.valeur ?? 0) / 1e6, 2)} millions d'élèves au primaire`;

export function controler(r: RapportEducation) {
  if (r.nb_indicateurs < 30) throw new Error(`Seulement ${r.nb_indicateurs} indicateurs avec des valeurs (UIS incomplet ?).`);
  for (const code of ["GER.1", "20062", "PTRHC.1", "GER.5T8"]) {
    if (!r.dernieres[code] || r.dernieres[code]!.annee < r.derniere_annee - 8) throw new Error(`${code} : pas de valeur récente.`);
  }
}
