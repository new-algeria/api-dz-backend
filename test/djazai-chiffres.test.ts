import { describe, expect, it, vi } from "vitest";
import type { DonneeDjazAI } from "../src/lib/djazai/acces.js";
import { comprendre, extraireWilayas, repondreSansModele, THEMES } from "../src/lib/djazai/chiffres.js";
import { langueDe } from "../src/lib/djazai/langue.js";
import { CODES_WILAYAS, type ChiffresWilayas } from "../src/lib/wilayas.js";

const donnee = (slug: string, reste: Partial<DonneeDjazAI> = {}): DonneeDjazAI => ({
  slug,
  titre: { fr: slug, en: slug, ar: slug },
  description: null,
  mots_cles: [],
  categorie_slug: null,
  licence_code: null,
  mis_a_jour_le: "2026-12-20T00:00:00Z",
  illustration_url: null,
  diffusion_restreinte: false,
  infos_source: null,
  source: { slug: "geoalgeria", nom: "GeoAlgeria" },
  version: null,
  ressources: [],
  ...reste,
});

const catalogue = [
  donnee("pharmacies", { infos_source: { couverture_pct: 34.6 } }),
  donnee("mosquees", { infos_source: { couverture_pct: 112.5 } }),
  donnee("gas-stations", { source: { slug: "openstreetmap", nom: "OpenStreetMap" } }),
  donnee("divisions-administratives"),
  donnee("population-wilayas"),
];

const comptes = { "16": 300, "31": 200, "25": 100, "09": 50, "19": 40, "06": 1 };
const compte = (slug: string) => ({ slug, titre: {}, categorie_slug: null, source: null, fichier: slug, total: 1000, sans_wilaya: 0, comptes });
const chiffres: ChiffresWilayas = {
  genere_le: "",
  complet: true,
  population_source: { slug: "population-wilayas", annee: 2025 },
  wilayas: CODES_WILAYAS.map((code) => ({ code, nom: { fr: `W${code}`, ar: null }, population: { valeur: code === "31" ? 2_009_415 : 100_000 + Number(code), annee: 2025 } })),
  donnees: [compte("pharmacies"), compte("mosquees"), compte("gas-stations"), compte("divisions-administratives")],
};
const lire = { catalogue: async () => catalogue, chiffres: async () => chiffres };
const poser = (question: string, precedente?: string) => repondreSansModele(question, precedente, lire);

const resume = (question: string, precedente?: string) => {
  const intention = comprendre(question, precedente);
  return intention && [intention.type, intention.theme?.slug ?? null, intention.wilayas.map((wilaya) => wilaya.code)];
};

describe("DjazAI sans modèle : comprendre la question", () => {
  it.each([
    ["Combien de pharmacies à Oran ?", ["nombre", "pharmacies", ["31"]]],
    ["farmacie oran", ["nombre", "pharmacies", ["31"]]],
    ["Combien d'écoles y a-t-il à Sétif", ["nombre", "ecoles", ["19"]]],
    ["ch7al men pharmacie fi wahran", ["nombre", "pharmacies", ["31"]]],
    ["كم عدد الصيدليات في وهران؟", ["nombre", "pharmacies", ["31"]]],
    ["شحال من صيدلية بوهران", ["nombre", "pharmacies", ["31"]]],
    ["how many mosques are there in Algiers?", ["nombre", "mosquees", ["16"]]],
    ["compare les pharmacies entre Oran et Constantine", ["nombre", "pharmacies", ["31", "25"]]],
    ["combien de stations service à Bordj Bou Arreridj", ["nombre", "gas-stations", ["34"]]],
    ["population de Béjaïa", ["population", null, ["06"]]],
    ["كم عدد سكان الجزائر العاصمة", ["population", null, ["16"]]],
    ["كم عدد سكان الجزائر", ["population", null, []]],
    ["combien d'habitants en Algérie ?", ["population", null, []]],
    ["quelle wilaya a le plus de mosquées ?", ["classement", "mosquees", []]],
    ["quelle est la wilaya la plus peuplée ?", ["classement", null, []]],
    ["combien de wilayas en Algérie ?", ["nb_wilayas", null, []]],
    ["combien de jeux de données ?", ["nb_donnees", null, []]],
    ["donne la liste de tous les datasets", ["liste_donnees", null, []]],
  ])("%s", (question, attendu) => expect(resume(question)).toEqual(attendu));

  it.each([
    "combien de pharmacies de garde à Oran",
    "combien de pharmacies dans la ville d'Oran",
    "combien d'hôpitaux à Alger",
    "combien de lycées à Oran",
    "quelle wilaya a le moins de mosquées",
    "pharmacies par habitant à Oran",
    "il n'y a pas de pharmacie à Oran ?",
    "évolution de la population d'Oran depuis 2015",
    "donne toutes les données sur les écoles",
    "Quels jeux de données parlent des wilayas ?",
    "Oran",
    "bonjour",
  ])("laisse au modèle : %s", (question) => expect(resume(question)).toBeNull());

  it("comprend une question de suite", () => {
    const avant = "combien de pharmacies à Oran ?";
    expect(resume("et à Constantine ?", avant)).toEqual(["nombre", "pharmacies", ["25"]]);
    expect(resume("et les mosquées ?", avant)).toEqual(["nombre", "mosquees", ["31"]]);
    expect(resume("et la population ?", avant)).toEqual(["population", null, ["31"]]);
    expect(resume("et à Constantine ?", "parle-moi du climat")).toBeNull();
    expect(resume("et à Constantine ?")).toBeNull();
  });

  it("extrait plusieurs wilayas et distingue Alger du pays", () => {
    expect(extraireWilayas("Oran, Tizi Ouzou et Sidi Bel Abbès").wilayas.map((w) => w.code)).toEqual(["31", "15", "22"]);
    expect(extraireWilayas("سكان الجزائر").wilayas).toEqual([]);
    expect(extraireWilayas("سكان الجزائر العاصمة").wilayas.map((w) => w.code)).toEqual(["16"]);
  });

  it("reconnaît la langue", () => {
    expect(langueDe("كم عدد المدارس")).toBe("ar");
    expect(langueDe("how many schools in Oran")).toBe("en");
    expect(langueDe("combien d'écoles à Oran")).toBe("fr");
    expect(langueDe("ch7al men pharmacie fi wahran")).toBe("fr");
  });
});

describe("DjazAI sans modèle : répondre", () => {
  it("annonce un recensement partiel, sans rang", async () => {
    const reponse = (await poser("Combien de pharmacies à Oran ?"))!;
    expect(reponse.markdown).toContain("wilaya d'**Oran**");
    expect(reponse.markdown).toContain("**200 pharmacies**");
    expect(reponse.markdown).toContain("environ 35 %");
    expect(reponse.markdown).not.toMatch(/2e wilaya/);
    expect(reponse).toMatchObject({ slugs: ["pharmacies"], images: ["pharmacies"], zone: "31" });
  });

  it("donne le rang d'une wilaya bien placée, jamais celui des autres", async () => {
    expect((await poser("combien de mosquées à Oran"))!.markdown).toContain("2e wilaya sur 69");
    const derniere = { ...chiffres, donnees: [{ ...compte("mosquees"), comptes: Object.fromEntries(CODES_WILAYAS.map((code) => [code, Number(code)])) }] };
    const reponse = await repondreSansModele("combien de mosquées à Adrar", undefined, { ...lire, chiffres: async () => derniere });
    expect(reponse!.markdown).not.toMatch(/wilaya sur 69/);
  });

  it("dit « estimé » pour OpenStreetMap et compare en tableau", async () => {
    const reponse = (await poser("compare les stations service entre Oran et Alger"))!;
    expect(reponse.markdown).toContain("| Oran | **200** |");
    expect(reponse.markdown).toContain("OpenStreetMap");
    expect(reponse.zone).toBeNull();
  });

  it("arrondit la population et nomme la source", async () => {
    const reponse = (await poser("population d'Oran"))!;
    expect(reponse.markdown.replace(/\s/g, " ")).toContain("2 009 000 habitants");
    expect(reponse.markdown).toContain("WorldPop pour 2025");
  });

  it("répond en arabe et en anglais", async () => {
    expect((await poser("كم عدد الصيدليات في وهران؟"))!.markdown).toContain("في ولاية **وهران**");
    expect((await poser("how many mosques are there in Algiers?"))!.markdown).toContain("**Algiers**");
  });

  it("ne lit rien quand la question n'est pas comprise, et passe la main si la donnée manque", async () => {
    const lecture = { catalogue: vi.fn(lire.catalogue), chiffres: vi.fn(lire.chiffres) };
    expect(await repondreSansModele("parle-moi du climat", undefined, lecture)).toBeNull();
    expect(lecture.catalogue).not.toHaveBeenCalled();
    expect(await poser("combien de plages à Oran")).toBeNull();
  });

  it("chaque thème a son unité dans les trois langues", () => {
    for (const theme of THEMES) expect([theme.unite.fr, theme.unite.en, theme.unite.ar].every(Boolean)).toBe(true);
  });
});

describe("depuis la fiche d'une donnée", () => {
  const type = (question: string, fiche?: string, precedente?: string) => {
    const lue = comprendre(question, precedente, fiche);
    return lue && [lue.type, lue.theme?.slug ?? null, ...lue.wilayas.map((wilaya) => wilaya.code)];
  };

  it("une question sans sujet porte sur la donnée affichée", () => {
    for (const question of ["Combien à Oran ?", "Combien y en a-t-il à Oran ?", "How many in Oran?", "How many are there in Oran?", "كم يوجد في وهران؟", "Combien d'entrées à Oran ?"]) {
      expect(type(question, "pharmacies"), question).toEqual(["nombre", "pharmacies", "31"]);
      expect(type(question), question).toBeNull();
    }
    for (const question of ["Quelle wilaya en compte le plus ?", "Which wilaya has the most?", "أي ولاية فيها أكثر عدد؟"]) {
      expect(type(question, "mosquees"), question).toEqual(["classement", "mosquees"]);
    }
  });

  it("les questions prêtes de la fiche (textes `fiche.djazai.questions` du site) sont toutes calculées sans IA", () => {
    for (const { slug } of THEMES) {
      for (const question of ["Combien à Oran ?", "How many in Oran?", "كم يوجد في وهران؟"]) expect(type(question, slug), `${slug} ${question}`).toEqual(["nombre", slug, "31"]);
      for (const question of ["Quelle wilaya en compte le plus ?", "Which wilaya has the most?", "أي ولاية فيها أكثر عدد؟"]) expect(type(question, slug), `${slug} ${question}`).toEqual(["classement", slug]);
    }
  });

  it("le sujet nommé, la population et le nombre de wilayas l'emportent", () => {
    expect(type("Combien de mosquées à Oran ?", "pharmacies")).toEqual(["nombre", "mosquees", "31"]);
    expect(type("population d'Oran", "pharmacies")).toEqual(["population", null, "31"]);
    expect(type("combien de wilayas ?", "pharmacies")).toEqual(["nb_wilayas", null]);
  });

  it("une relance suit la question d'avant, et une donnée sans décompte n'invente rien", () => {
    expect(type("et à Sétif ?", "pharmacies", "population d'Oran")).toEqual(["population", null, "19"]);
    expect(type("et à Sétif ?", "pharmacies", "Combien à Oran ?")).toEqual(["nombre", "pharmacies", "19"]);
    expect(type("Combien à Oran ?", "temperatures-wilayas")).toBeNull();
    expect(type("Résume-moi cette donnée", "pharmacies")).toBeNull();
  });
});

describe("langue de quelques mots de recherche", () => {
  it("suit la page quand rien ne tranche, la question sinon", () => {
    expect(["fr", "en", "ar"].map((page) => langueDe("pharmacies oran", page as "fr"))).toEqual(["fr", "en", "ar"]);
    expect(langueDe("how many pharmacies in Oran", "fr")).toBe("en");
    expect(langueDe("صيدليات وهران", "fr")).toBe("ar");
    expect(langueDe("pharmacies oran")).toBe("fr");
  });
});
