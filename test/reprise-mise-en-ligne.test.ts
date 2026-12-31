import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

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
});

const { essaiAReprendre, publierProposition, terminerProposition } = await import("../src/lib/propositions.js");
const { enParallele } = await import("../src/lib/parallele.js");

const ID = "7b0c1d9e-1111-4c2a-9f00-000000000001";
const DOSSIER = `datasets/darija/proposition-${ID}/`;
const CONTENUS: Record<string, string> = { "1-conversations.csv": "question,reponse\nwach,labas\n", "2-commentaires.csv": "texte\nmlih\nbahi\n" };
const acteur = { type: "admin", id: "a0000000-0000-4000-8000-000000000001" } as Parameters<typeof publierProposition>[1];

interface Essai { slug: string; statut: string; version_courante_id: string | null; cree_le: string }

/** Faux Supabase et faux R2 : `r2` contient les fichiers déjà copiés, `echec` fait refuser la lecture d'un fichier joint. */
function simuler({ essais = [] as Essai[], r2 = new Map<string, string>(), echec = "" } = {}) {
  const appels: { methode: string; url: string; corps: string }[] = [];
  const donnee = { id: "d1", slug: "darija", statut: "brouillon", publie_le: null, illustration_url: null, sources: { slug: "communaute", type: "communaute" } };
  const proposition = {
    id: ID, type: "nouvelle_donnee", statut: "acceptee", dataset_id: null, titre: { fr: "Darija" }, description: null, categorie_slug: null,
    licence_code: null, source_nom: null, source_url: null, mots_cles: [], wilayas: [], periode_debut: null, periode_fin: null,
    soumission_fichiers: Object.entries(CONTENUS).map(([nom, contenu], i) => ({
      chemin_stockage: `u/${ID}/${nom}`, nom_original: nom, type_mime: "text/csv", taille_octets: contenu.length, cree_le: `2026-12-27T21:0${i}:00Z`,
    })),
  };
  vi.stubGlobal("fetch", async (entree: RequestInfo | URL, init?: RequestInit) => {
    const requete = new Request(entree, { ...init, ...(init?.body ? { duplex: "half" } : {}) } as RequestInit);
    const url = decodeURIComponent(requete.url);
    const corps = ["GET", "HEAD"].includes(requete.method) ? "" : await requete.text();
    appels.push({ methode: requete.method, url, corps });
    const json = (valeur: unknown) => new Response(JSON.stringify(valeur), { status: 200, headers: { "content-type": "application/json" } });

    if (url.includes("r2.cloudflarestorage.com")) {
      const cle = new URL(url).pathname.split("/").slice(2).join("/");
      if (requete.method === "PUT") return r2.set(cle, corps), new Response(null, { status: 200 });
      const contenu = r2.get(cle);
      if (contenu === undefined) return new Response(null, { status: 404 });
      return new Response(requete.method === "HEAD" ? null : contenu, { status: 200, headers: { "content-length": String(contenu.length) } });
    }
    if (url.includes("/storage/v1/object/")) {
      const nom = url.split("/").pop()!;
      return nom === echec ? new Response('{"message":"panne"}', { status: 500 }) : new Response(CONTENUS[nom]);
    }
    if (url.includes("/rpc/")) return json(null);
    if (url.includes("/rest/v1/sources")) return json({ id: "s1" });
    if (url.includes("/soumissions")) return json(proposition);
    if (url.includes("/versions")) return json(requete.method === "POST" ? { id: "v1" } : []);
    if (url.includes("/datasets") && requete.method === "GET") {
      if (url.includes("infos_source->>soumission_id")) return json(essais);
      if (url.includes("slug=like")) return json([]);
      if (/select=version_courante_id/.test(url)) return json({ version_courante_id: null, versions: null });
      if (/select=versions/.test(url)) return json({ versions: { numero: "1.0.0", nb_lignes: 1, colonnes: [], fichiers: [{ nom: "a" }, { nom: "b" }] } });
      return json(donnee);
    }
    return json(null);
  });
  const de = (methode: string, morceau: string) => appels.filter((appel) => appel.methode === methode && appel.url.includes(morceau));
  return { de, r2 };
}

afterEach(() => vi.unstubAllGlobals());

const essai = (slug: string, champs: Partial<Essai> = {}): Essai => ({ slug, statut: "brouillon", version_courante_id: null, cree_le: "2026-12-27T21:30:00Z", ...champs });

describe("reprise d'une mise en ligne interrompue", () => {
  it("choisit l'essai le plus avancé, sinon le plus ancien", () => {
    const vides = [essai("darija-3", { cree_le: "2026-12-27T21:32:00Z" }), essai("darija", { cree_le: "2026-12-27T21:28:00Z" }), essai("darija-2")];
    expect(essaiAReprendre(vides)?.slug).toBe("darija");
    expect(essaiAReprendre([...vides, essai("complet", { version_courante_id: "v" })])?.slug).toBe("complet");
    expect(essaiAReprendre([])).toBeNull();
  });

  it("reprend le brouillon existant et ne recopie que les fichiers manquants", async () => {
    const { de } = simuler({ essais: [essai("darija")], r2: new Map([[`${DOSSIER}1-conversations.csv`, CONTENUS["1-conversations.csv"]!]]) });
    const resultat = await publierProposition(ID, acteur);
    expect(resultat).toMatchObject({ slug: "darija", creee: true, version: { numero: "1.0.0", nb_lignes: 1, fichiers: 2 } });
    expect(de("POST", "/rest/v1/datasets")).toHaveLength(0);
    expect(de("PUT", "r2.cloudflarestorage.com").map((appel) => appel.url.split("/").pop())).toEqual(["2-commentaires.csv"]);
    const lignes = JSON.parse(de("POST", "/rest/v1/fichiers")[0]!.corps) as { nom: string; principal: boolean }[];
    expect(lignes.map(({ nom, principal }) => [nom, principal])).toEqual([["1-conversations", true], ["2-commentaires", false]]);
    expect(de("POST", "/rpc/marquer_soumission_publiee")).toHaveLength(1);
  });

  it("recopie un fichier dont la copie est incomplète", async () => {
    const { de, r2 } = simuler({ essais: [essai("darija")], r2: new Map([[`${DOSSIER}1-conversations.csv`, "quest"]]) });
    await publierProposition(ID, acteur);
    expect(de("PUT", "r2.cloudflarestorage.com")).toHaveLength(2);
    expect(r2.get(`${DOSSIER}1-conversations.csv`)).toBe(CONTENUS["1-conversations.csv"]);
  });

  it("ne refait pas une version déjà publiée : il ne reste qu'à marquer la proposition", async () => {
    const { de } = simuler({ essais: [essai("darija", { version_courante_id: "v1" })] });
    expect((await publierProposition(ID, acteur)).version.fichiers).toBe(2);
    expect(de("PUT", "r2.cloudflarestorage.com")).toHaveLength(0);
    expect(de("POST", "/rest/v1/versions")).toHaveLength(0);
    expect(de("POST", "/rpc/marquer_soumission_publiee")).toHaveLength(1);
  });

  it("en cas d'échec, retire la donnée créée par cet appel, jamais un brouillon repris", async () => {
    const nouveau = simuler({ echec: "2-commentaires.csv" });
    await expect(publierProposition(ID, acteur)).rejects.toThrow("Fichier illisible");
    expect(nouveau.de("DELETE", "/rest/v1/datasets")).toHaveLength(1);
    const repris = simuler({ essais: [essai("darija")], echec: "2-commentaires.csv" });
    await expect(publierProposition(ID, acteur)).rejects.toThrow("Fichier illisible");
    expect(repris.de("DELETE", "/rest/v1/datasets")).toHaveLength(0);
  });
});

describe("mise en ligne programmée", () => {
  const prevue = "2030-01-05T09:10:00+01:00";
  const modifications = (appels: { corps: string }[]) => appels.map((appel) => JSON.parse(appel.corps) as Record<string, unknown>);

  it("prépare la donnée sans la publier ni prévenir l'auteur", async () => {
    const { de } = simuler();
    expect(await publierProposition(ID, acteur, { publication_prevue: prevue, mise_en_avant: false })).toMatchObject({ publication_prevue: prevue });
    const corps = modifications(de("PATCH", "/rest/v1/datasets"));
    expect(corps.some((ligne) => ligne.publication_prevue === prevue && ligne.mise_en_avant === false)).toBe(true);
    expect(corps.some((ligne) => ligne.statut === "publie")).toBe(false);
    expect(de("POST", "/rpc/marquer_soumission_publiee")).toHaveLength(0);
  });

  it("publiée tout de suite, avec ou sans le badge « Nouveau »", async () => {
    const { de } = simuler();
    expect((await publierProposition(ID, acteur, { mise_en_avant: false })).publication_prevue).toBeNull();
    expect(modifications(de("PATCH", "/rest/v1/datasets")).some((ligne) => ligne.statut === "publie" && ligne.mise_en_avant === false)).toBe(true);
  });

  it("publiée à la main avant l'heure : la proposition suit, une donnée sans proposition ne fait rien", async () => {
    const { de } = simuler();
    await terminerProposition({ id: "d1", infos_source: { soumission_id: ID } });
    await terminerProposition({ id: "d2", infos_source: null });
    expect(de("POST", "/rpc/marquer_soumission_publiee").map((appel) => JSON.parse(appel.corps))).toEqual([{ soumission_id: ID, dataset_id: "d1" }]);
  });
});

describe("traitement en parallèle", () => {
  it("garde l'ordre et respecte la limite", async () => {
    let enCours = 0;
    let maximum = 0;
    const resultats = await enParallele([30, 5, 20, 1], 2, async (duree) => {
      maximum = Math.max(maximum, ++enCours);
      await new Promise((suite) => setTimeout(suite, duree));
      enCours--;
      return duree * 2;
    });
    expect(resultats).toEqual([60, 10, 40, 2]);
    expect(maximum).toBe(2);
  });
});
