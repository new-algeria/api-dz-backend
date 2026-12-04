import { describe, expect, it } from "vitest";
import { construireResumeHebdo, evolution, semaineEcoulee, semainePrecedente, type ChiffresHebdo } from "../src/lib/resume-hebdo.js";

describe("semaineEcoulee", () => {
  it("lundi matin à Alger : la semaine qui vient de finir", () => {
    // Lundi 7 décembre 2026, 8 h à Alger (7 h UTC).
    const s = semaineEcoulee(new Date("2026-12-07T07:00:00Z"));
    expect(s.debut.toISOString()).toBe("2026-11-29T23:00:00.000Z"); // lundi 30 novembre 00:00 Alger
    expect(s.fin.toISOString()).toBe("2026-12-06T23:00:00.000Z");
    expect(semainePrecedente(s).debut.toISOString()).toBe("2026-11-22T23:00:00.000Z");
  });
  it("dimanche soir : la semaine d'avant, jamais la semaine en cours", () => {
    const s = semaineEcoulee(new Date("2026-12-06T22:30:00Z")); // dimanche 23 h 30 à Alger
    expect(s.fin.toISOString()).toBe("2026-11-29T23:00:00.000Z");
  });
});

describe("construireResumeHebdo", () => {
  const chiffres: ChiffresHebdo = {
    semaine: { debut: new Date("2026-11-29T23:00:00Z"), fin: new Date("2026-12-06T23:00:00Z") },
    donnees: [
      { slug: "pharmacies", titre: { fr: "Pharmacies" }, vues: 300, telechargements: 120 },
      { slug: "ecoles", titre: { fr: "Écoles <b>" }, vues: 80, telechargements: 30 },
    ],
    donneesAvant: [{ slug: "pharmacies", titre: { fr: "Pharmacies" }, vues: 200, telechargements: 100 }],
    inscrits: 12,
    inscritsActifs: 5,
    membresActifs: 40,
    recherches: [{ terme: "<script>", nombre: 3 }],
    totalMembres: 1500,
  };
  it("chiffres, comparaison, classement et échappement", () => {
    const { sujet, html, texte } = construireResumeHebdo(chiffres);
    expect(sujet).toContain("150 téléchargements");
    expect(sujet).toContain("12 inscrits");
    expect(texte).toContain("Vues des fiches : 380 (+90 % vs semaine précédente)");
    expect(texte).toContain("1. Pharmacies : 120");
    expect(texte).toContain("- Écoles <b> : +30");
    expect(texte).toContain("du 30 novembre au 6 décembre");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("Écoles &lt;b&gt;");
  });
  it("sections vides omises", () => {
    const { texte } = construireResumeHebdo({ ...chiffres, donnees: [], donneesAvant: [], recherches: [], inscrits: 0, totalMembres: null });
    expect(texte).not.toContain("Les plus téléchargées");
    expect(texte).not.toContain("Cherché sans résultat");
    expect(texte).not.toContain("Membres au total");
    expect(texte).toContain("Téléchargements : 0");
  });
  it("evolution", () => {
    expect(evolution(120, 100)).toBe(20);
    expect(evolution(5, 0)).toBeNull();
  });
});
