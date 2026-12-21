import { describe, expect, it } from "vitest";
import { champs, controler, deMois, moisEnClair, phraseBilan, resume, signe, type RapportGrace } from "../scripts/grace/contenu.js";

// Rapport fictif (valeurs inventées pour le test, jamais publiées).
const rapport = (modif: Partial<RapportGrace> = {}): RapportGrace => ({
  fichier: "GRCTellus.JPL.200204_202506.GLO.RL06.3M.MSCNv04CRI.nc",
  premier_mois: "2002-04",
  dernier_mois: "2025-06",
  nb_mois: 263,
  derniere_annee_complete: 2024,
  surface_algerie_km2: 2_313_238,
  tendance_nationale_cm_par_an: -0.193,
  tendance_nationale_km3_par_an: -4.46,
  variation_nationale_cm: -4.07,
  variation_nationale_km3: -94,
  baisses_les_plus_fortes: [{ wilaya: "Adrar", tendance_cm_par_an: -0.6 }, { wilaya: "Tindouf", tendance_cm_par_an: -0.55 }],
  hausses_les_plus_fortes: [{ wilaya: "El Tarf", tendance_cm_par_an: 0.2 }, { wilaya: "Annaba", tendance_cm_par_an: -0.01 }],
  nb_wilayas_en_baisse: 40,
  nb_lignes: { "reserves-eau-tendances-wilayas": 69, "reserves-eau-wilayas": 1656, "reserves-eau-nationale": 526, "reserves-eau-mensuelle-wilayas": 18_147 },
  ...modif,
});

describe("textes GRACE", () => {
  it("mois et signes", () => {
    expect(moisEnClair("2025-06")).toBe("juin 2025");
    expect(deMois("2002-04")).toBe("d'avril 2002");
    expect(deMois("2025-06")).toBe("de juin 2025");
    expect(signe(-0.193, 2)).toBe("−0,19");
    expect(signe(4.5)).toBe("+4,5");
  });

  it("le bilan suit le sens réel de la variation", () => {
    expect(phraseBilan(rapport())).toContain("a perdu environ **94 km³");
    expect(phraseBilan(rapport({ variation_nationale_km3: 12, variation_nationale_cm: 0.5 }))).toContain("a gagné environ **12 km³");
  });

  it("fiche : nappes et pas seulement nappes, résolution, mois absents", () => {
    const f = champs(rapport());
    expect(f.description.fr).toContain("chaque mois d'avril 2002 à juin 2025");
    expect(f.readme).toContain("pas seulement la nappe");
    expect(f.readme).toContain("≈ 300 km");
    expect(f.readme).toContain("jamais complétés");
    // Une « hausse » négative n'est jamais annoncée comme une hausse.
    expect(f.readme).toContain("Les hausses les plus marquées : El Tarf (+0,2 cm/an).");
    expect(f.readme).not.toContain("Annaba");
    expect(f.source_slug).toBe("nasa-grace");
    expect(resume(rapport())).toBe("GRACE 2002-04 → 2025-06 (263 mois), tendance nationale −4,5 km³/an");
  });

  it("contrôles", () => {
    expect(() => controler(rapport())).not.toThrow();
    expect(() => controler(rapport({ nb_mois: 40 }))).toThrow(/mois/);
    expect(() => controler(rapport({ tendance_nationale_cm_par_an: 9 }))).toThrow(/invraisemblable/);
    expect(() => controler(rapport({ dernier_mois: "2019-01" }))).toThrow(/ancien/);
  });
});
