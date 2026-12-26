import { describe, expect, it } from "vitest";
import { ANIMAUX } from "../scripts/animaux/animaux.js";
import { champs, erreursListe, lignesAnimaux, rapportAnimaux, STATUTS } from "../scripts/animaux/contenu.js";
import { enCsv } from "../scripts/commun/publication.js";

const especes = [
  { nom_scientifique: "Vulpes zerda", nb_occurrences_non_fossiles: 54, derniere_annee: 1977 },
  { nom_scientifique: "Caretta caretta", nb_occurrences_non_fossiles: 3979, derniere_annee: 2019 },
  { nom_scientifique: "Lutra lutra", nb_occurrences_non_fossiles: 0, derniere_annee: 1900 },
];

describe("les animaux d'Algérie", () => {
  const lignes = lignesAnimaux(especes);
  const ligne = (id: string) => lignes.find((l) => l.id === id);
  const r = rapportAnimaux(lignes);

  it("liste complète : trois langues, pas de doublon, photos sous licence libre", () => {
    expect(erreursListe()).toEqual([]);
    expect(ANIMAUX.length).toBe(74);
  });

  it("repère les erreurs de saisie", () => {
    const [fennec] = ANIMAUX;
    expect(erreursListe([fennec, fennec])).toContain("fennec : doublon id:fennec");
    expect(erreursListe([{ ...fennec, photo: ["a.jpg", "X", "CC BY-NC 2.0"] }])).toEqual(["fennec : licence de photo « CC BY-NC 2.0 »"]);
    expect(erreursListe([{ ...fennec, texte: ["Un renard.", "A fox.", " "] }]).length).toBeGreaterThan(0);
  });

  it("reprend les signalements, jamais un zéro ni un chiffre trompeur", () => {
    expect(ligne("fennec")).toMatchObject({ nb_signalements: 54, derniere_annee_signalement: 1977 });
    expect(ligne("tortue-caouanne")).toMatchObject({ nb_signalements: null, derniere_annee_signalement: null });
    expect(ligne("loutre")).toMatchObject({ nb_signalements: null, derniere_annee_signalement: null });
    expect(ligne("cheval-barbe")?.nb_signalements).toBeNull();
  });

  it("compte les menacés et les disparus", () => {
    expect(r).toMatchObject({ nb_animaux: 74, nb_menaces: 15, nb_disparus: 7, nb_signalements: 54 });
    expect(ligne("bubale")).toMatchObject({ statut_uicn: "EX", statut_uicn_libelle: STATUTS.EX, situation: "Disparu d'Algérie" });
  });

  it("aucun lieu précis pour une espèce menacée", () => {
    for (const a of ANIMAUX.filter((x) => x.statut && ["EN", "CR"].includes(x.statut))) expect(a.zone[0], a.id).not.toMatch(/commune|parc|forêt de|lac /i);
  });

  it("CSV lisible et textes de la fiche", () => {
    expect(enCsv(lignes).trim().split("\n")).toHaveLength(75);
    const c = champs(r);
    expect(c.titre.fr).toBe("Les animaux d'Algérie");
    expect(c.infos_source.nb_enregistrements).toBe(74);
    for (const langue of ["fr", "en", "ar"] as const) expect(c.description[langue]).toContain("74");
  });
});
