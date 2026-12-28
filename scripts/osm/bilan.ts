// Bilan d'un passage de la synchronisation OpenStreetMap : ce qu'on dit à l'administration et à GitHub Actions.

export type StatutPassage = "reussie" | "partielle" | "echec" | "essai";

export interface ResultatDonnee {
  publiee: boolean;
  /** Publication retenue par précaution (baisse anormale) : quelqu'un doit regarder. */
  anomalie?: string;
  /** Lecture ou publication refusée, réseau coupé… : à refaire. */
  erreur?: string;
}

/**
 * - `echec` dès qu'une donnée est en erreur, même si d'autres sont publiées : l'échéance ne bouge pas et le passage du
 *   lendemain reprend (il ne republie que ce qui a changé). « Partielle » repousserait les données manquantes d'un mois.
 * - `partielle` : seulement des anomalies ; recommencer demain donnerait le même résultat.
 * `enEchec` : la GitHub Action doit finir en rouge. Toujours, s'il reste un problème (sauf pour un essai).
 */
export function bilanPassage(donnees: ResultatDonnee[], essai: boolean): { statut: StatutPassage; problemes: number; enEchec: boolean } {
  const erreurs = donnees.filter((donnee) => donnee.erreur).length;
  const problemes = donnees.filter((donnee) => donnee.erreur || donnee.anomalie).length;
  if (essai) return { statut: "essai", problemes, enEchec: false };
  const statut = erreurs > 0 || (problemes > 0 && problemes === donnees.length) ? "echec" : problemes > 0 ? "partielle" : "reussie";
  return { statut, problemes, enEchec: problemes > 0 };
}
