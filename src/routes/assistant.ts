import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { bodyLimit } from "hono/body-limit";
import { lireConfig } from "../config.js";
import { URL_SITE, urlApiDonnee } from "../lib/catalogue.js";
import { accesApi, type DonneeDjazAI } from "../lib/djazai/acces.js";
import { depenseDuMois, reserverBudget, RESERVE_PAR_QUESTION, solderBudget, type ModeReponse } from "../lib/djazai/budget.js";
import { repondreSansModele, titreDonnee, type ReponseDirecte } from "../lib/djazai/chiffres.js";
import { demanderAuModele, type MessageHistorique } from "../lib/djazai/conversation.js";
import { appelerFournisseur, coutDe, reglagesFournisseur } from "../lib/djazai/fournisseur.js";
import { langueDe, type LangueDjazAI } from "../lib/djazai/langue.js";
import { cleMemoire, estMemorisable, garderEnMemoire, lireMemoire } from "../lib/djazai/memoire.js";
import { ErreurApi } from "../lib/erreurs.js";
import { authentifierDjazAI, obtenirQuotaDjazAI } from "../lib/djazai-quota.js";
import { limiteDebit } from "../middleware/limite-debit.js";
import { Probleme, reponsesErreur } from "../schemas.js";
import type { EnvApp } from "../types.js";
import { crochetValidation } from "../validation.js";

export const routesAssistant = new OpenAPIHono<EnvApp>({ defaultHook: crochetValidation });

const Question = z.object({
  question: z.string().trim().min(1).max(1200).openapi({ example: "Combien de pharmacies à Oran ?" }),
  history: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    // Une réponse longue est coupée, jamais refusée : elle ne sert qu'à suivre le fil.
    content: z.string().trim().min(1).max(20000).transform((texte) => texte.slice(0, 1200)),
  })).max(8).optional(),
  dataset_slugs: z.array(z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120)).max(4).optional(),
}).openapi("QuestionDjazAI");

const SourceDjazAI = z.object({
  id: z.string(),
  titre: z.string(),
  url: z.url(),
  image_url: z.url().nullable(),
  illustration_url: z.string().nullable(),
  formats: z.array(z.string()),
  source_nom: z.string().nullable(),
  source_url: z.url().nullable(),
  mis_a_jour_le: z.string().nullable(),
  version: z.string().nullable(),
  licence_code: z.string().nullable(),
  licence_url: z.url().nullable(),
}).openapi("SourceDjazAI");

const ImageDjazAI = z.object({
  id: z.string(),
  titre: z.string(),
  illustration_url: z.string().nullable().openapi({ description: "Illustration choisie pour la donnée ; null = image par défaut du site" }),
}).openapi("ImageDjazAI");

const QuotaDjazAI = z.object({
  is_admin: z.boolean(),
  daily_limit: z.number().nullable(),
  remaining: z.number().nullable(),
  resets_at: z.string().nullable(),
  budget: z.object({ depense_usd: z.number(), plafond_usd: z.number() }).nullable().optional().openapi({ description: "Dépense du mois, pour l'équipe seulement" }),
}).openapi("QuotaDjazAI");

const ReponseDjazAI = z.object({
  answer_markdown: z.string(),
  sources: z.array(SourceDjazAI),
  images: z.array(ImageDjazAI).openapi({ description: "Données à montrer en image sous la réponse (0 à 3)" }),
  zone: z.string().nullable().openapi({ description: "Code de la wilaya citée : la carte de la fiche s'ouvre dessus (`?zone=`)" }),
  mode: z.enum(["directe", "memoire", "modele"]).openapi({ description: "Réponse calculée sans IA, reprise d'une question déjà posée, ou rédigée par le modèle" }),
  cout_usd: z.number().nullable().openapi({ description: "Coût de la réponse, pour l'équipe seulement" }),
  quota: QuotaDjazAI.nullable().openapi({ description: "Questions restantes du compte ; null sans compte" }),
}).openapi("ReponseDjazAI");

const limiteCorps = bodyLimit({
  maxSize: 80 * 1024,
  onError: () => {
    throw new ErreurApi(413, "payload_too_large", "La question est trop volumineuse.");
  },
});

routesAssistant.use("/v1/assistant/query", limiteDebit("assistant"), limiteCorps);
routesAssistant.use("/v1/assistant/quota", limiteDebit("assistant"));

function urlHttp(valeur: unknown): string | null {
  if (typeof valeur !== "string") return null;
  try {
    const url = new URL(valeur);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function echapperLienMarkdown(texte: string): string {
  return texte.replaceAll("\\", "\\\\").replaceAll("[", "\\[").replaceAll("]", "\\]");
}

type Quota = z.infer<typeof QuotaDjazAI>;

/** Membre connecté, ou `null` pour un visiteur (aucun jeton envoyé). */
type Membre = { user_id: string; is_admin: boolean } | null;

/** Quota du membre ; l'équipe voit aussi la dépense du mois. */
async function quotaDe(membre: { user_id: string; is_admin: boolean }, consommer: boolean): Promise<Quota> {
  const quota = await obtenirQuotaDjazAI(membre.user_id, membre.is_admin, consommer);
  if (!membre.is_admin) return quota;
  const depense = await depenseDuMois();
  return { ...quota, budget: depense === null ? null : { depense_usd: depense, plafond_usd: lireConfig().DJAZAI_BUDGET_MENSUEL } };
}

/** `[[slug]]` devient un lien vers la fiche, `[[catalogue]]` vers le catalogue ; un marqueur inconnu disparaît. */
function lierCitations(markdown: string, catalogue: Map<string, DonneeDjazAI>, langue: LangueDjazAI, zone: string | null): string {
  return markdown
    .replace(/\[\[([a-z0-9-]+)\]\]/g, (_marqueur, slug: string) => {
      if (slug === "catalogue") return `[data-dz.com](${URL_SITE}/#catalog)`;
      const donnee = catalogue.get(slug);
      return donnee ? `[${echapperLienMarkdown(titreDonnee(donnee, langue))}](${URL_SITE}/datasets/${slug}${zone ? `?zone=${zone}` : ""})` : "";
    })
    .replace(/\[\[[^\]]*\]\]/g, "");
}

async function mettreEnForme(reponse: ReponseDirecte, langue: LangueDjazAI) {
  const [donnees, licences] = await Promise.all([accesApi.catalogue(), accesApi.licences().catch(() => new Map<string, string | null>())]);
  const catalogue = new Map(donnees.map((donnee) => [donnee.slug, donnee]));
  const choisir = (slugs: string[]) => slugs.flatMap((slug) => catalogue.get(slug) ?? []);
  return {
    answer_markdown: lierCitations(reponse.markdown, catalogue, langue, reponse.zone) || "Je n’ai pas pu formuler une réponse fiable à partir des sources disponibles.",
    zone: reponse.zone,
    images: choisir(reponse.images).map((donnee) => ({ id: donnee.slug, titre: titreDonnee(donnee, langue), illustration_url: donnee.illustration_url })),
    sources: choisir(reponse.slugs).map((donnee) => ({
      id: donnee.slug,
      titre: titreDonnee(donnee, langue),
      url: `${URL_SITE}/datasets/${donnee.slug}`,
      image_url: donnee.diffusion_restreinte ? null : `${urlApiDonnee(donnee.slug)}/preview.png?lng=${langue}&v=${encodeURIComponent(donnee.version?.numero ?? "")}`,
      illustration_url: donnee.illustration_url,
      formats: [...new Set(donnee.ressources.flatMap((ressource) => ressource.fichiers.map((fichier) => fichier.format.toUpperCase())))],
      source_nom: donnee.source?.nom ?? null,
      source_url: urlHttp(donnee.source?.url),
      mis_a_jour_le: donnee.mis_a_jour_le,
      version: donnee.version?.numero ?? null,
      licence_code: donnee.licence_code,
      licence_url: urlHttp(donnee.licence_code ? licences.get(donnee.licence_code) : null),
    })),
  };
}

/**
 * Du moins cher au plus cher : calcul direct, mémoire commune, puis modèle. Les deux premiers sont gratuits et ne
 * consomment pas de question ; ils marchent donc encore quand le budget du mois est épuisé.
 * Un visiteur n'a droit qu'au calcul direct : rien de ce qu'il écrit ne part chez le fournisseur d'IA.
 */
async function repondre(membre: Membre, question: string, historique: MessageHistorique[], slugsPrecedents: string[]) {
  const config = lireConfig();
  const langue = langueDe(question);
  const terminer = async (reponse: ReponseDirecte, mode: ModeReponse, cout: number, quota?: Quota) => ({
    ...(await mettreEnForme(reponse, langue)),
    mode,
    cout_usd: membre?.is_admin ? Number(cout.toFixed(5)) : null,
    quota: quota ?? (membre ? await quotaDe(membre, false) : null),
  });

  const precedente = historique.filter((message) => message.role === "user").at(-1)?.content;
  const directe = await repondreSansModele(question, precedente, accesApi).catch((erreur) => {
    console.error("DjazAI : réponse directe impossible", erreur);
    return null;
  });
  if (directe) {
    await solderBudget(null, 0, "directe");
    return terminer(directe, "directe", 0);
  }
  if (!membre) throw new ErreurApi(401, "assistant_login_required", "Cette question demande l’IA : connectez-vous pour la poser, c’est gratuit.");

  const cle = historique.length === 0 && estMemorisable(question) ? cleMemoire(question, langue, config.DJAZAI_MODEL) : null;
  const catalogue = await accesApi.catalogue();
  const gardee = cle ? await lireMemoire(cle, catalogue) : null;
  if (gardee) {
    await solderBudget(null, 0, "memoire");
    return terminer(gardee, "memoire", 0);
  }

  if (!reglagesFournisseur(config).configure) throw new ErreurApi(503, "assistant_unconfigured", "DjazAI n’est pas encore configuré.");
  // Le budget avant le quota : un membre ne perd pas une question parce que le mois est épuisé.
  const mois = await reserverBudget(config.DJAZAI_BUDGET_MENSUEL, RESERVE_PAR_QUESTION);
  let cout = 0;
  let abouti = false;
  try {
    const quota = await obtenirQuotaDjazAI(membre.user_id, membre.is_admin, true);
    const { usage: _usage, outils: _outils, ...resultat } = await demanderAuModele(
      accesApi,
      appelerFournisseur,
      { question, historique, slugsPrecedents },
      (usage) => {
        cout += coutDe(usage, config);
      }
    );
    abouti = true;
    if (cle && resultat.slugs.length > 0) await garderEnMemoire(cle, resultat, catalogue);
    return await terminer(resultat, "modele", cout, membre.is_admin ? undefined : quota);
  } catch (erreur) {
    // Appel coupé par le délai : il a pu être facturé, on garde donc toute la réserve.
    if (erreur instanceof ErreurApi && erreur.code === "assistant_timeout") cout = Math.max(cout, RESERVE_PAR_QUESTION);
    throw erreur;
  } finally {
    await solderBudget(mois, cout - RESERVE_PAR_QUESTION, abouti ? "modele" : null);
  }
}

routesAssistant.openapi(
  createRoute({
    method: "get",
    path: "/v1/assistant/quota",
    tags: ["DjazAI"],
    summary: "Lire le quota quotidien de DjazAI",
    responses: {
      200: { description: "Quota du compte", content: { "application/json": { schema: QuotaDjazAI } } },
      ...reponsesErreur(401, 429, 503),
    },
  }),
  async (c) => {
    c.header("Cache-Control", "no-store");
    const membre = await authentifierDjazAI(c.req.header("authorization"));
    return c.json(await quotaDe(membre, false), 200);
  }
);

routesAssistant.openapi(
  createRoute({
    method: "post",
    path: "/v1/assistant/query",
    tags: ["DjazAI"],
    summary: "Interroger DjazAI sur les données de data-dz",
    description:
      "Les questions simples (« combien de pharmacies à Oran ») sont calculées sans IA, sans compte et sans consommer de question. " +
      "Les autres demandent un compte data-dz (sinon 401 `assistant_login_required`) ; tout est réservé à l'équipe tant que `DJAZAI_ACCES` vaut `equipe`. Elles passent par un modèle qui lit, filtre et calcule dans les fichiers du catalogue. " +
      "Budget mensuel plafonné : au-delà, 503 `assistant_budget_reached` avec la date de reprise dans `details.resets_at`.",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: Question } },
      },
    },
    responses: {
      200: { description: "Réponse Markdown, images, sources vérifiables et quota", content: { "application/json": { schema: ReponseDjazAI } } },
      ...reponsesErreur(400, 401, 403, 413, 429, 503),
      502: { description: "Erreur du fournisseur IA", content: { "application/problem+json": { schema: Probleme } } },
      504: { description: "Délai du fournisseur dépassé", content: { "application/problem+json": { schema: Probleme } } },
    },
  }),
  async (c) => {
    c.header("Cache-Control", "no-store");
    // Sans jeton : visiteur. Un jeton présent mais refusé reste une erreur (session expirée), jamais un visiteur.
    const jeton = c.req.header("authorization");
    const membre: Membre = jeton ? await authentifierDjazAI(jeton) : null;
    if (lireConfig().DJAZAI_ACCES === "equipe" && !membre?.is_admin) {
      throw new ErreurApi(403, "assistant_closed", "DjazAI est en cours d’amélioration. Il revient très bientôt.");
    }
    const { question, history = [], dataset_slugs = [] } = c.req.valid("json");
    return c.json(await repondre(membre, question, history, dataset_slugs), 200);
  }
);
