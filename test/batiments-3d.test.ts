import { describe, expect, it } from "vitest";
import { champs, controler, FICHIERS, resume, type RapportBatiments3D } from "../scripts/batiments-3d/contenu.js";

const ville = (code: string, nom: string, batiments: number, satellites: string[] = []) => ({
  code, ville: nom, batiments, satellites, part_avec_hauteur_pct: 88.3, hauteur_mediane_m: 7.6, hauteur_p90_m: 14, immeubles_19m_et_plus: 1234,
  emprise_km2: 100, surface_km2: 1089, tuiles: 1402, tuiles_sol: 111, centre_batiments: 11_781,
});
const rapport: RapportBatiments3D = {
  annee_hauteur: 2023, seuil_confiance: 0.75, seuil_presence: 0.5, ecart_max_m: 200, satellite_batiments_min: 10_000, satellite_ecart_max_m: 1500,
  batiments: 1_061_000, octets_max: 60_000_000, centre_cote_m: 4000, echelle_impression: 20_000, annee_couleurs: 2026,
  villes: [ville("alger", "Alger", 752_233, ["Meftah", "Boufarik"]), ville("oran", "Oran", 168_000), ville("constantine", "Constantine", 95_101, ["El Khroub", "Ali Mendjeli"]), ville("bejaia", "Béjaïa", 45_876)],
  nb_lignes: {},
};

describe("bâtiments en 3D", () => {
  it("ne publie, par ville, que le modèle 3D et la maquette du centre dans ses trois formats", () => {
    expect(FICHIERS.flatMap((f) => f.formats.map((format) => `${f.nom}.${format}`))).toEqual([
      ...["alger", "oran", "constantine", "bejaia"].map((v) => `modele-3d-${v}.3tz`),
      ...["alger", "oran", "constantine", "bejaia"].flatMap((v) => ["glb", "obj", "stl"].map((format) => `centre-${v}.${format}`)),
    ]);
    expect(FICHIERS.filter((f) => f.principal).map((f) => f.nom)).toEqual(["modele-3d-alger"]);
    expect(champs(rapport).readme).not.toMatch(/GeoParquet|hauteurs-communes|contours-agglomerations|fichiers-3d/);
  });

  it("dit que les hauteurs sont estimées et que le périmètre n'est pas officiel", () => {
    const { readme, licence_code, infos_source, description } = champs(rapport);
    expect(readme).toContain("**1 061 000 bâtiments** à Alger, Oran, Constantine et Béjaïa");
    expect(readme).toContain("| Alger | 752 233 |");
    expect(readme).toContain("Meftah et Boufarik pour Alger ; El Khroub et Ali Mendjeli pour Constantine");
    expect(readme).toContain("jamais des mesures");
    expect(readme).toContain("**calculé, pas officiel**");
    expect(readme).toContain("GeoAlgeria par Yasser's studio");
    expect(readme).toContain("données Copernicus Sentinel modifiées (2026)");
    expect(readme).toContain("les façades et leurs fenêtres sont illustratives");
    expect(readme).toContain("© contributeurs OpenStreetMap");
    expect(readme).toContain("un carré de 4 km de côté (11 781 bâtiments à Alger, ");
    expect(readme).toContain("Le sol, les rues et la mer n'y sont pas");
    expect(readme).toContain("20 cm de côté, à l'échelle 1:20 000");
    expect(description.fr).toContain("hauteur estimée");
    expect(description.en).toContain("in Algiers, Oran, Constantine and Béjaïa,");
    expect(description.ar).toContain("وقسنطينة وبجاية");
    expect(licence_code).toBe("ODbL-1.0");
    expect(infos_source.nb_enregistrements).toBe(1_061_000);
    expect(resume(rapport)).toContain("Alger 752 233");
  });

  it("bloque une ville absente, un raster manquant ou un fichier trop gros", () => {
    const avec = (i: number, v: object) => ({ ...rapport, villes: rapport.villes.map((x, k) => (k === i ? { ...x, ...v } : x)) });
    expect(() => controler(rapport)).not.toThrow();
    expect(() => controler({ ...rapport, villes: rapport.villes.slice(0, 2) })).toThrow(/constantine/);
    expect(() => controler(avec(0, { batiments: 90_000 }))).toThrow(/ordre de grandeur/);
    expect(() => controler(avec(1, { part_avec_hauteur_pct: 20 }))).toThrow(/raster manquant/);
    expect(() => controler(avec(2, { hauteur_mediane_m: 60 }))).toThrow(/invraisemblable/);
    expect(() => controler(avec(1, { centre_batiments: 0 }))).toThrow(/maquette du centre/);
    expect(() => controler(avec(3, { tuiles_sol: 0 }))).toThrow(/tuiles de sol/);
    expect(() => controler({ ...rapport, octets_max: 120_000_000 })).toThrow(/100 Mo/);
  });
});
