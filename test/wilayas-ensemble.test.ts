import { afterEach, expect, it, vi } from "vitest";

Object.assign(process.env, {
  SUPABASE_URL: "https://exemple.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  R2_ACCOUNT_ID: "compte", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "secret",
});
const { chargerChiffresWilayas, empreinteEnsemble } = await import("../src/lib/wilayas.js");

const donnee = (sha256: string, titre = "Pharmacies") => ({
  slug: "pharmacies", titre: { fr: titre }, categorie_slug: "sante", sources: null,
  versions: { fichiers: [{ nom: "pharmacies", format: "json", cle_stockage: "json/p.json", principal: true, taille_octets: 10, sha256 }] },
});
afterEach(() => vi.unstubAllGlobals());

it("l'empreinte change avec un fichier, un titre ou une donnée en plus", () => {
  const empreintes = [[donnee("a")], [donnee("b")], [donnee("a", "Officines")], [donnee("a"), { ...donnee("a"), slug: "autre" }]].map((liste) => empreinteEnsemble(liste as never));
  expect(new Set(empreintes).size).toBe(4);
  expect(empreinteEnsemble([donnee("a")] as never)).toBe(empreintes[0]);
});

it("une instance qui démarre relit le résultat rangé en une seule lecture", async () => {
  const lectures: string[] = [];
  const range = { genere_le: "2026-12-23", complet: true, population_source: null, wilayas: [], donnees: [] };
  vi.stubGlobal("fetch", async (entree: RequestInfo | URL) => {
    const url = String(entree instanceof Request ? entree.url : entree);
    if (url.includes("/rest/v1/datasets")) return new Response(JSON.stringify([donnee("a")]), { headers: { "content-type": "application/json" } });
    lectures.push(new URL(url).pathname);
    return new Response(JSON.stringify(range));
  });
  expect(await chargerChiffresWilayas()).toEqual(range);
  expect(lectures).toEqual([`/data-dz/exports/wilayas/ensemble/${empreinteEnsemble([donnee("a")] as never)}.json`]);
});
