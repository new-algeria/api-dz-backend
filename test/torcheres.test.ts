import { describe, expect, it } from "vitest";
import { champs, controler, FICHIERS, type RapportTorcheres } from "../scripts/torcheres/contenu.js";

// Extrait du vrai rapport (classeurs 2012–2025 de la Banque mondiale, décembre 2026).
const rapport: RapportTorcheres = {
  url_classeur_sites: "https://thedocs.worldbank.org/…/Flare-Volume-Estimates-by-individual-Flare-Location-2012-2025.xlsx",
  url_classeur_pays: "https://thedocs.worldbank.org/…/Flare-volume-and-intensity-estimates-2012-2025.xlsx",
  torcheres_sans_wilaya: 0,
  premiere_annee: 2012,
  derniere_annee: 2025,
  volume_derniere_annee_mds_m3: 8.943,
  volume_premiere_annee_mds_m3: 9.894,
  annee_pic: 2014,
  volume_pic_mds_m3: 12.033,
  intensite_derniere_annee: 21.4,
  intensite_premiere_annee: 17.7,
  part_monde_derniere_annee_pct: 5.37,
  torcheres_actives_derniere_annee: 388,
  torcheres_actives_premiere_annee: 224,
  nb_torcheres: 495,
  part_usines_gnl_pct: 4.4,
  wilayas_en_tete: [
    { wilaya: "Ouargla", volume_millions_m3: 3751.24, part_pct: 42.1 },
    { wilaya: "Illizi", volume_millions_m3: 3233.4, part_pct: 36.3 },
  ],
  nb_wilayas: 16,
  champs_en_tete: [{ champ: "Hassi Messaoud", operateur: "Sonatrach", wilaya: "Ouargla", volume_millions_m3: 1155.09 }],
  nb_lignes: { torcheres: 495 },
};

describe("torchères de gaz", () => {
  const fiche = champs(rapport);
  it("cite les vrais chiffres", () => {
    expect(fiche.readme).toContain("**8,9 milliards de m³ de gaz en 2025**");
    expect(fiche.readme).toContain("contre 12 milliards de m³ en 2014, année la plus haute de la série (-25,7 %)");
    expect(fiche.readme).toContain("5,4 % du gaz brûlé à la torche dans le monde");
    expect(fiche.readme).toContain("**21,4 m³ par baril en 2025**");
    expect(fiche.readme).toContain("dont **388 détectées en 2025**, dans 16 wilayas");
    expect(fiche.readme).toContain("Ouargla et Illizi concentrent 78,4 %");
    expect(fiche.readme).toContain("- Hassi Messaoud (Ouargla, Sonatrach) : 1 155 millions de m³");
    expect(fiche.readme).not.toMatch(/\n\n\n/);
  });
  it("donne les précautions, la source et la licence", () => {
    expect(fiche.readme).toContain("**estimations satellite**");
    expect(fiche.readme).toContain("n'est pas forcément éteinte");
    expect(fiche.readme).toContain("CC BY 4.0");
    expect(fiche.readme).toContain("GeoAlgeria");
    expect(fiche).toMatchObject({ source_slug: "banque-mondiale", licence_code: "CC-BY-4.0", categorie_slug: "energie" });
    expect(fiche.infos_source).toMatchObject({ nb_enregistrements: 388, nb_torcheres: 495, premiere_annee_observee: 2012 });
  });
  it("contrôle les chiffres avant de publier", () => {
    expect(() => controler(rapport)).not.toThrow();
    expect(() => controler({ ...rapport, volume_derniere_annee_mds_m3: 0.9 })).toThrow();
    expect(() => controler({ ...rapport, torcheres_sans_wilaya: 40 })).toThrow();
    expect(() => controler({ ...rapport, nb_torcheres: 50 })).toThrow();
  });
  it("publie la carte des torchères comme fichier principal", () => {
    const principaux = FICHIERS.filter((f) => "principal" in f);
    expect(principaux.map((f) => [f.nom, f.formats])).toEqual([["torcheres", ["geojson"]]]);
  });
});
