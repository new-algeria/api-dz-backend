import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { appels, etat } = vi.hoisted(() => ({
  appels: { session: 0, droits: 0, insertions: [] as { table: string; ligne: unknown }[] },
  etat: { role: "admin", restreinte: false, formats: ["3tz"] as string[] },
}));

/** Faux Supabase : `jeton-admin` et `jeton-membre` sont des sessions valides, seul le rôle change. */
vi.mock("../src/lib/supabase.js", () => {
  const donnee = () => ({
    id: "1", slug: "ville", statut: "brouillon", diffusion_restreinte: etat.restreinte, sources: { slug: "google" },
    versions: { numero: "1.0.0", fichiers: etat.formats.map((format) => ({ nom: "modele-3d-alger", format, cle_stockage: `datasets/ville/1/a.${format}`, taille_octets: 9, sha256: "abc" })) },
  });
  const requete = (table: string) => {
    const resultat = () => {
      if (table === "profils") {
        appels.droits++;
        return { data: { role: etat.role, roles: null }, error: null };
      }
      return { data: table === "datasets" ? donnee() : { id: "v2" }, error: null };
    };
    const chaine: Record<string, unknown> = {
      maybeSingle: async () => resultat(),
      single: async () => resultat(),
      insert: (ligne: unknown) => (appels.insertions.push({ table, ligne }), chaine),
      then: (suite: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(suite),
    };
    for (const nom of ["select", "eq", "neq", "update", "delete", "is", "in", "order"]) chaine[nom] = () => chaine;
    return chaine;
  };
  return {
    supabaseAdmin: () => ({ from: requete }),
    supabasePublic: () => ({
      from: requete,
      auth: { getUser: async (jeton: string) => (appels.session++, jeton.startsWith("jeton-") ? { data: { user: { id: jeton } }, error: null } : { data: { user: null }, error: { message: "x" } }) },
    }),
  };
});
vi.mock("../src/lib/r2.js", async (original) => ({
  ...(await original<object>()),
  infosObjet: async () => ({ taille: 9 }),
  lireObjet: async () => new Response("contenu"),
}));
vi.mock("../src/lib/modele-3d.js", () => ({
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
  Object.assign(appels, { session: 0, droits: 0, insertions: [] });
  Object.assign(etat, { role: "admin", restreinte: false, formats: ["3tz"] });
});
afterEach(() => vi.restoreAllMocks());

describe("aperçu 3D d'une donnée non publiée", () => {
  const LISTE = "/v1/admin/datasets/ville/3d";

  it("liste les modèles puis sert leurs tuiles, en vérifiant la session une seule fois pour toutes", async () => {
    const app = await charger();
    const liste = (await (await app.request(LISTE, avec("jeton-admin"))).json()) as { data: { id: string; url: string }[] };
    expect(liste.data).toEqual([{ id: "modele-3d-alger", taille: 9, url: expect.stringMatching(/\/v1\/admin\/datasets\/ville\/3d\/modele-3d-alger\/[0-9a-f]{16}\/tileset\.json$/) }]);
    const chemin = new URL(liste.data[0].url).pathname;
    appels.session = appels.droits = 0;
    const tuiles = await Promise.all(["tileset.json", "1_2_.glb", "1_2_0.glb", "1_2_1.glb"].map((nom) => app.request(chemin.replace("tileset.json", nom), avec("jeton-admin"))));
    expect(tuiles.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect([appels.session, appels.droits]).toEqual([1, 1]);
    expect(tuiles[1].headers.get("content-type")).toBe("model/gltf-binary");
    expect(tuiles[1].headers.get("cache-control")).toContain("no-store");
    expect(tuiles[1].headers.get("access-control-allow-origin")).toBe("https://data-dz.com");
  });

  it("refuse la liste et les tuiles sans session, avec une fausse session ou sans la permission", async () => {
    const app = await charger();
    const url = ((await (await app.request(LISTE, avec("jeton-admin"))).json()) as { data: { url: string }[] }).data[0].url;
    const chemin = new URL(url).pathname;
    expect((await app.request(chemin, avec("jeton-admin"))).status).toBe(200);
    etat.role = "membre";
    for (const adresse of [LISTE, chemin, "/v1/admin/datasets/ville"]) {
      expect((await app.request(adresse, avec())).status, adresse).toBe(401);
      expect((await app.request(adresse, avec("faux"))).status, adresse).toBe(401);
      expect((await app.request(adresse, avec("jeton-membre"))).status, adresse).toBe(403);
    }
  });

  it("répond à la question préalable du navigateur (en-tête Authorization)", async () => {
    const app = await charger();
    const reponse = await app.request(`${LISTE}/modele-3d-alger/${"0".repeat(16)}/tileset.json`, {
      method: "OPTIONS",
      headers: { origin: "https://data-dz.com", "access-control-request-method": "GET", "access-control-request-headers": "authorization" },
    });
    expect(reponse.status).toBe(204);
    expect(reponse.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("authorization");
  });

  it("rien pour une donnée sans modèle 3D, 403 pour une donnée non redistribuable, 404 pour une ancienne adresse", async () => {
    const app = await charger();
    expect((await app.request(`${LISTE}/modele-3d-alger/${"0".repeat(16)}/tileset.json`, avec("jeton-admin"))).status).toBe(404);
    etat.formats = ["json"];
    expect(await (await app.request(LISTE, avec("jeton-admin"))).json()).toEqual({ data: [] });
    etat.restreinte = true;
    expect((await app.request(LISTE, avec("jeton-admin"))).status).toBe(403);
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
