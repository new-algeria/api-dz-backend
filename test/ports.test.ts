import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { anneesCompletes, carte, champs, lireCsv, lireExtrait, MESURES, parAnnee, PORTS, rapportPorts, regrouperParMois, seriesMensuelles } from "../scripts/ports/contenu.js";

const lignes = lireExtrait(readFileSync(new URL("../scripts/ports/trafic-mensuel.csv", import.meta.url), "utf8"));
const NB_PORTS = Object.keys(PORTS).length;
const TYPES = ["container", "dry_bulk", "general_cargo", "roro", "tanker"];

/** Fichier quotidien fictif : une escale de porte-conteneurs, 10 t déchargées et 5 t chargées par port et par jour. */
function quotidien(jours: string[], ports = Object.keys(PORTS)) {
  return jours.flatMap((jour) =>
    ports.map((portid) => ({
      date: `${jour} 00:00:00+00:00`,
      portid,
      portname: portid,
      ISO3: "DZA",
      ...Object.fromEntries(TYPES.flatMap((t) => [[`portcalls_${t}`, t === "container" ? "1" : "0"], [`import_${t}`, t === "container" ? "10" : "0"], [`export_${t}`, t === "tanker" ? "5" : "0"]])),
    }))
  );
}
const fevrier = Array.from({ length: 28 }, (_, i) => `2026-02-${String(i + 1).padStart(2, "0")}`);

describe("extrait mensuel de PortWatch", () => {
  it("additionne les jours et retire un mois incomplet", () => {
    const mois = regrouperParMois(quotidien([...fevrier, "2026-03-01"]));
    expect(mois).toHaveLength(NB_PORTS);
    expect(mois[0]).toMatchObject({ mois: "2026-02", escales: 28, escales_porte_conteneurs: 28, dechargees_t: 280, chargees_t: 140, chargees_navires_citernes_t: 140 });
  });

  it("refuse un port inconnu, un jour en double, une valeur illisible", () => {
    expect(() => regrouperParMois(quotidien(fevrier, ["port1"]))).toThrow(/Port inconnu/);
    expect(() => regrouperParMois(quotidien([...fevrier, "2026-02-01"]))).toThrow(/deux fois/);
    expect(() => regrouperParMois(quotidien(fevrier).map((l) => ({ ...l, import_tanker: "" })))).toThrow(/illisible/);
    expect(() => lireCsv("a,b\n1")).toThrow(/illisible/);
  });

  it("a une ligne par port et par mois, et des totaux égaux à la somme des genres de navires", () => {
    const mois = new Set(lignes.map((l) => l.mois));
    expect(lignes).toHaveLength(mois.size * NB_PORTS);
    expect(new Set(lignes.map((l) => `${l.portid}|${l.mois}`)).size).toBe(lignes.length);
    for (const l of lignes) {
      const s = (debut: string) => MESURES.filter((m) => m.startsWith(`${debut}_`) && m !== `${debut}_t`).reduce((t, m) => t + Number(l[m]), 0);
      expect([l.escales, l.dechargees_t, l.chargees_t]).toEqual([s("escales"), s("dechargees"), s("chargees")]);
    }
  });
});

describe("fichiers publiés", () => {
  it("fichier principal en format long, le total égal à la somme des ports", () => {
    const series = seriesMensuelles(lignes);
    expect(Object.keys(series[0])).toEqual(["date", "indicateur", "valeur", "unite"]);
    expect(new Set(series.map((l) => l.indicateur)).size).toBeLessThanOrEqual(50);
    const juin = series.filter((l) => l.date === "2025-06" && l.indicateur.endsWith(": escales"));
    const total = juin.find((l) => l.indicateur === "Tous les ports : escales")!.valeur;
    expect(juin.filter((l) => !l.indicateur.startsWith("Tous")).reduce((s, l) => s + l.valeur, 0)).toBe(total);
  });

  it("n'annonce que des années complètes", () => {
    const annees = anneesCompletes(lignes);
    expect(annees).not.toContain(2026); // arrêtée à novembre dans cet extrait
    expect(parAnnee(lignes)).toHaveLength(annees.length * NB_PORTS);
  });

  it("place les ports en Algérie, avec un résumé lisible", () => {
    const { features } = carte(lignes);
    expect(features).toHaveLength(NB_PORTS);
    for (const { geometry, properties } of features) {
      const [lon, lat] = geometry.coordinates;
      expect(lon > -2.3 && lon < 8.7 && lat > 35 && lat < 37.2).toBe(true);
      expect(Object.keys(properties).slice(0, 2)).toEqual(["nom", "resume"]);
    }
    expect(features.map((f) => f.properties.nom)).toEqual(expect.arrayContaining(["Port d'Alger", "Port d'Oran", "Port de Béjaïa"]));
  });

  it("dit que les tonnes sont estimées, cite la source et l'usage non commercial", () => {
    const c = champs(rapportPorts(lignes, {}));
    expect(c.licence_code).toBe("fmi-conditions");
    expect(c.infos_source.nb_enregistrements).toBe(NB_PORTS);
    expect(c.description.fr).toMatch(/estimées/);
    expect(c.licence_details).toMatch(/UN Global Platform ; IMF PortWatch.*sauf usage commercial/);
    expect(c.readme).not.toMatch(/undefined|NaN/);
  });
});
