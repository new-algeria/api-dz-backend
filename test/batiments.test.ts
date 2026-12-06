import { describe, expect, it } from "vitest";
import { champs, controler, FICHIERS, grandNombre, type RapportBatiments } from "../scripts/batiments/contenu.js";

const taille = (t: string, b: number, p: number) => ({ taille: t, batiments: b, part_batiments_pct: p, surface_batiments_km2: 1, part_surface_pct: 1 });

const rapport: RapportBatiments = {
  nb_communes: 1541,
  nb_wilayas: 69,
  seuil_confiance: 0.75,
  batiments: 8_400_000,
  detections_toutes_confiances: 12_000_000,
  surface_batiments_km2: 1290.4,
  surface_moyenne_m2: 154,
  hors_communes: 9000,
  communes_sans_batiment: 12,
  annee_population: null,
  communes_avec_population: 0,
  tailles: [taille("Moins de 50 m²", 1, 19.4), taille("50 à 150 m²", 1, 44.4), taille("150 à 500 m²", 1, 34), taille("500 m² et plus", 1, 2.2)],
  premieres_communes: [{ nom: "Djelfa", wilaya: "Djelfa", batiments: 57133 }],
  communes_les_plus_denses: [{ nom: "El Mouradia", wilaya: "Alger", batiments_par_km2: 1665.4 }],
  premieres_wilayas: [
    { nom: "Alger", wilaya: "Alger", batiments: 484503 },
    { nom: "Tizi Ouzou", wilaya: "Tizi Ouzou", batiments: 421675 },
  ],
  nb_lignes: { "batiments-communes": 1541, "batiments-wilayas": 69 },
};

describe("bâtiments par commune", () => {
  it("écrit les grands nombres lisiblement", () => {
    expect(grandNombre(8_400_000)).toBe("8,4 millions");
    expect(grandNombre(1_200_000)).toBe("1,2 million");
    expect(grandNombre(484_503)).toBe("484 503");
  });

  it("a un seul fichier principal, la carte des communes", () => {
    expect(FICHIERS.filter((f) => "principal" in f)).toEqual([{ nom: "batiments-communes", formats: ["geojson"], principal: "geojson" }]);
  });

  it("rédige la fiche avec les vrais chiffres et les mises en garde", () => {
    const c = champs(rapport);
    expect(c.licence_code).toBe("ODbL-1.0");
    expect(c.readme).toContain("**8,4 millions de bâtiments**");
    expect(c.readme).toContain("Alger (484 503) et Tizi Ouzou (421 675)");
    expect(c.readme).toContain("El Mouradia (Alger, 1 665 bâtiments au km²)");
    expect(c.readme).toContain("pas un logement");
    expect(c.readme).toContain("GeoAlgeria par Yasser's studio");
    expect(c.readme).not.toContain("pour 1 000 habitants");
    expect(c.infos_source.nb_enregistrements).toBe(8_400_000);
    expect(champs({ ...rapport, annee_population: 2025 }).readme).toContain("pour 1 000 habitants (population WorldPop 2025");
  });

  it("bloque une publication incomplète ou invraisemblable", () => {
    expect(() => controler(rapport)).not.toThrow();
    expect(() => controler({ ...rapport, batiments: 900_000 })).toThrow(/invraisemblable/);
    expect(() => controler({ ...rapport, communes_sans_batiment: 400 })).toThrow(/sans bâtiment/);
    expect(() => controler({ ...rapport, nb_wilayas: 68 })).toThrow(/Wilayas/);
    expect(() => controler({ ...rapport, hors_communes: 4_500_000 })).not.toThrow(); // pays voisins du cadre
  });
});
