import { describe, expect, it } from "vitest";
import type { Wilaya } from "../scripts/osm/nettoyage.js";
import {
  champs,
  etablissements,
  franciser,
  INDICATEURS,
  nomFrancais,
  nomPays,
  parAnnee,
  paysDeCopublication,
  publicationsAnnuelles,
  publicationsParDomaine,
  type InstitutionOpenAlex,
  type RapportRecherche,
} from "../scripts/recherche-scientifique/contenu.js";

const rectangle = (code: string, nom: string, sud: number, nord: number): Wilaya => ({
  code,
  nom_fr: nom,
  nom_ar: nom,
  polygones: [[[[-9, sud], [12, sud], [12, nord], [-9, nord], [-9, sud]]]],
  limites: { ouest: -9, est: 12, sud, nord },
});
const WILAYAS = [rectangle("01", "Nord", 31, 38), rectangle("02", "Sud", 18, 31)];

describe("séries annuelles", () => {
  it("complète les années absentes et calcule les parts", () => {
    const total = parAnnee([{ key: "2024", count: 200 }], 2023, 2024);
    expect([...total]).toEqual([[2023, 0], [2024, 200]]);
    const lignes = publicationsAnnuelles(total, new Map([[2024, 120]]), new Map([[2024, 50]]));
    expect(lignes).toHaveLength(10);
    expect(lignes.find((l) => l.annee === 2024 && l.indicateur === INDICATEURS.partOuvert)?.valeur).toBe(60);
    expect(lignes.find((l) => l.annee === 2023 && l.indicateur === INDICATEURS.partInternational)?.valeur).toBeNull();
    // Une seule colonne texte en plus de l'unité : la fiche fait une série par indicateur.
    expect(Object.keys(lignes[0])).toEqual(["annee", "indicateur", "valeur", "unite"]);
  });

  it("nomme les domaines et écarte les inconnus", () => {
    const lignes = publicationsParDomaine(new Map([[2025, [{ key: "https://openalex.org/fields/22", count: 30 }, { key: "https://openalex.org/fields/17", count: 10 }, { key: "https://openalex.org/fields/999", count: 5 }]]]));
    expect(lignes.map((l) => [l.domaine, l.part_pct])).toEqual([["Ingénierie", 75], ["Informatique", 25]]);
  });
});

describe("pays de copublication", () => {
  it("écarte l'Algérie et Israël, nomme la Palestine", () => {
    const groupes = ["FR", "DZ", "IL", "PS", "SA"].map((c, i) => ({ key: `https://openalex.org/countries/${c}`, count: 100 - i }));
    const lignes = paysDeCopublication(new Map([[2025, groupes]]));
    expect(lignes.map((l) => l.code_pays)).toEqual(["FR", "PS", "SA"]);
    expect(lignes[1]).toMatchObject({ pays: "Palestine", pays_ar: "فلسطين" });
    expect(nomPays("FR").fr).toBe("France");
  });
});

describe("noms des établissements", () => {
  it("met en français les noms anglais courants", () => {
    expect(franciser("University of Biskra")).toBe("Université de Biskra");
    expect(franciser("University of Algiers 3")).toBe("Université d'Alger 3");
    expect(franciser("Ziane Achour University of Djelfa")).toBe("Université Ziane Achour de Djelfa");
    expect(franciser("University Ferhat Abbas of Setif")).toBe("Université Ferhat Abbas de Setif");
    expect(franciser("Badji Mokhtar-Annaba University")).toBe("Université Badji Mokhtar-Annaba");
    expect(franciser("University Center of Barika")).toBe("Centre universitaire de Barika");
    expect(franciser("Higher National Veterinary School")).toBe("Higher National Veterinary School");
  });

  it("préfère un nom français connu d'OpenAlex", () => {
    expect(nomFrancais({ display_name: "University of Blida", display_name_alternatives: ["Université Saad Dahlab de Blida"] })).toBe("Université Saad Dahlab de Blida");
    expect(nomFrancais({ display_name: "École Nationale Polytechnique" })).toBe("École Nationale Polytechnique");
    expect(nomFrancais({ display_name: "University of Skikda", display_name_alternatives: ["Université of 20 août 1955 of Skikda"] })).toBe("Université du 20 août 1955 de Skikda");
  });
});

describe("etablissements", () => {
  const inst = (id: string, nom: string, lat: number | null, n: number): InstitutionOpenAlex => ({
    id: `https://openalex.org/${id}`,
    display_name: nom,
    type: "education",
    geo: lat === null ? null : { city: "Ville", latitude: lat, longitude: 3 },
    ids: { wikidata: "https://www.wikidata.org/wiki/Q42" },
    works_count: n,
    cited_by_count: 10,
    summary_stats: { h_index: 5 },
    counts_by_year: [
      { year: 2025, works_count: 10, oa_works_count: 5 },
      { year: 2020, works_count: 99, oa_works_count: 0 },
    ],
  });
  const { features } = etablissements([inst("I1", "University of Ouargla", 32, 50), inst("I2", "University of Adrar", 27, 80), inst("I3", "Sans lieu", null, 999)], WILAYAS, 2025);

  it("trie, localise et calcule les 5 dernières années", () => {
    expect(features).toHaveLength(2);
    expect(features[0].properties).toMatchObject({ nom: "Université d'Adrar", nom_openalex: "University of Adrar", code_wilaya: "02", publications: 80, publications_2021_2025: 10, part_acces_ouvert_2021_2025_pct: 50, wikidata: "Q42", openalex: "I2" });
    expect(features[1].properties.code_wilaya).toBe("01");
  });
});

describe("champs", () => {
  const rapport: RapportRecherche = {
    premiere_annee: 2000,
    derniere_annee: 2025,
    total_publications: 243164,
    publications_derniere_annee: 19917,
    publications_premiere_annee: 644,
    part_ouvert_derniere_annee: 63.7,
    part_international_derniere_annee: 37.2,
    international_derniere_annee: 7401,
    international_10_ans_avant: 2934,
    domaines_derniere_annee: [{ domaine: "Ingénierie", publications: 3880 }],
    pays_derniere_annee: [{ pays: "France", copublications: 2000 }],
    nb_etablissements: 180,
    etablissements_en_tete: [{ nom: "Université de Tlemcen", publications: 31765 }],
    nb_lignes: { "publications-annuelles": 130, "publications-par-domaine": 600, "pays-de-copublication": 1000 },
  };
  const c = champs(rapport);

  it("porte la licence, la source et le chiffre de la carte", () => {
    expect(c).toMatchObject({ licence_code: "CC0-1.0", categorie_slug: "education" });
    expect(c.titre.fr).toBe("La recherche scientifique algérienne");
    expect(c.infos_source.nb_enregistrements).toBe(243164);
    expect(c.readme).toMatch(/2022/);
    expect(c.readme).toMatch(/243 164/);
  });
});
