import { describe, expect, it } from "vitest";
import { champsNuit, deWilaya, variation, type RapportNuit } from "../scripts/lumieres-nuit/contenu.js";

const rapport: RapportNuit = {
  annees: [2012, 2013, 2025],
  nb_wilayas: 69,
  tuiles: ["h17v05", "h18v05"],
  lumiere_nationale: { "2012": 100000, "2013": 110000, "2025": 150000 },
  evolution_pct: 50,
  premiere_wilaya: "Alger",
  plus_forte_progression: [
    { wilaya: "Djanet", indice: 310.4 },
    { wilaya: "Illizi", indice: 250 },
    { wilaya: "Tindouf", indice: 199.5 },
  ],
  nb_lignes_wilayas: 207,
  nb_lignes_nationales: 15,
};

describe("lumières de la nuit : textes de la donnée", () => {
  it("formate une variation", () => {
    expect(variation(23.46)).toBe("+23,5 %");
    expect(variation(-4)).toBe("−4 %");
    expect(deWilaya("Alger")).toBe("d'Alger");
  });

  it("reprend les années, l'évolution et les plus fortes progressions", () => {
    const champs = champsNuit(rapport);
    expect(champs.titre.fr).toBe("Lumières de la nuit par wilaya (2012–2025)");
    expect(champs.description.fr).toContain("+50 %");
    expect(champs.description.fr).toContain("Djanet (+210,4 %), Illizi (+150 %), Tindouf (+99,5 %)");
    expect(champs.readme).toContain("| 2025 | 150 000 |");
    expect(champs.readme).toContain("10.5067/VIIRS/VNP46A4.002");
    expect(champs).toMatchObject({ source_slug: "nasa-black-marble", licence_code: "CC-BY-4.0" });
    expect(champs.infos_source).toMatchObject({ nb_indicateurs: 6, premiere_annee_observee: 2012, derniere_annee_observee: 2025 });
  });
});
