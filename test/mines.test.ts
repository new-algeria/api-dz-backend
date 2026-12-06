import { describe, expect, it } from "vitest";
import { champs, controler, FICHIERS, quantite, type ChiffresSerie, type RapportMines } from "../scripts/mines/contenu.js";

const serie = (nom: string, unite: string, debut: number, fin: number, pic: [number, number], estimation = false, premiere = 2002): ChiffresSerie => ({
  nom,
  unite,
  premiere_annee: premiere,
  derniere_annee: 2022,
  valeur_debut: debut,
  valeur_fin: fin,
  annee_pic: pic[0],
  valeur_pic: pic[1],
  estimation_fin: estimation,
  derniere_annee_positive: 2022,
});

// Extrait du vrai rapport (éditions 2006 à 2022 de l'USGS, décembre 2026).
const rapport: RapportMines = {
  page: "https://www.usgs.gov/centers/national-minerals-information-center/algeria",
  classeurs: [],
  editions: ["2006", "2007", "2008", "2009", "2010", "2011", "2012", "2014", "2015", "2016", "2017-18", "2019", "2020-21", "2022"],
  derniere_edition: "2022",
  premiere_annee: 2002,
  derniere_annee: 2022,
  nb_series: 20,
  nb_produits_detail: 214,
  series: {
    phosphate: serie("Phosphate (minerai)", "tonnes", 740000, 1800000, [2008, 1805000], true),
    fer: serie("Minerai de fer", "tonnes", 1202000, 600000, [2006, 2339637], true),
    acier: serie("Acier brut", "tonnes", 1091000, 3500000, [2022, 3500000], true),
    fer_reduit: serie("Fer de réduction directe", "tonnes", 100000, 3880000, [2022, 3880000], false, 2018),
    ciment: serie("Ciment", "tonnes", 9000000, 28000000, [2022, 28000000]),
    helium: serie("Hélium", "millions de m³", 17, 8, [2013, 25]),
    or: serie("Or", "kilogrammes", 369, 100, [2009, 999], true),
    mercure: { ...serie("Mercure", "tonnes", 307, 0, [2002, 307]), derniere_annee: 2010, derniere_annee_positive: 2005 },
  },
  series_absentes: [],
  revisions_importantes: [{ serie: "helium", annee: 2011, edition: "2014", valeur: 17e6, edition_precedente: "2012", valeur_precedente: 75e6 }],
  nb_lignes: { "production-miniere": 363 },
};

describe("production minière", () => {
  const fiche = champs(rapport);
  it("écrit les quantités lisiblement", () => {
    expect(quantite(1800000, "tonnes")).toBe("1,8 million de tonnes");
    expect(quantite(28000000, "tonnes")).toBe("28 millions de tonnes");
    expect(quantite(33000, "tonnes")).toBe("33 000 tonnes");
    expect(quantite(8, "millions de m³")).toBe("8 millions de m³");
  });
  it("cite les vrais chiffres", () => {
    expect(fiche.readme).toContain("- **Phosphate** : 1,8 million de tonnes en 2022 (estimation de l'USGS), contre 740 000 tonnes en 2002.");
    expect(fiche.readme).toContain("- **Minerai de fer** : 600 000 tonnes en 2022 (estimation de l'USGS), contre 1,2 million de tonnes en 2002, avec un pic à 2,3 millions de tonnes en 2006.");
    expect(fiche.readme).toContain("- **Fer de réduction directe** : 3,9 millions de tonnes en 2022, contre 100 000 tonnes en 2018.");
    expect(fiche.readme).toContain("plus aucune production déclarée après 2005");
    expect(fiche.readme).toContain("14 éditions, de 2006 à 2022");
    expect(fiche.readme).not.toMatch(/\n\n\n/);
  });
  it("donne la source, la licence et les précautions", () => {
    expect(fiche.readme).toContain("**estimations de l'USGS**");
    expect(fiche.readme).toContain("domaine public");
    expect(fiche).toMatchObject({ source_slug: "usgs-minerals", licence_code: "PDM-1.0", categorie_slug: "economie" });
    expect(fiche.infos_source).toMatchObject({ nb_indicateurs: 20, premiere_annee_observee: 2002, derniere_annee_observee: 2022 });
  });
  it("contrôle les chiffres avant de publier", () => {
    expect(() => controler(rapport)).not.toThrow();
    expect(() => controler({ ...rapport, nb_series: 9 })).toThrow();
    expect(() => controler({ ...rapport, series: { ...rapport.series, acier: { ...rapport.series.acier, valeur_fin: 3500 } } })).toThrow(/plage plausible/);
    const unite = { serie: "phosphate", annee: 2003, edition: "2007", valeur: 905, edition_precedente: "2006", valeur_precedente: 905000 };
    expect(() => controler({ ...rapport, revisions_importantes: [unite] })).toThrow(/facteur 100/);
    const { helium: _helium, ...sansHelium } = rapport.series;
    expect(() => controler({ ...rapport, series: sansHelium })).toThrow(/helium/);
  });
  it("publie le format long comme fichier principal", () => {
    expect(FICHIERS.filter((f) => "principal" in f).map((f) => f.nom)).toEqual(["production-miniere"]);
  });
});
