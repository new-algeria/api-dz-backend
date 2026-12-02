import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Blocage d'un membre (migration data-dz 20261202000041) : le lien de téléchargement du site lui est refusé.
beforeAll(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "https://exemple.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    R2_ACCOUNT_ID: "compte",
    R2_ACCESS_KEY_ID: "id",
    R2_SECRET_ACCESS_KEY: "secret",
    URL_API: "https://api.data-dz.com",
  });
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.KV_REST_API_URL;
});

const { default: app } = await import("../src/index.js");
const { membreBloque } = await import("../src/lib/catalogue.js");

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { "content-type": "application/json" } });

/** Faux Supabase : session valide, réponses de rpc("est_bloque") et rpc("telechargements_du_jour") au choix. */
function simulerSupabase(estBloque: () => Response, duJour: () => Response = () => json({ nombre: 0, illimite: false, fin: null })) {
  const appels: string[] = [];
  vi.stubGlobal("fetch", async (entree: RequestInfo | URL, options?: RequestInit) => {
    const url = String(entree instanceof Request ? entree.url : entree);
    const entetes = new Headers(entree instanceof Request ? entree.headers : options?.headers);
    appels.push(`${url} ${entetes.get("authorization") ?? ""}`);
    if (url.includes("/auth/v1/user")) return json({ id: "11111111-1111-4111-8111-111111111111", aud: "authenticated" });
    if (url.includes("/rest/v1/rpc/est_bloque")) return estBloque();
    if (url.includes("/rest/v1/rpc/telechargements_du_jour")) return duJour();
    return json([]);
  });
  return appels;
}

afterEach(() => vi.unstubAllGlobals());

describe("membre bloqué", () => {
  it("refuse le lien de téléchargement du site (403 member_blocked)", async () => {
    const appels = simulerSupabase(() => json(true));
    const reponse = await app.request("/v1/datasets/pharmacies/download-link?format=csv", {
      method: "POST",
      headers: { authorization: "Bearer jeton-membre", "x-real-ip": "203.0.113.90" },
    });
    expect(reponse.status).toBe(403);
    expect(await reponse.json()).toMatchObject({ code: "member_blocked" });
    expect(reponse.headers.get("cache-control")).toContain("no-store");
    // La fonction est appelée avec la session du membre, pas avec la seule clé publique.
    expect(appels.some((appel) => appel.includes("/rpc/est_bloque") && appel.endsWith("Bearer jeton-membre"))).toBe(true);
  });

  it("n'appelle rien sans session et laisse passer si la fonction manque", async () => {
    const appels = simulerSupabase(() => json({ code: "PGRST202", message: "Could not find the function" }, 404));
    expect(await membreBloque(undefined)).toBe(false);
    expect(appels).toHaveLength(0);
    expect(await membreBloque("Bearer jeton-membre")).toBe(false);
  });
});

describe("limite quotidienne des téléchargements du site", () => {
  const demander = (ip: string) =>
    app.request("/v1/datasets/pharmacies/download-link?format=csv", {
      method: "POST",
      headers: { authorization: "Bearer jeton-membre", "x-real-ip": ip },
    });

  it("répond 429 daily_download_limit au-delà de 50 par jour", async () => {
    simulerSupabase(() => json(false), () => json({ nombre: 50, illimite: false, fin: "2026-12-03T23:00:00Z" }));
    const reponse = await demander("203.0.113.91");
    expect(reponse.status).toBe(429);
    expect(await reponse.json()).toMatchObject({ code: "daily_download_limit" });
  });

  it("ne limite ni les admins ni un compte sous la limite", async () => {
    const { limiteDuJourAtteinte } = await import("../src/lib/catalogue.js");
    expect(limiteDuJourAtteinte({ nombre: 500, illimite: true, fin: null })).toBe(false);
    expect(limiteDuJourAtteinte({ nombre: 49, illimite: false, fin: null })).toBe(false);
    expect(limiteDuJourAtteinte({ nombre: 50, illimite: false, fin: null })).toBe(true);
    expect(limiteDuJourAtteinte(null)).toBe(false);
  });
});
