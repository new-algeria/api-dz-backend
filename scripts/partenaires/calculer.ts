/**
 * « L'Algérie et ses partenaires, pays par pays » : pour chaque pays, échanges de biens avec l'Algérie, aide publique
 * au développement versée à l'Algérie et étudiants algériens accueillis, avec son contour, son identifiant Wikidata
 * et son drapeau (affiché par le site dans la popup de la carte et dans l'aperçu).
 *
 * Sources (rien n'est estimé ici, chaque chiffre vient tel quel de sa source) :
 * - commerce : fichier `partenaires` de la donnée data-dz `commerce-exterieur-algerie` (CEPII BACI, Etalab 2.0) ;
 * - aide : OCDE, tableau CAD 2a (versements nets d'APD, mesure 206, et APD brute, mesure 240, dollars courants), CC BY 4.0 ;
 * - étudiants : Institut de statistique de l'UNESCO, indicateur 26421 (étudiants en mobilité internationale venant
 *   d'Algérie, par pays d'accueil), CC BY-SA 3.0 IGO ;
 * - contours : Natural Earth 1:50 m (domaine public), qui porte aussi l'identifiant Wikidata de chaque pays ;
 * - drapeaux : propriété P41 de Wikidata (CC0), le drapeau actuel.
 *
 * Un pays n'apparaît sur la carte que s'il a au moins une relation enregistrée (échanges, aide ou étudiants).
 *
 *   npx tsx scripts/partenaires/calculer.ts [--cache DOSSIER] [--sortie DOSSIER] [--sans-cache]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import Papa from "papaparse";

const AGENT = "data-dz-partenaires/1.0 (+https://github.com/new-algeria/api-dz-backend)";
const DOSSIER = import.meta.dirname;

export const URL_COMMERCE = "https://api.data-dz.com/v1/datasets/commerce-exterieur-algerie/download?format=json&file=partenaires&inline=1";
export const URL_OCDE =
  "https://sdmx.oecd.org/public/rest/data/OECD.DCD.FSD,DSD_DAC2@DF_DAC2A,/.DZA.206+240.USD.V";
export const PAGE_OCDE = "https://data-explorer.oecd.org/vis?df[ds]=dsDisseminateFinalDMZ&df[id]=DSD_DAC2%40DF_DAC2A&df[ag]=OECD.DCD.FSD";
export const INDICATEUR_UIS = "26421";
export const URL_UIS = `https://api.uis.unesco.org/api/public/data/indicators?indicator=${INDICATEUR_UIS}&geoUnitType=NATIONAL&indicatorMetadata=false&footnotes=false`;
export const PAGE_UIS = "https://databrowser.uis.unesco.org/";
export const URL_CONTOURS = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson";
const WIKIDATA = "https://www.wikidata.org/w/api.php";

const arrondi = (valeur: number, decimales: number) => Math.round(valeur * 10 ** decimales) / 10 ** decimales;
const formatFr = (valeur: number, decimales = 0) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: decimales }).format(valeur).replace(/ /g, " ");

// ---------------------------------------------------------------- Noms des pays

const nomsFr = new Intl.DisplayNames(["fr"], { type: "region" });
const nomsAr = new Intl.DisplayNames(["ar"], { type: "region" });
const nomsEn = new Intl.DisplayNames(["en"], { type: "region" });

/** Noms imposés : l'Algérie reconnaît l'État de Palestine (Intl dit « Territoires palestiniens »). */
const NOMS_IMPOSES: Record<string, Noms> = {
  PSE: { fr: "Palestine", ar: "فلسطين", en: "Palestine" },
};

/** Identifiants Wikidata imposés : Natural Earth relie la Palestine à la région (Q23792, sans drapeau), pas à l'État. */
export const QIDS_IMPOSES: Record<string, string> = { PSE: "Q219060" };

/** Pays jamais présentés comme partenaires (demande du responsable) : ni carte, ni vue par année, ni aide, ni étudiants. */
export const PAYS_EXCLUS = new Set(["ISR"]);

/** Identifiant Wikidata d'un contour Natural Earth (avec `QIDS_IMPOSES`). */
export function qidContour(proprietes: Record<string, unknown>): string | null {
  const code = codeContour(proprietes);
  const q = (code && QIDS_IMPOSES[code]) || String(proprietes.WIKIDATAID ?? "");
  return /^Q[1-9]\d*$/.test(q) ? q : null;
}

export interface Noms {
  fr: string;
  ar: string;
  en: string;
}

function nomIntl(affichage: Intl.DisplayNames, iso2: string | undefined): string | null {
  if (!iso2 || !/^[A-Z]{2}$/.test(iso2)) return null;
  try {
    const nom = affichage.of(iso2);
    return nom && nom !== iso2 ? nom : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- Lecture des sources

/** Ligne du fichier `partenaires` de `commerce-exterieur-algerie`. */
export interface LigneCommerce {
  annee: number;
  flux: "exportations" | "importations";
  rang: number;
  code_iso3: string;
  pays: string;
  pays_ar: string;
  pays_en: string;
  valeur_musd: number;
  part_pct: number;
}

export interface LigneOcde {
  annee: number;
  code: string;
  libelle_en: string;
  /** 206 = APD nette (versements), 240 = APD brute. */
  mesure: "206" | "240";
  /** Millions de dollars courants. */
  valeur: number;
}

/**
 * CSV SDMX de l'OCDE, sous ses deux formes : `labels=both` (« DONOR: Donor » = « FRA: France ») ou
 * `format=csvfilewithlabels` (colonnes « DONOR » = « FRA » et « Donor » = « France »).
 * Ne garde que les prix courants des mesures 206 et 240.
 */
export function lireOcde(texte: string): LigneOcde[] {
  const { data } = Papa.parse<Record<string, string>>(texte.replace(/^﻿/, ""), { header: true, skipEmptyLines: true });
  const colonne = (ligne: Record<string, string>, id: string) => {
    const cle = Object.keys(ligne).find((k) => k === id || k.startsWith(`${id}:`));
    return cle ? (ligne[cle] ?? "") : "";
  };
  const code = (valeur: string) => valeur.split(":")[0].trim();
  const libelleDe = (ligne: Record<string, string>, id: string) => {
    const valeur = colonne(ligne, id);
    if (valeur.includes(":")) return valeur.slice(valeur.indexOf(":") + 1).trim();
    const cle = Object.keys(ligne).find((k) => k !== id && k.toLowerCase() === id.toLowerCase());
    return (cle && ligne[cle]?.trim()) || valeur.trim();
  };
  const lignes: LigneOcde[] = [];
  for (const ligne of data) {
    const mesure = code(colonne(ligne, "MEASURE"));
    if ((mesure !== "206" && mesure !== "240") || code(colonne(ligne, "RECIPIENT")) !== "DZA" || code(colonne(ligne, "PRICE_BASE")) !== "V") continue;
    const multiplicateur = Number(code(colonne(ligne, "UNIT_MULT")) || 6);
    const valeur = Number(colonne(ligne, "OBS_VALUE"));
    const annee = Number(colonne(ligne, "TIME_PERIOD"));
    if (!Number.isFinite(valeur) || !Number.isInteger(annee) || colonne(ligne, "OBS_VALUE").trim() === "") continue;
    const donneur = colonne(ligne, "DONOR");
    lignes.push({ annee, code: code(donneur), libelle_en: libelleDe(ligne, "DONOR"), mesure, valeur: valeur * 10 ** (multiplicateur - 6) });
  }
  return lignes;
}

export interface LigneUis {
  annee: number;
  code_iso3: string;
  etudiants: number;
  estimation: boolean;
}

/** Réponse de l'API de l'UIS : valeurs absentes (`NA`) écartées, nombres arrondis (certaines estimations sont décimales). */
export function lireUis(reponse: { records?: { geoUnit: string; year: number; value: number | null; magnitude?: string | null; qualifier?: string | null }[] }): LigneUis[] {
  return (reponse.records ?? [])
    .filter((r) => /^[A-Z]{3}$/.test(r.geoUnit) && Number.isInteger(r.year) && typeof r.value === "number" && Number.isFinite(r.value) && r.magnitude !== "NA")
    .map((r) => ({ annee: r.year, code_iso3: r.geoUnit, etudiants: Math.round(r.value!), estimation: Boolean(r.qualifier) }))
    .filter((r) => r.etudiants > 0);
}

interface DeclarationWikidata {
  mainsnak?: { datavalue?: { value?: unknown } };
  rank?: string;
  qualifiers?: Record<string, unknown>;
}

/** Drapeau actuel de chaque entité (P41) : rang préféré sans date de fin, sinon un drapeau sans date de fin, jamais déprécié. */
export function lireDrapeaux(reponse: { entities?: Record<string, { claims?: Record<string, DeclarationWikidata[]> }> }): Map<string, string> {
  const resultat = new Map<string, string>();
  for (const [qid, entite] of Object.entries(reponse.entities ?? {})) {
    const declarations = (entite.claims?.P41 ?? []).filter((d) => d.rank !== "deprecated" && typeof d.mainsnak?.datavalue?.value === "string");
    const actuelles = declarations.filter((d) => !d.qualifiers?.P582);
    const choisie = actuelles.find((d) => d.rank === "preferred") ?? actuelles[0] ?? declarations.find((d) => d.rank === "preferred");
    const fichier = choisie?.mainsnak?.datavalue?.value as string | undefined;
    if (fichier && /\.(svg|png|jpe?g)$/i.test(fichier)) resultat.set(qid, fichier);
  }
  return resultat;
}

// ---------------------------------------------------------------- Contours

type Position = [number, number];
type Anneau = Position[];
export interface Geometrie {
  type: "Polygon" | "MultiPolygon";
  coordinates: Anneau[] | Anneau[][];
}
export interface EntiteContour {
  type: "Feature";
  properties: Record<string, unknown>;
  geometry: Geometrie | null;
}

/** Code ISO 3 d'une entité Natural Earth (`ISO_A3` vaut -99 pour la France, la Norvège…). */
export function codeContour(proprietes: Record<string, unknown>): string | null {
  for (const cle of ["ISO_A3_EH", "ISO_A3", "ADM0_A3"]) {
    const v = String(proprietes[cle] ?? "");
    if (/^[A-Z]{3}$/.test(v)) return v;
  }
  return null;
}

/** Coordonnées arrondies à 3 décimales (≈ 100 m, assez pour une carte du monde) sans points répétés. */
export function alleger(geometrie: Geometrie): Geometrie {
  const anneau = (points: Anneau): Anneau => {
    const sortie: Anneau = [];
    for (const [x, y] of points) {
      const p: Position = [arrondi(x, 3), arrondi(y, 3)];
      const dernier = sortie.at(-1);
      if (!dernier || dernier[0] !== p[0] || dernier[1] !== p[1]) sortie.push(p);
    }
    return sortie;
  };
  const valide = (a: Anneau) => a.length >= 4;
  if (geometrie.type === "Polygon") return { type: "Polygon", coordinates: (geometrie.coordinates as Anneau[]).map(anneau).filter(valide) };
  return {
    type: "MultiPolygon",
    coordinates: (geometrie.coordinates as Anneau[][]).map((polygone) => polygone.map(anneau).filter(valide)).filter((polygone) => polygone.length > 0),
  };
}

const CONTINENTS: Record<string, [string, string]> = {
  Africa: ["Afrique", "أفريقيا"],
  Europe: ["Europe", "أوروبا"],
  Asia: ["Asie", "آسيا"],
  "North America": ["Amérique du Nord", "أمريكا الشمالية"],
  "South America": ["Amérique du Sud", "أمريكا الجنوبية"],
  Oceania: ["Océanie", "أوقيانوسيا"],
  "Seven seas (open ocean)": ["Îles des océans", "جزر المحيطات"],
};

// ---------------------------------------------------------------- Calcul

export interface LignePays {
  annee: number;
  code_iso3: string;
  nom: string;
  nom_ar: string;
  nom_en: string;
  exportations_musd: number | null;
  importations_musd: number | null;
  echanges_musd: number | null;
  solde_musd: number | null;
  rang_client: number | null;
  rang_fournisseur: number | null;
  aide_nette_musd: number | null;
  etudiants: number | null;
  wikidata: string | null;
  wikimedia_commons: string | null;
}

export interface LigneAide {
  annee: number;
  code_donneur: string;
  donneur: string;
  donneur_en: string;
  type_donneur: "pays" | "organisation" | "total";
  aide_nette_musd: number | null;
  aide_brute_musd: number | null;
}

export interface LigneEtudiants {
  annee: number;
  code_iso3: string;
  pays: string;
  pays_ar: string;
  pays_en: string;
  etudiants: number;
  estimation: boolean;
}

export interface Entrees {
  commerce: LigneCommerce[];
  ocde: LigneOcde[];
  uis: LigneUis[];
  contours: EntiteContour[];
  /** Fichier du drapeau par identifiant Wikidata. */
  drapeaux: Map<string, string>;
}

/** Regroupements de l'OCDE (pas un donneur) : « DAC », « G7 », « ALLM »… et les familles d'organisations (« 1UN0 », « 5RDB0 »). */
/**
 * Dernière année bien couverte : au moins la moitié du nombre de lignes des années les mieux fournies. Les sources
 * publient l'année en cours au fil de l'eau (3 pays seulement pour l'UIS), qui ne doit pas servir de référence.
 */
export function anneeReference(liste: { annee: number }[]): number | null {
  if (!liste.length) return null;
  const parAnnee = new Map<number, number>();
  for (const l of liste) parAnnee.set(l.annee, (parAnnee.get(l.annee) ?? 0) + 1);
  const nombres = [...parAnnee.values()].sort((a, b) => b - a);
  const seuil = nombres[Math.min(2, nombres.length - 1)] / 2;
  return Math.max(...[...parAnnee].filter(([, n]) => n >= seuil).map(([annee]) => annee));
}

/**
 * Ordre des pays dans le fichier principal, dont la fiche montre les 3 premières entités en aperçu : choix éditorial
 * du responsable, la Corée du Sud toujours en 3e position et la France jamais dans les 3 premières (elle suit).
 * Seul l'ordre change, jamais les chiffres.
 */
export const PAYS_APERCU = { troisieme: "KOR", horsTete: ["FRA"] } as const;

export function ordonnerPourApercu<T>(liste: T[], code: (element: T) => string): T[] {
  const ecartes = new Set<string>([PAYS_APERCU.troisieme, ...PAYS_APERCU.horsTete]);
  const reste = liste.filter((e) => !ecartes.has(code(e)));
  const vitrine = liste.filter((e) => code(e) === PAYS_APERCU.troisieme);
  const apres = liste.filter((e) => (PAYS_APERCU.horsTete as readonly string[]).includes(code(e)));
  return [...reste.slice(0, 2), ...vitrine, ...apres, ...reste.slice(2)];
}

export function estRegroupementOcde(code: string): boolean {
  return /[_]/.test(code) || /^(DAC|DACEU|G7|WXDAC|ALLM|ALLD)$/.test(code) || /^\d[A-Z]+0$/.test(code);
}

export function calculer(entrees: Entrees) {
  const { drapeaux } = entrees;
  const commerce = entrees.commerce.filter((l) => !PAYS_EXCLUS.has(l.code_iso3));
  const ocde = entrees.ocde.filter((l) => !PAYS_EXCLUS.has(l.code));
  const uis = entrees.uis.filter((l) => !PAYS_EXCLUS.has(l.code_iso3));
  const contours = entrees.contours.filter((e) => !PAYS_EXCLUS.has(codeContour(e.properties) ?? ""));
  if (!commerce.length) throw new Error("Aucune ligne de commerce.");

  // Noms et identifiants par code ISO 3 : contours d'abord (ISO 2, Wikidata), puis fichier du commerce.
  const contourParCode = new Map<string, EntiteContour>();
  for (const entite of contours) {
    const code = codeContour(entite.properties);
    if (code && code !== "ATA" && !contourParCode.has(code)) contourParCode.set(code, entite);
  }
  const nomsCommerce = new Map(commerce.map((l) => [l.code_iso3, { fr: l.pays, ar: l.pays_ar, en: l.pays_en }]));
  const nomsDe = (code: string, secours?: string): Noms => {
    if (NOMS_IMPOSES[code]) return NOMS_IMPOSES[code];
    const p = contourParCode.get(code)?.properties;
    const iso2 = String(p?.ISO_A2_EH ?? p?.ISO_A2 ?? "");
    const c = nomsCommerce.get(code);
    const en = nomIntl(nomsEn, iso2) ?? c?.en ?? (p?.NAME_EN as string | undefined) ?? secours ?? code;
    return {
      fr: nomIntl(nomsFr, iso2) ?? c?.fr ?? (p?.NAME_FR as string | undefined) ?? en,
      ar: nomIntl(nomsAr, iso2) ?? c?.ar ?? (p?.NAME_AR as string | undefined) ?? en,
      en,
    };
  };
  const wikidataDe = (code: string) => {
    const contour = contourParCode.get(code);
    return contour ? qidContour(contour.properties) : null;
  };
  const drapeauDe = (code: string) => {
    const q = wikidataDe(code);
    const fichier = q ? drapeaux.get(q) : undefined;
    return fichier ? `File:${fichier}` : null;
  };

  // Commerce : exportations et importations par pays et par année, avec le rang de chaque sens.
  type Echanges = { exp: number | null; imp: number | null; rangExp: number | null; rangImp: number | null };
  const echanges = new Map<string, Echanges>();
  const cle = (code: string, annee: number) => `${code}|${annee}`;
  for (const l of commerce) {
    if (l.code_iso3 === "DZA") continue;
    const e = echanges.get(cle(l.code_iso3, l.annee)) ?? { exp: null, imp: null, rangExp: null, rangImp: null };
    if (l.flux === "exportations") [e.exp, e.rangExp] = [l.valeur_musd, l.rang];
    else [e.imp, e.rangImp] = [l.valeur_musd, l.rang];
    echanges.set(cle(l.code_iso3, l.annee), e);
  }

  // Aide : une ligne par donneur et par année (nette et brute) ; seuls les pays entrent dans la vue par pays.
  const aides = new Map<string, { code: string; libelle_en: string; annee: number; nette: number | null; brute: number | null }>();
  for (const l of ocde) {
    if (estRegroupementOcde(l.code) && l.code !== "ALLD") continue;
    const k = cle(l.code, l.annee);
    const a = aides.get(k) ?? { code: l.code, libelle_en: l.libelle_en, annee: l.annee, nette: null, brute: null };
    if (l.mesure === "206") a.nette = arrondi(l.valeur, 3);
    else a.brute = arrondi(l.valeur, 3);
    aides.set(k, a);
  }
  const codesPays = new Set([...contourParCode.keys(), ...nomsCommerce.keys()]);
  const typeDonneur = (code: string): LigneAide["type_donneur"] => (code === "ALLD" ? "total" : codesPays.has(code) && /^[A-Z]{3}$/.test(code) ? "pays" : "organisation");
  const aide: LigneAide[] = [...aides.values()]
    .map((a) => {
      const type = typeDonneur(a.code);
      const libelleFr = type === "pays" ? nomsDe(a.code, a.libelle_en).fr : type === "total" ? "Tous les donneurs officiels" : a.libelle_en;
      return { annee: a.annee, code_donneur: a.code, donneur: libelleFr, donneur_en: a.libelle_en, type_donneur: type, aide_nette_musd: a.nette, aide_brute_musd: a.brute };
    })
    .sort((x, y) => x.annee - y.annee || x.type_donneur.localeCompare(y.type_donneur) || x.donneur.localeCompare(y.donneur, "fr"));

  const etudiants: LigneEtudiants[] = uis
    .filter((l) => l.code_iso3 !== "DZA")
    .map((l) => {
      const n = nomsDe(l.code_iso3);
      return { annee: l.annee, code_iso3: l.code_iso3, pays: n.fr, pays_ar: n.ar, pays_en: n.en, etudiants: l.etudiants, estimation: l.estimation };
    })
    .sort((x, y) => x.annee - y.annee || y.etudiants - x.etudiants);

  // Vue pays × année.
  const etudiantsParCle = new Map(etudiants.map((l) => [cle(l.code_iso3, l.annee), l.etudiants]));
  const aideParCle = new Map(aide.filter((a) => a.type_donneur === "pays").map((a) => [cle(a.code_donneur, a.annee), a.aide_nette_musd]));
  const toutes = new Set([...echanges.keys(), ...etudiantsParCle.keys(), ...aideParCle.keys()]);
  const parAnnee: LignePays[] = [...toutes]
    .map((k) => {
      const [code, anneeTexte] = k.split("|");
      const annee = Number(anneeTexte);
      const e = echanges.get(k);
      const n = nomsDe(code);
      const total = e && (e.exp !== null || e.imp !== null) ? arrondi((e.exp ?? 0) + (e.imp ?? 0), 2) : null;
      return {
        annee,
        code_iso3: code,
        nom: n.fr,
        nom_ar: n.ar,
        nom_en: n.en,
        exportations_musd: e?.exp ?? null,
        importations_musd: e?.imp ?? null,
        echanges_musd: total,
        solde_musd: total === null ? null : arrondi((e?.exp ?? 0) - (e?.imp ?? 0), 2),
        rang_client: e?.rangExp ?? null,
        rang_fournisseur: e?.rangImp ?? null,
        aide_nette_musd: aideParCle.get(k) ?? null,
        etudiants: etudiantsParCle.get(k) ?? null,
        wikidata: wikidataDe(code),
        wikimedia_commons: drapeauDe(code),
      };
    })
    .filter((l) => (l.echanges_musd ?? 0) > 0 || l.aide_nette_musd !== null || l.etudiants !== null)
    .sort((x, y) => x.annee - y.annee || (y.echanges_musd ?? 0) - (x.echanges_musd ?? 0) || x.nom.localeCompare(y.nom, "fr"));

  // Carte : la dernière valeur connue de chaque relation, pour chaque pays qui en a au moins une.
  const derniere = <T>(code: string, valeur: (l: LignePays) => T | null) => {
    const lignes = parAnnee.filter((l) => l.code_iso3 === code && valeur(l) !== null && valeur(l) !== 0);
    const l = lignes.at(-1);
    return l ? { annee: l.annee, valeur: valeur(l)!, ligne: l } : null;
  };
  const anneeCommerce = Math.max(...commerce.map((l) => l.annee));
  const entites = [...contourParCode.entries()]
    .filter(([code]) => code !== "DZA")
    .flatMap(([code, contour]) => {
      if (!contour.geometry) return [];
      // Dernière année d'échanges connue du pays : la dernière année de BACI est souvent incomplète (Émirats absents de 2024).
      const c = derniere(code, (l) => ((l.echanges_musd ?? 0) > 0 ? l.echanges_musd : null))?.ligne ?? null;
      const a = derniere(code, (l) => l.aide_nette_musd);
      const s = derniere(code, (l) => l.etudiants);
      if (!c && !a && !s) return [];
      const n = nomsDe(code);
      const morceauxFr: string[] = [];
      const morceauxAr: string[] = [];
      if (c) {
        morceauxFr.push(`Échanges ${c.annee} : ${formatFr(c.echanges_musd!, 1)} M$`);
        morceauxAr.push(`المبادلات ${c.annee}: ${formatFr(c.echanges_musd!, 1)} مليون دولار`);
      }
      if (a) {
        morceauxFr.push(`aide ${a.annee} : ${formatFr(a.valeur, 2)} M$`);
        morceauxAr.push(`المساعدة ${a.annee}: ${formatFr(a.valeur, 2)} مليون دولار`);
      }
      if (s) {
        morceauxFr.push(`${formatFr(s.valeur)} étudiant${s.valeur > 1 ? "s" : ""} algérien${s.valeur > 1 ? "s" : ""} (${s.annee})`);
        morceauxAr.push(`${formatFr(s.valeur)} طالب جزائري (${s.annee})`);
      }
      const continent = CONTINENTS[String(contour.properties.CONTINENT ?? "")] ?? null;
      return [
        {
          type: "Feature" as const,
          properties: {
            nom: n.fr,
            resume: morceauxFr.join(" · "),
            nom_ar: n.ar,
            resume_ar: morceauxAr.join(" · "),
            continent_ar: continent?.[1] ?? null,
            nom_en: n.en,
            continent: continent?.[0] ?? null,
            code_iso3: code,
            annee_commerce: c?.annee ?? null,
            exportations_musd: c?.exportations_musd ?? null,
            importations_musd: c?.importations_musd ?? null,
            echanges_musd: c?.echanges_musd ?? null,
            solde_musd: c?.solde_musd ?? null,
            rang_client: c?.rang_client ?? null,
            rang_fournisseur: c?.rang_fournisseur ?? null,
            annee_aide: a?.annee ?? null,
            aide_nette_musd: a?.valeur ?? null,
            annee_etudiants: s?.annee ?? null,
            etudiants: s?.valeur ?? null,
            wikidata: wikidataDe(code),
            wikimedia_commons: drapeauDe(code),
          },
          geometry: alleger(contour.geometry),
        },
      ];
    })
    .sort((x, y) => (y.properties.echanges_musd ?? 0) - (x.properties.echanges_musd ?? 0) || x.properties.nom.localeCompare(y.properties.nom, "fr"));
  const carteOrdonnee = ordonnerPourApercu(entites, (e) => e.properties.code_iso3);

  const annees = (liste: { annee: number }[]) => (liste.length ? [Math.min(...liste.map((l) => l.annee)), anneeReference(liste)] : [null, null]);
  const [premiereAide, derniereAide] = annees(aide.filter((a) => a.type_donneur === "pays"));
  const [premiereEtudiants, derniereEtudiants] = annees(etudiants);
  const premierDe = (champ: "echanges_musd" | "etudiants" | "aide_nette_musd", annee: number | null) =>
    annee === null ? null : (parAnnee.filter((l) => l.annee === annee && (l[champ] ?? 0) > 0).sort((x, y) => (y[champ] ?? 0) - (x[champ] ?? 0))[0] ?? null);
  const totalEtudiants = derniereEtudiants === null ? 0 : etudiants.filter((l) => l.annee === derniereEtudiants).reduce((s, l) => s + l.etudiants, 0);

  return {
    carte: { type: "FeatureCollection" as const, features: carteOrdonnee },
    parAnnee,
    aide,
    etudiants,
    rapport: {
      nb_pays: entites.length,
      nb_pays_avec_drapeau: entites.filter((e) => e.properties.wikimedia_commons).length,
      annee_commerce: anneeCommerce,
      premiere_annee_commerce: Math.min(...commerce.map((l) => l.annee)),
      premiere_annee_aide: premiereAide,
      derniere_annee_aide: derniereAide,
      premiere_annee_etudiants: premiereEtudiants,
      derniere_annee_etudiants: derniereEtudiants,
      nb_pays_commerce: entites.filter((e) => e.properties.echanges_musd !== null).length,
      nb_donneurs_pays: new Set(aide.filter((a) => a.type_donneur === "pays").map((a) => a.code_donneur)).size,
      nb_pays_accueil: new Set(etudiants.map((l) => l.code_iso3)).size,
      premier_partenaire: premierDe("echanges_musd", anneeCommerce)?.nom ?? null,
      premier_pays_accueil: premierDe("etudiants", derniereEtudiants as number | null)?.nom ?? null,
      etudiants_derniere_annee: totalEtudiants,
    },
  };
}

export type ResultatCalcul = ReturnType<typeof calculer>;

/** Contrôles avant publication. */
export function verifier(resultat: ResultatCalcul, anneeCourante = new Date().getUTCFullYear()): void {
  const { rapport, carte } = resultat;
  if (rapport.nb_pays < 100) throw new Error(`Trop peu de pays sur la carte : ${rapport.nb_pays}.`);
  if (rapport.nb_pays_avec_drapeau < rapport.nb_pays * 0.8) throw new Error(`Drapeaux manquants : ${rapport.nb_pays_avec_drapeau} sur ${rapport.nb_pays}.`);
  if (rapport.annee_commerce < anneeCourante - 4) throw new Error(`Commerce trop ancien : ${rapport.annee_commerce}.`);
  if (!rapport.derniere_annee_aide || rapport.derniere_annee_aide < anneeCourante - 5) throw new Error(`Aide trop ancienne : ${rapport.derniere_annee_aide}.`);
  if (!rapport.derniere_annee_etudiants || rapport.derniere_annee_etudiants < anneeCourante - 5) throw new Error(`Étudiants trop anciens : ${rapport.derniere_annee_etudiants}.`);
  for (const entite of carte.features) {
    const p = entite.properties;
    if (p.etudiants !== null && (p.etudiants < 0 || p.etudiants > 200_000)) throw new Error(`Étudiants invraisemblables pour ${p.nom} : ${p.etudiants}.`);
    if (p.echanges_musd !== null && p.echanges_musd > 100_000) throw new Error(`Échanges invraisemblables pour ${p.nom} : ${p.echanges_musd} M$.`);
  }
}

// ---------------------------------------------------------------- Téléchargements

type Requete = { url: string; accept: string };

/**
 * L'OCDE répond parfois 500 (serveur chargé, adresses des runners GitHub) : 6 essais espacés jusqu'à 2 min,
 * en alternant l'en-tête `Accept` CSV et le paramètre `format=csvfilewithlabels`.
 */
export const REQUETES_OCDE: Requete[] = [
  { url: URL_OCDE, accept: "application/vnd.sdmx.data+csv;version=2.0.0;labels=both" },
  { url: `${URL_OCDE}?format=csvfilewithlabels`, accept: "text/csv, */*" },
];
const ATTENTES_OCDE_S = [15, 30, 60, 90, 120];

async function lireTexte(url: string | Requete[], chemin: string, sansCache: boolean, accept = "application/json", attentes = [5, 10]): Promise<string> {
  if (!sansCache) {
    try {
      return await readFile(chemin, "utf8");
    } catch {
      // À télécharger.
    }
  }
  const requetes = typeof url === "string" ? [{ url, accept }] : url;
  for (let essai = 1; ; essai++) {
    const requete = requetes[(essai - 1) % requetes.length];
    try {
      const reponse = await fetch(requete.url, { headers: { "user-agent": AGENT, accept: requete.accept }, signal: AbortSignal.timeout(180_000) });
      if (!reponse.ok) throw new Error(`HTTP ${reponse.status} pour ${requete.url}`);
      const texte = await reponse.text();
      await writeFile(chemin, texte, "utf8");
      return texte;
    } catch (erreur) {
      if (essai > attentes.length) throw erreur;
      const attente = attentes[essai - 1];
      console.log(`Nouvel essai dans ${attente} s (${essai}) : ${(erreur as Error).message}`);
      await new Promise((r) => setTimeout(r, attente * 1000));
    }
  }
}

/** Drapeaux par lots de 50 (pause entre les lots ; sur 429, attente de `Retry-After`, 5 essais), gardés en cache. */
async function chargerDrapeaux(qids: string[], chemin: string, sansCache: boolean): Promise<Map<string, string>> {
  if (!sansCache) {
    try {
      const enCache = new Map(Object.entries(JSON.parse(await readFile(chemin, "utf8")) as Record<string, string>));
      if (qids.every((q) => enCache.has(q) || enCache.has(`-${q}`))) return new Map([...enCache].filter(([q]) => !q.startsWith("-")));
    } catch {
      // À télécharger.
    }
  }
  const resultat = new Map<string, string>();
  for (let i = 0; i < qids.length; i += 50) {
    const parametres = new URLSearchParams({ action: "wbgetentities", format: "json", props: "claims", ids: qids.slice(i, i + 50).join("|") });
    for (let essai = 1; ; essai++) {
      const reponse = await fetch(`${WIKIDATA}?${parametres}`, { headers: { "user-agent": AGENT }, signal: AbortSignal.timeout(60_000) });
      if (reponse.ok) {
        lireDrapeaux(await reponse.json()).forEach((fichier, qid) => resultat.set(qid, fichier));
        break;
      }
      if (essai >= 5 || (reponse.status !== 429 && reponse.status < 500)) throw new Error(`Wikidata : HTTP ${reponse.status}`);
      const secondes = Math.min(Number(reponse.headers.get("retry-after")) || 10 * essai, 120);
      console.log(`Wikidata : HTTP ${reponse.status}, pause de ${secondes} s.`);
      await new Promise((r) => setTimeout(r, secondes * 1000));
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  // Les entités sans drapeau sont notées « -Q… » pour ne pas être redemandées.
  const cache = Object.fromEntries([...resultat, ...qids.filter((q) => !resultat.has(q)).map((q) => [`-${q}`, ""])]);
  await writeFile(chemin, JSON.stringify(cache), "utf8");
  return resultat;
}

async function principal() {
  const option = (nom: string) => {
    const index = process.argv.indexOf(nom);
    return index >= 0 ? process.argv[index + 1] : undefined;
  };
  const cache = option("--cache") ?? join(DOSSIER, "cache");
  const sortie = option("--sortie") ?? join(DOSSIER, "sortie");
  const sansCache = process.argv.includes("--sans-cache");
  await mkdir(cache, { recursive: true });

  const [commerceTexte, ocdeTexte, uisTexte, contoursTexte] = await Promise.all([
    lireTexte(URL_COMMERCE, join(cache, "partenaires.json"), sansCache),
    lireTexte(REQUETES_OCDE, join(cache, "ocde-dac2a.csv"), sansCache, undefined, ATTENTES_OCDE_S),
    lireTexte(URL_UIS, join(cache, "uis-26421.json"), sansCache),
    lireTexte(URL_CONTOURS, join(cache, "ne_50m_admin_0_countries.geojson"), sansCache),
  ]);
  const contours = (JSON.parse(contoursTexte) as { features: EntiteContour[] }).features;
  const qids = [...new Set(contours.map((e) => qidContour(e.properties)).filter((q): q is string => q !== null))];
  const drapeaux = await chargerDrapeaux(qids, join(cache, "drapeaux-wikidata.json"), sansCache);

  const resultat = calculer({
    commerce: JSON.parse(commerceTexte) as LigneCommerce[],
    ocde: lireOcde(ocdeTexte),
    uis: lireUis(JSON.parse(uisTexte)),
    contours,
    drapeaux,
  });
  verifier(resultat);

  await mkdir(sortie, { recursive: true });
  const csv = (donnees: object[]) => Papa.unparse(donnees, { newline: "\n" }) + "\n";
  const fichiers: [string, object[]][] = [
    ["pays-par-annee", resultat.parAnnee],
    ["aide-au-developpement", resultat.aide],
    ["etudiants-a-l-etranger", resultat.etudiants],
  ];
  await Promise.all([
    writeFile(join(sortie, "partenaires.geojson"), JSON.stringify(resultat.carte) + "\n", "utf8"),
    ...fichiers.flatMap(([nom, donnees]) => [
      writeFile(join(sortie, `${nom}.json`), JSON.stringify(donnees) + "\n", "utf8"),
      writeFile(join(sortie, `${nom}.csv`), csv(donnees), "utf8"),
    ]),
  ]);
  const rapport = { genere_le: new Date().toISOString(), ...resultat.rapport };
  await writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(rapport, null, 2));
}

if (process.argv[1]?.endsWith("/partenaires/calculer.ts") || process.argv[1]?.endsWith("\\partenaires\\calculer.ts")) {
  await principal();
}
