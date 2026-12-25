import { describe, expect, it } from "vitest";
import {
  analyserCsv, anneeEdition, champs, controler, IND_ACTIVITE, IND_CHOMAGE, IND_ENQUETES, IND_JEUNES, IND_METIERS, IND_SECTEURS, IND_TAUX_EMPLOI, lignesEmploi, lignesEnquetes, lignesFemmesHommes, lignesMarche, lireOit, METIERS, rapportEmploi, SECTEURS, SERIES_MARCHE, urlIndicateur,
} from "../scripts/emploi/contenu.js";

const ENTETE = "ref_area,indicator,indicator.label,sex,classif1,classif1.label,time,obs_value,obs_status.label";
const ligne = (ind: string, sexe: string, classe: string, annee: number, valeur: number | "", statut = "", libelle = "Emploi, test -- ILO modelled estimates, Nov. 2026 (thousands)") =>
  `DZA,${ind},"${libelle}",SEX_${sexe},${classe},"Libellé, avec virgule",${annee},${valeur},${statut}`;
const csv = (...lignes: string[]) => [ENTETE, ...lignes].join("\r\n") + "\r\n";

const ANNEES = [2017, 2025, 2026];
const emploi = (ind: string, prefixe: string, codes: string[]) =>
  lireOit(
    csv(
      ...ANNEES.flatMap((a) => [
        ...codes.flatMap((c) => [ligne(ind, "T", prefixe + c, a, 500), ligne(ind, "F", prefixe + c, a, 100), ligne(ind, "M", prefixe + c, a, 400)]),
        ...[["T", 500], ["F", 100], ["M", 400]].map(([s, v]) => ligne(ind, String(s), `${prefixe}TOTAL`, a, Number(v) * codes.length)),
      ])
    ),
    ind
  );
const secteurs = emploi(IND_SECTEURS, "ECO_ISIC4_", SECTEURS.map((s) => s.code));
const metiers = emploi(IND_METIERS, "OCU_ISCO08_", METIERS.map((m) => m.code));
const marche = Object.fromEntries(
  [IND_CHOMAGE, IND_ACTIVITE, IND_TAUX_EMPLOI, IND_JEUNES].map((ind) => [
    ind,
    lireOit(csv(...SERIES_MARCHE.filter((s) => s.indicateur === ind).flatMap((s) => [ligne(ind, s.sexe, s.classe, 2017, 11.68, "Real value"), ligne(ind, s.sexe, s.classe, 2025, 11.32), ligne(ind, s.sexe, s.classe, 2026, 11.2)])), ind),
  ])
);
const enquetes = lireOit(csv(ligne(IND_ENQUETES, "T", "ECO_SECTOR_TOTAL", 2017, 10_500), ligne(IND_ENQUETES, "T", "ECO_SECTOR_AGR", 2017, 1102.072), ligne(IND_ENQUETES, "T", "ECO_ISIC4_A", 2016, 900)), IND_ENQUETES);

describe("lecture de l'OIT", () => {
  it("lit un CSV avec guillemets, virgules et retours Windows", () => {
    expect(analyserCsv('\uFEFFa,b\r\n"x, ""y""",2\r\nz,\r\n')).toEqual([{ a: 'x, "y"', b: "2" }, { a: "z", b: "" }]);
  });

  it("écarte les valeurs vides et signale un format changé", () => {
    expect(lireOit(csv(ligne(IND_SECTEURS, "T", "ECO_ISIC4_A", 2025, "")), IND_SECTEURS)).toEqual([]);
    expect(() => lireOit("message\nerreur\n", IND_SECTEURS)).toThrow(/colonnes absentes/);
    expect(urlIndicateur(IND_SECTEURS)).toContain(`id=${IND_SECTEURS}_A&ref_area=DZA`);
  });

  it("lit l'année de l'édition, sinon s'arrête", () => {
    expect(anneeEdition(secteurs)).toBe(2026);
    expect(() => anneeEdition([])).toThrow(/Édition introuvable/);
  });
});

describe("fichiers", () => {
  const long = lignesEmploi(secteurs, "secteurs");

  it("passe des milliers aux personnes et marque les projections", () => {
    expect(long).toHaveLength((SECTEURS.length + 1) * ANNEES.length);
    expect(long.filter((l) => l.code_categorie === "F")).toEqual([
      { annee: 2017, indicateur: "Construction", valeur: 500_000, unite: "personnes", type: "estimation", code_categorie: "F" },
      { annee: 2025, indicateur: "Construction", valeur: 500_000, unite: "personnes", type: "estimation", code_categorie: "F" },
      { annee: 2026, indicateur: "Construction", valeur: 500_000, unite: "personnes", type: "projection", code_categorie: "F" },
    ]);
  });

  it("calcule la part des femmes", () => {
    expect(lignesFemmesHommes(secteurs).find((l) => l.code_secteur === "P" && l.annee === 2025)).toMatchObject({ ensemble: 500_000, femmes: 100_000, hommes: 400_000, part_femmes_pct: 20 });
  });

  it("distingue enquête et modèle", () => {
    const chomage = lignesMarche(marche).filter((l) => l.indicateur === "Taux de chômage");
    expect(chomage.map((l) => [l.annee, l.valeur, l.type, l.code_statut])).toEqual([
      [2017, 11.7, "estimation", "enquete"],
      [2025, 11.3, "estimation", "modelise"],
      [2026, 11.2, "projection", "modelise"],
    ]);
  });

  it("ne garde que les enquêtes avec un total", () => {
    expect(lignesEnquetes(enquetes)).toEqual([{ annee: 2017, ensemble: 10_500_000, agriculture: 1_102_100, industrie_construction: null, services: null, non_classe: null }]);
  });

  it("résume, contrôle et dit clairement ce qui est estimé", () => {
    const r = rapportEmploi(2026, { secteurs: long, metiers: lignesEmploi(metiers, "metiers"), sexes: lignesFemmesHommes(secteurs), marche: lignesMarche(marche), enquetes: lignesEnquetes(enquetes) });
    expect(r).toMatchObject({ derniere_annee: 2025, derniere_enquete: 2017, nb_secteurs: 21, nb_metiers: 8, total: 10_500_000, ecart_total_pct: 0, ecart_enquete_pct: 0, part_femmes_pct: 20 });
    expect(() => controler(r)).not.toThrow();
    expect(() => controler({ ...r, ecart_total_pct: 3 })).toThrow(/somme/);
    expect(() => controler({ ...r, ecart_enquete_pct: NaN })).toThrow(/enquête/);
    expect(() => controler({ ...r, chomage: {} })).toThrow(/plausible/);
    const c = champs(r);
    expect(c.readme).toContain("Des estimations après 2017");
    expect(c.readme).toContain("pas embauches");
    expect(c).toMatchObject({ licence_code: "CC-BY-4.0", source_slug: "oit-ilostat", categorie_slug: "emploi" });
  });
});
