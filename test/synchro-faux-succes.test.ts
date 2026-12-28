import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientApi, ErreurAppel } from "../scripts/osm/api.js";
import { bilanPassage } from "../scripts/osm/bilan.js";

const ok = { publiee: true };
const inchangee = { publiee: false };
const refusee = { publiee: false, erreur: "GET /v1/admin/datasets/sante : 401 Authentification requise." };
const baisse = { publiee: false, anomalie: "parks : baisse de plus de 10 %" };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("bilan d'un passage OpenStreetMap", () => {
  it("29 publications refusées sur 30 : échec, et l'échéance ne bouge pas", () => {
    expect(bilanPassage([ok, ...Array(29).fill(refusee)], false)).toEqual({ statut: "echec", problemes: 29, enEchec: true });
  });
  it("une seule erreur suffit", () => {
    expect(bilanPassage([...Array(29).fill(ok), refusee], false)).toMatchObject({ statut: "echec", enEchec: true });
  });
  it("anomalie seule : partielle, mais l'Action finit en rouge", () => {
    expect(bilanPassage([ok, inchangee, baisse], false)).toEqual({ statut: "partielle", problemes: 1, enEchec: true });
  });
  it("tout va bien, ou rien n'a changé : réussie", () => {
    expect(bilanPassage([ok, inchangee], false)).toEqual({ statut: "reussie", problemes: 0, enEchec: false });
    expect(bilanPassage([], false).enEchec).toBe(false);
  });
  it("un essai rapporte les problèmes sans échouer", () => {
    expect(bilanPassage([refusee, baisse], true)).toEqual({ statut: "essai", problemes: 2, enEchec: false });
  });
});

describe("ClientApi, commun à tous les robots", () => {
  const repondre = (status: number, corps: unknown) => vi.stubGlobal("fetch", async () => Response.json(corps, { status }));
  const erreurDe = (client: ClientApi) => client.lireSynchro("test").then(() => null, (erreur: unknown) => erreur);

  it("refuse un passage planifié sans clé", () => {
    vi.stubEnv("GITHUB_EVENT_NAME", "schedule");
    expect(() => new ClientApi("https://api.exemple", null)).toThrow("CLE_SYNCHRO");
    expect(() => new ClientApi("https://api.exemple", "cle")).not.toThrow();
  });
  it.each(["pull_request", "workflow_dispatch", ""])("laisse un essai sans clé (%s)", (evenement) => {
    vi.stubEnv("GITHUB_EVENT_NAME", evenement);
    expect(new ClientApi("https://api.exemple", null).lecturePublique).toBe(true);
  });
  it("503 d'une migration absente : les robots savent quoi en faire", async () => {
    repondre(503, { code: "schema_outdated", detail: "La base n'est pas à jour." });
    expect(await erreurDe(new ClientApi("https://api.exemple", "cle"))).toBeInstanceOf(ErreurAppel);
  });
  it("503 pour une autre raison : erreur ordinaire, jamais « rien à faire »", async () => {
    repondre(503, { code: "admin_disabled", detail: "L'administration n'est pas configurée." });
    const erreur = await erreurDe(new ClientApi("https://api.exemple", "cle"));
    expect(erreur).toBeInstanceOf(Error);
    expect(erreur).not.toBeInstanceOf(ErreurAppel);
    expect((erreur as Error).message).toContain("503");
  });
  it("401 : l'erreur remonte telle quelle", async () => {
    repondre(401, { code: "unauthorized", detail: "Authentification requise." });
    expect(await erreurDe(new ClientApi("https://api.exemple", "cle"))).toMatchObject({ statut: 401 });
  });
});
