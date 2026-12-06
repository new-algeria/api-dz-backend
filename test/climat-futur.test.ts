import { describe, expect, it } from "vitest";
import { champs, controler, FICHIERS, INDICATEURS, signe, type Projection, type RapportClimatFutur } from "../scripts/climat-futur/contenu.js";

const p = (valeur: number, ecart: number, ecart_pct = 0, min = valeur - 0.5, max = valeur + 0.5): Projection => ({ valeur, ecart, ecart_pct, min, max });
const horizon = (dt: number, j40: number, pluie: number) =>
  Object.fromEntries(INDICATEURS.map((i) => [i, i === "tmax_moyenne" ? p(30.7 + dt, dt) : i === "jours_plus_40" ? p(j40, j40 - 60) : i === "pluie_annuelle" ? p(80, -3, pluie) : p(1, 0)])) as Record<(typeof INDICATEURS)[number], Projection>;

// Ordres de grandeur d'un essai réel (2 modèles, une année par période), complété à 6 modèles.
const rapport: RapportClimatFutur = {
  modeles: ["ACCESS-CM2", "CNRM-ESM2-1", "EC-Earth3", "GFDL-ESM4", "MPI-ESM1-2-HR", "MRI-ESM2-0"],
  nb_modeles: 6,
  annees_par_periode: 5,
  nb_fichiers: 300,
  national: {
    reference: { tmax_moyenne: 30.68, tmax_ete: 39.4, jour_le_plus_chaud: 44.1, jours_plus_35: 131, jours_plus_40: 60, pluie_annuelle: 82.9, jours_de_pluie: 14.8 },
    intermediaire_2050: horizon(1.22, 96, -6),
    intermediaire_2090: horizon(2.8, 120, -10),
    fort_2050: horizon(1.6, 105, -8),
    fort_2090: horizon(5.1, 145, -46),
  },
  plus_de_jours_40_en_2090_fort: [
    { wilaya: "Bordj Badji Mokhtar", jours_plus_40_fort: 214, jours_plus_40_intermediaire: 187 },
    { wilaya: "In Guezzam", jours_plus_40_fort: 212, jours_plus_40_intermediaire: 184 },
  ],
  plus_fort_rechauffement_2050_intermediaire: [{ wilaya: "Béchar", ecart_tmax_intermediaire_degc: 1.7 }],
  wilayas_sans_valeur: [],
  nb_lignes: { "climat-futur-wilayas": 207 },
};

describe("climat de demain", () => {
  it("écrit les écarts avec leur signe", () => {
    expect(signe(1.22, 1, "°C")).toBe("+1,2 °C");
    expect(signe(-46.2, 0, "%")).toBe("−46 %");
    expect(signe(0.01, 1, "°C")).toBe("0 °C");
    expect(signe(null, 1, "°C")).toBe("—");
  });

  it("a un seul fichier principal, par wilaya", () => {
    expect(FICHIERS.filter((f) => "principal" in f).map((f) => f.nom)).toEqual(["climat-futur-wilayas"]);
  });

  it("rédige la fiche avec les vrais chiffres et les mises en garde", () => {
    const c = champs(rapport);
    expect(c.licence_code).toBe("CC-BY-SA-4.0");
    expect(c.readme).toContain("**+1,2 °C** vers 2041–2060 dans le scénario intermédiaire");
    expect(c.readme).toContain("**+5,1 °C** vers 2081–2100 dans le scénario fort");
    expect(c.readme).toContain("Bordj Badji Mokhtar (214 jours par an) et In Guezzam (212 jours par an)");
    expect(c.readme).toContain("pas des prévisions");
    expect(c.readme).toContain("GeoAlgeria par Yasser's studio");
    expect(c.infos_source).toMatchObject({ nb_indicateurs: 9, premiere_annee_observee: 1995, derniere_annee_projetee: 2100 });
    expect(c.description.en).toContain("+5.1 °C");
  });

  it("bloque une publication incomplète ou invraisemblable", () => {
    expect(() => controler(rapport)).not.toThrow();
    expect(() => controler({ ...rapport, nb_modeles: 2 })).toThrow(/modèles/);
    expect(() => controler({ ...rapport, wilayas_sans_valeur: ["Alger"] })).toThrow(/Alger/);
    expect(() => controler({ ...rapport, nb_lignes: { "climat-futur-wilayas": 200 } })).toThrow(/Lignes/);
    const froid = { ...rapport, national: { ...rapport.national, fort_2050: horizon(-0.3, 50, 0) } };
    expect(() => controler(froid)).toThrow(/Réchauffement/);
  });
});
