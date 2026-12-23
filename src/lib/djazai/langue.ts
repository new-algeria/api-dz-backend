/** Langue d'une question et mise en forme des nombres, partagées par les réponses de DjazAI avec et sans modèle. */
export type LangueDjazAI = "fr" | "en" | "ar";

export type Textes = Partial<Record<LangueDjazAI, string>>;

const MOTS_ANGLAIS = new Set([
  "how", "many", "much", "what", "which", "where", "when", "who", "why", "is", "are", "the", "there", "does", "do", "has", "have",
  "most", "number", "in", "of", "show", "give", "me", "compare", "between", "and", "about", "schools", "mosques",
]);
const MOTS_FRANCAIS = new Set([
  "combien", "quel", "quelle", "quels", "quelles", "ou", "est", "sont", "le", "la", "les", "de", "des", "du", "a", "y", "il", "dans",
  "en", "et", "pour", "que", "qui", "donne", "moi", "montre", "comparer", "entre", "nombre", "plus",
]);

/**
 * Arabe dès qu'une lettre arabe apparaît ; anglais si ses mots l'emportent ; français sinon (darja en lettres latines comprise).
 * `page` tranche pour quelques mots tapés dans la recherche (« pharmacies oran »), sans mot de liaison.
 */
export function langueDe(question: string, page?: LangueDjazAI): LangueDjazAI {
  if (/[؀-ۿ]/.test(question)) return "ar";
  const mots = question.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").match(/[a-z]+/g) ?? [];
  const compter = (liste: Set<string>) => mots.filter((mot) => liste.has(mot)).length;
  const [anglais, francais] = [compter(MOTS_ANGLAIS), compter(MOTS_FRANCAIS)];
  if (page && anglais === francais) return page;
  return anglais > francais ? "en" : "fr";
}

/** Texte dans la langue demandée, sinon en français, sinon la première langue disponible. */
export const texteDans = (textes: unknown, langue: LangueDjazAI): string => {
  if (typeof textes === "string") return textes;
  if (!textes || typeof textes !== "object") return "";
  const t = textes as Textes;
  return t[langue] || t.fr || t.en || t.ar || "";
};

/** Nombre lisible : espaces en français et en arabe (chiffres latins, comme sur le site), virgules en anglais. */
export const nombreLisible = (valeur: number, langue: LangueDjazAI, decimales = 0): string =>
  new Intl.NumberFormat(langue === "en" ? "en-US" : "fr-FR", { maximumFractionDigits: decimales }).format(valeur);
