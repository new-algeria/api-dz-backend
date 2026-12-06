import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { champs, emigresParAnnee, type ExtraitOnu, nomPays, parPays, paysDerniereAnnee, rapportDiaspora, retirerExclus, typeDonnee } from "../scripts/diaspora/contenu.js";

const extrait = JSON.parse(readFileSync(new URL("../scripts/diaspora/ims-2024-algerie.json", import.meta.url), "utf8")) as ExtraitOnu;
const emigres = retirerExclus(extrait.origine_algerie);
const immigres = retirerExclus(extrait.destination_algerie);

describe("diaspora algérienne (ONU, IMS 2024)", () => {
  it("retire Israël des pays et des totaux monde / Asie", () => {
    const israel = extrait.origine_algerie.find((l) => l.code === 376)!;
    const monde = (lignes: typeof emigres) => lignes.find((l) => l.region === "monde")!.total.at(-1)!;
    expect(emigres.some((l) => l.code === 376)).toBe(false);
    expect(monde(emigres)).toBe(monde(extrait.origine_algerie) - israel.total.at(-1)!);
    expect(JSON.stringify(parPays(emigres, extrait.annees))).not.toContain('"IL"');
  });

  it("nomme les pays en français et en arabe, Palestine imposée", () => {
    expect(nomPays("FR")).toEqual({ fr: "France", ar: "فرنسا" });
    expect(nomPays("PS").fr).toBe("Palestine");
    expect(typeDonnee("C B R")).toBe("naissance");
    expect(typeDonnee("C R")).toBe("nationalite");
    expect(typeDonnee("I")).toBe("estimation");
  });

  it("fichier principal en format long, une seule colonne texte", () => {
    const lignes = emigresParAnnee(emigres, extrait.annees);
    expect(Object.keys(lignes[0])).toEqual(["annee", "indicateur", "valeur", "unite"]);
    const v = (annee: number, indicateur: string) => lignes.find((l) => l.annee === annee && l.indicateur === indicateur)!.valeur;
    expect(v(2024, "Total")).toBe(v(2024, "France") + v(2024, "Hors France"));
    expect(v(2024, "Femmes") + v(2024, "Hommes")).toBe(v(2024, "Total"));
    expect(new Set(lignes.map((l) => l.indicateur)).size).toBeLessThanOrEqual(50);
  });

  it("classe les pays de résidence et le rapport reste cohérent", () => {
    const pays = paysDerniereAnnee(emigres, extrait.annees);
    expect(pays[0].code_iso).toBe("FR");
    const r = rapportDiaspora(extrait, { "pays-de-residence": pays.length });
    expect(r.nb_pays).toBe(pays.length);
    expect(r.emigres).toBeGreaterThan(1_500_000);
    expect(r.immigres).toBe(immigres.find((l) => l.region === "monde")!.total.at(-1));
    const c = champs(r);
    expect(c.infos_source.nb_enregistrements).toBe(r.emigres);
    expect(c.readme).not.toMatch(/undefined|NaN/);
  });
});
