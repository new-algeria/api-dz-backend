import { describe, expect, it } from "vitest";
import {
  anomalies,
  champs,
  choisirPoints,
  controler,
  enMinutes,
  enTexte,
  hegirien,
  horairesAnnuels,
  horairesDuJour,
  jourJulien,
  prochainRamadan,
  ramadanParJour,
  ramadanParWilaya,
  rapportPriere,
  type WilayasGeoJson,
} from "../scripts/priere/contenu.js";

// Trois chefs-lieux (coordonnées arrondies) : Alger, Tindouf (extrême ouest), El Tarf (extrême est).
const wilayas = (features: WilayasGeoJson["features"]): WilayasGeoJson => ({ features });
const point = (code: number, nom: string, lng: number, lat: number) => ({
  geometry: { type: "Point", coordinates: [lng, lat] as [number, number] },
  properties: { code, name_fr: nom, name_ar: nom },
});
const ALGER = point(16, "Alger", 3.0582, 36.7763);
const TINDOUF = point(37, "Tindouf", -8.1474, 27.6711);
const EL_TARF = point(36, "El Tarf", 8.3138, 36.7672);
const TROIS = [ALGER, TINDOUF, EL_TARF].map((f) => ({ code_wilaya: String(f.properties.code).padStart(2, "0"), wilaya: f.properties.name_fr, wilaya_ar: f.properties.name_ar, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] }));

const texte = (h: number) => enTexte(enMinutes(h));

describe("astronomie", () => {
  it("jour julien de référence", () => {
    expect(jourJulien(2000, 1, 1)).toBe(2451544.5);
    expect(jourJulien(2027, 2, 8)).toBe(2461444.5);
  });

  it("heures d'Alger le premier jour du Ramadan 1448 (vérifiées à la minute près avec la bibliothèque adhan)", () => {
    const h = horairesDuJour(2027, 2, 8, 36.7763, 3.0582);
    expect([h.fajr, h.lever, h.dhuhr, h.asr, h.maghrib, h.isha].map(texte)).toEqual(["06:16", "07:44", "13:02", "15:57", "18:20", "19:43"]);
  });

  it("l'ouest prie plus tard que l'est à la même heure légale", () => {
    const tindouf = horairesDuJour(2027, 2, 8, 27.6711, -8.1474);
    const elTarf = horairesDuJour(2027, 2, 8, 36.7672, 8.3138);
    expect(tindouf.maghrib - elTarf.maghrib).toBeGreaterThan(1);
  });

  it("jours plus longs en été qu'en hiver", () => {
    const hiver = horairesDuJour(2027, 12, 21, 36.7763, 3.0582);
    const ete = horairesDuJour(2027, 6, 21, 36.7763, 3.0582);
    expect(ete.maghrib - ete.lever).toBeGreaterThan(hiver.maghrib - hiver.lever + 4);
  });

  it("format des heures", () => {
    expect(enTexte(5 * 60 + 7)).toBe("05:07");
    expect(enMinutes(18.3333)).toBe(1100);
  });
});

describe("calendrier", () => {
  it("Ramadan 1448 d'après le calendrier Umm al-Qura", () => {
    const r = prochainRamadan(new Date("2026-12-21T12:00:00Z"));
    expect(r.annee_hegire).toBe(1448);
    expect(r.jours[0].iso).toBe("2027-02-08");
    expect(r.jours).toHaveLength(29);
    expect(hegirien(Date.UTC(2027, 1, 8))).toEqual({ jour: 1, mois: 9, annee: 1448 });
  });

  it("revient au premier jour quand le Ramadan est commencé", () => {
    expect(prochainRamadan(new Date("2027-02-20T12:00:00Z")).jours[0].iso).toBe("2027-02-08");
    expect(prochainRamadan(new Date("2027-03-20T12:00:00Z")).annee_hegire).toBe(1449);
  });
});

describe("fichiers", () => {
  it("refuse un chef-lieu absent ou un compte différent de 69", () => {
    expect(() => choisirPoints(wilayas([ALGER]))).toThrow(/69/);
    expect(() => choisirPoints(wilayas([{ ...ALGER, geometry: null }]))).toThrow(/chef-lieu/);
  });

  it("Ramadan par wilaya et par jour", () => {
    const ramadan = prochainRamadan(new Date("2026-12-21T12:00:00Z"));
    const parWilaya = ramadanParWilaya(TROIS, ramadan);
    const alger = parWilaya.find((l) => l.code_wilaya === "16")!;
    expect(alger.decalage_iftar_alger_minutes).toBe(0);
    expect(alger.iftar_premier_jour).toBe("18:20");
    expect(alger.duree_jeune_premier_jour_minutes).toBe(18 * 60 + 20 - (6 * 60 + 16));
    expect(parWilaya.find((l) => l.code_wilaya === "37")!.decalage_iftar_alger_minutes).toBeGreaterThan(40);
    expect(parWilaya.find((l) => l.code_wilaya === "36")!.decalage_iftar_alger_minutes).toBeLessThan(-15);
    const parJour = ramadanParJour(TROIS, ramadan);
    expect(parJour).toHaveLength(3 * 29);
    expect(parJour[28].jour_ramadan).toBe(29);
    expect(anomalies(parJour)).toEqual([]);

    const r = rapportPriere(ramadan, parWilaya, parJour, [2027, 2028]);
    expect(r.iftar_plus_tot.wilaya).toBe("El Tarf");
    expect(r.iftar_plus_tard.wilaya).toBe("Tindouf");
    expect(() => controler(r)).toThrow(/incomplet/); // 3 wilayas au lieu de 69
    const fiche = champs(r);
    expect(fiche.readme).toContain("8 février 2027");
    expect(fiche.readme).toContain("calcul astronomique indicatif");
    expect(fiche.licence_code).toBe("CC-BY-4.0");
  });

  it("horaires de toute l'année, sans anomalie", () => {
    const lignes = horairesAnnuels(TROIS, [2028]);
    expect(lignes).toHaveLength(3 * 366);
    expect(anomalies(lignes)).toEqual([]);
    expect(anomalies([{ ...lignes[0], maghrib: "12:00" }])).toHaveLength(1);
  });
});
