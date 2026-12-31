import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { appels, etat } = vi.hoisted(() => ({
  appels: { session: 0, droits: 0, rpc: [] as string[], insertions: [] as { table: string; ligne: unknown }[] },
  etat: { role: "admin", restreinte: false, formats: ["3tz"] as string[] },
}));

/** Faux Supabase : `jeton-admin` et `jeton-membre` sont des sessions valides, seul le rôle change. */
vi.mock("../src/lib/supabase.js", () => {
  const donnee = () => ({
    id: "1", slug: "ville", titre: { fr: "Ville" }, statut: "brouillon", diffusion_restreinte: etat.restreinte, sources: { slug: "google", nom: "Google" },
    versions: { numero: "1.0.0", fichiers: etat.formats.map((format, i) => ({ nom: "modele-3d-alger", principal: i === 0, format, cle_stockage: `datasets/ville/1/a.${format}`, taille_octets: 9, sha256: "abc" })) },
  });
  const rpc = async (nom: string) => (appels.rpc.push(nom), { data: null, error: null });
  /** `publique` : le client du visiteur, à qui la RLS cache un brouillon. */
  const requete = (table: string, publique = false) => {
    const resultat = () => {
      if (table === "profils") {
        appels.droits++;
        return { data: { role: etat.role, roles: null }, error: null };
      }
      if (publique && table === "datasets") return { data: null, error: null };
      return { data: table === "datasets" ? donnee() : { id: "v2" }, error: null };
    };
    const chaine: Record<string, unknown> = {
      maybeSingle: async () => resultat(),
      single: async () => resultat(),
      insert: (ligne: unknown) => (appels.insertions.push({ table, ligne }), chaine),
      then: (suite: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(suite),
    };
    for (const nom of ["select", "eq", "neq", "update", "delete", "is", "in", "order", "contains", "limit"]) chaine[nom] = () => chaine;
    return chaine;
  };
  return {
    supabaseAdmin: () => ({ from: (table: string) => requete(table), rpc }),
    supabasePublic: () => ({
      from: (table: string) => requete(table, true),
      rpc,
      auth: { getUser: async (jeton: string) => (appels.session++, jeton.startsWith("jeton-") ? { data: { user: { id: jeton } }, error: null } : { data: { user: null }, error: { message: "x" } }) },
    }),
  };
});
vi.mock("../src/lib/r2.js", async (original) => ({
  ...(await original<object>()),
  infosObjet: async () => ({ taille: 9 }),
  lireObjet: async () => new Response(JSON.stringify([{ nom: "Oran", n: 2 }, { nom: "Alger", n: 1 }])),
}));
vi.mock("../src/lib/modele-3d.js", async (original) => ({
  ...(await original<typeof import("../src/lib/modele-3d.js")>()),
  lireTuile: async (_cle: string, tuile: string) => ({ corps: new TextEncoder().encode(tuile), gzip: false }),
}));

const charger = async () => (await import("../src/index.js")).default;
const avec = (jeton?: string) => ({ headers: { origin: "https://data-dz.com", ...(jeton ? { authorization: `Bearer ${jeton}` } : {}) } });

beforeEach(() => {
  vi.resetModules();
  Object.assign(process.env, {
    SUPABASE_URL: "https://exemple.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test", SUPABASE_SECRET_KEY: "sb_secret_test",
    R2_ACCOUNT_ID: "compte", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "secret", URL_API: "https://api.data-dz.com",
    CLE_SYNCHRO: "c".repeat(40), ORIGINES_ADMIN: "https://data-dz.com",
  });
  Object.assign(appels, { session: 0, droits: 0, rpc: [], insertions: [] });
  Object.assign(etat, { role: "admin", restreinte: false, formats: ["3tz"] });
});
afterEach(() => vi.restoreAllMocks());

describe("aperçu d'une donnée non publiée", () => {
  const BASE = "/v1/admin/datasets/ville";
  type Fiche = { statut: string; titre: unknown; ressources: { nom: string; telechargements: { format: string }[]; fichiers: { format: string; url: string; tileset?: string }[] }[] };
  const lireFiche = async (app: Awaited<ReturnType<typeof charger>>) => (await (await app.request(`${BASE}/preview`, avec("jeton-admin"))).json()) as Fiche;

  it("donne la fiche publique avec son statut, des liens signés et des tuiles derrière la session", async () => {
    etat.formats = ["json", "3tz"];
    const reponse = await (await charger()).request(`${BASE}/preview`, avec("jeton-admin"));
    expect(reponse.status).toBe(200);
    expect(reponse.headers.get("cache-control")).toContain("no-store");
    const texte = await reponse.text();
    expect(texte).not.toContain("cle_stockage");
    const fiche = JSON.parse(texte) as Fiche;
    expect(fiche).toMatchObject({ slug: "ville", statut: "brouillon", titre: { fr: "Ville" } });
    const [json, modele] = ["json", "3tz"].map((format) => fiche.ressources[0].fichiers.find((f) => f.format === format)!);
    expect(new URL(json.url).pathname).toMatch(/a\.json$/);
    expect(new URL(json.url).searchParams.get("X-Amz-Expires")).toBe("3600");
    expect(new URL(json.url).searchParams.get("response-content-disposition")).toContain("inline");
    expect(modele.tileset).toMatch(/\/v1\/admin\/datasets\/ville\/3d\/modele-3d-alger\/[0-9a-f]{16}\/tileset\.json$/);
  });

  it("lit les lignes, l'échantillon et le lien de téléchargement, sans rien compter", async () => {
    etat.formats = ["json"];
    const app = await charger();
    const lignes = await (await app.request(`${BASE}/data?file=modele-3d-alger&sort=n&limit=1`, avec("jeton-admin"))).json();
    expect(lignes).toMatchObject({ data: [{ nom: "Alger", n: 1 }], pagination: { total: 2 } });
    expect(await (await app.request(`${BASE}/sample?n=1`, avec("jeton-admin"))).json()).toEqual({ fichier: "modele-3d-alger", data: [{ nom: "Oran", n: 2 }] });
    const lien = await app.request(`${BASE}/download-link?format=json`, { method: "POST", ...avec("jeton-admin") });
    expect(lien.status).toBe(200);
    expect(((await lien.json()) as { url: string }).url).toContain("X-Amz-Signature");
    expect(appels.rpc).toEqual([]);
  });

  it("reste introuvable par les routes publiques", async () => {
    etat.formats = ["json", "3tz"];
    const app = await charger();
    await app.request(`${BASE}/data`, avec("jeton-admin"));
    const tuile = new URL((await lireFiche(app)).ressources[0].fichiers.find((f) => f.tileset)!.tileset!).pathname;
    expect((await app.request(tuile, avec("jeton-admin"))).status).toBe(200);
    for (const chemin of ["/v1/datasets/ville", "/v1/datasets/ville/data", "/v1/datasets/ville/sample", "/v1/datasets/ville/download?format=json", tuile.replace("/admin", "")]) {
      expect((await app.request(chemin, avec("jeton-admin"))).status, chemin).toBe(404);
    }
    expect((await app.request("/v1/datasets/ville/download-link?format=json", { method: "POST", ...avec("jeton-admin") })).status).toBe(404);
  });

  it("sert les tuiles 3D en vérifiant la session une seule fois pour toutes", async () => {
    const app = await charger();
    const chemin = new URL((await lireFiche(app)).ressources[0].fichiers[0].tileset!).pathname;
    appels.session = appels.droits = 0;
    const tuiles = await Promise.all(["tileset.json", "1_2_.glb", "1_2_0.glb", "1_2_1.glb"].map((nom) => app.request(chemin.replace("tileset.json", nom), avec("jeton-admin"))));
    expect(tuiles.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect([appels.session, appels.droits]).toEqual([1, 1]);
    expect(tuiles[1].headers.get("content-type")).toBe("model/gltf-binary");
    expect(tuiles[1].headers.get("cache-control")).toContain("no-store");
    expect(tuiles[1].headers.get("access-control-allow-origin")).toBe("https://data-dz.com");
  });

  it("refuse tout sans session, avec une fausse session ou sans la permission", async () => {
    const app = await charger();
    const chemin = new URL((await lireFiche(app)).ressources[0].fichiers[0].tileset!).pathname;
    expect((await app.request(chemin, avec("jeton-admin"))).status).toBe(200);
    etat.role = "membre";
    for (const [adresse, method] of [[`${BASE}/preview`, "GET"], [`${BASE}/data`, "GET"], [`${BASE}/sample`, "GET"], [`${BASE}/download-link`, "POST"], [chemin, "GET"], [BASE, "GET"]]) {
      expect((await app.request(adresse, { method, ...avec() })).status, adresse).toBe(401);
      expect((await app.request(adresse, { method, ...avec("faux") })).status, adresse).toBe(401);
      expect((await app.request(adresse, { method, ...avec("jeton-membre") })).status, adresse).toBe(403);
    }
  });

  it("répond à la question préalable du navigateur (en-tête Authorization)", async () => {
    const app = await charger();
    const reponse = await app.request(`${BASE}/3d/modele-3d-alger/${"0".repeat(16)}/tileset.json`, {
      method: "OPTIONS",
      headers: { origin: "https://data-dz.com", "access-control-request-method": "GET", "access-control-request-headers": "authorization" },
    });
    expect(reponse.status).toBe(204);
    expect(reponse.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("authorization");
  });

  it("aucun fichier pour une donnée non redistribuable, 404 pour l'ancienne adresse d'un modèle", async () => {
    const app = await charger();
    const ancienne = `${BASE}/3d/modele-3d-alger/${"0".repeat(16)}/tileset.json`;
    expect((await app.request(ancienne, avec("jeton-admin"))).status).toBe(404);
    etat.restreinte = true;
    etat.formats = ["json", "3tz"];
    expect((await lireFiche(app)).ressources).toEqual([]);
    for (const chemin of [`${BASE}/data`, `${BASE}/sample`, ancienne]) expect((await app.request(chemin, avec("jeton-admin"))).status, chemin).toBe(403);
  });
});

describe("version sans aucun tableau", () => {
  const publier = async (fichiers: { nom: string; format: string; principal?: boolean }[]) =>
    (await charger()).request("/v1/admin/datasets/ville/versions", {
      method: "POST",
      headers: { authorization: `Bearer ${"c".repeat(40)}`, "content-type": "application/json" },
      body: JSON.stringify({ fichiers: fichiers.map((f) => ({ ...f, cle: `datasets/ville/2/${f.nom}.${f.format}` })) }),
    });

  it("accepte une donnée faite seulement de modèles 3D : ni lignes, ni colonnes, ni aperçu", async () => {
    const reponse = await publier([{ nom: "modele-3d-alger", format: "3tz", principal: true }, { nom: "modele-3d-oran", format: "3tz", principal: false }]);
    expect(reponse.status).toBe(201);
    expect(await reponse.json()).toMatchObject({ nb_lignes: null, colonnes: [], fichiers: 2 });
    expect(appels.insertions.find((i) => i.table === "versions")?.ligne).toMatchObject({ nb_lignes: null, colonnes: [], apercu: [] });
  });

  it("refuse toujours un modèle 3D principal à côté d'un tableau", async () => {
    expect((await publier([{ nom: "a", format: "3tz", principal: true }, { nom: "b", format: "json", principal: false }])).status).toBe(400);
  });
});
