import { describe, expect, it } from "vitest";
import { analyserRecherche, correspond, distance, indexerDonnee, motApproche, normaliserTexte, pertinence, prononciation, racine } from "../src/lib/moteur-recherche.js";

const donnee = (titre: Record<string, string>, description = "", mots_cles: string[] = []) => ({
  index: indexerDonnee([...Object.values(titre), description, ...mots_cles]),
  titre: indexerDonnee(Object.values(titre)),
});

const pharmacies = donnee(
  { fr: "Pharmacies d'Algérie", en: "Algeria pharmacies (officines)", ar: "صيدليات الجزائر" },
  "Officines géolocalisées d'OpenStreetMap."
);
const electricite = donnee({ fr: "Production et consommation d'électricité en Algérie", en: "Electricity in Algeria", ar: "الكهرباء في الجزائر" });
const sante = donnee({ fr: "Établissements de santé publique d'Algérie", en: "Public health facilities", ar: "مؤسسات الصحة العمومية" });
const incendies = donnee({ fr: "Points chauds et feux potentiels en Algérie", en: "Wildfire hotspots" });
const ports = donnee({ fr: "Ports et marinas d'Algérie", en: "Ports and marinas" });
const culture = donnee({ fr: "Patrimoine culturel" }, "Lien vers le portail du ministère.");
const universites = donnee({ fr: "Établissements d'enseignement supérieur", ar: "الجامعات" });

const trouve = (terme: string, d: { index: string[] }) => correspond(analyserRecherche(terme), d.index);

describe("moteur de recherche : accents et formes des mots", () => {
  it("ignore accents, casse et signes arabes", () => {
    expect(normaliserTexte("Électricité ÉCOLE")).toBe("electricite ecole");
    expect(normaliserTexte("صَيْدَلِيَّة")).toBe("صيدليه");
    expect(trouve("electricite", electricite)).toBe(true);
    expect(trouve("ÉLECTRICITÉ", electricite)).toBe(true);
  });

  it("rapproche pluriels et formes françaises, anglaises et arabes", () => {
    expect(racine("pharmacies")).toBe(racine("pharmacy"));
    expect(racine("hopitaux")).toBe("hopital");
    expect(racine(normaliserTexte("صيدلية"))).toBe(racine(normaliserTexte("الصيدليات")).slice(0, racine(normaliserTexte("صيدلية")).length));
    expect(trouve("pharmacy", pharmacies)).toBe(true);
    expect(trouve("صيدلية", pharmacies)).toBe(true);
    expect(trouve("pharma", pharmacies)).toBe(true);
  });

  it("ignore les liaisons et le nom du pays", () => {
    expect(analyserRecherche("les pharmacies de l'Algérie").mots).toHaveLength(1);
    expect(analyserRecherche("algérie").mots).toEqual([]);
    expect(analyserRecherche("الجزائر").mots).toEqual([]);
  });

  it("exige chaque mot cherché", () => {
    expect(trouve("pharmacies electricite", pharmacies)).toBe(false);
  });
});

describe("moteur de recherche : wilayas", () => {
  it("reconnaît une wilaya et la retire des mots", () => {
    const analyse = analyserRecherche("pharmacies oran");
    expect(analyse.wilaya?.code).toBe("31");
    expect(analyse.mots).toHaveLength(1);
    expect(correspond(analyse, pharmacies.index)).toBe(true);
  });

  it("reconnaît les noms composés, sans accents, et les écritures courantes", () => {
    expect(analyserRecherche("écoles de bejaia").wilaya?.code).toBe("06");
    expect(analyserRecherche("Tizi-Ouzou mosquées").wilaya?.code).toBe("15");
    expect(analyserRecherche("mosquee sidi bel abbes").wilaya?.code).toBe("22");
    expect(analyserRecherche("msila").wilaya?.code).toBe("28");
    expect(analyserRecherche("مدارس وهران").wilaya?.code).toBe("31");
  });

  it("ne confond pas Alger et l'Algérie", () => {
    expect(analyserRecherche("pharmacies algerie").wilaya).toBeNull();
    expect(analyserRecherche("صيدليات الجزائر").wilaya).toBeNull();
    expect(analyserRecherche("pharmacies alger").wilaya?.code).toBe("16");
    expect(analyserRecherche("مدارس الجزائر العاصمة").wilaya?.code).toBe("16");
  });

  it("une wilaya seule ne filtre pas le texte", () => {
    const analyse = analyserRecherche("Béjaïa");
    expect(analyse.wilaya?.nom.fr).toBe("Béjaïa");
    expect(analyse.mots).toEqual([]);
  });
});

describe("moteur de recherche : synonymes", () => {
  it("trouve une donnée par un synonyme, dans les trois langues", () => {
    expect(trouve("hôpital", sante)).toBe(true);
    expect(trouve("hospital", sante)).toBe(true);
    expect(trouve("مستشفى", sante)).toBe(true);
    expect(trouve("incendie", incendies)).toBe(true);
    expect(trouve("حرائق", incendies)).toBe(true);
    expect(trouve("energy", electricite)).toBe(true);
  });

  it("un synonyme est cherché en mot entier, le mot tapé en début de mot", () => {
    expect(trouve("marina", ports)).toBe(true);
    expect(trouve("marina", culture)).toBe(false);
    expect(trouve("port", culture)).toBe(true);
  });

  it("ne confond pas mosquée et université en arabe", () => {
    expect(trouve("mosquée", universites)).toBe(false);
  });

  it("classe d'abord les titres qui contiennent le mot tapé", () => {
    const analyse = analyserRecherche("hôpital");
    expect(pertinence(analyse, sante.titre)).toBe(2);
    expect(pertinence(analyserRecherche("pharmacies"), pharmacies.titre)).toBe(0);
    expect(pertinence(analyserRecherche("pharma"), pharmacies.titre)).toBe(1);
    expect(pertinence(analyserRecherche("hôpital"), incendies.titre)).toBe(3);
  });

  it("tolère les fautes de frappe", () => {
    expect(trouve("farmacie", pharmacies)).toBe(true);
    expect(trouve("electrisite", electricite)).toBe(true);
    expect(trouve("electricty", electricite)).toBe(true);
    expect(trouve("hopitl", sante)).toBe(true);
    expect(trouve("medicamant", pharmacies)).toBe(true);
    expect(trouve("صيدليه", pharmacies)).toBe(true);
    expect(trouve("farmacie oran", pharmacies)).toBe(true);
  });

  it("reste prudent avec les mots courts et les mots sans rapport", () => {
    expect(trouve("zzzz", pharmacies)).toBe(false);
    expect(trouve("farm", electricite)).toBe(false);
    expect(trouve("pot", ports)).toBe(false);
    expect(trouve("farmacie", electricite)).toBe(false);
    expect(motApproche("ecolle", "economi")).toBe(false);
  });

  it("classe les résultats approchés après les autres", () => {
    expect(pertinence(analyserRecherche("farmacie"), pharmacies.titre)).toBeGreaterThan(1);
    expect(pertinence(analyserRecherche("electrisite"), electricite.titre)).toBeGreaterThan(1);
  });

  it("prononciation et distance", () => {
    expect(prononciation("pharmac")).toBe(prononciation("farmac"));
    expect(prononciation("quai")).toBe("kai");
    expect(distance("electrisit", "electricit", 2)).toBe(1);
    expect(distance("abcd", "abdc", 1)).toBe(1);
    expect(distance("abc", "xyzuvw", 2)).toBe(3);
  });

  it("les mots d'une question ne comptent pas (« combien d'écoles à Sétif ? »)", () => {
    for (const question of ["combien d'écoles à Sétif ?", "how many schools in Sétif", "كم عدد المدارس في سطيف"]) {
      const lue = analyserRecherche(question);
      expect(lue.mots, question).toHaveLength(1);
      expect(lue.wilaya?.code, question).toBe("19");
    }
  });
});
