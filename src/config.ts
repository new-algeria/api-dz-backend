import { z } from "zod";

/**
 * Variables d'environnement, validées au premier accès.
 * Les variables facultatives désactivent proprement la fonction concernée (voir `.env.example`).
 */
const schemaEnv = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),

  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET: z.string().min(1).default("data-dz"),
  R2_PUBLIC_URL: z.url().default("https://files.data-dz.com"),

  URL_API: z.url().default("https://api.data-dz.com"),
  ORIGINES_ADMIN: z
    .string()
    .default("https://data-dz.com,https://www.data-dz.com,http://localhost:5173")
    .transform((valeur) => valeur.split(",").map((origine) => origine.trim()).filter(Boolean)),
  CLE_SYNCHRO: z.string().min(32).optional(),

  OPENAI_API_KEY: z.string().trim().min(1).optional(),
  DJAZAI_MODEL: z.string().trim().min(1).default("gpt-6-luna"),
  // Autre fournisseur ou modèle hébergé par nous (Ollama, vLLM…) : racine d'une API « Responses » compatible OpenAI.
  // La clé OpenAI n'est jamais envoyée à une autre adresse : `DJAZAI_CLE` sert alors, si le serveur en demande une.
  DJAZAI_URL: z.url().optional(),
  DJAZAI_CLE: z.string().trim().min(1).optional(),
  // Effort de raisonnement ; « aucun » pour un modèle qui ne connaît pas ce réglage.
  DJAZAI_EFFORT: z.enum(["aucun", "none", "low", "medium", "high"]).default("low"),
  // Prix en dollars par million de jetons (gpt-6-luna, décembre 2026) : ils servent à tenir le budget du mois.
  DJAZAI_PRIX_ENTREE: z.coerce.number().min(0).default(0.1),
  DJAZAI_PRIX_CACHE: z.coerce.number().min(0).default(0.01),
  DJAZAI_PRIX_SORTIE: z.coerce.number().min(0).default(0.5),
  // Dépense maximale par mois civil (heure d'Alger), en dollars. Au-delà : message « limite financière ».
  DJAZAI_BUDGET_MENSUEL: z.coerce.number().min(0).default(5),
  // « membres » : ouvert à tous (visiteurs : questions simples seulement) ; « equipe » : refermé, sauf administrateurs et permission `djazai.illimite`.
  DJAZAI_ACCES: z.enum(["equipe", "membres"]).default("membres"),

  // Email à l'équipe pour chaque nouvelle inscription (data-dz et New Algeria). Sans clé Resend : rien n'est envoyé.
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_EXPEDITEUR: z.string().min(3).default("data-dz <notifications@data-dz.com>"),
  EMAIL_ADMIN: z.email().default("newalgeria.org@gmail.com"),

  UPSTASH_REDIS_REST_URL: z.url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
});

export type Config = z.infer<typeof schemaEnv>;

let config: Config | undefined;

export function lireConfig(): Config {
  if (config) return config;
  // Les intégrations Upstash du marketplace Vercel exposent KV_REST_API_URL / KV_REST_API_TOKEN.
  const env: Record<string, string | undefined> = {
    ...process.env,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN,
  };
  // Une variable vide vaut « absente » (évite qu'un `FOO=` du .env casse la validation).
  for (const [nom, valeur] of Object.entries(env)) if (valeur === "") delete env[nom];

  let resultat = schemaEnv.safeParse(env);
  // Une variable facultative invalide ne doit pas couper toute l'API : on l'ignore (fonction désactivée) et on le signale.
  const invalidesFacultatives = new Set(
    (resultat.error?.issues ?? []).map((probleme) => String(probleme.path[0])).filter((nom) => schemaEnv.shape[nom as keyof typeof schemaEnv.shape]?.safeParse(undefined).success)
  );
  if (invalidesFacultatives.size) {
    console.warn(`Configuration : variable(s) facultative(s) invalide(s) ignorée(s) : ${[...invalidesFacultatives].join(", ")}`);
    for (const nom of invalidesFacultatives) delete env[nom];
    resultat = schemaEnv.safeParse(env);
  }
  if (!resultat.success) {
    const champs = resultat.error.issues.map((probleme) => probleme.path.join(".")).join(", ");
    throw new Error(`Configuration invalide ou incomplète : ${champs}`);
  }
  config = resultat.data;
  return config;
}

/** Pour les tests uniquement. */
export function reinitialiserConfig(): void {
  config = undefined;
}
