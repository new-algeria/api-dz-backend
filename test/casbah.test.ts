import { describe, expect, it } from "vitest";
import { champs, controler, FICHIERS, resume, type RapportCasbah } from "../scripts/casbah/contenu.js";

const rapport: RapportCasbah = {
  edition: "2026-12-16.0", annee_hauteur: 2023, rayon_m: 570, batiments: 1077, batiments_autour: 807, patios: 385, perimetre_ha: 20.3,
  part_avec_hauteur_pct: 92, hauteur_mediane_m: 11.7, altitude_min_m: 34, altitude_max_m: 109, grands_contours: 34, part_grands_contours_pct: 27,
  monuments: ["Dar Aziza", "Mosquée Ketchaoua"], monuments_absents: [], octets_max: 1_600_000, nb_lignes: {},
};

describe("la Casbah en 3D", () => {
  it("ne publie que le modèle de la page et la maquette", () => {
    expect(FICHIERS.flatMap((f) => f.formats.map((format) => `${f.nom}.${format}`))).toEqual(["modele-3d-casbah.3tz", "casbah-maquette.glb", "casbah-maquette.obj", "casbah-maquette.stl"]);
    expect(FICHIERS.filter((f) => f.principal)).toHaveLength(1);
  });

  it("dit ce qui est estimé, ce qui manque, et cite chaque source", () => {
    const { readme, description, licence_code, licence_details, infos_source, titre } = champs(rapport);
    expect(readme).toContain("**1 077 bâtiments, 385 cours et patios**");
    expect(readme).toContain("pas un relevé d'architecte");
    expect(readme).toContain("estimations par satellite");
    expect(readme).toContain("dessinée par pâtés de maisons");
    expect(readme).toContain("plus petit que le site classé par l'UNESCO");
    expect(readme).toContain("- Dar Aziza\n- Mosquée Ketchaoua");
    for (const texte of [readme, licence_details]) {
      expect(texte).toContain("© contributeurs OpenStreetMap");
      expect(texte).toContain("Airbus Defence and Space GmbH");
      expect(texte).toContain("données Copernicus Sentinel modifiées");
    }
    expect(readme).toContain("un disque de 19 cm, à l'échelle 1:6 000");
    expect(licence_code).toBe("ODbL-1.0");
    expect(infos_source.nb_enregistrements).toBe(1077);
    expect(Object.keys(titre)).toEqual(Object.keys(description));
    expect(resume(rapport)).toContain("385 patios");
  });

  it("bloque un contour, un raster, un relief ou un monument douteux", () => {
    expect(() => controler(rapport)).not.toThrow();
    expect(() => controler({ ...rapport, batiments: 300 })).toThrow(/ordre de grandeur/);
    expect(() => controler({ ...rapport, patios: 12 })).toThrow(/patios/);
    expect(() => controler({ ...rapport, perimetre_ha: 400 })).toThrow(/Périmètre/);
    expect(() => controler({ ...rapport, part_avec_hauteur_pct: 10 })).toThrow(/raster/);
    expect(() => controler({ ...rapport, hauteur_mediane_m: 45 })).toThrow(/invraisemblable/);
    expect(() => controler({ ...rapport, altitude_max_m: 40 })).toThrow(/Relief/);
    expect(() => controler({ ...rapport, monuments_absents: ["Dar Aziza"] })).toThrow(/monuments\.py/);
  });
});
