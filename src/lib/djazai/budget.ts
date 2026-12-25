import { lireConfig } from "../../config.js";
import { ErreurApi } from "../erreurs.js";
import { supabaseAdmin } from "../supabase.js";
import { budgetAtteint } from "./fournisseur.js";

/**
 * Budget du mois (migration data-dz 20270107000077) : le coût maximal d'une question est réservé avant l'appel, puis
 * corrigé avec le coût réel. Deux questions simultanées ne peuvent donc pas dépasser ensemble le plafond.
 * Si le compteur est indisponible, aucun appel payant ne part.
 */

/** Réserve par question : au-dessus du pire cas mesurable (4 tours, contexte et sorties au maximum), pour ne jamais sous-compter. */
export const RESERVE_PAR_QUESTION = 0.02;

export type ModeReponse = "modele" | "directe" | "memoire";

const indisponible = (erreur: { code?: string; message?: string }) => {
  console.error("DjazAI : budget indisponible", erreur.code, erreur.message);
  return new ErreurApi(503, "assistant_quota_unavailable", "Le budget DjazAI n’est pas configuré. Réessayez après la mise à jour de la base.");
};

/** Réserve le coût d'une question ; lève `assistant_budget_reached` si le plafond serait dépassé. Renvoie le mois débité. */
export async function reserverBudget(plafond: number, montant: number): Promise<string> {
  const { data, error } = await supabaseAdmin().rpc("djazai_reserver_budget", { p_montant: montant, p_plafond: plafond });
  if (error) throw indisponible(error);
  const ligne = (Array.isArray(data) ? data[0] : data) as { autorise?: boolean; mois?: string; reprise?: string } | null;
  if (!ligne || typeof ligne.autorise !== "boolean" || !ligne.mois) throw indisponible({ message: "réponse inattendue" });
  if (!ligne.autorise) throw budgetAtteint(ligne.reprise);
  return ligne.mois;
}

/** Corrige la réservation (`ecart` = coût réel − réservé) et compte la réponse. N'échoue jamais : au pire, la réserve reste comptée. */
export async function solderBudget(mois: string | null, ecart: number, mode: ModeReponse | null): Promise<void> {
  try {
    const { error } = await supabaseAdmin().rpc("djazai_solder_budget", { p_mois: mois, p_ecart: ecart, p_mode: mode });
    if (error) console.error("DjazAI : solde du budget", error.code, error.message);
  } catch (erreur) {
    console.error("DjazAI : solde du budget", erreur);
  }
}

/** Dépense du mois en dollars ; `null` si la migration manque. */
export async function depenseDuMois(): Promise<number | null> {
  try {
    const { data, error } = await supabaseAdmin().rpc("djazai_depense_du_mois");
    return error || data === null ? null : Number(data);
  } catch {
    return null;
  }
}

/** Dépense du mois (au centime) et plafond, publiés dans `/v1/stats` : choix du responsable (décembre 2026). `null` si le compteur est illisible. */
export async function budgetPublic(): Promise<{ depense_usd: number; plafond_usd: number } | null> {
  const depense = await depenseDuMois();
  return depense === null || !Number.isFinite(depense) ? null : { depense_usd: Math.round(depense * 100) / 100, plafond_usd: lireConfig().DJAZAI_BUDGET_MENSUEL };
}

/**
 * Questions auxquelles DjazAI a répondu depuis le début du compteur (décembre 2026) : par le modèle, par calcul ou
 * par la mémoire. Les réponses de `/v1/assistant/direct` (recherche du site, en cache) n'y sont pas.
 * `null` si le compteur est illisible : `/v1/stats` répond quand même.
 */
export async function questionsRepondues(): Promise<number | null> {
  try {
    const { data, error } = await supabaseAdmin().from("djazai_usage_mensuel").select("reponses_ia, reponses_directes, reponses_memoire");
    if (error) {
      console.error("DjazAI : questions répondues", error.code, error.message);
      return null;
    }
    return data.reduce((total, mois) => total + mois.reponses_ia + mois.reponses_directes + mois.reponses_memoire, 0);
  } catch (erreur) {
    console.error("DjazAI : questions répondues", erreur);
    return null;
  }
}
