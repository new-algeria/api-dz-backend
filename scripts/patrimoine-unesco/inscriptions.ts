// Patrimoine de l'Algérie inscrit à l'UNESCO : liste tenue à la main, vérifiée sur les listes officielles.
//   - Patrimoine mondial : https://whc.unesco.org/en/statesparties/dz (numéros des biens, années d'inscription).
//   - Patrimoine culturel immatériel : https://ich.unesco.org/en/state/algeria-DZ?info=elements-on-the-lists
// Coordonnées : Wikidata (CC0), du bien lui-même pour le patrimoine mondial, de la ville principale de la région citée
// dans le titre pour un élément immatériel localisé. Un élément national (raï, couscous…) n'a pas de point.
// À mettre à jour après chaque session du Comité (décembre) : ajouter la ligne, relancer la synchro.

import { localiser, type Wilaya } from "../osm/nettoyage.js";

export type TypeInscription = "patrimoine-mondial" | "immateriel";

export interface Lieu {
  nom: string;
  lon: number;
  lat: number;
}

export interface Inscription {
  id: string;
  nom: string;
  nom_en: string;
  type: TypeInscription;
  liste: "patrimoine-mondial" | "representative" | "sauvegarde-urgente";
  /** Patrimoine mondial seulement : culturel ou mixte (culturel et naturel). */
  categorie?: "culturel" | "mixte";
  annee: number;
  /** Région ou lieu cité par l'UNESCO, en clair. */
  region?: string;
  lieux: Lieu[];
  url: string;
  wikidata?: string;
}

const WHC = (id: number) => `https://whc.unesco.org/en/list/${id}`;
const ICH = (chemin: string) => `https://ich.unesco.org/en/${chemin}`;

// Villes (Wikidata, CC0) des éléments immatériels localisés.
const TIMIMOUN: Lieu = { nom: "Timimoun", lon: 0.233333, lat: 29.25 };
const DJANET: Lieu = { nom: "Djanet", lon: 9.485278, lat: 24.555 };
const ADRAR: Lieu = { nom: "Adrar", lon: -0.293889, lat: 27.874167 };
const IN_SALAH: Lieu = { nom: "In Salah", lon: 2.4825, lat: 27.195 };
const TLEMCEN: Lieu = { nom: "Tlemcen", lon: -1.316667, lat: 34.882778 };
const EL_ABIODH: Lieu = { nom: "El Abiodh Sidi Cheikh", lon: 0.544444, lat: 32.898611 };

export const INSCRIPTIONS: Inscription[] = [
  // Patrimoine mondial (7 biens culturels ou mixtes).
  { id: "whc-102", nom: "Al Qal'a des Béni Hammad", nom_en: "Al Qal'a of Beni Hammad", type: "patrimoine-mondial", liste: "patrimoine-mondial", categorie: "culturel", annee: 1980, lieux: [{ nom: "Al Qal'a des Béni Hammad", lon: 4.793333, lat: 35.813889 }], url: WHC(102), wikidata: "Q500367" },
  { id: "whc-191", nom: "Djémila", nom_en: "Djémila", type: "patrimoine-mondial", liste: "patrimoine-mondial", categorie: "culturel", annee: 1982, lieux: [{ nom: "Djémila", lon: 5.73667, lat: 36.32056 }], url: WHC(191), wikidata: "Q457362" },
  { id: "whc-188", nom: "Vallée du M'Zab", nom_en: "M'Zab Valley", type: "patrimoine-mondial", liste: "patrimoine-mondial", categorie: "culturel", annee: 1982, lieux: [{ nom: "Vallée du M'Zab", lon: 3.681389, lat: 32.487222 }], url: WHC(188), wikidata: "Q724484" },
  { id: "whc-179", nom: "Tassili n'Ajjer", nom_en: "Tassili n'Ajjer", type: "patrimoine-mondial", liste: "patrimoine-mondial", categorie: "mixte", annee: 1982, region: "Plateau du Tassili (wilayas d'Illizi et de Djanet)", lieux: [{ nom: "Tassili n'Ajjer", lon: 9.0, lat: 25.666667 }], url: WHC(179), wikidata: "Q190048" },
  { id: "whc-194", nom: "Timgad", nom_en: "Timgad", type: "patrimoine-mondial", liste: "patrimoine-mondial", categorie: "culturel", annee: 1982, lieux: [{ nom: "Timgad", lon: 6.46872, lat: 35.48483 }], url: WHC(194), wikidata: "Q459629" },
  { id: "whc-193", nom: "Tipasa", nom_en: "Tipasa", type: "patrimoine-mondial", liste: "patrimoine-mondial", categorie: "culturel", annee: 1982, lieux: [{ nom: "Tipasa", lon: 2.441918, lat: 36.594243 }], url: WHC(193), wikidata: "Q3529269" },
  { id: "whc-565", nom: "Casbah d'Alger", nom_en: "Kasbah of Algiers", type: "patrimoine-mondial", liste: "patrimoine-mondial", categorie: "culturel", annee: 1992, lieux: [{ nom: "Casbah d'Alger", lon: 3.06028, lat: 36.78333 }], url: WHC(565), wikidata: "Q662102" },

  // Patrimoine culturel immatériel (liste de l'UNESCO pour l'Algérie, éléments partagés avec d'autres pays compris).
  { id: "ich-00121", nom: "L'Ahellil du Gourara", nom_en: "Ahellil of Gourara", type: "immateriel", liste: "representative", annee: 2008, region: "Gourara", lieux: [TIMIMOUN], url: ICH("RL/ahellil-of-gourara-00121") },
  { id: "ich-00668", nom: "Rites et savoir-faire artisanaux associés à la tradition du costume nuptial de Tlemcen", nom_en: "Rites and craftsmanship associated with the wedding costume tradition of Tlemcen", type: "immateriel", liste: "representative", annee: 2012, region: "Tlemcen", lieux: [TLEMCEN], url: ICH("RL/rites-and-craftsmanship-associated-with-the-wedding-costume-tradition-of-tlemcen-00668") },
  { id: "ich-00660", nom: "Pèlerinage annuel au mausolée de Sidi 'Abd el-Qader Ben Mohammed (Sidi Cheikh)", nom_en: "Annual pilgrimage to the mausoleum of Sidi ‘Abd el-Qader Ben Mohammed (Sidi Cheikh)", type: "immateriel", liste: "representative", annee: 2013, region: "El Abiodh Sidi Cheikh", lieux: [EL_ABIODH], url: ICH("RL/annual-pilgrimage-to-the-mausoleum-of-sidi-abd-el-qader-ben-mohammed-sidi-cheikh-00660") },
  { id: "ich-00891", nom: "Pratiques et savoirs liés à l'imzad des communautés touarègues de l'Algérie, du Mali et du Niger", nom_en: "Practices and knowledge linked to the Imzad of the Tuareg communities of Algeria, Mali and Niger", type: "immateriel", liste: "representative", annee: 2013, region: "Communautés touarègues", lieux: [], url: ICH("RL/practices-and-knowledge-linked-to-the-imzad-of-the-tuareg-communities-of-algeria-mali-and-niger-00891") },
  { id: "ich-00665", nom: "Rituel et cérémonies de la Sebeïba dans l'oasis de Djanet", nom_en: "Ritual and ceremonies of Sebeïba in the oasis of Djanet, Algeria", type: "immateriel", liste: "representative", annee: 2014, region: "Oasis de Djanet", lieux: [DJANET], url: ICH("RL/ritual-and-ceremonies-of-sebeiba-in-the-oasis-of-djanet-algeria-00665") },
  { id: "ich-00667", nom: "Le Sbuâ, pèlerinage annuel à la zaouïa de Sidi El Hadj Belkacem au Gourara", nom_en: "Sbuâ, annual pilgrimage to the zawiya of Sidi El Hadj Belkacem in Gourara", type: "immateriel", liste: "representative", annee: 2015, region: "Gourara", lieux: [TIMIMOUN], url: ICH("RL/sbua-annual-pilgrimage-to-the-zawiya-of-sidi-el-hadj-belkacem-in-gourara-00667") },
  { id: "ich-01274", nom: "Savoirs et savoir-faire des mesureurs d'eau des foggaras ou aiguadiers du Touat et du Tidikelt", nom_en: "Knowledge and skills of the water measurers of the foggaras or water bailiffs of Touat and Tidikelt", type: "immateriel", liste: "sauvegarde-urgente", annee: 2018, region: "Touat et Tidikelt", lieux: [ADRAR, IN_SALAH], url: ICH("USL/knowledge-and-skills-of-the-water-measurers-of-the-foggaras-or-water-bailiffs-of-touat-and-tidikelt-01274") },
  { id: "ich-01602", nom: "Savoirs, savoir-faire et pratiques liés à la production et à la consommation du couscous", nom_en: "Knowledge, know-how and practices pertaining to the production and consumption of couscous", type: "immateriel", liste: "representative", annee: 2020, lieux: [], url: ICH("RL/knowledge-know-how-and-practices-pertaining-to-the-production-and-consumption-of-couscous-01602") },
  { id: "ich-01718", nom: "La calligraphie arabe : savoirs, compétences et pratiques", nom_en: "Arabic calligraphy: knowledge, skills and practices", type: "immateriel", liste: "representative", annee: 2021, lieux: [], url: ICH("RL/arabic-calligraphy-knowledge-skills-and-practices-01718") },
  { id: "ich-01894", nom: "Le raï, chant populaire folklorique d'Algérie", nom_en: "Raï, popular folk song of Algeria", type: "immateriel", liste: "representative", annee: 2022, lieux: [], url: ICH("RL/rai-popular-folk-song-of-algeria-01894") },
  { id: "ich-01951", nom: "Arts, savoir-faire et pratiques associés à la gravure sur métaux (or, argent et cuivre)", nom_en: "Arts, skills and practices associated with engraving on metals (gold, silver and copper)", type: "immateriel", liste: "representative", annee: 2023, lieux: [], url: ICH("RL/arts-skills-and-practices-associated-with-engraving-on-metals-gold-silver-and-copper-01951") },
  { id: "ich-02139", nom: "Le costume féminin de cérémonie de l'Est algérien : savoirs et savoir-faire associés à la confection et à l'ornementation de la gandoura, de la melehfa, du caftan, du quat et du lhef", nom_en: "The women’s ceremonial costume in the Eastern region of Algeria: knowledge and skills associated with the making and adornment of the Gandoura, the Melehfa, the Caftan, the Quat and the Lhef", type: "immateriel", liste: "representative", annee: 2024, region: "Est de l'Algérie", lieux: [], url: ICH("RL/the-women-s-ceremonial-costume-in-the-eastern-region-of-algeria-knowledge-and-skills-associated-with-the-making-and-adornment-of-the-gandoura-the-melehfa-the-caftan-the-quat-and-the-lhef-02139") },
  { id: "ich-02245", nom: "L'oud : pratiques, savoir-faire et arts du spectacle", nom_en: "Oud instrument: practices, skills and performing arts", type: "immateriel", liste: "representative", annee: 2026, lieux: [], url: ICH("RL/oud-instrument-practices-skills-and-performing-arts-02245") },
  { id: "ich-02280", nom: "L'art de l'ornementation architecturale en zellige, céramique émaillée : savoirs et savoir-faire associés", nom_en: "The art of architectural ornamentation in zellidje, glazed ceramics: associated knowledge and skills", type: "immateriel", liste: "representative", annee: 2026, lieux: [], url: ICH("RL/the-art-of-architectural-ornamentation-in-zellidje-glazed-ceramics-associated-knowledge-and-skills-02280") },
  { id: "ich-02282", nom: "Al Saafiyat et fibres végétales : artisanat et traditions sociales", nom_en: "Al Saafiyat and plant fibers: craft and social traditions", type: "immateriel", liste: "representative", annee: 2026, lieux: [], url: ICH("RL/al-saafiyat-and-plant-fibers-craft-and-social-traditions-02282") },
  { id: "ich-02447", nom: "Le henné : rituels, pratiques esthétiques et sociales", nom_en: "Henna: rituals, aesthetic and social practices", type: "immateriel", liste: "representative", annee: 2026, lieux: [], url: ICH("RL/henna-rituals-aesthetic-and-social-practices-02447") },
];

export const LIBELLES_TYPE: Record<TypeInscription, string> = {
  "patrimoine-mondial": "Patrimoine mondial",
  immateriel: "Patrimoine culturel immatériel",
};

export const LIBELLES_LISTE: Record<Inscription["liste"], string> = {
  "patrimoine-mondial": "Liste du patrimoine mondial",
  representative: "Liste représentative du patrimoine culturel immatériel de l'humanité",
  "sauvegarde-urgente": "Liste du patrimoine culturel immatériel nécessitant une sauvegarde urgente",
};

export interface LieuLocalise extends Lieu {
  code_wilaya: string;
  wilaya: string;
  wilaya_ar: string;
}

/** Wilaya de chaque lieu (contours de `divisions-administratives`). Un lieu hors des contours est une erreur de saisie. */
export function localiserLieux(inscription: Inscription, wilayas: Wilaya[]): LieuLocalise[] {
  return inscription.lieux.map((lieu) => {
    const trouve = localiser([lieu.lon, lieu.lat], wilayas);
    if (!trouve) throw new Error(`${inscription.id} : « ${lieu.nom} » n'est dans aucune wilaya.`);
    return { ...lieu, code_wilaya: trouve.wilaya.code, wilaya: trouve.wilaya.nom_fr, wilaya_ar: trouve.wilaya.nom_ar };
  });
}

/** Contrôles de cohérence de la liste (identifiants uniques, années plausibles, adresses officielles). */
export function verifierListe(inscriptions: Inscription[] = INSCRIPTIONS): string[] {
  const erreurs: string[] = [];
  const ids = new Set<string>();
  const anneeMax = new Date().getUTCFullYear();
  for (const i of inscriptions) {
    if (ids.has(i.id)) erreurs.push(`${i.id} : identifiant en double`);
    ids.add(i.id);
    if (i.annee < (i.type === "immateriel" ? 2008 : 1978) || i.annee > anneeMax) erreurs.push(`${i.id} : année ${i.annee} impossible`);
    const attendu = i.type === "immateriel" ? "https://ich.unesco.org/en/" : "https://whc.unesco.org/en/list/";
    if (!i.url.startsWith(attendu)) erreurs.push(`${i.id} : adresse ${i.url} hors de la liste officielle`);
    if (i.type === "patrimoine-mondial" && (i.lieux.length !== 1 || !i.categorie)) erreurs.push(`${i.id} : un bien du patrimoine mondial a un lieu et une catégorie`);
    if (i.type === "immateriel" && i.liste === "patrimoine-mondial") erreurs.push(`${i.id} : liste incompatible`);
  }
  return erreurs;
}

export interface Fichiers {
  inscriptions: Record<string, unknown>[];
  lieux: { type: "FeatureCollection"; features: Record<string, unknown>[] };
  rapport: {
    nb_inscriptions: number;
    nb_patrimoine_mondial: number;
    nb_immateriel: number;
    nb_sauvegarde_urgente: number;
    premiere_annee: number;
    derniere_annee: number;
    derniere_inscription: string;
    nb_lieux: number;
    nb_wilayas: number;
  };
}

/** Table des inscriptions (une ligne chacune, la plus ancienne d'abord) et carte des lieux (un point par lieu). */
export function construireFichiers(wilayas: Wilaya[], inscriptions: Inscription[] = INSCRIPTIONS): Fichiers {
  const erreurs = verifierListe(inscriptions);
  if (erreurs.length) throw new Error(`Liste UNESCO incohérente :\n${erreurs.join("\n")}`);
  const triees = [...inscriptions].sort((a, b) => a.annee - b.annee || a.id.localeCompare(b.id));
  const lignes: Record<string, unknown>[] = [];
  const features: Record<string, unknown>[] = [];
  for (const i of triees) {
    const lieux = localiserLieux(i, wilayas);
    const premier = lieux[0];
    lignes.push({
      nom: i.nom,
      annee: i.annee,
      type: LIBELLES_TYPE[i.type],
      liste: LIBELLES_LISTE[i.liste],
      categorie: i.categorie ?? null,
      region: i.region ?? (lieux.length ? null : "Algérie (élément national ou partagé)"),
      wilayas: [...new Set(lieux.map((l) => l.wilaya))].join(" · ") || null,
      codes_wilaya: [...new Set(lieux.map((l) => l.code_wilaya))].join(" · ") || null,
      lat: premier?.lat ?? null,
      lon: premier?.lon ?? null,
      nom_en: i.nom_en,
      url_unesco: i.url,
      identifiant_unesco: i.id,
      wikidata: i.wikidata ?? null,
    });
    for (const lieu of lieux) {
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [lieu.lon, lieu.lat] },
        properties: {
          nom: i.nom,
          type: LIBELLES_TYPE[i.type],
          annee: i.annee,
          lieu: lieu.nom,
          precision: i.type === "patrimoine-mondial" ? "bien inscrit" : "ville principale de la région citée",
          code_wilaya: lieu.code_wilaya,
          wilaya: lieu.wilaya,
          wilaya_ar: lieu.wilaya_ar,
          url_unesco: i.url,
          identifiant_unesco: i.id,
          // Photo du lieu dans la popup de la carte du site (P18 de Wikidata).
          wikidata: i.wikidata ?? null,
        },
      });
    }
  }
  const annees = triees.map((i) => i.annee);
  const derniere = triees.at(-1)!;
  return {
    inscriptions: lignes,
    lieux: { type: "FeatureCollection", features },
    rapport: {
      nb_inscriptions: triees.length,
      nb_patrimoine_mondial: triees.filter((i) => i.type === "patrimoine-mondial").length,
      nb_immateriel: triees.filter((i) => i.type === "immateriel").length,
      nb_sauvegarde_urgente: triees.filter((i) => i.liste === "sauvegarde-urgente").length,
      premiere_annee: Math.min(...annees),
      derniere_annee: Math.max(...annees),
      derniere_inscription: derniere.nom,
      nb_lieux: features.length,
      nb_wilayas: new Set(features.map((f) => (f.properties as { code_wilaya: string }).code_wilaya)).size,
    },
  };
}

/** CSV (séparateur virgule, guillemets doublés), colonnes dans l'ordre de la première ligne. */
export function enCsv(lignes: Record<string, unknown>[]): string {
  const colonnes = Object.keys(lignes[0] ?? {});
  const cellule = (v: unknown) => {
    const texte = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
  };
  return [colonnes.join(","), ...lignes.map((l) => colonnes.map((c) => cellule(l[c])).join(","))].join("\n") + "\n";
}
