import { colonnesDe } from "../conversion.js";
import { ErreurApi } from "../erreurs.js";
import { analyserRecherche, normaliserTexte } from "../moteur-recherche.js";
import { codeWilaya, rangDe } from "../wilayas.js";
import { couvertureDe, estOsm, type AccesDonnees, type DonneeDjazAI } from "./acces.js";
import { texteDans } from "./langue.js";

/**
 * Outils que le modèle peut appeler. C'est ce code qui lit, filtre et calcule ; le modèle choisit l'outil et rédige.
 * Chaque résultat est un petit objet JSON (`TAILLE_MAX_RESULTAT`) : les jetons lus sont ce qui coûte le plus.
 */

type Ligne = Record<string, unknown>;

export const TAILLE_MAX_RESULTAT = 6000;
/** Assez pour une série annuelle entière (1960 → aujourd'hui) : une série coupée donne envie au modèle de combler les trous. */
const LIGNES_MAX = 80;
const VALEURS_LISTEES = 45;

export interface DefinitionOutil {
  type: "function";
  name: string;
  description: string;
  strict: true;
  parameters: Record<string, unknown>;
}

const texteOuNull = (description: string) => ({ type: ["string", "null"], description });

/** Schémas stricts : toutes les propriétés sont requises, une valeur facultative vaut `null`. */
export const OUTILS: DefinitionOutil[] = [
  {
    type: "function",
    name: "lire_fiche",
    description:
      "Décrit une donnée du catalogue : méthode et limites, liste de ses fichiers, colonnes d'un fichier avec leurs valeurs possibles ou leurs bornes. " +
      "À appeler avant interroger_fichier quand tu ne connais pas les colonnes ou les valeurs exactes.",
    strict: true,
    parameters: {
      type: "object",
      properties: {
        slug: { type: "string", description: "Identifiant de la donnée, pris dans le catalogue" },
        fichier: texteOuNull("Nom du fichier à décrire ; null = le fichier principal"),
      },
      required: ["slug", "fichier"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "chiffres_wilayas",
    description:
      "Nombre de lieux recensés par wilaya (pharmacies, écoles, mosquées, banques, plages, gares…) et population des 69 wilayas. " +
      "Avec des wilayas : leurs nombres, leur rang et le total national. Sans wilaya : les 10 premières.",
    strict: true,
    parameters: {
      type: "object",
      properties: {
        wilayas: { type: "array", items: { type: "string" }, description: "Noms ou numéros de wilayas (5 au plus) ; liste vide = classement national" },
        slugs: { type: "array", items: { type: "string" }, description: "Données à compter (6 au plus) ; liste vide = population seulement" },
      },
      required: ["wilayas", "slugs"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "interroger_fichier",
    description:
      "Filtre un fichier puis liste, compte ou calcule (somme, moyenne, minimum, maximum) sur toutes ses lignes, avec regroupement possible. " +
      "Les calculs sont exacts : utilise-les au lieu de compter ou d'additionner toi-même.",
    strict: true,
    parameters: {
      type: "object",
      properties: {
        slug: { type: "string" },
        fichier: texteOuNull("Nom du fichier ; null = le fichier principal"),
        wilaya: texteOuNull("Nom ou numéro d'une wilaya pour ne garder que ses lignes"),
        filtres: {
          type: "array",
          description: "Conditions qui doivent toutes être vraies (6 au plus)",
          items: {
            type: "object",
            properties: {
              colonne: { type: "string" },
              operateur: { type: "string", enum: ["=", "contient", ">", ">=", "<", "<="] },
              valeur: { type: "string" },
            },
            required: ["colonne", "operateur", "valeur"],
            additionalProperties: false,
          },
        },
        calcul: { type: "string", enum: ["lister", "compter", "somme", "moyenne", "minimum", "maximum"] },
        colonne: texteOuNull("Colonne numérique du calcul (somme, moyenne, minimum, maximum)"),
        grouper_par: texteOuNull("Colonne de regroupement (un résultat par valeur)"),
        colonnes: { type: "array", items: { type: "string" }, description: "Avec « lister » : colonnes à renvoyer (8 au plus) ; vide = les premières utiles" },
        trier_par: texteOuNull("Colonne de tri avec « lister » ; un regroupement est trié par sa valeur"),
        ordre: { type: "string", enum: ["croissant", "decroissant"] },
        limite: { type: "integer", description: `Nombre de résultats (1 à ${LIGNES_MAX}) : 5 à 10 pour un classement, 80 avec 2 ou 3 colonnes pour une série par année` },
      },
      required: ["slug", "fichier", "wilaya", "filtres", "calcul", "colonne", "grouper_par", "colonnes", "trier_par", "ordre", "limite"],
      additionalProperties: false,
    },
  },
];

// ---------------------------------------------------------------- Lecture des valeurs

export function nombreDe(valeur: unknown): number | null {
  if (typeof valeur === "number") return Number.isFinite(valeur) ? valeur : null;
  if (typeof valeur !== "string") return null;
  const texte = valeur.trim().replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(texte) ? Number(texte) : null;
}

const texteDe = (valeur: unknown): string => (valeur === null || valeur === undefined ? "" : typeof valeur === "object" ? JSON.stringify(valeur) : String(valeur));
const vide = (valeur: unknown) => valeur === null || valeur === undefined || valeur === "";
const arrondi = (valeur: number) => Number(valeur.toPrecision(10));

/** Colonnes qui n'apprennent rien au modèle (identifiants, provenance technique, tracés). */
const MOTIF_TECHNIQUE = /^(@.*|id|_id|osm_.*|refs|geometry.*|geo_(precision|method)|.*_source|bbox|doublon_probable|qualite)$/i;

/** Lignes comptées : ni doublon probable, ni lieu disparu d'OpenStreetMap (même règle que `/v1/wilayas`). */
const lignesUtiles = (lignes: Ligne[]) => lignes.filter((ligne) => ligne && !ligne.doublon_probable && !ligne.osm_absent_depuis);

function trouverColonne(colonnes: string[], demandee: string | null | undefined): string | null {
  if (!demandee) return null;
  const cle = (nom: string) => normaliserTexte(nom).replace(/[^\p{L}\p{N}]/gu, "");
  return colonnes.find((colonne) => colonne === demandee) ?? colonnes.find((colonne) => cle(colonne) === cle(demandee)) ?? null;
}

/** Code d'une wilaya donnée par son nom (toutes écritures) ou son numéro. */
export function codeDepuisTexte(texte: string): string | null {
  return codeWilaya(texte) ?? analyserRecherche(texte).wilaya?.code ?? null;
}

const COLONNES_CODE = ["wilaya_code", "code_wilaya", "wilaya_id"];
const COLONNES_NOM_WILAYA = ["wilaya", "wilaya_nom", "nom_wilaya", "wilaya_name", "wilaya_fr", "wilayas"];

/** Filtre une table sur une wilaya : par code s'il existe, sinon par nom ; `null` si le fichier n'a pas de colonne de wilaya. */
function filtrerWilaya(lignes: Ligne[], colonnes: string[], code: string): Ligne[] | null {
  const colonneCode = colonnes.find((colonne) => COLONNES_CODE.includes(colonne.toLowerCase()));
  if (colonneCode) return lignes.filter((ligne) => codeWilaya(ligne[colonneCode]) === code);
  const colonneNom = colonnes.find((colonne) => COLONNES_NOM_WILAYA.includes(colonne.toLowerCase()));
  if (!colonneNom) return null;
  const connus = new Map<string, string | null>();
  return lignes.filter((ligne) => {
    const nom = texteDe(ligne[colonneNom]);
    if (!connus.has(nom)) connus.set(nom, codeDepuisTexte(nom));
    return connus.get(nom) === code;
  });
}

export interface Filtre {
  colonne: string;
  operateur: "=" | "contient" | ">" | ">=" | "<" | "<=";
  valeur: string;
}

function respecte(valeur: unknown, filtre: Filtre): boolean {
  const attendu = nombreDe(filtre.valeur);
  const obtenu = nombreDe(valeur);
  if (filtre.operateur === "contient") return normaliserTexte(texteDe(valeur)).includes(normaliserTexte(filtre.valeur));
  if (filtre.operateur === "=") {
    if (attendu !== null && obtenu !== null) return attendu === obtenu;
    return normaliserTexte(texteDe(valeur)).trim() === normaliserTexte(filtre.valeur).trim();
  }
  if (vide(valeur)) return false;
  // Nombres, sinon ordre du texte (dates « 2024-07-01 »).
  const ecart = attendu !== null && obtenu !== null ? obtenu - attendu : texteDe(valeur).localeCompare(filtre.valeur);
  return filtre.operateur === ">" ? ecart > 0 : filtre.operateur === ">=" ? ecart >= 0 : filtre.operateur === "<" ? ecart < 0 : ecart <= 0;
}

// ---------------------------------------------------------------- Calcul (fonction pure, testée)

export interface Requete {
  wilaya: string | null;
  filtres: Filtre[];
  calcul: "lister" | "compter" | "somme" | "moyenne" | "minimum" | "maximum";
  colonne: string | null;
  grouper_par: string | null;
  colonnes: string[];
  trier_par: string | null;
  ordre: "croissant" | "decroissant";
  limite: number;
}

function calculer(calcul: Requete["calcul"], lignes: Ligne[], colonne: string | null): { valeur: number | null; lignes: number } {
  if (calcul === "compter" || !colonne) return { valeur: lignes.length, lignes: lignes.length };
  const valeurs = lignes.map((ligne) => nombreDe(ligne[colonne])).filter((valeur): valeur is number => valeur !== null);
  if (valeurs.length === 0) return { valeur: null, lignes: 0 };
  const somme = valeurs.reduce((total, valeur) => total + valeur, 0);
  const valeur =
    calcul === "somme" ? somme : calcul === "moyenne" ? somme / valeurs.length : valeurs.reduce((a, b) => (calcul === "minimum" ? Math.min(a, b) : Math.max(a, b)));
  return { valeur: arrondi(valeur), lignes: valeurs.length };
}

/** Exécute une requête sur les lignes d'un fichier. Une colonne inconnue renvoie les colonnes possibles, pour que le modèle se corrige. */
export function executerRequete(toutes: Ligne[], requete: Requete): Record<string, unknown> {
  const colonnes = colonnesDe(toutes.slice(0, 2000));
  const inconnue = (nom: string) => ({ erreur: `Colonne inconnue : ${nom}`, colonnes_disponibles: colonnes.filter((colonne) => !MOTIF_TECHNIQUE.test(colonne)).slice(0, 60) });
  let lignes = lignesUtiles(toutes);
  const total = lignes.length;

  if (requete.wilaya) {
    const code = codeDepuisTexte(requete.wilaya);
    if (!code) return { erreur: `Wilaya inconnue : ${requete.wilaya}` };
    const filtrees = filtrerWilaya(lignes, colonnes, code);
    if (!filtrees) return { erreur: "Ce fichier n'a pas de colonne de wilaya.", colonnes_disponibles: colonnes.slice(0, 60) };
    lignes = filtrees;
  }
  for (const filtre of requete.filtres.slice(0, 6)) {
    const colonne = trouverColonne(colonnes, filtre.colonne);
    if (!colonne) return inconnue(filtre.colonne);
    lignes = lignes.filter((ligne) => respecte(ligne[colonne], filtre));
  }

  const limite = Math.max(1, Math.min(LIGNES_MAX, Math.round(requete.limite) || 10));
  const sens = requete.ordre === "croissant" ? 1 : -1;
  const base = { lignes_du_fichier: total, lignes_retenues: lignes.length };
  const besoin = !["lister", "compter"].includes(requete.calcul);
  const colonne = trouverColonne(colonnes, requete.colonne);
  if (besoin && !colonne) return requete.colonne ? inconnue(requete.colonne) : { erreur: "Précise la colonne du calcul." };

  if (requete.grouper_par) {
    const groupe = trouverColonne(colonnes, requete.grouper_par);
    if (!groupe) return inconnue(requete.grouper_par);
    const groupes = new Map<string, Ligne[]>();
    for (const ligne of lignes) {
      const cle = vide(ligne[groupe]) ? "(non renseigné)" : texteDe(ligne[groupe]).slice(0, 80);
      const liste = groupes.get(cle);
      if (liste) liste.push(ligne);
      else groupes.set(cle, [ligne]);
    }
    const calcul = requete.calcul === "lister" ? "compter" : requete.calcul;
    const resultats = [...groupes.entries()]
      .map(([cle, membres]) => ({ [groupe]: cle, valeur: calculer(calcul, membres, colonne).valeur }))
      .filter((resultat) => resultat.valeur !== null)
      .sort((a, b) => ((a.valeur as number) - (b.valeur as number)) * sens);
    return { ...base, calcul, ...(colonne && besoin ? { colonne } : {}), nombre_de_groupes: resultats.length, resultats: resultats.slice(0, limite) };
  }

  if (requete.calcul !== "lister") {
    const resultat = calculer(requete.calcul, lignes, colonne);
    return { ...base, calcul: requete.calcul, ...(besoin ? { colonne, lignes_avec_valeur: resultat.lignes } : {}), valeur: resultat.valeur };
  }

  const tri = trouverColonne(colonnes, requete.trier_par);
  if (requete.trier_par && !tri) return inconnue(requete.trier_par);
  if (tri) {
    lignes = [...lignes].sort((a, b) => {
      if (vide(a[tri]) || vide(b[tri])) return Number(vide(a[tri])) - Number(vide(b[tri]));
      const x = nombreDe(a[tri]);
      const y = nombreDe(b[tri]);
      return (x !== null && y !== null ? x - y : texteDe(a[tri]).localeCompare(texteDe(b[tri]), "fr")) * sens;
    });
  }
  const demandees = requete.colonnes.slice(0, 8).map((nom) => trouverColonne(colonnes, nom));
  const manquante = requete.colonnes.slice(0, 8).find((_, i) => !demandees[i]);
  if (manquante) return inconnue(manquante);
  const gardees = demandees.length > 0 ? (demandees as string[]) : colonnes.filter((nom) => !MOTIF_TECHNIQUE.test(nom)).slice(0, 8);
  const resultats = lignes.slice(0, limite).map((ligne) =>
    Object.fromEntries(gardees.filter((nom) => !vide(ligne[nom])).map((nom) => [nom, typeof ligne[nom] === "number" ? ligne[nom] : texteDe(ligne[nom]).slice(0, 160)]))
  );
  const manquantes = lignes.length - resultats.length;
  return { ...base, ...(manquantes > 0 ? { lignes_non_montrees: manquantes, consigne: "N'invente pas les lignes non montrées : filtre ou augmente la limite." } : {}), resultats };
}

/** Colonnes d'un fichier : valeurs possibles d'une catégorie, bornes d'un nombre, sinon un exemple. */
export function decrireColonnes(toutes: Ligne[]): Record<string, unknown>[] {
  const lignes = lignesUtiles(toutes);
  return colonnesDe(lignes.slice(0, 2000))
    .filter((colonne) => !MOTIF_TECHNIQUE.test(colonne))
    .slice(0, 40)
    .map((colonne) => {
      const valeurs = lignes.map((ligne) => ligne[colonne]).filter((valeur) => !vide(valeur));
      const nombres = valeurs.map(nombreDe).filter((valeur): valeur is number => valeur !== null);
      const distinctes = [...new Set(valeurs.map((valeur) => texteDe(valeur).slice(0, 60)))];
      if (nombres.length > 0 && nombres.length === valeurs.length && !/code/i.test(colonne)) {
        return { nom: colonne, minimum: nombres.reduce((a, b) => Math.min(a, b)), maximum: nombres.reduce((a, b) => Math.max(a, b)) };
      }
      if (distinctes.length > 0 && distinctes.length <= VALEURS_LISTEES && distinctes.length < Math.max(2, valeurs.length)) return { nom: colonne, valeurs: distinctes };
      return { nom: colonne, exemple: distinctes[0] ?? null };
    });
}

// ---------------------------------------------------------------- Exécution

const infosCouverture = (donnee: DonneeDjazAI) => {
  const pct = couvertureDe(donnee);
  return {
    ...(pct !== null ? { couverture_pct_du_total_reel: pct } : {}),
    ...(estOsm(donnee) ? { estimation: "relevé collaboratif OpenStreetMap : dire « estimé »" } : {}),
  };
};

/** Phrases qui disent comment lire la donnée : elles passent avant la suite du texte, même en bas de page. */
const MOTIF_LIMITES = /limite|attention|à savoir|couvr|estim|approximat|incompl|provisoire|baisse|creux|ne (?:dit|mesure|permet|remplace|compte)|jamais|à distinguer/i;

/** Début du texte de présentation puis ses mises en garde, sans titre ni liens. */
export function extraitReadme(readme: string | null): string {
  const texte = (readme ?? "")
    .replace(/^#\s.*$/m, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\n{2,}/g, "\n")
    .trim();
  const debut = texte.slice(0, 1200);
  const limites = texte
    .slice(1200)
    .split("\n")
    .filter((ligne) => !/^[#|]/.test(ligne) && MOTIF_LIMITES.test(ligne));
  return [debut, ...limites].join("\n").slice(0, 2400);
}

async function lireFiche(acces: AccesDonnees, donnee: DonneeDjazAI, fichier: string | null) {
  const [readme, table] = await Promise.all([acces.readme(donnee.slug), donnee.diffusion_restreinte ? null : acces.lignes(donnee.slug, fichier ?? undefined)]);
  return {
    slug: donnee.slug,
    titre: texteDans(donnee.titre, "fr"),
    source: donnee.source?.nom ?? null,
    licence: donnee.licence_code,
    ...infosCouverture(donnee),
    methode_et_limites: extraitReadme(readme),
    fichiers: donnee.ressources.map((ressource) => ressource.nom).slice(0, 25),
    ...(table ? { fichier_decrit: table.nom, nombre_de_lignes: table.lignes.length, colonnes: decrireColonnes(table.lignes) } : { note: "Fichiers non redistribuables : aucune ligne disponible." }),
  };
}

async function chiffresWilayas(acces: AccesDonnees, catalogue: DonneeDjazAI[], demandes: string[], slugs: string[]) {
  const chiffres = await acces.chiffres();
  const codes = demandes.slice(0, 5).map((texte) => ({ texte, code: codeDepuisTexte(texte) }));
  const inconnues = codes.filter((demande) => !demande.code).map((demande) => demande.texte);
  if (inconnues.length > 0) return { erreur: `Wilaya inconnue : ${inconnues.join(", ")}` };
  const noms = new Map(chiffres.wilayas.map((wilaya) => [wilaya.code, wilaya.nom.fr]));
  const populations = Object.fromEntries(chiffres.wilayas.flatMap((w) => (w.population ? [[w.code, w.population.valeur]] : [])));
  const pour = (nombre: number, code: string) => (populations[code] ? Number(((nombre / populations[code]) * 100_000).toFixed(1)) : null);
  const premieres = (comptes: Record<string, number>) =>
    Object.entries(comptes).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([code, nombre]) => ({ wilaya: noms.get(code), nombre }));

  const donnees = [...new Set(slugs)].slice(0, 6).map((slug) => {
    const compte = chiffres.donnees.find((d) => d.slug === slug);
    const donnee = catalogue.find((d) => d.slug === slug);
    if (!compte || !donnee) return { slug, erreur: "Cette donnée n'est pas un inventaire de lieux compté par wilaya : utilise interroger_fichier." };
    return {
      slug,
      titre: texteDans(donnee.titre, "fr"),
      total_national: compte.total,
      ...infosCouverture(donnee),
      ...(codes.length > 0
        ? { wilayas: codes.map(({ code }) => ({ wilaya: noms.get(code!), nombre: compte.comptes[code!] ?? 0, rang_sur_69: rangDe(compte.comptes, code!), pour_100_000_habitants: pour(compte.comptes[code!] ?? 0, code!) })) }
        : { dix_premieres: premieres(compte.comptes) }),
    };
  });
  return {
    population: {
      source: `WorldPop, estimations ${chiffres.population_source?.annee ?? ""}`.trim(),
      slug: chiffres.population_source?.slug ?? null,
      total_national: Object.values(populations).reduce((somme, valeur) => somme + valeur, 0),
      ...(codes.length > 0 ? { wilayas: codes.map(({ code }) => ({ wilaya: noms.get(code!), habitants: populations[code!] ?? null, rang_sur_69: rangDe(populations, code!) })) } : { dix_premieres: premieres(populations) }),
    },
    donnees,
  };
}

const chaine = (valeur: unknown) => (typeof valeur === "string" && valeur.trim() ? valeur.trim() : null);
const chaines = (valeur: unknown) => (Array.isArray(valeur) ? valeur.filter((v): v is string => typeof v === "string" && v.trim() !== "") : []);

/** Requête lue avec tolérance : un modèle moins rigoureux que prévu ne doit pas faire planter la réponse. */
export function lireRequete(a: Record<string, unknown>): Requete {
  const calculs: Requete["calcul"][] = ["lister", "compter", "somme", "moyenne", "minimum", "maximum"];
  const operateurs: Filtre["operateur"][] = ["=", "contient", ">", ">=", "<", "<="];
  return {
    wilaya: chaine(a.wilaya),
    filtres: (Array.isArray(a.filtres) ? a.filtres : []).flatMap((brut): Filtre[] => {
      const f = (brut ?? {}) as Record<string, unknown>;
      const colonne = chaine(f.colonne);
      if (!colonne || vide(f.valeur)) return [];
      return [{ colonne, operateur: operateurs.find((o) => o === f.operateur) ?? "=", valeur: String(f.valeur) }];
    }),
    calcul: calculs.find((c) => c === a.calcul) ?? "lister",
    colonne: chaine(a.colonne),
    grouper_par: chaine(a.grouper_par),
    colonnes: chaines(a.colonnes),
    trier_par: chaine(a.trier_par),
    ordre: a.ordre === "croissant" ? "croissant" : "decroissant",
    limite: Number(a.limite ?? 10),
  };
}

/**
 * Longue liste d'objets → une ligne de texte par résultat, colonnes nommées une seule fois. Répéter les noms à chaque
 * ligne triplait la taille : une série de 45 ans arrivait coupée au modèle, qui ne voyait plus les dernières années.
 */
export function compacter(resultats: unknown): unknown {
  if (!Array.isArray(resultats) || resultats.length < 4 || !resultats.every((r) => r && typeof r === "object" && !Array.isArray(r))) return resultats;
  const cles = [...new Set(resultats.flatMap((r) => Object.keys(r as object)))];
  const cellule = (valeur: unknown) => texteDe(valeur).replace(/[|\n]+/g, " ");
  return [cles.join("|"), ...resultats.map((r) => cles.map((cle) => cellule((r as Ligne)[cle])).join("|"))];
}

/** Texte JSON borné : un résultat trop long perd ses dernières lignes, jamais la fin d'un nombre. */
export function resultatBorne(resultat: Record<string, unknown>): string {
  const copie = structuredClone(resultat);
  if ("resultats" in copie) copie.resultats = compacter(copie.resultats);
  for (const cle of ["resultats", "colonnes"] as const) {
    while (JSON.stringify(copie).length > TAILLE_MAX_RESULTAT && Array.isArray(copie[cle]) && (copie[cle] as unknown[]).length > 1) {
      (copie[cle] as unknown[]).pop();
      copie.tronque = true;
    }
  }
  const texte = JSON.stringify(copie);
  return texte.length <= TAILLE_MAX_RESULTAT ? texte : JSON.stringify({ erreur: "Résultat trop long : demande moins de colonnes ou un calcul." });
}

/** Exécute un appel d'outil. Ne lève jamais : une erreur devient un résultat que le modèle peut lire. */
export async function executerOutil(acces: AccesDonnees, nom: string, argumentsJson: string): Promise<{ texte: string; slugs: string[] }> {
  let slugs: string[] = [];
  try {
    const a = JSON.parse(argumentsJson || "{}") as Record<string, unknown>;
    const catalogue = await acces.catalogue();
    if (nom === "chiffres_wilayas") {
      const demandes = chaines(a.slugs);
      const resultat = await chiffresWilayas(acces, catalogue, chaines(a.wilayas), demandes);
      const population = resultat.population?.slug ?? null;
      return { texte: resultatBorne(resultat), slugs: [...demandes.filter((slug) => catalogue.some((d) => d.slug === slug)), ...(population ? [population] : [])] };
    }
    if (nom !== "lire_fiche" && nom !== "interroger_fichier") return { texte: JSON.stringify({ erreur: `Outil inconnu : ${nom}` }), slugs };
    const slug = chaine(a.slug);
    const donnee = catalogue.find((d) => d.slug === slug);
    if (!donnee) return { texte: JSON.stringify({ erreur: `Donnée inconnue : ${slug}. Prends un identifiant du catalogue.` }), slugs };
    slugs = [donnee.slug];
    const fichier = chaine(a.fichier);
    if (fichier && !donnee.ressources.some((ressource) => ressource.nom === fichier)) {
      return { texte: JSON.stringify({ erreur: `Fichier inconnu : ${fichier}`, fichiers: donnee.ressources.map((ressource) => ressource.nom).slice(0, 40) }), slugs };
    }
    if (nom === "lire_fiche") return { texte: resultatBorne(await lireFiche(acces, donnee, fichier)), slugs };
    const { nom: nomLu, lignes } = await acces.lignes(donnee.slug, fichier ?? undefined);
    return { texte: resultatBorne({ slug: donnee.slug, fichier: nomLu, ...infosCouverture(donnee), ...executerRequete(lignes, lireRequete(a)) }), slugs };
  } catch (erreur) {
    // Message d'une `ErreurApi` : prévu pour être lu. Le reste part dans les journaux.
    if (!(erreur instanceof ErreurApi)) console.error("DjazAI : outil en échec", nom, erreur);
    return { texte: JSON.stringify({ erreur: erreur instanceof ErreurApi ? erreur.message : "Lecture impossible pour le moment." }), slugs };
  }
}
