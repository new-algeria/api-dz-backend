import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FamilleLimite } from "../src/middleware/limite-debit.js";

const ADRESSE_IP = "203.0.113.9";
const ADRESSE_REDIS = "https://redis.test";
const JETON = "jeton-secret-de-test";

/** Réponses de Redis selon le cas testé ; `null` : ne répond jamais. */
let reponseRedis: () => Response | null;
let appelsRedis: string[];
let journal: ReturnType<typeof vi.spyOn>;

/** Redis simulé au niveau du réseau : la vraie bibliothèque Upstash tourne, seul `fetch` est remplacé. */
function redisQuiCompte() {
  const compteurs = new Map<string, number>();
  return () => {
    const commandes = JSON.parse(appelsRedis.at(-1)!) as unknown[][] | unknown[];
    const groupe = Array.isArray(commandes[0]);
    const resultats = (groupe ? (commandes as unknown[][]) : [commandes as unknown[]]).map((commande) => {
      const cle = String(commande[3]);
      compteurs.set(cle, (compteurs.get(cle) ?? 0) + 1);
      return { result: [compteurs.get(cle), Number(commande[4])] };
    });
    return Response.json(groupe ? resultats : resultats[0]);
  };
}

const redisEnErreur = () => Response.json({ error: "ERR max requests limit exceeded. Limit: 500000, Usage: 500000" }, { status: 400 });

/** Module neuf à chaque test : limiteurs, configuration et état de panne repartent de zéro. */
async function api() {
  const module = await import("../src/middleware/limite-debit.js");
  const { ErreurApi } = await import("../src/lib/erreurs.js");
  const app = new Hono();
  for (const famille of Object.keys(module.LIMITES) as FamilleLimite[]) app.get(`/${famille}`, module.limiteDebit(famille), (c) => c.text("ok"));
  app.onError((erreur, c) => {
    if (!(erreur instanceof ErreurApi)) throw erreur;
    return c.json({ code: erreur.code }, erreur.statut as 429);
  });
  const requete = async (famille: FamilleLimite, ip = ADRESSE_IP) => app.request(`/${famille}`, { headers: { "x-real-ip": ip } });
  return { ...module, requete };
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ now: new Date("2026-12-28T10:00:00Z"), toFake: ["Date", "setTimeout", "clearTimeout"] });
  for (const [nom, valeur] of Object.entries({
    SUPABASE_URL: "https://exemple.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    R2_ACCOUNT_ID: "compte",
    R2_ACCESS_KEY_ID: "id",
    R2_SECRET_ACCESS_KEY: "secret",
    UPSTASH_REDIS_REST_URL: ADRESSE_REDIS,
    UPSTASH_REDIS_REST_TOKEN: JETON,
  })) vi.stubEnv(nom, valeur);
  appelsRedis = [];
  reponseRedis = redisQuiCompte();
  vi.stubGlobal("fetch", (adresse: RequestInfo | URL, options?: RequestInit) => {
    expect(String(adresse)).toContain(ADRESSE_REDIS);
    appelsRedis.push(String(options?.body));
    const reponse = reponseRedis();
    return reponse ? Promise.resolve(reponse) : new Promise<Response>(() => {});
  });
  journal = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("familles comptées en mémoire", () => {
  it.each(["lecture", "donnees", "telechargement", "connecteur"] as const)("« %s » n'appelle jamais Redis et garde sa limite", async (famille) => {
    const { requete, LIMITES } = await api();
    const { requetes } = LIMITES[famille];
    for (let i = 0; i < requetes; i++) expect((await requete(famille)).status).toBe(200);
    expect((await requete(famille)).status).toBe(429);
    expect((await requete(famille, "203.0.113.10")).status).toBe(200);
    expect(appelsRedis).toHaveLength(0);
  });
});

describe("familles comptées dans Redis", () => {
  it.each(["assistant", "compte", "admin"] as const)("« %s » appelle Redis avec sa propre clé", async (famille) => {
    const { requete } = await api();
    expect((await requete(famille)).status).toBe(200);
    expect(appelsRedis).toHaveLength(1);
    expect(appelsRedis[0]).toContain(`data-dz-api:v2:${famille}:${ADRESSE_IP}`);
  });

  it("applique la limite de Redis, avec les mêmes en-têtes", async () => {
    const { requete, LIMITES } = await api();
    const { requetes } = LIMITES.compte;
    const premiere = await requete("compte");
    expect(premiere.headers.get("ratelimit-policy")).toBe(`${requetes};w=60`);
    expect(premiere.headers.get("ratelimit")).toBe(`limit=${requetes}, remaining=${requetes - 1}, reset=60`);
    for (let i = 1; i < requetes; i++) expect((await requete("compte")).status).toBe(200);
    const refus = await requete("compte");
    expect(refus.status).toBe(429);
    expect(refus.headers.get("retry-after")).toBe("60");
    // Adresse déjà refusée : la réponse vient du cache de l'instance, sans nouvelle commande.
    const appels = appelsRedis.length;
    expect((await requete("compte")).status).toBe(429);
    expect(appelsRedis).toHaveLength(appels);
  });

  it("sans Upstash configuré, compte en mémoire", async () => {
    for (const nom of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN"]) vi.stubEnv(nom, undefined);
    const { requete, LIMITES } = await api();
    for (let i = 0; i < LIMITES.compte.requetes; i++) expect((await requete("compte")).status).toBe(200);
    expect((await requete("compte")).status).toBe(429);
    expect(appelsRedis).toHaveLength(0);
  });
});

describe("Redis en panne", () => {
  it("applique quand même la limite, jusqu'au 429", async () => {
    reponseRedis = redisEnErreur;
    const { requete, LIMITES } = await api();
    for (let i = 0; i < LIMITES.assistant.requetes; i++) expect((await requete("assistant")).status).toBe(200);
    const refus = await requete("assistant");
    expect(refus.status).toBe(429);
    expect(refus.headers.get("ratelimit-policy")).toBe("30;w=60");
  });

  it("n'est plus appelé pendant 60 s, puis l'est de nouveau", async () => {
    reponseRedis = redisEnErreur;
    const { requete } = await api();
    await requete("assistant");
    const appels = appelsRedis.length;
    vi.advanceTimersByTime(59_999);
    await requete("assistant");
    // Même base Redis pour toutes les familles : la pause aussi.
    await requete("admin");
    expect(appelsRedis).toHaveLength(appels);

    reponseRedis = redisQuiCompte();
    vi.advanceTimersByTime(1);
    await requete("assistant");
    await requete("assistant");
    expect(appelsRedis).toHaveLength(appels + 2);
  });

  it("à la reprise, une seule requête essaie Redis", async () => {
    reponseRedis = redisEnErreur;
    const { requete } = await api();
    await requete("assistant");
    const appels = appelsRedis.length;
    vi.advanceTimersByTime(60_000);
    reponseRedis = () => null;
    const enAttente = requete("assistant");
    expect((await requete("assistant")).status).toBe(200);
    await vi.advanceTimersByTimeAsync(1_000);
    expect((await enAttente).status).toBe(200);
    expect(appelsRedis).toHaveLength(appels + 1);
  });

  it("n'écrit qu'une ligne par panne, sans jeton, ni URL, ni adresse IP", async () => {
    reponseRedis = redisEnErreur;
    const { requete } = await api();
    await Promise.all([requete("assistant"), requete("assistant"), requete("admin")]);
    vi.advanceTimersByTime(60_000);
    await requete("assistant");
    expect(journal).toHaveBeenCalledTimes(1);
    const ligne = JSON.stringify(journal.mock.calls);
    expect(ligne).toContain("quota de commandes Upstash épuisé");
    for (const secret of [JETON, ADRESSE_REDIS, ADRESSE_IP]) expect(ligne).not.toContain(secret);

    // Redis revient, puis retombe : c'est une nouvelle panne.
    reponseRedis = redisQuiCompte();
    vi.advanceTimersByTime(60_000);
    await requete("assistant");
    reponseRedis = redisEnErreur;
    await requete("assistant");
    expect(journal).toHaveBeenCalledTimes(2);
  });

  it("un délai dépassé déclenche le secours", async () => {
    reponseRedis = () => null;
    const { requete, LIMITES } = await api();
    const premiere = requete("compte");
    await vi.advanceTimersByTimeAsync(1_000);
    const reponse = await premiere;
    expect(reponse.status).toBe(200);
    expect(reponse.headers.get("ratelimit-policy")).toBe("10;w=60");
    expect(String(journal.mock.calls[0])).toContain("délai dépassé");
    const appels = appelsRedis.length;
    for (let i = 1; i < LIMITES.compte.requetes; i++) expect((await requete("compte")).status).toBe(200);
    expect((await requete("compte")).status).toBe(429);
    expect(appelsRedis).toHaveLength(appels);
  });

  it("une adresse Upstash mal écrite ne coupe pas l'API", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "ftp://redis.test");
    const { requete, LIMITES } = await api();
    for (let i = 0; i < LIMITES.compte.requetes; i++) expect((await requete("compte")).status).toBe(200);
    expect((await requete("compte")).status).toBe(429);
  });
});

describe("limiteurMemoire", () => {
  it("ne dépasse jamais la taille maximale, même avec des adresses toutes actives", async () => {
    const { limiteurMemoire, TAILLE_MAX_MEMOIRE } = await api();
    const compteurs = new Map<string, { nombre: number; fin: number }>();
    const limiteur = limiteurMemoire(2, 60, compteurs);
    for (let i = 0; i < TAILLE_MAX_MEMOIRE + 500; i++) {
      await limiteur(`adresse-${i}`);
      if (compteurs.size > TAILLE_MAX_MEMOIRE) throw new Error(`${compteurs.size} adresses en mémoire`);
    }
    expect(compteurs.size).toBe(TAILLE_MAX_MEMOIRE);
    // Les plus anciennes sont parties, les plus récentes gardent leur compteur.
    expect(compteurs.has("adresse-0")).toBe(false);
    expect((await limiteur(`adresse-${TAILLE_MAX_MEMOIRE + 499}`)).restant).toBe(0);
  });

  it("libère les adresses expirées et garde celle qui vient de revenir", async () => {
    const { limiteurMemoire } = await api();
    const compteurs = new Map<string, { nombre: number; fin: number }>();
    const limiteur = limiteurMemoire(1, 60, compteurs);
    await limiteur("a");
    vi.advanceTimersByTime(30_000);
    await limiteur("b");
    vi.advanceTimersByTime(30_000);
    expect((await limiteur("a")).succes).toBe(true);
    expect((await limiteur("a")).succes).toBe(false);
    vi.advanceTimersByTime(30_000);
    await limiteur("c");
    expect([...compteurs.keys()]).toEqual(["a", "c"]);
  });
});
