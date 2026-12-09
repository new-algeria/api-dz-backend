// Moyennes minimales d'orientation des bacheliers (listes officielles du MESRS, 2023 → aujourd'hui).
// Le calcul (lecture des PDF) est dans calculer.py ; ici, les fichiers publiés, les textes de la fiche et les contrôles.

import type { FichierPublie } from "../commun/publication.js";
import { nombre } from "../commun/publication.js";

/** Donnée créée à partir d'une proposition (BAC 2026), gardée sous son identifiant. */
export const SLUG = "moyennes-min-orientation-bac-2026";
export const CODE = "moyennes-bac";
export const MIGRATION = "20261222000061";

export const FICHIERS: readonly FichierPublie[] = [
  { nom: "series-phares", formats: ["json", "csv"], principal: "json" },
  { nom: "moyennes-minimales", formats: ["json", "csv"] },
];

export interface EditionBac {
  annee: number;
  phase: string;
  url: string;
}

export interface RapportBac {
  nb_lignes: Record<string, number>;
  lignes_par_annee: Record<string, number>;
  premiere_annee: number;
  derniere_annee: number;
  nb_series: number;
  nb_etablissements_derniere_annee: number;
  editions: EditionBac[];
}

/** Contrôles avant publication : années continues, volume plausible, aucune année qui s'effondre. */
export function controlerRapport(r: RapportBac): void {
  const annees = Object.keys(r.lignes_par_annee).map(Number).sort((a, b) => a - b);
  if (annees[0] !== r.premiere_annee || annees.at(-1) !== r.derniere_annee) throw new Error("Années du rapport incohérentes.");
  annees.forEach((annee, i) => {
    if (i > 0 && annee !== annees[i - 1] + 1) throw new Error(`Année manquante avant ${annee}.`);
  });
  for (const [annee, n] of Object.entries(r.lignes_par_annee)) {
    if (n < 1000) throw new Error(`BAC ${annee} : ${n} lignes seulement.`);
  }
  const total = Object.values(r.lignes_par_annee).reduce((a, b) => a + b, 0);
  if (total !== r.nb_lignes["moyennes-minimales"]) throw new Error("Total des lignes incohérent.");
  if (r.nb_lignes["series-phares"] < r.nb_series * 2) throw new Error("Séries phares incomplètes.");
}

export function resume(r: RapportBac): string {
  return `${nombre(r.nb_lignes["moyennes-minimales"])} moyennes minimales, BAC ${r.premiere_annee} à ${r.derniere_annee}, ${r.nb_series} filières suivies`;
}

export function champs(r: RapportBac) {
  const debut = r.premiere_annee;
  const fin = r.derniere_annee;
  const total = r.nb_lignes["moyennes-minimales"];
  const annees = Object.entries(r.lignes_par_annee)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([annee, n]) => `- BAC ${annee} : ${nombre(n)} lignes (${r.editions.find((e) => String(e.annee) === annee)?.url ?? ""})`)
    .join("\n");
  const titre = {
    fr: `Moyennes minimales d'orientation du BAC, ${debut} à ${fin}`,
    en: `Minimum admission scores for Algeria's Baccalaureate, ${debut} to ${fin}`,
    ar: `الحدود الدنيا للتوجيه الجامعي لحاملي البكالوريا في الجزائر، من ${debut} إلى ${fin}`,
  };
  const description = {
    fr: `Moyennes minimales d'accès aux filières de l'enseignement supérieur pour les bacheliers de ${debut} à ${fin} (${nombre(total)} lignes), telles que publiées par le ministère de l'Enseignement supérieur. Les codes d'établissement et de filière restent les mêmes d'une année à l'autre : on peut suivre l'évolution de chaque filière. « -- » : aucun bachelier affecté dans ce choix.`,
    en: `Minimum admission scores for higher education programs for Algeria's ${debut} to ${fin} baccalaureate graduates (${total.toLocaleString("en-US")} rows), as published by the Ministry of Higher Education. Institution and program codes are stable across years, so each program can be followed over time. "--": no graduate was assigned under that choice.`,
    ar: `الحدود الدنيا للقبول في تخصصات التعليم العالي لحاملي شهادة البكالوريا في الجزائر من ${debut} إلى ${fin} (${total} سطراً)، كما نشرتها وزارة التعليم العالي. رموز المؤسسات والتخصصات ثابتة من سنة إلى أخرى، ما يسمح بتتبع تطور كل تخصص. وتشير العلامة «--» إلى عدم توجيه أي مترشح ضمن الاختيار المعني.`,
  };
  const readme = `## Moyennes minimales d'orientation du BAC, ${debut} à ${fin}

Chaque été, le ministère de l'Enseignement supérieur et de la Recherche scientifique publie les **moyennes minimales** obtenues par les derniers bacheliers affectés dans chaque filière de chaque établissement. Cette donnée réunit les listes de ${debut} à ${fin}, soit **${nombre(total)} lignes** (${nombre(r.nb_etablissements_derniere_annee)} établissements en ${fin}).

### Fichiers
- \`series-phares\` (principal) : ${r.nb_series} filières très demandées (Médecine, Pharmacie, Médecine dentaire, grandes écoles d'informatique et d'ingénieurs, EPAU, EHEC Koléa, USTHB, Boumerdès), une ligne par année ; \`valeur\` = Min1, moyenne minimale du premier choix, sur 20. Les codes d'établissement et de filière permettent de retrouver la ligne dans le fichier complet.
- \`moyennes-minimales\` : toutes les filières de toutes les années (\`annee_bac\`, \`phase_affectation\`, codes et noms de l'établissement et de la filière, \`Min1\`, \`Min2\`, \`Min3\`, page et adresse du PDF d'origine).

### Comment lire Min1, Min2, Min3
Ce sont les moyennes minimales des bacheliers affectés selon le rang du vœu (premier choix, deuxième, troisième). « -- » : aucun bachelier affecté dans ce choix. « NC » : moyenne non calculée (filière non saturée).

### Méthode
Les tableaux sont lus dans les PDF officiels, case par case. Pour le BAC 2026, le résultat est identique (codes et moyennes) à la liste publiée auparavant sur data-dz.
${annees}

### À savoir
- Les PDF n'indiquent pas la phase d'affectation : \`phase_affectation\` reprend celle annoncée par la page qui publie la liste, et reste vide quand elle n'est pas connue.
- Avant 2023 (BAC 2021 et plus anciens), le ministère utilisait d'autres codes de filière (« 700 » pour Médecine) : ces années ne sont pas reprises, faute de correspondance fiable.
- La liste du BAC 2022 n'est disponible que sur services.mesrs.dz, injoignable depuis l'étranger.
- Une moyenne minimale dépend du nombre de places et des vœux de l'année : une baisse ne veut pas dire qu'une filière est moins bonne.

### Source et licence
Ministère de l'Enseignement supérieur et de la Recherche scientifique (MESRS), listes « Moyennes minimales BAC » reprises par l'ESI et l'UMMTO. Document public, sans licence explicite.
`;
  return {
    titre,
    description,
    readme,
    categorie_slug: "education",
    source_slug: "mesrs",
    licence_code: "non-precisee",
    licence_details: "Document public du MESRS, sans licence explicite",
    url_source: r.editions.at(-1)?.url ?? "https://www.mesrs.dz",
    mots_cles: [
      "bac", "baccalauréat", "orientation universitaire", "affectation universitaire", "moyennes minimales",
      "seuils d’admission", "enseignement supérieur", "universités", "grandes écoles", "filières", "évolution",
      ...Object.keys(r.lignes_par_annee),
      "university", "college",
    ],
    frequence_maj: "annuelle",
    infos_source: {
      source_nom: "Ministère de l'Enseignement supérieur et de la Recherche scientifique",
      soumission_id: "ed013537-9e8f-483a-8c83-9277b35a7544",
      nb_indicateurs: r.nb_series,
      premiere_annee_observee: debut,
      derniere_annee_observee: fin,
      lignes_par_annee: r.lignes_par_annee,
      methode: "Tableaux lus case par case dans les PDF officiels « Moyennes minimales BAC » du MESRS.",
    },
  };
}
