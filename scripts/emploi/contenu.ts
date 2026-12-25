/**
 * L'emploi en Algérie par secteur et par métier, d'après l'Organisation internationale du travail (OIT, ILOSTAT, CC BY 4.0).
 * Fonctions pures : indicateurs lus, noms des secteurs et des métiers, fichiers et textes de la fiche.
 *
 * Séries « ILO modelled estimates » : l'OIT recale ses estimations sur les enquêtes emploi de l'ONS quand elle les a
 * (la dernière reprise date de 2017), puis les prolonge par un modèle. L'année de l'édition et les suivantes sont des
 * projections. Toujours le dire.
 */
import { nombre } from "../commun/publication.js";

export const SLUG = "emploi-secteurs-algerie";
export const CODE = "emploi-secteurs";
export const MIGRATION = "20270110000080";

export const URL_OIT = "https://rplumber.ilo.org";
export const PAGE_OIT = "https://ilostat.ilo.org/data/";
export const PAYS = "DZA";

export const IND_SECTEURS = "EMP_2EMP_SEX_ECO_NB";
export const IND_METIERS = "EMP_2EMP_SEX_OCU_NB";
export const IND_ENQUETES = "EMP_TEMP_SEX_ECO_NB";
export const IND_CHOMAGE = "UNE_2EAP_SEX_AGE_RT";
export const IND_ACTIVITE = "EAP_2WAP_SEX_AGE_RT";
export const IND_TAUX_EMPLOI = "EMP_2WAP_SEX_AGE_RT";
export const IND_JEUNES = "EIP_2EET_SEX_RT";
export const INDICATEURS_OIT = [IND_SECTEURS, IND_METIERS, IND_ENQUETES, IND_CHOMAGE, IND_ACTIVITE, IND_TAUX_EMPLOI, IND_JEUNES] as const;

export const urlIndicateur = (indicateur: string) => `${URL_OIT}/data/indicator/?id=${indicateur}_A&ref_area=${PAYS}&type=both&format=.csv`;

export interface Categorie {
  code: string;
  nom: string;
  nom_en: string;
}

export const TOUS_SECTEURS = "Tous les secteurs";
export const TOUS_METIERS = "Tous les métiers";

/** Les 21 sections de la classification internationale des activités (CITI rév. 4), dites simplement. */
export const SECTEURS: Categorie[] = [
  { code: "A", nom: "Agriculture, forêt et pêche", nom_en: "Agriculture, forestry and fishing" },
  { code: "B", nom: "Mines, pétrole et gaz (extraction)", nom_en: "Mining and quarrying" },
  { code: "C", nom: "Industrie et fabrication", nom_en: "Manufacturing" },
  { code: "D", nom: "Électricité et gaz (distribution)", nom_en: "Electricity, gas, steam and air conditioning supply" },
  { code: "E", nom: "Eau, assainissement et déchets", nom_en: "Water supply, sewerage and waste management" },
  { code: "F", nom: "Construction", nom_en: "Construction" },
  { code: "G", nom: "Commerce et réparation automobile", nom_en: "Wholesale and retail trade, repair of motor vehicles" },
  { code: "H", nom: "Transport et entreposage", nom_en: "Transportation and storage" },
  { code: "I", nom: "Hôtels, cafés et restaurants", nom_en: "Accommodation and food service activities" },
  { code: "J", nom: "Informatique, télécoms et médias", nom_en: "Information and communication" },
  { code: "K", nom: "Banques et assurances", nom_en: "Financial and insurance activities" },
  { code: "L", nom: "Immobilier", nom_en: "Real estate activities" },
  { code: "M", nom: "Études, conseil et recherche", nom_en: "Professional, scientific and technical activities" },
  { code: "N", nom: "Services aux entreprises (sécurité, nettoyage…)", nom_en: "Administrative and support service activities" },
  { code: "O", nom: "Administration publique et défense", nom_en: "Public administration and defence, compulsory social security" },
  { code: "P", nom: "Enseignement", nom_en: "Education" },
  { code: "Q", nom: "Santé et action sociale", nom_en: "Human health and social work activities" },
  { code: "R", nom: "Arts, sports et loisirs", nom_en: "Arts, entertainment and recreation" },
  { code: "S", nom: "Autres services (coiffure, réparation, associations…)", nom_en: "Other service activities" },
  { code: "T", nom: "Emplois chez les particuliers", nom_en: "Activities of households as employers" },
  { code: "U", nom: "Ambassades et organisations internationales", nom_en: "Activities of extraterritorial organizations and bodies" },
];

/** Groupes de la classification internationale des professions (CITP-08), tels que l'OIT les estime pour l'Algérie. */
export const METIERS: Categorie[] = [
  { code: "1", nom: "Directeurs et gérants", nom_en: "Managers" },
  { code: "2", nom: "Professions intellectuelles (enseignants, médecins, ingénieurs…)", nom_en: "Professionals" },
  { code: "3", nom: "Techniciens et professions intermédiaires", nom_en: "Technicians and associate professionals" },
  { code: "4", nom: "Employés de bureau", nom_en: "Clerical support workers" },
  { code: "5", nom: "Vendeurs, commerçants et services aux personnes", nom_en: "Service and sales workers" },
  { code: "7", nom: "Artisans et ouvriers qualifiés", nom_en: "Craft and related trades workers" },
  { code: "8", nom: "Conducteurs et opérateurs de machines", nom_en: "Plant and machine operators, and assemblers" },
  { code: "96", nom: "Agriculteurs qualifiés et métiers élémentaires", nom_en: "Elementary occupations and skilled agricultural, forestry and fishery workers" },
];

// ---------------------------------------------------------------- Lecture

export interface LigneOit {
  indicateur: string;
  libelle: string;
  sexe: "T" | "F" | "M";
  classe: string;
  annee: number;
  valeur: number;
  /** Année recalée sur une enquête nationale (« Real value », « Adjusted »). */
  enquete: boolean;
}

/** CSV avec guillemets (les libellés de l'OIT contiennent des virgules). */
export function analyserCsv(texte: string): Record<string, string>[] {
  const lignes: string[][] = [];
  let ligne: string[] = [];
  let cellule = "";
  let cite = false;
  const source = texte.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (cite) {
      if (c === '"' && source[i + 1] === '"') (cellule += '"'), i++;
      else if (c === '"') cite = false;
      else cellule += c;
    } else if (c === '"') cite = true;
    else if (c === ",") ligne.push(cellule), (cellule = "");
    else if (c === "\n") {
      ligne.push(cellule);
      lignes.push(ligne);
      ligne = [];
      cellule = "";
    } else if (c !== "\r") cellule += c;
  }
  if (cellule || ligne.length) lignes.push([...ligne, cellule]);
  const [entete, ...corps] = lignes;
  return corps.filter((l) => l.length === entete.length).map((l) => Object.fromEntries(entete.map((nom, i) => [nom, l[i]])));
}

const COLONNES = ["ref_area", "indicator", "indicator.label", "sex", "time", "obs_value"];

/** Lignes de l'Algérie d'un indicateur ; colonnes manquantes (format de l'OIT changé) → erreur. */
export function lireOit(texte: string, indicateur: string): LigneOit[] {
  const brutes = analyserCsv(texte);
  const manquantes = COLONNES.filter((c) => !(c in (brutes[0] ?? {})));
  if (manquantes.length) throw new Error(`${indicateur} : colonnes absentes de la réponse de l'OIT (${manquantes.join(", ")}).`);
  return brutes.flatMap((b) => {
    const valeur = Number(b.obs_value);
    if (b.ref_area !== PAYS || b.indicator !== indicateur || b.obs_value.trim() === "" || !Number.isFinite(valeur)) return [];
    return [{
      indicateur,
      libelle: b["indicator.label"],
      sexe: b.sex.replace("SEX_", "") as LigneOit["sexe"],
      classe: b.classif1 ?? "",
      annee: Number(b.time),
      valeur,
      enquete: ["Real value", "Adjusted"].includes(b["obs_status.label"] ?? ""),
    }];
  });
}

/** « … ILO modelled estimates, Nov. 2026 (thousands) » → 2026 : cette année et les suivantes sont des projections. */
export function anneeEdition(lignes: LigneOit[]): number {
  const annee = /modelled estimates,[^(]*?(\d{4})/i.exec(lignes[0]?.libelle ?? "")?.[1];
  if (!annee) throw new Error(`Édition introuvable dans le libellé de l'OIT : « ${lignes[0]?.libelle ?? "aucune ligne"} ».`);
  return Number(annee);
}

export type TypeValeur = "estimation" | "projection";
const typeDe = (annee: number, edition: number): TypeValeur => (annee >= edition ? "projection" : "estimation");

/** Milliers de personnes → personnes, arrondies à la centaine. */
const personnes = (milliers: number) => Math.round(milliers * 10) * 100;
const dixieme = (n: number) => Math.round(n * 10) / 10;

export interface LigneLongue {
  annee: number;
  indicateur: string;
  valeur: number;
  unite: string;
  type: TypeValeur;
  code_categorie: string;
}

const NOMENCLATURES = {
  secteurs: { prefixe: "ECO_ISIC4_", categories: SECTEURS, tous: TOUS_SECTEURS },
  metiers: { prefixe: "OCU_ISCO08_", categories: METIERS, tous: TOUS_METIERS },
} as const;
type Nomenclature = keyof typeof NOMENCLATURES;

const avecTotal = (n: Nomenclature): Categorie[] => [{ code: "TOTAL", nom: NOMENCLATURES[n].tous, nom_en: "Total" }, ...NOMENCLATURES[n].categories];

/** Emploi par catégorie (les deux sexes) en format long ; `indicateur` est la seule colonne texte lue par la courbe avec `type`. */
export function lignesEmploi(lignes: LigneOit[], nomenclature: Nomenclature): LigneLongue[] {
  const edition = anneeEdition(lignes);
  const { prefixe } = NOMENCLATURES[nomenclature];
  return avecTotal(nomenclature).flatMap((c) =>
    lignes
      .filter((l) => l.sexe === "T" && l.classe === prefixe + c.code)
      .sort((a, b) => a.annee - b.annee)
      .map((l) => ({ annee: l.annee, indicateur: c.nom, valeur: personnes(l.valeur), unite: "personnes", type: typeDe(l.annee, edition), code_categorie: c.code }))
  );
}

export interface LigneSexe {
  annee: number;
  secteur: string;
  secteur_en: string;
  ensemble: number;
  femmes: number;
  hommes: number;
  part_femmes_pct: number;
  type: TypeValeur;
  code_secteur: string;
}

export function lignesFemmesHommes(lignes: LigneOit[]): LigneSexe[] {
  const edition = anneeEdition(lignes);
  const cle = (sexe: string, classe: string, annee: number) => `${sexe}|${classe}|${annee}`;
  const valeurs = new Map(lignes.map((l) => [cle(l.sexe, l.classe, l.annee), l.valeur]));
  const annees = [...new Set(lignes.map((l) => l.annee))].sort((a, b) => a - b);
  return annees.flatMap((annee) =>
    avecTotal("secteurs").flatMap((c) => {
      const classe = NOMENCLATURES.secteurs.prefixe + c.code;
      const [t, f, m] = ["T", "F", "M"].map((s) => valeurs.get(cle(s, classe, annee)));
      if (t === undefined || f === undefined || m === undefined || t <= 0) return [];
      return [{ annee, secteur: c.nom, secteur_en: c.nom_en, ensemble: personnes(t), femmes: personnes(f), hommes: personnes(m), part_femmes_pct: dixieme((100 * f) / t), type: typeDe(annee, edition), code_secteur: c.code }];
    })
  );
}

const TOUS_AGES = "AGE_YTHADULT_YGE15";
const JEUNES = "AGE_YTHADULT_Y15-24";

/** Séries du marché du travail : indicateur de l'OIT, sexe, classe d'âge → nom affiché. */
export const SERIES_MARCHE: { indicateur: string; sexe: LigneOit["sexe"]; classe: string; nom: string }[] = [
  { indicateur: IND_CHOMAGE, sexe: "T", classe: TOUS_AGES, nom: "Taux de chômage" },
  { indicateur: IND_CHOMAGE, sexe: "F", classe: TOUS_AGES, nom: "Taux de chômage des femmes" },
  { indicateur: IND_CHOMAGE, sexe: "M", classe: TOUS_AGES, nom: "Taux de chômage des hommes" },
  { indicateur: IND_CHOMAGE, sexe: "T", classe: JEUNES, nom: "Taux de chômage des jeunes (15-24 ans)" },
  { indicateur: IND_ACTIVITE, sexe: "T", classe: TOUS_AGES, nom: "Taux d'activité" },
  { indicateur: IND_ACTIVITE, sexe: "F", classe: TOUS_AGES, nom: "Taux d'activité des femmes" },
  { indicateur: IND_ACTIVITE, sexe: "M", classe: TOUS_AGES, nom: "Taux d'activité des hommes" },
  { indicateur: IND_TAUX_EMPLOI, sexe: "T", classe: TOUS_AGES, nom: "Taux d'emploi" },
  { indicateur: IND_JEUNES, sexe: "T", classe: "", nom: "Jeunes sans emploi, ni études, ni formation (15-24 ans)" },
];

export interface LigneMarche {
  annee: number;
  indicateur: string;
  valeur: number;
  unite: string;
  type: TypeValeur;
  /** `enquete` : valeur d'une enquête nationale reprise par l'OIT ; `modelise` : estimation du modèle. */
  code_statut: "enquete" | "modelise";
}

export function lignesMarche(parIndicateur: Record<string, LigneOit[]>): LigneMarche[] {
  return SERIES_MARCHE.flatMap((s) => {
    const lignes = parIndicateur[s.indicateur] ?? [];
    const edition = anneeEdition(lignes);
    return lignes
      .filter((l) => l.sexe === s.sexe && l.classe === s.classe)
      .sort((a, b) => a.annee - b.annee)
      .map((l) => ({ annee: l.annee, indicateur: s.nom, valeur: dixieme(l.valeur), unite: "%", type: typeDe(l.annee, edition), code_statut: l.enquete ? ("enquete" as const) : ("modelise" as const) }));
  });
}

export interface LigneEnquete {
  annee: number;
  ensemble: number;
  agriculture: number | null;
  industrie_construction: number | null;
  services: number | null;
  non_classe: number | null;
}

/** Ce que les enquêtes emploi ont mesuré, sans modèle : grands secteurs, une ligne par enquête transmise à l'OIT. */
export function lignesEnquetes(lignes: LigneOit[]): LigneEnquete[] {
  const lire = (annee: number, code: string) => {
    const l = lignes.find((x) => x.sexe === "T" && x.annee === annee && x.classe === `ECO_SECTOR_${code}`);
    return l ? personnes(l.valeur) : null;
  };
  return [...new Set(lignes.map((l) => l.annee))]
    .sort((a, b) => a - b)
    .map((annee) => ({ annee, ensemble: lire(annee, "TOTAL"), agriculture: lire(annee, "AGR"), industrie_construction: lire(annee, "IND"), services: lire(annee, "SER"), non_classe: lire(annee, "X") }))
    .filter((l): l is LigneEnquete => l.ensemble !== null);
}

// ---------------------------------------------------------------- Rapport et fiche

export const FICHIERS = [
  { nom: "emploi-par-secteur", formats: ["json", "csv"], principal: "json" },
  { nom: "emploi-par-metier", formats: ["json", "csv"] },
  { nom: "emploi-femmes-hommes", formats: ["json", "csv"] },
  { nom: "chomage-et-activite", formats: ["json", "csv"] },
  { nom: "enquetes-emploi", formats: ["json", "csv"] },
] as const;

export interface RapportEmploi {
  edition: number;
  premiere_annee: number;
  /** Dernière année estimée (les suivantes sont des projections). */
  derniere_annee: number;
  derniere_enquete: number;
  nb_secteurs: number;
  nb_metiers: number;
  /** Écart entre la somme des secteurs et le total de la dernière année estimée, en %. */
  ecart_total_pct: number;
  /** Écart entre le total estimé et celui de la dernière enquête, la même année, en %. */
  ecart_enquete_pct: number;
  total: number;
  part_femmes_pct: number;
  secteurs: { nom: string; valeur: number; valeur_enquete: number; part_femmes_pct: number }[];
  chomage: Record<string, number>;
  nb_lignes: Record<string, number>;
}

export function rapportEmploi(edition: number, fichiers: { secteurs: LigneLongue[]; metiers: LigneLongue[]; sexes: LigneSexe[]; marche: LigneMarche[]; enquetes: LigneEnquete[] }): RapportEmploi {
  const { secteurs, metiers, sexes, marche, enquetes } = fichiers;
  const estimees = secteurs.filter((l) => l.type === "estimation");
  const annees = estimees.map((l) => l.annee);
  const derniere = Math.max(...annees);
  const enquete = enquetes.at(-1)?.annee ?? NaN;
  const valeur = (annee: number, code: string) => secteurs.find((l) => l.annee === annee && l.code_categorie === code)?.valeur ?? NaN;
  const femmes = (code: string) => sexes.find((l) => l.annee === derniere && l.code_secteur === code)?.part_femmes_pct ?? NaN;
  const details = SECTEURS.filter((s) => Number.isFinite(valeur(derniere, s.code))).map((s) => ({
    nom: s.nom,
    valeur: valeur(derniere, s.code),
    valeur_enquete: valeur(enquete, s.code),
    part_femmes_pct: femmes(s.code),
  }));
  const total = valeur(derniere, "TOTAL");
  const somme = details.reduce((s, d) => s + d.valeur, 0);
  return {
    edition,
    premiere_annee: Math.min(...annees),
    derniere_annee: derniere,
    derniere_enquete: enquete,
    nb_secteurs: details.length,
    nb_metiers: new Set(metiers.filter((l) => l.code_categorie !== "TOTAL").map((l) => l.code_categorie)).size,
    ecart_total_pct: Math.round((1000 * Math.abs(somme - total)) / total) / 10,
    ecart_enquete_pct: Math.round((1000 * Math.abs(valeur(enquete, "TOTAL") - (enquetes.at(-1)?.ensemble ?? NaN))) / (enquetes.at(-1)?.ensemble ?? NaN)) / 10,
    total,
    part_femmes_pct: femmes("TOTAL"),
    secteurs: details.sort((a, b) => b.valeur - a.valeur),
    chomage: Object.fromEntries(marche.filter((l) => l.annee === derniere).map((l) => [l.indicateur, l.valeur])),
    nb_lignes: {
      "emploi-par-secteur": secteurs.length,
      "emploi-par-metier": metiers.length,
      "emploi-femmes-hommes": sexes.length,
      "chomage-et-activite": marche.length,
      "enquetes-emploi": enquetes.length,
    },
  };
}

const millions = (n: number) => `${nombre(n / 1e6, 2)} million${n >= 2e6 ? "s" : ""}`;
const court = (n: number) => (n >= 1e6 ? millions(n) : nombre(Math.round(n / 1000) * 1000));
const signe = (d: { valeur: number; valeur_enquete: number }) => {
  const v = Math.round((100 * (d.valeur - d.valeur_enquete)) / d.valeur_enquete);
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)} %`;
};

export function champs(r: RapportEmploi) {
  const titre = {
    fr: "L'emploi en Algérie, par secteur et par métier",
    en: "Employment in Algeria, by sector and occupation",
    ar: "التشغيل في الجزائر حسب القطاع والمهنة",
  };
  const description = {
    fr: `Commerce, construction, santé, enseignement… Combien de personnes travaillent dans chacun des ${r.nb_secteurs} secteurs d'activité en Algérie, depuis ${r.premiere_annee}, avec les métiers, la part des femmes et le chômage. Estimations de l'Organisation internationale du travail (OIT).`,
    en: `Trade, construction, health, education… How many people work in each of the ${r.nb_secteurs} economic sectors in Algeria since ${r.premiere_annee}, with occupations, the share of women and unemployment. Estimates by the International Labour Organization (ILO).`,
    ar: `التجارة، البناء، الصحة، التعليم… كم عدد العاملين في كل قطاع من قطاعات النشاط الـ${r.nb_secteurs} في الجزائر منذ ${r.premiere_annee}، مع المهن وحصة النساء والبطالة. تقديرات منظمة العمل الدولية.`,
  };
  const premiers = r.secteurs.slice(0, 10);
  const feminins = r.secteurs.filter((s) => s.valeur >= 100_000).sort((a, b) => b.part_femmes_pct - a.part_femmes_pct).slice(0, 3);
  const pct = (nom: string) => (Number.isFinite(r.chomage[nom]) ? `${nombre(r.chomage[nom], 1)} %` : "—");
  const readme = `## L'emploi en Algérie, par secteur et par métier

En ${r.derniere_annee}, environ **${millions(r.total)} de personnes** travaillent en Algérie, d'après les estimations de l'Organisation internationale du travail (OIT).

| Secteur (les 10 premiers) | Personnes en ${r.derniere_annee} (estimé) | Depuis ${r.derniere_enquete} |
|---|---|---|
${premiers.map((s) => `| ${s.nom} | ${court(s.valeur)} | ${signe(s)} |`).join("\n")}

- **Femmes** : ${nombre(r.part_femmes_pct)} % des personnes qui travaillent, mais ${feminins.map((s) => `${nombre(s.part_femmes_pct)} % dans « ${s.nom} »`).join(", ")}.
- **Chômage** (${r.derniere_annee}, estimé) : ${pct("Taux de chômage")} en moyenne, ${pct("Taux de chômage des femmes")} chez les femmes, ${pct("Taux de chômage des jeunes (15-24 ans)")} chez les 15-24 ans.

### ⚠️ Des estimations après ${r.derniere_enquete}
La dernière enquête emploi algérienne reprise par l'OIT date de **${r.derniere_enquete}**. Jusque-là, les chiffres sont recalés sur les enquêtes disponibles ; **ensuite, ils viennent d'un modèle**, et à partir de ${r.edition} ce sont des **projections** (en pointillés sur la courbe). Ils donnent une tendance, pas un comptage. L'Office national des statistiques (ONS) a publié depuis d'autres enquêtes, qui restent la référence nationale et peuvent donner d'autres chiffres, en particulier pour le chômage.

### Fichiers
- \`emploi-par-secteur\` (principal) : une ligne par année et par secteur (\`annee\`, \`indicateur\` = secteur, \`valeur\` en personnes, \`type\` = estimation ou projection, \`code_categorie\` = section de la CITI rév. 4).
- \`emploi-par-metier\` : la même chose pour ${r.nb_metiers} groupes de métiers (CITP-08).
- \`emploi-femmes-hommes\` : par année et par secteur, ensemble, femmes, hommes et part des femmes.
- \`chomage-et-activite\` : taux de chômage (femmes, hommes, jeunes), d'activité et d'emploi, jeunes sans emploi ni études ; \`code_statut\` = \`enquete\` quand la valeur vient d'une enquête nationale, \`modelise\` sinon.
- \`enquetes-emploi\` : ce que les enquêtes ont mesuré, sans modèle, par grand secteur.

### Comment lire ces chiffres
- **Personnes en emploi, pas embauches** : ces données ne disent pas combien de personnes sont recrutées chaque année, ni combien d'offres sont publiées.
- **Emploi au sens du BIT** : toute personne de 15 ans ou plus qui a travaillé au moins une heure dans la semaine de référence, salariée ou à son compte, déclarée ou non.
- **Taux de chômage** : part des chômeurs parmi les personnes qui travaillent ou cherchent un emploi, pas parmi toute la population.
- **Petits secteurs** (moins de 50 000 personnes) : très incertains.
- L'administration publique comprend la défense et la sécurité sociale ; les écoles et hôpitaux publics sont comptés dans l'enseignement et la santé.

### À savoir
- Dans \`enquetes-emploi\`, une partie des emplois de 2013 et 2014 n'est pas classée par secteur (\`non_classe\`) : ne pas comparer ces deux années aux autres.
- L'OIT révise toute la série à chaque édition : une valeur peut changer d'une version à l'autre.

### Source et licence
Organisation internationale du travail (OIT), ILOSTAT, estimations modélisées, édition ${r.edition}, ${PAGE_OIT}. Licence CC BY 4.0 : toute réutilisation cite l'OIT (ILOSTAT).
`;
  return {
    titre,
    description,
    readme,
    categorie_slug: "emploi",
    source_slug: "oit-ilostat",
    licence_code: "CC-BY-4.0",
    licence_details: "Organisation internationale du travail (OIT), ILOSTAT — CC BY 4.0",
    url_source: PAGE_OIT,
    mots_cles: ["emploi", "travail", "embauche", "recrutement", "secteurs", "métiers", "chômage", "salariés", "femmes", "jeunes", "construction", "commerce", "OIT", "BIT", "ILOSTAT", "تشغيل", "عمل", "بطالة", "توظيف"],
    frequence_maj: "annuelle",
    infos_source: {
      producteur: "Organisation internationale du travail (OIT)",
      // Chiffre de la carte du catalogue : « 21 secteurs d'activité ».
      nb_enregistrements: r.nb_secteurs,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: r.derniere_annee,
      derniere_enquete: r.derniere_enquete,
      edition_oit: r.edition,
      methode: "Estimations modélisées de l'OIT (ILOSTAT), recalées sur les enquêtes emploi nationales disponibles ; valeurs en milliers converties en personnes, arrondies à la centaine.",
    },
  };
}

export const resume = (r: RapportEmploi) =>
  `OIT, édition ${r.edition} : ${r.nb_secteurs} secteurs, ${r.nb_metiers} groupes de métiers, ${millions(r.total)} de personnes en emploi en ${r.derniere_annee} (estimé), dernière enquête ${r.derniere_enquete}`;

export function controler(r: RapportEmploi) {
  if (r.nb_secteurs !== SECTEURS.length) throw new Error(`${r.nb_secteurs} secteurs avec des valeurs, ${SECTEURS.length} attendus.`);
  if (r.nb_metiers !== METIERS.length) throw new Error(`${r.nb_metiers} groupes de métiers, ${METIERS.length} attendus.`);
  if (!(r.total > 8e6 && r.total < 25e6)) throw new Error(`Emploi total invraisemblable : ${r.total}.`);
  if (!(r.ecart_total_pct <= 1)) throw new Error(`La somme des secteurs s'écarte de ${r.ecart_total_pct} % du total.`);
  if (!(r.ecart_enquete_pct <= 5)) throw new Error(`Le total estimé s'écarte de ${r.ecart_enquete_pct} % de la dernière enquête.`);
  for (const s of SERIES_MARCHE) {
    const valeur = r.chomage[s.nom];
    if (!(valeur > 0 && valeur < 100)) throw new Error(`« ${s.nom} » : pas de valeur plausible en ${r.derniere_annee}.`);
  }
}
