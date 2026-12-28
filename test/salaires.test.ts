import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { champs, ENQUETES, erreursReleve, lignesDerniereEnquete, lignesDetail, lignesEnquetes, lignesParSecteur, rapportSalaires, resume, SECTEURS, TOUS, type Releve } from "../scripts/salaires/contenu.js";

const lire = () => JSON.parse(readFileSync(new URL("../scripts/salaires/releve-ons.json", import.meta.url), "utf8")) as Releve;
const releve = lire();
const rapport = rapportSalaires(releve, {});

describe("relevé des salaires de l'ONS", () => {
  it("passe tous les contrôles", () => {
    expect(erreursReleve(releve)).toEqual([]);
    expect(Object.keys(releve)).toHaveLength(ENQUETES.length);
  });

  it("reprend les moyennes citées par l'ONS dans ses textes", () => {
    const moyennes = Object.fromEntries(Object.entries(releve).map(([a, r]) => [a, [r.ensemble, r.public, r.prive].map((s) => Math.round(s.ensemble[3]! / 100) * 100)]));
    expect(moyennes["2012"]).toEqual([31_800, 44_900, 25_700]);
    expect(moyennes["2018"]).toEqual([41_000, 57_300, 33_400]);
    expect(moyennes["2020"]).toEqual([42_300, 59_300, 34_400]);
    expect(moyennes["2022"]).toEqual([43_500, 61_300, 35_200]);
  });

  it("corrige la colonne décalée de l'annuaire (2015, cadres du privé)", () => {
    expect(releve["2015"].prive["sante-privee"][0]).toBe(releve["2015"].ensemble["sante-privee"][0]);
    expect(releve["2015"].prive.ensemble[1]).toBeNull();
  });

  it("signale une valeur mal recopiée", () => {
    const abime = lire();
    abime["2022"].ensemble.construction[3] = 82_899;
    expect(erreursReleve(abime).join(" ")).toMatch(/2022, construction/);
    const incomplet = lire();
    delete incomplet["2019"].ensemble.finance;
    expect(erreursReleve(incomplet).join(" ")).toMatch(/2019 : secteurs manquants/);
  });
});

describe("fichiers", () => {
  it("donne 17 séries, sans 2016 ni valeur vide", () => {
    const lignes = lignesParSecteur(releve);
    expect(new Set(lignes.map((l) => l.indicateur)).size).toBe(17);
    expect(lignes).toHaveLength(17 * 11);
    expect(lignes[0]).toEqual({ annee: 2011, indicateur: TOUS, valeur: 29_352, unite: "DA net par mois" });
    expect(lignes.some((l) => l.annee === 2016 || !l.valeur)).toBe(false);
  });

  it("classe les secteurs de la dernière enquête et laisse vide ce qui n'existe pas", () => {
    const lignes = lignesDerniereEnquete(releve);
    expect(lignes).toHaveLength(SECTEURS.length);
    expect(lignes[0]).toMatchObject({ secteur: "Hydrocarbures et mines", annee: 2022, salaire_moyen_da: 114_148, entreprises_privees_da: 27_202 });
    expect(lignes.at(-1)).toMatchObject({ secteur: "Construction", salaire_moyen_da: 32_899 });
    expect(lignes.find((l) => l.secteur === "Santé privée")!.entreprises_publiques_da).toBeNull();
  });

  it("détaille chaque enquête sans ligne vide", () => {
    const lignes = lignesDetail(releve);
    expect(lignes).toHaveLength(11 * (12 + 11 + 10) * 4 - 1);
    expect(lignes.every((l) => l.salaire_net_moyen_da > 0)).toBe(true);
    expect(lignesEnquetes().every((e) => e.url.startsWith("https://www.ons.dz/"))).toBe(true);
  });
});

describe("fiche", () => {
  it("dit ce que la moyenne couvre et ce qu'elle ne couvre pas", () => {
    const { readme, description, titre, infos_source } = champs(rapport);
    expect(infos_source.nb_enregistrements).toBe(11);
    expect(readme).toMatch(/pas le salaire d'un métier/);
    expect(readme).toMatch(/augmenté de 48 %.*environ 74 %/);
    expect(readme).toMatch(/684 entreprises ont répondu/);
    expect(readme).not.toMatch(/undefined|NaN|null/);
    for (const langue of ["fr", "en", "ar"] as const) {
      expect(titre[langue]).toBeTruthy();
      expect(description[langue]).toMatch(/43.500/);
    }
    expect(resume(rapport)).toMatch(/43.467 DA/);
  });
});
