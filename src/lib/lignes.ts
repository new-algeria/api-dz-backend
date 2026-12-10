import { normaliserTexte } from "./moteur-recherche.js";

type Ligne = Record<string, unknown>;

/** Longueur maximale d'une recherche dans les lignes. */
export const LONGUEUR_MAX_RECHERCHE_LIGNES = 100;

function texteDe(valeur: unknown): string {
  if (valeur === null || valeur === undefined) return "";
  if (typeof valeur === "object") return JSON.stringify(valeur);
  return String(valeur);
}

/**
 * Lignes dont au moins une valeur contient chaque mot cherché (casse, accents et formes des lettres arabes ignorés).
 * Les mots peuvent se trouver dans des colonnes différentes : « oran pharmacie » trouve une pharmacie d'Oran.
 */
export function filtrerLignes(lignes: Ligne[], recherche: string | undefined): Ligne[] {
  const mots = normaliserTexte((recherche ?? "").slice(0, LONGUEUR_MAX_RECHERCHE_LIGNES)).split(/\s+/).filter(Boolean);
  if (mots.length === 0) return lignes;
  return lignes.filter((ligne) => {
    const texte = normaliserTexte(Object.values(ligne).map(texteDe).join(" \u0001 "));
    return mots.every((mot) => texte.includes(mot));
  });
}

function nombreDe(valeur: unknown): number | null {
  if (typeof valeur === "number") return Number.isFinite(valeur) ? valeur : null;
  if (typeof valeur === "string" && valeur.trim() !== "" && /^-?\d+([.,]\d+)?$/.test(valeur.trim())) return Number(valeur.trim().replace(",", "."));
  return null;
}

const collateur = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });

/**
 * Lignes triées sur une colonne (copie) : nombres par valeur, textes dans l'ordre alphabétique (nombres dans le texte compris),
 * valeurs vides toujours à la fin, ordre d'origine gardé entre égaux. Colonne inconnue : rien ne change.
 */
export function trierLignes(lignes: Ligne[], colonne: string | undefined, ordre: "asc" | "desc" = "asc"): Ligne[] {
  if (!colonne || !lignes.some((ligne) => colonne in ligne)) return lignes;
  const sens = ordre === "desc" ? -1 : 1;
  return lignes
    .map((ligne, indice) => ({ ligne, indice }))
    .sort((a, b) => {
      const va = a.ligne[colonne];
      const vb = b.ligne[colonne];
      const videA = va === null || va === undefined || va === "";
      const videB = vb === null || vb === undefined || vb === "";
      if (videA || videB) return videA === videB ? a.indice - b.indice : videA ? 1 : -1;
      const na = nombreDe(va);
      const nb = nombreDe(vb);
      const comparaison = na !== null && nb !== null ? na - nb : collateur.compare(texteDe(va), texteDe(vb));
      return comparaison === 0 ? a.indice - b.indice : comparaison * sens;
    })
    .map(({ ligne }) => ligne);
}
