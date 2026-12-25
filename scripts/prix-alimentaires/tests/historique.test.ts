import { describe, expect, it } from "vitest";
import type { Observation } from "../collecter.js";
import { dates, derniersReleves, enCsv, fusionner } from "../historique.js";

const ligne = (date: string, produit: string, detail: number | null, plus: Partial<Observation> = {}): Observation => ({
  date_observation: date, code_wilaya: "18", wilaya: "Jijel", wilaya_ar: "جيجل", produit, categorie: "Légumes frais", unite: "1Kg",
  prix_gros_da: null, prix_detail_da: detail, source: "DCW Jijel", source_url: "https://example.test", collecte_le: `${date}T10:00:00Z`, ...plus,
});
const novembre = [ligne("2026-11-11", "Tomate 1Kg", 195), ligne("2026-11-11", "Ail 1Kg", 850)];

describe("historique des prix", () => {
  it("garde les anciens relevés quand un nouveau arrive", () => {
    const { historique, nouveaux } = fusionner(novembre, [ligne("2026-12-24", "Tomate 1Kg", 150)], "2026-12-25");
    expect(nouveaux).toEqual(["2026-12-24|18"]);
    expect(historique).toHaveLength(3);
    expect(dates(historique)).toEqual(["2026-11-11", "2026-12-24"]);
    expect(derniersReleves(historique).map((o) => o.prix_detail_da)).toEqual([150]);
  });

  it("ne voit rien de nouveau si seule l'heure de collecte change", () => {
    const relu = [...novembre].reverse().map((o) => ({ ...o, collecte_le: "2026-12-25T08:00:00Z" }));
    const { historique, nouveaux } = fusionner(novembre, relu, "2026-12-25");
    expect(nouveaux).toEqual([]);
    expect(historique.every((o) => o.collecte_le.startsWith("2026-11-11"))).toBe(true);
  });

  it("nettoie les anciens rayons sans y voir un nouveau relevé", () => {
    const anciennes = [ligne("2026-11-11", "Riz 1Kg", 140, { categorie: "Produits d&rsquo;épicerie" })];
    const { historique, nouveaux } = fusionner(anciennes, [ligne("2026-11-11", "Riz 1Kg", 140, { categorie: "Produits d’épicerie" })], "2026-12-25");
    expect(nouveaux).toEqual([]);
    expect(historique[0].categorie).toBe("Produits d’épicerie");
  });

  it("prend une correction de la source pour une date déjà connue", () => {
    const { historique, nouveaux } = fusionner(novembre, [ligne("2026-11-11", "Tomate 1Kg", 190), ligne("2026-11-11", "Ail 1Kg", 850)], "2026-12-25");
    expect(nouveaux).toEqual(["2026-11-11|18"]);
    expect(historique).toHaveLength(2);
    expect(historique.find((o) => o.produit === "Tomate 1Kg")?.prix_detail_da).toBe(190);
  });

  it("garde le dernier relevé d'une wilaya absente du passage", () => {
    const alger = ligne("2026-12-24", "Tomate 1Kg", 160, { code_wilaya: "16", wilaya: "Alger" });
    const { historique } = fusionner(novembre, [alger], "2026-12-25");
    expect(derniersReleves(historique)).toHaveLength(3);
  });

  it("refuse une date dans le futur", () => {
    expect(() => fusionner(novembre, [ligne("2062-12-24", "Tomate 1Kg", 150)], "2026-12-25")).toThrow(/futur/);
  });

  it("écrit un CSV lisible, vide pour un prix absent", () => {
    expect(enCsv([ligne("2026-11-11", 'Thon, "miettes"', null)]).split("\n")[1]).toBe('2026-11-11,18,Jijel,جيجل,"Thon, ""miettes""",Légumes frais,1Kg,,,DCW Jijel,https://example.test,2026-11-11T10:00:00Z');
  });
});
