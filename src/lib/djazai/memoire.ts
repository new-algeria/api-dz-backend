import { createHash } from "node:crypto";
import { normaliserTexte } from "../moteur-recherche.js";
import { supabaseAdmin } from "../supabase.js";
import type { DonneeDjazAI } from "./acces.js";
import type { LangueDjazAI } from "./langue.js";

/**
 * Mémoire commune : la réponse à une question déjà posée ressort sans repayer le modèle, pendant 7 jours et tant
 * qu'aucune donnée citée n'a changé. La question n'est jamais enregistrée (seulement son empreinte), ni qui l'a posée ;
 * une question de suite, ou qui ressemble à une information personnelle, n'est pas gardée.
 */

/** À augmenter quand les instructions ou les outils changent : les anciennes réponses sont alors ignorées. */
export const VERSION_REPONSES = 3;
const DUREE_MS = 7 * 24 * 3600 * 1000;

export interface ReponseGardee {
  markdown: string;
  slugs: string[];
  images: string[];
  zone: string | null;
}

/** Ni adresse email, ni suite de 8 chiffres ou plus, ni question trop longue pour être posée deux fois. */
export const estMemorisable = (question: string) =>
  question.length <= 240 && !/\S+@\S+/.test(question) && !/(?:\d[\s.-]?){8,}/.test(question);

/** `fiche` : donnée affichée quand la question est posée depuis sa page (« résume-moi cette donnée » change de sens). */
export function cleMemoire(question: string, langue: LangueDjazAI, modele: string, fiche?: string): string {
  const texte = (normaliserTexte(question).match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");
  return createHash("sha256").update(JSON.stringify([VERSION_REPONSES, modele, langue, texte, ...(fiche ? [fiche] : [])])).digest("hex");
}

/** Date de mise à jour de chaque donnée citée : un seul changement périme la réponse. */
export const versionsDe = (slugs: string[], catalogue: DonneeDjazAI[]): Record<string, string | null> =>
  Object.fromEntries(slugs.map((slug) => [slug, catalogue.find((donnee) => donnee.slug === slug)?.mis_a_jour_le ?? null]));

export const encoreValable = (versions: Record<string, string | null>, catalogue: DonneeDjazAI[]) =>
  Object.entries(versions).every(([slug, date]) => {
    const donnee = catalogue.find((d) => d.slug === slug);
    return donnee !== undefined && donnee.mis_a_jour_le === date;
  });

/** Réponse gardée et encore valable, ou `null` (absente, périmée, migration manquante). */
export async function lireMemoire(cle: string, catalogue: DonneeDjazAI[]): Promise<ReponseGardee | null> {
  try {
    const { data, error } = await supabaseAdmin().from("djazai_reponses").select("reponse, versions").eq("cle", cle).gt("expire_le", new Date().toISOString()).maybeSingle();
    if (error || !data) return null;
    const ligne = data as { reponse: ReponseGardee; versions: Record<string, string | null> };
    return typeof ligne.reponse?.markdown === "string" && encoreValable(ligne.versions ?? {}, catalogue) ? ligne.reponse : null;
  } catch {
    return null;
  }
}

/** Garde une réponse et efface celles qui ont expiré. N'échoue jamais. */
export async function garderEnMemoire(cle: string, reponse: ReponseGardee, catalogue: DonneeDjazAI[]): Promise<void> {
  try {
    const base = supabaseAdmin();
    const maintenant = Date.now();
    const { error } = await base.from("djazai_reponses").upsert({
      cle,
      reponse,
      versions: versionsDe(reponse.slugs, catalogue),
      cree_le: new Date(maintenant).toISOString(),
      expire_le: new Date(maintenant + DUREE_MS).toISOString(),
    });
    if (error) return console.error("DjazAI : mémoire", error.code, error.message);
    await base.from("djazai_reponses").delete().lt("expire_le", new Date(maintenant).toISOString());
  } catch (erreur) {
    console.error("DjazAI : mémoire", erreur);
  }
}
