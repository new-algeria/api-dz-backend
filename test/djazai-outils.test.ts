import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccesDonnees, DonneeDjazAI } from "../src/lib/djazai/acces.js";
import { chiffresSansSource, citerUneFois, demanderAuModele, donneesProches, nettoyerMarkdown, OUTILS_MAX, resumeCatalogue } from "../src/lib/djazai/conversation.js";
import { coutDe, lireReponse, type AppelerModele, type ReponseModele } from "../src/lib/djazai/fournisseur.js";
import { cleMemoire, encoreValable, estMemorisable, versionsDe } from "../src/lib/djazai/memoire.js";
import { codeDepuisTexte, decrireColonnes, executerOutil, executerRequete, extraitReadme, lireRequete, nombreDe, OUTILS, resultatBorne, TAILLE_MAX_RESULTAT } from "../src/lib/djazai/outils.js";
import type { Config } from "../src/config.js";

const lignes = [
  { id: "1", nom: "Lycée Ibn Khaldoun", cycle: "secondaire", wilaya_code: "31", eleves: 800 },
  { id: "2", nom: "École El Amel", cycle: "primaire", wilaya_code: "31", eleves: "300" },
  { id: "3", nom: "École Nour", cycle: "Primaire", wilaya_code: 16, eleves: null },
  { id: "4", nom: "Doublon", cycle: "primaire", wilaya_code: "31", eleves: 300, doublon_probable: "way/2" },
  { id: "5", nom: "Disparue", cycle: "primaire", wilaya_code: "31", eleves: 100, osm_absent_depuis: "2026-11-01" },
];
const requete = (a: Record<string, unknown>) => executerRequete(lignes, lireRequete(a));

describe("DjazAI : interroger un fichier", () => {
  it("filtre, compte et regroupe sans les doublons ni les lieux disparus", () => {
    expect(requete({ calcul: "compter" })).toMatchObject({ lignes_du_fichier: 3, valeur: 3 });
    expect(requete({ calcul: "compter", wilaya: "Oran" })).toMatchObject({ valeur: 2 });
    expect(requete({ calcul: "compter", wilaya: "16" })).toMatchObject({ valeur: 1 });
    expect(requete({ calcul: "compter", filtres: [{ colonne: "Cycle", operateur: "=", valeur: "PRIMAIRE" }] })).toMatchObject({ valeur: 2 });
    expect(requete({ calcul: "compter", grouper_par: "wilaya_code" })).toMatchObject({ nombre_de_groupes: 2, resultats: [{ wilaya_code: "31", valeur: 2 }, { valeur: 1 }] });
  });

  it("calcule sur les seules lignes qui ont une valeur", () => {
    expect(requete({ calcul: "somme", colonne: "eleves" })).toMatchObject({ valeur: 1100, lignes_avec_valeur: 2 });
    expect(requete({ calcul: "moyenne", colonne: "eleves" })).toMatchObject({ valeur: 550 });
    expect(requete({ calcul: "maximum", colonne: "eleves", filtres: [{ colonne: "eleves", operateur: "<", valeur: "500" }] })).toMatchObject({ valeur: 300 });
    expect(requete({ calcul: "somme", colonne: "eleves", wilaya: "Alger" })).toMatchObject({ valeur: null });
  });

  it("liste, trie et choisit les colonnes, 80 lignes au plus", () => {
    expect(requete({ calcul: "lister", colonnes: ["nom"], trier_par: "eleves", ordre: "decroissant", limite: 1 })).toMatchObject({ resultats: [{ nom: "Lycée Ibn Khaldoun" }] });
    const beaucoup = Array.from({ length: 100 }, (_, i) => ({ n: i }));
    const coupe = executerRequete(beaucoup, lireRequete({ calcul: "lister", limite: 500 }));
    expect((coupe.resultats as unknown[]).length).toBe(80);
    expect(coupe.lignes_non_montrees).toBe(20);
  });

  it("aide le modèle à se corriger", () => {
    expect(requete({ calcul: "compter", filtres: [{ colonne: "niveau", operateur: "=", valeur: "x" }] })).toMatchObject({ erreur: "Colonne inconnue : niveau", colonnes_disponibles: ["nom", "cycle", "wilaya_code", "eleves"] });
    expect(requete({ calcul: "somme" })).toHaveProperty("erreur");
    expect(requete({ calcul: "compter", wilaya: "Atlantide" })).toHaveProperty("erreur");
    expect(executerRequete([{ annee: 2020 }], lireRequete({ calcul: "compter", wilaya: "Oran" }))).toHaveProperty("erreur");
  });

  it("filtre une wilaya par son nom et compare des dates", () => {
    const table = [{ wilaya: "Oran", date: "2026-01-02" }, { wilaya: "وهران", date: "2026-03-01" }, { wilaya: "Alger", date: "2026-02-01" }];
    expect(executerRequete(table, lireRequete({ calcul: "compter", wilaya: "31" }))).toMatchObject({ valeur: 2 });
    expect(executerRequete(table, lireRequete({ calcul: "compter", filtres: [{ colonne: "date", operateur: ">=", valeur: "2026-02-01" }] }))).toMatchObject({ valeur: 2 });
  });

  it("décrit les colonnes : valeurs possibles, bornes, exemple", () => {
    const colonnes = decrireColonnes(lignes);
    expect(colonnes.find((c) => c.nom === "id")).toBeUndefined();
    expect(colonnes.find((c) => c.nom === "eleves")).toEqual({ nom: "eleves", minimum: 300, maximum: 800 });
    expect(decrireColonnes(Array.from({ length: 50 }, (_, i) => ({ cycle: i % 2 ? "a" : "b", nom: `n${i}` })))).toEqual([{ nom: "cycle", valeurs: ["b", "a"] }, { nom: "nom", exemple: "n0" }]);
  });

  it("une série de 45 ans à 6 colonnes arrive entière au modèle", () => {
    const serie = Array.from({ length: 45 }, (_, i) => ({ annee: 1981 + i, tmoy_moyenne_wilayas: 18.17, ecart_normale_moyen: -0.42, jours_40_cumules: 1143, wilayas_au_moins_un_jour_40: 37, tmax_record: i === 3 ? null : 48.59 }));
    const lu = JSON.parse(resultatBorne({ resultats: serie }));
    expect(lu.tronque).toBeUndefined();
    expect(lu.resultats).toHaveLength(46);
    expect(lu.resultats[0]).toContain("annee|tmoy_moyenne_wilayas|");
    expect([lu.resultats[4], lu.resultats[45]]).toEqual(["1984|18.17|-0.42|1143|37|", "2025|18.17|-0.42|1143|37|48.59"]);
  });

  it("lit les nombres et les wilayas, borne les résultats", () => {
    expect([nombreDe("1 234,5"), nombreDe("12"), nombreDe("abc"), nombreDe("")]).toEqual([1234.5, 12, null, null]);
    expect([codeDepuisTexte("Tizi Ouzou"), codeDepuisTexte("9"), codeDepuisTexte("Paris")]).toEqual(["15", "09", null]);
    const long = resultatBorne({ resultats: Array.from({ length: 20 }, () => ({ texte: "x".repeat(900) })) });
    expect(long.length).toBeLessThanOrEqual(TAILLE_MAX_RESULTAT);
    expect(JSON.parse(long)).toMatchObject({ tronque: true });
  });

  it("déclare des schémas stricts : tout est requis, rien de plus", () => {
    for (const outil of OUTILS) {
      const parametres = outil.parameters as { properties: object; required: string[]; additionalProperties: boolean };
      expect(parametres.required.sort()).toEqual(Object.keys(parametres.properties).sort());
      expect(parametres.additionalProperties).toBe(false);
    }
  });
});

const donnee = (slug: string, titre: string, reste: Partial<DonneeDjazAI> = {}): DonneeDjazAI => ({
  slug, titre: { fr: titre }, description: { fr: `Description de ${titre}` }, mots_cles: [], categorie_slug: null, licence_code: "ODbL-1.0", mis_a_jour_le: "2026-12-20",
  illustration_url: null, diffusion_restreinte: false, infos_source: null, source: { slug: "geoalgeria", nom: "GeoAlgeria" },
  version: { numero: "1", nb_lignes: 3, colonnes: [{ nom: "nom" }, { nom: "cycle" }] },
  ressources: [{ nom: slug, principal: true, fichiers: [{ format: "json" }] }], ...reste,
});
const catalogue = [
  donnee("ecoles", "Écoles d'Algérie", { infos_source: { couverture_pct: 39.9 } }),
  donnee("poste", "Bureaux de poste", { diffusion_restreinte: true }),
  donnee("temperatures-wilayas", "Températures et chaleur par wilaya", { infos_source: { premiere_annee_observee: 1981, derniere_annee_observee: 2025 } }),
];
const acces: AccesDonnees = {
  catalogue: async () => catalogue,
  licences: async () => new Map(),
  readme: async () => "# Titre\n\nMéthode : relevé.",
  lignes: async (slug, fichier) => ({ nom: fichier ?? slug, lignes }),
  chiffres: async () => { throw new Error("non utilisé"); },
};

describe("DjazAI : exécuter un outil", () => {
  const lancer = async (nom: string, a: unknown) => JSON.parse((await executerOutil(acces, nom, JSON.stringify(a))).texte);

  it("décrit une fiche avec sa couverture, et rien des lignes d'une donnée non redistribuable", async () => {
    expect(await lancer("lire_fiche", { slug: "ecoles", fichier: null })).toMatchObject({ couverture_pct_du_total_reel: 39.9, methode_et_limites: "Méthode : relevé.", nombre_de_lignes: 5 });
    const poste = await lancer("lire_fiche", { slug: "poste", fichier: null });
    expect(poste).not.toHaveProperty("colonnes");
    expect(poste.note).toContain("non redistribuables");
  });

  it("ne lève jamais : donnée, fichier ou outil inconnus, JSON abîmé, panne", async () => {
    expect(await lancer("lire_fiche", { slug: "inconnue", fichier: null })).toHaveProperty("erreur");
    expect(await lancer("interroger_fichier", { slug: "ecoles", fichier: "autre" })).toMatchObject({ fichiers: ["ecoles"] });
    expect(await lancer("supprimer_tout", {})).toHaveProperty("erreur");
    const silence = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(JSON.parse((await executerOutil(acces, "lire_fiche", "{abîmé")).texte)).toHaveProperty("erreur");
    expect(await lancer("chiffres_wilayas", { wilayas: [], slugs: [] })).toEqual({ erreur: "Lecture impossible pour le moment." });
    silence.mockRestore();
  });
});

describe("DjazAI : conversation avec le modèle", () => {
  const usage = { entree: 1000, cache: 0, sortie: 100 };
  const appel = (nom: string, a: unknown): ReponseModele => ({ texte: null, appels: [{ id: "c1", nom, arguments: JSON.stringify(a) }], elements: [{ type: "function_call", call_id: "c1", name: nom }], usage });
  const final = (corps: object): ReponseModele => ({ texte: JSON.stringify({ answer_markdown: "", cited_slugs: [], image_slugs: [], ...corps }), appels: [], elements: [], usage });

  it("exécute l'outil, renvoie son résultat au modèle, vérifie citations et images", async () => {
    const appeler = vi.fn<AppelerModele>()
      .mockResolvedValueOnce(appel("interroger_fichier", { slug: "ecoles", fichier: null, wilaya: "Oran", filtres: [], calcul: "compter" }))
      .mockResolvedValueOnce(final({ answer_markdown: "Il y en a **2** [[ecoles]] [[inventee]]. <b>Voir</b> https://pirate.test", cited_slugs: ["ecoles", "inventee"], image_slugs: ["ecoles", "inventee"] }));
    const couts: number[] = [];
    const resultat = await demanderAuModele(acces, appeler, { question: "Combien de lycées à Oran ?", historique: [], slugsPrecedents: [] }, (u) => couts.push(u.entree));
    expect(resultat).toMatchObject({ slugs: ["ecoles"], images: ["ecoles"], zone: "31", usage: { entree: 2000, sortie: 200 } });
    expect(resultat.markdown).not.toMatch(/<b>|pirate/);
    expect(couts).toEqual([1000, 1000]);
    const echange = appeler.mock.calls[1][0].echange;
    expect(echange.at(-1)).toMatchObject({ type: "function_call_output", call_id: "c1" });
    expect(JSON.parse(String(echange.at(-1)!.output))).toMatchObject({ valeur: 2 });
  });

  it("s'arrête à 3 outils et force une réponse", async () => {
    const appeler = vi.fn<AppelerModele>(async (demande) => (demande.sansOutil ? final({ answer_markdown: "Voilà." }) : appel("lire_fiche", { slug: "ecoles", fichier: null })));
    const resultat = await demanderAuModele(acces, appeler, { question: "?", historique: [], slugsPrecedents: [] });
    expect(appeler).toHaveBeenCalledTimes(OUTILS_MAX + 1);
    expect(resultat.outils).toHaveLength(OUTILS_MAX);
    // Rien de cité : les données lues par les outils servent de sources.
    expect(resultat.slugs).toEqual(["ecoles"]);
  });

  it("redemande une fois une réponse aux caractères abîmés", async () => {
    const appeler = vi.fn<AppelerModele>()
      .mockResolvedValueOnce(final({ answer_markdown: "En 2000 : 愚 ans" }))
      .mockResolvedValueOnce(final({ answer_markdown: "En 2000 : 9 ans" }));
    const resultat = await demanderAuModele(acces, appeler, { question: "?", historique: [], slugsPrecedents: [] });
    expect(resultat.markdown).toBe("En 2000 : 9 ans");
    expect(appeler.mock.calls[1][0].sansOutil).toBe(true);
  });

  it("repère un chiffre absent de ce qui a été lu et le fait corriger", async () => {
    expect(chiffresSansSource("1,24 million en 2022, soit 1 188 803 t et 26,7 °C", '{"a":1240230,"annee":2022,"t":1188803,"tmoy":26.66}')).toEqual([]);
    expect(chiffresSansSource("70,1 ans en 2000 et 2001", '{"annee":2000,"valeur":70.6}')).toEqual([70.1, 2001]);
    const appeler = vi.fn<AppelerModele>()
      .mockResolvedValueOnce(final({ answer_markdown: "Il y a 987 écoles." }))
      .mockResolvedValueOnce(final({ answer_markdown: "Je ne sais pas." }));
    const resultat = await demanderAuModele(acces, appeler, { question: "?", historique: [], slugsPrecedents: [] });
    expect(resultat.markdown).toBe("Je ne sais pas.");
    expect(String(appeler.mock.calls[1][0].echange.at(-1)!.content)).toContain("987");
  });

  it("montre des images quand plusieurs données sont présentées, et précise la langue", async () => {
    const appeler = vi.fn<AppelerModele>().mockResolvedValue(final({ answer_markdown: "أ [[ecoles]] ب [[temperatures-wilayas]]" }));
    const resultat = await demanderAuModele(acces, appeler, { question: "ما هي البيانات؟", historique: [], slugsPrecedents: [] });
    expect(resultat.images).toEqual(["ecoles", "temperatures-wilayas"]);
    expect(String(appeler.mock.calls[0][0].echange.at(-1)!.content)).toContain("Langue de ta réponse : arabe");
  });

  it("ne répète pas un lien en fin de phrase, mais garde celui qui fait partie de la phrase", () => {
    expect(citerUneFois("Un. [[a]] Deux. [[a]]\n| x | y. [[a]] |")).toBe("Un. [[a]] Deux.\n| x | y. |");
    expect(citerUneFois("Un. [[a]] Commence par [[a]] puis [[b]]")).toBe("Un. [[a]] Commence par [[a]] puis [[b]]");
  });

  it("garde les mises en garde du bas d'une fiche", () => {
    const extrait = extraitReadme(`# T\n${"Présentation. ".repeat(120)}\n### Fichiers\n- rien\n- La baisse de 2022 vient de la couverture.`);
    expect(extrait).toContain("La baisse de 2022");
    expect(extrait).not.toContain("- rien");
  });

  it("refuse une réponse illisible", async () => {
    await expect(demanderAuModele(acces, async () => ({ texte: "pas du JSON", appels: [], elements: [], usage }), { question: "?", historique: [], slugsPrecedents: [] })).rejects.toMatchObject({ code: "assistant_invalid_response" });
  });

  it("choisit les données proches d'une question ordinaire et résume le catalogue", () => {
    expect(donneesProches("Quelle est la température moyenne en été à Adrar ?", catalogue).map((d) => d.slug)).toEqual(["temperatures-wilayas"]);
    expect(donneesProches("bonjour", catalogue)).toEqual([]);
    const resume = resumeCatalogue(catalogue);
    expect(resume).toContain("ecoles | Écoles d'Algérie | GeoAlgeria, couvre 40 % du total réel");
    expect(resume).toContain("1981–2025");
    expect(resume).toContain("non redistribuables");
  });

  it("garde les comparaisons « < 5 » en nettoyant le HTML", () => expect(nettoyerMarkdown("si a < 5 et b > 3 <script>x</script>")).toBe("si a < 5 et b > 3 x"));
});

describe("DjazAI : coût et mémoire", () => {
  const prix = { DJAZAI_PRIX_ENTREE: 0.1, DJAZAI_PRIX_CACHE: 0.01, DJAZAI_PRIX_SORTIE: 0.5 } as Config;

  it("lit la réponse du fournisseur et calcule un coût majoré", () => {
    const lue = lireReponse({
      output: [{ type: "reasoning" }, { type: "function_call", call_id: "c", name: "lire_fiche", arguments: "{}" }, { type: "message", content: [{ type: "output_text", text: "a" }, { type: "output_text", text: "b" }] }],
      usage: { input_tokens: 10_000, input_tokens_details: { cached_tokens: 4000 }, output_tokens: 1000 },
    });
    expect(lue).toMatchObject({ texte: "ab", appels: [{ id: "c", nom: "lire_fiche" }], usage: { entree: 10_000, cache: 4000, sortie: 1000 } });
    expect(coutDe(lue.usage, prix)).toBeCloseTo((6000 * 0.125 + 4000 * 0.01 + 1000 * 0.5) / 1e6, 10);
    expect(lireReponse(null)).toMatchObject({ texte: null, appels: [] });
  });

  it("reconnaît une question déjà posée, écarte les informations personnelles", () => {
    expect(cleMemoire("Où sont les lycées ?", "fr", "m")).toBe(cleMemoire("ou sont les lycees", "fr", "m"));
    expect(cleMemoire("x", "fr", "m")).not.toBe(cleMemoire("x", "fr", "autre"));
    expect(estMemorisable("Où sont les lycées d'Oran ?")).toBe(true);
    expect(estMemorisable("mon email est a@b.dz")).toBe(false);
    expect(estMemorisable("appelle le 0550 12 34 56")).toBe(false);
  });

  it("périme une réponse dès qu'une donnée citée change ou disparaît", () => {
    const versions = versionsDe(["ecoles"], catalogue);
    expect(encoreValable(versions, catalogue)).toBe(true);
    expect(encoreValable(versions, [donnee("ecoles", "Écoles", { mis_a_jour_le: "2026-12-27" })])).toBe(false);
    expect(encoreValable(versions, [])).toBe(false);
  });
});

afterEach(() => vi.restoreAllMocks());
