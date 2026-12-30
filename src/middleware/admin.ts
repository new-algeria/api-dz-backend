import { createHash, timingSafeEqual } from "node:crypto";
import { createMiddleware } from "hono/factory";
import { lireConfig } from "../config.js";
import { ErreurApi } from "../lib/erreurs.js";
import { aLaPermission, droitsMembre, permissionRequise } from "../lib/permissions.js";
import { supabasePublic } from "../lib/supabase.js";
import type { Acteur, EnvApp } from "../types.js";

const nonAutorise = () => new ErreurApi(401, "unauthorized", "Authentification requise.");

function egaliteSure(a: string, b: string): boolean {
  const tamponA = Buffer.from(a);
  const tamponB = Buffer.from(b);
  return tamponA.length === tamponB.length && timingSafeEqual(tamponA, tamponB);
}

/** Une tuile d'un modèle 3D privé : une vue en demande une centaine d'un coup. */
export const estLectureTuile = (chemin: string) => /^\/v1\/admin\/datasets\/[^/]+\/3d\/[^/]+\/[^/]+\/[^/]+$/.test(chemin);

/** Vérifie la session auprès de Supabase Auth, puis les droits du membre. */
async function verifierSession(jeton: string, chemin: string): Promise<Acteur> {
  const { data, error } = await supabasePublic().auth.getUser(jeton);
  if (error || !data.user) throw nonAutorise();
  const droits = await droitsMembre(data.user.id);
  if (!aLaPermission(droits, permissionRequise(chemin))) {
    throw new ErreurApi(403, "forbidden", "Réservé aux administrateurs.");
  }
  return { type: "admin", id: data.user.id, ...droits };
}

/**
 * Sessions acceptées récemment, pour les tuiles 3D seulement : sans cela, chaque tuile ferait deux appels à Supabase.
 * Empreinte du jeton, jamais le jeton. Un refus n'est pas gardé ; un droit retiré cesse de valoir au bout d'une minute.
 */
const sessionsTuiles = new Map<string, { acteur: Promise<Acteur>; fin: number }>();
const DUREE_SESSION_TUILE_MS = 60_000;

function verifierSessionTuile(jeton: string, chemin: string): Promise<Acteur> {
  const cle = createHash("sha256").update(jeton).digest("hex");
  const connue = sessionsTuiles.get(cle);
  if (connue && connue.fin > Date.now()) return connue.acteur;
  const acteur = verifierSession(jeton, chemin);
  if (sessionsTuiles.size > 50) sessionsTuiles.clear();
  sessionsTuiles.set(cle, { acteur, fin: Date.now() + DUREE_SESSION_TUILE_MS });
  acteur.catch(() => sessionsTuiles.delete(cle));
  return acteur;
}

/**
 * Routes d'administration : `Authorization: Bearer <jeton>` où le jeton est
 * - soit la session Supabase d'un membre (vérifiée auprès de Supabase Auth) qui est admin, ou dont le rôle porte
 *   la permission de la route (`permissionRequise` : `synchro.gerer` pour `/v1/admin/sync`, sinon `donnees.gerer`),
 * - soit `CLE_SYNCHRO`, réservée aux scripts de synchronisation (GeoAlgeria, OpenStreetMap).
 */
export const exigerAdmin = createMiddleware<EnvApp>(async (c, next) => {
  const jeton = c.req.header("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!jeton) throw nonAutorise();

  const { CLE_SYNCHRO } = lireConfig();
  if (CLE_SYNCHRO && egaliteSure(jeton, CLE_SYNCHRO)) {
    c.set("acteur", { type: "synchro" });
    return next();
  }

  const chemin = c.req.path;
  c.set("acteur", await (estLectureTuile(chemin) ? verifierSessionTuile : verifierSession)(jeton, chemin));
  await next();
});
