import { describe, expect, it } from "vitest";
import type { Wilaya } from "../scripts/osm/nettoyage.js";
import {
  champs,
  climatologie,
  jour365,
  lignesNationales,
  lireCsvErddap,
  moyenneZone,
  pente,
  rattacherMailles,
  synthese,
  vaguesDeChaleur,
  type RapportMer,
  type Serie,
} from "../scripts/mer/contenu.js";

// Une wilaya côtière carrée (côte nord à 36° N) et une wilaya de l'intérieur.
const carre = (code: string, ouest: number, est: number, sud: number, nord: number): Wilaya => ({
  code,
  nom_fr: `W${code}`,
  nom_ar: `W${code}`,
  polygones: [[[[ouest, sud], [est, sud], [est, nord], [ouest, nord], [ouest, sud]]]],
  limites: { ouest, est, sud, nord },
});
const WILAYAS = [carre("16", 2.5, 3.5, 35.5, 36.0), carre("17", 2.5, 3.5, 34.0, 35.5)];

/** Série quotidienne synthétique : saison sinusoïdale + tendance, de 1991 à `fin`. */
function serieSynthetique(fin: number, chaud?: { debut: string; jours: number; plus: number }, tendance = 0.03): Serie {
  const dates: string[] = [];
  const valeurs: number[] = [];
  let graine = 42; // bruit pseudo-aléatoire indépendant chaque jour
  const bruit = () => ((graine = (graine * 1103515245 + 12345) % 2147483648) / 2147483648 - 0.5) * 0.6;
  for (let t = Date.UTC(1991, 0, 1); t <= Date.UTC(fin, 11, 31); t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10);
    const annee = Number(date.slice(0, 4));
    const d = jour365(date);
    let v = 19 + 5 * Math.sin((2 * Math.PI * (d - 120)) / 365) + tendance * (annee - 1991) + bruit();
    if (chaud && t >= Date.parse(chaud.debut) && t < Date.parse(chaud.debut) + chaud.jours * 86400000) v += chaud.plus;
    dates.push(date);
    valeurs.push(v);
  }
  return { dates, valeurs };
}

describe("lecture d'ERDDAP et rattachement", () => {
  const csv = "time,zlev,latitude,longitude,sst\nUTC,m,degrees_north,degrees_east,degree_C\n" +
    "2024-01-01T12:00:00Z,0.0,36.125,3.125,17.5\n2024-01-01T12:00:00Z,0.0,35.125,3.125,NaN\n" +
    "2024-01-02T12:00:00Z,0.0,36.125,3.125,17.7\n2024-01-02T12:00:00Z,0.0,35.125,3.125,NaN\n" +
    "2024-01-01T12:00:00Z,0.0,37.625,3.125,18.0\n2024-01-02T12:00:00Z,0.0,37.625,3.125,18.2\n";
  const annee = lireCsvErddap(2024, csv);

  it("range les valeurs par maille et par jour", () => {
    expect(annee.jours).toEqual(["2024-01-01", "2024-01-02"]);
    expect([...annee.mailles.get("36.125,3.125")!]).toEqual([17.5, 17.700000762939453]);
    expect(Number.isNaN(annee.mailles.get("35.125,3.125")![0])).toBe(true);
  });

  it("rattache la mer proche à la wilaya côtière et écarte la mer lointaine", () => {
    const rattachement = rattacherMailles(["36.125,3.125", "37.625,3.125"], WILAYAS);
    expect(rattachement.get("36.125,3.125")?.code).toBe("16");
    expect(rattachement.has("37.625,3.125")).toBe(false); // ≈ 180 km de la côte
    expect(moyenneZone(annee, ["36.125,3.125", "35.125,3.125"])[0]).toBeCloseTo(17.5);
  });
});

describe("climatologie et vagues de chaleur", () => {
  it("compte le 29 février comme le 28", () => {
    expect(jour365("2024-02-29")).toBe(jour365("2024-02-28"));
    expect(jour365("2024-12-31")).toBe(364);
    expect(jour365("2023-12-31")).toBe(364);
  });

  it("détecte une vague de chaleur de 12 jours et pas les fluctuations", () => {
    const serie = serieSynthetique(2025, { debut: "2024-08-01", jours: 12, plus: 2.5 }, 0);
    const vagues = vaguesDeChaleur(serie, climatologie(serie));
    expect(vagues).toHaveLength(1);
    expect(vagues[0]).toMatchObject({ debut: "2024-08-01", fin: "2024-08-12", duree_jours: 12 });
    expect(vagues[0].intensite_max_c).toBeGreaterThan(2);
  });

  it("résume par année et mesure la tendance", () => {
    const serie = serieSynthetique(2025);
    const s = synthese(serie, climatologie(serie));
    expect(s.parAnnee).toHaveLength(35);
    expect(s.parMois).toHaveLength(35 * 12);
    const nationales = lignesNationales(s.parAnnee);
    expect(nationales).toHaveLength(35 * 5);
    expect(Object.keys(nationales[0])).toEqual(["annee", "indicateur", "valeur", "unite"]);
    expect(10 * pente(s.parAnnee.map((a) => ({ x: a.annee, y: a.moyenne })))).toBeCloseTo(0.3, 1);
  });
});

describe("champs", () => {
  const r: RapportMer = {
    premiere_annee: 1982,
    derniere_annee: 2025,
    nb_wilayas: 14,
    nb_mailles: 112,
    wilayas: [],
    derniere: { moyenne: 20.4, ete: 26.1, ecart: 0.8, vague: 60, max: 29.3 },
    rechauffement_par_decennie_c: 0.35,
    annee_la_plus_chaude: { annee: 2024, moyenne: 20.6 },
    plus_longue_vague: { debut: "2022-06-01", fin: "2022-08-31", duree_jours: 92, intensite_max_c: 4.1, temperature_max_c: 29.9 },
    wilaya_la_plus_chaude: { wilaya: "El Tarf", temperature: 20.9 },
    nb_lignes: {},
  };
  it("porte la licence, la source et les indicateurs de la carte", () => {
    const c = champs(r);
    expect(c).toMatchObject({ licence_code: "PDM-1.0", source_slug: "noaa-oisst", categorie_slug: "environnement" });
    expect(c.infos_source).toMatchObject({ nb_indicateurs: 6, premiere_annee_observee: 1982, derniere_annee_observee: 2025 });
    expect(c.readme).toMatch(/92 jours/);
    expect(c.readme).toMatch(/Hobday/);
  });
});
