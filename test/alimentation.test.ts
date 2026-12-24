import { describe, expect, it } from "vitest";
import {
  ALIMENTS,
  anneesDe,
  champs,
  construire,
  controler,
  derniereAnneeOfficielle,
  ESTIMATION,
  FICHIERS,
  PRODUITS,
  resume,
  type LigneFao,
  type SourcesFao,
} from "../scripts/alimentation/contenu.js";

const ANNEES = [2017, 2018, 2019, 2020, 2021, 2022, 2023];
/** Ligne FAOSTAT au format large : une valeur (ou une fonction de l'année) et un statut par année. */
const ligne = (item: string, element: string, v: number | ((y: number) => number | ""), statut: (y: number) => string = () => "E"): LigneFao => ({
  "Item Code": item,
  "Element Code": element,
  ...Object.fromEntries(ANNEES.flatMap((y) => [[`Y${y}`, String(typeof v === "number" ? v : v(y))], [`Y${y}F`, statut(y)], [`Y${y}N`, ""]])),
});

function sources(): SourcesFao {
  const scl = ALIMENTS.filter((x) => x.domaine === "scl").flatMap((x) => [
    // 400 g par jour de farine, 10 g pour les autres, 60 g de dattes.
    ligne(x.code, "665", x.code === "16" ? 400 : x.code === "577" ? 60 : 10),
    ligne(x.code, "5510", 1000, (y) => (y <= 2021 ? "A" : "I")),
  ]);
  const familles = [...PRODUITS.map((p) => p.code), "2563", "2943"];
  const fbs = [
    ...familles.flatMap((c) => [ligne(c, "645", c === "2948" ? 140 : c === "2619" ? 20 : 5), ligne(c, "5301", 200), ligne(c, "5611", 150), ligne(c, "5911", 0)]),
    ...familles.filter((c) => c !== "2630").map((c) => ligne(c, "5511", c === "2511" ? (y: number) => (y >= 2019 ? 50 : 100) : 190)),
    ligne("2901", "664", 3400),
    ligne("2905", "664", 1700),
    ligne("2914", "664", 510),
    ligne("2511", "664", 1360),
  ];
  const monde = familles.map((c) => ligne(c, "645", c === "2619" ? 1 : 10));
  return { scl, fbs, monde };
}

describe("lecture de FAOSTAT", () => {
  it("n'a que des aliments uniques, nommés dans les trois langues", () => {
    expect(ALIMENTS).toHaveLength(41);
    for (const cle of ["code", "nom", "nom_en", "nom_ar"] as const) expect(new Set(ALIMENTS.map((x) => x[cle])).size).toBe(41);
    for (const x of ALIMENTS) expect(x.nom_ar).toMatch(/[\u0600-\u06ff]/);
  });

  it("ne garde que les années renseignées", () => {
    expect(anneesDe([ligne("1", "665", (y) => (y > 2020 ? "" : 1))])).toEqual([2017, 2018, 2019, 2020]);
  });

  it("trouve la dernière année de production officielle", () => {
    expect(derniereAnneeOfficielle(sources().scl)).toBe(2021);
    expect(() => derniereAnneeOfficielle([ligne("16", "5510", 1, () => "I")])).toThrow(/officielle/);
  });
});

describe("fichiers", () => {
  const { rapport, tableaux } = construire(sources());

  it("convertit les grammes par jour en kilos par an et marque les estimations", () => {
    const farine = tableaux["consommation-par-aliment"].filter((l) => l.indicateur === "Farine et semoule de blé");
    expect(farine).toHaveLength(ANNEES.length);
    expect(farine[0]).toMatchObject({ annee: 2017, valeur: 146, unite: "kg par habitant et par an", code_statut: null });
    expect(farine.at(-1)).toMatchObject({ annee: 2023, code_statut: ESTIMATION });
    // Lait : déjà en kilos par an dans le domaine FBS.
    expect(tableaux["consommation-par-aliment"].find((l) => l.code_fao === "2948")?.valeur).toBe(140);
    // Format long : `indicateur` est la seule colonne texte qui n'est ni un code ni une unité.
    expect(Object.keys(farine[0])).toEqual(["annee", "indicateur", "valeur", "unite", "code_fao", "code_statut"]);
  });

  it("n'invente pas une valeur absente", () => {
    const s = sources();
    s.scl = s.scl.map((l) => (l["Item Code"] === "31" && l["Element Code"] === "665" ? { ...l, Y2018: "" } : l));
    const riz = construire(s).tableaux["consommation-par-aliment"].filter((l) => l.indicateur === "Riz");
    expect(riz.map((l) => l.annee)).not.toContain(2018);
  });

  it("calcule la part produite, en tonnes et sur trois ans", () => {
    expect(rapport.periodes).toEqual({ debut: [2017, 2018, 2019], reference: [2019, 2020, 2021], recente: [2021, 2022, 2023] });
    expect(tableaux["part-produite-en-algerie"].find((l) => l.aliment === "Blé" && l.annee === 2017)).toMatchObject({ production_t: 100_000, disponible_t: 200_000, part_produite_pct: 50 });
    expect(rapport.parts["Blé"]).toEqual({ debut: 42, reference: 25 });
    // Le café n'a pas de ligne de production : 0 %, pas une erreur.
    expect(rapport.parts["Café"].reference).toBe(0);
  });

  it("compare au monde et répartit toutes les calories", () => {
    expect(tableaux["comparaison-monde"][0]).toMatchObject({ aliment: "Dattes", rapport_au_monde: 20 });
    const annee = tableaux.calories.filter((l) => l.annee === 2020);
    expect(annee.reduce((t, l) => t + l.kcal_par_jour, 0)).toBe(3400);
    expect(rapport.part_ble).toBe(40);
  });
});

describe("fiche et contrôles", () => {
  const { rapport } = construire(sources());

  it("donne la bonne licence, le nombre d'aliments et les réserves", () => {
    const c = champs(rapport);
    expect(c).toMatchObject({ source_slug: "fao", licence_code: "CC-BY-4.0", categorie_slug: "agriculture" });
    expect(c.titre.fr).toBe("Ce qu'on mange en Algérie : 41 aliments, du blé aux dattes");
    expect(c.infos_source.nb_enregistrements).toBe(41);
    expect(c.readme).toContain("pas une enquête");
    expect(c.readme).toContain("Après 2021, la production est estimée");
    expect(`${c.readme}${resume(rapport)}${JSON.stringify(c.description)}`).not.toMatch(/NaN|undefined|Infinity|null/);
    for (const f of FICHIERS) expect(c.readme).toContain(`\`${f.nom}\``);
  });

  it("laisse passer un fichier normal et bloque une erreur d'unité ou un aliment absent", () => {
    expect(() => controler(rapport)).not.toThrow();
    expect(() => controler({ ...rapport, kcal: 3.4 })).toThrow(/Calories/);
    expect(() => controler({ ...rapport, sans_valeur: ["Dattes"] })).toThrow(/Dattes/);
  });
});
