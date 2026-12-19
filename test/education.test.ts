import { describe, expect, it } from "vitest";
import {
  champs,
  controler,
  dictionnaire,
  effectifs,
  INDICATEURS,
  lignesIndicateurs,
  rapportEducation,
  urlDonnees,
  valeursImplausibles,
} from "../scripts/education/contenu.js";

const rec = (indicatorId: string, year: number, value: number | string | null, qualifier: string | null = null, geoUnit = "DZA") => ({ indicatorId, geoUnit, year, value, qualifier });

describe("indicateurs de l'UIS", () => {
  it("a des codes uniques et une seule requête pour tous", () => {
    expect(new Set(INDICATEURS.map((i) => i.code)).size).toBe(INDICATEURS.length);
    const url = urlDonnees();
    expect(url).toContain("geoUnit=DZA");
    expect(url.match(/indicator=/g)).toHaveLength(INDICATEURS.length);
  });

  it("lit la réponse : statut, arrondi, valeurs absentes et autres pays écartés", () => {
    const lignes = lignesIndicateurs({
      records: [
        rec("PTRHC.1", 2025, 19.675249),
        rec("PTRHC.1", 1971, 40.0005),
        rec("GER.5T8", 2003, 18.12, "UIS_EST"),
        rec("ROFST.MOD.1", 2020, 1.2),
        rec("GER.1", 2024, null),
        rec("GER.1", 2023, "NA"),
        rec("GER.1", 2022, 100, null, "MAR"),
        rec("INCONNU", 2022, 3),
      ],
    });
    expect(lignes.map((l) => [l.code_indicateur, l.annee])).toEqual([
      ["GER.5T8", 2003],
      ["PTRHC.1", 1971],
      ["PTRHC.1", 2025],
      ["ROFST.MOD.1", 2020],
    ]);
    expect(lignes[0]).toMatchObject({ code_statut: "estimation-uis", unite: "%" });
    expect(lignes[2]).toMatchObject({ valeur: 19.7, unite: "élèves par enseignant", code_statut: null });
    expect(lignes[3].code_statut).toBe("modelise");
    // Format long : `indicateur` est la seule colonne texte qui n'est pas un code.
    expect(Object.keys(lignes[0])).toEqual(["annee", "indicateur", "valeur", "unite", "code_indicateur", "code_statut"]);
  });

  it("refuse un code que l'UIS ne connaît plus", () => {
    expect(() => lignesIndicateurs({ records: [], hints: [{ message: "The indicator could not be found, GER.02" }] })).toThrow(/GER\.02/);
  });

  it("repère les valeurs invraisemblables", () => {
    const lignes = lignesIndicateurs({ records: [rec("PTRHC.1", 2025, 500), rec("GER.1", 2025, 105)] });
    expect(valeursImplausibles(lignes)).toEqual(["PTRHC.1 2025 = 500"]);
  });
});

describe("fichiers et fiche", () => {
  const records = [
    ...INDICATEURS.filter((i) => i.code !== "CR.1").flatMap((i) => [
      rec(i.code, 2000, i.plage[0] + 1),
      rec(i.code, 2025, i.plage[0] + 2),
    ]),
    rec("20062", 2025, 5_302_756),
    rec("GER.5T8.F", 2025, 63.79),
    rec("GER.5T8.M", 2025, 38.45),
  ];
  const lignes = lignesIndicateurs({ records });
  const eff = effectifs(lignes);
  const dico = dictionnaire(lignes);
  const r = rapportEducation(lignes, eff, dico, "20261207-test");

  it("met les effectifs en large, une ligne par année", () => {
    expect(eff.map((l) => l.annee)).toEqual([2000, 2025]);
    expect(eff[1].eleves_primaire).toBe(5_302_756);
    expect(Object.keys(eff[0])).toContain("enseignants_moyen_lycee");
  });

  it("décrit chaque indicateur, même sans valeur", () => {
    expect(dico).toHaveLength(INDICATEURS.length);
    expect(dico.find((d) => d.code_indicateur === "CR.1")).toMatchObject({ nb_annees: 0, premiere_annee: null });
    expect(dico.find((d) => d.code_indicateur === "ROFST.MOD.2")?.estimation_modelisee).toBe(true);
  });

  it("résume et contrôle", () => {
    expect(r.nb_indicateurs).toBe(INDICATEURS.length - 1);
    expect(r.sans_valeur).toEqual(["CR.1"]);
    expect(r.premiere_annee).toBe(2000);
    expect(r.nb_lignes["indicateurs-education"]).toBe(lignes.length);
    expect(() => controler(r)).not.toThrow();
    expect(() => controler({ ...r, nb_indicateurs: 10 })).toThrow();
  });

  it("produit une fiche sous licence UIS avec des chiffres réels", () => {
    const c = champs(r);
    expect(c.licence_code).toBe("CC-BY-SA-3.0-IGO");
    expect(c.source_slug).toBe("unesco");
    expect(c.categorie_slug).toBe("education");
    expect(c.titre.ar).toBeTruthy();
    expect(c.readme).toContain("5,3 millions d'élèves au primaire");
    expect(c.readme).toContain("63,8 %");
    expect(c.readme).toContain("peut dépasser 100 %");
    expect(c.infos_source).toMatchObject({ nb_indicateurs: r.nb_indicateurs, premiere_annee_observee: 2000, derniere_annee_observee: 2025 });
  });
});
