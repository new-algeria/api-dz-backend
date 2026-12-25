/**
 * Les diplômés du supérieur en Algérie par domaine d'études, d'après l'Institut de statistique de l'UNESCO
 * (UIS, CC BY-SA 3.0 IGO), et une photo des effectifs publiée par le ministère de l'Enseignement supérieur (MESRS).
 * Fonctions pures : liste des domaines et indicateurs, lecture de l'API, fichiers et textes de la fiche.
 */
import { nombre, type GroupeSource } from "../commun/publication.js";

export const SLUG = "diplomes-superieur-algerie";
export const CODE = "diplomes";
export const MIGRATION = "20270110000080";

export const URL_UIS = "https://api.uis.unesco.org/api/public";
export const PAGE_UIS = "https://databrowser.uis.unesco.org/";
export const PAGE_MESRS = "https://www.mesrs.dz/agregats-2024-2025/";
export const PAYS = "DZA";

export interface Domaine {
  /** Code du domaine dans les indicateurs de l'UIS (`FOSGP.5T8.<code>`), vérifié sur /definitions/indicators. */
  code: string;
  nom: string;
  nom_en: string;
}

/** Les 10 grands domaines d'études de la classification internationale CITE-F 2013. */
export const DOMAINES: Domaine[] = [
  { code: "F110", nom: "Éducation et formation des enseignants", nom_en: "Education" },
  { code: "F200", nom: "Lettres, langues et arts", nom_en: "Arts and humanities" },
  { code: "F300", nom: "Sciences sociales, journalisme et information", nom_en: "Social sciences, journalism and information" },
  { code: "F400", nom: "Commerce, gestion et droit", nom_en: "Business, administration and law" },
  { code: "F500", nom: "Sciences naturelles et mathématiques", nom_en: "Natural sciences, mathematics and statistics" },
  { code: "F600", nom: "Informatique et numérique", nom_en: "Information and communication technologies" },
  { code: "F700", nom: "Ingénierie, industrie et construction", nom_en: "Engineering, manufacturing and construction" },
  { code: "F800", nom: "Agriculture et vétérinaire", nom_en: "Agriculture, forestry, fisheries and veterinary" },
  { code: "F900", nom: "Santé et action sociale", nom_en: "Health and welfare" },
  { code: "F1000", nom: "Services", nom_en: "Services" },
];

const INCONNU = "FUK";
const codeDomaine = (code: string, sexe: "" | ".F" | ".M" = "") => `FOSGP.5T8.${code}${sexe}`;

/** Autres indicateurs, hors répartition par domaine. */
export const INDICATEURS: { code: string; nom: string }[] = [
  { code: "FOSGP.5T8.F500600700", nom: "Part des sciences, technologies et ingénierie parmi les diplômés" },
  { code: "FOSGP.5T8.F500600700.F", nom: "Part des sciences, technologies et ingénierie parmi les femmes diplômées" },
  { code: "FOSGP.5T8.F500600700.M", nom: "Part des sciences, technologies et ingénierie parmi les hommes diplômés" },
  { code: "FGP.5T8.F500600700", nom: "Part des femmes parmi les diplômés en sciences, technologies et ingénierie" },
  { code: "GGR.6T7", nom: "Taux brut d'obtention d'un premier diplôme (licence, master, ingénieur)" },
  { code: "GGR.6T7.F", nom: "Taux brut d'obtention d'un premier diplôme, femmes" },
  { code: "GGR.6T7.M", nom: "Taux brut d'obtention d'un premier diplôme, hommes" },
];

export const CODES_UIS = [
  ...DOMAINES.flatMap((d) => [codeDomaine(d.code), codeDomaine(d.code, ".F"), codeDomaine(d.code, ".M")]),
  codeDomaine(INCONNU),
  ...INDICATEURS.map((i) => i.code),
];

export const urlDonnees = () =>
  `${URL_UIS}/data/indicators?geoUnit=${PAYS}&indicatorMetadata=false&footnotes=false&${CODES_UIS.map((c) => `indicator=${encodeURIComponent(c)}`).join("&")}`;

export interface EnregistrementUis {
  indicatorId: string;
  geoUnit: string;
  year: number;
  value: number | string | null;
  qualifier?: string | null;
}

export interface ReponseUis {
  records?: EnregistrementUis[];
  hints?: { message: string }[];
}

interface Valeur {
  valeur: number;
  estimee: boolean;
}

/** Valeurs utiles : code → année → valeur. Lève une erreur sur un code inconnu de l'UIS ou une valeur hors de 0–100 %. */
export function lireValeurs(reponse: ReponseUis): Map<string, Map<number, Valeur>> {
  const introuvables = (reponse.hints ?? []).map((h) => h.message).filter((m) => /could not be found/i.test(m));
  if (introuvables.length) throw new Error(`Indicateurs inconnus de l'UIS : ${introuvables.join(" ; ")}`);
  const connus = new Set(CODES_UIS);
  const valeurs = new Map<string, Map<number, Valeur>>();
  for (const e of reponse.records ?? []) {
    if (e.geoUnit !== PAYS || !connus.has(e.indicatorId) || e.value === null || e.value === "") continue;
    const valeur = Number(e.value);
    if (!Number.isFinite(valeur)) continue;
    if (valeur < 0 || valeur > 100) throw new Error(`Valeur hors plage : ${e.indicatorId} ${e.year} = ${valeur}`);
    if (!valeurs.has(e.indicatorId)) valeurs.set(e.indicatorId, new Map());
    valeurs.get(e.indicatorId)!.set(e.year, { valeur: Math.round(valeur * 10) / 10, estimee: e.qualifier === "UIS_EST" });
  }
  return valeurs;
}

export interface LigneLongue {
  annee: number;
  indicateur: string;
  valeur: number;
  unite: string;
  code_indicateur: string;
  /** `estimation-uis` pour une valeur estimée par l'UIS, sinon vide. */
  code_statut: string | null;
}

type Valeurs = ReturnType<typeof lireValeurs>;

const enLignes = (valeurs: Valeurs, series: { code: string; nom: string }[]): LigneLongue[] =>
  series.flatMap(({ code, nom }) =>
    [...(valeurs.get(code) ?? [])]
      .sort(([a], [b]) => a - b)
      .map(([annee, v]) => ({ annee, indicateur: nom, valeur: v.valeur, unite: "%", code_indicateur: code, code_statut: v.estimee ? "estimation-uis" : null }))
  );

/** Fichier principal : part de chaque domaine parmi les diplômés de l'année, en format long. */
export const lignesDomaines = (valeurs: Valeurs) => enLignes(valeurs, DOMAINES.map((d) => ({ code: codeDomaine(d.code), nom: d.nom })));

export const lignesIndicateurs = (valeurs: Valeurs) => enLignes(valeurs, INDICATEURS);

export interface LigneSexe {
  annee: number;
  domaine: string;
  domaine_en: string;
  part_diplomes_pct: number | null;
  part_femmes_diplomees_pct: number | null;
  part_hommes_diplomes_pct: number | null;
}

/** Une ligne par année et par domaine : ce que choisissent les femmes et les hommes diplômés. */
export function lignesParSexe(valeurs: Valeurs): LigneSexe[] {
  const annees = [...new Set(DOMAINES.flatMap((d) => [...(valeurs.get(codeDomaine(d.code))?.keys() ?? [])]))].sort((a, b) => a - b);
  const lire = (code: string, annee: number) => valeurs.get(code)?.get(annee)?.valeur ?? null;
  return annees.flatMap((annee) =>
    DOMAINES.map((d) => ({
      annee,
      domaine: d.nom,
      domaine_en: d.nom_en,
      part_diplomes_pct: lire(codeDomaine(d.code), annee),
      part_femmes_diplomees_pct: lire(codeDomaine(d.code, ".F"), annee),
      part_hommes_diplomes_pct: lire(codeDomaine(d.code, ".M"), annee),
    })).filter((l) => l.part_diplomes_pct !== null)
  );
}

/** Années dont la répartition (domaine inconnu compris) ne fait pas 100 % : un domaine manque chez l'UIS. */
export function anneesIncompletes(valeurs: Valeurs): number[] {
  const sommes = new Map<number, number>();
  for (const code of [...DOMAINES.map((d) => d.code), INCONNU]) {
    for (const [annee, v] of valeurs.get(codeDomaine(code)) ?? []) sommes.set(annee, (sommes.get(annee) ?? 0) + v.valeur);
  }
  return [...sommes].filter(([, somme]) => Math.abs(somme - 100) > 1).map(([annee]) => annee).sort((a, b) => a - b);
}

// ---------------------------------------------------------------- Effectifs du ministère

/**
 * Effectifs de diplômés de la page « Statistiques du secteur 2024/2025 » du MESRS, relevés à la main le 25 décembre 2026
 * (la page est lente et ses compteurs sont dans des attributs HTML : pas de lecture automatique). La page ne dit pas de
 * quelle promotion il s'agit et ses deux découpages n'ont pas le même total : gardés tels quels, jamais additionnés.
 */
export const EFFECTIFS_MESRS = [
  ["Grand domaine", "Sciences et technologies", 80_815],
  ["Grand domaine", "Sciences de la nature et de la vie", 60_280],
  ["Grand domaine", "Sciences humaines et sociales", 177_013],
  ["Grand domaine", "Sciences économiques, de gestion et commerciales", 64_729],
  ["Type d'établissement", "Universités", 349_373],
  ["Type d'établissement", "Centres universitaires", 15_367],
  ["Type d'établissement", "Écoles supérieures", 8_308],
  ["Type d'établissement", "Écoles normales supérieures", 3_901],
].map(([decoupage, categorie, diplomes]) => ({
  decoupage: decoupage as string,
  categorie: categorie as string,
  diplomes: diplomes as number,
  page_ministere: "Statistiques 2024/2025",
}));

export const totalMesrs = (decoupage: string) => EFFECTIFS_MESRS.filter((l) => l.decoupage === decoupage).reduce((s, l) => s + l.diplomes, 0);

// ---------------------------------------------------------------- Rapport et fiche

export const FICHIERS = [
  { nom: "diplomes-par-domaine", formats: ["json", "csv"], principal: "json" },
  { nom: "diplomes-femmes-hommes", formats: ["json", "csv"] },
  { nom: "indicateurs-diplomes", formats: ["json", "csv"] },
] as const;

export const AUTRES_SOURCES: GroupeSource[] = [
  {
    source_slug: "mesrs",
    licence_code: "non-precisee",
    notes: "Effectifs de diplômés publiés par le ministère de l'Enseignement supérieur (page « Statistiques 2024/2025 »).",
    fichiers: [{ nom: "effectifs-diplomes-ministere", formats: ["json", "csv"] }],
  },
];

interface Repere {
  annee: number;
  valeur: number;
}

export interface RapportDiplomes {
  version_uis: string | null;
  premiere_annee: number;
  derniere_annee: number;
  nb_annees: number;
  nb_domaines: number;
  annees_incompletes: number[];
  /** Domaine → première et dernière valeurs. */
  domaines: Record<string, { premiere: Repere; derniere: Repere }>;
  femmes_sciences: Repere | null;
  obtention_femmes: Repere | null;
  obtention_hommes: Repere | null;
  nb_lignes: Record<string, number>;
}

export function rapportDiplomes(valeurs: Valeurs, version: string | null): RapportDiplomes {
  const domaines = lignesDomaines(valeurs);
  const indicateurs = lignesIndicateurs(valeurs);
  const repere = (l: LigneLongue | undefined) => (l ? { annee: l.annee, valeur: l.valeur } : null);
  const dernier = (code: string) => repere(indicateurs.filter((l) => l.code_indicateur === code).at(-1));
  const annees = [...new Set(domaines.map((l) => l.annee))].sort((a, b) => a - b);
  const bornes = Object.fromEntries(
    DOMAINES.flatMap((d) => {
      const lignes = domaines.filter((l) => l.indicateur === d.nom);
      return lignes.length ? [[d.code, { premiere: repere(lignes[0])!, derniere: repere(lignes.at(-1))! }]] : [];
    })
  );
  return {
    version_uis: version,
    premiere_annee: annees[0],
    derniere_annee: annees.at(-1)!,
    nb_annees: annees.length,
    nb_domaines: Object.keys(bornes).length,
    annees_incompletes: anneesIncompletes(valeurs),
    domaines: bornes,
    femmes_sciences: dernier("FGP.5T8.F500600700"),
    obtention_femmes: dernier("GGR.6T7.F"),
    obtention_hommes: dernier("GGR.6T7.M"),
    nb_lignes: {
      "diplomes-par-domaine": domaines.length,
      "diplomes-femmes-hommes": lignesParSexe(valeurs).length,
      "indicateurs-diplomes": indicateurs.length,
      "effectifs-diplomes-ministere": EFFECTIFS_MESRS.length,
    },
  };
}

const pct = (r: Repere | null | undefined) => (r ? `${nombre(r.valeur, 1)} %` : "—");

export function champs(r: RapportDiplomes) {
  const titre = {
    fr: "Les diplômés en Algérie : quels domaines d'études\u00a0?",
    en: "Graduates in Algeria: which fields of study?",
    ar: "الخريجون في الجزائر: ما هي مجالات الدراسة؟",
  };
  const description = {
    fr: `Informatique, santé, droit, lettres, ingénierie… La part de ${r.nb_domaines} grands domaines d'études parmi les diplômés du supérieur en Algérie, de ${r.premiere_annee} à ${r.derniere_annee}, pour les femmes et les hommes (UNESCO), et le nombre de diplômés publié par le ministère de l'Enseignement supérieur.`,
    en: `IT, health, law, humanities, engineering… The share of ${r.nb_domaines} broad fields of study among higher education graduates in Algeria, from ${r.premiere_annee} to ${r.derniere_annee}, for women and men (UNESCO), plus the number of graduates published by the Ministry of Higher Education.`,
    ar: `الإعلام الآلي، الصحة، الحقوق، الآداب، الهندسة… حصة ${r.nb_domaines} مجالات دراسية كبرى من خريجي التعليم العالي في الجزائر من ${r.premiere_annee} إلى ${r.derniere_annee}، للنساء والرجال (اليونسكو)، مع عدد الخريجين الذي نشرته وزارة التعليم العالي.`,
  };
  const classes = DOMAINES.filter((d) => r.domaines[d.code]).sort((a, b) => r.domaines[b.code].derniere.valeur - r.domaines[a.code].derniere.valeur);
  const incompletes = r.annees_incompletes.length
    ? `\n- **Répartition incomplète** en ${r.annees_incompletes.join(", ")} : l'UNESCO ne donne pas tous les domaines cette année-là, le total n'atteint pas 100 %.`
    : "";
  const readme = `## Les diplômés en Algérie, par domaine d'études

| Domaine d'études | ${r.premiere_annee} | ${r.derniere_annee} |
|---|---|---|
${classes.map((d) => `| ${d.nom} | ${pct(r.domaines[d.code].premiere)} | **${pct(r.domaines[d.code].derniere)}** |`).join("\n")}

En ${r.femmes_sciences?.annee ?? "—"}, **${pct(r.femmes_sciences)} des diplômés en sciences, technologies et ingénierie sont des femmes**.

### Combien de diplômés ?
L'UNESCO publie des pourcentages. Pour les effectifs, le ministère de l'Enseignement supérieur donne sur sa page « Statistiques 2024/2025 » :

| Grand domaine | Diplômés |
|---|---|
${EFFECTIFS_MESRS.filter((l) => l.decoupage === "Grand domaine").map((l) => `| ${l.categorie} | ${nombre(l.diplomes)} |`).join("\n")}

À lire avec prudence : la page ne précise pas de quelle promotion il s'agit, et ses deux découpages n'ont pas le même total (${nombre(totalMesrs("Grand domaine"))} par domaine, ${nombre(totalMesrs("Type d'établissement"))} par type d'établissement).

### Fichiers
- \`diplomes-par-domaine\` (principal) : une ligne par année et par domaine (\`annee\`, \`indicateur\` = domaine, \`valeur\` en %, \`code_indicateur\` de l'UIS, \`code_statut\` : \`estimation-uis\` si la valeur est estimée par l'UIS).
- \`diplomes-femmes-hommes\` : par année et par domaine, la part du domaine parmi tous les diplômés, parmi les femmes diplômées et parmi les hommes diplômés.
- \`indicateurs-diplomes\` : part des sciences, technologies et ingénierie, part des femmes parmi ces diplômés, taux brut d'obtention d'un premier diplôme.
- \`effectifs-diplomes-ministere\` : nombre de diplômés publié par le ministère, par grand domaine et par type d'établissement (source : MESRS).

### Comment lire ces chiffres
- **Ce sont des parts** : si un domaine recule en %, son nombre de diplômés n'a pas forcément baissé, car le nombre total de diplômés change aussi.
- **Tous les diplômes du supérieur** sont comptés : licence, master, ingénieur, doctorat, diplômes courts.
- **Femmes et hommes** : 3 % en informatique dans la colonne des femmes veut dire que, sur 100 femmes diplômées cette année-là, 3 le sont en informatique. Ce n'est pas la part des femmes parmi les diplômés en informatique.
- **Taux brut d'obtention** : diplômés rapportés à la population qui a l'âge habituel du diplôme, quel que soit leur âge réel.
- Les domaines sont ceux de la classification internationale (CITE-F 2013) : ils ne correspondent pas exactement à ceux du ministère. Pas de détail par spécialité (médecine, pharmacie…) ni par université.
- Une année correspond à l'année où finit l'année universitaire (2025 = 2024-2025).

### À savoir
- Des années manquent : elles ne sont jamais complétées.${incompletes}
- Ces chiffres sont transmis par l'Algérie puis harmonisés par l'UNESCO : ils peuvent différer de ceux du ministère.
- Ils ne disent rien de l'emploi après le diplôme : pour les secteurs qui font travailler, voir « L'emploi en Algérie, par secteur et par métier ».

### Sources et licences
- Institut de statistique de l'UNESCO (UIS)${r.version_uis ? `, version des données ${r.version_uis}` : ""}, ${PAGE_UIS}. Licence CC BY-SA 3.0 IGO : toute réutilisation cite l'UIS et se partage sous la même licence.
- Effectifs : ministère de l'Enseignement supérieur et de la Recherche scientifique, ${PAGE_MESRS} (page consultée le 25 décembre 2026, licence non précisée).
`;
  return {
    titre,
    description,
    readme,
    categorie_slug: "education",
    source_slug: "unesco",
    licence_code: "CC-BY-SA-3.0-IGO",
    licence_details: "Institut de statistique de l'UNESCO (UIS) — CC BY-SA 3.0 IGO ; effectifs du ministère de l'Enseignement supérieur : licence non précisée",
    url_source: PAGE_UIS,
    mots_cles: ["diplômés", "diplôme", "université", "études", "filières", "formation", "licence", "master", "informatique", "santé", "droit", "ingénieur", "femmes", "UNESCO", "MESRS", "خريجون", "شهادات"],
    frequence_maj: "annuelle",
    infos_source: {
      producteur: "Institut de statistique de l'UNESCO (UIS)",
      // Chiffre de la carte du catalogue : « 10 domaines d'études ».
      nb_enregistrements: r.nb_domaines,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: r.derniere_annee,
      version_uis: r.version_uis,
      methode: "API publique de l'UIS : répartition des diplômés du supérieur (CITE 5 à 8) par domaine (CITE-F 2013), valeurs absentes jamais complétées.",
    },
  };
}

export const resume = (r: RapportDiplomes) =>
  `UIS ${r.version_uis ?? "?"} : ${r.nb_domaines} domaines d'études, ${r.nb_annees} années de ${r.premiere_annee} à ${r.derniere_annee}`;

export function controler(r: RapportDiplomes) {
  if (r.nb_domaines !== DOMAINES.length) throw new Error(`${r.nb_domaines} domaines avec des valeurs, ${DOMAINES.length} attendus.`);
  if (r.nb_annees < 12) throw new Error(`Seulement ${r.nb_annees} années (UIS incomplet ?).`);
  if (r.annees_incompletes.includes(r.derniere_annee)) throw new Error(`La répartition de ${r.derniere_annee} ne fait pas 100 %.`);
  const anciens = Object.entries(r.domaines).filter(([, d]) => d.derniere.annee !== r.derniere_annee).map(([code]) => code);
  if (anciens.length) throw new Error(`Domaines sans valeur en ${r.derniere_annee} : ${anciens.join(", ")}`);
}
