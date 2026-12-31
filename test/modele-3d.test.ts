import { crc32, deflateRawSync, gunzipSync } from "node:zlib";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { lireTuile, NOM_TUILE, typeTuile } from "../src/lib/modele-3d.js";
import { ressourcesDe } from "../src/lib/catalogue.js";

/** Petit zip, comme ceux de scripts/batiments-3d/tuiles.py. `bourrage` : entrées en plus, pour un long répertoire. */
function zip(entrees: Record<string, string>, bourrage = 0): Uint8Array {
  const locales: Buffer[] = [];
  const repertoire: Buffer[] = [];
  let position = 0;
  const toutes = Object.entries(entrees);
  for (let i = 0; i < bourrage; i++) toutes.push([`tuile-${i}-${"x".repeat(60)}.glb`, "x"]);
  for (const [nom, texte] of toutes) {
    const brut = Buffer.from(texte);
    const stocke = nom.startsWith("@");
    const contenu = stocke ? brut : deflateRawSync(brut);
    const locale = Buffer.alloc(30);
    locale.writeUInt32LE(0x04034b50, 0);
    locale.writeUInt16LE(nom.length, 26);
    const centrale = Buffer.alloc(46);
    centrale.writeUInt32LE(0x02014b50, 0);
    centrale.writeUInt16LE(stocke ? 0 : 8, 10);
    centrale.writeUInt32LE(crc32(brut), 16);
    centrale.writeUInt32LE(contenu.length, 20);
    centrale.writeUInt32LE(brut.length, 24);
    centrale.writeUInt16LE(nom.length, 28);
    centrale.writeUInt32LE(position, 42);
    locales.push(locale, Buffer.from(nom), contenu);
    repertoire.push(centrale, Buffer.from(nom));
    position += 30 + nom.length + contenu.length;
  }
  const table = Buffer.concat(repertoire);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(toutes.length, 10);
  fin.writeUInt32LE(table.length, 12);
  fin.writeUInt32LE(position, 16);
  return new Uint8Array(Buffer.concat([...locales, table, fin]));
}

/** R2 simulé : renvoie les plages demandées et les note. */
function stockage(octets: Uint8Array) {
  const plages: string[] = [];
  const lire = async (_cle: string, plage: string) => {
    plages.push(plage);
    const [, debut, fin] = plage.match(/^bytes=(\d*)-(\d*)$/)!;
    if (debut === "") return octets.slice(Math.max(0, octets.length - Number(fin)));
    return octets.slice(Number(debut), Number(fin) + 1);
  };
  return { plages, lire };
}

const TILESET = JSON.stringify({ asset: { version: "1.1" }, root: { children: Array.from({ length: 50 }, (_, i) => i) } });
const texte = (octets: Uint8Array) => new TextDecoder().decode(octets);

describe("lecture d'une tuile dans un .3tz", () => {
  it("rend un gzip valide sans recompresser, ou le contenu si le client ne lit pas le gzip", async () => {
    const { lire } = stockage(zip({ "tileset.json": TILESET, "1_2_.glb": "glTF…" }));
    const compresse = await lireTuile("a/1.3tz", "tileset.json", true, lire);
    expect(compresse.gzip).toBe(true);
    expect(texte(gunzipSync(compresse.corps))).toBe(TILESET); // vérifie aussi la somme de contrôle et la taille
    expect(await lireTuile("a/1.3tz", "tileset.json", false, lire).then((t) => [t.gzip, texte(t.corps)])).toEqual([false, TILESET]);
  });

  it("ne lit l'index qu'une fois, puis une petite plage par tuile", async () => {
    const { lire, plages } = stockage(zip({ "tileset.json": TILESET, "1_2_.glb": "glTF…" }));
    await Promise.all([lireTuile("a/2.3tz", "tileset.json", true, lire), lireTuile("a/2.3tz", "1_2_.glb", true, lire)]);
    await lireTuile("a/2.3tz", "1_2_.glb", true, lire);
    expect(plages.filter((p) => p.startsWith("bytes=-"))).toHaveLength(1);
    expect(plages).toHaveLength(4);
  });

  it("va chercher un répertoire trop long pour la première lecture", async () => {
    const { lire, plages } = stockage(zip({ "tileset.json": TILESET }, 3000));
    expect(texte(gunzipSync((await lireTuile("a/3.3tz", "tileset.json", true, lire)).corps))).toBe(TILESET);
    expect(plages).toHaveLength(3);
  });

  it("sert aussi le sol du mode réaliste, et rien d'autre qu'un nom de tuile", () => {
    expect(["tileset.json", "1_2_03.glb", "sol.json", "sol_14_8423_6391.webp", "sol_14_8423_6391.json"].map((nom) => NOM_TUILE.test(nom) && typeTuile(nom))).toEqual([
      "application/json", "model/gltf-binary", "application/json", "image/webp", "application/json",
    ]);
    for (const nom of ["../secret.json", "a/b.glb", "a.html", "a.webp.exe", ".webp"]) expect(NOM_TUILE.test(nom)).toBe(false);
  });

  it("tuile absente : 404 ; fichier abîmé : erreur, et l'échec n'est pas gardé", async () => {
    const { lire } = stockage(zip({ "tileset.json": TILESET }));
    await expect(lireTuile("a/4.3tz", "autre.glb", true, lire)).rejects.toMatchObject({ statut: 404 });
    await expect(lireTuile("a/5.3tz", "tileset.json", true, stockage(new Uint8Array(500)).lire)).rejects.toThrow("illisible");
    await expect(lireTuile("a/5.3tz", "tileset.json", true, lire)).resolves.toMatchObject({ gzip: true });
  });
});

describe("modèle 3D dans la fiche et l'API", () => {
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
  const fichier = (nom: string, format: string, sha256 = "abc") => ({ nom, format, cle_stockage: `datasets/batiments-3d/1/${nom}.${format}`, principal: false, taille_octets: 10, sha256 });

  it("donne l'adresse du tileset, qui change avec le fichier, et seulement le format d'origine à télécharger", () => {
    const [ressource] = ressourcesDe("batiments-3d", [fichier("modele-3d-alger", "3tz")] as never);
    expect(ressource.fichiers[0].tileset).toMatch(/^https:\/\/api\.data-dz\.com\/v1\/datasets\/batiments-3d\/3d\/modele-3d-alger\/[0-9a-f]{16}\/tileset\.json$/);
    expect(ressource.telechargements.map((t) => [t.format, t.natif])).toEqual([["3tz", true]]);
    const [maquette] = ressourcesDe("batiments-3d", [fichier("centre-alger", "stl"), fichier("centre-alger", "glb"), fichier("centre-alger", "obj")] as never);
    expect(maquette.fichiers[0].tileset).toBeUndefined();
    expect(maquette.telechargements.map((t) => [t.format, t.natif])).toEqual([["glb", true], ["obj", true], ["stl", true]]);
    const [autre] = ressourcesDe("batiments-3d", [fichier("modele-3d-alger", "3tz", "def")] as never);
    expect(autre.fichiers[0].tileset).not.toBe(ressource.fichiers[0].tileset);
  });

  it("un tableau garde toutes ses conversions, un calendrier ne change pas", () => {
    const formats = (format: string) => ressourcesDe("a", [fichier("a", format)] as never)[0].telechargements.map((t) => t.format);
    expect(formats("json")).toEqual(["csv", "xlsx", "json", "geojson"]);
    expect(formats("ics")).toEqual(["csv", "xlsx", "json", "geojson"]);
    expect(formats("parquet")).toEqual(["parquet"]);
  });

  it("sert les tuiles : gzip, cache long, ancienne adresse et donnée restreinte refusées", async () => {
    const archive = zip({ "tileset.json": TILESET, "1_2_.glb": "glTF…" });
    let restreinte = false;
    vi.stubGlobal("fetch", async (entree: RequestInfo | URL, init?: RequestInit) => {
      const requete = new Request(entree, init);
      if (requete.url.includes("supabase")) {
        return Response.json([{ id: "1", slug: "batiments-3d", titre: { fr: "x" }, diffusion_restreinte: restreinte, versions: { fichiers: [fichier("modele-3d-alger", "3tz")] } }]);
      }
      const [, debut, fin] = requete.headers.get("range")!.match(/^bytes=(\d*)-(\d*)$/)!;
      return new Response(debut === "" ? archive.slice(Math.max(0, archive.length - Number(fin))) : archive.slice(Number(debut), Number(fin) + 1), { status: 206 });
    });
    const { default: app } = await import("../src/index.js");
    const adresse = new URL(ressourcesDe("batiments-3d", [fichier("modele-3d-alger", "3tz")] as never)[0].fichiers[0].tileset!).pathname;
    const reponse = await app.request(adresse, { headers: { "accept-encoding": "gzip, br" } });
    expect(reponse.status).toBe(200);
    expect(reponse.headers.get("content-encoding")).toBe("gzip");
    expect(reponse.headers.get("cache-control")).toContain("immutable");
    expect(reponse.headers.get("access-control-allow-origin")).toBe("*");
    expect(texte(gunzipSync(new Uint8Array(await reponse.arrayBuffer())))).toBe(TILESET);
    const tuile = await app.request(adresse.replace("tileset.json", "1_2_.glb"));
    expect([tuile.headers.get("content-type"), await tuile.text()]).toEqual(["model/gltf-binary", "glTF…"]);

    expect((await app.request(adresse.replace(/[0-9a-f]{16}/, "0".repeat(16)))).status).toBe(404);
    expect((await app.request(adresse.replace("tileset.json", "..%2Fsecret.json"))).status).toBe(400);
    restreinte = true;
    // Le modèle ouvert reste lisible une minute : on demande une autre version pour relire la donnée.
    expect((await app.request(adresse.replace(/[0-9a-f]{16}/, "1".repeat(16)))).status).toBe(403);
    vi.unstubAllGlobals();
  });
});
