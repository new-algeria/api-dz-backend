/**
 * Antennes mobiles en Algérie d'après OpenCelliD (CC BY-SA 4.0) : fichier des cellules du pays (MCC 603), rattachées
 * aux 69 wilayas, décomptées par opérateur et par génération.
 *
 * Le téléchargement demande un jeton OpenCelliD gratuit (compte sur opencellid.org), lu dans OPENCELLID_TOKEN
 * (secret GitHub, jamais dans le dépôt ni dans les journaux). OpenCelliD limite les téléchargements par jour.
 *
 *   OPENCELLID_TOKEN=… npx tsx scripts/antennes/calculer.ts [--sortie DOSSIER] [--fichier 603.csv.gz]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { enCsv } from "../commun/publication.js";
import { ClientApi } from "../osm/api.js";
import { preparerWilayas } from "../osm/nettoyage.js";
import {
  carte5g,
  GENERATIONS,
  lireCellules,
  localiserCellules,
  MCC_ALGERIE,
  OPERATEURS,
  parOperateur,
  parWilaya,
  tableauCellules,
  type RapportAntennes,
} from "./contenu.js";

const AGENT = "data-dz-antennes/1.0 (+https://github.com/new-algeria/api-dz-backend)";
const arguments_ = process.argv.slice(2);
const valeurDe = (option: string) => (arguments_.includes(option) ? arguments_[arguments_.indexOf(option) + 1] : undefined);
const sortie = valeurDe("--sortie") ?? join(import.meta.dirname, "sortie");
const fichierLocal = valeurDe("--fichier");

async function telecharger(): Promise<Buffer> {
  if (fichierLocal) return readFile(fichierLocal);
  const jeton = process.env.OPENCELLID_TOKEN?.trim();
  if (!jeton) throw new Error("Variable OPENCELLID_TOKEN absente : jeton OpenCelliD nécessaire (secret GitHub du dépôt).");
  const url = new URL("https://opencellid.org/ocid/downloads");
  url.searchParams.set("token", jeton);
  url.searchParams.set("type", "mcc");
  url.searchParams.set("file", `${MCC_ALGERIE}.csv.gz`);
  const reponse = await fetch(url, { headers: { "User-Agent": AGENT } });
  const contenu = Buffer.from(await reponse.arrayBuffer());
  // OpenCelliD répond 200 avec un petit JSON d'erreur (jeton invalide, limite du jour atteinte) : jamais le jeton dans le message.
  if (!reponse.ok || contenu[0] !== 0x1f || contenu[1] !== 0x8b) {
    const message = contenu.subarray(0, 300).toString("utf8").replaceAll(jeton, "***");
    throw new Error(`OpenCelliD ${reponse.status} : ${message}`);
  }
  return contenu;
}

const brut = await telecharger();
const cellules = lireCellules(gunzipSync(brut).toString("utf8"));
console.log(`${cellules.length} cellules MCC ${MCC_ALGERIE} lues.`);

const api = new ClientApi((process.env.API_URL?.trim() || "https://api.data-dz.com").replace(/\/+$/, ""), null);
const [texteContours, texteNoms] = await Promise.all([
  api.lireFichier("divisions-administratives", "wilaya-boundaries", "geojson"),
  api.lireFichier("divisions-administratives", "wilayas", "json"),
]);
if (!texteContours || !texteNoms) throw new Error("Contours ou noms des wilayas introuvables (divisions-administratives).");
const wilayas = preparerWilayas(JSON.parse(texteContours), JSON.parse(texteNoms));

const { cellules: localisees, horsAlgerie, autresReseaux } = localiserCellules(cellules, wilayas);
const wilayasLignes = parWilaya(localisees, wilayas);
const operateurs = parOperateur(localisees);
const carte = carte5g(localisees);
const tableau = tableauCellules(localisees);

const total = localisees.length;
const derniereMesure = localisees.reduce((m, c) => Math.max(m, c.maj), 0);
const part = (n: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);
const tries = [...wilayasLignes].sort((a, b) => Number(b.nb_cellules) - Number(a.nb_cellules));
const rapport: RapportAntennes = {
  date_fichier: new Date(derniereMesure * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
  nb_cellules: total,
  hors_algerie: horsAlgerie,
  autres_reseaux: autresReseaux,
  par_generation: Object.entries(GENERATIONS).map(([radio, g]) => {
    const n = localisees.filter((c) => c.radio === radio).length;
    return { generation: g.nom, nb_cellules: n, part_pct: part(n) };
  }),
  par_operateur: Object.entries(OPERATEURS).map(([mnc, o]) => {
    const n = localisees.filter((c) => c.net === Number(mnc)).length;
    return { operateur: o.nom, nb_cellules: n, part_pct: part(n) };
  }),
  nb_cellules_5g: carte.features.length,
  wilayas_en_tete: tries.slice(0, 5).map((w) => ({ wilaya: String(w.wilaya), nb_cellules: Number(w.nb_cellules) })),
  wilayas_les_moins_couvertes: tries.slice(-3).reverse().map((w) => ({ wilaya: String(w.wilaya), nb_cellules: Number(w.nb_cellules) })),
  derniere_mesure: derniereMesure,
  nb_lignes: { "antennes-wilayas": wilayasLignes.length, "antennes-par-operateur": operateurs.length },
};
if (carte.features.length > 0) rapport.nb_lignes["antennes-5g"] = carte.features.length;

await mkdir(sortie, { recursive: true });
await Promise.all([
  writeFile(join(sortie, "antennes-wilayas.json"), JSON.stringify(wilayasLignes, null, 1)),
  writeFile(join(sortie, "antennes-wilayas.csv"), enCsv(wilayasLignes)),
  writeFile(join(sortie, "antennes-par-operateur.json"), JSON.stringify(operateurs, null, 1)),
  writeFile(join(sortie, "antennes-par-operateur.csv"), enCsv(operateurs)),
  writeFile(join(sortie, "antennes-5g.geojson"), JSON.stringify(carte)),
  writeFile(join(sortie, "cellules.csv"), enCsv(tableau)),
  writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2)),
]);
console.log(JSON.stringify(rapport, null, 2));
