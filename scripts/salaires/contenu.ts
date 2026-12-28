/**
 * Les salaires en Algérie, par secteur et par niveau (ONS, enquête annuelle auprès des entreprises, mois de mai).
 *
 * Fonctions pures (testées par `test/salaires.test.ts`). Les salaires viennent de `releve-ons.json`, relevé à la main
 * sur les publications de l'ONS (PDF) et contrôlé par recoupement : voir le README du dossier.
 */
import { nombre } from "../commun/publication.js";

export const SLUG = "salaires-algerie";
export const CODE = "salaires";
export const MIGRATION = "20270114000084";
export const PAGE_ONS = "https://www.ons.dz/IMG/pdf/Salaire_Mai2022.pdf";

export type Statut = "ensemble" | "public" | "prive";
/** Cadres, agents de maîtrise, agents d'exécution, ensemble : DA nets par mois ; null = non publié ou illisible. */
export type Ligne = (number | null)[];
export type Releve = Record<string, Record<Statut, Record<string, Ligne>>>;

export const QUALIFICATIONS = ["Cadres", "Agents de maîtrise", "Agents d'exécution", "Ensemble"] as const;
export const STATUTS: Record<Statut, string> = { ensemble: "public et privé", public: "entreprises publiques", prive: "entreprises privées" };

/** Sections de la nomenclature algérienne des activités (NAA 2000) : nom court et ce que la section contient. */
export const SECTEURS: { cle: string; nom: string; detail: string }[] = [
  { cle: "extraction", nom: "Hydrocarbures et mines", detail: "production et services d'hydrocarbures, mines et carrières" },
  { cle: "finance", nom: "Banques et assurances", detail: "activités financières" },
  { cle: "energie-eau", nom: "Électricité, gaz et eau", detail: "production et distribution, entreprises publiques seulement" },
  { cle: "transports", nom: "Transports et communications", detail: "transports, poste et télécommunications" },
  { cle: "sante-privee", nom: "Santé privée", detail: "cliniques et services de santé privés ; les hôpitaux publics ne sont pas dans l'enquête" },
  { cle: "commerce", nom: "Commerce et réparation", detail: "commerce et réparation" },
  { cle: "industrie", nom: "Industrie", detail: "industries manufacturières" },
  { cle: "services-collectifs", nom: "Loisirs et services personnels", detail: "activités récréatives, culturelles et sportives, services personnels ; entreprises publiques seulement" },
  { cle: "hotels-restaurants", nom: "Hôtels et restaurants", detail: "hôtels et restaurants" },
  { cle: "services-entreprises", nom: "Immobilier et services aux entreprises", detail: "immobilier, location et services aux entreprises" },
  { cle: "construction", nom: "Construction", detail: "bâtiment et travaux publics" },
];

const ONS = "https://www.ons.dz/IMG/pdf/";
/** Une ligne par année d'enquête. `entreprises` = entreprises ayant répondu (null : non indiqué dans l'annuaire). */
export const ENQUETES: { annee: number; publication: string; parution: string; publiques: number | null; privees: number | null; url: string }[] = [
  { annee: 2011, publication: "ONS n° 627", parution: "avril 2013", publiques: 670, privees: 299, url: `${ONS}SALAIRES_Mai2011.pdf` },
  { annee: 2012, publication: "ONS n° 643", parution: "septembre 2013", publiques: 611, privees: 301, url: `${ONS}SALAIRES_2012-2.pdf` },
  { annee: 2013, publication: "Annuaire statistique n° 33 (d'après ONS n° 675)", parution: "", publiques: null, privees: null, url: `${ONS}Salaires-3.pdf` },
  { annee: 2014, publication: "Annuaire statistique n° 33 (d'après ONS n° 708)", parution: "", publiques: null, privees: null, url: `${ONS}Salaires-3.pdf` },
  { annee: 2015, publication: "Annuaire statistique n° 33 (d'après ONS n° 758)", parution: "", publiques: null, privees: null, url: `${ONS}Salaires-3.pdf` },
  { annee: 2017, publication: "ONS n° 874 (rappel de l'année précédente)", parution: "décembre 2019", publiques: null, privees: null, url: `${ONS}salaires_mai_2018.pdf` },
  { annee: 2018, publication: "ONS n° 874", parution: "décembre 2019", publiques: 512, privees: 236, url: `${ONS}salaires_mai_2018.pdf` },
  { annee: 2019, publication: "ONS n° 941", parution: "novembre 2021", publiques: 484, privees: 221, url: `${ONS}i.salaires-mai2019.pdf` },
  { annee: 2020, publication: "ONS n° 988", parution: "avril 2023", publiques: 438, privees: 179, url: `${ONS}Salaire2020.pdf` },
  { annee: 2021, publication: "ONS n° 1022", parution: "avril 2024", publiques: 491, privees: 205, url: `${ONS}Salaire_Mai2021.pdf` },
  { annee: 2022, publication: "ONS n° 1053", parution: "avril 2025", publiques: 457, privees: 227, url: `${ONS}Salaire_Mai2022.pdf` },
];

/** Hausse des prix à la consommation entre 2011 et 2022 (Banque mondiale, `indicateurs-developpement-algerie`), en %. */
export const HAUSSE_PRIX = { de: 2011, a: 2022, pct: 74 };

export const TOUS = "Tous les salariés";
const UNITE = "DA net par mois";

export const FICHIERS = [
  { nom: "salaires-par-secteur", formats: ["json", "csv"], principal: "json" },
  { nom: "salaires-derniere-enquete", formats: ["json", "csv"] },
  { nom: "salaires-detail", formats: ["json", "csv"] },
  { nom: "enquetes", formats: ["json", "csv"] },
] as const;

const annees = (releve: Releve) => Object.keys(releve).map(Number).sort((a, b) => a - b);
/** Clé, nom et position (statut, secteur, qualification) de chaque série de la courbe. */
const SERIES: { nom: string; statut: Statut; secteur: string; q: number }[] = [
  { nom: TOUS, statut: "ensemble", secteur: "ensemble", q: 3 },
  { nom: "Cadres", statut: "ensemble", secteur: "ensemble", q: 0 },
  { nom: "Agents de maîtrise", statut: "ensemble", secteur: "ensemble", q: 1 },
  { nom: "Agents d'exécution", statut: "ensemble", secteur: "ensemble", q: 2 },
  { nom: "Entreprises publiques", statut: "public", secteur: "ensemble", q: 3 },
  { nom: "Entreprises privées", statut: "prive", secteur: "ensemble", q: 3 },
  ...SECTEURS.map((s) => ({ nom: s.nom, statut: "ensemble" as const, secteur: s.cle, q: 3 })),
];

export interface LigneLongue { annee: number; indicateur: string; valeur: number; unite: string }

/** Fichier principal, format long : la courbe du site. */
export function lignesParSecteur(releve: Releve): LigneLongue[] {
  return SERIES.flatMap((s) =>
    annees(releve).flatMap((annee) => {
      const valeur = releve[annee][s.statut][s.secteur]?.[s.q];
      return valeur ? [{ annee, indicateur: s.nom, valeur, unite: UNITE }] : [];
    })
  );
}

/** Une ligne par secteur, statut et qualification, pour chaque enquête. Une valeur non publiée n'a pas de ligne. */
export function lignesDetail(releve: Releve) {
  const secteurs = [...SECTEURS, { cle: "ensemble", nom: "Tous les secteurs" }];
  return annees(releve).flatMap((annee) =>
    secteurs.flatMap((s) =>
      (Object.keys(STATUTS) as Statut[]).flatMap((statut) =>
        QUALIFICATIONS.flatMap((qualification, q) => {
          const salaire = releve[annee][statut][s.cle]?.[q];
          return salaire ? [{ annee, secteur: s.nom, employeur: STATUTS[statut], qualification, salaire_net_moyen_da: salaire }] : [];
        })
      )
    )
  );
}

/** Dernière enquête : un secteur par ligne, du salaire moyen le plus élevé au plus bas. */
export function lignesDerniereEnquete(releve: Releve) {
  const annee = annees(releve).at(-1)!;
  const { ensemble, public: publiques, prive } = releve[annee];
  return [...SECTEURS]
    .sort((a, b) => ensemble[b.cle][3]! - ensemble[a.cle][3]!)
    .map((s) => ({
      secteur: s.nom,
      annee,
      salaire_moyen_da: ensemble[s.cle][3],
      cadres_da: ensemble[s.cle][0],
      agents_maitrise_da: ensemble[s.cle][1],
      agents_execution_da: ensemble[s.cle][2],
      entreprises_publiques_da: publiques[s.cle]?.[3] ?? null,
      entreprises_privees_da: prive[s.cle]?.[3] ?? null,
      contenu: s.detail,
    }));
}

export const lignesEnquetes = () =>
  ENQUETES.map((e) => ({ annee: e.annee, mois: "mai", publication: e.publication, parution: e.parution || null, entreprises_publiques: e.publiques, entreprises_privees: e.privees, url: e.url }));

export interface RapportSalaires {
  premiere_annee: number;
  derniere_annee: number;
  annees: number[];
  nb_secteurs: number;
  premier: number;
  dernier: Ligne;
  publiques: number;
  privees: number;
  hausse_pct: number;
  secteurs: { nom: string; salaire: number; cadres: number; execution: number }[];
  nb_entreprises: number;
  parution: string;
  nb_lignes: Record<string, number>;
}

export function rapportSalaires(releve: Releve, nb_lignes: Record<string, number>): RapportSalaires {
  const liste = annees(releve);
  const [de, a] = [liste[0], liste.at(-1)!];
  const premier = releve[de].ensemble.ensemble[3]!;
  const dernier = releve[a].ensemble.ensemble;
  const enquete = ENQUETES.find((e) => e.annee === a);
  return {
    premiere_annee: de,
    derniere_annee: a,
    annees: liste,
    nb_secteurs: SECTEURS.length,
    premier,
    dernier,
    publiques: releve[a].public.ensemble[3]!,
    privees: releve[a].prive.ensemble[3]!,
    hausse_pct: Math.round((dernier[3]! / premier - 1) * 100),
    secteurs: lignesDerniereEnquete(releve).map((l) => ({ nom: l.secteur, salaire: l.salaire_moyen_da!, cadres: l.cadres_da!, execution: l.agents_execution_da! })),
    nb_entreprises: (enquete?.publiques ?? 0) + (enquete?.privees ?? 0),
    parution: enquete?.parution ?? "",
    nb_lignes,
  };
}

/** Arrondi à la centaine, comme l'ONS dans ses textes. */
const da = (valeur: number) => `${nombre(Math.round(valeur / 100) * 100)} DA`;

export function champs(r: RapportSalaires) {
  const titre = {
    fr: "Les salaires en Algérie, par secteur et par niveau",
    en: "Salaries in Algeria, by sector and job level",
    ar: "الأجور في الجزائر حسب القطاع والمستوى المهني",
  };
  const moyenne = nombre(Math.round(r.dernier[3]! / 100) * 100);
  const description = {
    fr: `Combien gagne-t-on en Algérie ? ${moyenne} DA net par mois en moyenne dans les entreprises en mai ${r.derniere_annee}. Le détail pour ${r.nb_secteurs} secteurs, dans le public et le privé, pour les cadres, les agents de maîtrise et d'exécution, depuis ${r.premiere_annee}. Enquête de l'ONS, sans l'administration ni l'agriculture.`,
    en: `How much do people earn in Algeria? ${moyenne} DZD net per month on average in companies in May ${r.derniere_annee}. Details for ${r.nb_secteurs} sectors, in public and private companies, for managers, supervisors and operatives, since ${r.premiere_annee}. ONS survey, excluding public administration and agriculture.`,
    ar: `كم يبلغ الأجر في الجزائر؟ ${moyenne} دج صافية شهرياً في المتوسط داخل المؤسسات في ماي ${r.derniere_annee}. التفاصيل حسب ${r.nb_secteurs} قطاعاً، في المؤسسات العمومية والخاصة، للإطارات وأعوان التحكم وأعوان التنفيذ، منذ ${r.premiere_annee}. تحقيق الديوان الوطني للإحصائيات، دون الإدارة والفلاحة.`,
  };
  const prix = r.premiere_annee === HAUSSE_PRIX.de && r.derniere_annee === HAUSSE_PRIX.a
    ? ` Sur la même période, les prix à la consommation ont augmenté d'environ ${HAUSSE_PRIX.pct} % (Banque mondiale).`
    : "";
  const readme = `## Combien gagne-t-on en Algérie ?

En mai ${r.derniere_annee}, le salaire net moyen dans les entreprises était de **${da(r.dernier[3]!)} par mois** : ${da(r.publiques)} dans les entreprises publiques et ${da(r.privees)} dans les entreprises privées.

| Secteur | Salaire moyen | Cadres | Agents d'exécution |
|---|---|---|---|
${r.secteurs.map((s) => `| ${s.nom} | ${da(s.salaire)} | ${da(s.cadres)} | ${da(s.execution)} |`).join("\n")}

- **Par niveau** : ${da(r.dernier[0]!)} pour les cadres, ${da(r.dernier[1]!)} pour les agents de maîtrise, ${da(r.dernier[2]!)} pour les agents d'exécution.
- **Depuis ${r.premiere_annee}** : le salaire moyen a augmenté de ${r.hausse_pct} %.${prix} Les salaires de cette donnée ne sont pas corrigés de la hausse des prix.

### ⚠️ Ce que ces chiffres ne disent pas
- **C'est une moyenne par secteur, pas le salaire d'un métier** : elle ne dit pas ce que gagne un comptable ou un soudeur.
- **Tout le monde n'y est pas** : l'administration, les hôpitaux publics, l'agriculture, les indépendants et les entreprises privées de moins de 20 salariés ne sont pas dans l'enquête. L'enseignement n'apparaît pas dans les tableaux.
- **Une moyenne n'est pas le salaire le plus courant** : quelques salaires élevés suffisent à la tirer vers le haut.
- **${r.derniere_annee} est la dernière enquête que nous avons trouvée**${r.parution ? ` (publiée en ${r.parution})` : ""} : les salaires ont pu changer depuis.
- **${nombre(r.nb_entreprises)} entreprises ont répondu en ${r.derniere_annee}** : un échantillon, surtout dans les petits secteurs.

### Fichiers
- \`salaires-par-secteur\` (principal) : une ligne par année et par série (\`annee\`, \`indicateur\`, \`valeur\` en DA net par mois).
- \`salaires-derniere-enquete\` : un secteur par ligne pour ${r.derniere_annee}, avec les trois niveaux, le public et le privé.
- \`salaires-detail\` : toutes les années, par secteur, employeur (public, privé, ensemble) et niveau.
- \`enquetes\` : la publication de l'ONS dont vient chaque année, et le nombre d'entreprises qui ont répondu.

### À savoir
- **Salaire net** : ce que reçoit le salarié, primes comprises, après l'impôt (IRG) et les cotisations.
- **2016 manque** : nous n'avons pas retrouvé cette publication.
- « Électricité, gaz et eau » et « Loisirs et services personnels » ne comptent que des entreprises publiques, « Santé privée » que des entreprises privées.
- **Une correction** : dans l'annuaire de l'ONS, la colonne 2015 des cadres du privé est décalée d'une ligne. Nous l'avons remise en place, et retiré la moyenne 2015 des agents de maîtrise du privé, recopiée par erreur.

### Source et licence
Office national des statistiques (ONS), « Résultats de l'enquête annuelle sur les salaires auprès des entreprises », et Annuaire statistique de l'Algérie n° 33. Chiffres relevés par data-dz dans les PDF de l'ONS, qui n'indiquent pas de licence : citez l'ONS si vous les réutilisez.
`;
  return {
    titre,
    description,
    readme,
    categorie_slug: "emploi",
    source_slug: "ons",
    licence_code: "non-precisee",
    licence_details: "Office national des statistiques (ONS), enquête annuelle sur les salaires auprès des entreprises. Licence non précisée par l'ONS : citer la source.",
    url_source: PAGE_ONS,
    mots_cles: ["salaire", "salaires", "revenu", "paie", "rémunération", "salaire moyen", "travail", "emploi", "métier", "cadres", "secteurs", "public", "privé", "hydrocarbures", "banques", "construction", "ONS", "أجور", "راتب", "رواتب", "أجر"],
    frequence_maj: "annuelle",
    infos_source: {
      producteur: "Office national des statistiques (ONS)",
      // Chiffre de la carte du catalogue : « 11 secteurs d'activité ».
      nb_enregistrements: r.nb_secteurs,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: r.derniere_annee,
      methode: "Chiffres relevés dans les PDF de l'ONS et contrôlés par recoupement entre tableaux et entre éditions ; moyennes nettes mensuelles du mois de mai, non corrigées de l'inflation.",
    },
  };
}

export const resume = (r: RapportSalaires) =>
  `ONS, ${r.annees.length} enquêtes de ${r.premiere_annee} à ${r.derniere_annee} : ${nombre(r.dernier[3]!)} DA net par mois en moyenne en ${r.derniere_annee}, ${r.nb_secteurs} secteurs`;

/** Contrôles du relevé : secteurs complets, ensemble compris entre public et privé, évolutions plausibles. */
export function erreursReleve(releve: Releve): string[] {
  const erreurs: string[] = [];
  const liste = annees(releve);
  if (JSON.stringify(liste) !== JSON.stringify(ENQUETES.map((e) => e.annee))) erreurs.push(`Années du relevé (${liste}) différentes de ENQUETES.`);
  const cles = [...SECTEURS.map((s) => s.cle), "ensemble"].sort();
  liste.forEach((annee, i) => {
    const { ensemble, public: publiques, prive } = releve[annee];
    if (JSON.stringify(Object.keys(ensemble).sort()) !== JSON.stringify(cles)) erreurs.push(`${annee} : secteurs manquants ou inconnus.`);
    for (const [cle, ligne] of Object.entries(ensemble)) {
      QUALIFICATIONS.forEach((qualification, q) => {
        const valeur = ligne[q];
        const [a, b] = [publiques[cle]?.[q] ?? null, prive[cle]?.[q] ?? null];
        if (!valeur || valeur < 15_000 || valeur > 400_000) return void erreurs.push(`${annee}, ${cle}, ${qualification} : ${valeur}.`);
        const seul = !publiques[cle] || !prive[cle];
        if (a && b ? valeur < Math.min(a, b) - 60 || valeur > Math.max(a, b) + 60 : seul && valeur !== (a ?? b)) {
          erreurs.push(`${annee}, ${cle}, ${qualification} : ${valeur} hors de public (${a}) et privé (${b}).`);
        }
        const avant = i ? releve[liste[i - 1]].ensemble[cle]?.[q] : null;
        if (avant && (valeur / avant < 0.93 || valeur / avant > 1.4)) erreurs.push(`${annee}, ${cle}, ${qualification} : ${avant} puis ${valeur}.`);
      });
      const [cadres, maitrise, execution, moyenne] = ligne as number[];
      if (!(cadres > maitrise && maitrise > execution && moyenne > execution && moyenne < cadres)) erreurs.push(`${annee}, ${cle} : ordre des niveaux inattendu.`);
    }
  });
  return erreurs;
}
