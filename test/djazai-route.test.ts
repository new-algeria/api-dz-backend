import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Parcours complet de POST /v1/assistant/query : réponse directe → mémoire → budget → quota → modèle.
beforeAll(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "https://exemple.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    SUPABASE_SECRET_KEY: "sb_secret_test",
    R2_ACCOUNT_ID: "compte",
    R2_ACCESS_KEY_ID: "id",
    R2_SECRET_ACCESS_KEY: "secret",
    URL_API: "https://api.data-dz.com",
    OPENAI_API_KEY: "cle-de-test",
    DJAZAI_BUDGET_MENSUEL: "5",
  });
  // Ouvert à tous par défaut.
  delete process.env.DJAZAI_ACCES;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.KV_REST_API_URL;
});

const { default: app } = await import("../src/index.js");
const { accesApi } = await import("../src/lib/djazai/acces.js");
const { reglagesFournisseur, URL_OPENAI } = await import("../src/lib/djazai/fournisseur.js");
const config = await import("../src/config.js");

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { "content-type": "application/json" } });

const pharmacies = {
  slug: "pharmacies", titre: { fr: "Pharmacies d'Algérie" }, description: { fr: "Pharmacies" }, mots_cles: [], categorie_slug: "sante", licence_code: "ODbL-1.0",
  mis_a_jour_le: "2026-12-20T00:00:00Z", illustration_url: "https://files.data-dz.com/web-assets/p.webp", diffusion_restreinte: false, infos_source: { couverture_pct: 34.6 },
  source: { slug: "geoalgeria", nom: "GeoAlgeria", url: "https://geoalgeria.com" }, version: { numero: "1.0", nb_lignes: 3, colonnes: [] },
  ressources: [{ nom: "pharmacies", principal: true, fichiers: [{ format: "json" }, { format: "csv" }] }],
};

interface Decor {
  role?: string;
  budget?: () => Response;
  quota?: () => Response;
  memoire?: unknown;
  modele?: () => Response;
}

const reponseModele = (corps: object) =>
  json({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(corps) }] }], usage: { input_tokens: 4000, output_tokens: 200 } });

let appels: { chemin: string; corps: Record<string, unknown> | null; cle: string }[] = [];

function decor({ role = "membre", budget, quota, memoire = null, modele }: Decor = {}) {
  appels = [];
  vi.spyOn(accesApi, "catalogue").mockResolvedValue([pharmacies]);
  vi.spyOn(accesApi, "licences").mockResolvedValue(new Map([["ODbL-1.0", "https://opendatacommons.org/licenses/odbl/"]]));
  vi.spyOn(accesApi, "chiffres").mockResolvedValue({
    genere_le: "", complet: true, population_source: null,
    wilayas: [{ code: "31", nom: { fr: "Oran", ar: "وهران" }, population: null }],
    donnees: [{ slug: "pharmacies", titre: {}, categorie_slug: "sante", source: null, fichier: "pharmacies", total: 3808, sans_wilaya: 0, comptes: { "31": 137 } }],
  });
  vi.stubGlobal("fetch", async (entree: RequestInfo | URL, options?: RequestInit) => {
    const url = String(entree instanceof Request ? entree.url : entree);
    const brut = options?.body ?? (entree instanceof Request ? await entree.clone().text() : null);
    const chemin = url.replace("https://exemple.supabase.co", "").split("?")[0];
    appels.push({ chemin, corps: typeof brut === "string" && brut ? JSON.parse(brut) : null, cle: new Headers(options?.headers).get("authorization") ?? "" });
    if (chemin === "/auth/v1/user") return json({ id: "11111111-1111-4111-8111-111111111111", aud: "authenticated" });
    if (chemin === "/rest/v1/profils") return json({ role, role_code: role, roles: { permissions: [] } });
    if (chemin === "/rest/v1/roles") return json({ permissions: [] });
    if (chemin.endsWith("/djazai_reserver_budget")) return budget?.() ?? json([{ autorise: true, mois: "2026-12-01", reprise: "2026-12-31T23:00:00+00:00" }]);
    if (chemin.endsWith("/djazai_depense_du_mois")) return json(1.25);
    if (chemin.endsWith("/compter_quota_djazai")) return quota?.() ?? json([{ autorise: true, limite: 5, restantes: 4, reinitialisation: "2026-12-23T23:00:00Z" }]);
    if (chemin === "/rest/v1/djazai_reponses" && (options?.method ?? "GET") === "GET") return json(memoire ? [memoire] : []);
    if (url.endsWith("/v1/responses")) return modele?.() ?? reponseModele({ answer_markdown: "Voici [[pharmacies]].", cited_slugs: ["pharmacies"], image_slugs: ["pharmacies"] });
    return json(null);
  });
}

let ip = 10;
const demander = (question: string, reste: object = {}, jeton: string | null = "Bearer jeton") =>
  app.request("/v1/assistant/query", {
    method: "POST",
    headers: { ...(jeton ? { authorization: jeton } : {}), "content-type": "application/json", "x-real-ip": `203.0.113.${ip++}` },
    body: JSON.stringify({ question, ...reste }),
  });
const vers = (fin: string) => appels.filter((appel) => appel.chemin.endsWith(fin));

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const OUVERTE = "Parle-moi des pharmacies et de leur répartition";

describe("DjazAI : POST /v1/assistant/query", () => {
  it("répond sans IA, sans quota ni budget, avec l'image et la carte de la wilaya", async () => {
    decor();
    const reponse = await demander("Combien de pharmacies à Oran ?");
    expect(reponse.status).toBe(200);
    const corps = await reponse.json();
    expect(corps).toMatchObject({ mode: "directe", zone: "31", cout_usd: null, images: [{ id: "pharmacies", illustration_url: pharmacies.illustration_url }], quota: { remaining: 4 } });
    expect(corps.answer_markdown).toContain("137 pharmacies");
    expect(corps.sources[0]).toMatchObject({ formats: ["JSON", "CSV"], licence_url: "https://opendatacommons.org/licenses/odbl/" });
    expect(vers("/v1/responses")).toHaveLength(0);
    expect(vers("/djazai_reserver_budget")).toHaveLength(0);
    expect(vers("/compter_quota_djazai").every((appel) => appel.corps?.p_consommer === false)).toBe(true);
    expect(vers("/djazai_solder_budget")[0].corps).toMatchObject({ p_mode: "directe" });
  });

  it("réserve le budget, consomme une question, appelle le modèle puis solde le coût réel", async () => {
    decor();
    const corps = await (await demander(OUVERTE)).json();
    expect(corps).toMatchObject({ mode: "modele", cout_usd: null, images: [{ id: "pharmacies" }] });
    expect(corps.answer_markdown).toBe("Voici [Pharmacies d'Algérie](https://data-dz.com/datasets/pharmacies).");
    const ordre = appels.map((appel) => appel.chemin.split("/").at(-1));
    expect(ordre.indexOf("djazai_reserver_budget")).toBeLessThan(ordre.indexOf("compter_quota_djazai"));
    expect(ordre.indexOf("compter_quota_djazai")).toBeLessThan(ordre.indexOf("responses"));
    expect(vers("/djazai_reserver_budget")[0].corps).toMatchObject({ p_plafond: 5 });
    const solde = vers("/djazai_solder_budget")[0].corps!;
    // 4 000 jetons lus et 200 écrits : 0,0006 $, soit bien moins que la réserve.
    expect(Number(solde.p_ecart)).toBeCloseTo(0.0006 - 0.02, 6);
    expect(solde).toMatchObject({ p_mode: "modele", p_mois: "2026-12-01" });
    expect(vers("/v1/responses")[0].corps).toMatchObject({ store: false, model: "gpt-6-luna" });
  });

  it("budget du mois épuisé : message clair avec la reprise, ni quota consommé ni appel payant", async () => {
    decor({ budget: () => json([{ autorise: false, mois: "2026-12-01", reprise: "2026-12-31T23:00:00+00:00" }]) });
    const reponse = await demander(OUVERTE);
    expect(reponse.status).toBe(503);
    expect(await reponse.json()).toMatchObject({ code: "assistant_budget_reached", details: { resets_at: "2026-12-31T23:00:00+00:00" } });
    expect(vers("/compter_quota_djazai")).toHaveLength(0);
    expect(vers("/v1/responses")).toHaveLength(0);
    // Les questions simples continuent de marcher.
    expect((await demander("Combien de pharmacies à Oran ?")).status).toBe(200);
  });

  it("même message quand OpenAI refuse pour cause de plafond ou de crédit", async () => {
    for (const code of ["project_spend_limit_exceeded", "insufficient_quota"]) {
      decor({ modele: () => json({ error: { code } }, 429) });
      expect(await (await demander(OUVERTE)).json()).toMatchObject({ code: "assistant_budget_reached" });
      expect(vers("/djazai_solder_budget")[0].corps).toMatchObject({ p_ecart: -0.02, p_mode: null });
    }
  });

  it("dit que la clé est refusée, avec la cause mais sans secret", async () => {
    decor({ modele: () => json({ error: { code: "invalid_api_key", message: "Incorrect API key: cle-de-test" } }, 401) });
    const reponse = await demander(OUVERTE);
    const texte = await reponse.text();
    expect(JSON.parse(texte)).toMatchObject({ code: "assistant_unconfigured", details: { fournisseur: 401, code: "invalid_api_key" } });
    expect(texte).not.toContain("cle-de-test");
  });

  it("garde la réserve quand le modèle ne répond pas à temps : l'appel a pu être facturé", async () => {
    decor({ modele: () => { throw Object.assign(new Error("trop long"), { name: "TimeoutError" }); } });
    expect((await demander(OUVERTE)).status).toBe(504);
    expect(vers("/djazai_solder_budget")[0].corps).toMatchObject({ p_ecart: 0, p_mode: null });
  });

  it("n'appelle jamais le modèle si le compteur de budget ou de quota est en panne", async () => {
    decor({ budget: () => json({ code: "PGRST202", message: "absente" }, 404) });
    expect(await (await demander(OUVERTE)).json()).toMatchObject({ code: "assistant_quota_unavailable" });
    expect(vers("/v1/responses")).toHaveLength(0);
    decor({ quota: () => json([{ autorise: false, limite: 5, restantes: 0, reinitialisation: "2026-12-23T23:00:00Z" }]) });
    expect((await demander(OUVERTE)).status).toBe(429);
    expect(vers("/v1/responses")).toHaveLength(0);
    // Réservation rendue en entier.
    expect(vers("/djazai_solder_budget")[0].corps).toMatchObject({ p_ecart: -0.02 });
  });

  it("reprend une réponse déjà donnée tant que la donnée n'a pas changé, jamais dans une conversation en cours", async () => {
    const reponseGardee = { markdown: "Déjà répondu [[pharmacies]].", slugs: ["pharmacies"], images: [], zone: null };
    decor({ memoire: { reponse: reponseGardee, versions: { pharmacies: pharmacies.mis_a_jour_le } } });
    expect(await (await demander(OUVERTE)).json()).toMatchObject({ mode: "memoire" });
    expect(vers("/v1/responses")).toHaveLength(0);
    decor({ memoire: { reponse: reponseGardee, versions: { pharmacies: "2026-01-01" } } });
    expect(await (await demander(OUVERTE)).json()).toMatchObject({ mode: "modele" });
    decor({ memoire: { reponse: reponseGardee, versions: { pharmacies: pharmacies.mis_a_jour_le } } });
    expect(await (await demander(OUVERTE, { history: [{ role: "user", content: "bonjour" }, { role: "assistant", content: "salut" }] })).json()).toMatchObject({ mode: "modele" });
    expect(vers("/djazai_reponses")).toHaveLength(0);
  });

  it("visiteur : réponse directe sans compte, connexion demandée dès qu'il faut l'IA", async () => {
    // Une réponse en mémoire vient de l'IA : elle reste réservée aux membres.
    decor({ memoire: { reponse: { markdown: "Gardée", slugs: ["pharmacies"], images: [], zone: null }, versions: { pharmacies: pharmacies.mis_a_jour_le } } });
    const reponse = await demander("Combien de pharmacies à Oran ?", {}, null);
    expect(reponse.status).toBe(200);
    expect(await reponse.json()).toMatchObject({ mode: "directe", quota: null, cout_usd: null, zone: "31" });
    const refus = await demander(OUVERTE, {}, null);
    expect([refus.status, (await refus.json()).code]).toEqual([401, "assistant_login_required"]);
    for (const fin of ["/v1/responses", "/djazai_reserver_budget", "/compter_quota_djazai", "/djazai_reponses", "/auth/v1/user"]) expect(vers(fin)).toHaveLength(0);
  });

  it("une session refusée n'est pas prise pour un visiteur", async () => {
    decor();
    const reponse = await demander("Combien de pharmacies à Oran ?", {}, "Bearer");
    expect([reponse.status, (await reponse.json()).code]).toEqual([401, "authentication_required"]);
  });

  it("refermé (DJAZAI_ACCES=equipe) : seule l'équipe passe, et voit le coût et la dépense du mois", async () => {
    const vraie = config.lireConfig();
    vi.spyOn(config, "lireConfig").mockReturnValue({ ...vraie, DJAZAI_ACCES: "equipe" });
    decor();
    const refus = await demander("Combien de pharmacies à Oran ?");
    expect([refus.status, (await refus.json()).code]).toEqual([403, "assistant_closed"]);
    expect((await demander("Combien de pharmacies à Oran ?", {}, null)).status).toBe(403);
    decor({ role: "admin" });
    expect(await (await demander(OUVERTE)).json()).toMatchObject({ cout_usd: 0.0006, quota: { is_admin: true, budget: { depense_usd: 1.25, plafond_usd: 5 } } });
  });
});

describe("DjazAI : réponse immédiate sous la recherche", () => {
  const direct = (q: string, lng = "fr") => app.request(`/v1/assistant/direct?q=${encodeURIComponent(q)}&lng=${lng}`, { headers: { "x-real-ip": `203.0.113.${ip++}` } });

  it("répond à quelques mots, dans la langue de la page, gardé en cache et sans rien appeler d'autre", async () => {
    decor();
    const reponse = await direct("pharmacies oran");
    expect(reponse.headers.get("CDN-Cache-Control")).toContain("max-age=1800");
    const { reponse: corps } = await reponse.json();
    expect(corps.answer_markdown).toContain("137 pharmacies");
    expect(corps).toMatchObject({ zone: "31", sources: [{ id: "pharmacies" }], partage: { langue: "fr", ia: false } });
    expect((await (await direct("pharmacies oran", "en")).json()).reponse.answer_markdown).toContain("In the wilaya of");
    expect(appels).toHaveLength(0);
  });

  it("rend null pour le reste, et quand DjazAI est refermé", async () => {
    decor();
    expect(await (await direct("eau potable algerie")).json()).toEqual({ reponse: null });
    vi.spyOn(config, "lireConfig").mockReturnValue({ ...config.lireConfig(), DJAZAI_ACCES: "equipe" });
    expect(await (await direct("pharmacies oran")).json()).toEqual({ reponse: null });
  });
});

describe("DjazAI : question posée depuis une fiche", () => {
  it("répond sans IA sur la donnée affichée, et la nomme au modèle sinon", async () => {
    decor();
    expect(await (await demander("Combien à Oran ?", { dataset: "pharmacies" }, null)).json()).toMatchObject({ mode: "directe", zone: "31" });
    await demander("Résume-moi cette donnée", { dataset: "pharmacies" });
    expect(JSON.stringify(vers("/v1/responses")[0].corps)).toContain("Question posée depuis la fiche « Pharmacies d'Algérie » (pharmacies)");
  });
});

describe("DjazAI : partage d'une réponse", () => {
  const partager = (corps: object) =>
    app.request("/v1/assistant/share", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": `203.0.113.${ip++}` }, body: JSON.stringify(corps) });
  const aPartager = async (question = "Combien de pharmacies à Oran ?") => {
    const { answer_markdown, sources, zone, partage } = await (await demander(question, {}, null)).json();
    return { question, answer_markdown, slugs: sources.map((source: { id: string }) => source.id), zone, ...partage };
  };
  /** Table des partages simulée, par-dessus le décor. */
  function avecTable(retire = false) {
    decor();
    const base = globalThis.fetch;
    const lignes = new Map<string, Record<string, unknown>>();
    vi.stubGlobal("fetch", async (entree: RequestInfo | URL, options?: RequestInit) => {
      const url = new URL(String(entree instanceof Request ? entree.url : entree));
      if (url.pathname !== "/rest/v1/djazai_partages") return base(entree, options);
      if (options?.method === "POST") {
        const ligne = JSON.parse(String(options.body));
        lignes.set(ligne.id, { ...ligne, cree_le: "2026-12-23T10:00:00Z" });
        return json(null, 201);
      }
      const ligne = lignes.get(url.searchParams.get("id")!.slice(3));
      return json(ligne && !retire ? [ligne] : []);
    });
    return lignes;
  }
  const lire = (chemin: string) => app.request(`/v1/assistant/shared/${chemin}`, { headers: { "x-real-ip": `203.0.113.${ip++}` } });

  it("crée une page à partir de la réponse signée, sans compte, avec toujours le même lien", async () => {
    const lignes = avecTable();
    const corps = await aPartager();
    const { id } = await (await partager(corps)).json();
    expect(id).toMatch(/^[a-z2-7]{12}$/);
    expect((await (await partager(corps)).json()).id).toBe(id);
    expect(Object.keys(lignes.get(id)!).sort()).toEqual(["cree_le", "ia", "id", "langue", "question", "reponse", "slugs", "zone"]);
    const page = await lire(id);
    expect(page.headers.get("CDN-Cache-Control")).toBe("max-age=600");
    expect(await page.json()).toMatchObject({ id, question: corps.question, ia: false, zone: "31", sources: [{ id: "pharmacies" }] });
  });

  it("question posée depuis une fiche : le nom de la donnée passe devant, et la signature le couvre", async () => {
    avecTable();
    const { answer_markdown, sources, zone, partage } = await (await demander("Combien à Oran ?", { dataset: "pharmacies" }, null)).json();
    expect(partage.question).toMatch(/^Pharmacies.* · Combien à Oran \?$/);
    const corps = { answer_markdown, slugs: sources.map((source: { id: string }) => source.id), zone, ...partage };
    expect((await partager(corps)).status).toBe(200);
    expect((await partager({ ...corps, question: "Combien à Oran ?" })).status).toBe(403);
  });

  it("refuse une réponse modifiée ou inventée", async () => {
    const lignes = avecTable();
    const corps = await aPartager();
    for (const faux of [{ answer_markdown: corps.answer_markdown.replace("137", "999") }, { question: "Autre question ?" }, { ia: true }, { signature: "0".repeat(64) }, { signature: "x" }]) {
      const reponse = await partager({ ...corps, ...faux });
      expect([reponse.status, (await reponse.json()).code]).toEqual([403, "invalid_signature"]);
    }
    expect(lignes.size).toBe(0);
  });

  it("ne propose pas de partager une question avec un email ou un numéro", async () => {
    decor({ modele: () => reponseModele({ answer_markdown: "Voici [[pharmacies]].", cited_slugs: ["pharmacies"], image_slugs: [] }) });
    expect((await (await demander("Pharmacies de a@b.dz ?")).json()).partage).toBeNull();
    expect((await (await demander("Pharmacies près du 0550 12 34 56 ?")).json()).partage).toBeNull();
    expect((await (await demander(OUVERTE)).json()).partage).toMatchObject({ ia: true });
  });

  it("une page retirée par l'équipe ne s'ouvre plus et ne se recrée pas", async () => {
    avecTable(true);
    const reponse = await partager(await aPartager());
    expect([reponse.status, (await reponse.json()).code]).toEqual([403, "share_removed"]);
    expect((await lire("abcdefghijkl")).status).toBe(404);
    expect((await lire("PAS-UN-ID")).status).toBe(400);
  });

  it("donne aux réseaux sociaux un titre, la réserve et l'image, dans les deux formats", async () => {
    avecTable();
    const { id } = await (await partager(await aPartager())).json();
    const html = await (await lire(`${id}/share`)).text();
    expect(html).toContain('property="og:title" content="Combien de pharmacies à Oran ?"');
    expect(html).toContain("Recensement partiel");
    expect(html).toContain(`https://data-dz.com/djazai/answers/${id}?lng=fr`);
    expect(html).toContain('name="robots" content="noindex"');
    for (const [format, largeur, hauteur] of [["lien", 1200, 630], ["post", 1080, 1350]] as const) {
      const image = await lire(`${id}/preview.png?format=${format}`);
      expect(image.headers.get("content-type")).toBe("image/png");
      const octets = Buffer.from(await image.arrayBuffer());
      expect([octets.readUInt32BE(16), octets.readUInt32BE(20)]).toEqual([largeur, hauteur]);
    }
  });
});

describe("DjazAI : changer de modèle", () => {
  it("n'envoie jamais la clé OpenAI à un autre serveur", () => {
    const base = config.lireConfig();
    expect(reglagesFournisseur(base)).toEqual({ url: URL_OPENAI, cle: "cle-de-test", configure: true });
    expect(reglagesFournisseur({ ...base, DJAZAI_URL: "https://modele.exemple.dz/v1/" })).toEqual({ url: "https://modele.exemple.dz/v1", cle: undefined, configure: true });
    expect(reglagesFournisseur({ ...base, OPENAI_API_KEY: undefined }).configure).toBe(false);
  });
});
