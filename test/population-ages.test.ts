import { describe, expect, it } from "vitest";
import {
  champs,
  decouperCsv,
  groupesAges,
  indicateursAnnuels,
  INDICATEURS,
  objets,
  pyramide,
  rapportPopulation,
  revisionsCandidates,
  typeDe,
} from "../scripts/population-ages/contenu.js";

const ENTETE_AGES = "﻿SortOrder,LocID,Notes,ISO3_code,ISO2_code,SDMX_code,LocTypeID,LocTypeName,ParentID,Location,VarID,Variant,Time,MidPeriod,AgeGrp,AgeGrpStart,AgeGrpSpan,PopMale,PopFemale,PopTotal";
const ageLigne = (annee: number, groupe: string, debut: number, h: number, f: number) => `95,12,,DZA,DZ,12,4,Country/Area,912,Algeria,2,Medium,${annee},${annee}.5,${groupe},${debut},5,${h},${f},${h + f}`;
const ENTETE_DEMO = "SortOrder,LocID,Notes,ISO3_code,ISO2_code,SDMX_code,LocTypeID,LocTypeName,ParentID,Location,VarID,Variant,Time,TPopulation1July,MedianAgePop,LEx,LExFemale,LExMale,TFR,Births,Deaths,IMR,PopGrowthRate,NetMigrations";
const demoLigne = (annee: number) => `95,12,,DZA,DZ,12,4,Country/Area,912,Algeria,2,Medium,${annee},50.123,30.04,77.12,78.5,75.9,2.6,900.2,200.1,18.2,1.5,-10.4`;

describe("lecture du CSV des WPP", () => {
  it("gère les guillemets et le BOM", () => {
    expect(decouperCsv('a,"b, c","x ""y"""')).toEqual(["a", "b, c", 'x "y"']);
    expect(Object.keys(objets(ENTETE_AGES, [ageLigne(2024, "0-4", 0, 1, 2)])[0])[0]).toBe("SortOrder");
  });

  it("essaie les révisions récentes d'abord, jamais avant 2024", () => {
    expect(revisionsCandidates(2026)).toEqual([2026, 2025, 2024]);
  });
});

describe("indicateurs et pyramide", () => {
  const ages = groupesAges(
    objets(ENTETE_AGES, [ageLigne(2024, "0-4", 0, 10, 10), ageLigne(2024, "15-19", 15, 30, 30), ageLigne(2024, "100+", 100, 10, 10), ageLigne(2101, "0-4", 0, 1, 1)])
  );
  const demo = objets(ENTETE_DEMO, [demoLigne(2023), demoLigne(2024)]);
  const lignes = indicateursAnnuels(demo, ages, 2023);

  it("convertit les milliers en personnes et nomme les groupes", () => {
    expect(ages[0]).toMatchObject({ annee: 2024, groupe: "0–4 ans", hommes: 10000, total: 20000 });
    expect(ages.find((g) => g.debut === 100)?.groupe).toBe("100 ans et plus");
  });

  it("ne garde que les années de la pyramide, avec leurs parts d'âge et le type", () => {
    expect(new Set(lignes.map((l) => l.annee))).toEqual(new Set([2024]));
    expect(lignes).toHaveLength(INDICATEURS.length);
    const v = (nom: string) => lignes.find((l) => l.indicateur === nom);
    expect(v("Population")).toMatchObject({ valeur: 0.05, unite: "millions d'habitants", type: "projection" });
    expect(v("Part des moins de 15 ans")?.valeur).toBe(20);
    expect(v("Part des 15–64 ans")?.valeur).toBe(60);
    expect(v("Part des 65 ans et plus")?.valeur).toBe(20);
    expect(v("Solde migratoire")?.valeur).toBe(-10.4);
    expect(typeDe(2023, 2023)).toBe("estimation");
    expect(Object.keys(lignes[0])).toEqual(["annee", "indicateur", "valeur", "unite", "type"]);
  });

  it("produit un rapport et une fiche cohérents", () => {
    const pyr = pyramide(ages, 2023);
    const r = rapportPopulation(lignes, pyr, 2024, 2024);
    expect(r.nb_indicateurs).toBe(14);
    const c = champs(r, 2024);
    expect(c).toMatchObject({ licence_code: "CC-BY-3.0-IGO", source_slug: "onu-population" });
    expect(c.infos_source).toMatchObject({ nb_indicateurs: 14, derniere_annee_observee: 2023, revision_wpp: 2024 });
    expect(c.readme).toMatch(/ONS/);
  });
});
