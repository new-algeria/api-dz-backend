import { describe, expect, it } from "vitest";
import { filtrerLignes, trierLignes } from "../src/lib/lignes.js";

const lignes = [
  { nom: "Pharmacie El Amel", wilaya: "Oran", valeur: 12 },
  { nom: "Pharmacie Centrale", wilaya: "Béjaïa", valeur: "3" },
  { nom: "École Ibn Khaldoun", wilaya: "Oran", valeur: null },
  { nom: "صيدلية الأمل", wilaya: "وهران", valeur: 100 },
];

describe("filtrerLignes", () => {
  it("garde tout sans recherche", () => {
    expect(filtrerLignes(lignes, "")).toHaveLength(4);
    expect(filtrerLignes(lignes, undefined)).toHaveLength(4);
  });
  it("ignore casse et accents, mots dans des colonnes différentes", () => {
    expect(filtrerLignes(lignes, "bejaia").map((l) => l.nom)).toEqual(["Pharmacie Centrale"]);
    expect(filtrerLignes(lignes, "pharmacie oran").map((l) => l.nom)).toEqual(["Pharmacie El Amel"]);
    expect(filtrerLignes(lignes, "ECOLE")).toHaveLength(1);
  });
  it("unifie les formes des lettres arabes", () => {
    expect(filtrerLignes(lignes, "الامل")).toHaveLength(1);
  });
  it("cherche aussi dans les nombres", () => {
    expect(filtrerLignes(lignes, "100")).toHaveLength(1);
  });
});

describe("trierLignes", () => {
  it("trie les nombres par valeur, vides à la fin", () => {
    expect(trierLignes(lignes, "valeur").map((l) => l.valeur)).toEqual(["3", 12, 100, null]);
    expect(trierLignes(lignes, "valeur", "desc").map((l) => l.valeur)).toEqual([100, 12, "3", null]);
  });
  it("trie les textes sans tenir compte des accents", () => {
    expect(trierLignes(lignes.slice(0, 3), "nom").map((l) => l.nom)).toEqual(["École Ibn Khaldoun", "Pharmacie Centrale", "Pharmacie El Amel"]);
  });
  it("ne change rien pour une colonne inconnue et ne modifie pas l'entrée", () => {
    expect(trierLignes(lignes, "inconnue")).toBe(lignes);
    const copie = [...lignes];
    trierLignes(lignes, "valeur");
    expect(lignes).toEqual(copie);
  });
});
