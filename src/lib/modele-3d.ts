import { inflateRawSync } from "node:zlib";
import { ErreurApi } from "./erreurs.js";
import { lireMorceau } from "./r2.js";

/**
 * Lecture d'un modèle 3D (`.3tz` : un zip de tuiles 3D Tiles) directement dans R2, sans le télécharger en entier.
 * L'index du zip est lu une fois par instance, puis chaque tuile est une petite lecture partielle.
 *
 * Une tuile est déjà compressée dans le zip (deflate) : on lui ajoute l'en-tête et la fin d'un fichier gzip, dont le zip
 * connaît la somme de contrôle, et le navigateur la décompresse lui-même. Rien n'est recompressé.
 */
export interface EntreeZip {
  position: number;
  taille: number;
  tailleReelle: number;
  crc32: number;
  /** 0 : non compressé ; 8 : deflate. */
  methode: number;
}

/** Fichiers lisibles un par un dans un modèle : description, tuiles de bâtiments, et sol dessiné par le site (teinte et tracés). */
export const NOM_TUILE = /^[A-Za-z0-9_-]{1,80}\.(json|glb|webp)$/;
const TYPES_TUILE: Record<string, string> = { json: "application/json", glb: "model/gltf-binary", webp: "image/webp" };
export const typeTuile = (nom: string): string => TYPES_TUILE[nom.slice(nom.lastIndexOf(".") + 1)] ?? "application/octet-stream";

type Lecteur = (cle: string, plage: string) => Promise<Uint8Array | null>;

const FIN_ZIP = 0x06054b50;
const ENTREE_ZIP = 0x02014b50;
const LOCALE_ZIP = 0x04034b50;
/** Assez pour trouver la fin du zip et, le plus souvent, tout l'index en une seule lecture. */
const LECTURE_FIN = 256 * 1024;
/** Limite Vercel : 4,5 Mo par réponse. Les tuiles font au plus quelques centaines de ko. */
const TAILLE_MAX_TUILE = 4_000_000;

const vue = (octets: Uint8Array) => new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
const illisible = () => new Error("Modèle 3D illisible : ce n'est pas un zip 3TZ valide.");

/** Table des entrées d'un zip (chemin → position), à partir de son répertoire central. */
export function lireRepertoire(octets: Uint8Array, nombre: number): Map<string, EntreeZip> {
  const donnees = vue(octets);
  const texte = new TextDecoder();
  const entrees = new Map<string, EntreeZip>();
  let i = 0;
  for (let n = 0; n < nombre; n++) {
    if (i + 46 > octets.length || donnees.getUint32(i, true) !== ENTREE_ZIP) throw illisible();
    const longueurNom = donnees.getUint16(i + 28, true);
    entrees.set(texte.decode(octets.subarray(i + 46, i + 46 + longueurNom)), {
      methode: donnees.getUint16(i + 10, true),
      crc32: donnees.getUint32(i + 16, true),
      taille: donnees.getUint32(i + 20, true),
      tailleReelle: donnees.getUint32(i + 24, true),
      position: donnees.getUint32(i + 42, true),
    });
    i += 46 + longueurNom + donnees.getUint16(i + 30, true) + donnees.getUint16(i + 32, true);
  }
  return entrees;
}

async function lireIndex(cle: string, lire: Lecteur): Promise<Map<string, EntreeZip>> {
  const fin = await lire(cle, `bytes=-${LECTURE_FIN}`);
  if (!fin) throw new ErreurApi(404, "not_found", "Modèle 3D introuvable.");
  const donnees = vue(fin);
  let i = fin.length - 22;
  while (i >= 0 && donnees.getUint32(i, true) !== FIN_ZIP) i--;
  if (i < 0) throw illisible();
  const nombre = donnees.getUint16(i + 10, true);
  const taille = donnees.getUint32(i + 12, true);
  const position = donnees.getUint32(i + 16, true);
  // Le répertoire central est juste avant la fin du zip : il est déjà lu s'il tient dans le premier morceau.
  if (taille <= i) return lireRepertoire(fin.subarray(i - taille, i), nombre);
  const repertoire = await lire(cle, `bytes=${position}-${position + taille - 1}`);
  if (!repertoire) throw illisible();
  return lireRepertoire(repertoire, nombre);
}

/** Index déjà lus, par clé R2. Une clé ne change jamais de contenu ; on garde les derniers modèles demandés. */
const index = new Map<string, Promise<Map<string, EntreeZip>>>();
const INDEX_GARDES = 12;

function indexDe(cle: string, lire: Lecteur): Promise<Map<string, EntreeZip>> {
  const connu = index.get(cle);
  if (connu) return connu;
  const promesse = lireIndex(cle, lire);
  index.set(cle, promesse);
  promesse.catch(() => index.delete(cle));
  if (index.size > INDEX_GARDES) index.delete(index.keys().next().value!);
  return promesse;
}

/** Deflate brut → gzip : en-tête fixe devant, somme de contrôle et taille derrière. */
export function enGzip(compresse: Uint8Array, crc32: number, tailleReelle: number): Uint8Array {
  const sortie = new Uint8Array(compresse.length + 18);
  sortie.set([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255]);
  sortie.set(compresse, 10);
  const donnees = vue(sortie);
  donnees.setUint32(compresse.length + 10, crc32, true);
  donnees.setUint32(compresse.length + 14, tailleReelle, true);
  return sortie;
}

export interface Tuile {
  corps: Uint8Array;
  gzip: boolean;
}

export async function lireTuile(cle: string, chemin: string, accepteGzip: boolean, lire: Lecteur = lireMorceau): Promise<Tuile> {
  const entree = (await indexDe(cle, lire)).get(chemin);
  if (!entree) throw new ErreurApi(404, "not_found", "Cette tuile n'existe pas dans le modèle 3D.");
  if (Math.max(entree.taille, accepteGzip ? 0 : entree.tailleReelle) > TAILLE_MAX_TUILE) {
    throw new ErreurApi(413, "tile_too_large", "Tuile trop volumineuse : téléchargez le modèle complet (format 3tz).");
  }
  // L'en-tête local répète le nom ; ses champs libres peuvent différer de ceux du répertoire, d'où la marge.
  const marge = 30 + new TextEncoder().encode(chemin).length + 256;
  const morceau = await lire(cle, `bytes=${entree.position}-${entree.position + marge + entree.taille - 1}`);
  if (!morceau || vue(morceau).getUint32(0, true) !== LOCALE_ZIP) throw illisible();
  const debut = 30 + vue(morceau).getUint16(26, true) + vue(morceau).getUint16(28, true);
  const contenu = morceau.subarray(debut, debut + entree.taille);
  if (contenu.length !== entree.taille) throw illisible();
  if (entree.methode === 0) return { corps: contenu, gzip: false };
  if (entree.methode !== 8) throw illisible();
  if (accepteGzip) return { corps: enGzip(contenu, entree.crc32, entree.tailleReelle), gzip: true };
  return { corps: inflateRawSync(contenu), gzip: false };
}
