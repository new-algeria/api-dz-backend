import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { bodyLimit } from "hono/body-limit";
import {
  chargerDonneeAdmin,
  creerDonnee,
  creerSource,
  disponibiliteSlug,
  enregistrerDonnee,
  enregistrerIllustration,
  FORMATS_ENVOI,
  lienFichierAdmin,
  listerDonneesAdmin,
  listerSourcesAdmin,
  modifierDonnee,
  preparerEnvoi,
  publierVersion,
  renommerDonnee,
  retirerIllustration,
  STATUTS,
  supprimerDonnee,
  TAILLE_MAX_ILLUSTRATION,
} from "../lib/admin.js";
import { sansCache } from "../lib/cache-http.js";
import { lireConfig } from "../config.js";
import { envoyerParResend } from "../lib/email.js";
import { chargerChiffresHebdo, construireResumeHebdo, semaineEcoulee } from "../lib/resume-hebdo.js";
import { supabaseAdmin } from "../lib/supabase.js";
import { publierProposition, terminerProposition } from "../lib/propositions.js";
import { ErreurApi } from "../lib/erreurs.js";
import { cleModele3D, ficheApercu } from "../lib/fichiers.js";
import { lireTuile, NOM_TUILE, typeTuile } from "../lib/modele-3d.js";
import { chargerSynchro, DECLENCHEURS, enregistrerExecution, listerSynchros, modifierSynchro, STATUTS_EXECUTION } from "../lib/synchro.js";
import {
  classerTag,
  compterTag,
  deposerInventaire,
  enregistrerFlux,
  ETATS_TAG,
  FORMAT_CLE,
  FORMAT_VALEUR,
  listerFlux,
  listerTags,
  modifierFlux,
  supprimerFlux,
} from "../lib/osm-flux.js";
import { estLectureTuile, exigerAdmin } from "../middleware/admin.js";
import { limiteDebit } from "../middleware/limite-debit.js";
import { FicheDonnee, NomFichier, ParamsSlug, reponsesErreur, Slug } from "../schemas.js";
import type { EnvApp } from "../types.js";
import { crochetValidation } from "../validation.js";
import { creerLien, Echantillon, LienFichier, lireEchantillon, lirePage, PageLignes, ParamsEchantillon, ParamsLien, ParamsLignes } from "./lignes.js";

export const routesAdmin = new OpenAPIHono<EnvApp>({ defaultHook: crochetValidation });

routesAdmin.openAPIRegistry.registerComponent("securitySchemes", "jeton", {
  type: "http",
  scheme: "bearer",
  description:
    "Session Supabase d'un administrateur (ou d'un membre dont le rôle porte la permission : `synchro.gerer` pour `/v1/admin/sync`, sinon `donnees.gerer`), ou clé des scripts de synchronisation.",
});

const limiteAdmin = limiteDebit("admin");
const limiteTuiles = limiteDebit("tuiles");
routesAdmin.use(
  "/v1/admin/*",
  (c, next) => (estLectureTuile(c.req.path) ? limiteTuiles : limiteAdmin)(c, next),
  exigerAdmin,
  async (c, next) => {
    sansCache(c);
    await next();
  }
);
const limiteImage = bodyLimit({
  maxSize: TAILLE_MAX_ILLUSTRATION + 64 * 1024,
  onError: () => {
    throw new ErreurApi(413, "file_too_large", "Image trop lourde (2 Mo maximum).");
  },
});
const limiteJson = bodyLimit({
  maxSize: 512 * 1024,
  onError: () => {
    throw new ErreurApi(413, "payload_too_large", "Corps de requête trop volumineux.");
  },
});
routesAdmin.use("/v1/admin/*", (c, next) => (c.req.path.endsWith("/illustration") ? limiteImage(c, next) : limiteJson(c, next)));

const securite = [{ jeton: [] }];
const Donnee = z.record(z.string(), z.unknown()).openapi("DonneeAdmin");
const contenu = <T extends z.ZodType>(schema: T, description: string) => ({ description, content: { "application/json": { schema } } });
const ok = <T extends z.ZodType>(schema: T, description: string) => ({ 200: contenu(schema, description) });
const cree = <T extends z.ZodType>(schema: T, description: string) => ({ 201: contenu(schema, description) });

const Multilingue = z.object({
  fr: z.string().trim().min(1).max(300),
  en: z.string().trim().max(300).optional(),
  ar: z.string().trim().max(300).optional(),
});
const DescriptionMultilingue = z.object({
  fr: z.string().trim().max(5000).optional(),
  en: z.string().trim().max(5000).optional(),
  ar: z.string().trim().max(5000).optional(),
});
const UrlHttp = z.url({ protocol: /^https?$/ }).max(500);

const DatePrevue = z.iso
  .datetime({ offset: true })
  .refine((date) => Date.parse(date) > Date.now(), "La date de publication doit être dans le futur.")
  .openapi({ description: "Publication automatique à cette date (la donnée reste invisible jusque-là)", example: "2027-01-05T09:10:00+01:00" });

const ChampsDonnee = z.object({
  titre: Multilingue,
  description: DescriptionMultilingue.nullable().optional(),
  readme: z.string().max(100_000).nullable().optional(),
  categorie_slug: z.string().regex(/^[a-z0-9-]{1,60}$/).nullable().optional(),
  source_slug: z.string().regex(/^[a-z0-9-]{1,60}$/).optional().openapi({ example: "communaute" }),
  licence_code: z.string().max(60).nullable().optional(),
  licence_details: z.string().max(2000).nullable().optional(),
  url_source: UrlHttp.nullable().optional(),
  mots_cles: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  wilayas: z.array(z.string().regex(/^\d{2}$/)).max(69).optional(),
  frequence_maj: z.string().max(60).nullable().optional(),
  infos_source: z.record(z.string(), z.unknown()).nullable().optional(),
  statut: z.enum(STATUTS).optional(),
  mise_en_avant: z.boolean().optional().openapi({ description: "Présentée comme une nouveauté sur le site (vrai par défaut)" }),
  publication_prevue: DatePrevue.nullable().optional(),
});

// ---------------------------------------------------------------- Lecture

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/datasets",
    tags: ["Administration"],
    summary: "Toutes les données (tous statuts)",
    security: securite,
    request: { query: z.object({ q: z.string().trim().max(200).optional(), statut: z.enum(STATUTS).optional() }) },
    responses: { ...ok(z.object({ data: z.array(Donnee) }), "Liste"), ...reponsesErreur(401, 403, 429) },
  }),
  async (c) => {
    const { q, statut } = c.req.valid("query");
    return c.json({ data: await listerDonneesAdmin(q, statut) }, 200);
  }
);

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/datasets/{slug}",
    tags: ["Administration"],
    summary: "Une donnée (tous statuts)",
    security: securite,
    request: { params: ParamsSlug },
    responses: { ...ok(Donnee, "Donnée"), ...reponsesErreur(401, 403, 404) },
  }),
  async (c) => c.json(await chargerDonneeAdmin(c.req.valid("param").slug), 200)
);

// ---------------------------------------------------------------- Écriture

routesAdmin.openapi(
  createRoute({
    method: "post",
    path: "/v1/admin/datasets",
    tags: ["Administration"],
    summary: "Créer une donnée",
    description: "Créée en brouillon par défaut. Ajoutez ensuite ses fichiers (`/uploads` puis `/versions`) et son illustration.",
    security: securite,
    request: { body: { content: { "application/json": { schema: ChampsDonnee.extend({ slug: Slug }) } }, required: true } },
    responses: { ...cree(Donnee, "Donnée créée"), ...reponsesErreur(400, 401, 403, 409) },
  }),
  async (c) => {
    const { slug, ...champs } = c.req.valid("json");
    return c.json(await creerDonnee(slug, champs, c.get("acteur")), 201);
  }
);

routesAdmin.openapi(
  createRoute({
    method: "patch",
    path: "/v1/admin/datasets/{slug}",
    tags: ["Administration"],
    summary: "Modifier une donnée (dont masquer : `statut: archive` ou `brouillon`)",
    security: securite,
    request: { params: ParamsSlug, body: { content: { "application/json": { schema: ChampsDonnee.partial() } }, required: true } },
    responses: { ...ok(Donnee, "Donnée modifiée"), ...reponsesErreur(400, 401, 403, 404) },
  }),
  async (c) => {
    const { slug } = c.req.valid("param");
    const champs = c.req.valid("json");
    const publiee = champs.statut === "publie" && (await chargerDonneeAdmin(slug)).statut !== "publie";
    const donnee = await modifierDonnee(slug, champs);
    // Proposition programmée, puis publiée à la main avant l'heure : son auteur est prévenu maintenant.
    if (publiee) await terminerProposition(donnee);
    return c.json(donnee, 200);
  }
);

routesAdmin.openapi(
  createRoute({
    method: "put",
    path: "/v1/admin/datasets/{slug}",
    tags: ["Administration"],
    summary: "Créer ou mettre à jour (script de synchronisation)",
    description: "Idempotent. Une donnée nouvelle est publiée ; une donnée existante garde son statut et son illustration.",
    security: securite,
    request: { params: ParamsSlug, body: { content: { "application/json": { schema: ChampsDonnee } }, required: true } },
    responses: {
      ...ok(z.object({ donnee: Donnee, creee: z.boolean() }), "Donnée enregistrée"),
      ...reponsesErreur(400, 401, 403),
    },
  }),
  async (c) => c.json(await enregistrerDonnee(c.req.valid("param").slug, c.req.valid("json"), c.get("acteur")), 200)
);

routesAdmin.openapi(
  createRoute({
    method: "delete",
    path: "/v1/admin/datasets/{slug}",
    tags: ["Administration"],
    summary: "Supprimer définitivement une donnée",
    description: "Irréversible. Pour la retirer du site sans la perdre, préférez `PATCH` avec `statut: archive`.",
    security: securite,
    request: {
      params: ParamsSlug,
      query: z.object({ files: z.enum(["true", "false"]).default("true").transform((valeur) => valeur === "true") }),
    },
    responses: { 204: { description: "Supprimée" }, ...reponsesErreur(401, 403, 404, 409) },
  }),
  async (c) => {
    await supprimerDonnee(c.req.valid("param").slug, c.req.valid("query").files);
    return c.body(null, 204);
  }
);

// ---------------------------------------------------------------- Identifiant

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/slugs/{slug}",
    tags: ["Administration"],
    summary: "Un identifiant est-il libre ?",
    description: "`utilise_par` : la donnée qui le porte, ou qui l'a porté (`ancien_identifiant`, ses anciens liens y redirigent).",
    security: securite,
    request: { params: ParamsSlug },
    responses: {
      ...ok(
        z.object({ slug: z.string(), disponible: z.boolean(), utilise_par: z.string().nullable(), ancien_identifiant: z.boolean() }),
        "Disponibilité"
      ),
      ...reponsesErreur(400, 401, 403),
    },
  }),
  async (c) => c.json(await disponibiliteSlug(c.req.valid("param").slug), 200)
);

routesAdmin.openapi(
  createRoute({
    method: "post",
    path: "/v1/admin/datasets/{slug}/rename",
    tags: ["Administration"],
    summary: "Changer l'identifiant d'une donnée",
    description:
      "L'ancien identifiant est gardé (`anciens_slugs`) : la fiche, `/data`, `/sample` et `/download` y redirigent (307), et les liens des notifications sont réécrits. " +
      "409 `slug_taken` si l'identifiant est pris (ou est l'ancien identifiant d'une autre donnée), 409 `synchronized_source` pour une donnée synchronisée. " +
      "`redirection: false` tant que la migration 20261029000010 n'est pas appliquée.",
    security: securite,
    request: {
      params: ParamsSlug,
      body: {
        content: {
          "application/json": {
            schema: z.object({
              slug: Slug,
              illustration_actuelle: z
                .url({ protocol: /^https$/ })
                .max(500)
                .optional()
                .openapi({ description: "Image par défaut affichée par le site (pack `web-assets/`), gardée si aucune illustration n'est choisie." }),
            }),
          },
        },
        required: true,
      },
    },
    responses: { ...ok(z.object({ donnee: Donnee, redirection: z.boolean() }), "Donnée renommée"), ...reponsesErreur(400, 401, 403, 404, 409) },
  }),
  async (c) => {
    const { slug, illustration_actuelle } = c.req.valid("json");
    return c.json(await renommerDonnee(c.req.valid("param").slug, slug, illustration_actuelle), 200);
  }
);

// ---------------------------------------------------------------- Fichiers

routesAdmin.openapi(
  createRoute({
    method: "post",
    path: "/v1/admin/datasets/{slug}/uploads",
    tags: ["Administration"],
    summary: "Préparer l'envoi d'un fichier",
    description: "Renvoie une URL `PUT` signée (15 min) : envoyez le fichier directement à cette URL avec le `Content-Type` indiqué.",
    security: securite,
    request: {
      params: ParamsSlug,
      body: { content: { "application/json": { schema: z.object({ nom: NomFichier, format: z.enum(FORMATS_ENVOI) }) } }, required: true },
    },
    responses: {
      ...cree(
        z.object({ cle: z.string(), url: z.url(), methode: z.string(), content_type: z.string(), expire_dans: z.number() }),
        "URL d'envoi"
      ),
      ...reponsesErreur(400, 401, 403, 404),
    },
  }),
  async (c) => {
    const { nom, format } = c.req.valid("json");
    return c.json(await preparerEnvoi(c.req.valid("param").slug, nom, format), 201);
  }
);

routesAdmin.openapi(
  createRoute({
    method: "post",
    path: "/v1/admin/datasets/{slug}/versions",
    tags: ["Administration"],
    summary: "Publier une nouvelle version à partir des fichiers envoyés",
    description:
      "Chaque fichier est relu et son empreinte calculée ; le fichier principal est analysé pour le nombre de lignes ou d'événements, les colonnes et l'aperçu. " +
      "`source_slug` différent de la source de la donnée (ex. `openstreetmap` sur une donnée GeoAlgeria) : les fichiers envoyés remplacent " +
      "seulement ceux de cette source, les autres sont gardés ; ils ne sont pas principaux et portent `licence_code`.",
    security: securite,
    request: {
      params: ParamsSlug,
      body: {
        content: {
          "application/json": {
            schema: z.object({
              numero: z.string().regex(/^\d+\.\d+\.\d+$/).optional(),
              notes: z.string().max(2000).nullable().optional(),
              source_slug: z.string().regex(/^[a-z0-9-]{1,60}$/).optional().openapi({ example: "openstreetmap" }),
              licence_code: z.string().max(60).nullable().optional().openapi({ example: "ODbL-1.0" }),
              fichiers: z
                .array(z.object({ cle: z.string().max(300), nom: NomFichier, format: z.enum(FORMATS_ENVOI), principal: z.boolean().optional() }))
                .min(1)
                .max(30),
            }),
          },
        },
        required: true,
      },
    },
    responses: {
      ...cree(z.object({ numero: z.string(), nb_lignes: z.number().nullable(), colonnes: z.array(z.unknown()), fichiers: z.number() }), "Version publiée"),
      ...reponsesErreur(400, 401, 403, 404, 413, 422),
    },
  }),
  async (c) => c.json(await publierVersion(c.req.valid("param").slug, c.req.valid("json"), c.get("acteur")), 201)
);

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/datasets/{slug}/files/{file}",
    tags: ["Administration"],
    summary: "Fichier d'origine de la version courante (tous statuts)",
    description: "302 vers un lien signé (10 min). Sert aux scripts de synchronisation à relire leurs données avant de les compléter.",
    security: securite,
    request: {
      params: ParamsSlug.extend({ file: NomFichier.openapi({ param: { name: "file", in: "path" } }) }),
      query: z.object({ format: z.enum(FORMATS_ENVOI).optional() }),
    },
    responses: { 302: { description: "Redirection vers le fichier" }, ...reponsesErreur(401, 403, 404) },
  }),
  async (c) => {
    const { slug, file } = c.req.valid("param");
    return c.redirect(await lienFichierAdmin(slug, file, c.req.valid("query").format), 302);
  }
);

// ---------------------------------------------------------------- Aperçu d'une donnée non publiée
// Mêmes chemins et mêmes réponses que `/v1/datasets/{slug}/…`, pour que l'aperçu soit la fiche publique elle-même.

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/datasets/{slug}/preview",
    tags: ["Administration"],
    summary: "Fiche telle qu'elle sera publiée (tous statuts)",
    description: "Même réponse que `/v1/datasets/{slug}`, avec le statut et des adresses de lecture privées (liens signés d'une heure, tuiles 3D par la session).",
    security: securite,
    request: { params: ParamsSlug },
    responses: { ...ok(FicheDonnee.extend({ statut: z.enum(STATUTS) }), "Fiche"), ...reponsesErreur(401, 403, 404) },
  }),
  async (c) => c.json((await ficheApercu(c.req.valid("param").slug)) as never, 200)
);

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/datasets/{slug}/data",
    tags: ["Administration"],
    summary: "Lignes d'un fichier (tous statuts)",
    security: securite,
    request: { params: ParamsSlug, query: ParamsLignes },
    responses: { ...ok(PageLignes, "Enregistrements"), ...reponsesErreur(400, 401, 403, 404, 413, 422) },
  }),
  async (c) => c.json(await lirePage(c.req.valid("param").slug, c.req.valid("query"), true), 200)
);

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/datasets/{slug}/sample",
    tags: ["Administration"],
    summary: "Échantillon d'enregistrements (tous statuts)",
    security: securite,
    request: { params: ParamsSlug, query: ParamsEchantillon },
    responses: { ...ok(Echantillon, "Échantillon"), ...reponsesErreur(400, 401, 403, 404, 422) },
  }),
  async (c) => c.json(await lireEchantillon(c.req.valid("param").slug, c.req.valid("query"), true), 200)
);

routesAdmin.openapi(
  createRoute({
    method: "post",
    path: "/v1/admin/datasets/{slug}/download-link",
    tags: ["Administration"],
    summary: "Lien de téléchargement (tous statuts)",
    description: "Comme `/v1/datasets/{slug}/download-link`, sans rien compter dans les statistiques.",
    security: securite,
    request: { params: ParamsSlug, query: ParamsLien },
    responses: { ...ok(LienFichier, "Lien signé"), ...reponsesErreur(400, 401, 403, 404, 413, 422) },
  }),
  async (c) => c.json(await creerLien(c.req.valid("param").slug, c.req.valid("query"), true), 200)
);

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/datasets/{slug}/3d/{file}/{version}/{tile}",
    tags: ["Administration"],
    summary: "Tuile d'un modèle 3D privé",
    description: "Lecture authentifiée tuile par tuile d'un modèle 3TZ utilisé dans l'aperçu d'une donnée non publiée.",
    security: securite,
    request: {
      params: ParamsSlug.extend({
        file: NomFichier.openapi({ param: { name: "file", in: "path" } }),
        version: z.string().regex(/^[0-9a-f]{16}$/),
        tile: z.string().regex(NOM_TUILE),
      }),
    },
    responses: {
      200: {
        description: "tileset.json, tuile glTF binaire ou morceau du sol",
        content: { "application/json": { schema: z.looseObject({}) }, "model/gltf-binary": { schema: z.string().openapi({ format: "binary" }) }, "image/webp": { schema: z.string().openapi({ format: "binary" }) } },
      },
      ...reponsesErreur(401, 403, 404, 413),
    },
  }),
  async (c) => {
    const { slug, file, version, tile } = c.req.valid("param");
    const accepteGzip = /\bgzip\b/.test(c.req.header("accept-encoding") ?? "");
    const { corps, gzip } = await lireTuile(await cleModele3D(slug, file, version, true), tile, accepteGzip);
    c.header("Content-Type", typeTuile(tile));
    c.header("Vary", "Accept-Encoding");
    if (gzip) c.header("Content-Encoding", "gzip");
    return c.body(corps as Uint8Array<ArrayBuffer>) as never;
  }
);

// ---------------------------------------------------------------- Illustration

routesAdmin.openapi(
  createRoute({
    method: "post",
    path: "/v1/admin/datasets/{slug}/illustration",
    tags: ["Administration"],
    summary: "Remplacer l'illustration",
    description: "Champ `image` (multipart) : PNG, JPEG ou WebP, 2 Mo maximum. Idéalement 1200 × 720 en WebP.",
    security: securite,
    request: {
      params: ParamsSlug,
      body: { content: { "multipart/form-data": { schema: z.object({ image: z.any().openapi({ type: "string", format: "binary" }) }) } }, required: true },
    },
    responses: { ...ok(z.object({ illustration_url: z.url() }), "Illustration enregistrée"), ...reponsesErreur(400, 401, 403, 404, 413) },
  }),
  async (c) => {
    const image = (await c.req.formData()).get("image");
    if (!(image instanceof File)) throw new ErreurApi(400, "invalid_image", "Champ `image` manquant.");
    return c.json(await enregistrerIllustration(c.req.valid("param").slug, new Uint8Array(await image.arrayBuffer())), 200);
  }
);

routesAdmin.openapi(
  createRoute({
    method: "delete",
    path: "/v1/admin/datasets/{slug}/illustration",
    tags: ["Administration"],
    summary: "Retirer l'illustration (retour à l'image par défaut)",
    security: securite,
    request: { params: ParamsSlug },
    responses: { 204: { description: "Retirée" }, ...reponsesErreur(401, 403, 404) },
  }),
  async (c) => {
    await retirerIllustration(c.req.valid("param").slug);
    return c.body(null, 204);
  }
);

// ---------------------------------------------------------------- Sources

const SourceAdmin = z.record(z.string(), z.unknown()).openapi("SourceAdmin");

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/sources",
    tags: ["Administration"],
    summary: "Toutes les sources (sans cache)",
    security: securite,
    responses: { ...ok(z.object({ data: z.array(SourceAdmin) }), "Sources"), ...reponsesErreur(401, 403) },
  }),
  async (c) => c.json({ data: await listerSourcesAdmin() }, 200)
);

routesAdmin.openapi(
  createRoute({
    method: "post",
    path: "/v1/admin/sources",
    tags: ["Administration"],
    summary: "Créer une source",
    description:
      "Slug tiré du nom. Le type est celui de la source « communauté ». 409 `source_exists` (avec `details.slug`) si une source porte déjà ce nom (casse et accents ignorés).",
    security: securite,
    request: {
      body: {
        content: {
          "application/json": {
            schema: z.object({
              nom: z.string().trim().min(2).max(200),
              url: UrlHttp.nullable().optional(),
              description: z.string().trim().max(1000).nullable().optional(),
            }),
          },
        },
        required: true,
      },
    },
    responses: { ...cree(SourceAdmin, "Source créée"), ...reponsesErreur(400, 401, 403, 409) },
  }),
  async (c) => c.json(await creerSource(c.req.valid("json")), 201)
);

// ---------------------------------------------------------------- Synchronisations

const Synchro = z.record(z.string(), z.unknown()).openapi("Synchronisation");
const ParamsCode = z.object({ code: z.string().regex(/^[a-z0-9-]{2,40}$/).openapi({ param: { name: "code", in: "path" }, example: "openstreetmap" }) });

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/sync",
    tags: ["Synchronisations"],
    summary: "Synchronisations (OpenStreetMap, GeoAlgeria…) : réglages, échéance, dernières exécutions",
    security: securite,
    responses: { ...ok(z.object({ data: z.array(Synchro) }), "Synchronisations"), ...reponsesErreur(401, 403, 503) },
  }),
  async (c) => c.json({ data: await listerSynchros() }, 200)
);

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/sync/{code}",
    tags: ["Synchronisations"],
    summary: "Une synchronisation",
    description: "`a_faire` : la GitHub Action doit-elle travailler aujourd'hui (active, et échéance atteinte ou « forcer »).",
    security: securite,
    request: { params: ParamsCode },
    responses: { ...ok(Synchro, "Synchronisation"), ...reponsesErreur(401, 403, 404, 503) },
  }),
  async (c) => c.json(await chargerSynchro(c.req.valid("param").code), 200)
);

routesAdmin.openapi(
  createRoute({
    method: "patch",
    path: "/v1/admin/sync/{code}",
    tags: ["Synchronisations"],
    summary: "Régler une synchronisation (active, intervalle en jours, forcer au prochain passage)",
    security: securite,
    request: {
      params: ParamsCode,
      body: {
        content: {
          "application/json": {
            schema: z.object({
              actif: z.boolean().optional(),
              intervalle_jours: z.number().int().min(1).max(365).optional(),
              forcer: z.boolean().optional(),
            }),
          },
        },
        required: true,
      },
    },
    responses: { ...ok(Synchro, "Synchronisation modifiée"), ...reponsesErreur(400, 401, 403, 404, 503) },
  }),
  async (c) => c.json(await modifierSynchro(c.req.valid("param").code, c.req.valid("json")), 200)
);

routesAdmin.openapi(
  createRoute({
    method: "post",
    path: "/v1/admin/sync/{code}/runs",
    tags: ["Synchronisations"],
    summary: "Rapport d'une exécution (scripts de synchronisation)",
    description: "Réussie ou partielle : devient la dernière exécution et remet « forcer » à faux. Échec ou essai : l'échéance ne bouge pas.",
    security: securite,
    request: {
      params: ParamsCode,
      body: {
        content: {
          "application/json": {
            schema: z.object({
              statut: z.enum(STATUTS_EXECUTION),
              declencheur: z.enum(DECLENCHEURS).optional(),
              debut: z.iso.datetime({ offset: true }).optional(),
              fin: z.iso.datetime({ offset: true }).optional(),
              resume: z.string().max(2000).nullable().optional(),
              rapport: z.record(z.string(), z.unknown()).optional(),
            }),
          },
        },
        required: true,
      },
    },
    responses: { ...cree(z.object({ id: z.string() }), "Exécution enregistrée"), ...reponsesErreur(400, 401, 403, 404, 503) },
  }),
  async (c) => c.json(await enregistrerExecution(c.req.valid("param").code, c.req.valid("json")), 201)
);

// ---------------------------------------------------------------- Tags OpenStreetMap (flux et inventaire)

const CleOsm = z.string().regex(FORMAT_CLE).openapi({ example: "amenity" });
const ValeurOsm = z.string().max(80).regex(FORMAT_VALEUR).openapi({ example: "cafe" });
const FluxOsm = z.record(z.string(), z.unknown()).openapi("FluxOsm");
const ParamsFlux = z.object({ flux: z.string().regex(/^[a-z0-9-]{2,40}$/).openapi({ param: { name: "flux", in: "path" }, example: "pharmacies" }) });

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/sync/openstreetmap/flux",
    tags: ["Synchronisations"],
    summary: "Flux OpenStreetMap : quels tags vont dans quel fichier de quelle donnée",
    description: "Lu par le robot à chaque passage (il n'extrait que les flux actifs). Le premier flux (`ordre`) d'une donnée OpenStreetMap en est le fichier principal.",
    security: securite,
    responses: { ...ok(z.object({ data: z.array(FluxOsm) }), "Flux"), ...reponsesErreur(401, 403, 503) },
  }),
  async (c) => c.json({ data: await listerFlux() }, 200)
);

routesAdmin.openapi(
  createRoute({
    method: "put",
    path: "/v1/admin/sync/openstreetmap/flux/{flux}",
    tags: ["Synchronisations"],
    summary: "Créer ou remplacer un flux OpenStreetMap",
    description: "Le robot l'extrait au passage suivant. La donnée cible doit exister. 400 `unknown_dataset`, 409 `conflict` (nom de fichier déjà pris dans la donnée).",
    security: securite,
    request: {
      params: ParamsFlux,
      body: {
        content: {
          "application/json": {
            schema: z.object({
              dataset_slug: Slug,
              fichier: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
              cle: CleOsm,
              valeurs: z.array(ValeurOsm).min(1).max(20),
              exige: z.record(CleOsm, z.array(ValeurOsm).min(1).max(20)).optional(),
              rayon_m: z.number().int().min(10).max(20000).nullable().optional(),
              actif: z.boolean().optional(),
              ordre: z.number().int().min(0).max(100000).optional(),
            }),
          },
        },
        required: true,
      },
    },
    responses: { ...ok(FluxOsm, "Flux enregistré"), ...reponsesErreur(400, 401, 403, 409, 503) },
  }),
  async (c) => c.json(await enregistrerFlux(c.req.valid("param").flux, c.req.valid("json")), 200)
);

routesAdmin.openapi(
  createRoute({
    method: "patch",
    path: "/v1/admin/sync/openstreetmap/flux/{flux}",
    tags: ["Synchronisations"],
    summary: "Activer, désactiver ou régler un flux OpenStreetMap",
    security: securite,
    request: {
      params: ParamsFlux,
      body: {
        content: {
          "application/json": {
            schema: z.object({
              actif: z.boolean().optional(),
              rayon_m: z.number().int().min(10).max(20000).nullable().optional(),
              ordre: z.number().int().min(0).max(100000).optional(),
            }),
          },
        },
        required: true,
      },
    },
    responses: { ...ok(FluxOsm, "Flux modifié"), ...reponsesErreur(400, 401, 403, 404, 503) },
  }),
  async (c) => c.json(await modifierFlux(c.req.valid("param").flux, c.req.valid("json")), 200)
);

routesAdmin.openapi(
  createRoute({
    method: "delete",
    path: "/v1/admin/sync/openstreetmap/flux/{flux}",
    tags: ["Synchronisations"],
    summary: "Retirer un flux OpenStreetMap",
    description: "Le robot ne l'extrait plus ; le fichier déjà publié reste en ligne.",
    security: securite,
    request: { params: ParamsFlux },
    responses: { 204: { description: "Flux retiré" }, ...reponsesErreur(401, 403, 404, 503) },
  }),
  async (c) => {
    await supprimerFlux(c.req.valid("param").flux);
    return c.body(null, 204);
  }
);

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/sync/openstreetmap/tags",
    tags: ["Synchronisations"],
    summary: "Inventaire des tags OpenStreetMap de l'Algérie (au moins 30 objets)",
    description: "`etat` : nouveau (apparu depuis le passage précédent), a_etudier ou ecarte. `flux` : code du flux qui l'extrait déjà, sinon null.",
    security: securite,
    responses: {
      ...ok(z.object({ data: z.array(z.record(z.string(), z.unknown())), inventaire_du: z.string().nullable() }), "Inventaire"),
      ...reponsesErreur(401, 403, 503),
    },
  }),
  async (c) => c.json(await listerTags(), 200)
);

routesAdmin.openapi(
  createRoute({
    method: "patch",
    path: "/v1/admin/sync/openstreetmap/tags",
    tags: ["Synchronisations"],
    summary: "Classer un tag de l'inventaire (à étudier, écarté)",
    security: securite,
    request: {
      body: { content: { "application/json": { schema: z.object({ cle: CleOsm, valeur: z.string().min(1).max(200), etat: z.enum(ETATS_TAG) }) } }, required: true },
    },
    responses: { 204: { description: "Tag classé" }, ...reponsesErreur(400, 401, 403, 404, 503) },
  }),
  async (c) => {
    const { cle, valeur, etat } = c.req.valid("json");
    await classerTag(cle, valeur, etat);
    return c.body(null, 204);
  }
);

routesAdmin.openapi(
  createRoute({
    method: "post",
    path: "/v1/admin/sync/openstreetmap/tags",
    tags: ["Synchronisations"],
    summary: "Déposer l'inventaire des tags (robot de synchronisation)",
    description: "Met à jour les comptages, ajoute les tags apparus (« nouveau ») et le nombre d'objets de chaque flux. Renvoie les tags apparus.",
    security: securite,
    request: {
      body: {
        content: {
          "application/json": {
            schema: z.object({
              tags: z.array(z.object({ cle: z.string().min(1).max(100), valeur: z.string().min(1).max(200), nb: z.number().int().min(0) })).max(20000),
              flux: z.array(z.object({ code: z.string().max(40), nb: z.number().int().min(0) })).max(1000).default([]),
            }),
          },
        },
        required: true,
      },
    },
    responses: { ...ok(z.object({ nouveaux: z.array(z.object({ cle: z.string(), valeur: z.string(), nb: z.number() })) }), "Inventaire enregistré"), ...reponsesErreur(400, 401, 403, 413, 503) },
  }),
  async (c) => {
    const { tags, flux } = c.req.valid("json");
    return c.json(await deposerInventaire(tags, flux), 200);
  }
);

routesAdmin.openapi(
  createRoute({
    method: "get",
    path: "/v1/admin/sync/openstreetmap/count",
    tags: ["Synchronisations"],
    summary: "Tester un tag : nombre d'objets en Algérie",
    description: "Depuis l'inventaire du dernier passage s'il connaît ces valeurs, sinon une requête Overpass `out count`. 502 `overpass_unavailable` si Overpass ne répond pas.",
    security: securite,
    request: { query: z.object({ cle: CleOsm, valeurs: z.string().min(1).max(500) }) },
    responses: {
      ...ok(z.object({ nb: z.number(), source: z.enum(["inventaire", "overpass"]), date: z.string().nullable() }), "Comptage"),
      ...reponsesErreur(400, 401, 403, 502, 503),
    },
  }),
  async (c) => {
    const { cle, valeurs } = c.req.valid("query");
    const liste = [...new Set(valeurs.split(",").map((valeur) => valeur.trim()).filter(Boolean))];
    if (liste.length === 0 || liste.length > 20 || !liste.every((valeur) => FORMAT_VALEUR.test(valeur) && valeur.length <= 80)) {
      throw new ErreurApi(400, "invalid_parameter", "Valeurs invalides : lettres, chiffres, « _ : . + - », séparées par des virgules.");
    }
    return c.json(await compterTag(cle, liste), 200);
  }
);

// ---------------------------------------------------------------- Propositions

routesAdmin.openapi(
  createRoute({
    method: "post",
    path: "/v1/admin/submissions/{id}/publish",
    tags: ["Administration"],
    summary: "Mettre en ligne une proposition acceptée",
    description:
      "Nouvelle donnée : créée avec le contenu de la proposition et la source `source_slug` (par défaut « communauté »), puis publiée. Mise à jour : nouvelle version de la donnée visée. " +
      "Les fichiers CSV, JSON et GeoJSON sont copiés tels quels, un Excel devient un CSV (première feuille) ; les autres formats sont ignorés et listés. " +
      "La proposition passe ensuite en « publiée » et son auteur est notifié. Avec `publication_prevue` (nouvelle donnée), tout est préparé mais la donnée reste invisible et la proposition « acceptée » jusqu'à cette date. Session d'un administrateur uniquement.",
    security: securite,
    request: {
      params: z.object({ id: z.uuid().openapi({ param: { name: "id", in: "path" } }) }),
      body: {
        content: {
          "application/json": {
            schema: z.object({
              slug: Slug.optional(),
              source_slug: z.string().regex(/^[a-z0-9-]{1,60}$/).optional(),
              mise_en_avant: z.boolean().optional(),
              publication_prevue: DatePrevue.optional(),
            }),
          },
        },
        required: false,
      },
    },
    responses: {
      ...ok(
        z.object({
          slug: z.string(),
          creee: z.boolean(),
          version: z.object({ numero: z.string(), nb_lignes: z.number().nullable(), colonnes: z.array(z.unknown()), fichiers: z.number() }),
          fichiers_ignores: z.array(z.string()),
          publication_prevue: z.string().nullable(),
        }),
        "Proposition en ligne, ou programmée"
      ),
      ...reponsesErreur(400, 401, 403, 404, 409, 422),
    },
  }),
  async (c) => {
    const corps = c.req.header("content-type")?.includes("application/json") ? c.req.valid("json") : {};
    return c.json(await publierProposition(c.req.valid("param").id, c.get("acteur"), corps), 200);
  }
);

routesAdmin.openapi(
  createRoute({
    method: "post",
    path: "/v1/admin/weekly-summary",
    tags: ["Administration"],
    summary: "Envoyer le résumé de la semaine écoulée",
    description:
      "Calcule la semaine écoulée (lundi → lundi, heure d'Alger) comparée à la précédente : vues, téléchargements, inscrits, données les plus téléchargées et en hausse, recherches sans résultat. " +
      "Envoie l'email à l'équipe (EMAIL_ADMIN), une seule fois par semaine (clé d'idempotence). `dry_run: true` renvoie le texte sans rien envoyer. " +
      "Clé des scripts (`CLE_SYNCHRO`, GitHub Action du lundi) ou session d'un administrateur.",
    security: securite,
    request: {
      body: { content: { "application/json": { schema: z.object({ dry_run: z.boolean().optional() }) } }, required: false },
    },
    responses: {
      ...ok(z.object({ sent: z.boolean(), subject: z.string(), text: z.string().optional(), reason: z.enum(["unconfigured"]).optional() }), "Résumé"),
      ...reponsesErreur(401, 403, 502, 503),
    },
  }),
  async (c) => {
    const acteur = c.get("acteur");
    if (acteur.type === "admin" && !acteur.admin) throw new ErreurApi(403, "forbidden", "Réservé aux administrateurs.");
    const corps = c.req.header("content-type")?.includes("application/json") ? c.req.valid("json") : {};
    const config = lireConfig();
    if (!config.SUPABASE_SECRET_KEY) throw new ErreurApi(503, "unconfigured", "Clé Supabase secrète absente.");

    const semaine = semaineEcoulee();
    let email;
    try {
      email = construireResumeHebdo(await chargerChiffresHebdo(supabaseAdmin(), semaine));
    } catch (erreur) {
      const code = (erreur as { code?: string }).code;
      // Fonction absente (migration 20261207000046 non appliquée) ou refus du service_role.
      if (code === "PGRST202" || code === "42883" || code === "42501") throw new ErreurApi(503, "schema_outdated", "Appliquez la migration 20261207000046 de data-dz.");
      throw erreur;
    }
    if (corps.dry_run) return c.json({ sent: false, subject: email.sujet, text: email.texte }, 200);
    if (!config.RESEND_API_KEY) return c.json({ sent: false, subject: email.sujet, reason: "unconfigured" as const }, 200);
    await envoyerParResend(config.RESEND_API_KEY, config.EMAIL_EXPEDITEUR, config.EMAIL_ADMIN, email, `resume-hebdo-${semaine.debut.toISOString().slice(0, 10)}`);
    return c.json({ sent: true, subject: email.sujet }, 200);
  }
);
