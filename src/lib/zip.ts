import { crc32, deflateRawSync } from "node:zlib";

/**
 * Écriture d'une archive ZIP en mémoire (méthode « deflate », sans ZIP64 : moins de 4 Go et 65 535 entrées).
 * Suffisant pour les paquets de données (quelques fichiers, au plus quelques centaines de Mo), sans dépendance.
 */
export interface EntreeZip {
  chemin: string;
  contenu: Uint8Array | string;
}

const LIMITE_ZIP32 = 0xffffffff;

/** Date et heure au format MS-DOS (résolution de 2 s, années 1980 à 2107). */
function dateDos(date: Date): { heure: number; jour: number } {
  const annee = Math.min(Math.max(date.getUTCFullYear(), 1980), 2107);
  return {
    heure: (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | Math.floor(date.getUTCSeconds() / 2),
    jour: ((annee - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate(),
  };
}

export function creerZip(entrees: EntreeZip[], date = new Date()): Uint8Array {
  if (entrees.length > 0xffff) throw new Error("Trop de fichiers pour une archive ZIP sans ZIP64.");
  const { heure, jour } = dateDos(date);
  const morceaux: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let decalage = 0;
  const chemins = new Set<string>();

  for (const entree of entrees) {
    if (!entree.chemin || entree.chemin.startsWith("/") || entree.chemin.split("/").includes("..")) {
      throw new Error(`Chemin invalide dans l'archive : ${entree.chemin}`);
    }
    if (chemins.has(entree.chemin)) throw new Error(`Chemin en double dans l'archive : ${entree.chemin}`);
    chemins.add(entree.chemin);

    const brut = typeof entree.contenu === "string" ? new TextEncoder().encode(entree.contenu) : entree.contenu;
    const compresse = deflateRawSync(brut, { level: 6 });
    // Un fichier déjà compressé (zip, image) peut grossir : on le garde alors tel quel (méthode 0).
    const stocke = compresse.length >= brut.length;
    const donnees = stocke ? brut : compresse;
    const somme = crc32(brut) >>> 0;
    const nom = new TextEncoder().encode(entree.chemin);
    if (brut.length > LIMITE_ZIP32 || decalage + donnees.length > LIMITE_ZIP32) throw new Error("Archive trop volumineuse (ZIP64 non géré).");

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true); // version nécessaire : 2.0
    local.setUint16(6, 0x0800, true); // noms en UTF-8
    local.setUint16(8, stocke ? 0 : 8, true);
    local.setUint16(10, heure, true);
    local.setUint16(12, jour, true);
    local.setUint32(14, somme, true);
    local.setUint32(18, donnees.length, true);
    local.setUint32(22, brut.length, true);
    local.setUint16(26, nom.length, true);
    local.setUint16(28, 0, true);
    morceaux.push(new Uint8Array(local.buffer), nom, donnees);

    const entete = new DataView(new ArrayBuffer(46));
    entete.setUint32(0, 0x02014b50, true);
    entete.setUint16(4, 20, true); // version qui a créé l'archive
    entete.setUint16(6, 20, true);
    entete.setUint16(8, 0x0800, true);
    entete.setUint16(10, stocke ? 0 : 8, true);
    entete.setUint16(12, heure, true);
    entete.setUint16(14, jour, true);
    entete.setUint32(16, somme, true);
    entete.setUint32(20, donnees.length, true);
    entete.setUint32(24, brut.length, true);
    entete.setUint16(28, nom.length, true);
    entete.setUint32(42, decalage, true);
    central.push(new Uint8Array(entete.buffer), nom);

    decalage += 30 + nom.length + donnees.length;
  }

  const tailleCentral = central.reduce((somme, morceau) => somme + morceau.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, entrees.length, true);
  fin.setUint16(10, entrees.length, true);
  fin.setUint32(12, tailleCentral, true);
  fin.setUint32(16, decalage, true);

  const total = decalage + tailleCentral + 22;
  const archive = new Uint8Array(total);
  let position = 0;
  for (const morceau of [...morceaux, ...central, new Uint8Array(fin.buffer)]) {
    archive.set(morceau, position);
    position += morceau.length;
  }
  return archive;
}
