import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import type { Context, MiddlewareHandler } from "hono";
import { lireConfig } from "../config.js";
import { ErreurApi } from "../lib/erreurs.js";

/**
 * Limites par adresse IP et par famille de routes (fenêtre fixe de 60 s).
 * Les réponses servies par le cache CDN de Vercel n'atteignent pas la fonction et ne comptent donc pas :
 * ces limites ne visent que les requêtes réellement calculées.
 */
export const LIMITES = {
  lecture: { requetes: 120, fenetre: 60 },
  donnees: { requetes: 30, fenetre: 60 },
  telechargement: { requetes: 30, fenetre: 60 },
  // Un modèle 3D se lit par petites tuiles : une centaine à l'ouverture, puis à chaque déplacement (presque toutes en cache CDN).
  tuiles: { requetes: 1_500, fenetre: 60 },
  admin: { requetes: 60, fenetre: 60 },
  // Une adresse IP est souvent partagée (réseau mobile, campus) : le coût, lui, est tenu par le budget et le quota par membre.
  assistant: { requetes: 30, fenetre: 60 },
  compte: { requetes: 10, fenetre: 60 },
  // Claude et ChatGPT appellent depuis quelques adresses communes à tous leurs utilisateurs, avec 5 à 8 requêtes par question.
  connecteur: { requetes: 300, fenetre: 60 },
} as const;

export type FamilleLimite = keyof typeof LIMITES;

/**
 * Familles comptées dans Redis, donc communes à toutes les instances : celles qui coûtent de l'argent, envoient un
 * email ou touchent à l'administration. Les autres (lecture publique) sont comptées en mémoire, instance par instance :
 * l'offre gratuite d'Upstash (500 000 commandes par mois) ne suffit pas à compter toutes les lectures.
 */
export const FAMILLES_REDIS: ReadonlySet<FamilleLimite> = new Set<FamilleLimite>(["assistant", "compte", "admin"]);

/** Adresses suivies au plus par un limiteur en mémoire. */
export const TAILLE_MAX_MEMOIRE = 10_000;

/** Au-delà, Redis est considéré en panne : le visiteur n'attend pas. */
const DELAI_REDIS_MS = 1_000;

/** Après un échec de Redis, durée pendant laquelle il n'est plus appelé. */
const PAUSE_REDIS_MS = 60_000;

interface Verdict {
  succes: boolean;
  limite: number;
  restant: number;
  /** Instant de remise à zéro (ms depuis l'epoch). */
  reinitialisation: number;
}

type Limiteur = (identifiant: string) => Promise<Verdict>;

type Compteurs = Map<string, { nombre: number; fin: number }>;

/**
 * Fenêtre fixe en mémoire, propre à chaque instance Vercel : la limite réelle est donc approximative.
 * Un compteur neuf va toujours à la fin de la Map et toutes les fenêtres ont la même durée : le premier est le plus
 * ancien. On retire les expirés, puis le plus ancien si la mémoire est pleine, sans jamais parcourir toute la Map.
 */
export function limiteurMemoire(requetes: number, fenetre: number, compteurs: Compteurs = new Map()): Limiteur {
  return async (identifiant) => {
    const maintenant = Date.now();
    let compteur = compteurs.get(identifiant);
    if (!compteur || compteur.fin <= maintenant) {
      compteurs.delete(identifiant);
      for (const [cle, { fin }] of compteurs) {
        if (fin > maintenant && compteurs.size < TAILLE_MAX_MEMOIRE) break;
        compteurs.delete(cle);
      }
      compteur = { nombre: 0, fin: maintenant + fenetre * 1000 };
      compteurs.set(identifiant, compteur);
    }
    compteur.nombre += 1;
    return {
      succes: compteur.nombre <= requetes,
      limite: requetes,
      restant: Math.max(0, requetes - compteur.nombre),
      reinitialisation: compteur.fin,
    };
  };
}

class DelaiDepasse extends Error {}

function limiteurRedis(redis: Redis, famille: FamilleLimite, requetes: number, fenetre: number): Limiteur {
  const limiteur = new Ratelimit({
    redis,
    // Fenêtre fixe : 2 commandes par requête, au lieu de 4 pour une fenêtre glissante.
    limiter: Ratelimit.fixedWindow(requetes, `${fenetre} s`),
    prefix: `data-dz-api:v2:${famille}`,
    ephemeralCache: new Map(),
    analytics: false,
    timeout: DELAI_REDIS_MS,
  });
  return async (identifiant) => {
    const resultat = await limiteur.limit(identifiant);
    // Délai dépassé : la bibliothèque ne lève pas d'erreur, elle laisse passer (`success: true`, `reason: "timeout"`).
    if (resultat.reason === "timeout") throw new DelaiDepasse();
    return { succes: resultat.success, limite: resultat.limit, restant: resultat.remaining, reinitialisation: resultat.reset };
  };
}

/** État de Redis, commun aux familles : elles partagent la même base. */
const panneRedis = { enCours: false, reprise: 0 };

/** Cause courte pour les journaux. Jamais le message d'origine : il contient la commande, donc l'adresse IP du visiteur. */
function causePanne(erreur: unknown): string {
  if (erreur instanceof DelaiDepasse) return "délai dépassé";
  const message = erreur instanceof Error ? erreur.message : "";
  if (/max requests limit exceeded/i.test(message)) return "quota de commandes Upstash épuisé";
  if (/WRONGPASS|NOPERM|unauthorized/i.test(message)) return "accès refusé, jeton Upstash à vérifier";
  return erreur instanceof Error ? erreur.name : "erreur inconnue";
}

/** Une seule ligne de journal par panne, même si elle dure. */
function noterPanne(erreur: unknown): void {
  panneRedis.reprise = Date.now() + PAUSE_REDIS_MS;
  if (panneRedis.enCours) return;
  panneRedis.enCours = true;
  console.error(`limite-debit: Redis indisponible (${causePanne(erreur)}), limite tenue en mémoire`);
}

/** Redis, ou le limiteur en mémoire tant que Redis est en panne : la limite s'applique toujours. */
function avecSecours(principal: Limiteur, secours: Limiteur): Limiteur {
  return async (identifiant) => {
    const essai = panneRedis.enCours;
    if (essai) {
      if (Date.now() < panneRedis.reprise) return secours(identifiant);
      // La pause est finie : cette requête essaie Redis, les autres restent sur le secours en attendant sa réponse.
      panneRedis.reprise = Date.now() + PAUSE_REDIS_MS;
    }
    try {
      const verdict = await principal(identifiant);
      if (essai) panneRedis.enCours = false;
      return verdict;
    } catch (erreur) {
      noterPanne(erreur);
      return secours(identifiant);
    }
  };
}

const limiteurs = new Map<FamilleLimite, Limiteur>();

function creerLimiteur(famille: FamilleLimite): Limiteur {
  const { requetes, fenetre } = LIMITES[famille];
  const memoire = limiteurMemoire(requetes, fenetre);
  if (!FAMILLES_REDIS.has(famille)) return memoire;
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = lireConfig();
  if (!url || !token) return memoire;
  try {
    // `retry: false` : une seule nouvelle tentative, immédiate. Les 5 par défaut dureraient bien plus que le délai.
    return avecSecours(limiteurRedis(new Redis({ url, token, retry: false }), famille, requetes, fenetre), memoire);
  } catch (erreur) {
    // Adresse Upstash mal écrite.
    noterPanne(erreur);
    return memoire;
  }
}

function limiteurPour(famille: FamilleLimite): Limiteur {
  let limiteur = limiteurs.get(famille);
  if (!limiteur) {
    limiteur = creerLimiteur(famille);
    limiteurs.set(famille, limiteur);
  }
  return limiteur;
}

/** Adresse du client. Sur Vercel, `x-real-ip` est posé par la plateforme (non falsifiable par le client). */
export function adresseClient(c: Context): string {
  return (
    c.req.header("x-real-ip") ??
    c.req.header("x-vercel-forwarded-for")?.split(",")[0]?.trim() ??
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
    "inconnue"
  );
}

/**
 * Clé de comptage : l'adresse IPv4, ou le préfixe /64 d'une adresse IPv6 (un seul abonné dispose
 * souvent de tout un /64 et pourrait sinon changer d'adresse à chaque requête).
 */
export function cleLimite(adresse: string): string {
  if (!adresse.includes(":")) return adresse;
  const [debut, fin = ""] = adresse.toLowerCase().split("::");
  const groupesDebut = debut ? debut.split(":") : [];
  const groupesFin = fin ? fin.split(":") : [];
  const zeros = Array(Math.max(0, 8 - groupesDebut.length - groupesFin.length)).fill("0");
  const groupes = adresse.includes("::") ? [...groupesDebut, ...zeros, ...groupesFin] : groupesDebut;
  return `${groupes.slice(0, 4).map((groupe) => groupe.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

export function limiteDebit(famille: FamilleLimite): MiddlewareHandler {
  return async (c, next) => {
    const { fenetre } = LIMITES[famille];
    const verdict = await limiteurPour(famille)(cleLimite(adresseClient(c)));
    const secondesRestantes = Math.max(0, Math.ceil((verdict.reinitialisation - Date.now()) / 1000));
    // En-têtes du brouillon IETF « RateLimit header fields for HTTP ».
    c.header("RateLimit-Policy", `${verdict.limite};w=${fenetre}`);
    c.header("RateLimit", `limit=${verdict.limite}, remaining=${verdict.restant}, reset=${secondesRestantes}`);
    if (!verdict.succes) {
      c.header("Retry-After", String(Math.max(1, secondesRestantes)));
      throw new ErreurApi(429, "rate_limited", `Trop de requêtes : ${verdict.limite} par ${fenetre} s maximum. Réessayez dans ${secondesRestantes} s.`);
    }
    await next();
  };
}
