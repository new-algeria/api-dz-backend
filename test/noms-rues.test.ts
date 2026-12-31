import { describe, expect, it } from "vitest";
import { champs, controler, FICHIERS, resume, type RapportNomsRues } from "../scripts/noms-rues/contenu.js";

// Rapport FICTIF (chiffres ronds inventés pour le test, jamais publiés) : la forme est celle de scripts/noms-rues/calculer.py.
const rapport: RapportNomsRues = {
  genere_le: "2026-12-07T10:00:00+00:00",
  edition: "2026-12-01.0",
  date_osm: "2026-12-05",
  nb_rues: 12000,
  nb_noms: 9000,
  nb_communes: 600,
  nb_wilayas: 60,
  nb_ecritures: 15000,
  part_nommee_pct: 4.5,
  premiers: [
    { nom: "1er Novembre 1954", nb_communes: 100, nb_wilayas: 50, nb_rues: 101 },
    { nom: "Émir Abdelkader", nb_communes: 60, nb_wilayas: 30, nb_rues: 61 },
    { nom: "Colonel Amirouche", nb_communes: 40, nb_wilayas: 20, nb_rues: 41 },
  ],
  premiers_personnages: [{ nom: "Émir Abdelkader", nb_communes: 60, nb_wilayas: 30, nb_rues: 61 }],
  premieres_femmes: [{ nom: "Hassiba Ben Bouali", nb_communes: 10, nb_rues: 10 }],
  rues_femmes: 100,
  rues_hommes: 4900,
  part_femmes_pct: 2,
  wilayas_mieux_couvertes: [{ wilaya: "Alger", part_nommee_pct: 15 }],
  nb_lignes: { "noms-les-plus-portes": 50 },
};

describe("noms de rues", () => {
  const fiche = champs(rapport);
  it("cite les chiffres du rapport", () => {
    expect(fiche.readme).toContain("**12 000 rues** et **9 000 noms différents**");
    expect(fiche.readme).toContain("(données du 5 décembre 2026)");
    expect(fiche.readme).toContain("**1er Novembre 1954**, présent dans 100 communes");
    expect(fiche.readme).toContain("(100 rues sur 5 000)");
    expect(resume(rapport)).toContain("9 000 noms, 12 000 rues");
    expect(fiche.readme).not.toMatch(/\n\n\n|undefined|NaN/);
  });
  it("dit que la carte est incomplète et donne l'attribution", () => {
    expect(fiche.readme).toContain("seulement 4,5 % des kilomètres de rues");
    expect(fiche.readme).toContain("dans au moins 100 communes");
    expect(fiche.readme).toContain("Même nom ne veut pas toujours dire même personne");
    expect(fiche.readme).toContain("© contributeurs OpenStreetMap");
    expect(fiche.readme).toContain("GeoAlgeria par Yasser's studio");
    expect(fiche).toMatchObject({ source_slug: "openstreetmap", licence_code: "ODbL-1.0", categorie_slug: "culture-tourisme" });
  });
  it("contrôle les chiffres avant de publier", () => {
    expect(() => controler(rapport)).not.toThrow();
    expect(() => controler({ ...rapport, nb_rues: 500 })).toThrow();
    expect(() => controler({ ...rapport, nb_noms: 13000 })).toThrow();
    expect(() => controler({ ...rapport, premiers: rapport.premiers.slice(1) })).toThrow(/1er Novembre/);
    expect(() => controler({ ...rapport, part_nommee_pct: null })).toThrow();
  });
  it("publie le classement comme fichier principal, sans GeoJSON", () => {
    expect(FICHIERS.filter((f) => "principal" in f).map((f) => f.nom)).toEqual(["noms-les-plus-portes"]);
    expect(FICHIERS.flatMap((f) => f.formats as readonly string[])).not.toContain("geojson");
  });
});
