import { describe, expect, it } from "vitest";
import { FICHIERS, champsBarrage, champsVegetation, ndvi, variation, type RapportVegetation } from "../scripts/vegetation/contenu.js";

const rapport: RapportVegetation = {
  annees: [2001, 2002, 2025],
  premier_mois: "2000-02",
  dernier_mois: "2026-10",
  nb_wilayas: 69,
  annees_pluie: [2001, 2002, 2025],
  isohyetes: [200, 300],
  seuil_vert: 0.2,
  ndvi_national: { "2001": 0.081, "2002": 0.079, "2025": 0.088 },
  ndvi_zone: { "2001": 0.132, "2002": 0.127, "2025": 0.141 },
  pluie_zone: { "2001": 247, "2002": 198, "2025": null },
  surface_verte_zone: { "2001": 120, "2002": 90, "2025": 300 },
  evolution_nationale_pct: 4,
  evolution_zone_pct: 6.7,
  evolution_pluie_zone_pct: 0.9,
  periodes_comparees: [[2001, 2005], [2021, 2025]],
  surface_zone_km2: 70823,
  wilayas_zone: [
    { wilaya: "Naâma", surface_km2: 24359, part_de_la_zone_pct: 34.4 },
    { wilaya: "El Bayadh", surface_km2: 8338, part_de_la_zone_pct: 11.8 },
  ],
  wilayas_les_plus_vertes: [
    { wilaya: "El Tarf", ndvi: 0.561 },
    { wilaya: "Jijel", ndvi: 0.55 },
    { wilaya: "Skikda", ndvi: 0.54 },
  ],
  plus_fortes_progressions: [{ wilaya: "El Oued", evolution_pct: 25 }],
  nb_lignes: { "vegetation-wilayas": 207 },
};

describe("végétation : textes des données", () => {
  it("formate un NDVI et une variation", () => {
    expect(ndvi(0.1)).toBe("0,100");
    expect(ndvi(null)).toBe("—");
    expect(variation(-4)).toBe("−4 %");
  });

  it("végétation par wilaya : années, wilayas les plus vertes, évolution", () => {
    const champs = champsVegetation(rapport);
    expect(champs.titre.fr).toBe("Végétation par wilaya (2001–2025)");
    expect(champs.description.fr).toContain("depuis 2000");
    expect(champs.description.fr).toContain("El Tarf, Jijel, Skikda");
    expect(champs.description.fr).toContain("2021–2025 par rapport à 2001–2005 : +4 %");
    expect(champs.readme).toContain("| 2025 | 0,088 |");
    expect(champs.readme).toContain("10.5067/MODIS/MOD13C2.061");
    expect(champs).toMatchObject({ source_slug: "nasa-modis", licence_code: "CC-BY-4.0", categorie_slug: "environnement" });
    expect(champs.infos_source).toMatchObject({ nb_indicateurs: 7, premiere_annee_observee: 2001, derniere_annee_observee: 2025 });
  });

  it("Barrage vert : zone, wilayas, pluie et prudence sur l'effet des plantations", () => {
    const champs = champsBarrage(rapport);
    expect(champs.titre.fr).toBe("Barrage vert : la verdure de la steppe (2001–2025)");
    expect(champs.description.fr).toContain("entre 200 et 300 mm");
    expect(champs.description.fr).toContain("70 823 km²");
    expect(champs.description.fr).toContain("+6,7 % (pluie : +0,9 %)");
    expect(champs.readme).toContain("| 2025 | 0,141 | — |");
    expect(champs.readme).toContain("| Naâma | 24 359 | 34,4 % |");
    expect(champs.readme).toContain("ne mesure pas, à elle seule, l'effet des plantations");
    expect(champs.infos_source).toMatchObject({ nb_indicateurs: 4, surface_zone_km2: 70823 });
  });

  it("un seul fichier principal par donnée", () => {
    for (const fichiers of Object.values(FICHIERS)) expect(fichiers.filter((f) => f.principal)).toHaveLength(1);
  });
});
