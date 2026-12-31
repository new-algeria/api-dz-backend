import { createHash } from "node:crypto";
import type { PostgrestError } from "@supabase/supabase-js";
import { lireConfig } from "../config.js";
import { FORMATS_BINAIRES, FORMATS_SORTIE, type FormatSortie } from "./conversion.js";
import { erreurSupabase, RedirectionDonnee } from "./erreurs.js";
import { analyserRecherche, correspond, indexerDonnee, type IndexRecherche, type WilayaReconnue } from "./moteur-recherche.js";
import { supabaseAdmin, supabaseMembre, supabasePublic } from "./supabase.js";

export const URL_SITE = "https://data-dz.com";


interface LigneFichier {
  nom: string | null;
  format: string;
  cle_stockage: string;
  principal: boolean;
  taille_octets: number | null;
  sha256?: string | null;
  /** Licence du fichier quand elle diffère de celle de la donnée (migration 20261102000017). */
  licence_code?: string | null;
  /** Source du fichier quand elle diffère de celle de la donnée (`fichiers.source_id`, migration 20261102000017). */
  sources?: { slug: string; nom: string } | null;
}

/** Fichier tel que la base le décrit ; `cle_stockage` ne quitte jamais l'API. */
export type FichierInterne = LigneFichier;

/**
 * Remplacé dans les `select` par la source et la licence de chaque fichier (migration 20261102000017),
 * ou par rien tant qu'elle n'est pas appliquée (voir `avecColonnesRecentes`).
 */
export const SOURCE_FICHIERS = "%source_fichiers%";

// `publie_le` (première publication, sinon `cree_le`) : le site met en avant les données ajoutées depuis peu.
// Colonnes, fichiers et `infos_source` : les cartes du catalogue en tirent leur chiffre (unité, séries temporelles),
// leurs boutons « Voir la carte » / « Graphique » et « Télécharger ». Les fichiers sortent en `ressources`
// (liens de l'API), jamais avec leur clé de stockage.
const COLONNES_RESUME = `
  id, slug, titre, description, categorie_slug, licence_code, mots_cles, mis_a_jour_le, publie_le, cree_le, infos_source,
  score, nb_votes_pour, nb_votes_contre, nb_favoris, nb_commentaires, nb_vues, nb_telechargements,
  sources ( slug, nom, url, verifiee ),
  versions!datasets_version_courante_fk ( numero, nb_lignes, publie_le, colonnes, fichiers ( nom, format, cle_stockage, principal, taille_octets${SOURCE_FICHIERS} ) )
`;

const COLONNES_FICHE = `
  id, slug, titre, description, readme, categorie_slug, licence_code, licence_details,
  url_source, mots_cles, wilayas, frequence_maj, infos_source, mis_a_jour_le,
  score, nb_votes_pour, nb_votes_contre, nb_favoris, nb_commentaires, nb_vues, nb_telechargements,
  categories ( slug, nom, icone ),
  sources ( slug, nom, url, verifiee ),
  licences ( code, nom, url, usage_commercial, attribution_requise, partage_identique ),
  versions!datasets_version_courante_fk (
    numero, notes, nb_lignes, colonnes, apercu, publie_le,
    fichiers ( nom, format, cle_stockage, principal, taille_octets, sha256${SOURCE_FICHIERS} )
  )
`;

/**
 * Colonnes ajoutées par des migrations récentes : `illustration_url` (20261025000009), `diffusion_restreinte`
 * et `licence_manuelle` (20261031000011), `mise_en_avant` et `publication_prevue` (20270128000098). Tant qu'une migration n'est pas appliquée, on relance la requête
 * sans la colonne inconnue (code Postgres 42703) au lieu de casser l'API ; elle vaut alors sa valeur par défaut.
 * Même principe pour la source et la licence des fichiers (`SOURCE_FICHIERS`, relation absente : PGRST200).
 */
const COLONNES_RECENTES = ["illustration_url", "diffusion_restreinte", "licence_manuelle", "nb_vues", "nb_telechargements", "mise_en_avant", "publication_prevue"] as const;
const colonnesAbsentes = new Set<string>();
let sourceFichiersAbsente = false;

const sourceFichiersManquante = (erreur: PostgrestError) =>
  (erreur.code === "PGRST200" && /fichiers/.test(erreur.message) && /sources/.test(erreur.message)) ||
  (erreur.code === "42703" && /licence_code|source_id/.test(erreur.message) && /fichiers/.test(erreur.message));

export async function avecColonnesRecentes<T>(
  colonnes: string,
  executer: (select: string) => PromiseLike<{ data: T; error: PostgrestError | null }>
): Promise<T> {
  for (;;) {
    const recentes = COLONNES_RECENTES.filter((colonne) => !colonnesAbsentes.has(colonne));
    const avecSources = colonnes.replaceAll(SOURCE_FICHIERS, sourceFichiersAbsente ? "" : ", licence_code, sources ( slug, nom )");
    const resultat = await executer([...recentes, avecSources].join(", "));
    if (!resultat.error) return resultat.data;
    if (!sourceFichiersAbsente && colonnes.includes(SOURCE_FICHIERS) && sourceFichiersManquante(resultat.error)) {
      sourceFichiersAbsente = true;
      continue;
    }
    const manquante = resultat.error.code === "42703" ? recentes.find((colonne) => resultat.error!.message.includes(colonne)) : undefined;
    if (!manquante) throw erreurSupabase(resultat.error);
    colonnesAbsentes.add(manquante);
  }
}

/** Ancien nom, gardé pour les appels existants. */
export const avecIllustration = avecColonnesRecentes;

/** Fichiers non redistribuables (`diffusion_restreinte`) : jamais de lien de téléchargement ni de lignes. */
export const estRestreinte = (ligne: { diffusion_restreinte?: unknown }) => ligne.diffusion_restreinte === true;

/**
 * Où obtenir une donnée restreinte : le paquet npm de la source (`infos_source.paquet`, écrit par la synchro
 * GeoAlgeria), sinon la page de la source si c'est une page npm.
 */
export function lienPaquet(ligne: Record<string, unknown>): string | null {
  const paquet = (ligne.infos_source as { paquet?: unknown } | null | undefined)?.paquet;
  if (typeof paquet === "string" && /^(@[\w.-]+\/)?[\w.-]+$/.test(paquet)) return `https://www.npmjs.com/package/${paquet}`;
  const url = typeof ligne.url_source === "string" ? ligne.url_source : null;
  return url?.startsWith("https://www.npmjs.com/") ? url : null;
}

/** Contexte d'un événement daté (migration data-dz 20261120000032) : compte, fichier, format et origine. */
export interface ContexteEvenement {
  /** Compte du membre connecté, seulement pour un téléchargement fait depuis le site. */
  utilisateurId?: string | null;
  fichier?: string | null;
  format?: string | null;
  origine?: "site" | "api";
}

/** Fonction absente de la base (migration pas encore appliquée) : PostgREST PGRST202 ou Postgres 42883. */
const fonctionAbsente = (code: string | undefined) => code === "PGRST202" || code === "42883";

/**
 * Incrémente le compteur cumulé d'une donnée publiée et enregistre l'événement daté (`evenements_donnees`).
 * Tant que la migration 20261120000032 manque, seul le compteur cumulé est tenu (ancienne fonction).
 */
export async function compterEvenementDonnee(slug: string, evenement: "vue" | "telechargement", contexte: ContexteEvenement = {}): Promise<number> {
  const base = supabaseAdmin();
  let { data, error } = await base.rpc("enregistrer_evenement_donnee", {
    p_slug: slug,
    p_evenement: evenement,
    p_utilisateur: evenement === "telechargement" ? (contexte.utilisateurId ?? null) : null,
    p_fichier: contexte.fichier ?? null,
    p_format: contexte.format ?? null,
    p_origine: contexte.origine ?? "api",
  });
  if (error && fonctionAbsente(error.code)) {
    ({ data, error } = await base.rpc("compter_evenement_donnee", { p_slug: slug, p_evenement: evenement }));
  }
  if (error) throw erreurSupabase(error);
  if (data === null || data === undefined) throw new Error("Donnée publiée introuvable");
  const compteur = Number(data);
  if (!Number.isSafeInteger(compteur) || compteur < 0) throw new Error("Compteur de donnée invalide");
  return compteur;
}

/**
 * Compte du membre connecté d'après `Authorization: Bearer <jeton de session>`, ou `null` (visiteur, jeton
 * absent, expiré ou invalide). Ne lève jamais : un téléchargement ne doit pas échouer pour une statistique.
 */
export async function membreFacultatif(autorisation: string | undefined): Promise<string | null> {
  const jeton = jetonDe(autorisation);
  if (!jeton) return null;
  try {
    const { data, error } = await supabasePublic().auth.getUser(jeton);
    return error ? null : (data.user?.id ?? null);
  } catch {
    return null;
  }
}

const jetonDe = (autorisation: string | undefined) => autorisation?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || null;

/**
 * Le membre de la session est-il bloqué par un admin (`membres_bloques`, migration data-dz 20261202000041) ?
 * `false` sans session, si la fonction manque (migration non appliquée) ou en cas d'erreur : un incident
 * de la base ne doit pas bloquer tous les téléchargements.
 */
/** Téléchargements autorisés par jour (heure d'Alger) et par compte depuis le site ; au-delà, 429 `daily_download_limit`. */
export const LIMITE_TELECHARGEMENTS_JOUR = 50;

export interface TelechargementsDuJour {
  nombre: number;
  /** Admin ou permission donnees.gerer : pas de limite. */
  illimite: boolean;
  /** Début du jour suivant (heure d'Alger), quand le compteur repart de zéro. */
  fin: string | null;
}

/**
 * Téléchargements du jour du membre de la session (`rpc("telechargements_du_jour")`, migration data-dz 20261203000042).
 * `null` sans session, si la fonction manque ou en cas d'erreur : un incident de la base ne bloque pas les téléchargements.
 */
export async function telechargementsDuJour(autorisation: string | undefined): Promise<TelechargementsDuJour | null> {
  const jeton = jetonDe(autorisation);
  if (!jeton) return null;
  try {
    const { data, error } = await supabaseMembre(jeton).rpc("telechargements_du_jour");
    if (error) {
      if (error.code !== "PGRST202" && error.code !== "42883") console.error("telechargements_du_jour", error.code, error.message);
      return null;
    }
    const resultat = data as Partial<TelechargementsDuJour> | null;
    return { nombre: Number(resultat?.nombre ?? 0), illimite: resultat?.illimite === true, fin: resultat?.fin ?? null };
  } catch {
    return null;
  }
}

/** Limite atteinte : ce téléchargement serait au-delà des LIMITE_TELECHARGEMENTS_JOUR du jour. */
export const limiteDuJourAtteinte = (jour: TelechargementsDuJour | null) =>
  Boolean(jour && !jour.illimite && jour.nombre >= LIMITE_TELECHARGEMENTS_JOUR);

export async function membreBloque(autorisation: string | undefined): Promise<boolean> {
  const jeton = jetonDe(autorisation);
  if (!jeton) return false;
  try {
    const { data, error } = await supabaseMembre(jeton).rpc("est_bloque");
    if (error) {
      if (error.code !== "PGRST202" && error.code !== "42883") console.error("est_bloque", error.code, error.message);
      return false;
    }
    return data === true;
  } catch {
    return false;
  }
}

export const urlApiDonnee = (slug: string) => `${lireConfig().URL_API}/v1/datasets/${slug}`;
const urlPageDonnee = (slug: string) => `${URL_SITE}/datasets/${slug}`;

export function urlTelechargement(slug: string, nom: string, format: string, inline = false): string {
  const params = new URLSearchParams({ format, file: nom });
  if (inline) params.set("inline", "1");
  return `${urlApiDonnee(slug)}/download?${params}`;
}

// ---------------------------------------------------------------- Catalogue

export type Tri = "top" | "recent" | "name";

export interface FiltresCatalogue {
  q?: string;
  category?: string;
  source?: string;
  wilaya?: string;
  sort: Tri;
  page: number;
  limit: number;
}

type LigneResume = Record<string, unknown> & {
  slug: string;
  illustration_url?: string | null;
  diffusion_restreinte?: boolean;
  licence_manuelle?: boolean;
  mise_en_avant?: boolean;
};

const origineDe = (ligne: Record<string, unknown>): OrigineDonnee => ({
  source: (ligne.sources as OrigineDonnee["source"]) ?? null,
  licence_code: (ligne.licence_code as string | null | undefined) ?? null,
});

function versResume(ligne: LigneResume) {
  const { sources, versions, illustration_url, diffusion_restreinte: _restreinte, licence_manuelle: _manuelle, publication_prevue: _prevue, ...reste } = ligne;
  const { fichiers, ...version } = (versions ?? {}) as Record<string, unknown> & { fichiers?: FichierInterne[] | null };
  const restreinte = estRestreinte(ligne);
  return {
    ...reste,
    illustration_url: illustration_url ?? null,
    diffusion_restreinte: restreinte,
    lien_paquet: restreinte ? lienPaquet(ligne) : null,
    mise_en_avant: ligne.mise_en_avant ?? true,
    nb_vues: Number(ligne.nb_vues ?? 0),
    nb_telechargements: Number(ligne.nb_telechargements ?? 0),
    source: sources ?? null,
    version: versions ? version : null,
    ressources: restreinte ? [] : ressourcesDe(ligne.slug, fichiers ?? [], origineDe(ligne)),
    liens: { api: urlApiDonnee(ligne.slug), page: urlPageDonnee(ligne.slug) },
  };
}

// ---------------------------------------------------------------- Recherche

/** Index de recherche des données publiées (titres, descriptions, mots-clés, source, identifiant), gardé 60 s. */
let indexRecherche: { lu: number; donnees: Promise<{ id: string; index: IndexRecherche }[]> } | null = null;
const DUREE_INDEX_MS = 60_000;

type LigneIndex = {
  id: string;
  slug: string;
  titre: Record<string, string> | null;
  description: Record<string, string> | null;
  mots_cles: string[] | null;
  sources: { nom: string | null } | null;
};

async function lireIndexRecherche(): Promise<{ id: string; index: IndexRecherche }[]> {
  const { data, error } = await supabasePublic()
    .from("datasets")
    .select("id, slug, titre, description, mots_cles, sources ( nom )")
    .eq("statut", "publie");
  if (error) throw erreurSupabase(error);
  return ((data ?? []) as unknown as LigneIndex[]).map((ligne) => ({
    id: ligne.id,
    index: indexerDonnee([
      ...Object.values(ligne.titre ?? {}),
      ...Object.values(ligne.description ?? {}),
      ...(ligne.mots_cles ?? []),
      ligne.sources?.nom,
      ligne.slug,
    ]),
  }));
}

function donneesIndexees() {
  if (!indexRecherche || Date.now() - indexRecherche.lu > DUREE_INDEX_MS) {
    const donnees = lireIndexRecherche();
    indexRecherche = { lu: Date.now(), donnees };
    donnees.catch(() => {
      indexRecherche = null;
    });
  }
  return indexRecherche.donnees;
}

/**
 * Recherche du catalogue (`src/lib/moteur-recherche.ts`) : identifiants des données qui correspondent
 * (`null` = aucun filtre de texte) et wilaya reconnue dans la recherche.
 */
export async function rechercherIdentifiants(q: string | undefined): Promise<{ ids: string[] | null; wilaya: WilayaReconnue | null }> {
  const analyse = analyserRecherche(q ?? "");
  if (analyse.mots.length === 0) return { ids: null, wilaya: analyse.wilaya };
  const donnees = await donneesIndexees();
  return { ids: donnees.filter((donnee) => correspond(analyse, donnee.index)).map((donnee) => donnee.id), wilaya: analyse.wilaya };
}

export async function listerDonnees(filtres: FiltresCatalogue) {
  const debut = (filtres.page - 1) * filtres.limit;
  const recherche = await rechercherIdentifiants(filtres.q);
  const pagination = (total: number) => ({
    page: filtres.page,
    limit: filtres.limit,
    total,
    pages: Math.max(1, Math.ceil(total / filtres.limit)),
  });
  const infosRecherche = filtres.q?.trim() ? { recherche: { wilaya: recherche.wilaya } } : {};
  if (recherche.ids?.length === 0) return { data: [], pagination: pagination(0), ...infosRecherche };
  const { lignes, total } = await avecColonnesRecentes(COLONNES_RESUME, async (select) => {
    let requete = supabasePublic().from("datasets").select(select, { count: "exact" }).eq("statut", "publie");
    if (recherche.ids) requete = requete.in("id", recherche.ids);
    if (filtres.category) requete = requete.eq("categorie_slug", filtres.category);
    if (filtres.wilaya) requete = requete.contains("wilayas", [filtres.wilaya]);
    if (filtres.source) {
      const { data: source } = await supabasePublic().from("sources").select("id").eq("slug", filtres.source).maybeSingle();
      requete = requete.eq("source_id", source?.id ?? "00000000-0000-0000-0000-000000000000");
    }
    if (filtres.sort === "top") requete = requete.order("score", { ascending: false }).order("nb_votes_pour", { ascending: false });
    else if (filtres.sort === "recent") requete = requete.order("mis_a_jour_le", { ascending: false });
    requete = requete.order("titre->>fr").range(debut, debut + filtres.limit - 1);
    const { data, error, count } = await requete;
    return { data: { lignes: (data ?? []) as unknown as LigneResume[], total: count ?? 0 }, error };
  });

  return { data: lignes.map(versResume), pagination: pagination(total), ...infosRecherche };
}

// ---------------------------------------------------------------- Fiche

type LigneFiche = LigneResume & {
  /** Lu seulement pour l'équipe (`prive`). */
  statut?: string;
  versions: (Record<string, unknown> & { fichiers: LigneFichier[] | null }) | null;
  categories: unknown;
  licences: unknown;
};

/**
 * Fiche publiée + fichiers internes (pour les routes qui lisent R2). `null` si absente ou non publiée.
 * `prive` : quel que soit le statut, pour l'aperçu de l'équipe ; seulement derrière `exigerAdmin`.
 */
export async function chargerFicheInterne(slug: string, prive = false): Promise<{ fiche: LigneFiche; fichiers: FichierInterne[] } | null> {
  const ligne = await avecColonnesRecentes(COLONNES_FICHE, async (select) => {
    const { data, error } = prive
      ? await supabaseAdmin().from("datasets").select(`statut, ${select}`).eq("slug", slug).maybeSingle()
      : await supabasePublic().from("datasets").select(select).eq("statut", "publie").eq("slug", slug).maybeSingle();
    return { data: data as unknown as LigneFiche | null, error };
  });
  if (!ligne) {
    if (prive) return null;
    const nouveau = await slugActuel(slug);
    if (nouveau) throw new RedirectionDonnee(nouveau);
    return null;
  }
  return { fiche: ligne, fichiers: ligne.versions?.fichiers ?? [] };
}

/**
 * Identifiant actuel d'une donnée publiée renommée (colonne `anciens_slugs`, migration 20261029000010).
 * Sans la migration (42703) ou en cas d'erreur, pas de redirection : la route répond 404 comme avant.
 */
async function slugActuel(ancien: string): Promise<string | null> {
  const { data, error } = await supabasePublic()
    .from("datasets")
    .select("slug")
    .eq("statut", "publie")
    .contains("anciens_slugs", [ancien])
    .limit(1)
    .maybeSingle();
  if (error) {
    if (error.code !== "42703") console.error("supabase:", error.code, error.message);
    return null;
  }
  return (data?.slug as string | undefined) ?? null;
}

/** Nom logique d'un fichier : `nom` en base, sinon le nom de la clé sans extension. */
export function nomFichier(fichier: Pick<FichierInterne, "nom" | "cle_stockage">): string {
  return fichier.nom ?? fichier.cle_stockage.split("/").pop()!.replace(/\.[^.]+$/, "");
}

/** Source et licence de la donnée : celles d'un fichier qui n'en précise pas. */
export interface OrigineDonnee {
  source: { slug: string; nom: string } | null;
  licence_code: string | null;
}

/**
 * Fichiers regroupés par nom : chaque ressource existe en un ou plusieurs formats d'origine.
 * `source` et `licence_code` : ceux du fichier, sinon ceux de la donnée (une donnée GeoAlgeria peut porter
 * des fichiers OpenStreetMap ; la fiche propose alors de choisir la source à télécharger).
 */
const FORMATS_TABLEAU: readonly string[] = ["geojson", "json", "csv"];

/** Partie de l'adresse d'un modèle 3D qui change avec son contenu : ses tuiles peuvent rester en cache. */
export function empreinteModele(fichier: Pick<FichierInterne, "sha256" | "cle_stockage">): string {
  return createHash("sha256").update(fichier.sha256 ?? fichier.cle_stockage).digest("hex").slice(0, 16);
}

export function ressourcesDe(slug: string, fichiers: FichierInterne[], origine: OrigineDonnee = { source: null, licence_code: null }) {
  const groupes = new Map<string, FichierInterne[]>();
  for (const fichier of fichiers) {
    const nom = nomFichier(fichier);
    groupes.set(nom, [...(groupes.get(nom) ?? []), fichier]);
  }
  return [...groupes.entries()]
    .map(([nom, versions]) => {
      const natifs = versions.map((fichier) => fichier.format);
      const propre = versions.find((fichier) => fichier.sources || fichier.licence_code);
      const source = propre?.sources ?? origine.source;
      return {
        nom,
        principal: versions.some((fichier) => fichier.principal),
        source: source ? { slug: source.slug, nom: source.nom } : null,
        licence_code: propre?.licence_code ?? origine.licence_code,
        fichiers: versions.map((fichier) => ({
          format: fichier.format,
          taille_octets: fichier.taille_octets,
          url: urlTelechargement(slug, nom, fichier.format, true),
          // Modèle 3D : adresse à donner à une visionneuse 3D Tiles (CesiumJS…), qui lit les tuiles une à une.
          ...(fichier.format === "3tz" ? { tileset: `${lireConfig().URL_API}/v1/datasets/${slug}/3d/${encodeURIComponent(nom)}/${empreinteModele(fichier)}/tileset.json` } : {}),
        })),
        // Tous les formats sont proposés ; une conversion impossible (pas de tableau, pas de coordonnées
        // pour un GeoJSON) répond 422 avec un message clair.
        // Un fichier binaire seul (GeoParquet, modèle 3D) ne se convertit pas : on ne propose que lui.
        telechargements: (natifs.some((format) => FORMATS_TABLEAU.includes(format)) || !FORMATS_BINAIRES.some((format) => natifs.includes(format))
          ? FORMATS_SORTIE
          : FORMATS_BINAIRES.filter((format) => natifs.includes(format))
        ).map((format: FormatSortie | (typeof FORMATS_BINAIRES)[number]) => ({
          format,
          natif: natifs.includes(format),
          url: urlTelechargement(slug, nom, format),
        })),
      };
    })
    .sort((a, b) => Number(b.principal) - Number(a.principal) || a.nom.localeCompare(b.nom));
}

export function versFiche(ligne: LigneFiche, fichiers: FichierInterne[]) {
  const { versions, categories, licences, ...reste } = ligne;
  const { fichiers: _fichiers, ...version } = versions ?? { fichiers: null };
  const restreinte = estRestreinte(ligne);
  return {
    ...versResume({ ...reste, versions: null }),
    categorie: categories ?? null,
    licence: licences ?? null,
    // Donnée restreinte : colonnes et nombre de lignes restent, mais aucune ligne de données (pas d'aperçu).
    version: versions ? (restreinte ? { ...version, apercu: null } : version) : null,
    ressources: restreinte ? [] : ressourcesDe(ligne.slug, fichiers, origineDe(ligne)),
  };
}

// ---------------------------------------------------------------- Référentiels

export async function listerCategories() {
  const { data, error } = await supabasePublic().from("categories").select("slug, nom, icone, ordre").order("ordre");
  if (error) throw erreurSupabase(error);
  return data ?? [];
}

export async function listerLicences() {
  const { data, error } = await supabasePublic()
    .from("licences")
    .select("code, nom, url, usage_commercial, attribution_requise, partage_identique")
    .order("nom");
  if (error) throw erreurSupabase(error);
  return data ?? [];
}

export async function listerSources() {
  const { data, error } = await supabasePublic().from("sources").select("slug, nom, url, type, verifiee, description").order("nom");
  if (error) throw erreurSupabase(error);
  return data ?? [];
}

export async function chargerStatistiques() {
  const [{ data, error }, membres] = await Promise.all([
    supabasePublic()
      .from("datasets")
      .select("categorie_slug, nb_vues, nb_telechargements, versions!datasets_version_courante_fk ( nb_lignes )")
      .eq("statut", "publie"),
    supabasePublic().from("profils").select("id", { count: "exact", head: true }),
  ]);
  if (error) throw erreurSupabase(error);
  if (membres.error) throw erreurSupabase(membres.error);
  const lignes = (data ?? []) as unknown as {
    categorie_slug: string | null;
    nb_vues: number | null;
    nb_telechargements: number | null;
    versions: { nb_lignes: number | null } | null;
  }[];
  return {
    nb_donnees: lignes.length,
    nb_categories: new Set(lignes.map((ligne) => ligne.categorie_slug).filter(Boolean)).size,
    total_lignes: lignes.reduce((total, ligne) => total + (ligne.versions?.nb_lignes ?? 0), 0),
    nb_membres: membres.count ?? 0,
    // Compteurs cumulés des données publiées (site et API publique confondus).
    nb_vues: lignes.reduce((total, ligne) => total + (ligne.nb_vues ?? 0), 0),
    nb_telechargements: lignes.reduce((total, ligne) => total + (ligne.nb_telechargements ?? 0), 0),
  };
}

export function estFormatSortie(format: string): format is FormatSortie {
  return (FORMATS_SORTIE as readonly string[]).includes(format);
}
