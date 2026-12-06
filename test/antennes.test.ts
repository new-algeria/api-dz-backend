import { describe, expect, it } from "vitest";
import {
  carte5g,
  champs,
  controler,
  FICHIERS,
  lireCellules,
  localiserCellules,
  parOperateur,
  parWilaya,
  tableauCellules,
  type RapportAntennes,
} from "../scripts/antennes/contenu.js";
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
  { code: "31", nom_fr: "Oran", nom_ar: "وهران", polygones: [carre(-1, 35)], limites: { ouest: -1, sud: 35, est: 0, nord: 36 } },
  { code: "16", nom_fr: "Alger", nom_ar: "الجزائر", polygones: [carre(2.5, 36)], limites: { ouest: 2.5, sud: 36, est: 3.5, nord: 37 } },
];

// Format du fichier OpenCelliD (sans en-tête) ; cellules fictives, pas de vraies données.
const FICHIER = [
  "LTE,603,1,10,100,0,3.05,36.75,1200,25,1,1500000000,1760000000,0",
  "NR,603,2,11,101,0,3.10,36.70,300,4,1,1700000000,1760000000,0",
  "GSM,603,3,12,102,0,-0.64,35.70,2000,1,1,1400000000,1600000000,0",
  "UMTS,603,1,13,103,0,-0.60,35.72,1500,8,1,1450000000,1700000000,0",
  "LTE,603,9,14,104,0,3.00,36.70,1000,3,1,1500000000,1760000000,0", // réseau inconnu
  "LTE,603,1,15,105,0,2.35,48.85,1000,3,1,1500000000,1760000000,0", // hors d'Algérie
  "LTE,208,1,16,106,0,3.00,36.70,1000,3,1,1500000000,1760000000,0", // autre pays (MCC)
  "",
].join("\n");

describe("lecture et rattachement des cellules", () => {
  const cellules = lireCellules(FICHIER);
  const { cellules: gardees, horsAlgerie, autresReseaux } = localiserCellules(cellules, WILAYAS);
  it("garde l'Algérie (MCC 603) et les trois opérateurs, dans les contours", () => {
    expect(cellules).toHaveLength(6);
    expect(gardees).toHaveLength(4);
    expect(horsAlgerie).toBe(1);
    expect(autresReseaux).toBe(1);
    expect(lireCellules("radio,mcc,net,area,cell,unit,lon,lat,range,samples,changeable,created,updated,averageSignal\n" + FICHIER)).toHaveLength(6);
  });
  it("compte par wilaya, par génération et par opérateur", () => {
    const lignes = parWilaya(gardees, WILAYAS);
    expect(lignes.map((l) => l.code_wilaya)).toEqual(["16", "31"]);
    expect(lignes[0]).toMatchObject({ wilaya: "Alger", nb_cellules: 2, cellules_4g: 1, cellules_5g: 1, cellules_mobilis: 1, cellules_djezzy: 1, part_4g_5g_pct: 100 });
    expect(lignes[1]).toMatchObject({ nb_cellules: 2, cellules_2g: 1, cellules_3g: 1, part_4g_5g_pct: 0 });
    const operateurs = parOperateur(gardees);
    expect(operateurs).toHaveLength(12);
    expect(operateurs.find((o) => o.operateur === "Mobilis" && o.generation === "4G")).toMatchObject({ nb_cellules: 1, nb_wilayas: 1, part_operateur_pct: 50 });
  });
  it("met les cellules 5G sur une carte et toutes les cellules dans le tableau", () => {
    const carte = carte5g(gardees);
    expect(carte.features).toHaveLength(1);
    expect(Object.keys(carte.features[0].properties).slice(0, 4)).toEqual(["nom", "resume", "nom_ar", "resume_ar"]);
    expect(carte.features[0].properties).toMatchObject({ operateur: "Djezzy", wilaya: "Alger", premiere_mesure: 2023, derniere_mesure: 2025 });
    expect(tableauCellules(gardees)[2]).toMatchObject({ operateur: "Ooredoo", generation: "2G", code_wilaya: "31", premiere_mesure: 2014 });
  });
});

const rapport: RapportAntennes = {
  date_fichier: "1 décembre 2026",
  nb_cellules: 12000,
  hors_algerie: 10,
  autres_reseaux: 2,
  par_generation: [
    { generation: "2G", nb_cellules: 3000, part_pct: 25 },
    { generation: "4G", nb_cellules: 9000, part_pct: 75 },
  ],
  par_operateur: [
    { operateur: "Mobilis", nb_cellules: 4000, part_pct: 33.3 },
    { operateur: "Djezzy", nb_cellules: 4000, part_pct: 33.3 },
    { operateur: "Ooredoo", nb_cellules: 4000, part_pct: 33.3 },
  ],
  nb_cellules_5g: 0,
  wilayas_en_tete: [{ wilaya: "Alger", nb_cellules: 3000 }],
  wilayas_les_moins_couvertes: [{ wilaya: "Djanet", nb_cellules: 5 }],
  derniere_mesure: 1764547200,
  nb_lignes: { "antennes-wilayas": 69 },
};

describe("fiche des antennes", () => {
  const fiche = champs(rapport);
  it("rappelle que c'est une base collaborative, sous CC BY-SA", () => {
    expect(fiche.readme).toContain("Ce n'est **ni le nombre officiel d'antennes, ni une carte de couverture**");
    expect(fiche.readme).toContain("**estimée**");
    expect(fiche.readme).toContain("CC BY-SA 4.0");
    expect(fiche.readme).toContain("- 4G : 9 000 (75 %)");
    expect(fiche).toMatchObject({ source_slug: "opencellid", licence_code: "CC-BY-SA-4.0", categorie_slug: "telecom" });
    expect(fiche.infos_source).toMatchObject({ nb_enregistrements: 12000 });
  });
  it("contrôle les chiffres avant de publier", () => {
    expect(() => controler(rapport)).not.toThrow();
    expect(() => controler({ ...rapport, nb_cellules: 400 })).toThrow();
    expect(() => controler({ ...rapport, hors_algerie: 2000 })).toThrow();
    expect(() => controler({ ...rapport, par_operateur: rapport.par_operateur.slice(0, 2) })).toThrow();
  });
  it("publie le tableau par wilaya comme fichier principal", () => {
    expect(FICHIERS.filter((f) => "principal" in f).map((f) => f.nom)).toEqual(["antennes-wilayas"]);
  });
});
