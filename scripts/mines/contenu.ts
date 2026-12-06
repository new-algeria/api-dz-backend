// Production minière de l'Algérie (USGS, Minerals Yearbook, domaine public) : textes de la fiche et contrôles avant
// publication, calculés à partir du rapport de scripts/mines/calculer.py. Testé par test/mines.test.ts.

import { nombre } from "../commun/publication.js";

export const CODE = "mines";
export const SLUG = "production-miniere-algerie";
export const MIGRATION = "20261218000057";

export const FICHIERS = [
  { nom: "production-miniere", formats: ["json", "csv"], principal: "json" },
  { nom: "production-miniere-tableau", formats: ["json", "csv"] },
  { nom: "production-miniere-detail", formats: ["json", "csv"] },
] as const;

export interface ChiffresSerie {
  nom: string;
  unite: string;
  premiere_annee: number;
  derniere_annee: number;
  valeur_debut: number;
  valeur_fin: number;
  annee_pic: number;
  valeur_pic: number;
  estimation_fin: boolean;
  derniere_annee_positive: number | null;
}

export interface RevisionImportante {
  serie: string;
  annee: number;
  edition: string;
  valeur: number;
  edition_precedente: string;
  valeur_precedente: number;
}

export interface RapportMines {
  page: string;
  classeurs: string[];
  editions: string[];
  derniere_edition: string;
  premiere_annee: number;
  derniere_annee: number;
  nb_series: number;
  nb_produits_detail: number;
  series: Record<string, ChiffresSerie>;
  series_absentes: string[];
  revisions_importantes: RevisionImportante[];
  nb_lignes: Record<string, number>;
}

/** 1 800 000 → « 1,8 million de tonnes » ; 33 000 → « 33 000 tonnes ». */
export function quantite(valeur: number, unite: string): string {
  if (unite === "tonnes" && valeur >= 1e6) {
    const millions = valeur / 1e6;
    return `${nombre(millions, millions < 10 ? 1 : 0)} million${millions >= 2 ? "s" : ""} de tonnes`;
  }
  if (unite === "millions de m³") return `${nombre(valeur, 1)} millions de m³`;
  return `${nombre(valeur)} ${unite}`;
}

const SERIES_OBLIGATOIRES = ["phosphate", "fer", "acier", "ciment", "helium"];

export function champs(r: RapportMines) {
  const s = r.series;
  const d = r.derniere_annee;
  const phrase = (code: string, intro: string) => {
    const c = s[code];
    if (!c) return "";
    const est = c.estimation_fin ? " (estimation de l'USGS)" : "";
    const pic = c.annee_pic !== c.premiere_annee && c.valeur_pic > c.valeur_fin * 1.1 ? `, avec un pic à ${quantite(c.valeur_pic, c.unite)} en ${c.annee_pic}` : "";
    return `- **${intro}** : ${quantite(c.valeur_fin, c.unite)} en ${c.derniere_annee}${est}, contre ${quantite(c.valeur_debut, c.unite)} en ${c.premiere_annee}${pic}.`;
  };
  const mercure = s.mercure;
  const readme = [
    `# La production minière de l'Algérie`,
    "",
    `Phosphate, minerai de fer, acier, ciment, hélium, or, zinc, sel… Ce que l'Algérie extrait et transforme chaque année, hors pétrole et gaz, de ${r.premiere_annee} à ${d}, d'après les tableaux de l'Institut d'études géologiques des États-Unis (USGS).`,
    "",
    `## Les chiffres clés`,
    "",
    phrase("phosphate", "Phosphate"),
    phrase("fer", "Minerai de fer"),
    phrase("acier", "Acier brut"),
    phrase("fer_reduit", "Fer de réduction directe"),
    phrase("ciment", "Ciment"),
    phrase("helium", "Hélium"),
    phrase("or", "Or"),
    phrase("zinc", "Zinc (contenu du minerai)"),
    mercure && mercure.derniere_annee_positive && mercure.derniere_annee_positive < d
      ? `- **Mercure** : ${quantite(mercure.valeur_debut, mercure.unite)} en ${mercure.premiere_annee} ; plus aucune production déclarée après ${mercure.derniere_annee_positive}.`
      : "",
    "",
    `## Fichiers`,
    "",
    `- \`production-miniere\` (principal) : une ligne par année et par produit (${r.nb_series} produits, ${r.premiere_annee}–${d}), avec \`valeur\`, \`unite\` et \`code_statut\` (e = estimation de l'USGS, r = chiffre révisé, p = provisoire).`,
    `- \`production-miniere-tableau\` : une ligne par année, une colonne par produit (unité dans le nom de la colonne : \`_t\` tonnes, \`_kg\` kilogrammes, \`_millions_m3\` millions de m³).`,
    `- \`production-miniere-detail\` : toutes les lignes des tableaux de l'USGS (${r.nb_produits_detail} produits, libellés d'origine en anglais), y compris les hydrocarbures et les matériaux de construction, avec l'édition d'où vient chaque chiffre.`,
    "",
    `## À savoir`,
    "",
    `- Chaque édition de l'USGS donne 5 années et corrige souvent les précédentes : pour chaque année, le chiffre retenu est celui de l'édition la plus récente (${r.editions.length} éditions, de ${r.editions[0]} à ${r.derniere_edition}).`,
    `- Beaucoup de chiffres récents sont des **estimations de l'USGS** (marquées « e »), faute de chiffres officiels publiés à temps : ils peuvent changer à l'édition suivante.`,
    `- L'USGS publie avec environ deux ans de retard : la dernière année disponible est ${d}.`,
    `- Pour le pétrole et le gaz, voir plutôt la donnée « Pétrole et gaz naturel » (EIA), plus complète.`,
    `- Les quantités sont en poids brut sauf mention contraire (zinc et plomb : métal contenu dans le minerai ; ammoniac : azote contenu).`,
    "",
    `## Source et licence`,
    "",
    `U.S. Geological Survey, National Minerals Information Center, *Minerals Yearbook*, volume III (International), chapitre « Algeria », tableau « Production of mineral commodities », éditions ${r.editions[0]} à ${r.derniere_edition}. Œuvre du gouvernement fédéral des États-Unis, dans le domaine public. Assemblage des éditions et traduction par data-dz.`,
  ]
    .filter((ligne, i, lignes) => !(ligne === "" && lignes[i - 1] === ""))
    .join("\n");

  const phosphate = s.phosphate;
  const acier = s.acier;
  return {
    titre: { fr: "La production minière de l'Algérie", en: "Algeria's mineral production", ar: "الإنتاج المعدني في الجزائر" },
    description: {
      fr: `Phosphate, fer, acier, ciment, hélium, or… ${r.nb_series} productions minières et industrielles de l'Algérie année par année, de ${r.premiere_annee} à ${d}. Acier brut : ${quantite(acier.valeur_fin, acier.unite)} en ${acier.derniere_annee} ; phosphate : ${quantite(phosphate.valeur_fin, phosphate.unite)}.`,
      en: `Phosphate, iron, steel, cement, helium, gold… ${r.nb_series} mineral and industrial products of Algeria, year by year, ${r.premiere_annee}–${d}, from the USGS Minerals Yearbook.`,
      ar: `الفوسفات والحديد والصلب والإسمنت والهيليوم والذهب… ${r.nb_series} منتجًا معدنيًا وصناعيًا في الجزائر سنة بسنة، من ${r.premiere_annee} إلى ${d}، حسب الكتاب السنوي للمعادن (USGS).`,
    },
    readme,
    categorie_slug: "economie",
    source_slug: "usgs-minerals",
    licence_code: "PDM-1.0",
    licence_details: "U.S. Geological Survey, Minerals Yearbook (domaine public des États-Unis). Assemblage des éditions par data-dz.",
    url_source: r.page,
    mots_cles: ["mines", "phosphate", "fer", "acier", "ciment", "hélium", "or", "zinc", "industrie", "USGS"],
    wilayas: [],
    infos_source: {
      producteur: "U.S. Geological Survey (National Minerals Information Center)",
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: d,
      nb_indicateurs: r.nb_series,
      derniere_edition: r.derniere_edition,
      methode: "Tableaux annuels de l'USGS assemblés, l'édition la plus récente l'emportant",
    },
  };
}

export const resume = (r: RapportMines) =>
  `${r.nb_series} productions de ${r.premiere_annee} à ${r.derniere_annee} (édition ${r.derniere_edition}), acier brut ${quantite(r.series.acier.valeur_fin, "tonnes")}`;

export function controler(r: RapportMines) {
  const absentes = SERIES_OBLIGATOIRES.filter((code) => !r.series[code]);
  if (absentes.length) throw new Error(`Séries introuvables dans les tableaux de l'USGS : ${absentes.join(", ")}.`);
  if (r.nb_series < 15) throw new Error(`Seulement ${r.nb_series} séries reconnues : libellés de l'USGS modifiés ?`);
  if (r.derniere_annee - r.premiere_annee < 12) throw new Error(`Série trop courte (${r.premiere_annee}–${r.derniere_annee}).`);
  const plages: Record<string, [number, number]> = { phosphate: [2e5, 2e7], acier: [2e5, 3e7], ciment: [2e6, 1e8], fer: [1e5, 2e7] };
  for (const [code, [min, max]] of Object.entries(plages)) {
    const v = r.series[code].valeur_fin;
    if (v < min || v > max) throw new Error(`${r.series[code].nom} : ${v} tonnes en ${r.series[code].derniere_annee}, hors de la plage plausible (unité mal lue ?).`);
  }
  const unitesMalLues = r.revisions_importantes.filter((e) => Math.max(e.valeur, e.valeur_precedente) / Math.min(e.valeur, e.valeur_precedente) >= 100);
  if (unitesMalLues.length) throw new Error(`Écart d'un facteur 100 ou plus entre éditions (unité mal lue) : ${unitesMalLues.map((e) => `${e.serie} ${e.annee}`).join(", ")}.`);
}
