import { describe, expect, it } from "vitest";
import { champsBrulures, champsRelief, champsSols, CONFIG, type RapportBrulures, type RapportRelief, type RapportSols } from "../scripts/terre/contenu.js";

// Vrais rapports (calculs complets de décembre 2026).
const relief: RapportRelief = {"nb_communes": 1541, "communes_sans_valeur": 0, "nb_wilayas": 69, "surface_km2": 2313341, "altitude_moyenne_m": 557, "altitude_mediane_m": 478, "pente_moyenne_deg": 2.3, "tranches": {"moins_200m": 7.4, "200_500m": 45.8, "500_1000m": 35.0, "1000_1500m": 10.7, "plus_1500m": 1.0}, "point_culminant": {"altitude_m": 2865, "commune": "Tamanrasset", "wilaya": "Tamanrasset"}, "point_le_plus_bas_m": -49, "wilayas_les_plus_hautes": [{"wilaya": "Aflou", "altitude_moyenne_m": 1240}, {"wilaya": "El Aricha", "altitude_moyenne_m": 1187}, {"wilaya": "Naâma", "altitude_moyenne_m": 1156}, {"wilaya": "Batna", "altitude_moyenne_m": 1113}, {"wilaya": "Djanet", "altitude_moyenne_m": 1073}], "wilayas_les_plus_basses": [{"wilaya": "El Oued", "altitude_moyenne_m": 78}, {"wilaya": "Alger", "altitude_moyenne_m": 80}, {"wilaya": "El M'Ghair", "altitude_moyenne_m": 107}], "wilayas_les_plus_pentues": [{"wilaya": "Béjaïa", "pente_moyenne_deg": 15.8}, {"wilaya": "Jijel", "pente_moyenne_deg": 15.4}, {"wilaya": "Tizi Ouzou", "pente_moyenne_deg": 14.4}], "communes_les_plus_hautes": [{"commune": "Teniet El Abed", "wilaya": "Batna", "altitude_moyenne_m": 1644}, {"commune": "Inoughissene", "wilaya": "Batna", "altitude_moyenne_m": 1643}, {"commune": "Larbaa", "wilaya": "Batna", "altitude_moyenne_m": 1575}, {"commune": "Arris", "wilaya": "Batna", "altitude_moyenne_m": 1556}, {"commune": "Ichmoul", "wilaya": "Batna", "altitude_moyenne_m": 1511}], "nb_lignes": {"relief-wilayas": 69, "relief-communes": 1541, "relief-national": 5, "points-culminants": 69}};
const sols: RapportSols = {"nb_communes": 1541, "communes_sans_valeur": 17, "nb_wilayas": 69, "couverture_pct": 99.8, "national": {"ph_eau": 8.2, "carbone_organique_g_kg": 5.1, "argile_pct": 24.5, "sable_pct": 48.2, "limon_pct": 27.3, "azote_g_kg": 0.9, "densite_apparente_kg_dm3": 1.42, "cec_cmol_kg": 21.8, "stock_carbone_t_ha": 18.4, "texture": "Limono-argilo-sableuse", "texture_en": "Sandy clay loam", "texture_ar": "طميية طينية رملية"}, "stock_carbone_total_mt": 4258, "textures_communes": {"Limono-argileuse": 1024, "Limoneuse (franche)": 427, "Limono-argilo-sableuse": 68, "Limono-sableuse": 5}, "wilayas_plus_carbone": [{"wilaya": "Jijel", "carbone_organique_g_kg": 32.8}, {"wilaya": "Tizi Ouzou", "carbone_organique_g_kg": 28.5}, {"wilaya": "Skikda", "carbone_organique_g_kg": 27.3}, {"wilaya": "Annaba", "carbone_organique_g_kg": 27.1}, {"wilaya": "Béjaïa", "carbone_organique_g_kg": 26.6}], "wilayas_moins_carbone": [{"wilaya": "Tindouf", "carbone_organique_g_kg": 3.1}, {"wilaya": "Bordj Badji Mokhtar", "carbone_organique_g_kg": 3.3}, {"wilaya": "In Guezzam", "carbone_organique_g_kg": 3.4}], "wilayas_ph_le_plus_bas": [{"wilaya": "Jijel", "ph_eau": 6.2}, {"wilaya": "Tizi Ouzou", "ph_eau": 6.4}, {"wilaya": "Skikda", "ph_eau": 6.5}], "wilayas_ph_le_plus_haut": [{"wilaya": "El Meniaa", "ph_eau": 8.4}, {"wilaya": "Djanet", "ph_eau": 8.4}, {"wilaya": "In Salah", "ph_eau": 8.4}], "wilayas_plus_argileuses": [{"wilaya": "Annaba", "argile_pct": 34.6}, {"wilaya": "Tipaza", "argile_pct": 34.5}, {"wilaya": "Skikda", "argile_pct": 33.9}], "nb_lignes": {"sols-wilayas": 69, "sols-communes": 1541, "sols-national": 10}};
const brulures: RapportBrulures = {"premiere_annee": 2001, "derniere_annee": 2025, "nb_annees": 25, "surface_derniere_annee_ha": 12772, "moyenne_annuelle_ha": 88805, "annee_max": 2012, "surface_annee_max_ha": 285625, "surface_totale_ha": 2220129, "part_ete_pct": 95.7, "mois_le_plus_touche": "août", "wilayas_les_plus_touchees": [{"wilaya": "Aïn Defla", "surface_totale_ha": 198924}, {"wilaya": "Béjaïa", "surface_totale_ha": 190724}, {"wilaya": "El Tarf", "surface_totale_ha": 147792}, {"wilaya": "Tizi Ouzou", "surface_totale_ha": 123622}, {"wilaya": "Skikda", "surface_totale_ha": 118062}], "communes_les_plus_touchees": [{"commune": "Oued Djemaa", "wilaya": "Aïn Defla", "surface_totale_ha": 68820}, {"commune": "Tarik-Ibn-Ziad", "wilaya": "Aïn Defla", "surface_totale_ha": 36964}, {"commune": "Ouled Hellal", "wilaya": "Ksar El Boukhari", "surface_totale_ha": 33272}, {"commune": "Ain Zitoun", "wilaya": "Oum El Bouaghi", "surface_totale_ha": 32757}, {"commune": "M'sara", "wilaya": "Khenchela", "surface_totale_ha": 29172}], "par_annee": {"2001": 68047, "2002": 42996, "2003": 92346, "2004": 114349, "2005": 115658, "2006": 53450, "2007": 201607, "2008": 99516, "2009": 130963, "2010": 82644, "2011": 63797, "2012": 285625, "2013": 33980, "2014": 122184, "2015": 49543, "2016": 48856, "2017": 130062, "2018": 5517, "2019": 73886, "2020": 121690, "2021": 150197, "2022": 55339, "2023": 60748, "2024": 4358, "2025": 12772}, "nb_lignes": {"surfaces-brulees-wilayas": 1725, "surfaces-brulees-communes": 1541, "surfaces-brulees-communes-annuelles": 4144, "surfaces-brulees-mensuelles": 300, "surfaces-brulees-nationale": 75}};

describe("relief", () => {
  const fiche = champsRelief(relief);
  it("cite les vrais chiffres", () => {
    expect(fiche.readme).toContain("altitude moyenne de **557 m** (médiane 478 m)");
    expect(fiche.readme).toContain("80,8 % du territoire se situe entre 200 et 1 000 m");
    expect(fiche.readme).toContain("**2 865 m**, dans la commune de Tamanrasset (wilaya de Tamanrasset) : c'est le massif de l'Atakor");
    expect(fiche.readme).toContain("à −49 m, sous le niveau de la mer");
    expect(fiche.readme).toContain("Béjaïa (15,8°)");
    expect(fiche.readme).not.toMatch(/\n\n\n/);
  });
  it("donne les précautions, la mention Copernicus et la licence", () => {
    expect(fiche.readme).toContain("modèle de **surface**");
    expect(fiche.readme).toContain("fourni dans le cadre de COPERNICUS par l'Union européenne et l'ESA");
    expect(fiche).toMatchObject({ source_slug: "copernicus-dem", licence_code: "ODbL-1.0", categorie_slug: "environnement" });
  });
  it("contrôle avant de publier", () => {
    expect(() => CONFIG.relief.controler(relief)).not.toThrow();
    expect(() => CONFIG.relief.controler({ ...relief, communes_sans_valeur: 12 })).toThrow();
    expect(() => CONFIG.relief.controler({ ...relief, point_culminant: null })).toThrow();
  });
});

describe("surfaces brûlées", () => {
  const fiche = champsBrulures(brulures);
  it("cite les vrais chiffres", () => {
    expect(fiche.readme).toContain("**2 220 129 hectares** ont brûlé en Algérie de 2001 à 2025, soit 88 805 ha par an");
    expect(fiche.readme).toContain("2012 (285 625 ha), 2007 (201 607 ha) et 2021 (150 197 ha)");
    expect(fiche.readme).toContain("95,7 % des surfaces brûlées le sont de juin à septembre, et août");
    expect(fiche.readme).toContain("Aïn Defla (198 924 ha)");
    expect(fiche.infos_source).toMatchObject({ nb_enregistrements: 2220129, premiere_annee_observee: 2001 });
  });
  it("donne les précautions et la licence", () => {
    expect(fiche.readme).toContain("**estimations satellite**");
    expect(fiche.readme).toContain("Direction générale des forêts");
    expect(fiche).toMatchObject({ source_slug: "nasa-modis", licence_code: "ODbL-1.0" });
  });
  it("contrôle avant de publier", () => {
    expect(() => CONFIG.brulures.controler(brulures)).not.toThrow();
    expect(() => CONFIG.brulures.controler({ ...brulures, part_ete_pct: 20 })).toThrow();
    expect(() => CONFIG.brulures.controler({ ...brulures, nb_annees: 5 })).toThrow();
  });
});

describe("sols", () => {
  const fiche = champsSols(sols);
  it("cite les vrais chiffres", () => {
    expect(fiche.readme).toContain("**pH de 8,2** (basique), 5,1 g de carbone organique par kg, et une texture limono-argilo-sableuse");
    expect(fiche.readme).toContain("**4 258 millions de tonnes de carbone organique**");
    expect(fiche.readme).toContain("Jijel (32,8 g/kg)");
    expect(fiche.readme).toContain("« limono-argileuse » (1 024 communes)");
    expect(fiche.readme).toContain("17 communes très urbanisées");
  });
  it("donne les précautions et la licence", () => {
    expect(fiche.readme).toContain("SoilGrids **prédit**");
    expect(fiche.readme).toContain("CC BY 4.0");
    expect(fiche).toMatchObject({ source_slug: "soilgrids", licence_code: "ODbL-1.0", categorie_slug: "agriculture" });
  });
  it("contrôle avant de publier", () => {
    expect(() => CONFIG.sols.controler(sols)).not.toThrow();
    expect(() => CONFIG.sols.controler({ ...sols, couverture_pct: 60 })).toThrow();
  });
});
