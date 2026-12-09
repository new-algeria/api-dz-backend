import { describe, expect, it } from "vitest";
import { champs, controlerRapport, resume, type RapportBac } from "../scripts/bac/contenu.js";

const rapport: RapportBac = {
  nb_lignes: { "moyennes-minimales": 16917, "series-phares": 84 },
  lignes_par_annee: { "2023": 3571, "2024": 3838, "2025": 4445, "2026": 5063 },
  premiere_annee: 2023,
  derniere_annee: 2026,
  nb_series: 21,
  nb_etablissements_derniere_annee: 277,
  editions: [
    { annee: 2023, phase: "2", url: "https://www.esi.dz/a.pdf" },
    { annee: 2024, phase: "", url: "https://www.ummto.dz/b.pdf" },
    { annee: 2025, phase: "2", url: "https://www.esi.dz/c.pdf" },
    { annee: 2026, phase: "2", url: "https://www.esi.dz/d.pdf" },
  ],
};

describe("moyennes minimales du BAC", () => {
  it("accepte un rapport cohérent", () => {
    expect(() => controlerRapport(rapport)).not.toThrow();
    expect(resume(rapport)).toBe("16 917 moyennes minimales, BAC 2023 à 2026, 21 filières suivies");
  });

  it("refuse une année manquante, une année trop maigre ou un total faux", () => {
    const { "2024": _, ...sans2024 } = rapport.lignes_par_annee;
    expect(() => controlerRapport({ ...rapport, lignes_par_annee: sans2024, nb_lignes: { ...rapport.nb_lignes, "moyennes-minimales": 13079 } })).toThrow(/manquante/);
    expect(() => controlerRapport({ ...rapport, lignes_par_annee: { ...rapport.lignes_par_annee, "2026": 12 }, nb_lignes: { ...rapport.nb_lignes, "moyennes-minimales": 11866 } })).toThrow(/12 lignes/);
    expect(() => controlerRapport({ ...rapport, nb_lignes: { ...rapport.nb_lignes, "moyennes-minimales": 1 } })).toThrow(/incohérent/);
  });

  it("textes de la fiche : période, chiffre de la carte, proposition d'origine gardée", () => {
    const c = champs(rapport);
    expect(c.titre.fr).toBe("Moyennes minimales d'orientation du BAC, 2023 à 2026");
    expect(c.titre.ar).toContain("2023");
    expect(c.infos_source).toMatchObject({ nb_indicateurs: 21, premiere_annee_observee: 2023, derniere_annee_observee: 2026, soumission_id: expect.any(String) });
    expect(c.url_source).toBe("https://www.esi.dz/d.pdf");
    expect(c.readme).toContain("BAC 2024 : 3 838 lignes (https://www.ummto.dz/b.pdf)");
    expect(c.readme).toContain("services.mesrs.dz");
    expect(c.mots_cles).toContain("2025");
  });
});
