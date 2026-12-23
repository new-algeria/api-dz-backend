import { describe, expect, it } from "vitest";
import { enLignes } from "../src/lib/djazai/image-reponse.js";
import { contenuCarte, texteSimple } from "../src/lib/djazai/partage.js";

describe("contenu de l'image d'une réponse", () => {
  it("met le chiffre clé en grand et garde toujours la réserve à part", () => {
    expect(contenuCarte("Dans la wilaya d'**Oran**, data-dz recense **137 pharmacies**.\n\n⚠️ Recensement partiel : environ 35 % du total.")).toEqual({
      vedette: "137 pharmacies",
      lignes: ["Dans la wilaya d'Oran, data-dz recense 137 pharmacies."],
      reserve: "Recensement partiel : environ 35 % du total.",
    });
    expect(contenuCarte("في ولاية **وهران**، **137 صيدلية**.\n\n⚠️ إحصاء جزئي: 35%.")).toMatchObject({ vedette: "137 صيدلية", reserve: "إحصاء جزئي: 35%." });
  });

  it("nomme la première d'un classement, et ne choisit pas entre plusieurs chiffres", () => {
    expect(contenuCarte("**Alger** arrive en tête :\n\n1. Alger : **300** écoles\n2. Oran : **200** écoles").vedette).toBe("Alger");
    expect(contenuCarte("**12 écoles** à Oran et **15 écoles** à Alger.").vedette).toBeNull();
    // Une année n'est pas le chiffre de la réponse.
    expect(contenuCarte("En **2024**, **In Salah** a eu **140 jours** très chauds.").vedette).toBe("140 jours");
    expect(contenuCarte("- **Oran** : 12\n- **Alger** : 15").vedette).toBeNull();
  });

  it("lit les tableaux sans leur en-tête, et retire les citations de fin de phrase", () => {
    expect(texteSimple("| Wilaya | Nombre |\n|---|---:|\n| Oran | **200** |\n| Alger | **300** |")).toBe("• Oran : 200\n• Alger : 300");
    expect(texteSimple("La wilaya la plus chaude est In Salah [Températures](https://data-dz.com/datasets/temperatures-wilayas).")).toBe("La wilaya la plus chaude est In Salah.");
    expect(texteSimple("- [Écoles](https://data-dz.com/datasets/ecoles)")).toBe("• Écoles");
  });

  it("coupe en lignes, avec « … » quand il en reste", () => {
    const mesurer = (texte: string) => texte.length;
    expect(enLignes("un deux trois quatre", 10, 5, mesurer)).toEqual(["un deux", "trois", "quatre"]);
    expect(enLignes("un deux trois quatre", 10, 2, mesurer)).toEqual(["un deux", "trois…"]);
    expect(enLignes("anticonstitutionnellement", 5, 2, mesurer)).toEqual(["anticonstitutionnellement"]);
  });
});
