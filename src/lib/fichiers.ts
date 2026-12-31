import { createHash } from "node:crypto";
import { chargerFicheInterne, empreinteModele, estRestreinte, lienPaquet, nomFichier, URL_SITE, versFiche, type FichierInterne } from "./catalogue.js";
import { convertir, lireTable, TYPES_CONTENU, type FormatSortie, type FormatSource, type Table } from "./conversion.js";
import { ErreurApi, introuvable } from "./erreurs.js";
import { ecrireObjet, infosObjet, lienSigne, lireObjet } from "./r2.js";
import { texteMultilingue } from "./textes.js";
import { creerDatapackage, creerLicence, creerReadme, cheminFichier, TAILLE_MAX_PAQUET, tailleTotale, VERSION_PAQUET, type DescriptionPaquet } from "./paquet.js";
import { creerZip, type EntreeZip } from "./zip.js";

/** Durée de validité des liens signés : assez longue pour survivre au cache CDN (60 s) de la redirection. */
export const DUREE_LIEN = 600;

const FORMATS_SOURCE: FormatSource[] = ["geojson", "json", "csv"];

/**
 * Au-delà, pas de conversion ni de lecture dans la fonction (mémoire et durée limitées sur Vercel) :
 * seul le format d'origine reste téléchargeable. Le plus gros fichier actuel pèse 15 Mo.
 */
export const TAILLE_MAX_CONVERSION = 60 * 1024 * 1024;
const TYPES_NATIFS: Record<string, string> = { ...TYPES_CONTENU, xml: "application/xml", zip: "application/zip", pdf: "application/pdf", ics: "text/calendar", parquet: "application/vnd.apache.parquet", "3tz": "application/vnd.maxar.archive.3tz+zip", glb: "model/gltf-binary", obj: "model/obj", stl: "model/stl" };

/** `prive` : donnée non publiée comprise, pour l'aperçu de l'équipe (routes `/v1/admin/datasets/…`). */
async function fichiersDe(slug: string, nom?: string, prive = false) {
  const resultat = await chargerFicheInterne(slug, prive);
  if (!resultat) throw introuvable("Donnée");
  const { fiche, fichiers } = resultat;
  // Données non redistribuables : ni fichier, ni ligne, ni conversion (/download, /data, /sample).
  if (estRestreinte(fiche)) {
    const lien = lienPaquet(fiche);
    throw new ErreurApi(
      403,
      "not_redistributable",
      `Ces données ne sont pas redistribuées par data-dz : obtenez-les auprès de leur source${lien ? ` (${lien})` : ""}.`,
      { lien_paquet: lien }
    );
  }
  const nomVise = nom ?? (fichiers.find((fichier) => fichier.principal) ?? fichiers[0]);
  const cible = typeof nomVise === "string" ? nomVise : nomVise ? nomFichier(nomVise) : undefined;
  const versions = fichiers.filter((fichier) => nomFichier(fichier) === cible);
  if (versions.length === 0) throw introuvable("Fichier");
  return { fiche, nom: cible!, versions };
}

/** Empreinte d'un fichier source : change dès que le fichier change, ce qui invalide les exports. */
function empreinte(fichier: FichierInterne): string {
  const base = fichier.sha256 ?? `${fichier.cle_stockage}:${fichier.taille_octets ?? ""}`;
  return createHash("sha256").update(base).digest("hex").slice(0, 20);
}

function sourcePourConversion(versions: FichierInterne[]): FichierInterne & { format: FormatSource } {
  for (const format of FORMATS_SOURCE) {
    const fichier = versions.find((version) => version.format === format);
    if (fichier) return fichier as FichierInterne & { format: FormatSource };
  }
  throw new ErreurApi(422, "not_convertible", "Le format d'origine de ce fichier ne peut pas être converti.");
}

async function lireSource(fichier: FichierInterne & { format: FormatSource }): Promise<Table> {
  const reponse = await lireObjet(fichier.cle_stockage);
  if (!reponse) throw introuvable("Fichier");
  return lireTable(await reponse.text(), fichier.format);
}

/**
 * URL signée (R2) pour télécharger un fichier dans le format demandé.
 * Format d'origine : lien direct. Sinon : conversion une seule fois par version du fichier,
 * rangée dans `exports/<empreinte>/`, puis lien vers ce fichier.
 */
/** Formats livrés seulement tels quels, sans conversion. */
export const FORMATS_NATIFS = ["ics", "pdf", "xml", "zip", "parquet", "3tz", "glb", "obj", "stl"] as const;
type FormatNatif = (typeof FORMATS_NATIFS)[number];

function estFormatNatif(format: FormatSortie | FormatNatif): format is FormatNatif {
  return (FORMATS_NATIFS as readonly string[]).includes(format);
}

export async function lienTelechargement(slug: string, format: FormatSortie | FormatNatif, nom?: string, inline = false, prive = false): Promise<string> {
  const { fiche, nom: nomCible, versions } = await fichiersDe(slug, nom, prive);
  const nomTelecharge = `${nomCible === slug ? slug : `${slug}-${nomCible}`}.${format}`;
  const options = { expiration: DUREE_LIEN, nomFichier: nomTelecharge, inline, typeContenu: TYPES_NATIFS[format] };

  const natif = versions.find((version) => version.format === format);
  if (natif) return lienSigne(natif.cle_stockage, options);
  if (estFormatNatif(format)) {
    throw new ErreurApi(422, "not_convertible", `Aucun fichier ${format.toUpperCase()} d’origine n’est disponible pour cette donnée.`);
  }

  const source = sourcePourConversion(versions);
  if ((source.taille_octets ?? 0) > TAILLE_MAX_CONVERSION) {
    throw new ErreurApi(413, "too_large_to_convert", `Fichier trop volumineux pour être converti : téléchargez-le en ${source.format.toUpperCase()}.`);
  }
  // Un fichier d'une autre source (ex. OpenStreetMap dans une donnée GeoAlgeria) garde sa source et sa licence.
  const metadonnees = {
    titre: texteMultilingue(fiche.titre),
    source: source.sources?.nom ?? (fiche.sources as { nom?: string } | null)?.nom ?? null,
    licence: source.licence_code ?? ([fiche.licence_code, fiche.licence_details].filter(Boolean).join(" — ") || null),
    urlFiche: `${URL_SITE}/datasets/${slug}`,
  };
  // Une donnée et ses métadonnées (reprises dans la feuille « about » du XLSX) font partie de la clé :
  // deux données au fichier identique n'échangent pas leurs exports, et une correction de titre les renouvelle.
  const version = createHash("sha256").update(`${empreinte(source)}:${JSON.stringify(metadonnees)}`).digest("hex").slice(0, 20);
  const cleExport = `exports/${slug}/${version}/${nomCible}.${format}`;
  if (!(await infosObjet(cleExport))) {
    const contenu = convertir(await lireSource(source), format, metadonnees);
    await ecrireObjet(cleExport, contenu, TYPES_CONTENU[format], "private, max-age=31536000, immutable");
  }
  return lienSigne(cleExport, options);
}

// ---------------------------------------------------------------- Aperçu de l'équipe

/** Durée des liens de lecture de l'aperçu : le temps de relire une fiche sans la recharger. */
const DUREE_LIEN_APERCU = 3600;

/**
 * La fiche telle que `/v1/datasets/{slug}` la donnera une fois publiée, avec son statut. Seules les adresses de lecture
 * changent, parce que les routes publiques refusent encore cette donnée : lien signé, et tuiles 3D par la route admin.
 */
export async function ficheApercu(slug: string) {
  const resultat = await chargerFicheInterne(slug, true);
  if (!resultat) throw introuvable("Donnée");
  const { fiche, fichiers } = resultat;
  const publique = versFiche(fiche, fichiers);
  const ressources = await Promise.all(
    publique.ressources.map(async (ressource) => ({
      ...ressource,
      fichiers: await Promise.all(
        ressource.fichiers.map(async (fichier) => {
          const { cle_stockage } = fichiers.find((candidat) => nomFichier(candidat) === ressource.nom && candidat.format === fichier.format)!;
          const url = await lienSigne(cle_stockage, { expiration: DUREE_LIEN_APERCU, nomFichier: `${ressource.nom}.${fichier.format}`, inline: true, typeContenu: TYPES_NATIFS[fichier.format] });
          return { ...fichier, url, ...(fichier.tileset ? { tileset: fichier.tileset.replace("/v1/datasets/", "/v1/admin/datasets/") } : {}) };
        })
      ),
    }))
  );
  return { ...publique, statut: fiche.statut, ressources };
}

// ---------------------------------------------------------------- Modèles 3D (.3tz lu tuile par tuile)

/** Clé R2 des modèles ouverts récemment : une vue demande une centaine de tuiles, pas une centaine de lectures en base. */
const modelesOuverts = new Map<string, { cle: string; fin: number }>();
const DUREE_MODELE_MS = 60_000;

/** Fichier `.3tz` d'une donnée redistribuable (publiée, sauf `prive`), à la version demandée (empreinte de son adresse de lecture). */
export async function cleModele3D(slug: string, nom: string, version: string, prive = false): Promise<string> {
  const identifiant = `${prive ? "prive" : "public"}/${slug}/${nom}/${version}`;
  const connu = modelesOuverts.get(identifiant);
  if (connu && connu.fin > Date.now()) return connu.cle;
  const { versions } = await fichiersDe(slug, nom, prive);
  const fichier = versions.find((candidat) => candidat.format === "3tz");
  if (!fichier) throw introuvable("Modèle 3D");
  if (empreinteModele(fichier) !== version) {
    throw new ErreurApi(404, "outdated_model", "Ce modèle 3D a été remplacé : relisez la fiche de la donnée pour avoir sa nouvelle adresse.");
  }
  if (modelesOuverts.size > 50) modelesOuverts.clear();
  modelesOuverts.set(identifiant, { cle: fichier.cle_stockage, fin: Date.now() + DUREE_MODELE_MS });
  return fichier.cle_stockage;
}

// ---------------------------------------------------------------- Paquet complet (format=package)

/**
 * URL signée du paquet complet d'une donnée : tous les fichiers d'origine de la version courante, avec
 * README.md, LICENCE.txt et datapackage.json, dans un zip fabriqué une seule fois par version
 * (`exports/<slug>/paquet/<empreinte>/`). Jamais pour une donnée non redistribuable (403 de `fichiersDe`).
 */
export async function lienPaquetComplet(slug: string, prive = false): Promise<string> {
  const { fiche } = await fichiersDe(slug, undefined, prive);
  const ligne = fiche as unknown as Record<string, unknown>;
  const fichiers = ((ligne.versions as { fichiers?: FichierInterne[] | null } | null)?.fichiers ?? []).filter((fichier) => fichier.cle_stockage);
  if (fichiers.length === 0) throw introuvable("Fichier");
  const total = tailleTotale(fichiers.map((fichier) => ({ taille: fichier.taille_octets })));
  if (total != null && total > TAILLE_MAX_PAQUET) {
    throw new ErreurApi(413, "package_too_large", "Données trop volumineuses pour un paquet : téléchargez les fichiers un par un.", {
      taille: total,
      limite: TAILLE_MAX_PAQUET,
    });
  }

  const version = (ligne.versions ?? null) as DescriptionPaquet["version"];
  const source = (ligne.sources ?? null) as { slug?: string; nom: string; url?: string | null } | null;
  const licence = (ligne.licences ?? null) as { code: string; nom?: string | null; url?: string | null } | null;
  const description: DescriptionPaquet = {
    slug,
    titre: (ligne.titre ?? null) as Record<string, string> | null,
    description: (ligne.description ?? null) as Record<string, string> | null,
    readme: (ligne.readme as string | null) ?? null,
    source,
    urlSource: (ligne.url_source as string | null) ?? null,
    licence: licence ?? (ligne.licence_code ? { code: String(ligne.licence_code) } : null),
    licenceDetails: (ligne.licence_details as string | null) ?? null,
    motsCles: (ligne.mots_cles as string[] | null) ?? [],
    version: version ? { numero: version.numero ?? null, publie_le: version.publie_le ?? null, colonnes: version.colonnes ?? null } : null,
    fichiers: fichiers.map((fichier) => ({
      nom: nomFichier(fichier),
      format: fichier.format,
      taille: fichier.taille_octets,
      principal: fichier.principal,
      source: fichier.sources ?? null,
      licence_code: fichier.licence_code ?? null,
    })),
    urlSite: `${URL_SITE}/datasets/${slug}`,
    urlApi: `https://api.data-dz.com/v1/datasets/${slug}`,
  };

  // Les métadonnées font partie de la clé : une correction de titre ou de licence renouvelle le paquet.
  const { fichiers: _f, ...meta } = description;
  const cle = createHash("sha256")
    .update(JSON.stringify({ v: VERSION_PAQUET, meta, fichiers: fichiers.map((fichier) => [nomFichier(fichier), fichier.format, empreinte(fichier)]) }))
    .digest("hex")
    .slice(0, 20);
  const cleExport = `exports/${slug}/paquet/${cle}/${slug}.zip`;
  const options = { expiration: DUREE_LIEN, nomFichier: `${slug}.zip`, typeContenu: "application/zip" };
  if (await infosObjet(cleExport)) return lienSigne(cleExport, options);

  const date = new Date();
  const entrees: EntreeZip[] = [
    { chemin: `${slug}/README.md`, contenu: creerReadme(description, date) },
    { chemin: `${slug}/LICENCE.txt`, contenu: creerLicence(description) },
    { chemin: `${slug}/datapackage.json`, contenu: `${JSON.stringify(creerDatapackage(description, date), null, 2)}\n` },
  ];
  let lu = 0;
  for (const [index, fichier] of fichiers.entries()) {
    const reponse = await lireObjet(fichier.cle_stockage);
    if (!reponse) throw introuvable("Fichier");
    const contenu = new Uint8Array(await reponse.arrayBuffer());
    lu += contenu.length;
    if (lu > TAILLE_MAX_PAQUET) {
      throw new ErreurApi(413, "package_too_large", "Données trop volumineuses pour un paquet : téléchargez les fichiers un par un.", { limite: TAILLE_MAX_PAQUET });
    }
    entrees.push({ chemin: `${slug}/${cheminFichier(description.fichiers[index])}`, contenu });
  }
  await ecrireObjet(cleExport, creerZip(entrees, date), "application/zip", "private, max-age=31536000, immutable");
  return lienSigne(cleExport, options);
}

// ---------------------------------------------------------------- Lignes (route /data)

/** Petit cache mémoire des tables lues (Fluid compute réutilise l'instance entre requêtes). */
const cacheTables = new Map<string, { table: Table; lu: number }>();
const TAILLE_CACHE = 4;

export async function lireTableDonnee(slug: string, nom?: string, prive = false) {
  const { nom: nomCible, versions } = await fichiersDe(slug, nom, prive);
  const source = sourcePourConversion(versions);
  if ((source.taille_octets ?? 0) > TAILLE_MAX_CONVERSION) {
    throw new ErreurApi(413, "too_large", "Fichier trop volumineux pour être lu par l'API : utilisez /download dans son format d'origine.");
  }
  const cle = empreinte(source);
  let entree = cacheTables.get(cle);
  if (!entree) {
    entree = { table: await lireSource(source), lu: Date.now() };
    cacheTables.set(cle, entree);
    if (cacheTables.size > TAILLE_CACHE) {
      const plusAncienne = [...cacheTables.entries()].sort((a, b) => a[1].lu - b[1].lu)[0][0];
      cacheTables.delete(plusAncienne);
    }
  }
  entree.lu = Date.now();
  return { nom: nomCible, table: entree.table };
}
