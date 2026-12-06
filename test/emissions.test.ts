import { describe, expect, it } from "vitest";
import {
  champs,
  combustible,
  controler,
  FICHIERS,
  lignesAnnuelles,
  lignesMensuelles,
  moisPublies,
  sitesEmetteurs,
  type BilanAnnee,
  type BilanApi,
  type RapportEmissions,
  type SourceApi,
} from "../scripts/emissions/contenu.js";
import type { Wilaya } from "../scripts/osm/nettoyage.js";

const carre = (ouest: number, sud: number): Wilaya["polygones"][number] => [
  [
    [ouest, sud],
    [ouest + 1, sud],
    [ouest + 1, sud + 1],
    [ouest, sud + 1],
    [ouest, sud],
  ],
];
const WILAYAS: Wilaya[] = [
  { code: "16", nom_fr: "Alger", nom_ar: "الجزائر", polygones: [carre(3, 36)], limites: { ouest: 3, sud: 36, est: 4, nord: 37 } },
  { code: "31", nom_fr: "Oran", nom_ar: "وهران", polygones: [carre(-1, 35)], limites: { ouest: -1, sud: 35, est: 0, nord: 36 } },
];

function bilanApi(annee: number, total: number, mois = 12): BilanApi {
  return {
    totals: {
      summaries: [{ emissionsQuantity: total }],
      timeseries: Array.from({ length: mois }, (_, i) => ({ year: annee, month: i + 1, emissionsQuantity: total / 12 })),
    },
    sectors: {
      summaries: [
        { sector: "fossil-fuel-operations", emissionsQuantity: total * 0.6 },
        { sector: "power", emissionsQuantity: total * 0.4 },
      ],
      timeseries: [{ year: annee, month: 1, sector: "power", emissionsQuantity: (total * 0.4) / 12 }],
    },
    subsectors: { summaries: [{ subsector: "electricity-generation", emissionsQuantity: total * 0.4 }] },
  };
}

const source = (id: number, annee: number, tonnes: number, extra: Partial<SourceApi> = {}): SourceApi => ({
  id,
  name: `Site ${id}`,
  sector: "power",
  subsector: "electricity-generation",
  sourceType: "point-source",
  assetType: "gas",
  centroid: { longitude: 3.5, latitude: 36.5 },
  emissionsQuantity: tonnes,
  year: annee,
  ...extra,
});

// Extrait du vrai rapport (Climate TRACE v5.13.0, décembre 2026).
const rapport: RapportEmissions = {
  version_climate_trace: "v5.13.0",
  premiere_annee: 2015,
  derniere_annee: 2025,
  premiere_annee_sites: 2021,
  total_derniere_annee_mt: 433.8,
  total_premiere_annee_mt: 494.7,
  total_annee_precedente_mt: 447.2,
  secteurs_derniere_annee: [
    { secteur: "Pétrole et gaz", mt: 233.6, part_pct: 53.9 },
    { secteur: "Production d'électricité", mt: 52.38, part_pct: 12.1 },
    { secteur: "Transports", mt: 45.54, part_pct: 10.5 },
    { secteur: "Industrie", mt: 36.21, part_pct: 8.3 },
    { secteur: "Bâtiments", mt: 33.46, part_pct: 7.7 },
    { secteur: "Déchets", mt: 19.74, part_pct: 4.6 },
    { secteur: "Agriculture et élevage", mt: 11.84, part_pct: 2.7 },
    { secteur: "Gaz fluorés", mt: 3.71, part_pct: 0.9 },
    { secteur: "Mines et carrières", mt: 2.44, part_pct: 0.6 },
    { secteur: "Forêts et usage des sols", mt: -5.14, part_pct: -1.2 },
  ],
  methane_derniere_annee_mt: 5.41,
  methane_petrole_gaz_pct: 83.1,
  nb_sites: 333,
  emissions_sites_mt: 83.8,
  sites_en_tete: [{ nom: "Ras Djinet power plant", type: "Centrale électrique", wilaya: "Boumerdès", t_co2e: 3583600 }],
  types_sites: [
    { type: "Centrale électrique", nombre: 44, mt: 48.4 },
    { type: "Textile", nombre: 1, mt: 0 },
  ],
  nb_lignes: { "emissions-annuelles": 154 },
};

describe("bilans annuels et mensuels", () => {
  const bilans = new Map<number, BilanAnnee>([
    [2016, { co2e: bilanApi(2016, 480e6), gaz: { co2: 270e6, ch4: 7e6, n2o: 28e3 } }],
    [2015, { co2e: bilanApi(2015, 494.7e6), gaz: { co2: 273e6 } }],
  ]);
  it("met le total, les secteurs et les gaz en format long, années triées", () => {
    const lignes = lignesAnnuelles(bilans);
    expect(lignes[0]).toEqual({ annee: 2015, indicateur: "Total des émissions", valeur: 494.7, unite: "Mt CO₂e" });
    expect(lignes.find((l) => l.annee === 2015 && l.indicateur === "Pétrole et gaz")?.valeur).toBe(296.82);
    expect(lignes.filter((l) => l.annee === 2015)).toHaveLength(4); // pas de méthane ni de N₂O publiés pour 2015 ici
    expect(lignes.find((l) => l.annee === 2016 && l.indicateur === "Protoxyde d'azote (N₂O)")).toMatchObject({ valeur: 28, unite: "kt de N₂O" });
  });
  it("donne chaque mois, au total et par secteur", () => {
    const mois = lignesMensuelles(bilans);
    expect(mois[0]).toMatchObject({ date: "2015-01", secteur: "Total des émissions" });
    expect(mois.filter((l) => l.secteur === "Total des émissions")).toHaveLength(24);
    expect(moisPublies(bilanApi(2026, 300e6, 9))).toBe(9);
  });
});

describe("sites émetteurs", () => {
  const sources = new Map<number, SourceApi[]>([
    [2021, [source(1, 2021, 1_000_000), source(2, 2021, 500_000, { centroid: { longitude: -0.5, latitude: 35.5 } })]],
    [
      2025,
      [
        source(1, 2025, 1_200_000),
        source(2, 2025, 2_000_000, { centroid: { longitude: -0.5, latitude: 35.5 }, subsector: "cement", sector: "manufacturing", assetType: "integrated dry" }),
        source(3, 2025, 9e7, { subsector: "oil-and-gas-production", sector: "fossil-fuel-operations", name: "Algeria_Bassin" }),
        source(4, 2025, 50_000, { centroid: { longitude: 20, latitude: 10 } }),
        source(5, 2025, 0),
      ],
    ],
  ]);
  const { carte, tableau, horsAlgerie } = sitesEmetteurs(sources, WILAYAS, 2025);
  it("écarte les bassins pétroliers, les sites sans émission et ceux hors d'Algérie", () => {
    expect(carte.features.map((f) => f.properties.identifiant_climate_trace)).toEqual([2, 1]);
    expect(horsAlgerie).toEqual(["Site 4"]);
  });
  it("donne la popup, la wilaya, le rang et l'évolution", () => {
    const [cimenterie, centrale] = carte.features.map((f) => f.properties);
    expect(Object.keys(cimenterie).slice(0, 4)).toEqual(["nom", "resume", "nom_ar", "resume_ar"]);
    expect(cimenterie).toMatchObject({ type: "Cimenterie", wilaya: "Oran", rang_national: 1, emissions_2025_t_co2e: 2_000_000, evolution_2021_2025_pct: 300, combustible: null });
    expect(centrale).toMatchObject({ code_wilaya: "16", combustible: "gaz", evolution_2021_2025_pct: 20 });
    expect(String(centrale.resume)).toBe("Centrale électrique · 1 200 000 t CO₂e estimées en 2025 · Alger");
    expect(tableau).toHaveLength(4);
  });
  it("traduit les combustibles connus seulement", () => {
    expect(combustible("gas, oil")).toBe("gaz, fioul");
    expect(combustible("gas, other_fossil")).toBe("gaz, autre combustible fossile");
    expect(combustible("integrated dry")).toBeNull();
    expect(combustible(undefined)).toBeNull();
  });
});

describe("fiche", () => {
  const fiche = champs(rapport);
  it("cite les vrais chiffres et les précautions", () => {
    expect(fiche.readme).toContain("**434 millions de tonnes équivalent CO₂ (Mt CO₂e) en 2025**");
    expect(fiche.readme).toContain("contre 495 Mt en 2015 (-12,3 %)");
    expect(fiche.readme).toContain("**Pétrole et gaz** : 233,6 Mt CO₂e (53,9 %)");
    expect(fiche.readme).toContain("absorbent plus qu'ils n'émettent");
    expect(fiche.readme).toContain("dont 83,1 % venues du pétrole et du gaz");
    expect(fiche.readme).toContain("Textile : 1 (moins de 0,1 Mt CO₂e)");
    expect(fiche.readme).toContain("**estimations indépendantes**");
    expect(fiche.readme).toContain("inventaire national");
    expect(fiche.readme).toContain("CC BY 4.0");
    expect(fiche.readme).not.toMatch(/Maroc|Israël/);
    expect(fiche).toMatchObject({ source_slug: "climate-trace", licence_code: "CC-BY-4.0", categorie_slug: "environnement" });
    expect(fiche.infos_source).toMatchObject({ nb_indicateurs: 14, premiere_annee_observee: 2015, derniere_annee_observee: 2025 });
  });
  it("contrôle les chiffres avant de publier", () => {
    expect(() => controler(rapport)).not.toThrow();
    expect(() => controler({ ...rapport, total_derniere_annee_mt: 43 })).toThrow();
    expect(() => controler({ ...rapport, nb_sites: 10 })).toThrow();
    expect(() => controler({ ...rapport, total_derniere_annee_mt: 500 })).toThrow(); // secteurs ≠ total
  });
  it("publie un seul fichier principal, en format long", () => {
    expect(FICHIERS.filter((f) => "principal" in f).map((f) => f.nom)).toEqual(["emissions-annuelles"]);
  });
});
