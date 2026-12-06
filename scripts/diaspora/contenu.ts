// Émigrés algériens dans le monde et immigrés en Algérie, d'après l'International Migrant Stock 2024 de l'ONU
// (DESA, Division de la population, CC BY 3.0 IGO). Le site de l'ONU refuse les téléchargements automatiques :
// les lignes de l'Algérie (origine ou destination) du classeur « Destination and origin » sont gardées dans
// `ims-2024-algerie.json` (extrait refait à chaque révision, tous les 4 ou 5 ans).
// Israël est exclu de tous les fichiers et des totaux (demande du responsable) ; la Palestine est nommée « Palestine ».

export const SLUG = "diaspora-algerienne";
export const CODE = "diaspora";
export const MIGRATION = "20261214000053";
export const PAYS_EXCLUS = new Set([376]); // Israël
const NOMS_IMPOSES: Record<string, { fr: string; ar: string }> = { PS: { fr: "Palestine", ar: "فلسطين" } };

export interface LigneOnu {
  code: number;
  nom_onu: string;
  /** B = pays de naissance, C = nationalité, I = estimation, R = réfugiés compris. */
  type: string;
  total: (number | null)[];
  hommes: (number | null)[];
  femmes: (number | null)[];
  iso2?: string;
  region?: string;
}

export interface ExtraitOnu {
  revision: number;
  annees: number[];
  origine_algerie: LigneOnu[];
  destination_algerie: LigneOnu[];
}

const nomsFr = new Intl.DisplayNames(["fr"], { type: "region" });
const nomsAr = new Intl.DisplayNames(["ar"], { type: "region" });
export const nomPays = (iso2: string) => NOMS_IMPOSES[iso2] ?? { fr: nomsFr.of(iso2) ?? iso2, ar: nomsAr.of(iso2) ?? iso2 };

export function typeDonnee(type: string): "naissance" | "nationalite" | "estimation" {
  if (type.includes("B")) return "naissance";
  if (type.includes("C")) return "nationalite";
  return "estimation";
}

const n = (v: number | null | undefined) => v ?? 0;
const pct = (a: number, b: number) => (b > 0 ? Math.round((1000 * a) / b) / 10 : null);

/** Lignes d'un pays ou d'une région, Israël retiré des totaux « monde » et « Asie ». */
export function retirerExclus(lignes: LigneOnu[]): LigneOnu[] {
  const exclus = lignes.filter((l) => PAYS_EXCLUS.has(l.code));
  const moins = (a: (number | null)[], champ: "total" | "hommes" | "femmes") => a.map((v, i) => (v === null ? null : v - exclus.reduce((s, e) => s + n(e[champ][i]), 0)));
  return lignes
    .filter((l) => !PAYS_EXCLUS.has(l.code))
    .map((l) => (l.region === "monde" || l.region === "asie" ? { ...l, total: moins(l.total, "total"), hommes: moins(l.hommes, "hommes"), femmes: moins(l.femmes, "femmes") } : l));
}

const NOMS_REGIONS: Record<string, string> = {
  europe: "Europe",
  "amerique-du-nord": "Amérique du Nord",
  afrique: "Afrique",
  asie: "Asie",
};

export function parPays(lignes: LigneOnu[], annees: number[]) {
  return lignes
    .filter((l) => l.iso2)
    .flatMap((l) =>
      annees.map((annee, i) => {
        const nom = nomPays(l.iso2!);
        const total = n(l.total[i]);
        return {
          code_iso: l.iso2!,
          pays: nom.fr,
          pays_ar: nom.ar,
          annee,
          total,
          hommes: n(l.hommes[i]),
          femmes: n(l.femmes[i]),
          part_femmes_pct: pct(n(l.femmes[i]), total),
          type_donnee: typeDonnee(l.type),
          refugies_inclus: l.type.includes("R"),
        };
      })
    )
    .filter((l) => l.total > 0)
    .sort((a, b) => a.pays.localeCompare(b.pays, "fr") || a.annee - b.annee);
}

export function paysDerniereAnnee(lignes: LigneOnu[], annees: number[]) {
  const der = annees.length - 1;
  const monde = n(lignes.find((l) => l.region === "monde")?.total[der]);
  return lignes
    .filter((l) => l.iso2 && n(l.total[der]) > 0)
    .map((l) => {
      const nom = nomPays(l.iso2!);
      const total = n(l.total[der]);
      const debut = n(l.total[0]);
      return {
        code_iso: l.iso2!,
        pays: nom.fr,
        pays_ar: nom.ar,
        [`emigres_${annees[der]}`]: total,
        [`emigres_${annees[0]}`]: debut,
        evolution_pct: debut > 0 ? pct(total - debut, debut) : null,
        part_du_total_pct: pct(total, monde),
        part_femmes_pct: pct(n(l.femmes[der]), total),
        type_donnee: typeDonnee(l.type),
      };
    })
    .sort((a, b) => Number(b[`emigres_${annees[der]}`]) - Number(a[`emigres_${annees[der]}`]));
}

/** Fichier principal en format long : total, femmes, hommes, grandes régions, France, hors France et 4 autres premiers pays. */
export function emigresParAnnee(lignes: LigneOnu[], annees: number[]) {
  const monde = lignes.find((l) => l.region === "monde");
  if (!monde) throw new Error("Ligne « World » absente.");
  const der = annees.length - 1;
  const premiers = lignes
    .filter((l) => l.iso2 && l.iso2 !== "FR")
    .sort((a, b) => n(b.total[der]) - n(a.total[der]))
    .slice(0, 4);
  const france = lignes.find((l) => l.iso2 === "FR");
  const series: [string, (i: number) => number][] = [
    ["Total", (i) => n(monde.total[i])],
    ["Femmes", (i) => n(monde.femmes[i])],
    ["Hommes", (i) => n(monde.hommes[i])],
    ...Object.entries(NOMS_REGIONS).flatMap(([region, nom]) => {
      const l = lignes.find((x) => x.region === region);
      return l ? [[nom, (i: number) => n(l.total[i])] as [string, (i: number) => number]] : [];
    }),
    ...(france ? [["France", (i: number) => n(france.total[i])] as [string, (i: number) => number], ["Hors France", (i: number) => n(monde.total[i]) - n(france.total[i])] as [string, (i: number) => number]] : []),
    ...premiers.map((l) => [nomPays(l.iso2!).fr, (i: number) => n(l.total[i])] as [string, (i: number) => number]),
  ];
  return annees.flatMap((annee, i) => series.map(([indicateur, f]) => ({ annee, indicateur, valeur: f(i), unite: "personnes" })));
}

export const FICHIERS = [
  { nom: "emigres-par-annee", formats: ["json", "csv"], principal: "json" },
  { nom: "emigres-par-pays", formats: ["json", "csv"] },
  { nom: "pays-de-residence", formats: ["json", "csv"] },
  { nom: "immigres-en-algerie", formats: ["json", "csv"] },
] as const;

export interface RapportDiaspora {
  nb_lignes: Record<string, number>;
  revision: number;
  premiere_annee: number;
  derniere_annee: number;
  emigres: number;
  emigres_debut: number;
  part_femmes_pct: number | null;
  part_france_pct: number | null;
  hors_france: number;
  hors_france_debut: number;
  nb_pays: number;
  premiers_pays: { pays: string; total: number }[];
  immigres: number;
  premiers_pays_origine: { pays: string; total: number }[];
}

export function rapportDiaspora(extrait: ExtraitOnu, nbLignes: Record<string, number>): RapportDiaspora {
  const { annees } = extrait;
  const der = annees.length - 1;
  const emigres = retirerExclus(extrait.origine_algerie);
  const immigres = retirerExclus(extrait.destination_algerie);
  const monde = emigres.find((l) => l.region === "monde")!;
  const france = emigres.find((l) => l.iso2 === "FR");
  const total = n(monde.total[der]);
  const top = (lignes: LigneOnu[]) =>
    lignes
      .filter((l) => l.iso2)
      .sort((a, b) => n(b.total[der]) - n(a.total[der]))
      .slice(0, 5)
      .map((l) => ({ pays: nomPays(l.iso2!).fr, total: n(l.total[der]) }));
  return {
    nb_lignes: nbLignes,
    revision: extrait.revision,
    premiere_annee: annees[0],
    derniere_annee: annees[der],
    emigres: total,
    emigres_debut: n(monde.total[0]),
    part_femmes_pct: pct(n(monde.femmes[der]), total),
    part_france_pct: pct(n(france?.total[der]), total),
    hors_france: total - n(france?.total[der]),
    hors_france_debut: n(monde.total[0]) - n(france?.total[0]),
    nb_pays: emigres.filter((l) => l.iso2 && n(l.total[der]) > 0).length,
    premiers_pays: top(emigres),
    immigres: n(immigres.find((l) => l.region === "monde")?.total[der]),
    premiers_pays_origine: top(immigres),
  };
}

const fr = (v: number, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d }).replace(/[  ]/g, " ");

export function champs(r: RapportDiaspora) {
  const multHorsFrance = r.hors_france_debut > 0 ? fr(r.hors_france / r.hors_france_debut, 1) : null;
  const titre = {
    fr: "Les Algériens dans le monde (et les immigrés en Algérie)",
    en: "Algerians around the world (and immigrants in Algeria)",
    ar: "الجزائريون في العالم (والمهاجرون في الجزائر)",
  };
  const description = {
    fr: `Nombre d'émigrés algériens par pays de résidence de ${r.premiere_annee} à ${r.derniere_annee} (Nations unies, International Migrant Stock ${r.revision}) : ${fr(r.emigres)} en ${r.derniere_annee} dans ${r.nb_pays} pays, hommes et femmes. Avec les immigrés vivant en Algérie, par pays d'origine.`,
    en: `Number of Algerian emigrants by country of residence from ${r.premiere_annee} to ${r.derniere_annee} (United Nations, International Migrant Stock ${r.revision}): ${r.emigres.toLocaleString("en-US")} in ${r.derniere_annee} across ${r.nb_pays} countries, men and women. Plus immigrants living in Algeria, by country of origin.`,
    ar: `عدد المهاجرين الجزائريين حسب بلد الإقامة من ${r.premiere_annee} إلى ${r.derniere_annee} (الأمم المتحدة، الرصيد الدولي للمهاجرين ${r.revision}): ${r.emigres} في ${r.derniere_annee} موزعين على ${r.nb_pays} بلدًا، رجالًا ونساءً. مع المهاجرين المقيمين في الجزائر حسب بلد الأصل.`,
  };
  const liste = (l: { pays: string; total: number }[]) => l.map((p) => `${p.pays} (${fr(p.total)})`).join(", ");
  const readme = `## Les Algériens dans le monde

En ${r.derniere_annee}, l'ONU compte **${fr(r.emigres)} émigrés algériens** dans ${r.nb_pays} pays, contre ${fr(r.emigres_debut)} en ${r.premiere_annee} ; ${fr(r.part_femmes_pct ?? 0, 1)} % sont des femmes.
La France en accueille ${fr(r.part_france_pct ?? 0, 1)} %. Hors de France, leur nombre est passé de ${fr(r.hors_france_debut)} en ${r.premiere_annee} à ${fr(r.hors_france)} en ${r.derniere_annee}${multHorsFrance ? ` (× ${multHorsFrance})` : ""}.
Premiers pays de résidence : ${liste(r.premiers_pays)}.

En sens inverse, **${fr(r.immigres)} immigrés** vivent en Algérie, venus surtout de : ${liste(r.premiers_pays_origine)}.

### Fichiers
- \`emigres-par-annee\` (principal) : pour chaque année (${r.premiere_annee}–${r.derniere_annee}, tous les 5 ans puis ${r.derniere_annee}), total, femmes, hommes, grandes régions, France, hors France et les premiers pays de résidence.
- \`emigres-par-pays\` : une ligne par pays de résidence et par année (total, hommes, femmes, part des femmes, type de donnée).
- \`pays-de-residence\` : tous les pays en ${r.derniere_annee}, du plus grand au plus petit, avec l'évolution depuis ${r.premiere_annee} et la part du total.
- \`immigres-en-algerie\` : immigrés vivant en Algérie par pays d'origine et par année.

### Méthode
Données de l'*International Migrant Stock ${r.revision}* de la Division de la population des Nations unies : nombre de personnes vivant dans un pays autre que leur pays d'origine, au milieu de chaque année. Selon les pays, l'ONU compte les personnes **nées en Algérie** (\`type_donnee\` = \`naissance\`, cas de la France, du Canada, de l'Espagne…) ou **de nationalité algérienne** (\`nationalite\`) ; \`estimation\` signale un chiffre estimé par l'ONU. \`refugies_inclus\` indique que les réfugiés sont comptés.

### À savoir
- Ce ne sont **pas tous les Algériens de l'étranger** : les enfants nés à l'étranger de parents algériens ne sont pas comptés (la diaspora au sens large est bien plus nombreuse), et les binationaux nés en Algérie sont comptés dans leur pays de résidence.
- En France, le chiffre compte les personnes **nées en Algérie**, ce qui inclut des Français nés en Algérie avant 1962 et rapatriés : leur nombre baisse au fil des années.
- En Algérie, les réfugiés sahraouis des camps de Tindouf sont comptés par l'ONU parmi les immigrés originaires du Sahara occidental.
- Les chiffres d'Israël ne sont pas repris (ni dans les fichiers ni dans les totaux).
- Mise à jour à chaque nouvelle révision de l'ONU (tous les 4 ou 5 ans).

### Source et licence
Nations unies, Département des affaires économiques et sociales, Division de la population (${r.revision}). *International Migrant Stock ${r.revision}*. Licence CC BY 3.0 IGO.
`;
  return {
    titre,
    description,
    readme,
    categorie_slug: "administratif",
    source_slug: "onu-population",
    licence_code: "CC-BY-3.0-IGO",
    licence_details: "Nations unies, DESA, Division de la population, International Migrant Stock — CC BY 3.0 IGO",
    url_source: "https://www.un.org/development/desa/pd/content/international-migrant-stock",
    mots_cles: ["diaspora", "émigration", "immigration", "migrants", "Algériens à l'étranger", "ONU"],
    frequence_maj: "pluriannuelle",
    infos_source: {
      nb_enregistrements: r.emigres,
      immigres_en_algerie: r.immigres,
      nb_pays: r.nb_pays,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: r.derniere_annee,
      revision_ims: r.revision,
      methode: "International Migrant Stock (ONU) : personnes nées en Algérie ou de nationalité algérienne selon les pays, au milieu de l'année ; Israël exclu.",
    },
  };
}
