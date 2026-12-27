import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "https://exemple.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    R2_ACCOUNT_ID: "compte",
    R2_ACCESS_KEY_ID: "id",
    R2_SECRET_ACCESS_KEY: "secret",
    URL_API: "https://api.data-dz.com",
  });
});

const { infosObjet, tailleDePlage } = await import("../src/lib/r2.js");

/** Faux R2 : `tete` = en-têtes du HEAD, `plage` = réponse à la demande d'un octet. */
function simuler(tete: Record<string, string>, plage?: Response) {
  const appels: { methode: string; plage: string | null }[] = [];
  vi.stubGlobal("fetch", async (entree: RequestInfo | URL, init?: RequestInit) => {
    const requete = new Request(entree, init);
    appels.push({ methode: requete.method, plage: requete.headers.get("range") });
    return requete.method === "HEAD" ? new Response(null, { status: 200, headers: tete }) : plage!;
  });
  return appels;
}

afterEach(() => vi.unstubAllGlobals());

describe("taille d'un fichier R2", () => {
  it("lit la taille annoncée sans autre appel", async () => {
    const appels = simuler({ "content-length": "8241506", "content-type": "text/csv" });
    expect(await infosObjet("datasets/a/1/a.csv")).toEqual({ taille: 8241506, typeContenu: "text/csv" });
    expect(appels).toHaveLength(1);
  });

  it("retrouve la vraie taille d'un JSON que R2 compresse", async () => {
    const appels = simuler(
      { "content-encoding": "gzip", "content-type": "application/json" },
      new Response("[", { status: 206, headers: { "content-range": "bytes 0-0/284" } })
    );
    expect((await infosObjet("datasets/a/1/a.json"))?.taille).toBe(284);
    expect(appels[1]).toEqual({ methode: "GET", plage: "bytes=0-0" });
  });

  it("un fichier vide vaut zéro, une taille introuvable est une erreur", async () => {
    simuler({}, new Response(null, { status: 416 }));
    expect((await infosObjet("datasets/a/1/a.json"))?.taille).toBe(0);
    simuler({}, new Response("[]", { status: 200 }));
    await expect(infosObjet("datasets/a/1/a.json")).rejects.toThrow("taille inconnue");
  });

  it("lit l'en-tête Content-Range", () => {
    expect(tailleDePlage("bytes 0-0/10325604")).toBe(10325604);
    expect(tailleDePlage("bytes 0-0/*")).toBeNull();
    expect(tailleDePlage(null)).toBeNull();
  });
});
