import { chargerFicheInterne, listerDonnees, listerLicences } from "../catalogue.js";
import { lignesAPlat } from "../conversion.js";
import { lireTableDonnee } from "../fichiers.js";
import { chargerChiffresWilayas, type ChiffresWilayas } from "../wilayas.js";
import type { Textes } from "./langue.js";

type Ligne = Record<string, unknown>;

/** Ce que DjazAI lit d'une donnée du catalogue (résumé de `/v1/datasets`). */
export interface DonneeDjazAI {
  slug: string;
  titre: Textes | null;
  description: Textes | null;
  mots_cles: string[] | null;
  categorie_slug: string | null;
  licence_code: string | null;
  mis_a_jour_le: string | null;
  illustration_url: string | null;
  diffusion_restreinte: boolean;
  infos_source: Record<string, unknown> | null;
  source: { slug: string; nom: string; url?: string | null } | null;
  version: { numero?: string | null; nb_lignes?: number | null; colonnes?: unknown } | null;
  ressources: { nom: string; principal: boolean; source?: { slug: string; nom: string } | null; fichiers: { format: string }[] }[];
}

/**
 * Tout ce que DjazAI lit passe par ici : l'API en production, un double dans les tests, l'API publique en ligne dans
 * l'évaluation (`scripts/djazai/`). Aucun autre fichier de `src/lib/djazai/` ne lit la base ni R2.
 */
export interface AccesDonnees {
  catalogue(): Promise<DonneeDjazAI[]>;
  licences(): Promise<Map<string, string | null>>;
  readme(slug: string): Promise<string | null>;
  /** Lignes d'un fichier (le principal par défaut), points compris en `longitude` / `latitude`. */
  lignes(slug: string, fichier?: string): Promise<{ nom: string; lignes: Ligne[] }>;
  chiffres(): Promise<ChiffresWilayas>;
}

const DUREE_CATALOGUE_MS = 60_000;
let catalogueLu: { expire: number; donnees: Promise<DonneeDjazAI[]> } | null = null;

async function lireCatalogue(): Promise<DonneeDjazAI[]> {
  const donnees: DonneeDjazAI[] = [];
  for (let page = 1; page <= 10; page++) {
    const resultat = await listerDonnees({ sort: "name", page, limit: 100 });
    donnees.push(...(resultat.data as unknown as DonneeDjazAI[]));
    if (page >= resultat.pagination.pages) break;
  }
  return donnees;
}

export const accesApi: AccesDonnees = {
  catalogue() {
    if (!catalogueLu || catalogueLu.expire < Date.now()) {
      const donnees = lireCatalogue();
      catalogueLu = { expire: Date.now() + DUREE_CATALOGUE_MS, donnees };
      donnees.catch(() => {
        catalogueLu = null;
      });
    }
    return catalogueLu.donnees;
  },
  async licences() {
    const licences = (await listerLicences()) as { code: string; url: string | null }[];
    return new Map(licences.map((licence) => [licence.code, licence.url]));
  },
  async readme(slug) {
    const resultat = await chargerFicheInterne(slug);
    const readme = resultat ? (resultat.fiche as Record<string, unknown>).readme : null;
    return typeof readme === "string" ? readme : null;
  },
  async lignes(slug, fichier) {
    // `lireTableDonnee` refuse déjà les données non redistribuables et les fichiers trop gros.
    const { nom, table } = await lireTableDonnee(slug, fichier);
    const points = table.geometries?.map((geometrie) => (geometrie?.type === "Point" ? geometrie : null)) ?? null;
    return { nom, lignes: lignesAPlat({ ...table, geometries: points }) };
  },
  chiffres: chargerChiffresWilayas,
};

/** Part du total réel couverte par la donnée (`infos_source.couverture_pct`), ou `null` si la source ne la donne pas. */
export function couvertureDe(donnee: Pick<DonneeDjazAI, "infos_source">): number | null {
  const pct = Number(donnee.infos_source?.couverture_pct ?? NaN);
  return Number.isFinite(pct) && pct > 0 ? pct : null;
}

/** Sous ce seuil, un nombre de lieux n'est qu'un recensement partiel : ni classement spontané, ni taux par habitant. */
export const COUVERTURE_COMPLETE = 95;
export const estPartielle = (donnee: Pick<DonneeDjazAI, "infos_source">) => {
  const pct = couvertureDe(donnee);
  return pct !== null && pct < COUVERTURE_COMPLETE;
};
export const estOsm = (donnee: Pick<DonneeDjazAI, "source">) => donnee.source?.slug === "openstreetmap";
