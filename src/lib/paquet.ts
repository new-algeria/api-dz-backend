/**
 * Contenu du paquet complet d'une donnée (`format=package` de /download et /download-link) :
 * README.md, LICENCE.txt, datapackage.json (Frictionless Data) et les fichiers d'origine dans `data/`.
 * Fonctions pures (testées) : la lecture de R2 et la mise en cache sont dans `fichiers.ts`.
 */

/** Change le contenu de tous les paquets : à incrémenter si README, LICENCE ou datapackage changent de forme. */
export const VERSION_PAQUET = 1;

/** Au-delà (total des fichiers d'origine), pas de paquet : les fichiers se téléchargent un par un. */
export const TAILLE_MAX_PAQUET = 200 * 1024 * 1024;

export interface FichierPaquet {
  nom: string;
  format: string;
  taille: number | null;
  principal: boolean;
  source: { slug: string; nom: string } | null;
  licence_code: string | null;
}

export interface DescriptionPaquet {
  slug: string;
  titre: Record<string, string> | null;
  description: Record<string, string> | null;
  readme: string | null;
  source: { slug?: string | null; nom: string; url?: string | null } | null;
  urlSource: string | null;
  licence: { code: string; nom?: string | null; url?: string | null } | null;
  licenceDetails: string | null;
  motsCles: string[];
  version: { numero?: number | string | null; publie_le?: string | null; colonnes?: { nom: string; type?: string | null }[] | null } | null;
  fichiers: FichierPaquet[];
  urlSite: string;
  urlApi: string;
}

const TYPES_MEDIA: Record<string, string> = {
  csv: "text/csv",
  json: "application/json",
  geojson: "application/geo+json",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xml: "application/xml",
  zip: "application/zip",
  pdf: "application/pdf",
  ics: "text/calendar",
  parquet: "application/vnd.apache.parquet",
  "3tz": "application/vnd.maxar.archive.3tz+zip",
  glb: "model/gltf-binary",
  obj: "model/obj",
  stl: "model/stl",
};

/** Mentions à reproduire, selon les sources de la donnée et de ses fichiers. */
const MENTIONS: Record<string, string> = {
  geoalgeria: "Données : GeoAlgeria par Yasser's studio — https://geoalgeria.com",
  openstreetmap: "© contributeurs OpenStreetMap — ODbL 1.0 — https://www.openstreetmap.org/copyright",
  "copernicus-sentinel-2": "Contient des données Copernicus Sentinel modifiées.",
  "esa-worldcover": "Contient des données Copernicus Sentinel modifiées (ESA WorldCover).",
  "copernicus-dem": "Produit à partir de Copernicus DEM (© DLR e.V., © Airbus Defence and Space GmbH, fourni dans le cadre du programme Copernicus).",
};

export function titreDe(textes: Record<string, string> | null, slug: string): string {
  return textes?.fr?.trim() || textes?.en?.trim() || textes?.ar?.trim() || slug;
}

/** Chemin d'un fichier dans l'archive : `data/<nom>.<format>`, sans caractère risqué. */
export function cheminFichier(fichier: Pick<FichierPaquet, "nom" | "format">): string {
  const nom = fichier.nom.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "_").replace(/^[._]+/, "") || "fichier";
  return `data/${nom}.${fichier.format.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
}

/** Nom de ressource Frictionless : minuscules, chiffres, « . », « _ », « - ». */
function nomRessource(fichier: FichierPaquet): string {
  return `${fichier.nom}-${fichier.format}`.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "fichier";
}

function tailleLisible(octets: number | null): string {
  if (octets == null) return "";
  if (octets < 1024) return `${octets} o`;
  if (octets < 1024 * 1024) return `${(octets / 1024).toFixed(0)} Ko`;
  return `${(octets / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`;
}

/** Mentions à reproduire pour des sources données par leur identifiant. */
export const mentionsDesSources = (slugs: Iterable<string>): string[] =>
  [...new Set(slugs)].map((slug) => MENTIONS[slug]).filter((mention): mention is string => Boolean(mention));

export function mentionsObligatoires(description: DescriptionPaquet): string[] {
  const slugs = new Set<string>();
  if (description.source?.slug) slugs.add(description.source.slug);
  for (const fichier of description.fichiers) if (fichier.source?.slug) slugs.add(fichier.source.slug);
  return mentionsDesSources(slugs);
}

function licenceTexte(description: DescriptionPaquet): string {
  const { licence, licenceDetails } = description;
  if (!licence) return "Licence : non précisée (voir la fiche).";
  return [`${licence.nom ?? licence.code} (${licence.code})`, licence.url, licenceDetails].filter(Boolean).join(" — ");
}

/** Licences propres à certains fichiers (ex. OpenStreetMap dans une donnée GeoAlgeria). */
function licencesParFichier(description: DescriptionPaquet): string[] {
  return description.fichiers
    .filter((fichier) => fichier.licence_code || fichier.source)
    .filter((fichier) => fichier.licence_code !== description.licence?.code || (fichier.source && fichier.source.slug !== description.source?.slug))
    .map((fichier) => `- ${cheminFichier(fichier)} : ${[fichier.source?.nom, fichier.licence_code].filter(Boolean).join(", ")}`);
}

export function creerReadme(description: DescriptionPaquet, date: Date): string {
  const titre = titreDe(description.titre, description.slug);
  const titreAnglais = description.titre?.en?.trim();
  const resume = description.description?.fr?.trim() || description.description?.en?.trim() || "";
  const mentions = mentionsObligatoires(description);
  const lignes = [
    `# ${titre}`,
    "",
    ...(titreAnglais && titreAnglais !== titre ? [`*${titreAnglais}*`, ""] : []),
    ...(resume ? [resume, ""] : []),
    `- Fiche : ${description.urlSite}`,
    `- API : ${description.urlApi}`,
    ...(description.source ? [`- Source : ${description.source.nom}${description.source.url ? ` — ${description.source.url}` : ""}`] : []),
    ...(description.urlSource ? [`- Page de la source : ${description.urlSource}`] : []),
    `- Licence : ${licenceTexte(description)}`,
    ...(description.version?.numero != null ? [`- Version : ${description.version.numero}${description.version.publie_le ? ` (${description.version.publie_le.slice(0, 10)})` : ""}`] : []),
    `- Paquet créé le : ${date.toISOString().slice(0, 10)}`,
    "",
    "## Fichiers",
    "",
    ...description.fichiers.map(
      (fichier) =>
        `- \`${cheminFichier(fichier)}\`${fichier.principal ? " (principal)" : ""}${fichier.taille != null ? ` — ${tailleLisible(fichier.taille)}` : ""}${fichier.source ? ` — ${fichier.source.nom}` : ""}`
    ),
    "",
    "`datapackage.json` décrit ces fichiers au format Frictionless Data (https://datapackage.org), lisible par Python, R ou Excel Power Query.",
    "",
    "## Attribution",
    "",
    `En réutilisant ces données, citez la source et la licence, par exemple : « ${titre} — ${description.source?.nom ?? "data-dz"}, ${description.licence?.code ?? "licence de la fiche"}, via data-dz (${description.urlSite}) ».`,
    ...(mentions.length ? ["", "Mentions obligatoires :", "", ...mentions.map((mention) => `- ${mention}`)] : []),
  ];
  const readme = description.readme?.trim();
  if (readme) lignes.push("", "## À propos de ces données", "", readme.replace(/^#\s+.*\n+/, ""));
  lignes.push("", "---", "", "Paquet préparé par data-dz (https://data-dz.com), portail open source de données sur l'Algérie porté par New Algeria.", "");
  return lignes.join("\n");
}

export function creerLicence(description: DescriptionPaquet): string {
  const autres = licencesParFichier(description);
  const mentions = mentionsObligatoires(description);
  return [
    `Licence des données « ${titreDe(description.titre, description.slug)} »`,
    "",
    licenceTexte(description),
    ...(autres.length ? ["", "Fichiers sous une autre source ou licence :", ...autres] : []),
    ...(mentions.length ? ["", "Mentions obligatoires :", ...mentions.map((mention) => `- ${mention}`)] : []),
    "",
    `Détails : ${description.urlSite}`,
    "",
  ].join("\n");
}

/** Type Frictionless d'une colonne décrite par la base (`colonnes[].type`). */
function typeChamp(type: string | null | undefined): string {
  const valeur = (type ?? "").toLowerCase();
  if (/int/.test(valeur)) return "integer";
  if (/num|float|double|decimal|real/.test(valeur)) return "number";
  if (/bool/.test(valeur)) return "boolean";
  if (/date|time/.test(valeur)) return "string";
  if (/object|array|json|geo/.test(valeur)) return "any";
  return valeur === "string" || valeur === "text" ? "string" : "any";
}

export function creerDatapackage(description: DescriptionPaquet, date: Date): Record<string, unknown> {
  const colonnes = description.version?.colonnes ?? [];
  const noms = new Set<string>();
  const ressources = description.fichiers.map((fichier) => {
    let nom = nomRessource(fichier);
    for (let i = 2; noms.has(nom); i += 1) nom = `${nomRessource(fichier)}-${i}`;
    noms.add(nom);
    const tabulaire = fichier.format === "csv" || fichier.format === "json";
    return {
      name: nom,
      path: cheminFichier(fichier),
      format: fichier.format,
      mediatype: TYPES_MEDIA[fichier.format] ?? "application/octet-stream",
      ...(fichier.taille != null ? { bytes: fichier.taille } : {}),
      ...(fichier.source ? { sources: [{ title: fichier.source.nom }] } : {}),
      ...(fichier.licence_code ? { licenses: [{ name: fichier.licence_code }] } : {}),
      // Les colonnes connues sont celles du fichier principal : schéma pour ses versions tabulaires seulement.
      ...(fichier.principal && tabulaire && colonnes.length
        ? { schema: { fields: colonnes.map((colonne) => ({ name: colonne.nom, type: typeChamp(colonne.type) })) } }
        : {}),
    };
  });
  return {
    profile: "data-package",
    name: description.slug,
    title: titreDe(description.titre, description.slug),
    ...(description.description?.fr || description.description?.en ? { description: description.description?.fr || description.description?.en } : {}),
    homepage: description.urlSite,
    ...(description.version?.numero != null ? { version: String(description.version.numero) } : {}),
    created: date.toISOString(),
    ...(description.motsCles.length ? { keywords: description.motsCles } : {}),
    ...(description.licence
      ? { licenses: [{ name: description.licence.code, ...(description.licence.nom ? { title: description.licence.nom } : {}), ...(description.licence.url ? { path: description.licence.url } : {}) }] }
      : {}),
    ...(description.source ? { sources: [{ title: description.source.nom, ...(description.source.url ? { path: description.source.url } : {}) }] } : {}),
    resources: ressources,
  };
}

/** Taille totale des fichiers d'origine (null si l'une est inconnue). */
export function tailleTotale(fichiers: Pick<FichierPaquet, "taille">[]): number | null {
  let total = 0;
  for (const fichier of fichiers) {
    if (fichier.taille == null) return null;
    total += fichier.taille;
  }
  return total;
}
