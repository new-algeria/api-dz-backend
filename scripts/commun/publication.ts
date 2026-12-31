// Publication commune des robots « une donnée, quelques fichiers » (population par âge, médailles, mer…).
// Mêmes règles que les autres robots : une nouvelle donnée est créée en brouillon, une donnée existante garde son
// statut, une version n'est ajoutée que si les fichiers ont changé.
//
//   publier.ts --verifier             → écrit a_faire=true|false dans GITHUB_OUTPUT (échéance en base)
//   publier.ts --echec "message"      → rapporte un échec
//   publier.ts --essai --sortie DOSSIER
//   publier.ts --sortie DOSSIER

import { createHash } from "node:crypto";
import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ClientApi, ErreurAppel } from "../osm/api.js";

export type FormatFichier = "json" | "csv" | "geojson" | "parquet" | "3tz" | "glb" | "obj" | "stl";
/** Envoyés tels quels et jamais relus : c'est leur empreinte SHA-256 qui est comparée à celle de la version en ligne. */
const BINAIRES: readonly FormatFichier[] = ["parquet", "3tz", "glb", "obj", "stl"];

export interface FichierPublie {
  nom: string;
  /** Le premier format sert à comparer avec la version en ligne. */
  formats: readonly FormatFichier[];
  /** Format qui porte le drapeau « principal » (un seul fichier principal par donnée). */
  principal?: FormatFichier;
}

/** Fichiers d'une autre source que la donnée : publiés dans leur propre version, avec leur source et leur licence. */
export interface GroupeSource {
  source_slug: string;
  licence_code: string;
  notes: string;
  /** Jamais principaux (règle de l'API). */
  fichiers: readonly Omit<FichierPublie, "principal">[];
}

export interface OptionsPublication<R> {
  code: string;
  slug: string;
  migration: string;
  fichiers: readonly FichierPublie[];
  /** Fichiers d'autres sources (ex. effectifs d'un ministère à côté d'une série de l'UNESCO). */
  autresSources?: readonly GroupeSource[];
  /** Nom lisible pour les messages d'échec (« la population par âge »). */
  libelle: string;
  /** Champs de la donnée (titre, description, readme, licence…), calculés à partir du rapport. */
  champs: (rapport: R) => Record<string, unknown>;
  /** Résumé d'une ligne pour les rapports de synchro. */
  resume: (rapport: R) => string;
  /** Contrôles propres au robot ; lever une erreur pour bloquer la publication. */
  controler?: (rapport: R, lire: (nom: string, format: FormatFichier) => Promise<string>) => Promise<void> | void;
  /** Chiffres gardés dans le rapport de synchro. */
  rapportSynchro?: (rapport: R) => Record<string, unknown>;
}

export async function lancerPublication<R extends { nb_lignes: Record<string, number> }>(options: OptionsPublication<R>): Promise<void> {
  const arguments_ = process.argv.slice(2);
  const valeurDe = (option: string) => (arguments_.includes(option) ? arguments_[arguments_.indexOf(option) + 1] : undefined);
  const sortie = valeurDe("--sortie") ?? "sortie";
  const essai = arguments_.includes("--essai") || process.env.SYNCHRO_ESSAI === "true";
  const forcer = process.env.SYNCHRO_FORCER === "true";
  const declencheur = forcer ? "forcer" : process.env.GITHUB_EVENT_NAME === "workflow_dispatch" ? "manuel" : "planifie";
  const debut = process.env.SYNCHRO_DEBUT?.trim() || new Date().toISOString();
  const cle = process.env.CLE_SYNCHRO?.trim() || null;
  const api = new ClientApi((process.env.API_URL?.trim() || "https://api.data-dz.com").replace(/\/+$/, ""), cle);
  const { code, slug } = options;

  const rapporter = async (statut: "reussie" | "echec" | "essai", resume: string, donnees: Record<string, unknown> = {}) => {
    console.log(`[${statut}] ${resume}`);
    if (cle) await api.rapporter(code, { statut, declencheur, debut, fin: new Date().toISOString(), resume, rapport: donnees });
  };

  if (arguments_.includes("--verifier")) {
    let aFaire = true;
    let raison = "aucune clé : calcul local";
    if (cle && !forcer) {
      try {
        const synchro = await api.lireSynchro(code);
        aFaire = synchro.a_faire;
        raison = aFaire ? "échéance atteinte" : synchro.actif ? `prochain passage le ${synchro.prochaine_execution}` : "synchronisation désactivée";
      } catch (erreur) {
        if (!(erreur instanceof ErreurAppel) || (erreur.statut !== 404 && erreur.statut !== 503)) throw erreur;
        aFaire = false;
        raison = `synchronisation inconnue de l'API (${erreur.statut}) : migration ${options.migration} à appliquer`;
      }
    } else if (forcer) raison = "forcée";
    console.log(`${aFaire ? "À faire" : "Rien à faire"} : ${raison}.`);
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `a_faire=${aFaire}\n`);
    return;
  }

  if (arguments_.includes("--echec")) {
    await rapporter("echec", valeurDe("--echec") || `Le calcul de ${options.libelle} a échoué (voir les journaux de la GitHub Action).`);
    return;
  }

  const lire = (nom: string, format: FormatFichier | "json" = "json") => readFile(join(sortie, `${nom}.${format}`), "utf8");
  const rapport = JSON.parse(await lire("rapport")) as R;

  // Contrôles communs : chaque tableau annoncé existe et a le bon nombre de lignes.
  for (const [nom, total] of Object.entries(rapport.nb_lignes)) {
    const fichier = [...options.fichiers, ...(options.autresSources ?? []).flatMap((g) => g.fichiers)].find((f) => f.nom === nom);
    const format = fichier?.formats.includes("json") ? "json" : (fichier?.formats[0] ?? "json");
    const contenu = JSON.parse(await lire(nom, format)) as unknown[] | { features: unknown[] };
    const n = Array.isArray(contenu) ? contenu.length : contenu.features.length;
    if (n !== total || total === 0) throw new Error(`${nom} : ${n} lignes, ${total} attendues.`);
  }
  await options.controler?.(rapport, lire);

  const resume = options.resume(rapport);
  const base = options.rapportSynchro?.(rapport) ?? {};
  const champs = options.champs(rapport);

  if (essai || !cle) {
    console.log(`Essai : aucune publication. ${resume}.\n\n${String((champs.titre as { fr?: string })?.fr ?? "")}\n${String((champs.description as { fr?: string })?.fr ?? "")}\n\n${String(champs.readme ?? "")}`);
    await rapporter("essai", `Essai : ${resume}.`, { ...base, donnees: { [slug]: { creee: false, publiee: false } } });
    return;
  }

  const { creee } = await api.enregistrerDonnee(slug, { ...champs, statut: "brouillon" });
  console.log(creee ? "Donnée créée en brouillon." : "Donnée existante mise à jour (statut inchangé).");
  const normaliser = (texte: string, format: FormatFichier) => (format === "csv" ? texte.replace(/\r\n/g, "\n").trim() : JSON.stringify(JSON.parse(texte)));

  /** Vrai si un fichier binaire est nouveau ou a changé, ou si une donnée faite seulement de binaires a des fichiers en trop. */
  const binairesChanges = async (fichiers: readonly FichierPublie[]) => {
    const binaires = fichiers.flatMap((f) => f.formats.filter((format) => BINAIRES.includes(format)).map((format) => `${f.nom}.${format}`));
    if (binaires.length === 0) return false;
    const enLigne = new Map(((await api.lireDonnee(slug))?.fichiers ?? []).map((f) => [`${f.nom}.${f.format}`, f.sha256]));
    const seuls = fichiers.every((f) => f.formats.every((format) => BINAIRES.includes(format)));
    if (seuls && enLigne.size !== binaires.length) return true;
    const empreintes = await Promise.all(binaires.map(async (nom) => createHash("sha256").update(await readFile(join(sortie, nom))).digest("hex")));
    return binaires.some((nom, i) => enLigne.get(nom) !== empreintes[i]);
  };

  /** Publie une version si l'un des fichiers a changé ; `null` si tout est identique à la version en ligne. */
  const publierSiChange = async (fichiers: readonly FichierPublie[], corps: Record<string, unknown>) => {
    const comparables = fichiers.filter((f) => !BINAIRES.includes(f.formats[0])).map((f) => ({ nom: f.nom, format: f.formats[0] }));
    const actuels = creee ? comparables.map(() => null) : await Promise.all(comparables.map((f) => api.lireFichier(slug, f.nom, f.format)));
    const cibles = await Promise.all(comparables.map((f) => lire(f.nom, f.format)));
    const identiques = comparables.every((f, i) => actuels[i] !== null && normaliser(actuels[i], f.format) === normaliser(cibles[i], f.format));
    if (identiques && !(await binairesChanges(fichiers))) return null;
    const envois = await Promise.all(
      fichiers.flatMap((fichier) =>
        fichier.formats.map(async (format) => ({
          cle: await api.envoyerFichier(slug, fichier.nom, BINAIRES.includes(format) ? await readFile(join(sortie, `${fichier.nom}.${format}`)) : await lire(fichier.nom, format), format),
          nom: fichier.nom,
          format,
          principal: fichier.principal === format,
        }))
      )
    );
    const version = await api.publierVersion(slug, { ...corps, fichiers: envois });
    console.log(`Version ${version.numero} publiée (${version.nb_lignes ?? 0} lignes principales).`);
    return version.numero;
  };

  // Les fichiers de la donnée d'abord (ils portent le principal), puis ceux des autres sources.
  const versions = [await publierSiChange(options.fichiers, { notes: `${resume}.` })];
  for (const { source_slug, licence_code, notes, fichiers } of options.autresSources ?? []) {
    versions.push(await publierSiChange(fichiers, { source_slug, licence_code, notes }));
  }
  const version = versions.filter((v) => v !== null).at(-1);
  if (!version) {
    await rapporter("reussie", `Inchangée : ${resume}.`, { ...base, donnees: { [slug]: { creee, publiee: false } } });
    return;
  }
  await rapporter("reussie", `Version ${version} publiée : ${resume}.`, { ...base, donnees: { [slug]: { creee, publiee: true, version } } });
}

/** Tableau → CSV (séparateur virgule, guillemets si besoin), colonnes de la première ligne. */
export function enCsv(lignes: Record<string, unknown>[]): string {
  if (lignes.length === 0) return "";
  const colonnes = Object.keys(lignes[0]);
  const cellule = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const texte = String(v);
    return /[",\n]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
  };
  return [colonnes.join(","), ...lignes.map((l) => colonnes.map((c) => cellule(l[c])).join(","))].join("\n") + "\n";
}

/** Nombre au format français, espaces simples (« 47 435 002 »). */
export const nombre = (n: number, decimales = 0) => n.toLocaleString("fr-FR", { maximumFractionDigits: decimales }).replace(/[\u202f\u00a0]/g, " ");
