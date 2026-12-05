import { describe, expect, it } from "vitest";
import { champsEolien, champsSolaire, deWilaya, virgule1, type RapportEolien, type RapportSolaire } from "../scripts/energies-renouvelables/contenu.js";

const solaire: RapportSolaire = {
  nb_wilayas: 69,
  national: { production_pv_kwh_kwc_an: 1869, rayonnement_global_kwh_m2_an: 2163, rayonnement_direct_kwh_m2_an: 2141, temperature_moyenne_c: 23.8 },
  part_au_dessus_1800_kwh_pct: 89.9,
  premiere_wilaya: { code_wilaya: "56", wilaya: "Djanet", production_pv_kwh_kwc_an: 1982 },
  derniere_wilaya: { code_wilaya: "18", wilaya: "Jijel", production_pv_kwh_kwc_an: 1494 },
  mois_max: 3,
  mois_min: 11,
  nb_lignes: {},
};
const eolien: RapportEolien = {
  nb_wilayas: 69,
  national: { vitesse_vent_50m_ms: 5.82, vitesse_vent_100m_ms: 7.02, vitesse_vent_150m_ms: 7.94, densite_puissance_100m_w_m2: 354, facteur_capacite_iec2_pct: 36.1 },
  surface_au_dessus_7ms_km2: 1402204,
  part_au_dessus_7ms_pct: 60.6,
  premiere_wilaya: { code_wilaya: "53", wilaya: "In Salah", vitesse_vent_100m_ms: 7.86 },
  derniere_wilaya: { code_wilaya: "15", wilaya: "Tizi Ouzou", vitesse_vent_100m_ms: 4.34 },
  nb_lignes: {},
};

describe("énergies renouvelables : textes des données", () => {
  it("élide devant une voyelle", () => {
    expect(deWilaya("In Salah")).toBe("d'In Salah");
    expect(deWilaya("Djanet")).toBe("de Djanet");
    expect(deWilaya("El Oued")).toBe("d'El Oued");
  });

  it("garde toujours une décimale pour les vitesses", () => {
    expect(virgule1(7.02)).toBe("7,0");
    expect(virgule1(7.86)).toBe("7,9");
  });

  it("solaire : chiffres du calcul, source et licence", () => {
    const champs = champsSolaire(solaire);
    expect(champs.description.fr).toContain("1 869 kWh par an");
    expect(champs.description.fr).toContain("89,9 %");
    expect(champs.description.fr).toContain("La wilaya de Djanet");
    expect(champs.readme).toContain("Mois le plus productif : mars");
    expect(champs.readme).toContain("CC BY 4.0");
    expect(champs).toMatchObject({ source_slug: "global-solar-atlas", licence_code: "CC-BY-4.0", categorie_slug: "energie" });
  });

  it("éolien : chiffres du calcul, source et licence", () => {
    const champs = champsEolien(eolien);
    expect(champs.description.fr).toContain("7,0 m/s");
    expect(champs.description.fr).toContain("La wilaya d'In Salah arrive en tête avec 7,9 m/s");
    expect(champs.description.en).toContain("7.0 m/s");
    expect(champs.readme).toContain("1 402 204 km²");
    expect(champs).toMatchObject({ source_slug: "global-wind-atlas", licence_code: "CC-BY-4.0", categorie_slug: "energie" });
  });
});
