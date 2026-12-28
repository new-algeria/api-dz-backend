import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { FicheApercu } from "../src/lib/partage.js";

beforeAll(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "https://exemple.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    R2_ACCOUNT_ID: "compte",
    R2_ACCESS_KEY_ID: "id",
    R2_SECRET_ACCESS_KEY: "secret",
  });
});

afterEach(() => vi.unstubAllGlobals());

const module = new URL("../src/lib/image-apercu.ts", import.meta.url);

describe("fichiers lus par l'image d'aperçu", () => {
  // Vercel ne met dans la fonction que les fichiers dont l'adresse est écrite en entier dans le code.
  const adresses = [...readFileSync(module, "utf8").matchAll(/readFile\(new URL\("([^"]+)", import\.meta\.url\)\)/g)].map(([, adresse]) => new URL(adresse!, module));

  it("existent tous à l'endroit référencé", () => {
    expect(adresses).toHaveLength(4);
    for (const adresse of adresses) expect(existsSync(adresse), adresse.pathname).toBe(true);
  });

  it("comprennent le hb.wasm du harfbuzzjs que satori charge vraiment", () => {
    const deSatori = createRequire(createRequire(import.meta.url).resolve("satori"));
    const attendu = realpathSync(deSatori.resolve("harfbuzzjs/hb.wasm"));
    expect(adresses.filter(existsSync).map((adresse) => realpathSync(adresse))).toContain(attendu);
  });
});

describe("imageApercu", () => {
  it("rend un vrai PNG de 1200 × 630", async () => {
    // Pas d'appel réseau : l'illustration manque, le logo la remplace.
    vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
    const { imageApercu } = await import("../src/lib/image-apercu.js");
    const { default: sharp } = await import("sharp");
    const fiche = { slug: "pharmacies", titre: { fr: "Pharmacies d'Algérie" }, description: null, versions: null, categories: null, sources: null, licences: null };
    const png = Buffer.from(await imageApercu(fiche as unknown as FicheApercu, "fr"));
    // Décodage complet : un fichier coupé ou abîmé lève une erreur.
    const { info } = await sharp(png, { failOn: "warning" }).raw().toBuffer({ resolveWithObject: true });
    expect((await sharp(png).metadata()).format).toBe("png");
    expect([info.width, info.height]).toEqual([1200, 630]);
  });
});
