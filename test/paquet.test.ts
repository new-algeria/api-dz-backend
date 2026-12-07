import { crc32, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { cheminFichier, creerDatapackage, creerLicence, creerReadme, mentionsObligatoires, tailleTotale, type DescriptionPaquet } from "../src/lib/paquet.js";
import { creerZip } from "../src/lib/zip.js";

/** Lecture minimale d'un zip (répertoire central) pour vérifier ce que `creerZip` écrit. */
function lireZip(archive: Uint8Array): Map<string, string> {
  const vue = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const fin = archive.length - 22;
  expect(vue.getUint32(fin, true)).toBe(0x06054b50);
  const nombre = vue.getUint16(fin + 10, true);
  let position = vue.getUint32(fin + 16, true);
  const fichiers = new Map<string, string>();
  for (let i = 0; i < nombre; i += 1) {
    expect(vue.getUint32(position, true)).toBe(0x02014b50);
    const methode = vue.getUint16(position + 10, true);
    const somme = vue.getUint32(position + 16, true);
    const tailleCompressee = vue.getUint32(position + 20, true);
    const longueurNom = vue.getUint16(position + 28, true);
    const decalage = vue.getUint32(position + 42, true);
    const nom = new TextDecoder().decode(archive.subarray(position + 46, position + 46 + longueurNom));
    const debut = decalage + 30 + vue.getUint16(decalage + 26, true) + vue.getUint16(decalage + 28, true);
    const donnees = archive.subarray(debut, debut + tailleCompressee);
    const brut = methode === 8 ? inflateRawSync(donnees) : donnees;
    expect(crc32(brut) >>> 0).toBe(somme);
    fichiers.set(nom, new TextDecoder().decode(brut));
    position += 46 + longueurNom;
  }
  return fichiers;
}

const description: DescriptionPaquet = {
  slug: "sante",
  titre: { fr: "Établissements de santé", en: "Health facilities" },
  description: { fr: "Hôpitaux et cliniques d'Algérie." },
  readme: "# Établissements de santé\n\nDonnées vérifiées par GeoAlgeria.",
  source: { slug: "geoalgeria", nom: "GeoAlgeria", url: "https://geoalgeria.com" },
  urlSource: "https://geoalgeria.com/sante",
  licence: { code: "ODbL-1.0", nom: "Open Database License", url: "https://opendatacommons.org/licenses/odbl/1-0/" },
  licenceDetails: null,
  motsCles: ["santé", "hôpitaux"],
  version: { numero: 3, publie_le: "2026-12-01T10:00:00Z", colonnes: [{ nom: "nom", type: "string" }, { nom: "lits", type: "integer" }] },
  fichiers: [
    { nom: "sante", format: "geojson", taille: 1000, principal: true, source: null, licence_code: null },
    { nom: "sante", format: "json", taille: 800, principal: true, source: null, licence_code: null },
    { nom: "hospitals-osm", format: "geojson", taille: 500, principal: false, source: { slug: "openstreetmap", nom: "OpenStreetMap" }, licence_code: "ODbL-1.0" },
  ],
  urlSite: "https://data-dz.com/datasets/sante",
  urlApi: "https://api.data-dz.com/v1/datasets/sante",
};
const date = new Date("2026-12-07T12:00:00Z");

describe("creerZip", () => {
  it("écrit une archive relisible, compressée ou stockée, avec des noms UTF-8", () => {
    const gros = "wilaya;valeur\n".repeat(2000);
    const archive = creerZip(
      [
        { chemin: "a/README.md", contenu: "# Données\nÉtablissements" },
        { chemin: "a/data/table.csv", contenu: gros },
        { chemin: "a/data/aléatoire.bin", contenu: new Uint8Array([1, 2, 3]) },
      ],
      date
    );
    const fichiers = lireZip(archive);
    expect([...fichiers.keys()]).toEqual(["a/README.md", "a/data/table.csv", "a/data/aléatoire.bin"]);
    expect(fichiers.get("a/data/table.csv")).toBe(gros);
    expect(fichiers.get("a/README.md")).toContain("Établissements");
    expect(archive.length).toBeLessThan(gros.length / 10);
  });

  it("refuse les chemins dangereux ou en double", () => {
    expect(() => creerZip([{ chemin: "../x", contenu: "" }])).toThrow();
    expect(() => creerZip([{ chemin: "/x", contenu: "" }])).toThrow();
    expect(() => creerZip([{ chemin: "x", contenu: "" }, { chemin: "x", contenu: "" }])).toThrow();
  });

  it("produit une archive vide valide", () => {
    expect(lireZip(creerZip([])).size).toBe(0);
  });
});

describe("paquet", () => {
  it("range les fichiers dans data/ avec des noms sûrs", () => {
    expect(cheminFichier({ nom: "hospitals-osm", format: "geojson" })).toBe("data/hospitals-osm.geojson");
    expect(cheminFichier({ nom: "../été 2024", format: "CSV" })).toBe("data/ete_2024.csv");
  });

  it("README : titre, liens, fichiers, attribution GeoAlgeria et OpenStreetMap, readme de la fiche", () => {
    const readme = creerReadme(description, date);
    expect(readme).toMatch(/^# Établissements de santé/);
    expect(readme).toContain("*Health facilities*");
    expect(readme).toContain("https://data-dz.com/datasets/sante");
    expect(readme).toContain("`data/sante.geojson` (principal)");
    expect(readme).toContain("Données : GeoAlgeria par Yasser's studio");
    expect(readme).toContain("© contributeurs OpenStreetMap");
    expect(readme).toContain("Données vérifiées par GeoAlgeria.");
    // Le titre du readme de la fiche n'est pas répété.
    expect(readme.match(/# Établissements de santé/g)).toHaveLength(1);
  });

  it("LICENCE : licence de la donnée et fichiers d'une autre source", () => {
    const licence = creerLicence(description);
    expect(licence).toContain("Open Database License (ODbL-1.0)");
    expect(licence).toContain("data/hospitals-osm.geojson : OpenStreetMap, ODbL-1.0");
  });

  it("mentions : seulement celles des sources présentes", () => {
    expect(mentionsObligatoires({ ...description, source: { slug: "fao", nom: "FAO" }, fichiers: [] })).toEqual([]);
  });

  it("datapackage.json au format Frictionless", () => {
    const paquet = creerDatapackage(description, date) as { name: string; licenses: unknown[]; resources: Record<string, unknown>[] };
    expect(paquet.name).toBe("sante");
    expect(paquet.licenses).toEqual([{ name: "ODbL-1.0", title: "Open Database License", path: "https://opendatacommons.org/licenses/odbl/1-0/" }]);
    expect(paquet.resources.map((ressource) => ressource.name)).toEqual(["sante-geojson", "sante-json", "hospitals-osm-geojson"]);
    expect(paquet.resources[1].schema).toEqual({ fields: [{ name: "nom", type: "string" }, { name: "lits", type: "integer" }] });
    expect(paquet.resources[0].schema).toBeUndefined();
    expect(paquet.resources[2]).toMatchObject({ mediatype: "application/geo+json", bytes: 500, sources: [{ title: "OpenStreetMap" }] });
  });

  it("taille totale inconnue dès qu'un fichier n'a pas de taille", () => {
    expect(tailleTotale([{ taille: 1 }, { taille: 2 }])).toBe(3);
    expect(tailleTotale([{ taille: 1 }, { taille: null }])).toBeNull();
  });
});
