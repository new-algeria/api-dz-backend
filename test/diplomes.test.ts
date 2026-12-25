import { describe, expect, it } from "vitest";
import {
  AUTRES_SOURCES, anneesIncompletes, champs, CODES_UIS, controler, DOMAINES, EFFECTIFS_MESRS, lignesDomaines, lignesIndicateurs, lignesParSexe, lireValeurs, rapportDiplomes, totalMesrs, urlDonnees,
} from "../scripts/diplomes/contenu.js";

const rec = (indicatorId: string, year: number, value: number | string | null, qualifier: string | null = null, geoUnit = "DZA") => ({ indicatorId, geoUnit, year, value, qualifier });
const ANNEES = Array.from({ length: 12 }, (_, i) => 2014 + i);
const records = [
  ...ANNEES.flatMap((annee) => DOMAINES.flatMap((d) => ["", ".F", ".M"].map((s) => rec(`FOSGP.5T8.${d.code}${s}`, annee, 10)))),
  rec("FGP.5T8.F500600700", 2025, 53.92379),
  rec("GGR.6T7.F", 2025, 52.67),
];

describe("diplômés par domaine", () => {
  it("a des codes uniques et une seule requête", () => {
    expect(new Set(CODES_UIS).size).toBe(CODES_UIS.length);
    expect(urlDonnees().match(/indicator=/g)).toHaveLength(CODES_UIS.length);
  });

  it("écarte les valeurs absentes, les autres pays et les codes inconnus, garde le statut", () => {
    const valeurs = lireValeurs({
      records: [rec("FOSGP.5T8.F600", 2025, 6.04306), rec("FOSGP.5T8.F600", 2020, 3.02, "UIS_EST"), rec("FOSGP.5T8.F600", 2019, null), rec("FOSGP.5T8.F600", 2018, 9, null, "TUN"), rec("AUTRE", 2025, 1)],
    });
    expect(lignesDomaines(valeurs)).toEqual([
      { annee: 2020, indicateur: "Informatique et numérique", valeur: 3, unite: "%", code_indicateur: "FOSGP.5T8.F600", code_statut: "estimation-uis" },
      { annee: 2025, indicateur: "Informatique et numérique", valeur: 6, unite: "%", code_indicateur: "FOSGP.5T8.F600", code_statut: null },
    ]);
  });

  it("refuse un code disparu et un pourcentage impossible", () => {
    expect(() => lireValeurs({ records: [], hints: [{ message: "The indicator could not be found, X" }] })).toThrow(/inconnus/);
    expect(() => lireValeurs({ records: [rec("GGR.6T7", 2025, 140)] })).toThrow(/hors plage/);
  });

  it("repère une année où un domaine manque", () => {
    const sans = records.filter((r) => !(r.year === 2020 && r.indicatorId === "FOSGP.5T8.F1000"));
    expect(anneesIncompletes(lireValeurs({ records }))).toEqual([]);
    expect(anneesIncompletes(lireValeurs({ records: sans }))).toEqual([2020]);
  });

  it("produit une fiche contrôlée, avec les chiffres du rapport", () => {
    const valeurs = lireValeurs({ records });
    const r = rapportDiplomes(valeurs, "test");
    expect(() => controler(r)).not.toThrow();
    expect(() => controler({ ...r, annees_incompletes: [2025] })).toThrow(/2025/);
    expect(() => controler({ ...r, nb_domaines: 9 })).toThrow();
    expect(r.nb_lignes["diplomes-femmes-hommes"]).toBe(lignesParSexe(valeurs).length);
    expect(lignesIndicateurs(valeurs)).toHaveLength(2);
    const c = champs(r);
    expect(c.licence_code).toBe("CC-BY-SA-3.0-IGO");
    expect(c.readme).toContain("53,9 % des diplômés en sciences");
    expect(c.infos_source.nb_enregistrements).toBe(10);
  });

  it("garde les effectifs du ministère tels quels, avec leur propre source", () => {
    expect(EFFECTIFS_MESRS).toHaveLength(8);
    expect(totalMesrs("Grand domaine")).toBe(382_837);
    expect(totalMesrs("Type d'établissement")).toBe(376_949);
    expect(AUTRES_SOURCES[0]).toMatchObject({ source_slug: "mesrs", licence_code: "non-precisee" });
  });
});
