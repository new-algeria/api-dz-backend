import { describe, expect, it } from "vitest";
import {
  alleger,
  anneeReference,
  calculer,
  codeContour,
  estRegroupementOcde,
  lireDrapeaux,
  lireOcde,
  lireUis,
  ordonnerPourApercu,
  verifier,
  type EntiteContour,
  type LigneCommerce,
} from "../scripts/partenaires/calculer.js";

const carre = (x: number, y: number) => ({
  type: "Polygon" as const,
  coordinates: [[[x, y], [x + 1.00004, y], [x + 1, y + 1], [x, y + 1], [x, y]]] as [number, number][][],
});
const contour = (props: Record<string, unknown>, x = 0): EntiteContour => ({ type: "Feature", properties: props, geometry: carre(x, 0) });

describe("lecture des sources", () => {
  it("OCDE : prix courants, mesures 206 et 240, code et libellé du donneur", () => {
    const csv = [
      "STRUCTURE,STRUCTURE_ID,ACTION,DONOR: Donor,RECIPIENT: Recipient,MEASURE: Measure,UNIT_MEASURE: Unit of measure,PRICE_BASE: Price base,TIME_PERIOD: Time period,OBS_VALUE: Observation value,BASE_PER: Base period,UNIT_MULT: Unit multiplier",
      'DATAFLOW,X,I,KOR: Korea,DZA: Algeria,"206: Official development assistance (ODA), disbursements",USD: US dollar,V: Current prices,2024,3.845126,,6: Millions',
      "DATAFLOW,X,I,KOR: Korea,DZA: Algeria,240: Gross ODA,USD: US dollar,Q: Constant prices,2024,4.1,,6: Millions",
      "DATAFLOW,X,I,KOR: Korea,DZA: Algeria,296: ODA per capita,USD: US dollar,V: Current prices,2024,0.1,,6: Millions",
      "DATAFLOW,X,I,4EU001: EU Institutions,DZA: Algeria,240: Gross ODA,USD: US dollar,V: Current prices,2023,,,6: Millions",
    ].join("\n");
    expect(lireOcde(csv)).toEqual([{ annee: 2024, code: "KOR", libelle_en: "Korea", mesure: "206", valeur: 3.845126 }]);
  });

  it("OCDE : format csvfilewithlabels (code et libellé dans deux colonnes)", () => {
    const csv = [
      "STRUCTURE,STRUCTURE_ID,STRUCTURE_NAME,ACTION,DONOR,Donor,RECIPIENT,Recipient,MEASURE,Measure,UNIT_MEASURE,Unit of measure,PRICE_BASE,Price base,TIME_PERIOD,Time period,OBS_VALUE,Observation value,UNIT_MULT,Unit multiplier",
      "DATAFLOW,X,DAC2A,I,KOR,Korea,DZA,Algeria,206,ODA,USD,US dollar,V,Current prices,2024,,3.845126,,6,Millions",
      "DATAFLOW,X,DAC2A,I,KOR,Korea,DZA,Algeria,240,Gross ODA,USD,US dollar,Q,Constant prices,2024,,4.1,,6,Millions",
    ].join("\n");
    expect(lireOcde(csv)).toEqual([{ annee: 2024, code: "KOR", libelle_en: "Korea", mesure: "206", valeur: 3.845126 }]);
  });

  it("UIS : valeurs absentes écartées, estimations arrondies et signalées", () => {
    expect(
      lireUis({
        records: [
          { geoUnit: "FRA", year: 2024, value: 27022.18, magnitude: null, qualifier: "UIS_EST" },
          { geoUnit: "KOR", year: 2024, value: 27, magnitude: null, qualifier: null },
          { geoUnit: "ABW", year: 2004, value: 0, magnitude: "NA", qualifier: null },
          { geoUnit: "ABW", year: 2003, value: 0, magnitude: "NIL", qualifier: null },
          { geoUnit: "WORLD", year: 2024, value: 9, magnitude: null, qualifier: null },
        ],
      })
    ).toEqual([
      { annee: 2024, code_iso3: "FRA", etudiants: 27022, estimation: true },
      { annee: 2024, code_iso3: "KOR", etudiants: 27, estimation: false },
    ]);
  });

  it("drapeau actuel : préféré sans date de fin, jamais déprécié", () => {
    const declaration = (value: string, rank: string, fin = false) => ({ mainsnak: { datavalue: { value } }, rank, qualifiers: fin ? { P582: [] } : {} });
    const drapeaux = lireDrapeaux({
      entities: {
        Q142: { claims: { P41: [declaration("Flag of France (1976–2020).svg", "normal", true), declaration("Flag of France.svg", "preferred")] } },
        Q884: { claims: { P41: [declaration("Old.svg", "deprecated"), declaration("Flag of South Korea.svg", "normal")] } },
        Q1: { claims: {} },
      },
    });
    expect(Object.fromEntries(drapeaux)).toEqual({ Q142: "Flag of France.svg", Q884: "Flag of South Korea.svg" });
  });

  it("codes des contours, regroupements de l'OCDE, année de référence", () => {
    expect(codeContour({ ISO_A3: "-99", ISO_A3_EH: "FRA" })).toBe("FRA");
    expect(codeContour({ ISO_A3: "-99", ISO_A3_EH: "-99", ADM0_A3: "KOS" })).toBe("KOS");
    expect(["DAC", "G7", "ALLD", "DAC_EC", "1UN0", "5RDB0"].every(estRegroupementOcde)).toBe(true);
    expect(["KOR", "4EU001", "1UN014", "9PLG0_SE"].filter(estRegroupementOcde)).toEqual(["9PLG0_SE"]);
    const lignes = [2022, 2023, 2024].flatMap((annee) => Array.from({ length: 90 }, () => ({ annee }))).concat([{ annee: 2025 }, { annee: 2025 }]);
    expect(anneeReference(lignes)).toBe(2024);
  });

  it("géométrie allégée : 3 décimales, sans point répété", () => {
    const geometrie = alleger(carre(1.23456, 2));
    expect(geometrie.coordinates).toEqual([[[1.235, 2], [2.235, 2], [2.235, 3], [1.235, 3], [1.235, 2]]]);
  });
});

describe("calcul", () => {
  const commerce: LigneCommerce[] = [];
  for (let annee = 2020; annee <= 2024; annee++) {
    commerce.push({ annee, flux: "exportations", rang: 1, code_iso3: "ITA", pays: "Italie", pays_ar: "إيطاليا", pays_en: "Italy", valeur_musd: 10_000, part_pct: 30 });
    commerce.push({ annee, flux: "importations", rang: 2, code_iso3: "ITA", pays: "Italie", pays_ar: "إيطاليا", pays_en: "Italy", valeur_musd: 2_000, part_pct: 5 });
    commerce.push({ annee, flux: "exportations", rang: 4, code_iso3: "KOR", pays: "Corée du Sud", pays_ar: "كوريا الجنوبية", pays_en: "Korea", valeur_musd: 3_600, part_pct: 8 });
    commerce.push({ annee, flux: "importations", rang: 24, code_iso3: "KOR", pays: "Corée du Sud", pays_ar: "كوريا الجنوبية", pays_en: "Korea", valeur_musd: 300, part_pct: 0.7 });
    commerce.push({ annee, flux: "importations", rang: 90, code_iso3: "NZL", pays: "Nouvelle-Zélande", pays_ar: "نيوزيلندا", pays_en: "New Zealand", valeur_musd: 0, part_pct: 0 });
  }
  const contours = [
    contour({ ISO_A3_EH: "ITA", ISO_A2_EH: "IT", WIKIDATAID: "Q38", CONTINENT: "Europe" }, 0),
    contour({ ISO_A3_EH: "KOR", ISO_A2_EH: "KR", WIKIDATAID: "Q884", CONTINENT: "Asia" }, 2),
    contour({ ISO_A3_EH: "PSE", ISO_A2_EH: "PS", WIKIDATAID: "Q23792", CONTINENT: "Asia" }, 4),
    contour({ ISO_A3_EH: "NZL", ISO_A2_EH: "NZ", WIKIDATAID: "Q664", CONTINENT: "Oceania" }, 6),
    contour({ ISO_A3_EH: "DZA", ISO_A2_EH: "DZ", WIKIDATAID: "Q262", CONTINENT: "Africa" }, 8),
    contour({ ISO_A3_EH: "ATA", ISO_A2_EH: "AQ", WIKIDATAID: "Q51", CONTINENT: "Antarctica" }, 10),
    contour({ ISO_A3_EH: "ISR", ISO_A2_EH: "IL", WIKIDATAID: "Q801", CONTINENT: "Asia" }, 12),
  ];
  const resultat = calculer({
    commerce,
    ocde: [
      { annee: 2024, code: "KOR", libelle_en: "Korea", mesure: "206", valeur: 3.845126 },
      { annee: 2024, code: "KOR", libelle_en: "Korea", mesure: "240", valeur: 3.9 },
      { annee: 2024, code: "ALLD", libelle_en: "Official donors", mesure: "206", valeur: 200 },
      { annee: 2024, code: "DAC", libelle_en: "DAC countries", mesure: "206", valeur: 150 },
      { annee: 2024, code: "4EU001", libelle_en: "EU Institutions", mesure: "206", valeur: 38.9 },
      { annee: 2022, code: "ISR", libelle_en: "Israel", mesure: "206", valeur: 0.04 },
    ],
    uis: [
      { annee: 2023, code_iso3: "KOR", etudiants: 19, estimation: false },
      { annee: 2024, code_iso3: "KOR", etudiants: 27, estimation: false },
      { annee: 2024, code_iso3: "PSE", etudiants: 12, estimation: true },
      { annee: 2014, code_iso3: "ISR", etudiants: 3, estimation: false },
    ],
    contours,
    drapeaux: new Map([
      ["Q38", "Flag of Italy.svg"],
      ["Q884", "Flag of South Korea.svg"],
      ["Q219060", "Flag of Palestine.svg"],
    ]),
  });

  it("carte : un pays par relation, ni l'Algérie, ni l'Antarctique, ni un pays sans échange réel", () => {
    expect(resultat.carte.features.map((f) => f.properties.code_iso3).sort()).toEqual(["ITA", "KOR", "PSE"]);
    const coree = resultat.carte.features.find((f) => f.properties.code_iso3 === "KOR")!.properties;
    expect(coree).toMatchObject({
      nom: "Corée du Sud",
      continent: "Asie",
      echanges_musd: 3900,
      solde_musd: 3300,
      rang_client: 4,
      rang_fournisseur: 24,
      aide_nette_musd: 3.845,
      annee_aide: 2024,
      etudiants: 27,
      wikidata: "Q884",
      wikimedia_commons: "File:Flag of South Korea.svg",
    });
    expect(coree.resume).toBe("Échanges 2024 : 3 900 M$ · aide 2024 : 3,85 M$ · 27 étudiants algériens (2024)");
    expect(coree.nom_ar).toMatch(/كوريا/);
    // Ordre des propriétés : la popup du site montre les 3 premiers champs texte (nom, résumé, nom arabe).
    expect(Object.keys(coree).slice(0, 4)).toEqual(["nom", "resume", "nom_ar", "resume_ar"]);
  });

  it("pays exclus : jamais sur la carte ni dans les autres fichiers", () => {
    const codes = [
      ...resultat.carte.features.map((f) => f.properties.code_iso3),
      ...resultat.parAnnee.map((l) => l.code_iso3),
      ...resultat.aide.map((a) => a.code_donneur),
      ...resultat.etudiants.map((l) => l.code_iso3),
    ];
    expect(codes).not.toContain("ISR");
  });

  it("noms imposés : Palestine", () => {
    expect(resultat.carte.features.find((f) => f.properties.code_iso3 === "PSE")!.properties).toMatchObject({
      nom: "Palestine",
      nom_ar: "فلسطين",
      etudiants: 12,
      wikidata: "Q219060",
      wikimedia_commons: "File:Flag of Palestine.svg",
    });
  });

  it("vue pays × année, aide sans regroupements, étudiants nommés", () => {
    expect(resultat.parAnnee.find((l) => l.code_iso3 === "KOR" && l.annee === 2023)).toMatchObject({ echanges_musd: 3900, etudiants: 19, aide_nette_musd: null });
    expect(resultat.parAnnee.some((l) => l.code_iso3 === "NZL")).toBe(false);
    expect(resultat.aide.map((a) => [a.code_donneur, a.type_donneur, a.donneur])).toEqual([
      ["4EU001", "organisation", "EU Institutions"],
      ["KOR", "pays", "Corée du Sud"],
      ["ALLD", "total", "Tous les donneurs officiels"],
    ]);
    expect(resultat.aide.find((a) => a.code_donneur === "KOR")).toMatchObject({ aide_nette_musd: 3.845, aide_brute_musd: 3.9 });
    expect(resultat.etudiants.find((l) => l.code_iso3 === "PSE")).toMatchObject({ pays: "Palestine", estimation: true });
    expect(resultat.rapport).toMatchObject({ nb_pays: 3, nb_pays_avec_drapeau: 3, premier_partenaire: "Italie", annee_commerce: 2024 });
  });

  it("aperçu : la Corée du Sud toujours 3e, la France jamais dans les 3 premiers (elle suit)", () => {
    const code = (c: string) => c;
    expect(ordonnerPourApercu(["ITA", "CHN", "FRA", "ESP", "TUR", "BRA", "KOR", "USA"], code)).toEqual(["ITA", "CHN", "KOR", "FRA", "ESP", "TUR", "BRA", "USA"]);
    expect(ordonnerPourApercu(["FRA", "ITA", "CHN", "KOR"], code)).toEqual(["ITA", "CHN", "KOR", "FRA"]);
    expect(ordonnerPourApercu(["ITA", "CHN", "ESP"], code)).toEqual(["ITA", "CHN", "ESP"]);
  });

  it("refuse une carte trop pauvre", () => {
    expect(() => verifier(resultat, 2026)).toThrow(/Trop peu de pays/);
  });
});
