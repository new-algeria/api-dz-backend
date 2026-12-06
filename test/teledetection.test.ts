import { describe, expect, it } from "vitest";
import {
  CALCULS,
  CONFIG,
  champsForets,
  champsNeige,
  champsOccupationSol,
  champsPoussieres,
  variation,
  type RapportForets,
  type RapportNeige,
  type RapportOccupationSol,
  type RapportPoussieres,
} from "../scripts/teledetection/contenu.js";

// Forêts et occupation du sol : extraits des vrais rapports (décembre 2026) ; neige et poussières : valeurs d'essai.
const forets: RapportForets = {
  "version": "GFC-2025-v1.13",
  "premiere_annee": 2001,
  "derniere_annee": 2025,
  "seuil_couvert_pct": 30,
  "nb_wilayas": 69,
  "couvert_2000_ha": 1253411,
  "perte_totale_ha": 236567,
  "part_perdue_pct": 18.87,
  "gain_2000_2012_ha": 32464,
  "annee_de_plus_forte_perte": 2017,
  "plus_forte_perte_ha": 46054,
  "derniere_perte_ha": 4542,
  "pertes_par_annee": {
    "2001": 3467,
    "2017": 46054,
    "2025": 4542
  },
  "wilayas_les_plus_boisees": [
    {
      "wilaya": "Skikda",
      "couvert_2000_ha": 150194,
      "part_du_territoire_pct": 36.3
    },
    {
      "wilaya": "El Tarf",
      "couvert_2000_ha": 120807,
      "part_du_territoire_pct": 42.8
    },
    {
      "wilaya": "Jijel",
      "couvert_2000_ha": 114317,
      "part_du_territoire_pct": 48.6
    }
  ],
  "wilayas_les_plus_touchees": [
    {
      "wilaya": "El Tarf",
      "perte_ha": 49148
    },
    {
      "wilaya": "Skikda",
      "perte_ha": 30890
    },
    {
      "wilaya": "Béjaïa",
      "perte_ha": 27409
    }
  ],
  "nb_lignes": {
    "forets-wilayas": 1725,
    "forets-bilan-wilayas": 69,
    "forets-nationale": 75
  }
};
const occupation: RapportOccupationSol = {
  "version": "v200",
  "annee": 2021,
  "nb_wilayas": 69,
  "nb_tuiles": 36,
  "resolution_lue_m": 90,
  "surface_totale_km2": 2313542,
  "national": {
    "arbres": {
      "surface_km2": 22876,
      "part_pct": 0.99
    },
    "arbustes": {
      "surface_km2": 10810,
      "part_pct": 0.47
    },
    "prairies": {
      "surface_km2": 83086,
      "part_pct": 3.59
    },
    "cultures": {
      "surface_km2": 65346,
      "part_pct": 2.82
    },
    "bati": {
      "surface_km2": 4430,
      "part_pct": 0.19
    },
    "sol_nu": {
      "surface_km2": 2125725,
      "part_pct": 91.88
    },
    "eau": {
      "surface_km2": 858,
      "part_pct": 0.04
    },
    "zones_humides": {
      "surface_km2": 410,
      "part_pct": 0.02
    }
  },
  "plus_cultivees": [
    {
      "wilaya": "Aïn Témouchent",
      "part_pct": 63.2,
      "surface_km2": 1513
    },
    {
      "wilaya": "Oum El Bouaghi",
      "part_pct": 62.0,
      "surface_km2": 3881
    },
    {
      "wilaya": "Mila",
      "part_pct": 56.2,
      "surface_km2": 1975
    }
  ],
  "plus_boisees": [
    {
      "wilaya": "Jijel",
      "part_pct": 60.9,
      "surface_km2": 1466
    },
    {
      "wilaya": "Tizi Ouzou",
      "part_pct": 58.0,
      "surface_km2": 1721
    },
    {
      "wilaya": "El Tarf",
      "part_pct": 50.1,
      "surface_km2": 1445
    }
  ],
  "plus_baties": [
    {
      "wilaya": "Alger",
      "part_pct": 38.3,
      "surface_km2": 300
    },
    {
      "wilaya": "Blida",
      "part_pct": 8.8,
      "surface_km2": 130
    },
    {
      "wilaya": "Boumerdès",
      "part_pct": 8.7,
      "surface_km2": 128
    }
  ],
  "nb_lignes": {
    "occupation-sol-wilayas": 69,
    "occupation-sol-detail": 504,
    "occupation-sol-nationale": 8
  }
};
const neige: RapportNeige = {
  "premier_mois": "2000-02",
  "dernier_mois": "2026-10",
  "hivers": [
    2001,
    2002,
    2003,
    2004,
    2005,
    2006,
    2007,
    2008,
    2009,
    2010,
    2011,
    2012,
    2013,
    2014,
    2015,
    2016,
    2017,
    2018,
    2019,
    2020,
    2021,
    2022,
    2023,
    2024,
    2025,
    2026
  ],
  "nb_wilayas": 69,
  "nb_wilayas_enneigees": 21,
  "normale": [
    2001,
    2020
  ],
  "neige_cumulee_normale_km2_mois": 42000,
  "surface_max_par_hiver": {
    "2001": 12000
  },
  "neige_cumulee_par_hiver": {
    "2001": 40000
  },
  "hiver_le_plus_enneige": 2012,
  "hiver_le_moins_enneige": 2016,
  "dernier_hiver": 2026,
  "ecart_dernier_hiver_pct": -12.5,
  "mois_record": {
    "mois": "2012-02",
    "surface_km2": 31000
  },
  "wilayas_les_plus_enneigees": [
    {
      "wilaya": "Batna",
      "neige_cumulee_normale_km2_mois": 5000
    },
    {
      "wilaya": "Tizi Ouzou",
      "neige_cumulee_normale_km2_mois": 4000
    }
  ],
  "nb_lignes": {
    "neige-wilayas": 1794
  }
};
const poussieres: RapportPoussieres = {
  "premier_mois": "2000-02",
  "dernier_mois": "2026-11",
  "annees": [
    2001,
    2002,
    2003,
    2004,
    2005,
    2006,
    2007,
    2008,
    2009,
    2010,
    2011,
    2012,
    2013,
    2014,
    2015,
    2016,
    2017,
    2018,
    2019,
    2020,
    2021,
    2022,
    2023,
    2024,
    2025
  ],
  "nb_wilayas": 69,
  "normale": [
    2001,
    2020
  ],
  "aod_normale_nationale": 0.262,
  "aod_nationale": {
    "2001": 0.25
  },
  "derniere_annee": 2025,
  "ecart_derniere_annee_pct": 4.2,
  "annee_la_plus_chargee": 2010,
  "annee_la_plus_claire": 2020,
  "mois_le_plus_charge": {
    "mois": 6,
    "aod": 0.41
  },
  "mois_le_plus_clair": {
    "mois": 12,
    "aod": 0.14
  },
  "mois_record": {
    "mois": "2010-06",
    "aod": 0.6
  },
  "wilayas_les_plus_chargees": [
    {
      "wilaya": "Tindouf",
      "aod_normale": 0.35
    },
    {
      "wilaya": "Adrar",
      "aod_normale": 0.34
    }
  ],
  "wilayas_les_plus_claires": [
    {
      "wilaya": "Jijel",
      "aod_normale": 0.15
    }
  ],
  "nb_lignes": {
    "poussieres-wilayas": 1725
  }
};

describe("télédétection : configuration", () => {
  it("décrit quatre données, chacune avec un seul fichier principal", () => {
    expect(CALCULS).toEqual(["forets", "occupation-sol", "neige", "poussieres"]);
    for (const calcul of CALCULS) {
      const { fichiers, slug, code } = CONFIG[calcul];
      expect(fichiers.filter((f) => "principal" in f && f.principal)).toHaveLength(1);
      expect(fichiers[0].nom).toBe(slug === "neige-algerie" ? "neige-wilayas" : slug);
      expect(code).toBe(calcul);
    }
  });

  it("formate une variation", () => {
    expect(variation(-12.5)).toBe("−12,5 %");
    expect(variation(4)).toBe("+4 %");
    expect(variation(null)).toBe("—");
  });
});

describe("télédétection : textes", () => {
  it("forêts : perte de couvert arboré, jamais « déforestation » sans nuance", () => {
    const c = champsForets(forets);
    expect(c.description.fr).toContain("236 567 hectares perdus depuis 2001");
    expect(c.readme).toContain("Perte de couvert arboré ne veut pas dire déforestation");
    expect(c.readme).toContain("2017 (46 054 ha)");
    expect(c.infos_source.nb_enregistrements).toBe(236567);
    expect(c.licence_code).toBe("CC-BY-4.0");
  });

  it("occupation du sol : photographie d'une année, crédit Copernicus", () => {
    const c = champsOccupationSol(occupation);
    expect(c.readme).toContain("photographie de 2021");
    expect(c.licence_details).toContain("Copernicus Sentinel");
    expect(c.infos_source.nb_enregistrements).toBe(69);
  });

  it("neige : hivers d'octobre à mai et mise en garde sur les moyennes mensuelles", () => {
    const c = champsNeige(neige);
    expect(c.readme).toContain("d'octobre 2025 à mai 2026");
    expect(c.readme).toContain("moyennes mensuelles vues du ciel");
    expect(c.description.fr).toContain("−12,5 %");
    expect(c.infos_source).toMatchObject({ nb_indicateurs: 4, premiere_annee_observee: 2001, derniere_annee_observee: 2026 });
  });

  it("poussières : l'AOD n'est pas la qualité de l'air au sol", () => {
    const c = champsPoussieres(poussieres);
    expect(c.readme).toContain("pas la qualité de l'air respiré au sol");
    expect(c.description.fr).toContain("Ciel le plus chargé en juin");
    expect(c.readme).toContain("Tindouf (0,35)");
  });
});

describe("télédétection : contrôles avant publication", () => {
  it("acceptent les vrais rapports", () => {
    expect(() => CONFIG.forets.controler(forets)).not.toThrow();
    expect(() => CONFIG["occupation-sol"].controler(occupation)).not.toThrow();
    expect(() => CONFIG.neige.controler(neige)).not.toThrow();
    expect(() => CONFIG.poussieres.controler(poussieres)).not.toThrow();
  });

  it("refusent des chiffres invraisemblables", () => {
    expect(() => CONFIG.forets.controler({ ...forets, couvert_2000_ha: 1000 })).toThrow();
    expect(() => CONFIG.neige.controler({ ...neige, nb_lignes: { "neige-wilayas": 10 } })).toThrow();
    expect(() => CONFIG.poussieres.controler({ ...poussieres, aod_normale_nationale: 3 })).toThrow();
    expect(() => CONFIG["occupation-sol"].controler({ ...occupation, national: { sol_nu: { surface_km2: 1, part_pct: 50 } } })).toThrow();
  });
});
