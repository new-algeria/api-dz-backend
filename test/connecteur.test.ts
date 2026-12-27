import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

beforeAll(() => {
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
});

const { default: app } = await import("../src/index.js");
const { accesApi } = await import("../src/lib/djazai/acces.js");
const { ErreurApi } = await import("../src/lib/erreurs.js");
const { appelerConnecteur, OUTILS_CONNECTEUR, viderMemoireConnecteur } = await import("../src/lib/connecteur.js");
const { LIMITES } = await import("../src/middleware/limite-debit.js");

const donnee = (slug: string, titre: string, reste: object = {}) => ({
  slug, titre: { fr: titre }, description: { fr: titre }, mots_cles: [], categorie_slug: "sante", licence_code: "ODbL-1.0", mis_a_jour_le: "2026-12-20T00:00:00Z",
  illustration_url: null, diffusion_restreinte: false, infos_source: {}, source: { slug: "geoalgeria", nom: "GeoAlgeria", url: "https://geoalgeria.com" },
  version: { numero: "1.0", nb_lignes: 3, colonnes: [] }, ressources: [{ nom: slug, principal: true, fichiers: [{ format: "json" }] }], ...reste,
});

const lignes = [
  { nom: "Pharmacie A", wilaya_code: "31", annee: 2020 },
  { nom: "Pharmacie B", wilaya_code: "31", annee: 2024 },
  { nom: "Pharmacie C", wilaya_code: "16", annee: 2024 },
];

let ip = 1;
beforeEach(() => {
  viderMemoireConnecteur();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(accesApi, "catalogue").mockResolvedValue([
    donnee("pharmacies", "Pharmacies d'Algérie", { infos_source: { couverture_pct: 34.6 } }),
    donnee("poste", "Bureaux de La Poste", { diffusion_restreinte: true, ressources: [] }),
  ]);
  vi.spyOn(accesApi, "readme").mockResolvedValue("Méthode de la donnée.");
  vi.spyOn(accesApi, "lignes").mockImplementation(async (slug) => {
    if (slug === "poste") throw new ErreurApi(403, "not_redistributable", "Données non redistribuables.");
    return { nom: slug, lignes };
  });
  vi.spyOn(accesApi, "chiffres").mockResolvedValue({
    genere_le: "", complet: true, population_source: { slug: "population-wilayas", annee: 2025 } as never,
    wilayas: [{ code: "31", nom: { fr: "Oran", ar: "وهران" }, population: { valeur: 2_000_000 } as never }],
    donnees: [{ slug: "pharmacies", titre: {}, categorie_slug: "sante", source: null, fichier: "pharmacies", total: 3808, sans_wilaya: 0, comptes: { "31": 137, "16": 400 } }],
  });
});
afterEach(() => vi.restoreAllMocks());

const envoyer = (corps: unknown, entetes: Record<string, string> = {}) =>
  app.request("/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-real-ip": `203.0.113.${ip++}`, ...entetes },
    body: typeof corps === "string" ? corps : JSON.stringify(corps),
  });

/** Client officiel branché sur l'application, sans réseau. */
async function connecter(mode: "legacy" | "auto") {
  const client = new Client({ name: "essai", version: "1.0.0" }, { versionNegotiation: { mode } });
  const adresse = `198.51.100.${ip++}`;
  await client.connect(
    new StreamableHTTPClientTransport(new URL("https://api.data-dz.com/mcp"), {
      fetch: async (url, options) => {
        const entetes = new Headers(options?.headers);
        entetes.set("x-real-ip", adresse);
        return app.request(String(url), { ...options, headers: entetes });
      },
    })
  );
  return client;
}

const lire = (resultat: unknown) => JSON.parse((resultat as { content: { text: string }[] }).content[0].text) as Record<string, unknown>;

describe("connecteur : protocole", () => {
  it.each(["legacy", "auto"] as const)("se connecte, liste les outils et répond (client %s)", async (mode) => {
    const client = await connecter(mode);
    expect(client.getServerVersion()).toMatchObject({ name: "data-dz", title: "data-dz : l'Algérie en données" });
    expect(client.getServerCapabilities()?.tools?.listChanged).toBeFalsy();
    expect(client.getInstructions()).toContain("69 wilayas");
    const { tools } = await client.listTools();
    expect(tools.map((outil) => outil.name)).toEqual(["search_datasets", "get_dataset", "get_wilaya_figures", "query_dataset"]);
    for (const outil of tools) {
      expect(outil.title, outil.name).toBeTruthy();
      expect(outil.annotations, outil.name).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
      expect(outil.inputSchema.type).toBe("object");
    }
    const resultat = await client.callTool({ name: "get_wilaya_figures", arguments: { wilayas: ["Oran"], datasets: ["pharmacies"] } });
    expect(resultat.isError).toBeFalsy();
    expect(lire(resultat)).toMatchObject({ donnees: [{ slug: "pharmacies", total_national: 3808, wilayas: [{ wilaya: "Oran", nombre: 137, rang_sur_69: 2 }] }], pages_wilayas: ["https://data-dz.com/wilayas/31"] });
    await client.close();
  });

  it("refuse les lots, les abonnements, les corps trop longs et le JSON abîmé", async () => {
    const un = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    expect((await envoyer([un, un])).status).toBe(400);
    expect((await envoyer({ jsonrpc: "2.0", id: 1, method: "subscriptions/listen", params: {} })).status).toBe(404);
    expect((await envoyer("x".repeat(70_000))).status).toBe(413);
    expect((await envoyer("{abîmé")).status).toBe(400);
  });

  it("GET : page de l'API dans un navigateur, 405 pour un assistant ; jamais de cache", async () => {
    const page = await app.request("/mcp", { headers: { accept: "text/html" } });
    expect([page.status, page.headers.get("location")]).toEqual([302, "https://data-dz.com/api"]);
    const flux = await app.request("/mcp", { headers: { accept: "text/event-stream" } });
    expect([flux.status, flux.headers.get("allow"), flux.headers.get("cache-control")]).toEqual([405, "POST", "no-store"]);
  });

  it("limite les appels d'une même adresse", async () => {
    const appel = () => envoyer("{", { "x-real-ip": "192.0.2.50" });
    for (let i = 0; i < LIMITES.connecteur.requetes; i++) await appel();
    const refus = await appel();
    expect(refus.status).toBe(429);
    expect(refus.headers.get("retry-after")).toBeTruthy();
  });
});

describe("connecteur : outils", () => {
  const appeler = async (nom: string, a: Record<string, unknown> = {}) => {
    const outil = OUTILS_CONNECTEUR.find((o) => o.nom === nom)!;
    const resultat = await appelerConnecteur(accesApi, nom, outil.entree.parse(a));
    return { ...resultat, lu: JSON.parse(resultat.texte) as Record<string, never> };
  };

  it("cherche une donnée dans les trois langues, ou rend tout le catalogue", async () => {
    for (const query of ["pharmacies à Oran", "pharmacy", "صيدليات"]) expect((await appeler("search_datasets", { query })).lu, query).toMatchObject({ resultats: [{ dataset: "pharmacies", page: "https://data-dz.com/datasets/pharmacies" }] });
    expect((await appeler("search_datasets")).lu).toMatchObject({ nombre: 2 });
    expect((await appeler("search_datasets", { query: "zzzzzz" })).lu).toMatchObject({ nombre: 0 });
  });

  it("cite la source, l'attribution obligatoire, les limites et la wilaya demandée", async () => {
    const { lu } = await appeler("query_dataset", { dataset: "pharmacies", wilaya: "وهران", operation: "count" });
    expect(lu).toMatchObject({ valeur: 2, sources: [{ page: "https://data-dz.com/datasets/pharmacies?zone=31", source: "GeoAlgeria", licence: "ODbL-1.0", attribution: [expect.stringContaining("geoalgeria.com")], a_savoir: expect.stringContaining("Recensement partiel") }] });
  });

  it("traduit filtres, calculs et tri vers les outils de DjazAI", async () => {
    expect((await appeler("query_dataset", { dataset: "pharmacies", operation: "count", filters: [{ column: "annee", operator: ">=", value: 2024 }] })).lu).toMatchObject({ valeur: 2 });
    expect((await appeler("query_dataset", { dataset: "pharmacies", operation: "count", filters: [{ column: "nom", operator: "contains", value: "pharmacie a" }] })).lu).toMatchObject({ valeur: 1 });
    expect((await appeler("query_dataset", { dataset: "pharmacies", operation: "max", column: "annee" })).lu).toMatchObject({ valeur: 2024 });
    expect((await appeler("query_dataset", { dataset: "pharmacies", columns: ["nom"], sort_by: "nom", order: "asc", limit: 1 })).lu).toMatchObject({ resultats: [{ nom: "Pharmacie A" }] });
    expect((await appeler("query_dataset", { dataset: "pharmacies", group_by: "wilaya_code" })).lu).toMatchObject({ resultats: [{ wilaya_code: "31", valeur: 2 }, { valeur: 1 }] });
  });

  it("ne rend jamais les lignes d'une donnée non redistribuable", async () => {
    expect(await appeler("query_dataset", { dataset: "poste" })).toMatchObject({ erreur: true, lu: { erreur: "Données non redistribuables." } });
    expect((await appeler("get_dataset", { dataset: "poste" })).lu).toMatchObject({ note: expect.stringContaining("non redistribuables") });
  });

  it("aide l'assistant à se corriger, avec les noms d'outils du connecteur", async () => {
    expect(await appeler("query_dataset", { dataset: "inconnue" })).toMatchObject({ erreur: true });
    expect((await appeler("query_dataset", { dataset: "pharmacies", operation: "count", group_by: "ville" })).lu).toMatchObject({ colonnes_disponibles: ["nom", "wilaya_code", "annee"] });
    expect((await appeler("get_wilaya_figures", { datasets: ["poste"] })).texte).toContain("query_dataset");
  });

  it("garde un résultat en mémoire, jamais une erreur", async () => {
    await appeler("query_dataset", { dataset: "pharmacies", operation: "count" });
    await appeler("query_dataset", { dataset: "pharmacies", operation: "count" });
    expect(accesApi.lignes).toHaveBeenCalledTimes(1);
    await appeler("query_dataset", { dataset: "poste" });
    await appeler("query_dataset", { dataset: "poste" });
    expect(accesApi.lignes).toHaveBeenCalledTimes(3);
  });

  it("une panne donne un message sans détail interne", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(accesApi.catalogue).mockRejectedValue(new Error("secret interne"));
    const { erreur, texte } = await appeler("search_datasets", { query: "eau" });
    expect(erreur).toBe(true);
    expect(texte).not.toContain("secret");
  });
});
