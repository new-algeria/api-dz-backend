import { z } from "zod";
import { chargerFicheInterne, nomFichier } from "./catalogue.js";
import type { Table } from "./conversion.js";
import { ErreurApi } from "./erreurs.js";
import { lireTableDonnee } from "./fichiers.js";
import { ecrireObjet, lireObjet } from "./r2.js";
import { codeWilaya, positionDe } from "./wilayas.js";

/**
 * Carte « Où nettoyer en premier ? » : les dépôts sauvages signalés sur Twiza (https://www.twiza.dz), croisés avec nos
 * données (écoles, hôpitaux, plages, feux, population des communes) pour proposer un ordre de priorité.
 *
 * Ces signalements appartiennent à Twiza et n'ont pas de licence ouverte : ils servent à cette carte seulement, avec
 * l'accord de Twiza. Jamais dans le catalogue, un téléchargement, DjazAI ou le connecteur. On ne reprend ni photo, ni
 * auteur, ni identifiant. Le résultat est rangé dans R2 : Twiza n'est interrogé qu'une fois toutes les 6 heures.
 */

// ---------------------------------------------------------------- Fonctions pures (testées)

/** La « sévérité » de Twiza n'est pas lue : Twiza la juge peu fiable (laissée sur « moyenne » par défaut) et pense la retirer. */
const Signalement = z.object({
  lng: z.number(),
  lat: z.number(),
  clusterCount: z.number().nullish(),
  id: z.string().nullish(),
  confirmationsCount: z.number().nullish(),
  capturedAt: z.string().nullish(),
  cleanupStatus: z.string().nullish(),
});
export type SignalementTwiza = z.infer<typeof Signalement>;
/** [ouest, sud, est, nord] */
export type Cadre = [number, number, number, number];
type Ligne = Record<string, unknown>;

export const ALGERIE: Cadre = [-8.8, 18.9, 12.1, 37.4];
/** Twiza ne renvoie jamais plus de points par appel : au-delà, le cadre est coupé en quatre. */
export const POINTS_MAX_PAR_APPEL = 1000;
const APPELS_MAX = 60;

export const couperEnQuatre = ([o, s, e, n]: Cadre): Cadre[] => {
  const x = (o + e) / 2;
  const y = (s + n) / 2;
  return [
    [o, s, x, y],
    [x, s, e, y],
    [o, y, x, n],
    [x, y, e, n],
  ];
};

/** Tous les signalements encore ouverts, sans doublon, en coupant les cadres trop pleins. Un appel à la fois. */
export async function lireSignalements(lire: (cadre: Cadre) => Promise<unknown>): Promise<SignalementTwiza[]> {
  const parId = new Map<string, SignalementTwiza>();
  const aLire: Cadre[] = [ALGERIE];
  let appels = 0;
  while (aLire.length > 0) {
    if (++appels > APPELS_MAX) throw new Error("Twiza : trop d'appels, lecture arrêtée");
    const cadre = aLire.shift()!;
    const points = z.array(Signalement).parse(await lire(cadre));
    if (points.length >= POINTS_MAX_PAR_APPEL) {
      aLire.push(...couperEnQuatre(cadre));
      continue;
    }
    for (const point of points) {
      // Un regroupement n'a pas d'identifiant : sa position est une moyenne, pas celle d'un dépôt.
      if (point.id && (point.clusterCount ?? 1) === 1) parId.set(point.id, point);
    }
  }
  return [...parId.values()];
}

const RAYON_TERRE_M = 6_371_000;
const rad = (degres: number) => (degres * Math.PI) / 180;
export function distanceM(aLon: number, aLat: number, bLon: number, bLat: number): number {
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLon - aLon) / 2) ** 2;
  return 2 * RAYON_TERRE_M * Math.asin(Math.sqrt(h));
}

export interface Lieu {
  lon: number;
  lat: number;
  nom: string | null;
  nom_ar: string | null;
}

/** Recherche du lieu le plus proche par cases de 0,02° (≈ 2 km) : inutile de comparer chaque dépôt aux 12 000 écoles. */
const CASE = 0.02;
export class IndexLieux {
  private cases = new Map<string, Lieu[]>();
  constructor(lieux: Lieu[]) {
    for (const lieu of lieux) {
      const cle = `${Math.floor(lieu.lon / CASE)}:${Math.floor(lieu.lat / CASE)}`;
      const liste = this.cases.get(cle);
      if (liste) liste.push(lieu);
      else this.cases.set(cle, [lieu]);
    }
  }
  /** Lieux à moins de `rayon` mètres (1 700 au plus : une case à 37° N), du plus proche au plus lointain. */
  proches(lon: number, lat: number, rayon: number): { lieu: Lieu; distance: number }[] {
    const x = Math.floor(lon / CASE);
    const y = Math.floor(lat / CASE);
    const trouves: { lieu: Lieu; distance: number }[] = [];
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const lieu of this.cases.get(`${x + i}:${y + j}`) ?? []) {
          const distance = distanceM(lon, lat, lieu.lon, lieu.lat);
          if (distance <= rayon) trouves.push({ lieu, distance });
        }
    return trouves.sort((a, b) => a.distance - b.distance);
  }
}

const texte = (valeur: unknown): string | null => (typeof valeur === "string" && valeur.trim() ? valeur.trim() : null);

/** Lieux d'un fichier dont la position est relevée : jamais le centre d'une commune, qui donnerait une fausse distance. */
export function lieuxPrecis({ lignes, geometries }: Pick<Table, "lignes" | "geometries">, garder: (ligne: Ligne) => boolean = () => true): Lieu[] {
  return lignes.flatMap((ligne, indice) => {
    if (ligne.geo_precision === "approximate" || ligne.doublon_probable || ligne.osm_absent_depuis || !garder(ligne)) return [];
    // Un GeoJSON (plages) porte ses positions dans `geometries`, jamais dans ses lignes.
    const position = positionDe(ligne, geometries?.[indice]);
    if (!position) return [];
    return [{ lon: position[0], lat: position[1], nom: texte(ligne.name_fr) ?? texte(ligne.nom_affiche) ?? texte(ligne.name), nom_ar: texte(ligne.name_ar) }];
  });
}

export type NiveauFeu = "fort" | "moyen" | "faible";
/** Part du territoire brûlée en moyenne chaque année à partir de laquelle une wilaya est « souvent » ou « parfois » touchée. */
export const SEUILS_FEU_PCT = { fort: 0.25, moyen: 0.05 } as const;

export interface FeuWilaya {
  niveau: NiveauFeu;
  /** Hectares brûlés en moyenne par an. */
  ha_par_an: number;
}

const FichierBrule = z.object({ latest_month: z.string(), wilayas: z.array(z.object({ code: z.number(), months: z.record(z.string(), z.number()) })) });

/** Surfaces brûlées (NASA MODIS) par wilaya, en moyenne sur les années complètes, rapportées à la surface de la wilaya. */
export function feuxParWilaya(brut: unknown, surfaces: Map<string, number>): { feux: Map<string, FeuWilaya>; debut: number; fin: number } {
  const { latest_month, wilayas } = FichierBrule.parse(brut);
  const [annee, mois] = latest_month.split("-").map(Number);
  const debut = 2001;
  const fin = mois === 12 ? annee : annee - 1;
  const feux = new Map<string, FeuWilaya>();
  for (const { code, months } of wilayas) {
    const cle = codeWilaya(code);
    const surface = cle ? surfaces.get(cle) : undefined;
    if (!cle || !surface) continue;
    let total = 0;
    for (const [m, ha] of Object.entries(months)) if (Number(m.slice(0, 4)) <= fin) total += ha;
    const parAn = total / (fin - debut + 1);
    const pct = parAn / surface; // 1 km² = 100 ha : hectares / km² = pourcentage.
    feux.set(cle, { niveau: pct >= SEUILS_FEU_PCT.fort ? "fort" : pct >= SEUILS_FEU_PCT.moyen ? "moyen" : "faible", ha_par_an: Math.round(parAn) });
  }
  return { feux, debut, fin };
}

export type Priorite = "haute" | "moyenne" | "normale";
export interface Raisons {
  ecole_m: number | null;
  sante_m: number | null;
  plage_m: number | null;
  feu: NiveauFeu | null;
  point_chaud: boolean;
}

/** Points de chaque critère. Le total est sur 100 ; la page affiche ce même barème, à changer des deux côtés. */
export const BAREME = {
  ecole: [[100, 50], [200, 40], [500, 20]],
  sante: [[200, 15], [500, 8]],
  plage: [[500, 10]],
  feu: { fort: 20, moyen: 10, faible: 0 },
  point_chaud: 5,
} as const;
export const SEUILS_PRIORITE = { haute: 60, moyenne: 40 } as const;
export const RAYON_ECOLE_M = 500;

const paliers = (distance: number | null, liste: readonly (readonly [number, number])[]) => (distance === null ? 0 : (liste.find(([max]) => distance <= max)?.[1] ?? 0));

export function noter(r: Raisons): { score: number; priorite: Priorite } {
  const score =
    paliers(r.ecole_m, BAREME.ecole) +
    paliers(r.sante_m, BAREME.sante) +
    paliers(r.plage_m, BAREME.plage) +
    (r.feu ? BAREME.feu[r.feu] : 0) +
    (r.point_chaud ? BAREME.point_chaud : 0);
  return { score, priorite: score >= SEUILS_PRIORITE.haute ? "haute" : score >= SEUILS_PRIORITE.moyenne ? "moyenne" : "normale" };
}

// ---------------------------------------------------------------- Communes

type Anneau = number[][];
export interface ContourCommune {
  nom: string;
  nom_ar: string | null;
  code_wilaya: string;
  wilaya: string;
  wilaya_ar: string | null;
  population: number | null;
  polygones: Anneau[][];
  cadre: Cadre;
}

export function contoursCommunes(table: { lignes: Ligne[]; geometries?: ({ type: string; coordinates?: unknown } | null)[] | null }): ContourCommune[] {
  return table.lignes.flatMap((ligne, indice) => {
    const geometrie = table.geometries?.[indice];
    const code = codeWilaya(ligne.code_wilaya);
    const nom = texte(ligne.commune);
    if (!geometrie || !code || !nom) return [];
    const polygones = geometrie.type === "Polygon" ? [geometrie.coordinates as Anneau[]] : geometrie.type === "MultiPolygon" ? (geometrie.coordinates as Anneau[][]) : [];
    if (polygones.length === 0) return [];
    const cadre: Cadre = [Infinity, Infinity, -Infinity, -Infinity];
    for (const polygone of polygones)
      for (const [x, y] of polygone[0]) {
        cadre[0] = Math.min(cadre[0], x);
        cadre[1] = Math.min(cadre[1], y);
        cadre[2] = Math.max(cadre[2], x);
        cadre[3] = Math.max(cadre[3], y);
      }
    const population = Number(ligne.population_2025);
    return [{ nom, nom_ar: texte(ligne.commune_ar), code_wilaya: code, wilaya: texte(ligne.wilaya) ?? code, wilaya_ar: texte(ligne.wilaya_ar), population: population > 0 ? population : null, polygones, cadre }];
  });
}

const dansAnneau = (x: number, y: number, anneau: Anneau) => {
  let dedans = false;
  for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
    const [xi, yi] = anneau[i];
    const [xj, yj] = anneau[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
};
export const communeDuPoint = (communes: ContourCommune[], x: number, y: number): ContourCommune | null =>
  communes.find(
    ({ cadre: [o, s, e, n], polygones }) =>
      x >= o && x <= e && y >= s && y <= n && polygones.some((polygone) => dansAnneau(x, y, polygone[0]) && !polygone.slice(1).some((trou) => dansAnneau(x, y, trou)))
  ) ?? null;

// ---------------------------------------------------------------- Croisement

/** Deux signalements à moins de 25 m l'un de l'autre décrivent le même dépôt (précision d'un téléphone). */
const RAYON_MEME_DEPOT_M = 25;

export interface Depot {
  /** Signalement le plus récent : c'est lui qui donne la position et la date. */
  principal: SignalementTwiza;
  nombre: number;
  confirmations: number;
  action_prevue: boolean;
}

/** Regroupe les signalements encore ouverts d'un même dépôt. */
export function regrouperDepots(signalements: SignalementTwiza[]): Depot[] {
  const ouverts = signalements
    .filter((s) => ["open", "scheduled"].includes(s.cleanupStatus ?? "open"))
    .sort((a, b) => (b.capturedAt ?? "").localeCompare(a.capturedAt ?? ""));
  const cases = new Map<string, Depot[]>();
  const depots: Depot[] = [];
  const pas = 0.001;
  for (const s of ouverts) {
    const x = Math.floor(s.lng / pas);
    const y = Math.floor(s.lat / pas);
    let trouve: Depot | undefined;
    for (let i = -1; i <= 1 && !trouve; i++)
      for (let k = -1; k <= 1 && !trouve; k++)
        trouve = cases.get(`${x + i}:${y + k}`)?.find((d) => distanceM(s.lng, s.lat, d.principal.lng, d.principal.lat) <= RAYON_MEME_DEPOT_M);
    if (trouve) {
      trouve.nombre++;
      trouve.confirmations += s.confirmationsCount ?? 0;
      trouve.action_prevue ||= s.cleanupStatus === "scheduled";
      continue;
    }
    const depot: Depot = { principal: s, nombre: 1, confirmations: s.confirmationsCount ?? 0, action_prevue: s.cleanupStatus === "scheduled" };
    depots.push(depot);
    const cle = `${x}:${y}`;
    cases.set(cle, [...(cases.get(cle) ?? []), depot]);
  }
  return depots;
}

export interface DonneesCroisees {
  ecoles: Lieu[];
  sante: Lieu[];
  plages: Lieu[];
  pointsChauds: Lieu[];
  communes: ContourCommune[];
  feux: Map<string, FeuWilaya>;
}

export interface PointCarte {
  lon: number;
  lat: number;
  signale_le: string | null;
  /** Signalements du même dépôt (moins de 25 m). */
  signalements: number;
  confirmations: number;
  /** Une action de nettoyage est déjà prévue sur Twiza. */
  action_prevue: boolean;
  score: number;
  priorite: Priorite;
  ecole: { nom: string | null; nom_ar: string | null; lon: number; lat: number; distance_m: number; nombre_500m: number } | null;
  sante: { nom: string | null; nom_ar: string | null; distance_m: number } | null;
  plage: { nom: string | null; distance_m: number } | null;
  feu: FeuWilaya | null;
  point_chaud: boolean;
  commune: { nom: string; nom_ar: string | null; population: number | null } | null;
  wilaya: { code: string; nom: string; nom_ar: string | null } | null;
}

const cinqDecimales = (n: number) => Math.round(n * 1e5) / 1e5;
/** Distance affichée : les positions viennent de téléphones, les dizaines de mètres suffisent. */
const arrondie = (m: number) => Math.max(10, Math.round(m / 10) * 10);

/** Dépôts situés en Algérie, avec leurs raisons et leur priorité, du plus au moins prioritaire. */
export function croiser(signalements: SignalementTwiza[], donnees: DonneesCroisees): PointCarte[] {
  const ecoles = new IndexLieux(donnees.ecoles);
  const sante = new IndexLieux(donnees.sante);
  const plages = new IndexLieux(donnees.plages);
  const chauds = new IndexLieux(donnees.pointsChauds);
  return regrouperDepots(signalements)
    .flatMap(({ principal: s, nombre, confirmations, action_prevue }): PointCarte[] => {
      const commune = communeDuPoint(donnees.communes, s.lng, s.lat);
      if (!commune) return [];
      const prochesEcoles = ecoles.proches(s.lng, s.lat, RAYON_ECOLE_M);
      const [prochSante] = sante.proches(s.lng, s.lat, 500);
      const [prochPlage] = plages.proches(s.lng, s.lat, 500);
      const feu = donnees.feux.get(commune.code_wilaya) ?? null;
      const pointChaud = chauds.proches(s.lng, s.lat, 1500).length > 0;
      const note = noter({
        ecole_m: prochesEcoles[0]?.distance ?? null,
        sante_m: prochSante?.distance ?? null,
        plage_m: prochPlage?.distance ?? null,
        feu: feu?.niveau ?? null,
        point_chaud: pointChaud,
      });
      const premiere = prochesEcoles[0];
      return [
        {
          lon: cinqDecimales(s.lng),
          lat: cinqDecimales(s.lat),
          signale_le: s.capturedAt && !Number.isNaN(Date.parse(s.capturedAt)) ? new Date(s.capturedAt).toISOString().slice(0, 10) : null,
          signalements: nombre,
          confirmations,
          action_prevue,
          ...note,
          ecole: premiere ? { nom: premiere.lieu.nom, nom_ar: premiere.lieu.nom_ar, lon: cinqDecimales(premiere.lieu.lon), lat: cinqDecimales(premiere.lieu.lat), distance_m: arrondie(premiere.distance), nombre_500m: prochesEcoles.length } : null,
          sante: prochSante ? { nom: prochSante.lieu.nom, nom_ar: prochSante.lieu.nom_ar, distance_m: arrondie(prochSante.distance) } : null,
          plage: prochPlage ? { nom: prochPlage.lieu.nom, distance_m: arrondie(prochPlage.distance) } : null,
          feu,
          point_chaud: pointChaud,
          commune: { nom: commune.nom, nom_ar: commune.nom_ar, population: commune.population },
          wilaya: { code: commune.code_wilaya, nom: commune.wilaya, nom_ar: commune.wilaya_ar },
        },
      ];
    })
    .sort((a, b) => b.score - a.score || b.signalements + b.confirmations - a.signalements - a.confirmations || (b.signale_le ?? "").localeCompare(a.signale_le ?? ""));
}

// ---------------------------------------------------------------- Lecture et rangement

export interface CarteTwiza {
  /** Date de lecture des signalements sur Twiza. */
  lu_le: string;
  periode_feux: { debut: number; fin: number };
  points: PointCarte[];
}

/** Numéro à augmenter quand le calcul change : la carte rangée est alors refaite tout de suite. */
const CLE = "exports/twiza/carte-v2.json";
const FRAICHEUR_MS = 6 * 3600_000;
/** Après un échec, on ne redemande rien à Twiza pendant ce temps. */
const PAUSE_ECHEC_MS = 15 * 60_000;
/** Au-delà, des points chauds « des sept derniers jours » n'ont plus de sens : ils sont ignorés. */
const AGE_MAX_POINTS_CHAUDS_MS = 10 * 86_400_000;

async function appelerTwiza([o, s, e, n]: Cadre): Promise<unknown> {
  const url = `https://www.twiza.dz/api/map/points?w=${o}&s=${s}&e=${e}&n=${n}&z=18`;
  const reponse = await fetch(url, { headers: { "User-Agent": "data-dz (https://data-dz.com)", Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (!reponse.ok) throw new Error(`Twiza a répondu ${reponse.status}`);
  return reponse.json();
}

async function lireBrut(slug: string, nom: string): Promise<unknown> {
  const resultat = await chargerFicheInterne(slug);
  const fichier = resultat?.fichiers.find((f) => nomFichier(f) === nom && f.format === "json");
  const reponse = fichier ? await lireObjet(fichier.cle_stockage) : null;
  if (!reponse) throw new Error(`Fichier ${slug}/${nom} introuvable`);
  return reponse.json();
}

/** Points chauds de la NASA, seulement s'ils datent de moins de dix jours. Facultatifs : leur absence n'arrête rien. */
async function lirePointsChauds(): Promise<Lieu[]> {
  try {
    const { table } = await lireTableDonnee("wildfires", "wildfires");
    const limite = Date.now() - AGE_MAX_POINTS_CHAUDS_MS;
    return lieuxPrecis(table, (ligne) => Date.parse(String(ligne.date_utc)) >= limite);
  } catch (erreur) {
    console.error("twiza: points chauds ignorés", erreur);
    return [];
  }
}

async function calculer(): Promise<CarteTwiza> {
  // Twiza d'abord : s'il ne répond pas, inutile de lire nos fichiers.
  const signalements = await lireSignalements(appelerTwiza);
  if (signalements.length === 0) throw new Error("Twiza n'a renvoyé aucun signalement");
  const [ecoles, sante, plages, communes, brule, pointsChauds] = await Promise.all([
    lireTableDonnee("ecoles", "ecoles"),
    lireTableDonnee("sante", "sante"),
    lireTableDonnee("plages", "beaches"),
    lireTableDonnee("population-communes", "population-communes"),
    lireBrut("divisions-administratives", "burned-area"),
    lirePointsChauds(),
  ]);
  const surfaces = new Map<string, number>();
  for (const ligne of communes.table.lignes) {
    const code = codeWilaya(ligne.code_wilaya);
    if (code) surfaces.set(code, (surfaces.get(code) ?? 0) + (Number(ligne.surface_km2) || 0));
  }
  const { feux, debut, fin } = feuxParWilaya(brule, surfaces);
  const points = croiser(signalements, {
    ecoles: lieuxPrecis(ecoles.table),
    sante: lieuxPrecis(sante.table),
    plages: lieuxPrecis(plages.table),
    pointsChauds,
    communes: contoursCommunes(communes.table),
    feux,
  });
  return { lu_le: new Date().toISOString(), periode_feux: { debut, fin }, points };
}

let enMemoire: CarteTwiza | null = null;
let prochainEssai = 0;
let enCours: Promise<CarteTwiza> | null = null;
const estFraiche = (carte: CarteTwiza | null): carte is CarteTwiza => carte !== null && Date.now() - Date.parse(carte.lu_le) < FRAICHEUR_MS;

/** Carte de moins de 6 heures ; si Twiza est injoignable, la dernière connue, avec sa vraie date. */
export async function chargerCarteTwiza(): Promise<CarteTwiza> {
  if (estFraiche(enMemoire)) return enMemoire;
  enCours ??= (async () => {
    const rangee = (await lireObjet(CLE).then((r) => r?.json()).catch(() => null)) as CarteTwiza | null | undefined;
    if (rangee?.points?.length) enMemoire = rangee;
    if (estFraiche(enMemoire)) return enMemoire;
    if (Date.now() >= prochainEssai) {
      try {
        const carte = await calculer();
        enMemoire = carte;
        await ecrireObjet(CLE, JSON.stringify(carte), "application/json", "private, no-store").catch((erreur) => console.error("twiza: carte non rangée", erreur));
        return carte;
      } catch (erreur) {
        prochainEssai = Date.now() + PAUSE_ECHEC_MS;
        console.error("twiza: lecture impossible", erreur);
      }
    }
    if (enMemoire) return enMemoire;
    throw new ErreurApi(503, "cleanup_map_unavailable", "La carte des dépôts à nettoyer est indisponible. Réessayez dans quelques minutes.");
  })().finally(() => {
    enCours = null;
  });
  return enCours;
}

/** Trois chiffres pour la carte de l'accueil et l'en-tête de la page, sans télécharger tous les points. */
export const resumerCarte = ({ lu_le, points }: CarteTwiza) => ({
  lu_le,
  depots: points.length,
  priorite_haute: points.filter((p) => p.priorite === "haute").length,
  wilayas: new Set(points.flatMap((p) => (p.wilaya ? [p.wilaya.code] : []))).size,
});
