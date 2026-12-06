// Antennes mobiles en Algérie d'après OpenCelliD (CC BY-SA 4.0) : lecture du fichier des cellules du pays (MCC 603),
// rattachement aux wilayas, décomptes par opérateur et par génération, textes de la fiche et contrôles.
// Fonctions pures, testées par test/antennes.test.ts.

import { localiser, type Wilaya } from "../osm/nettoyage.js";
import { nombre } from "../commun/publication.js";

export const CODE = "antennes";
export const SLUG = "antennes-mobiles-algerie";
export const MIGRATION = "20261217000056";
export const MCC_ALGERIE = 603;

export const FICHIERS = [
  { nom: "antennes-wilayas", formats: ["json", "csv"], principal: "json" },
  { nom: "antennes-par-operateur", formats: ["json", "csv"] },
  { nom: "antennes-5g", formats: ["geojson"] },
  { nom: "cellules", formats: ["csv"] },
] as const;

/** Codes réseau (MNC) des trois opérateurs algériens. */
export const OPERATEURS: Record<number, { nom: string; cle: string }> = {
  1: { nom: "Mobilis", cle: "mobilis" },
  2: { nom: "Djezzy", cle: "djezzy" },
  3: { nom: "Ooredoo", cle: "ooredoo" },
};
export const GENERATIONS: Record<string, { nom: string; cle: string }> = {
  GSM: { nom: "2G", cle: "2g" },
  UMTS: { nom: "3G", cle: "3g" },
  LTE: { nom: "4G", cle: "4g" },
  NR: { nom: "5G", cle: "5g" },
};

/** Une ligne du fichier OpenCelliD (sans en-tête) : radio,mcc,net,area,cell,unit,lon,lat,range,samples,changeable,created,updated,averageSignal. */
export interface Cellule {
  radio: string;
  mcc: number;
  net: number;
  area: number;
  cell: number;
  lon: number;
  lat: number;
  portee: number;
  mesures: number;
  creee: number;
  maj: number;
}

export function lireCellules(texte: string): Cellule[] {
  const cellules: Cellule[] = [];
  for (const ligne of texte.split("\n")) {
    const c = ligne.trim().split(",");
    if (c.length < 13 || c[0] === "radio") continue; // ligne vide ou en-tête éventuel
    const cellule: Cellule = {
      radio: c[0].toUpperCase(),
      mcc: Number(c[1]),
      net: Number(c[2]),
      area: Number(c[3]),
      cell: Number(c[4]),
      lon: Number(c[6]),
      lat: Number(c[7]),
      portee: Number(c[8]),
      mesures: Number(c[9]),
      creee: Number(c[11]),
      maj: Number(c[12]),
    };
    if (cellule.mcc !== MCC_ALGERIE || !Number.isFinite(cellule.lon) || !Number.isFinite(cellule.lat)) continue;
    cellules.push(cellule);
  }
  return cellules;
}

const annee = (secondes: number) => (secondes > 0 ? new Date(secondes * 1000).getUTCFullYear() : null);
const arrondi = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

export interface CelluleLocalisee extends Cellule {
  code_wilaya: string;
  wilaya: string;
  wilaya_ar: string;
}

/** Garde les cellules des trois opérateurs, en Algérie (contours des wilayas), et leur pose la wilaya. */
export function localiserCellules(cellules: Cellule[], wilayas: Wilaya[]) {
  const gardees: CelluleLocalisee[] = [];
  let horsAlgerie = 0;
  let autresReseaux = 0;
  for (const c of cellules) {
    if (!OPERATEURS[c.net] || !GENERATIONS[c.radio]) {
      autresReseaux += 1;
      continue;
    }
    const trouve = localiser([c.lon, c.lat], wilayas);
    if (!trouve) {
      horsAlgerie += 1;
      continue;
    }
    gardees.push({ ...c, code_wilaya: trouve.wilaya.code, wilaya: trouve.wilaya.nom_fr, wilaya_ar: trouve.wilaya.nom_ar });
  }
  return { cellules: gardees, horsAlgerie, autresReseaux };
}

/** Une ligne par wilaya (carte colorée) : cellules au total, par génération et par opérateur. */
export function parWilaya(cellules: CelluleLocalisee[], wilayas: Wilaya[]) {
  return [...wilayas]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((w) => {
      const ici = cellules.filter((c) => c.code_wilaya === w.code);
      const ligne: Record<string, string | number | null> = { code_wilaya: w.code, wilaya: w.nom_fr, wilaya_ar: w.nom_ar, nb_cellules: ici.length };
      for (const g of Object.values(GENERATIONS)) ligne[`cellules_${g.cle}`] = ici.filter((c) => GENERATIONS[c.radio].cle === g.cle).length;
      for (const [mnc, o] of Object.entries(OPERATEURS)) ligne[`cellules_${o.cle}`] = ici.filter((c) => c.net === Number(mnc)).length;
      const recentes = Number(ligne.cellules_4g) + Number(ligne.cellules_5g);
      ligne.part_4g_5g_pct = ici.length ? arrondi((recentes / ici.length) * 100, 1) : null;
      return ligne;
    });
}

/** Décompte national par opérateur et par génération (format long). */
export function parOperateur(cellules: CelluleLocalisee[]) {
  const lignes: { operateur: string; generation: string; nb_cellules: number; nb_wilayas: number; part_operateur_pct: number }[] = [];
  for (const [mnc, o] of Object.entries(OPERATEURS)) {
    const siennes = cellules.filter((c) => c.net === Number(mnc));
    for (const [radio, g] of Object.entries(GENERATIONS)) {
      const n = siennes.filter((c) => c.radio === radio);
      lignes.push({
        operateur: o.nom,
        generation: g.nom,
        nb_cellules: n.length,
        nb_wilayas: new Set(n.map((c) => c.code_wilaya)).size,
        part_operateur_pct: siennes.length ? arrondi((n.length / siennes.length) * 100, 1) : 0,
      });
    }
  }
  return lignes;
}

/** Cellules 5G sur une carte à points (peu nombreuses, contrairement aux autres générations). */
export function carte5g(cellules: CelluleLocalisee[]) {
  return {
    type: "FeatureCollection" as const,
    features: cellules
      .filter((c) => c.radio === "NR")
      .map((c) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [arrondi(c.lon, 5), arrondi(c.lat, 5)] },
        properties: {
          nom: `Cellule 5G ${OPERATEURS[c.net].nom}`,
          resume: `${c.wilaya} · repérée par ${nombre(c.mesures)} mesure${c.mesures > 1 ? "s" : ""} · position estimée`,
          nom_ar: `خلية الجيل الخامس ${OPERATEURS[c.net].nom}`,
          resume_ar: `${c.wilaya_ar} · موقع تقديري`,
          operateur: OPERATEURS[c.net].nom,
          code_wilaya: c.code_wilaya,
          wilaya: c.wilaya,
          wilaya_ar: c.wilaya_ar,
          portee_m: c.portee,
          nb_mesures: c.mesures,
          premiere_mesure: annee(c.creee),
          derniere_mesure: annee(c.maj),
        },
      })),
  };
}

/** Liste complète, une ligne par cellule (CSV seulement). */
export function tableauCellules(cellules: CelluleLocalisee[]) {
  return cellules.map((c) => ({
    operateur: OPERATEURS[c.net].nom,
    generation: GENERATIONS[c.radio].nom,
    mcc: c.mcc,
    mnc: c.net,
    zone: c.area,
    cellule: c.cell,
    lon: arrondi(c.lon, 5),
    lat: arrondi(c.lat, 5),
    portee_m: c.portee,
    nb_mesures: c.mesures,
    premiere_mesure: annee(c.creee),
    derniere_mesure: annee(c.maj),
    code_wilaya: c.code_wilaya,
    wilaya: c.wilaya,
  }));
}

// --- Rapport, textes et contrôles -------------------------------------------------------------------------------

export interface RapportAntennes {
  date_fichier: string;
  nb_cellules: number;
  hors_algerie: number;
  autres_reseaux: number;
  par_generation: { generation: string; nb_cellules: number; part_pct: number }[];
  par_operateur: { operateur: string; nb_cellules: number; part_pct: number }[];
  nb_cellules_5g: number;
  wilayas_en_tete: { wilaya: string; nb_cellules: number }[];
  wilayas_les_moins_couvertes: { wilaya: string; nb_cellules: number }[];
  derniere_mesure: number;
  nb_lignes: Record<string, number>;
}

export function champs(r: RapportAntennes) {
  const pct = (n: number) => `${nombre(n, 1)} %`;
  const readme = [
    `# Antennes mobiles en Algérie`,
    "",
    `Où sont les antennes 2G, 3G, 4G et 5G de Mobilis, Djezzy et Ooredoo ? OpenCelliD, une base ouverte et collaborative, recense les « cellules » des réseaux mobiles (une antenne porte souvent plusieurs cellules) à partir des mesures envoyées par des téléphones du monde entier.`,
    "",
    `Au ${r.date_fichier}, OpenCelliD connaît **${nombre(r.nb_cellules)} cellules** en Algérie :`,
    "",
    ...r.par_generation.map((g) => `- ${g.generation} : ${nombre(g.nb_cellules)} (${pct(g.part_pct)})`),
    "",
    `Par opérateur : ${r.par_operateur.map((o) => `${o.operateur} ${nombre(o.nb_cellules)} (${pct(o.part_pct)})`).join(", ")}.`,
    "",
    `Les wilayas où OpenCelliD connaît le plus de cellules : ${r.wilayas_en_tete.map((w) => `${w.wilaya} (${nombre(w.nb_cellules)})`).join(", ")}. ` +
      `Le moins : ${r.wilayas_les_moins_couvertes.map((w) => `${w.wilaya} (${nombre(w.nb_cellules)})`).join(", ")}.`,
    "",
    `## Fichiers`,
    "",
    `- \`antennes-wilayas\` (principal) : une ligne par wilaya, avec le nombre de cellules au total, par génération (2G à 5G), par opérateur, et la part de 4G et de 5G.`,
    `- \`antennes-par-operateur\` : cellules de chaque opérateur par génération, et nombre de wilayas où elles ont été repérées.`,
    `- \`antennes-5g\` (GeoJSON) : les ${nombre(r.nb_cellules_5g)} cellules 5G sur une carte.`,
    `- \`cellules\` (CSV) : la liste complète, une ligne par cellule (opérateur, génération, identifiants, position estimée, portée, nombre de mesures, wilaya).`,
    "",
    `## À savoir`,
    "",
    `- C'est une base **collaborative** : une cellule n'y figure que si des téléphones l'ont mesurée et ont envoyé leurs relevés. Les villes et les grands axes sont donc mieux couverts que les zones isolées. Ce n'est **ni le nombre officiel d'antennes, ni une carte de couverture** des opérateurs.`,
    `- La position d'une cellule est **estimée** à partir des mesures : elle peut être à plusieurs centaines de mètres de l'antenne réelle.`,
    `- Une antenne porte en général plusieurs cellules (secteurs, fréquences) : il y a donc moins d'antennes que de cellules.`,
    `- Une cellule démontée peut rester dans la base. Les années de première et de dernière mesure aident à repérer les cellules anciennes.`,
    "",
    `## Source et licence`,
    "",
    `OpenCelliD (opencellid.org, Unwired Labs), base des cellules du pays (MCC 603), sous licence Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0) : toute réutilisation doit citer OpenCelliD et être partagée sous la même licence. Rattachement de chaque cellule à sa wilaya par data-dz (contours de \`divisions-administratives\`, GeoAlgeria, ODbL).`,
  ].join("\n");

  const g4 = r.par_generation.find((g) => g.generation === "4G");
  return {
    titre: { fr: "Antennes mobiles en Algérie : 2G, 3G, 4G et 5G", en: "Mobile network cells in Algeria: 2G, 3G, 4G and 5G", ar: "هوائيات الهاتف النقال في الجزائر: الجيل الثاني إلى الخامس" },
    description: {
      fr: `Où sont les antennes de Mobilis, Djezzy et Ooredoo ? ${nombre(r.nb_cellules)} cellules repérées par OpenCelliD, dont ${pct(g4?.part_pct ?? 0)} en 4G, par wilaya, par opérateur et par génération, avec les cellules 5G sur une carte. Base collaborative : ni chiffre officiel ni carte de couverture.`,
      en: `Where are the Mobilis, Djezzy and Ooredoo antennas? ${r.nb_cellules} cells recorded by OpenCelliD, ${(g4?.part_pct ?? 0).toFixed(1)}% of them 4G, by wilaya, operator and generation, with 5G cells on a map. Crowdsourced: not an official count or a coverage map.`,
      ar: `أين هوائيات موبيليس وجازي وأوريدو؟ ${r.nb_cellules} خلية رصدتها OpenCelliD، منها ${(g4?.part_pct ?? 0).toFixed(1)}٪ من الجيل الرابع، حسب الولاية والمتعامل والجيل. قاعدة تشاركية: ليست رقمًا رسميًا ولا خريطة تغطية.`,
    },
    readme,
    categorie_slug: "telecom",
    source_slug: "opencellid",
    licence_code: "CC-BY-SA-4.0",
    licence_details: "OpenCelliD (Unwired Labs), CC BY-SA 4.0 : citer OpenCelliD et partager sous la même licence. Wilayas : contours GeoAlgeria (ODbL).",
    url_source: "https://opencellid.org/",
    mots_cles: ["antennes", "réseau mobile", "4G", "5G", "3G", "Mobilis", "Djezzy", "Ooredoo", "télécommunications", "OpenCelliD"],
    wilayas: [],
    infos_source: {
      producteur: "OpenCelliD (Unwired Labs)",
      date_fichier: r.date_fichier,
      nb_enregistrements: r.nb_cellules,
      nb_cellules_5g: r.nb_cellules_5g,
      unite: "cellules",
      methode: "Base collaborative : cellules mesurées par des téléphones, positions estimées",
    },
  };
}

export const resume = (r: RapportAntennes) => `${nombre(r.nb_cellules)} cellules (${r.par_generation.map((g) => `${g.generation} ${nombre(g.nb_cellules)}`).join(", ")})`;

export function controler(r: RapportAntennes) {
  if (r.nb_cellules < 5000) throw new Error(`${r.nb_cellules} cellules seulement : fichier incomplet ?`);
  if (r.par_operateur.length !== 3 || r.par_operateur.some((o) => o.nb_cellules < 500)) throw new Error("Un opérateur a moins de 500 cellules.");
  if (r.hors_algerie > r.nb_cellules * 0.05) throw new Error(`${r.hors_algerie} cellules hors d'Algérie : positions douteuses.`);
  if (r.nb_lignes["antennes-wilayas"] !== 69) throw new Error(`${r.nb_lignes["antennes-wilayas"]} wilayas au lieu de 69.`);
}
