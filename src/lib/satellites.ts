import { z } from "zod";
import { ErreurApi } from "./erreurs.js";
import { ecrireObjet, lireObjet } from "./r2.js";

/**
 * Orbites des satellites algériens, pour le globe de la fiche `satellites-algeriens` : le site calcule leur position à
 * chaque instant avec le modèle SGP4. Orbites publiques (US Space Force) lues sur SatNOGS, le réseau ouvert de stations
 * de radioamateurs : une petite requête par satellite, toutes les 8 heures, rangées dans R2. Le navigateur ne contacte
 * jamais SatNOGS. Données SatNOGS sous CC BY-SA 4.0.
 * (CelesTrak, plus connu, coupait la connexion lors de nos essais depuis un serveur, en décembre 2026.)
 */

/** Numéros du catalogue spatial suivis par SatNOGS. La fiche de chacun est dans `scripts/satellites/satellites.ts`. */
export const SUIVIS = [36798, 41785, 41786, 41789, 67474, 67646] as const;
/**
 * Satellites géostationnaires : toujours au-dessus du même point de l'équateur, leur position orbitale suffit.
 * Alcomsat-1 : 24,8° Ouest, position attribuée à l'Algérie.
 */
export const FIXES: Readonly<Record<number, { nom: string; longitude: number }>> = { 43039: { nom: "ALCOMSAT 1", longitude: -24.8 } };

export interface Orbite {
  norad: number;
  nom: string;
  /** Les deux lignes de l'orbite (format TLE) ; `null` pour un satellite géostationnaire. */
  tle: [string, string] | null;
  longitude_fixe: number | null;
  /** Date de l'orbite, en temps universel. */
  relevee_le: string | null;
}

/** Somme de contrôle d'une ligne : chaque chiffre compte pour lui-même, chaque « - » pour un. */
const controle = (ligne: string) => [...ligne.slice(0, 68)].reduce((s, c) => s + (c === "-" ? 1 : /\d/.test(c) ? Number(c) : 0), 0) % 10;
const ligneValide = (ligne: string, numero: 1 | 2, norad: number) =>
  ligne.length === 69 && ligne.startsWith(`${numero} `) && Number(ligne.slice(2, 7)) === norad && controle(ligne) === Number(ligne[68]);

const Reponse = z.array(z.object({ tle0: z.string(), tle1: z.string(), tle2: z.string() }));

/** Orbite lue dans une réponse de SatNOGS ; `null` si elle est absente ou abîmée, jamais une orbite douteuse. */
export function lireOrbite(brut: unknown, norad: number): Orbite | null {
  const [premier] = Reponse.parse(brut);
  if (!premier || !ligneValide(premier.tle1, 1, norad) || !ligneValide(premier.tle2, 2, norad)) return null;
  const annee = 2000 + Number(premier.tle1.slice(18, 20));
  const releveeLe = new Date(Date.UTC(annee, 0, 1) + (Number(premier.tle1.slice(20, 32)) - 1) * 86_400_000);
  return { norad, nom: premier.tle0.replace(/^0 /, "").trim(), tle: [premier.tle1, premier.tle2], longitude_fixe: null, relevee_le: releveeLe.toISOString() };
}

const orbitesFixes = (): Orbite[] => Object.entries(FIXES).map(([norad, { nom, longitude }]) => ({ norad: Number(norad), nom, tle: null, longitude_fixe: longitude, relevee_le: null }));

const RAYON_TERRE_KM = 6378.137;
const MU = 398600.4418;
/** Un tour des étoiles à la Terre : la durée d'un tour d'un satellite géostationnaire. */
const TOURS_FIXE = 1.0027379;

/** Altitude moyenne, durée d'un tour et vitesse, d'après le nombre de tours par jour (troisième loi de Kepler). */
export function decrireOrbite({ tle }: Pick<Orbite, "tle">) {
  const [inclinaison, excentricite, tours] = tle ? [Number(tle[1].slice(8, 16)), Number(`0.${tle[1].slice(26, 33)}`), Number(tle[1].slice(52, 63))] : [0, 0, TOURS_FIXE];
  const periode = 86400 / tours;
  const demiAxe = Math.cbrt(MU * (periode / (2 * Math.PI)) ** 2);
  return {
    altitude_km: Math.round(demiAxe - RAYON_TERRE_KM),
    altitude_min_km: Math.round(demiAxe * (1 - excentricite) - RAYON_TERRE_KM),
    altitude_max_km: Math.round(demiAxe * (1 + excentricite) - RAYON_TERRE_KM),
    periode_minutes: Math.round(periode / 6) / 10,
    tours_par_jour: Math.round(tours * 100) / 100,
    vitesse_km_h: Math.round((Math.sqrt(MU / demiAxe) * 3600) / 100) * 100,
    inclinaison_deg: Math.round(inclinaison * 10) / 10,
  };
}

/** Orbites de tous les satellites suivis, l'une après l'autre. Une orbite illisible est laissée de côté et signalée. */
export async function lireSatnogs(appeler: typeof fetch = fetch): Promise<Orbite[]> {
  const orbites: Orbite[] = [];
  for (const norad of SUIVIS) {
    const reponse = await appeler(`https://db.satnogs.org/api/tle/?format=json&norad_cat_id=${norad}`, {
      headers: { "User-Agent": "data-dz (https://data-dz.com)", Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!reponse.ok) throw new Error(`SatNOGS a répondu ${reponse.status} pour ${norad}`);
    const orbite = lireOrbite(await reponse.json(), norad);
    if (orbite) orbites.push(orbite);
    else console.warn(`satellites: orbite ${norad} absente ou illisible`);
  }
  if (orbites.length === 0) throw new Error("SatNOGS n'a renvoyé aucune orbite");
  return [...orbites, ...orbitesFixes()];
}

export interface OrbitesAlgeriennes {
  /** Date de lecture sur SatNOGS. */
  lu_le: string;
  satellites: Orbite[];
}

const CLE = "exports/satellites/orbites-v1.json";
const FRAICHEUR_MS = 8 * 3600_000;
/** Après un échec, on ne redemande rien à SatNOGS pendant ce temps. */
const PAUSE_ECHEC_MS = 30 * 60_000;

let enMemoire: OrbitesAlgeriennes | null = null;
let prochainEssai = 0;
let enCours: Promise<OrbitesAlgeriennes> | null = null;
const estFraiche = (orbites: OrbitesAlgeriennes) => Date.now() - Date.parse(orbites.lu_le) < FRAICHEUR_MS;

/** Orbites de moins de 8 heures ; si SatNOGS est injoignable, les dernières connues, avec leur vraie date. */
export async function chargerOrbites(): Promise<OrbitesAlgeriennes> {
  if (enMemoire && estFraiche(enMemoire)) return enMemoire;
  enCours ??= (async () => {
    const rangees = (await lireObjet(CLE).then((r) => r?.json()).catch(() => null)) as OrbitesAlgeriennes | null | undefined;
    if (rangees?.satellites?.length) enMemoire = rangees;
    if (enMemoire && estFraiche(enMemoire)) return enMemoire;
    if (Date.now() >= prochainEssai) {
      try {
        const lues = await lireSatnogs();
        // Un satellite absent de cette lecture garde sa dernière orbite connue.
        const absentes = (enMemoire?.satellites ?? []).filter((ancienne) => !lues.some((o) => o.norad === ancienne.norad));
        enMemoire = { lu_le: new Date().toISOString(), satellites: [...lues, ...absentes] };
        await ecrireObjet(CLE, JSON.stringify(enMemoire), "application/json", "private, no-store").catch((erreur) => console.error("satellites: orbites non rangées", erreur));
        return enMemoire;
      } catch (erreur) {
        prochainEssai = Date.now() + PAUSE_ECHEC_MS;
        console.error("satellites: lecture impossible", erreur);
      }
    }
    if (enMemoire) return enMemoire;
    throw new ErreurApi(503, "satellites_unavailable", "Les orbites des satellites sont indisponibles. Réessayez plus tard.");
  })().finally(() => {
    enCours = null;
  });
  return enCours;
}
