import { afterEach, describe, expect, it, vi } from "vitest";

Object.assign(process.env, {
  SUPABASE_URL: "https://exemple.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  SUPABASE_SECRET_KEY: "sb_secret_test",
  R2_ACCOUNT_ID: "compte",
  R2_ACCESS_KEY_ID: "id",
  R2_SECRET_ACCESS_KEY: "secret",
  URL_API: "https://api.data-dz.com",
});
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.KV_REST_API_URL;

const { default: app } = await import("../src/index.js");

/** Faux Supabase : une donnée, 12 membres, et le compteur de DjazAI donné. */
function simulerSupabase(compteur: () => Response) {
  const demandes: string[] = [];
  vi.stubGlobal("fetch", async (entree: RequestInfo | URL) => {
    const url = decodeURIComponent(String(entree instanceof Request ? entree.url : entree));
    demandes.push(url);
    if (url.includes("/djazai_usage_mensuel")) return compteur();
    if (url.includes("/profils")) return new Response(null, { status: 200, headers: { "content-range": "0-11/12" } });
    return Response.json([{ categorie_slug: "sante", nb_vues: 30, nb_telechargements: 4, versions: { nb_lignes: 100 } }]);
  });
  return demandes;
}

afterEach(() => vi.unstubAllGlobals());

const lire = async (ip: string) => {
  const reponse = await app.request("/v1/stats", { headers: { "x-real-ip": ip } });
  return { statut: reponse.status, corps: (await reponse.json()) as Record<string, unknown> };
};

describe("/v1/stats", () => {
  it("additionne les réponses de DjazAI de tous les mois, sans montrer la dépense", async () => {
    const demandes = simulerSupabase(() =>
      Response.json([
        { reponses_ia: 10, reponses_directes: 25, reponses_memoire: 5 },
        { reponses_ia: 1, reponses_directes: 2, reponses_memoire: 0 },
      ])
    );
    const { statut, corps } = await lire("203.0.113.140");
    expect(statut).toBe(200);
    expect(corps).toEqual({ nb_donnees: 1, nb_categories: 1, total_lignes: 100, nb_membres: 12, nb_vues: 30, nb_telechargements: 4, nb_questions_djazai: 43 });
    expect(demandes.find((url) => url.includes("/djazai_usage_mensuel"))).not.toContain("depense");
  });

  it("compteur de DjazAI illisible : null, et les autres chiffres restent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    simulerSupabase(() => Response.json({ code: "42P01", message: "relation absente" }, { status: 404 }));
    const { statut, corps } = await lire("203.0.113.141");
    expect(statut).toBe(200);
    expect(corps).toMatchObject({ nb_membres: 12, nb_questions_djazai: null });
  });
});
