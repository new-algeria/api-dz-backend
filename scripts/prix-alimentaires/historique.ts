/**
 * Historique des relevés de prix : chaque relevé (une wilaya, une date) est gardé pour toujours.
 * Fonctions pures, sans réseau. Le fichier principal de la donnée ne garde que le dernier relevé de chaque wilaya.
 */
import type { Observation } from "./collecter.js";

const cleReleve = (o: Observation) => `${o.date_observation}|${o.code_wilaya}`;
const comparer = (a: Observation, b: Observation) =>
  a.date_observation.localeCompare(b.date_observation) || a.code_wilaya.localeCompare(b.code_wilaya) || a.produit.localeCompare(b.produit) || String(a.unite).localeCompare(String(b.unite));

/** Contenu d'un relevé sans l'heure de collecte, qui change à chaque passage même si aucun prix n'a bougé. */
const empreinte = (lignes: Observation[]) => JSON.stringify([...lignes].sort(comparer).map((o) => ({ ...o, collecte_le: null })));

const parReleve = (lignes: Observation[]) => {
  const releves = new Map<string, Observation[]>();
  for (const ligne of lignes) releves.set(cleReleve(ligne), [...(releves.get(cleReleve(ligne)) ?? []), ligne]);
  return releves;
};

/** Entités laissées dans les rayons des premiers relevés (« Produits d&rsquo;épicerie »). */
const propre = (o: Observation): Observation => ({ ...o, categorie: o.categorie?.replace(/&rsquo;/g, "’").replace(/&oelig;/g, "œ") ?? null });

export interface Fusion {
  /** Tous les relevés connus, du plus ancien au plus récent. */
  historique: Observation[];
  /** Relevés ajoutés, ou corrigés par la source pour une date déjà connue (« 2026-11-11|18 »). */
  nouveaux: string[];
}

/**
 * Ajoute les relevés du jour à l'historique. Un relevé déjà connu n'est remplacé que si la source l'a corrigé ;
 * aucun relevé passé n'est retiré. Une date dans le futur (faute de frappe de la source) est refusée : elle
 * resterait « le dernier relevé » jusqu'à ce jour.
 */
export function fusionner(anciennes: Observation[], collectees: Observation[], aujourdhui: string): Fusion {
  const futures = [...new Set(collectees.map((o) => o.date_observation).filter((date) => date > aujourdhui))];
  if (futures.length) throw new Error(`Date de relevé dans le futur : ${futures.join(", ")}.`);
  const releves = parReleve(anciennes.map(propre));
  const nouveaux: string[] = [];
  for (const [cle, lignes] of parReleve(collectees)) {
    const connu = releves.get(cle);
    if (connu && empreinte(connu) === empreinte(lignes)) continue;
    releves.set(cle, lignes);
    nouveaux.push(cle);
  }
  return { historique: [...releves.values()].flat().sort(comparer), nouveaux };
}

/** Dernier relevé de chaque wilaya (une wilaya dont le site ne répond plus garde son dernier relevé, avec sa date). */
export function derniersReleves(historique: Observation[]): Observation[] {
  const derniere = new Map<string, string>();
  for (const o of historique) if (o.date_observation > (derniere.get(o.code_wilaya) ?? "")) derniere.set(o.code_wilaya, o.date_observation);
  return historique.filter((o) => derniere.get(o.code_wilaya) === o.date_observation);
}

export function enCsv(lignes: Observation[]): string {
  const champs = Object.keys(lignes[0]) as (keyof Observation)[];
  const cellule = (valeur: unknown) => {
    const texte = valeur === null || valeur === undefined ? "" : String(valeur);
    return /[",\n]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
  };
  return [champs.join(","), ...lignes.map((o) => champs.map((champ) => cellule(o[champ])).join(","))].join("\n") + "\n";
}

export const dates = (lignes: Observation[]) => [...new Set(lignes.map((o) => o.date_observation))].sort();
export const wilayas = (lignes: Observation[]) => [...new Set(lignes.map((o) => o.code_wilaya))].sort();
