import { describe, expect, it } from "vitest";
import { champs, controler, FICHIERS, type RapportRoutes } from "../scripts/routes/contenu.js";

// Rapport FICTIF (chiffres ronds inventés pour le test, jamais publiés) : la forme est celle de scripts/routes/calculer.py.
const rapport: RapportRoutes = {
  genere_le: "2026-12-07T10:00:00+00:00",
  date_extrait: "2026-12-06T21:00:00Z",
  nb_communes: 1541,
  nb_wilayas: 69,
  surface_km2: 2_380_000,
  km_par_classe: { autoroutes: 3000, voies_express: 2000, routes_principales: 10000, routes_secondaires: 20000, routes_tertiaires: 30000, voies_locales: 100000, pistes: 80000 },
  routes_km: 165000,
  routes_nationales_km: 25000,
  densite_km_pour_100km2: 6.9,
  annee_population: 2025,
  routes_km_pour_1000_hab: 3.5,
  hors_communes_km: 500,
  nb_troncons_grands_axes: 4000,
  wilayas_les_plus_denses: [{ wilaya: "Alger", densite_km_pour_100km2: 900 }, { wilaya: "Blida", densite_km_pour_100km2: 300 }],
  wilayas_les_moins_denses: [{ wilaya: "Djanet", densite_km_pour_100km2: 0.5 }],
  wilayas_plus_d_autoroutes: [{ wilaya: "Alger", autoroutes_km: 400 }],
  nb_lignes: { "routes-wilayas": 69 },
};

describe("réseau routier", () => {
  const fiche = champs(rapport);
  it("cite les chiffres du rapport, estimés", () => {
    expect(fiche.readme).toContain("(extrait du 6 décembre 2026)");
    expect(fiche.readme).toContain("**165 000 km de routes et de rues** estimés dans OpenStreetMap, sans les pistes, dont 3 000 km d'autoroutes");
    expect(fiche.readme).toContain("S'y ajoutent 80 000 km de pistes. Cela fait 6,9 km de routes pour 100 km²");
    expect(fiche.readme).toContain("- Alger : 900 km");
    expect(fiche.readme).toContain("Djanet (0,5 km).");
    expect(fiche.readme).toContain("pour 1 000 habitants (population 2025)");
    expect(fiche.readme).not.toMatch(/\n\n\n/);
  });
  it("donne les précautions, l'attribution OSM et la licence", () => {
    expect(fiche.readme).toContain("**longueurs estimées**");
    expect(fiche.readme).toContain("comptée deux fois");
    expect(fiche.readme).toContain("© contributeurs OpenStreetMap");
    expect(fiche.readme).toContain("GeoAlgeria par Yasser's studio");
    expect(fiche).toMatchObject({ source_slug: "openstreetmap", licence_code: "ODbL-1.0", categorie_slug: "transport" });
  });
  it("contrôle les chiffres avant de publier", () => {
    expect(() => controler(rapport)).not.toThrow();
    expect(() => controler({ ...rapport, nb_wilayas: 58 })).toThrow();
    expect(() => controler({ ...rapport, routes_km: 1000 })).toThrow();
    expect(() => controler({ ...rapport, hors_communes_km: 20000 })).toThrow();
  });
  it("publie le tableau des wilayas comme fichier principal", () => {
    expect(FICHIERS.filter((f) => "principal" in f).map((f) => f.nom)).toEqual(["routes-wilayas"]);
  });
});
