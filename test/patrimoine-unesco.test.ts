import { describe, expect, it } from "vitest";
import type { Wilaya } from "../scripts/osm/nettoyage.js";
import { construireFichiers, enCsv, INSCRIPTIONS, verifierListe, type Inscription } from "../scripts/patrimoine-unesco/inscriptions.js";

// Deux wilayas rectangulaires qui couvrent toute l'Algérie : nord et sud du 31e parallèle.
const rectangle = (code: string, nom: string, sud: number, nord: number): Wilaya => ({
  code,
  nom_fr: nom,
  nom_ar: nom,
  polygones: [[[[-9, sud], [12, sud], [12, nord], [-9, nord], [-9, sud]]]],
  limites: { ouest: -9, est: 12, sud, nord },
});
const WILAYAS = [rectangle("01", "Nord", 31, 38), rectangle("02", "Sud", 18, 31)];

describe("liste du patrimoine UNESCO", () => {
  it("est cohérente : 7 biens du patrimoine mondial et 16 éléments immatériels", () => {
    expect(verifierListe()).toEqual([]);
    expect(INSCRIPTIONS.filter((i) => i.type === "patrimoine-mondial")).toHaveLength(7);
    expect(INSCRIPTIONS.filter((i) => i.type === "immateriel")).toHaveLength(16);
    expect(INSCRIPTIONS.find((i) => i.id === "ich-02280")?.annee).toBe(2026); // zellige
  });

  it("signale les erreurs de saisie", () => {
    const fausse: Inscription = { ...INSCRIPTIONS[0], id: "whc-102", annee: 1900, url: "https://exemple.org" };
    const erreurs = verifierListe([INSCRIPTIONS[0], fausse]);
    expect(erreurs.join("\n")).toMatch(/double/);
    expect(erreurs.join("\n")).toMatch(/1900/);
    expect(erreurs.join("\n")).toMatch(/hors de la liste/);
  });
});

describe("construireFichiers", () => {
  const { inscriptions, lieux, rapport } = construireFichiers(WILAYAS);

  it("trie par année et localise chaque lieu", () => {
    expect(inscriptions).toHaveLength(23);
    expect(inscriptions[0]).toMatchObject({ nom: "Al Qal'a des Béni Hammad", annee: 1980, codes_wilaya: "01" });
    const foggaras = inscriptions.find((l) => l.identifiant_unesco === "ich-01274");
    expect(foggaras).toMatchObject({ wilayas: "Sud", codes_wilaya: "02" });
    expect(lieux.features).toHaveLength(14);
    expect(rapport).toMatchObject({ nb_inscriptions: 23, nb_sauvegarde_urgente: 1, premiere_annee: 1980, derniere_annee: 2026 });
  });

  it("laisse sans point un élément national", () => {
    const rai = inscriptions.find((l) => l.identifiant_unesco === "ich-01894");
    expect(rai).toMatchObject({ lat: null, lon: null, wilayas: null });
  });

  it("refuse un lieu hors de toute wilaya", () => {
    const ailleurs: Inscription = { ...INSCRIPTIONS[0], lieux: [{ nom: "Paris", lon: 2.35, lat: 48.85 }] };
    expect(() => construireFichiers(WILAYAS, [ailleurs])).toThrow(/aucune wilaya/);
  });
});

describe("enCsv", () => {
  it("échappe virgules et guillemets", () => {
    expect(enCsv([{ a: 'x, "y"', b: null }])).toBe('a,b\n"x, ""y""",\n');
  });
});
