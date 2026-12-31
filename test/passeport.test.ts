import { describe, expect, it } from "vitest";
import { ACCES, categorieCellule, champs, comparerPage, erreursListe, lignesDestinations, lirePage, rapportPasseport, resumeChangements } from "../scripts/passeport/contenu.js";
import { RELEVE } from "../scripts/passeport/releve.js";
import { enCsv } from "../scripts/commun/publication.js";

const lignes = lignesDestinations();
const pays = (code: string) => lignes.find((l) => l.code_iso2 === code);

/** Quelques lignes fictives, à la forme de la page. */
const PAGE = `{| class="wikitable"
|-
! Country
|-
| {{flag|Angola}}
| {{yes|Visa not required}}<ref>{{Timatic|nationality=DZ|destination=AO}}</ref>
| 30 days
|
|-
| {{flag|Bahrain}}
| {{Optional|eVisa / Visa on arrival}}
| 14 days
|-
| {{flag|Seychelles}}
| {{yes|ETA required}}<ref>eVisa</ref>
|-
| {{flag|Sahrawi Arab Democratic Republic}}
| 
| Undefined visa regime in the Western Sahara controlled territory.
|-
| {{flag|People's Republic of China|name=China}}
| {{no|Visa required}}
|}`;

describe("passeport algérien", () => {
  it("liste complète : 200 destinations, trois langues, sans doublon", () => {
    expect(erreursListe()).toEqual([]);
    expect(lignes).toHaveLength(200);
    expect(lignes.every((l) => l.pays && l.pays_en && l.pays_ar && l.acces_ar)).toBe(true);
  });

  it("la Palestine y est, Israël jamais, ni comme pays ni dans un texte", () => {
    expect(pays("PS")).toMatchObject({ pays: "Palestine", acces: "Sans visa", type: "pays" });
    expect(JSON.stringify(lignes)).not.toMatch(/isra[eë]l|إسرائيل/i);
    expect(erreursListe([...RELEVE, ["IL", "ISR", "Asie", "Israel", "visa", null, "pays"]])).toContain("Israël ne doit pas être dans la liste");
  });

  it("les règles récentes l'emportent sur Wikipédia, avec leur date et leur source", () => {
    expect(pays("TG")).toMatchObject({ acces: "Sans visa", duree_jours: 30, depuis: "2026-05-18" });
    expect(pays("CV")).toMatchObject({ acces: "Visa avant le départ", duree_jours: null });
    expect(pays("MA")).toMatchObject({ acces: "Entrée restreinte", duree_jours: null });
    for (const l of lignes.filter((x) => x.depuis)) expect(l.source).toMatch(/^https:\/\//);
  });

  it("lit les cases de la page", () => {
    expect(categorieCellule("{{yes-no|Visa on arrival}}")).toBe("arrivee");
    expect(categorieCellule("{{yes2|eVisa}}")).toBe("evisa");
    expect(categorieCellule("{{yes|Electronic Travel Authorization}}")).toBe("eta");
    expect(categorieCellule("{{yes|Free visa on arrival}}")).toBe("arrivee");
    expect(categorieCellule("???")).toBeNull();
    expect([...lirePage(PAGE).entries()]).toEqual([
      ["Angola", "libre"],
      ["Bahrain", "arrivee"],
      ["Seychelles", "eta"],
      ["Sahrawi Arab Democratic Republic", "inconnu"],
      ["People's Republic of China", "visa"],
    ]);
  });

  it("signale un changement de la page sans le reprendre", () => {
    const releve = RELEVE.filter(([code]) => ["AO", "BH"].includes(code));
    const page = lirePage(PAGE.replace("Visa not required", "Visa required"));
    expect(comparerPage(page, releve)).toEqual([{ pays: "Angola", avant: "libre", maintenant: "visa" }]);
    const r = rapportPasseport(lignes, null);
    expect(resumeChangements(r)).toContain("non lue");
    expect(resumeChangements({ ...r, page_lue: true, changements: [{ pays: "Tchad", avant: "evisa", maintenant: "libre" }] })).toBe("à relire sur Wikipédia : Tchad (evisa → libre)");
  });

  it("textes de la fiche : chiffres du rapport, même licence que Wikipédia", () => {
    const r = rapportPasseport(lignes, null);
    expect(Object.values(r.par_acces).reduce((a, b) => a + b, 0)).toBe(200);
    expect(Object.keys(ACCES)).toHaveLength(7);
    const c = champs(r);
    expect(c.licence_code).toBe("CC-BY-SA-4.0");
    for (const langue of ["fr", "en", "ar"] as const) expect(c.description[langue]).toContain(String(r.par_acces.libre));
    expect(enCsv(lignes).trim().split("\n")).toHaveLength(201);
  });
});
