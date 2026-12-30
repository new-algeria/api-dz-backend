import { z } from "@hono/zod-openapi";
import { colonnesDe, FORMATS_SORTIE, lignesAPlat } from "../lib/conversion.js";
import { ErreurApi } from "../lib/erreurs.js";
import { FORMATS_NATIFS, lienPaquetComplet, lienTelechargement, lireTableDonnee } from "../lib/fichiers.js";
import { filtrerLignes, LONGUEUR_MAX_RECHERCHE_LIGNES, trierLignes } from "../lib/lignes.js";
import { NomFichier } from "../schemas.js";

/**
 * Lignes, échantillon et lien de téléchargement d'une donnée : paramètres et réponses communs aux routes publiques et à
 * l'aperçu de l'équipe (`/v1/admin/datasets/…`, `prive`), qui doit se comporter exactement comme la future fiche.
 */
const TAILLE_MAX_REPONSE = 4_000_000; // Vercel refuse les réponses de plus de 4,5 Mo.

const champsDemandes = (fields: string | undefined) => fields?.split(",");

export const Ligne = z.record(z.string(), z.unknown()).openapi("Ligne");

export const ParamsLignes = z.object({
  file: NomFichier.optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(1000).default(100),
  fields: z
    .string()
    .regex(/^[\w-]+(,[\w-]+)*$/)
    .optional()
    .openapi({ description: "Colonnes à garder, séparées par des virgules", example: "name,wilaya_code,lat,lng" }),
  wilaya: z.string().regex(/^\d{2}$/).optional().openapi({ description: "Filtre sur la colonne `wilaya_code`", example: "16" }),
  q: z.string().trim().max(LONGUEUR_MAX_RECHERCHE_LIGNES).optional().openapi({
    description: "Recherche dans toutes les colonnes (chaque mot doit apparaître ; casse et accents ignorés)",
    example: "pharmacie oran",
  }),
  sort: z.string().regex(/^[^,]{1,120}$/).optional().openapi({ description: "Colonne de tri (nombres par valeur, vides à la fin)", example: "nom" }),
  order: z.enum(["asc", "desc"]).default("asc"),
  geometry: z.enum(["none", "wkt"]).default("none"),
});

export const PageLignes = z.object({
  fichier: z.string(),
  colonnes: z.array(z.string()),
  data: z.array(Ligne),
  pagination: z.object({ offset: z.number(), limit: z.number(), total: z.number(), total_fichier: z.number() }),
  filtres: z.object({ q: z.string().nullable(), sort: z.string().nullable(), order: z.enum(["asc", "desc"]) }),
});

export async function lirePage(slug: string, { file, offset, limit, fields, wilaya, q, sort, order, geometry }: z.infer<typeof ParamsLignes>, prive = false) {
  const { nom, table } = await lireTableDonnee(slug, file, prive);
  let lignes = geometry === "wkt" ? lignesAPlat(table) : lignesAPlat({ ...table, geometries: table.geometries?.map((g) => (g?.type === "Point" ? g : null)) ?? null });
  const colonnes = champsDemandes(fields) ?? colonnesDe(lignes.slice(0, 1000));
  const totalFichier = lignes.length;
  if (wilaya) lignes = lignes.filter((ligne) => String(ligne.wilaya_code ?? "").padStart(2, "0") === wilaya);
  lignes = trierLignes(filtrerLignes(lignes, q), sort, order);
  const total = lignes.length;
  let page = lignes.slice(offset, offset + limit);
  const champs = champsDemandes(fields);
  if (champs) page = page.map((ligne) => Object.fromEntries(champs.filter((champ) => champ in ligne).map((champ) => [champ, ligne[champ]])));

  const corps = {
    fichier: nom,
    colonnes,
    data: page,
    pagination: { offset, limit, total, total_fichier: totalFichier },
    filtres: { q: q || null, sort: sort ?? null, order },
  };
  if (Buffer.byteLength(JSON.stringify(corps)) > TAILLE_MAX_REPONSE) {
    throw new ErreurApi(413, "response_too_large", "Réponse trop volumineuse : réduisez `limit`, choisissez des `fields` ou utilisez `/download`.");
  }
  return corps;
}

export const ParamsEchantillon = z.object({
  file: NomFichier.optional(),
  n: z.coerce.number().int().min(1).max(50).default(5),
  random: z.enum(["true", "false", "1", "0"]).default("false").transform((valeur) => valeur === "true" || valeur === "1"),
});

export const Echantillon = z.object({ fichier: z.string(), data: z.array(Ligne) });

export async function lireEchantillon(slug: string, { file, n, random }: z.infer<typeof ParamsEchantillon>, prive = false) {
  const { nom, table } = await lireTableDonnee(slug, file, prive);
  const lignes = lignesAPlat({ ...table, geometries: table.geometries?.map((g) => (g?.type === "Point" ? g : null)) ?? null });
  let echantillon = lignes.slice(0, n);
  if (random) {
    const indices = new Set<number>();
    while (indices.size < Math.min(n, lignes.length)) indices.add(Math.floor(Math.random() * lignes.length));
    echantillon = [...indices].map((indice) => lignes[indice]);
  }
  return { fichier: nom, data: echantillon };
}

export const ParamsLien = z.object({
  format: z
    .enum([...FORMATS_SORTIE, ...FORMATS_NATIFS, "package"])
    .default("json")
    .openapi({ description: "`package` : paquet complet (zip de tous les fichiers d'origine, README.md, LICENCE.txt, datapackage.json) ; `file` est alors ignoré" }),
  file: NomFichier.optional(),
});

export const LienFichier = z.object({ url: z.url(), format: z.string(), fichier: z.string().nullable() });

export async function creerLien(slug: string, { format, file }: z.infer<typeof ParamsLien>, prive = false) {
  const url = format === "package" ? await lienPaquetComplet(slug, prive) : await lienTelechargement(slug, format, file, false, prive);
  return { url, format, fichier: format === "package" ? null : (file ?? null) };
}
