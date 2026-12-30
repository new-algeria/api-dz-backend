import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Fausse API : garde les fichiers en ligne et note les versions publiées. */
const enLigne = new Map<string, string>();
const versions: Record<string, unknown>[] = [];
const rapports: { statut: string; resume: string; rapport: Record<string, unknown> }[] = [];
let existe = false;

vi.mock("../scripts/osm/api.js", () => ({
  ErreurAppel: class extends Error {},
  ClientApi: class {
    async rapporter(_code: string, corps: (typeof rapports)[number]) {
      rapports.push(corps);
    }
    async enregistrerDonnee() {
      const creee = !existe;
      existe = true;
      return { creee };
    }
    async lireFichier(_slug: string, nom: string, format: string) {
      return enLigne.get(`${nom}.${format}`) ?? null;
    }
    async lireDonnee() {
      return { fichiers: [...enLigne].map(([cle, contenu]) => ({ nom: cle.split(".")[0], format: cle.split(".")[1], sha256: createHash("sha256").update(contenu).digest("hex") })) };
    }
    async envoyerFichier(_slug: string, nom: string, contenu: string, format: string) {
      enLigne.set(`${nom}.${format}`, contenu);
      return `cle/${nom}.${format}`;
    }
    async publierVersion(_slug: string, corps: Record<string, unknown>) {
      versions.push(corps);
      return { numero: `1.${versions.length - 1}.0`, nb_lignes: 1 };
    }
  },
}));
const { lancerPublication } = await import("../scripts/commun/publication.js");

const argv = process.argv;
let dossier: string;
const ecrire = (nom: string, contenu: unknown) => writeFile(join(dossier, nom), JSON.stringify(contenu));

const lancer = (avecAutre = true) =>
  lancerPublication<{ nb_lignes: Record<string, number> }>({
    code: "test",
    slug: "test",
    migration: "0",
    libelle: "le test",
    fichiers: [{ nom: "principal", formats: ["json"], principal: "json" }],
    ...(avecAutre ? { autresSources: [{ source_slug: "mesrs", licence_code: "non-precisee", notes: "Ministère.", fichiers: [{ nom: "ministere", formats: ["json"] as const }] }] } : {}),
    champs: () => ({ titre: { fr: "Test" } }),
    resume: () => "résumé",
  });

beforeEach(async () => {
  dossier = await mkdtemp(join(tmpdir(), "publication-"));
  enLigne.clear();
  versions.length = rapports.length = 0;
  existe = false;
  process.argv = ["node", "publier.ts", "--sortie", dossier];
  vi.stubEnv("CLE_SYNCHRO", "cle-de-test");
  vi.stubEnv("SYNCHRO_ESSAI", "");
  vi.spyOn(console, "log").mockImplementation(() => {});
  await ecrire("principal.json", [{ a: 1 }]);
  await ecrire("ministere.json", [{ b: 1 }]);
  await ecrire("rapport.json", { nb_lignes: { principal: 1, ministere: 1 } });
});

afterEach(async () => {
  process.argv = argv;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await rm(dossier, { recursive: true });
});

describe("publication commune", () => {
  it("publie une seule version sans autre source, puis rien si rien ne change", async () => {
    await ecrire("rapport.json", { nb_lignes: { principal: 1 } });
    await lancer(false);
    expect(versions).toEqual([{ notes: "résumé.", fichiers: [{ cle: "cle/principal.json", nom: "principal", format: "json", principal: true }] }]);
    expect(rapports.at(-1)).toMatchObject({ statut: "reussie", rapport: { donnees: { test: { creee: true, publiee: true, version: "1.0.0" } } } });
    await lancer(false);
    expect(versions).toHaveLength(1);
    expect(rapports.at(-1)).toMatchObject({ resume: "Inchangée : résumé.", rapport: { donnees: { test: { creee: false, publiee: false } } } });
  });

  it("publie les fichiers d'une autre source à part, jamais en principal", async () => {
    await lancer();
    expect(versions).toHaveLength(2);
    expect(versions[1]).toEqual({ source_slug: "mesrs", licence_code: "non-precisee", notes: "Ministère.", fichiers: [{ cle: "cle/ministere.json", nom: "ministere", format: "json", principal: false }] });
    // Seul le fichier du ministère change : la version de la donnée n'est pas refaite.
    await ecrire("ministere.json", [{ b: 2 }]);
    await lancer();
    expect(versions).toHaveLength(3);
    expect(versions[2]).toMatchObject({ source_slug: "mesrs" });
  });

  it("vérifie aussi le nombre de lignes des autres sources", async () => {
    await ecrire("rapport.json", { nb_lignes: { principal: 1, ministere: 5 } });
    await expect(lancer()).rejects.toThrow("ministere : 1 lignes, 5 attendues.");
    expect(versions).toHaveLength(0);
  });

  it("une donnée faite de modèles 3D : une version si l'un change, ou pour retirer les fichiers en trop", async () => {
    const lancer3D = () =>
      lancerPublication<{ nb_lignes: Record<string, number> }>({
        code: "test", slug: "test", migration: "0", libelle: "le test",
        fichiers: [{ nom: "alger", formats: ["3tz"], principal: "3tz" }, { nom: "oran", formats: ["3tz"] }],
        champs: () => ({ titre: { fr: "Test" } }),
        resume: () => "résumé",
      });
    await ecrire("rapport.json", { nb_lignes: {} });
    await writeFile(join(dossier, "alger.3tz"), Buffer.from([1, 200, 3]));
    await writeFile(join(dossier, "oran.3tz"), Buffer.from([4]));
    await lancer3D();
    expect(versions[0].fichiers).toEqual([
      { cle: "cle/alger.3tz", nom: "alger", format: "3tz", principal: true },
      { cle: "cle/oran.3tz", nom: "oran", format: "3tz", principal: false },
    ]);
    await lancer3D();
    expect(versions).toHaveLength(1);
    await writeFile(join(dossier, "oran.3tz"), Buffer.from([5]));
    await lancer3D();
    expect(versions).toHaveLength(2);
    enLigne.set("hauteurs-communes.json", "[]");
    await lancer3D();
    expect(versions).toHaveLength(3);
  });
});
