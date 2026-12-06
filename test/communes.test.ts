import { describe, expect, it } from "vitest";
import {
  CALCULS,
  CONFIG,
  champsAccesSoins,
  champsPopulation,
  duree,
  type RapportAccesSoins,
  type RapportPopulation,
} from "../scripts/communes/contenu.js";

// Accès aux soins : extrait du vrai rapport (décembre 2026) ; population : valeurs d'essai.
const acces: RapportAccesSoins = {
  annee_etablissements: 2019,
  annee_population: 2020,
  nb_communes: 1541,
  population: 43667809,
  part_population_sans_estimation_pct: 0.3,
  national: {
    temps_voiture_minutes: 9.0,
    temps_pied_minutes: 77,
    part_voiture_plus_30min_pct: 6.1,
    part_voiture_plus_60min_pct: 2.1,
    part_pied_plus_60min_pct: 33.2,
    part_pied_plus_120min_pct: 18.7,
  },
  population_voiture_plus_60min: 896613,
  population_voiture_plus_30min: 2657250,
  communes_moyenne_plus_60min: 66,
  communes_les_plus_eloignees: [
    { commune: "Tazrouk", wilaya: "Tamanrasset", temps_voiture_minutes: 500.6 },
    { commune: "Bordj Omar Driss", wilaya: "Illizi", temps_voiture_minutes: 391.8 },
    { commune: "Tabelbala", wilaya: "Béni Abbès", temps_voiture_minutes: 358.3 },
  ],
  wilayas_les_plus_eloignees: [
    { wilaya: "In Guezzam", temps_voiture_minutes: 160.8, part_voiture_plus_60min_pct: 99.9 },
    { wilaya: "Timimoun", temps_voiture_minutes: 121.3, part_voiture_plus_60min_pct: 86.0 },
    { wilaya: "Illizi", temps_voiture_minutes: 111.7, part_voiture_plus_60min_pct: 30.8 },
  ],
  wilayas_les_mieux_desservies: [
    { wilaya: "Alger", temps_voiture_minutes: 1.0, part_voiture_plus_30min_pct: 0.0 },
    { wilaya: "Blida", temps_voiture_minutes: 2.3, part_voiture_plus_30min_pct: 0.0 },
    { wilaya: "Oran", temps_voiture_minutes: 2.3, part_voiture_plus_30min_pct: 0.0 },
  ],
  nb_lignes: { "acces-soins-communes": 1541, "acces-soins-communes-tableau": 1541, "acces-soins-wilayas": 69, "acces-soins-nationale": 5 },
};

const population: RapportPopulation = {
  premiere_annee: 2015,
  derniere_annee: 2030,
  annee_reference: 2025,
  derniere_annee_estimee: 2025,
  nb_communes: 1541,
  nb_codes_postaux: 1540,
  population_reference: 47000000,
  part_hors_communes_pct: 0.12,
  surface_totale_km2: 2380000,
  communes_plus_100000: 80,
  communes_moins_5000: 200,
  mediane_population: 15000,
  plus_peuplees: [
    { commune: "Oran", wilaya: "Oran", population_2025: 800000 },
    { commune: "Constantine", wilaya: "Constantine", population_2025: 500000 },
  ],
  moins_peuplees: [{ commune: "Commune A", wilaya: "Wilaya A", population_2025: 500 }],
  plus_denses: [{ commune: "Bab El Oued", wilaya: "Alger", densite_hab_km2: 50000 }],
  plus_forte_croissance: [{ commune: "Commune B", wilaya: "Wilaya B", evolution_2015_2025_pct: 60.5, population_2025: 30000 }],
  nb_lignes: { "population-communes": 1541, "population-communes-tableau": 1541, "population-communes-annuelle": 24656, "population-communes-nationale": 48 },
};

describe("durées", () => {
  it("écrit les minutes et les heures", () => {
    expect(duree(9)).toBe("9 min");
    expect(duree(77)).toBe("1 h 17");
    expect(duree(500.6)).toBe("8 h 21");
    expect(duree(120)).toBe("2 h");
    expect(duree(null)).toBe("—");
  });
});

describe("accès aux soins", () => {
  const champs = champsAccesSoins(acces);
  it("donne les vrais chiffres et les précautions", () => {
    expect(champs.description.fr).toContain("896 613 personnes");
    expect(champs.readme).toContain("**9 min en voiture**");
    expect(champs.readme).toContain("**1 h 17 à pied**");
    expect(champs.readme).toContain("In Guezzam (2 h 41 en moyenne)");
    expect(champs.readme).toContain("Tazrouk (Tamanrasset, 8 h 21)");
    expect(champs.readme).toContain("estimations par modèle");
    expect(champs.readme).toContain("Données : GeoAlgeria par Yasser's studio");
    expect(champs.readme).toContain("CC BY 3.0");
    expect(champs.source_slug).toBe("malaria-atlas-project");
    expect(champs.licence_code).toBe("ODbL-1.0");
    expect(champs.infos_source.nb_enregistrements).toBe(1541);
  });
  it("contrôle les chiffres avant de publier", () => {
    expect(() => CONFIG["acces-soins"].controler(acces)).not.toThrow();
    expect(() => CONFIG["acces-soins"].controler({ ...acces, national: { ...acces.national, temps_voiture_minutes: 0 } })).toThrow();
    expect(() => CONFIG["acces-soins"].controler({ ...acces, part_population_sans_estimation_pct: 12 })).toThrow();
  });
});

describe("population par commune", () => {
  const champs = champsPopulation(population);
  it("présente les communes, les codes postaux et les projections", () => {
    expect(champs.titre.fr).toContain("code postal");
    expect(champs.readme).toContain("1 540 communes sur 1 541");
    expect(champs.readme).toContain("Oran (Oran, 800 000 hab.)");
    expect(champs.readme).toContain("Bab El Oued (Alger, 50 000 hab./km²)");
    expect(champs.readme).toContain("+60,5 %");
    expect(champs.readme).toContain("**projections**");
    expect(champs.readme).toContain("Données : GeoAlgeria par Yasser's studio");
    expect(champs.mots_cles).toContain("code postal");
    expect(champs.infos_source).toMatchObject({ nb_enregistrements: 1541, derniere_annee_projetee: 2030 });
  });
  it("contrôle les chiffres avant de publier", () => {
    expect(() => CONFIG.population.controler(population)).not.toThrow();
    expect(() => CONFIG.population.controler({ ...population, population_reference: 4_700_000 })).toThrow();
    expect(() => CONFIG.population.controler({ ...population, nb_codes_postaux: 1000 })).toThrow();
  });
  it("publie la carte comme fichier principal", () => {
    expect(CALCULS).toEqual(["population", "acces-soins"]);
    for (const calcul of CALCULS) {
      const principaux = CONFIG[calcul].fichiers.filter((f) => "principal" in f);
      expect(principaux).toHaveLength(1);
      expect(principaux[0].formats).toEqual(["geojson"]);
    }
  });
});
