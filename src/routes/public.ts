import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { mettreEnCache, sansCache } from "../lib/cache-http.js";
import { LIMITE_TELECHARGEMENTS_JOUR, URL_SITE, compterEvenementDonnee, limiteDuJourAtteinte, membreBloque, membreFacultatif, telechargementsDuJour } from "../lib/catalogue.js";
import {
  chargerFicheInterne,
  chargerStatistiques,
  listerCategories,
  listerDonnees,
  listerLicences,
  listerSources,
  versFiche,
} from "../lib/catalogue.js";
import { colonnesDe, FORMATS_SORTIE, lignesAPlat } from "../lib/conversion.js";
import { budgetPublic, questionsRepondues } from "../lib/djazai/budget.js";
import { ErreurApi, introuvable } from "../lib/erreurs.js";
import { filtrerLignes, LONGUEUR_MAX_RECHERCHE_LIGNES, trierLignes } from "../lib/lignes.js";
import { cleModele3D, FORMATS_NATIFS, lienPaquetComplet, lienTelechargement, lireTableDonnee } from "../lib/fichiers.js";
import { lireTuile } from "../lib/modele-3d.js";
import { chargerChiffresWilayas, codeWilaya, rangDe } from "../lib/wilayas.js";
import { langueApercu, pageIntrouvable, pagePartage, type FicheApercu } from "../lib/partage.js";
import { limiteDebit } from "../middleware/limite-debit.js";
import { FicheDonnee, NomFichier, Pagination, ParamsSlug, reponsesErreur, ResumeDonnee } from "../schemas.js";
import type { EnvApp } from "../types.js";
import { crochetValidation } from "../validation.js";

export const routesPubliques = new OpenAPIHono<EnvApp>({ defaultHook: crochetValidation });

const TAILLE_MAX_REPONSE = 4_000_000; // Vercel refuse les réponses de plus de 4,5 Mo.

// Familles de limites : le plus spécifique d'abord (un seul middleware s'applique par requête).
routesPubliques.use("/v1/datasets/:slug/download", limiteDebit("telechargement"));
routesPubliques.use("/v1/datasets/:slug/download-link", limiteDebit("telechargement"));
routesPubliques.use("/v1/datasets/:slug/3d/*", limiteDebit("tuiles"));
routesPubliques.use("/v1/datasets/:slug/data", limiteDebit("donnees"));
routesPubliques.use("/v1/datasets/:slug/sample", limiteDebit("donnees"));
routesPubliques.use("/v1/*", async (c, next) => {
  // Routes à limite propre, et administration (limitée dans routes/admin.ts) : pas de double comptage.
  if (/^\/v1\/admin\//.test(c.req.path) || /^\/v1\/datasets\/[^/]+\/(download|download-link|data|sample|3d\/.+)$/.test(c.req.path)) return next();
  return limiteDebit("lecture")(c, next);
});

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  200: { description, content: { "application/json": { schema } } },
});

// ---------------------------------------------------------------- Catalogue

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/datasets",
    tags: ["Données"],
    summary: "Catalogue des données publiées",
    description: "Recherche plein texte, filtres et pagination. Les données masquées ou en brouillon n'apparaissent jamais.",
    request: {
      query: z.object({
        q: z.string().trim().max(200).optional().openapi({
          description:
            "Recherche : chaque mot (ou l'un de ses synonymes, fr / en / ar) doit commencer un mot du titre, de la description, des mots-clés ou de la source ; accents, pluriels et liaisons ignorés. Une wilaya citée (« pharmacies oran ») est retirée des mots et renvoyée dans `recherche.wilaya`.",
          example: "pharmacies oran",
        }),
        category: z.string().regex(/^[a-z0-9-]{1,60}$/).optional().openapi({ example: "sante" }),
        source: z.string().regex(/^[a-z0-9-]{1,60}$/).optional().openapi({ example: "geoalgeria" }),
        wilaya: z.string().regex(/^\d{2}$/).optional().openapi({ description: "Code de wilaya (01 à 69)", example: "16" }),
        sort: z.enum(["top", "recent", "name"]).default("name"),
        page: z.coerce.number().int().min(1).max(10_000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(50),
      }),
    },
    responses: {
      ...json(
        z.object({
          data: z.array(ResumeDonnee),
          pagination: Pagination,
          recherche: z
            .object({
              wilaya: z.object({ code: z.string(), nom: z.object({ fr: z.string(), ar: z.string() }) }).nullable(),
            })
            .optional()
            .openapi({ description: "Présent avec `q` : wilaya reconnue dans la recherche (null sinon)" }),
        }),
        "Liste paginée"
      ),
      ...reponsesErreur(400, 429),
    },
  }),
  async (c) => {
    const { data, pagination, recherche } = await listerDonnees(c.req.valid("query"));
    mettreEnCache(c, "vivant");
    return c.json({ data: data as z.infer<typeof ResumeDonnee>[], pagination, ...(recherche ? { recherche } : {}) }, 200);
  }
);

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/datasets/{slug}",
    tags: ["Données"],
    summary: "Fiche d'une donnée",
    description: "Métadonnées, version courante, colonnes, aperçu, fichiers et liens de téléchargement.",
    request: { params: ParamsSlug },
    responses: { ...json(FicheDonnee, "Fiche"), ...reponsesErreur(400, 404, 429) },
  }),
  async (c) => {
    const resultat = await chargerFicheInterne(c.req.valid("param").slug);
    if (!resultat) throw introuvable("Donnée");
    mettreEnCache(c, "vivant");
    return c.json(versFiche(resultat.fiche, resultat.fichiers) as z.infer<typeof FicheDonnee>, 200);
  }
);

// ---------------------------------------------------------------- Compteur de vues

routesPubliques.openapi(
  createRoute({
    method: "post",
    path: "/v1/datasets/{slug}/view",
    tags: ["Données"],
    summary: "Compter une vue de la fiche",
    description: "Enregistre une consultation de fiche déclenchée par le site. Non mis en cache et protégé par la limite de débit publique.",
    request: { params: ParamsSlug },
    responses: {
      200: { description: "Nombre de vues actualisé", content: { "application/json": { schema: z.object({ nb_vues: z.number().int().nonnegative() }) } } },
      ...reponsesErreur(404, 429, 503),
    },
  }),
  async (c) => {
    const { slug } = c.req.valid("param");
    // Route appelée par le site : vue datée, sans compte (seuls les téléchargements sont liés à un compte).
    const nb_vues = await compterEvenementDonnee(slug, "vue", { origine: "site" });
    sansCache(c);
    return c.json({ nb_vues }, 200);
  }
);

// ---------------------------------------------------------------- Lignes

const Ligne = z.record(z.string(), z.unknown()).openapi("Ligne");

const champsDemandes = (fields: string | undefined) => fields?.split(",");

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/datasets/{slug}/data",
    tags: ["Données"],
    summary: "Lignes d'un fichier (JSON paginé)",
    description:
      "Lit le fichier (principal par défaut) et renvoie ses enregistrements. Les points deviennent `longitude` / `latitude` ; " +
      "les autres géométries ne sont incluses qu'avec `geometry=wkt`. Pour le fichier complet, utilisez `/download`.",
    request: {
      params: ParamsSlug,
      query: z.object({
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
      }),
    },
    responses: {
      ...json(
        z.object({
          fichier: z.string(),
          colonnes: z.array(z.string()),
          data: z.array(Ligne),
          pagination: z.object({ offset: z.number(), limit: z.number(), total: z.number(), total_fichier: z.number() }),
          filtres: z.object({ q: z.string().nullable(), sort: z.string().nullable(), order: z.enum(["asc", "desc"]) }),
        }),
        "Enregistrements"
      ),
      ...reponsesErreur(400, 403, 404, 413, 422, 429),
    },
  }),
  async (c) => {
    const { slug } = c.req.valid("param");
    const { file, offset, limit, fields, wilaya, q, sort, order, geometry } = c.req.valid("query");
    const { nom, table } = await lireTableDonnee(slug, file);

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
    mettreEnCache(c, "donnees");
    return c.json(corps, 200);
  }
);

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/datasets/{slug}/sample",
    tags: ["Données"],
    summary: "Échantillon d'enregistrements",
    request: {
      params: ParamsSlug,
      query: z.object({
        file: NomFichier.optional(),
        n: z.coerce.number().int().min(1).max(50).default(5),
        random: z.enum(["true", "false", "1", "0"]).default("false").transform((valeur) => valeur === "true" || valeur === "1"),
      }),
    },
    responses: { ...json(z.object({ fichier: z.string(), data: z.array(Ligne) }), "Échantillon"), ...reponsesErreur(400, 403, 404, 422, 429) },
  }),
  async (c) => {
    const { slug } = c.req.valid("param");
    const { file, n, random } = c.req.valid("query");
    const { nom, table } = await lireTableDonnee(slug, file);
    const lignes = lignesAPlat({ ...table, geometries: table.geometries?.map((g) => (g?.type === "Point" ? g : null)) ?? null });
    let echantillon = lignes.slice(0, n);
    if (random) {
      const indices = new Set<number>();
      while (indices.size < Math.min(n, lignes.length)) indices.add(Math.floor(Math.random() * lignes.length));
      echantillon = [...indices].map((indice) => lignes[indice]);
    }
    mettreEnCache(c, random ? "vivant" : "donnees");
    return c.json({ fichier: nom, data: echantillon }, 200);
  }
);

// ---------------------------------------------------------------- Téléchargement

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/datasets/{slug}/download",
    tags: ["Données"],
    summary: "Télécharger un fichier natif ou un export CSV, XLSX, JSON, GeoJSON",
    description:
      "Redirige (302) vers un lien signé valable 10 minutes. Les conversions sont faites une seule fois par version du fichier. " +
      "Partagez toujours cette URL, jamais le lien signé (il expire).",
    request: {
      params: ParamsSlug,
      query: z.object({
        format: z
          .enum([...FORMATS_SORTIE, ...FORMATS_NATIFS, "package"])
          .default("json")
          .openapi({ description: "`package` : paquet complet (zip de tous les fichiers d'origine, README.md, LICENCE.txt, datapackage.json) ; `file` est alors ignoré" }),
        file: NomFichier.optional(),
        inline: z.enum(["1", "0", "true", "false"]).optional().transform((valeur) => valeur === "1" || valeur === "true"),
      }),
    },
    responses: {
      302: { description: "Redirection vers le fichier", headers: z.object({ Location: z.url() }) },
      ...reponsesErreur(400, 403, 404, 413, 422, 429),
    },
  }),
  async (c) => {
    const { slug } = c.req.valid("param");
    const { format, file, inline } = c.req.valid("query");
    const lien = format === "package" ? await lienPaquetComplet(slug) : await lienTelechargement(slug, format, file, inline);
    if (!inline) {
      try {
        await compterEvenementDonnee(slug, "telechargement", { fichier: format === "package" ? null : (file ?? null), format, origine: "api" });
      } catch (erreur) {
        // Les statistiques ne doivent pas empêcher un téléchargement valide.
        console.error("Impossible d'incrémenter le compteur de téléchargements", c.get("requestId"), erreur);
      }
    }
    sansCache(c);
    return c.redirect(lien, 302);
  }
);

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/datasets/{slug}/3d/{file}/{version}/{tile}",
    tags: ["Données"],
    summary: "Tuile d'un modèle 3D (3D Tiles 1.1)",
    description:
      "Lecture d'un modèle 3D (fichier `3tz`) tuile par tuile, pour CesiumJS ou toute visionneuse 3D Tiles. Commencez par l'adresse `tileset` " +
      "donnée par la fiche (`ressources[].fichiers[].tileset`) : elle change quand le modèle change. Pour le modèle complet : `/download?format=3tz`.",
    request: {
      params: ParamsSlug.extend({
        file: NomFichier,
        version: z.string().regex(/^[0-9a-f]{16}$/),
        tile: z.string().regex(/^[A-Za-z0-9_-]{1,80}\.(json|glb)$/).openapi({ example: "tileset.json" }),
      }),
    },
    responses: {
      200: {
        description: "`tileset.json` ou une tuile glTF binaire",
        content: { "application/json": { schema: z.looseObject({}) }, "model/gltf-binary": { schema: z.string().openapi({ format: "binary" }) } },
      },
      ...reponsesErreur(400, 403, 404, 413, 429),
    },
  }),
  async (c) => {
    const { slug, file, version, tile } = c.req.valid("param");
    const accepteGzip = /\bgzip\b/.test(c.req.header("accept-encoding") ?? "");
    const { corps, gzip } = await lireTuile(await cleModele3D(slug, file, version), tile, accepteGzip);
    mettreEnCache(c, "tuile");
    c.header("Content-Type", tile.endsWith(".json") ? "application/json" : "model/gltf-binary");
    c.header("Vary", "Accept-Encoding");
    if (gzip) c.header("Content-Encoding", "gzip");
    return c.body(corps as Uint8Array<ArrayBuffer>) as never;
  }
);

routesPubliques.openapi(
  createRoute({
    method: "post",
    path: "/v1/datasets/{slug}/download-link",
    tags: ["Données"],
    summary: "Lien de téléchargement pour le site (JSON)",
    description:
      "Utilisée par le bouton « Télécharger » du site : renvoie le lien signé (10 minutes) en JSON au lieu de rediriger, " +
      "et enregistre un seul téléchargement daté, avec le compte du membre si `Authorization: Bearer <jeton de session>` est fourni. " +
      "Une conversion impossible répond 422 en `application/problem+json`. Un compte bloqué par un administrateur répond 403 `member_blocked`. " +
      `Au-delà de ${LIMITE_TELECHARGEMENTS_JOUR} téléchargements par jour (heure d'Alger) et par compte, 429 \`daily_download_limit\` (admins exemptés). ` +
      "Pour un script, préférez `/download`.",
    request: {
      params: ParamsSlug,
      query: z.object({
        format: z
          .enum([...FORMATS_SORTIE, ...FORMATS_NATIFS, "package"])
          .default("json")
          .openapi({ description: "`package` : paquet complet (zip de tous les fichiers d'origine, README.md, LICENCE.txt, datapackage.json) ; `file` est alors ignoré" }),
        file: NomFichier.optional(),
      }),
    },
    responses: {
      200: {
        description: "Lien signé du fichier",
        content: { "application/json": { schema: z.object({ url: z.url(), format: z.string(), fichier: z.string().nullable() }) } },
      },
      ...reponsesErreur(400, 403, 404, 413, 422, 429),
    },
  }),
  async (c) => {
    const { slug } = c.req.valid("param");
    const { format, file } = c.req.valid("query");
    const autorisation = c.req.header("authorization");
    const [utilisateurId, bloque, jour] = await Promise.all([
      membreFacultatif(autorisation),
      membreBloque(autorisation),
      telechargementsDuJour(autorisation),
    ]);
    if (bloque) {
      sansCache(c);
      throw new ErreurApi(403, "member_blocked", "Ce compte ne peut plus télécharger de données depuis le site.");
    }
    if (limiteDuJourAtteinte(jour)) {
      sansCache(c);
      throw new ErreurApi(
        429,
        "daily_download_limit",
        `Limite de ${LIMITE_TELECHARGEMENTS_JOUR} téléchargements par jour atteinte : reviens demain, ou utilise l'API publique pour de gros volumes.`,
        { limite: LIMITE_TELECHARGEMENTS_JOUR, fin: jour?.fin ?? null }
      );
    }
    const url = format === "package" ? await lienPaquetComplet(slug) : await lienTelechargement(slug, format, file);
    try {
      await compterEvenementDonnee(slug, "telechargement", { utilisateurId, fichier: format === "package" ? null : (file ?? null), format, origine: "site" });
    } catch (erreur) {
      // Les statistiques ne doivent pas empêcher un téléchargement valide.
      console.error("Impossible d'enregistrer le téléchargement", c.get("requestId"), erreur);
    }
    sansCache(c);
    return c.json({ url, format, fichier: format === "package" ? null : (file ?? null) }, 200);
  }
);

// ---------------------------------------------------------------- Référentiels

const Categorie = z
  .object({ slug: z.string(), nom: z.record(z.string(), z.string()), icone: z.string().nullable(), ordre: z.number() })
  .openapi("Categorie");

// ---------------------------------------------------------------- Aperçu sur les réseaux sociaux

const QueryLangue = z.object({
  lng: z.string().max(10).optional().openapi({ description: "fr, en ou ar (anglais par défaut)", example: "fr" }),
  v: z.string().max(60).optional().openapi({ description: "Version de l'image (date de mise à jour), pour les caches" }),
});

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/datasets/{slug}/share",
    tags: ["Données"],
    summary: "Page d'aperçu pour les réseaux sociaux",
    description:
      "Balises Open Graph et Twitter de la fiche (titre, description, image `preview.png`), puis renvoi vers la fiche. " +
      "Servie aux robots des réseaux sociaux à la place de https://data-dz.com/datasets/{slug}.",
    request: { params: ParamsSlug, query: QueryLangue },
    responses: { 200: { description: "Page HTML", content: { "text/html": { schema: z.string() } } }, ...reponsesErreur(404, 429) },
  }),
  async (c) => {
    const resultat = await chargerFicheInterne(c.req.valid("param").slug);
    mettreEnCache(c, "apercu");
    if (!resultat) return c.html(pageIntrouvable(), 404);
    return c.html(pagePartage(resultat.fiche as unknown as FicheApercu, langueApercu(c.req.valid("query").lng)), 200);
  }
);

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/datasets/{slug}/preview.png",
    tags: ["Données"],
    summary: "Image d'aperçu (1200 × 630)",
    description: "Logo data-dz, drapeau, catégorie, titre, source, chiffres et illustration de la donnée. En cas d'échec : redirection vers l'image générale du site.",
    request: { params: ParamsSlug, query: QueryLangue },
    responses: {
      200: { description: "Image PNG", content: { "image/png": { schema: z.string().openapi({ format: "binary" }) } } },
      302: { description: "Image générale du site" },
      ...reponsesErreur(404, 429),
    },
  }),
  async (c) => {
    const resultat = await chargerFicheInterne(c.req.valid("param").slug);
    if (!resultat) throw introuvable("Donnée");
    try {
      // Chargé à la demande : un module natif ou WebAssembly qui ne charge pas ne touche que l'image.
      const { imageApercu } = await import("../lib/image-apercu.js");
      const png = await imageApercu(resultat.fiche as unknown as FicheApercu, langueApercu(c.req.valid("query").lng));
      mettreEnCache(c, "apercu");
      return c.body(png as Uint8Array<ArrayBuffer>, 200, { "Content-Type": "image/png" });
    } catch (erreur) {
      // Mieux vaut l'image générale qu'un aperçu vide.
      const cause = erreur instanceof Error ? erreur.message : String(erreur);
      console.error(`apercu: image de « ${resultat.fiche.slug} » impossible, repli sur l'image du site : ${cause.replace(/\s+/g, " ").slice(0, 300)}`);
      // Jamais en cache : sur une adresse en `.png`, Cloudflare porte un cache court à 4 h dans les navigateurs.
      sansCache(c);
      return c.redirect(`${URL_SITE}/og-image.png`, 302);
    }
  }
);

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/datasets/{slug}/thumbnail.webp",
    tags: ["Données"],
    summary: "Vignette du visuel (720 × 300)",
    description:
      "Petite carte (points, formes ou wilayas colorées) ou petit graphique (courbe, barres) de la donnée, sans texte, " +
      "sur fond transparent : le site l'affiche au survol des cartes du catalogue. Calculée une fois par version du fichier. " +
      "404 `no_thumbnail` si la donnée n'a rien à dessiner.",
    request: { params: ParamsSlug, query: z.object({ v: QueryLangue.shape.v }) },
    responses: {
      200: { description: "Image WebP", content: { "image/webp": { schema: z.string().openapi({ format: "binary" }) } } },
      ...reponsesErreur(403, 404, 429),
    },
  }),
  async (c) => {
    // Chargé à la demande : sharp (module natif) ne touche que cette route s'il ne charge pas.
    const { vignetteDonnee } = await import("../lib/vignette-image.js");
    const webp = await vignetteDonnee(c.req.valid("param").slug);
    mettreEnCache(c, "apercu");
    return c.body(webp as Uint8Array<ArrayBuffer>, 200, { "Content-Type": "image/webp" });
  }
);

// ---------------------------------------------------------------- Chiffres par wilaya

const Comptes = z.record(z.string(), z.number().int()).openapi({ description: "Nombre par code de wilaya (01 à 69) ; une wilaya absente vaut 0" });
const PopulationWilaya = z.object({ valeur: z.number(), annee: z.number().int() }).nullable();
const RefWilaya = z
  .object({ code: z.string(), nom: z.object({ fr: z.string(), ar: z.string().nullable() }), population: PopulationWilaya })
  .openapi("Wilaya");
const DonneeParWilaya = z
  .object({
    slug: z.string(),
    titre: z.record(z.string(), z.string()),
    categorie_slug: z.string().nullable(),
    source: z.object({ slug: z.string(), nom: z.string() }).nullable(),
    fichier: z.string().openapi({ description: "Fichier(s) compté(s), séparés par des virgules" }),
    total: z.number().int().openapi({ description: "Enregistrements placés dans une wilaya" }),
    sans_wilaya: z.number().int().openapi({ description: "Lieux hors des 69 contours (en mer, coordonnées erronées)" }),
    comptes: Comptes,
  })
  .openapi("DonneeParWilaya");
const EnteteChiffres = {
  genere_le: z.string(),
  complet: z.boolean().openapi({ description: "Faux si le calcul n'a pas pu lire toutes les données à temps (réessayez dans une minute)" }),
  population_source: z.object({ slug: z.string(), annee: z.number().int().nullable() }).nullable(),
};

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/wilayas",
    tags: ["Référentiels"],
    summary: "Chiffres de toutes les données par wilaya",
    description:
      "Pour chaque donnée publiée qui recense des lieux (écoles, pharmacies, stations…), le nombre d'enregistrements dans chacune des 69 wilayas, " +
      "avec la dernière population estimée. Les lieux sont rattachés par leur code de wilaya, sinon par leurs coordonnées dans les contours GeoAlgeria. " +
      "Les données non redistribuables ne sont pas comptées.",
    responses: {
      ...json(z.object({ ...EnteteChiffres, wilayas: z.array(RefWilaya), donnees: z.array(DonneeParWilaya) }), "Chiffres par wilaya"),
      ...reponsesErreur(429, 503),
    },
  }),
  async (c) => {
    const chiffres = await chargerChiffresWilayas();
    mettreEnCache(c, chiffres.complet ? "agregat" : "partiel");
    return c.json(chiffres, 200);
  }
);

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/wilayas/{code}",
    tags: ["Référentiels"],
    summary: "Chiffres d'une wilaya",
    description: "Nombre d'enregistrements de chaque donnée dans la wilaya, son rang parmi les 69 (1 = la plus fournie) et le total national.",
    request: { params: z.object({ code: z.string().regex(/^\d{1,2}$/).openapi({ example: "16" }) }) },
    responses: {
      ...json(
        z.object({
          ...EnteteChiffres,
          wilaya: RefWilaya,
          rang_population: z.number().int().nullable(),
          donnees: z.array(
            z.object({
              slug: z.string(),
              titre: z.record(z.string(), z.string()),
              categorie_slug: z.string().nullable(),
              source: z.object({ slug: z.string(), nom: z.string() }).nullable(),
              nombre: z.number().int(),
              rang: z.number().int(),
              total_national: z.number().int(),
            })
          ),
        }),
        "Chiffres de la wilaya"
      ),
      ...reponsesErreur(400, 404, 429, 503),
    },
  }),
  async (c) => {
    const code = codeWilaya(c.req.valid("param").code);
    if (!code) throw introuvable("Wilaya");
    const { wilayas, donnees, ...entete } = await chargerChiffresWilayas();
    const wilaya = wilayas.find((w) => w.code === code)!;
    const populations = Object.fromEntries(wilayas.filter((w) => w.population).map((w) => [w.code, w.population!.valeur]));
    mettreEnCache(c, entete.complet ? "agregat" : "partiel");
    return c.json(
      {
        ...entete,
        wilaya,
        rang_population: wilaya.population ? rangDe(populations, code) : null,
        donnees: donnees
          .map((donnee) => ({
            slug: donnee.slug,
            titre: donnee.titre,
            categorie_slug: donnee.categorie_slug,
            source: donnee.source,
            nombre: donnee.comptes[code] ?? 0,
            rang: rangDe(donnee.comptes, code),
            total_national: donnee.total,
          }))
          .sort((a, b) => b.nombre - a.nombre),
      },
      200
    );
  }
);

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/categories",
    tags: ["Référentiels"],
    summary: "Catégories",
    responses: { ...json(z.object({ data: z.array(Categorie) }), "Catégories"), ...reponsesErreur(429) },
  }),
  async (c) => {
    mettreEnCache(c, "referentiel");
    return c.json({ data: (await listerCategories()) as z.infer<typeof Categorie>[] }, 200);
  }
);

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/licences",
    tags: ["Référentiels"],
    summary: "Licences",
    responses: { ...json(z.object({ data: z.array(z.record(z.string(), z.unknown())) }), "Licences"), ...reponsesErreur(429) },
  }),
  async (c) => {
    mettreEnCache(c, "referentiel");
    return c.json({ data: await listerLicences() }, 200);
  }
);

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/sources",
    tags: ["Référentiels"],
    summary: "Sources des données",
    responses: { ...json(z.object({ data: z.array(z.record(z.string(), z.unknown())) }), "Sources"), ...reponsesErreur(429) },
  }),
  async (c) => {
    mettreEnCache(c, "referentiel");
    return c.json({ data: await listerSources() }, 200);
  }
);

routesPubliques.openapi(
  createRoute({
    method: "get",
    path: "/v1/stats",
    tags: ["Référentiels"],
    summary: "Chiffres du catalogue",
    responses: {
      ...json(
        z.object({
          nb_donnees: z.number(),
          nb_categories: z.number(),
          total_lignes: z.number(),
          nb_membres: z.number(),
          nb_vues: z.number().openapi({ description: "Vues des fiches des données publiées, depuis le début du suivi" }),
          nb_telechargements: z
            .number()
            .openapi({ description: "Téléchargements des données publiées (site et API), depuis le début du suivi" }),
          nb_questions_djazai: z
            .number()
            .nullable()
            .openapi({ description: "Questions auxquelles DjazAI a répondu depuis décembre 2026 (avec ou sans IA) ; null si le compteur est indisponible" }),
          budget_djazai: z
            .object({ depense_usd: z.number(), plafond_usd: z.number() })
            .nullable()
            .openapi({ description: "Dépense de l'IA de DjazAI depuis le début du mois et plafond mensuel, en dollars ; null si le compteur est indisponible" }),
        }),
        "Statistiques"
      ),
      ...reponsesErreur(429),
    },
  }),
  async (c) => {
    mettreEnCache(c, "referentiel");
    const [statistiques, nb_questions_djazai, budget_djazai] = await Promise.all([chargerStatistiques(), questionsRepondues(), budgetPublic()]);
    return c.json({ ...statistiques, nb_questions_djazai, budget_djazai }, 200);
  }
);
