import { lireConfig, type Config } from "../../config.js";
import { ErreurApi } from "../erreurs.js";
import type { DefinitionOutil } from "./outils.js";

/**
 * Seul fichier qui parle au modèle. Le format est celui de l'API « Responses » d'OpenAI, que servent aussi Ollama et
 * vLLM : changer de modèle ou d'hébergeur se fait par variables d'environnement (`DJAZAI_URL`, `DJAZAI_CLE`,
 * `DJAZAI_MODEL`, `DJAZAI_EFFORT`, prix), sans toucher au code.
 */

export const URL_OPENAI = "https://api.openai.com/v1";

/** Élément de l'échange : message, appel d'outil, résultat d'outil ou élément opaque du modèle, renvoyé tel quel. */
export type Element = Record<string, unknown>;

export interface AppelOutil {
  id: string;
  nom: string;
  arguments: string;
}

export interface Usage {
  entree: number;
  cache: number;
  sortie: number;
}

export interface ReponseModele {
  texte: string | null;
  appels: AppelOutil[];
  /** Éléments produits par le modèle, à remettre dans l'échange au tour suivant. */
  elements: Element[];
  usage: Usage;
}

export interface DemandeModele {
  instructions: string;
  echange: Element[];
  outils: DefinitionOutil[];
  /** Dernier tour : le modèle doit répondre, sans appeler d'outil. */
  sansOutil: boolean;
  format: Record<string, unknown>;
  delaiMs: number;
}

export type AppelerModele = (demande: DemandeModele) => Promise<ReponseModele>;

/** Codes d'OpenAI quand l'argent manque : plafond du projet, de l'organisation, de la clé, ou crédit épuisé. */
const CODES_BUDGET = /spend_limit_exceeded|insufficient_quota|billing_hard_limit_reached/;

export const budgetAtteint = (reprise?: string) =>
  new ErreurApi(503, "assistant_budget_reached", "DjazAI a atteint sa limite financière pour ce mois-ci. Il revient au début du mois prochain.", { resets_at: reprise ?? null });

export function reglagesFournisseur(config: Config) {
  const url = (config.DJAZAI_URL ?? URL_OPENAI).replace(/\/+$/, "");
  const cle = config.DJAZAI_URL ? config.DJAZAI_CLE : config.OPENAI_API_KEY;
  return { url, cle, configure: Boolean(config.DJAZAI_URL || config.OPENAI_API_KEY) };
}

/** Coût en dollars, arrondi vers le haut : les jetons non lus en cache sont comptés au prix d'écriture du cache (+25 %). */
export function coutDe(usage: Usage, config: Config): number {
  const nouveaux = Math.max(0, usage.entree - usage.cache);
  return (nouveaux * config.DJAZAI_PRIX_ENTREE * 1.25 + usage.cache * config.DJAZAI_PRIX_CACHE + usage.sortie * config.DJAZAI_PRIX_SORTIE) / 1_000_000;
}

const nombre = (valeur: unknown) => (typeof valeur === "number" && Number.isFinite(valeur) ? valeur : 0);

/** Lit une réponse du fournisseur (exporté pour les tests). */
export function lireReponse(corps: unknown): ReponseModele {
  const racine = (corps ?? {}) as { output?: unknown; usage?: Record<string, unknown> };
  const elements = (Array.isArray(racine.output) ? racine.output : []) as Element[];
  const appels = elements
    .filter((element) => element.type === "function_call" && typeof element.name === "string")
    .map((element) => ({ id: String(element.call_id ?? element.id ?? ""), nom: String(element.name), arguments: String(element.arguments ?? "{}") }));
  const textes = elements
    .filter((element) => element.type === "message" && Array.isArray(element.content))
    .flatMap((element) => element.content as Element[])
    .filter((contenu) => contenu.type === "output_text" && typeof contenu.text === "string")
    .map((contenu) => contenu.text as string);
  const details = (racine.usage?.input_tokens_details ?? {}) as Record<string, unknown>;
  return {
    texte: textes.length > 0 ? textes.join("") : null,
    appels,
    elements,
    usage: { entree: nombre(racine.usage?.input_tokens), cache: nombre(details.cached_tokens), sortie: nombre(racine.usage?.output_tokens) },
  };
}

export const appelerFournisseur: AppelerModele = async ({ instructions, echange, outils, sansOutil, format, delaiMs }) => {
  const config = lireConfig();
  const { url, cle, configure } = reglagesFournisseur(config);
  if (!configure) throw new ErreurApi(503, "assistant_unconfigured", "DjazAI n’est pas encore configuré.");
  const raisonne = config.DJAZAI_EFFORT !== "aucun";

  let reponse: Response;
  try {
    reponse = await fetch(`${url}/responses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(cle ? { Authorization: `Bearer ${cle}` } : {}) },
      signal: AbortSignal.timeout(delaiMs),
      body: JSON.stringify({
        model: config.DJAZAI_MODEL,
        store: false,
        instructions,
        input: echange,
        tools: outils,
        tool_choice: sansOutil ? "none" : "auto",
        text: { format },
        max_output_tokens: 2500,
        // Sans stockage chez le fournisseur, le raisonnement chiffré doit voyager avec l'échange.
        ...(raisonne ? { reasoning: { effort: config.DJAZAI_EFFORT }, include: ["reasoning.encrypted_content"] } : {}),
      }),
    });
  } catch (erreur) {
    if (erreur instanceof Error && erreur.name === "TimeoutError") {
      throw new ErreurApi(504, "assistant_timeout", "DjazAI met trop de temps à répondre. Réessaie dans un instant.");
    }
    console.error("DjazAI : échec réseau vers le fournisseur");
    throw new ErreurApi(502, "assistant_provider_error", "Le service DjazAI est temporairement indisponible.");
  }

  if (!reponse.ok) {
    const probleme = ((await reponse.json().catch(() => null)) as { error?: { code?: unknown; type?: unknown } } | null)?.error;
    const code = `${probleme?.code ?? ""} ${probleme?.type ?? ""}`;
    console.error("DjazAI : le fournisseur a répondu", reponse.status, code.trim(), reponse.headers.get("x-request-id") ?? "");
    if (CODES_BUDGET.test(code)) throw budgetAtteint();
    // Cause renvoyée sans aucun secret : statut et code du fournisseur, pour savoir quoi régler sans lire les journaux.
    const details = { fournisseur: reponse.status, code: String(probleme?.code ?? probleme?.type ?? "") || null, modele: config.DJAZAI_MODEL };
    if (reponse.status === 401 || reponse.status === 403) {
      throw new ErreurApi(503, "assistant_unconfigured", "Le fournisseur d’IA refuse la clé de DjazAI (OPENAI_API_KEY) : clé invalide, supprimée ou aux droits insuffisants.", details);
    }
    if (reponse.status === 429) throw new ErreurApi(503, "assistant_capacity", "DjazAI est momentanément indisponible. Réessaie dans un instant.");
    throw new ErreurApi(502, "assistant_provider_error", "Le service DjazAI est temporairement indisponible.", details);
  }
  const corps = await reponse.json().catch(() => null);
  if (!corps) throw new ErreurApi(502, "assistant_invalid_response", "DjazAI a reçu une réponse illisible du fournisseur.");
  return lireReponse(corps);
};
