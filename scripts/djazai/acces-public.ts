import type { AccesDonnees, DonneeDjazAI } from "../../src/lib/djazai/acces.js";
import type { ChiffresWilayas } from "../../src/lib/wilayas.js";

/** Les mêmes lectures que l'API, mais par ses routes publiques : l'évaluation tourne sans clé Supabase ni R2. */
const BASE = process.env.API_URL ?? "https://api.data-dz.com";

const garde = new Map<string, Promise<unknown>>();
function lire<T>(chemin: string): Promise<T> {
  let lecture = garde.get(chemin);
  if (!lecture) {
    lecture = (async () => {
      for (let essai = 0; ; essai++) {
        const reponse = await fetch(`${BASE}${chemin}`);
        if (reponse.ok) return reponse.json();
        if (essai >= 4 || (reponse.status !== 429 && reponse.status < 500)) throw new Error(`${reponse.status} ${chemin}`);
        await new Promise((fini) => setTimeout(fini, (Number(reponse.headers.get("retry-after")) || 5) * 1000));
      }
    })();
    garde.set(chemin, lecture);
  }
  return lecture as Promise<T>;
}

export const accesPublic: AccesDonnees = {
  async catalogue() {
    const donnees: DonneeDjazAI[] = [];
    for (let page = 1; ; page++) {
      const lot = await lire<{ data: DonneeDjazAI[]; pagination: { pages: number } }>(`/v1/datasets?sort=name&limit=100&page=${page}`);
      donnees.push(...lot.data);
      if (page >= lot.pagination.pages) return donnees;
    }
  },
  async licences() {
    return new Map();
  },
  async readme(slug) {
    const fiche = await lire<{ readme?: string | null }>(`/v1/datasets/${slug}`);
    return fiche.readme ?? null;
  },
  async lignes(slug, fichier) {
    const lignes: Record<string, unknown>[] = [];
    let nom = fichier ?? slug;
    // Au plus 20 000 lignes : assez pour juger une réponse sans épuiser la limite de débit publique.
    for (let offset = 0; offset < 20_000; offset += 1000) {
      const lot = await lire<{ data: Record<string, unknown>[]; fichier: string; pagination: { total: number } }>(
        `/v1/datasets/${slug}/data?limit=1000&offset=${offset}${fichier ? `&file=${encodeURIComponent(fichier)}` : ""}`
      );
      lignes.push(...lot.data);
      nom = lot.fichier;
      if (offset + 1000 >= lot.pagination.total) break;
    }
    return { nom, lignes };
  },
  chiffres: () => lire<ChiffresWilayas>("/v1/wilayas"),
};
