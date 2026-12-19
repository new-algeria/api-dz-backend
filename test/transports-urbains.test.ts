import { describe, expect, it } from "vitest";
import { champs, controler, FICHIERS, resume, type RapportTransports } from "../scripts/transports-urbains/contenu.js";

// Rapport FICTIF (chiffres ronds inventés pour le test, jamais publiés) : la forme est celle de scripts/transports-urbains/calculer.py.
const rapport: RapportTransports = {
  genere_le: "2027-01-01T10:00:00+00:00",
  date_extrait: "2026-12-31T21:00:00Z",
  nb_lignes_total: 7,
  lignes_par_mode: { metro: 1, tramway: 5, telepherique: 1 },
  km_par_mode: { metro: 10, tramway: 50, telepherique: 1.5 },
  stations_par_mode: { metro: 10, tramway: 60, telepherique: 2 },
  nb_lignes_sans_relation: 1,
  wilayas: [
    { wilaya: "Alger", code_wilaya: "16", total_km: 30 },
    { wilaya: "Oran", code_wilaya: "31", total_km: 10 },
  ],
  lignes: [
    { nom: "Métro d'Alger", mode: "Métro", wilaya: "Alger", longueur_km: 10, nb_stations: 10 },
    { nom: "Tramway d'Alger", mode: "Tramway", wilaya: "Alger", longueur_km: 20, nb_stations: 30 },
    { nom: "Tramway A", mode: "Tramway", wilaya: "Oran", longueur_km: 10, nb_stations: 20 },
    { nom: "Tramway B", mode: "Tramway", wilaya: "Oran", longueur_km: 10, nb_stations: 1 },
    { nom: "Tramway C", mode: "Tramway", wilaya: "Oran", longueur_km: 5, nb_stations: null },
    { nom: "Tramway D", mode: "Tramway", wilaya: "Oran", longueur_km: 5, nb_stations: 9 },
    { nom: "Téléphérique", mode: "Téléphérique", wilaya: "Oran", longueur_km: 1.5, nb_stations: 2 },
  ],
  nb_lignes: { lignes: 7, "lignes-tableau": 7, stations: 72, "transports-wilayas": 2 },
};

describe("transports urbains", () => {
  const fiche = champs(rapport);

  it("cite les chiffres du rapport, ligne par ligne", () => {
    expect(fiche.readme).toContain("(extrait du 31 décembre 2026)");
    expect(fiche.readme).toContain("**7 lignes** dans 2 wilayas : 1 ligne de métro (10 km), 5 lignes de tramway (50 km) et 1 téléphérique (1,5 km).");
    expect(fiche.readme).toContain("- Métro d'Alger : 10 km, 10 stations");
    expect(fiche.readme).toContain("- Tramway A (Oran) : 10 km, 20 stations");
    expect(fiche.readme).toContain("- Tramway B (Oran) : 10 km, 1 station\n");
    expect(fiche.readme).toContain("- Tramway C (Oran) : 5 km\n");
    expect(fiche.readme).not.toMatch(/\n\n\n/);
  });

  it("donne les précautions, l'attribution OSM et la licence", () => {
    expect(fiche.readme).toContain("**longueurs estimées**");
    expect(fiche.readme).toContain("1 ligne n'est connue que par ses voies");
    expect(fiche.readme).toContain("© contributeurs OpenStreetMap");
    expect(fiche.readme).toContain("GeoAlgeria par Yasser's studio");
    expect(fiche.licence_code).toBe("ODbL-1.0");
    expect(fiche.categorie_slug).toBe("transport");
    expect(fiche.wilayas).toEqual(["16", "31"]);
    expect(fiche.infos_source).toMatchObject({ nb_enregistrements: 7, unite: "lignes" });
    expect(fiche.titre.ar).toBeTruthy();
  });

  it("a un seul fichier principal, la carte des lignes", () => {
    expect(FICHIERS.filter((f) => "principal" in f)).toEqual([{ nom: "lignes", formats: ["geojson"], principal: "geojson" }]);
    expect(resume(rapport)).toBe("7 lignes (1 métro, 5 tramway, 1 téléphérique), 61,5 km");
  });

  it("bloque un extrait incomplet ou une longueur invraisemblable", () => {
    expect(() => controler(rapport)).not.toThrow();
    expect(() => controler({ ...rapport, lignes: rapport.lignes.filter((l) => l.mode !== "Métro") })).toThrow(/métro/);
    expect(() => controler({ ...rapport, lignes_par_mode: { ...rapport.lignes_par_mode, tramway: 2 } })).toThrow(/tramway/);
    expect(() => controler({ ...rapport, lignes: [...rapport.lignes, { nom: "X", mode: "Tramway", wilaya: "Oran", longueur_km: 300, nb_stations: 1 }] })).toThrow(/invraisemblables/);
    expect(() => controler({ ...rapport, stations_par_mode: { metro: 5, tramway: 5, telepherique: 0 } })).toThrow(/stations/);
  });
});
