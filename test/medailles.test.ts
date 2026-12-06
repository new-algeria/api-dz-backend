import { describe, expect, it } from "vitest";
import {
  bilanParEdition,
  bilanParSport,
  champs,
  MEDAILLES_OLYMPIQUES,
  medaillesOlympiques,
  medaillesParAnnee,
  rapportMedailles,
} from "../scripts/medailles/contenu.js";

describe("médailles de l'Algérie", () => {
  const r = rapportMedailles();

  it("retrouve les totaux officiels (20 olympiques, 96 paralympiques)", () => {
    expect(r.olympiques).toEqual({ or: 7, argent: 4, bronze: 9, total: 20 });
    expect(r.paralympiques).toEqual({ or: 33, argent: 22, bronze: 41, total: 96 });
    expect(r.nb_medailles).toBe(116);
  });

  it("bilan olympique par édition conforme au tableau de référence", () => {
    const ete = bilanParEdition().filter((e) => e.jeux === "olympiques" && e.saison === "ete");
    const attendu: Record<number, [number, number, number]> = { 1984: [0, 0, 2], 1992: [1, 0, 1], 1996: [2, 0, 1], 2000: [1, 1, 3], 2008: [0, 1, 1], 2012: [1, 0, 0], 2016: [0, 2, 0], 2024: [2, 0, 1] };
    for (const e of ete) expect([e.or, e.argent, e.bronze]).toEqual(attendu[e.annee] ?? [0, 0, 0]);
    expect(ete.some((e) => e.annee === 1976)).toBe(false);
    expect(r.meilleure_olympiade).toEqual({ annee: 2000, total: 5 });
  });

  it("bilans par sport cohérents avec les totaux", () => {
    const sports = bilanParSport();
    const somme = (jeux: string) => sports.filter((s) => s.jeux === jeux).reduce((t, s) => t + s.total, 0);
    expect(somme("olympiques")).toBe(20);
    expect(somme("paralympiques")).toBe(96);
    expect(sports[0]).toMatchObject({ jeux: "olympiques", sport: "Athlétisme", or: 4, argent: 3, bronze: 3 });
  });

  it("fichier principal en format long, une seule colonne texte", () => {
    const lignes = medaillesParAnnee();
    expect(Object.keys(lignes[0])).toEqual(["annee", "indicateur", "valeur", "unite"]);
    expect(lignes.find((l) => l.annee === 2004 && l.indicateur === "Jeux paralympiques : médailles")?.valeur).toBe(13);
    expect(r.nb_lignes["medailles-par-annee"]).toBe(lignes.length);
  });

  it("chaque médaille olympique a sa ville et aucun doublon", () => {
    expect(medaillesOlympiques().every((m) => m.ville)).toBe(true);
    const cles = MEDAILLES_OLYMPIQUES.map((m) => `${m.annee}|${m.sport}|${m.epreuve}|${m.sexe}`);
    expect(new Set(cles).size).toBe(cles.length);
    const c = champs(r);
    expect(c.infos_source.nb_enregistrements).toBe(116);
    expect(c.readme).toContain("Sydney 2000 (5 médailles)");
  });
});
