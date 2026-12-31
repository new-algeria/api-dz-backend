import { describe, expect, it } from "vitest";
import { champs, erreursImages, erreursListes, estCoproduction, FILMS, IMAGES, lignesFilms, lignesOscars, lignesParAnnee, lignesPrix, lignesRealisateurs, OSCARS, PRIX, rapportCinema, resume } from "../scripts/cinema/contenu.js";
import { enCsv } from "../scripts/commun/publication.js";

const film = (id: string) => FILMS.find((f) => f.wikidata === id);
const [bataille, chronique, z] = ["Q784812", "Q2713929", "Q136605"];

describe("le cinéma algérien", () => {
  it("listes sans erreur de saisie", () => {
    expect(erreursListes()).toEqual([]);
    expect(FILMS.length).toBeGreaterThanOrEqual(230);
  });

  it("repère les erreurs de saisie", () => {
    const base = film(chronique)!;
    const erreurs = (change: object) => erreursListes([{ ...base, ...change }], [], []);
    expect(erreurs({})).toEqual([]);
    expect(erreursListes([base, base], [], []).length).toBeGreaterThan(0);
    for (const change of [{ annee: 1961 }, { annee: 2999 }, { realisation: [] }, { pays: ["France"] }, { sources: [] }, { duree_minutes: 20 }, { imdb: "123" }, { wikidata: "Q113241292" }])
      expect(erreurs(change), JSON.stringify(change)).toHaveLength(1);
    expect(erreursListes([base], [{ annee: 1974, recompense: "Prix", festival: "Cannes", wikidata: chronique }], [])).toHaveLength(1);
    expect(erreursListes([base], PRIX.filter((p) => p.wikidata === z), [])[0]).toContain("absent de la liste");
  });

  it("faits connus", () => {
    expect(film(chronique)).toMatchObject({ annee: 1975, realisation: ["Mohammed Lakhdar-Hamina"], pays: ["Algérie"] });
    expect(film(bataille)).toMatchObject({ annee: 1966, realisation: ["Gillo Pontecorvo"], pays: ["Algérie", "Italie"] });
    expect(lignesPrix()).toContainEqual(expect.objectContaining({ annee: 1975, recompense: "Palme d'or", film: "Chronique des années de braise" }));
    expect(OSCARS.filter((o) => o.resultat === "Oscar remporté").map((o) => o.wikidata)).toEqual([z]);
    expect(OSCARS.filter((o) => o.resultat === "Nommé").map((o) => o.titre)).toEqual(["Le Bal", "Poussières de vie", "Indigènes", "Hors-la-loi"]);
  });

  it("courbe : trois séries complètes, dont les deux dernières font la première", () => {
    const lignes = lignesParAnnee();
    const serie = (nom: string) => lignes.filter((l) => l.indicateur.startsWith(nom)).map((l) => l.valeur);
    const [tous, seuls, coproductions] = [serie("Tous"), serie("Films produits"), serie("Coproductions")];
    expect(tous.reduce((s, v) => s + v, 0)).toBe(FILMS.length);
    expect(tous).toEqual(seuls.map((v, i) => v + coproductions[i]));
    expect(lignes[0]).toEqual({ annee: 1962, indicateur: "Tous les films", valeur: 0, unite: "films" });
  });

  it("tableaux : prix rattachés, une ligne par personne", () => {
    const lignes = lignesFilms();
    expect(lignes.find((l) => l.wikidata === chronique)?.prix).toBe("Palme d'or (Festival de Cannes 1975)");
    expect(lignes.filter((l) => l.production === "Coproduction")).toHaveLength(FILMS.filter(estCoproduction).length);
    const real = lignesRealisateurs();
    expect(new Set(real.map((l) => l.realisateur)).size).toBe(real.length);
    expect(real[0].nb_films).toBeGreaterThanOrEqual(real[1].nb_films);
    expect(enCsv(lignes).trim().split("\n")).toHaveLength(FILMS.length + 1);
    expect(lignesOscars()).toHaveLength(OSCARS.length);
  });

  it("images : libres, rattachées à un film, en tête de la liste", () => {
    expect(erreursImages()).toEqual([]);
    const recente = FILMS.find((f) => f.annee > 1976)!.wikidata;
    const affiche = { genre: "affiche", fichier: "A.jpg", auteur: null, licence: "Domaine public" } as const;
    expect(erreursImages({ films: { [recente]: affiche }, portraits: {} })).toHaveLength(1);
    expect(erreursImages({ films: { [recente]: { ...affiche, licence: "CC BY-SA 4.0" } }, portraits: {} })).toEqual([]);
    expect(erreursImages({ films: { Q1: affiche }, portraits: { Q2: { nom: "Personne", fichier: "a.svg", auteur: null, licence: "?" } } })).toHaveLength(4);
    const lignes = lignesFilms();
    const nb = Object.keys(IMAGES.films).length;
    expect(lignes.slice(0, nb).every((l) => l.wikimedia_commons && !l.portrait_commons)).toBe(true);
    expect(lignes.slice(nb).some((l) => l.wikimedia_commons)).toBe(false);
    expect(lignes[nb].portrait_commons).toMatch(/^File:/);
    expect(new Set(lignes.map((l) => l.wikidata)).size).toBe(FILMS.length);
  });

  it("textes de la fiche : liste incomplète, vérification ratée jamais cachée", () => {
    const r = rapportCinema(null);
    expect(r.a_relire).toBeNull();
    const c = champs(r);
    for (const langue of ["fr", "en", "ar"] as const) expect(c.description[langue]).toContain(String(FILMS.length));
    expect(c.description.fr).toContain("n'est pas complète");
    expect(c.readme).toContain("La liste n'est pas complète");
    expect(c.infos_source.nb_enregistrements).toBe(FILMS.length);
    expect(resume(r)).toContain(`${FILMS.length} films`);
  });
});
