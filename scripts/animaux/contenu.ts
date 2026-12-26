// « Les animaux d'Algérie » (`animaux-algerie`) : fichier, contrôles et textes de la fiche. La liste est dans `animaux.ts`.
import { nombre } from "../commun/publication.js";
import { ANIMAUX, type Animal, type StatutUicn } from "./animaux.js";

export const CODE = "animaux";
export const SLUG = "animaux-algerie";
export const MIGRATION = "20270111000081";
/** Donnée du catalogue relue pour les signalements (GBIF). */
export const FAUNE = { slug: "faune-algerie", fichier: "faune-algerie-especes" } as const;

export const FICHIERS = [{ nom: "animaux", formats: ["json", "csv"], principal: "json" }] as const;

export const STATUTS: Readonly<Record<StatutUicn, string>> = {
  LC: "Préoccupation mineure",
  NT: "Quasi menacé",
  VU: "Vulnérable",
  EN: "En danger",
  CR: "En danger critique",
  EX: "Éteint",
};
const MENACES: readonly StatutUicn[] = ["VU", "EN", "CR"];

export const estMenace = (a: Animal) => a.situation === "Présent" && a.statut !== null && MENACES.includes(a.statut);
export const estDisparu = (a: Animal) => a.situation.startsWith("Disparu");

/** Colonnes lues dans `faune-algerie-especes`. */
export interface EspeceFaune {
  nom_scientifique: string;
  nb_occurrences_non_fossiles: number | null;
  derniere_annee: number | null;
}

export function lignesAnimaux(especes: readonly EspeceFaune[], animaux: readonly Animal[] = ANIMAUX) {
  const parNom = new Map(especes.map((e) => [e.nom_scientifique, e]));
  return animaux.map((a) => {
    const vus = a.signalements ? parNom.get(a.signalements) : undefined;
    const nb = vus?.nb_occurrences_non_fossiles || null;
    return {
      id: a.id,
      nom: a.nom[0],
      nom_en: a.nom[1],
      nom_ar: a.nom[2],
      nom_scientifique: a.scientifique,
      groupe: a.groupe,
      milieu: a.milieu,
      situation: a.situation,
      zone: a.zone[0],
      zone_en: a.zone[1],
      zone_ar: a.zone[2],
      statut_uicn: a.statut,
      statut_uicn_libelle: a.statut ? STATUTS[a.statut] : null,
      description: a.texte[0],
      description_en: a.texte[1],
      description_ar: a.texte[2],
      nb_signalements: nb,
      derniere_annee_signalement: nb ? (vus?.derniere_annee ?? null) : null,
      wikimedia_commons: a.photo ? `File:${a.photo[0]}` : null,
      photo_auteur: a.photo?.[1] ?? null,
      photo_licence: a.photo?.[2] ?? null,
      wikidata: a.wikidata,
    };
  });
}

/** Licences de photo admises : libres, sans clause « pas d'usage commercial » ni « pas de modification ». */
const LICENCES_PHOTO = /^(CC0|Public domain|CC BY(-SA)? \d\.\d( [a-z]{2})?|KOGL Type 1)$/;

/** Erreurs de la liste (doublon, texte vide, photo sans licence libre…) ; vide si tout va bien. */
export function erreursListe(animaux: readonly Animal[] = ANIMAUX): string[] {
  const erreurs: string[] = [];
  const vus = new Set<string>();
  for (const a of animaux) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.id)) erreurs.push(`${a.id} : identifiant invalide`);
    for (const cle of [`id:${a.id}`, `nom:${a.nom[0]}`, `ar:${a.nom[2]}`]) {
      if (vus.has(cle)) erreurs.push(`${a.id} : doublon ${cle}`);
      vus.add(cle);
    }
    for (const [champ, textes] of Object.entries({ nom: a.nom, zone: a.zone, texte: a.texte })) {
      if (textes.length !== 3 || textes.some((t) => !t.trim())) erreurs.push(`${a.id} : ${champ} incomplet`);
      if (!/[\u0600-\u06ff]/.test(textes[2])) erreurs.push(`${a.id} : ${champ} arabe manquant`);
    }
    if (a.photo && !LICENCES_PHOTO.test(a.photo[2])) erreurs.push(`${a.id} : licence de photo « ${a.photo[2]} »`);
    if (a.wikidata && !/^Q\d+$/.test(a.wikidata)) erreurs.push(`${a.id} : Wikidata`);
    if (a.statut === "EX" && !estDisparu(a)) erreurs.push(`${a.id} : éteint mais présent`);
  }
  return erreurs;
}

export interface RapportAnimaux {
  nb_lignes: Record<string, number>;
  nb_animaux: number;
  nb_menaces: number;
  nb_disparus: number;
  nb_avec_signalements: number;
  nb_signalements: number;
  nb_sans_photo: number;
}

export function rapportAnimaux(lignes: ReturnType<typeof lignesAnimaux>, animaux: readonly Animal[] = ANIMAUX): RapportAnimaux {
  return {
    nb_lignes: { animaux: lignes.length },
    nb_animaux: animaux.length,
    nb_menaces: animaux.filter(estMenace).length,
    nb_disparus: animaux.filter(estDisparu).length,
    nb_avec_signalements: lignes.filter((l) => l.nb_signalements).length,
    nb_signalements: lignes.reduce((s, l) => s + (l.nb_signalements ?? 0), 0),
    nb_sans_photo: animaux.filter((a) => !a.photo).length,
  };
}

export function champs(r: RapportAnimaux) {
  return {
    titre: { fr: "Les animaux d'Algérie", en: "The animals of Algeria", ar: "حيوانات الجزائر" },
    description: {
      fr: `${r.nb_animaux} animaux d'Algérie, du fennec au phoque moine : photo, nom en français, en arabe et en anglais, milieu, statut de protection. ${r.nb_menaces} sont menacés dans le monde et ${r.nb_disparus} ont disparu du pays ou presque, comme le lion de l'Atlas.`,
      en: `${r.nb_animaux} animals of Algeria, from the fennec fox to the monk seal: photo, name in English, French and Arabic, habitat, conservation status. ${r.nb_menaces} are threatened worldwide and ${r.nb_disparus} are gone from the country or nearly so, such as the Barbary lion.`,
      ar: `${r.nb_animaux} حيوانًا من الجزائر، من الفنك إلى فقمة الراهب: صورة، والاسم بالعربية والفرنسية والإنجليزية، وبيئة العيش، وحالة الحماية. منها ${r.nb_menaces} مهددة في العالم و${r.nb_disparus} اختفت من البلاد أو كادت، مثل أسد الأطلس.`,
    },
    readme: `## Les animaux d'Algérie

${r.nb_animaux} animaux que l'on peut croiser en Algérie, ou qui y ont vécu : ${r.nb_menaces} sont menacés à l'échelle mondiale, ${r.nb_disparus} ont disparu du pays ou presque.
C'est une **sélection grand public**, pas un inventaire : pour les quelque 9 000 espèces signalées dans le pays, voir la donnée « Faune d'Algérie ».

### Fichier
\`animaux\` : une ligne par animal.
- \`nom\`, \`nom_en\`, \`nom_ar\`, \`nom_scientifique\`, \`groupe\` (mammifère, oiseau…), \`milieu\`
- \`situation\` : présent, domestique, disparu d'Algérie, disparu du Nord
- \`zone\` : là où il vit, volontairement large
- \`statut_uicn\` : statut **mondial** sur la Liste rouge de l'UICN (LC, NT, VU, EN, CR, EX) ; vide s'il n'est pas évalué séparément
- \`description\` : une phrase simple, en trois langues
- \`nb_signalements\`, \`derniere_annee_signalement\` : observations enregistrées dans GBIF
- \`wikimedia_commons\`, \`photo_auteur\`, \`photo_licence\` : photo libre et son crédit

### À savoir
- **Un signalement n'est pas un animal** : ${nombre(r.nb_signalements)} observations ont été enregistrées pour ${r.nb_avec_signalements} de ces animaux. Ce nombre dépend surtout des endroits où les naturalistes sont passés ; il ne dit pas combien d'animaux il reste.
- Pas de signalements pour la tortue caouanne (la source mélange des positions automatiques et des observations) ni pour les races domestiques.
- **Aucun lieu précis n'est donné**, pour ne pas aider le braconnage.
- Les photos montrent l'espèce, mais toutes n'ont pas été prises en Algérie.${r.nb_sans_photo > 0 ? ` Sans photo libre pour l'instant : ${r.nb_sans_photo}.` : ""}
- Le statut mondial peut être meilleur que la situation dans le pays : le caracal n'est pas menacé dans le monde, mais il est devenu très rare ici.

### Sources et licences
Liste, zones et textes : data-dz, sous licence CC BY 4.0. Signalements : GBIF (CC BY 4.0), d'après la donnée « Faune d'Algérie ». Statuts : catégories de la Liste rouge de l'UICN, relevées sur Wikidata (CC0).
**Chaque photo garde sa propre licence** (colonne \`photo_licence\`) : cite son auteur si tu la réutilises.
`,
    categorie_slug: "environnement",
    source_slug: "compilation-data-dz",
    licence_code: "CC-BY-4.0",
    licence_details: "Liste et textes data-dz, signalements GBIF — CC BY 4.0. Chaque photo garde sa propre licence (colonne photo_licence).",
    url_source: "https://www.gbif.org/country/DZ/summary",
    mots_cles: ["animaux", "faune", "nature", "fennec", "lion de l'Atlas", "oiseaux", "maknine", "espèces menacées", "biodiversité", "حيوانات", "الفنك"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_enregistrements: r.nb_animaux,
      animaux_menaces: r.nb_menaces,
      animaux_disparus: r.nb_disparus,
      methode: "Liste tenue à la main ; signalements relus dans la donnée Faune d'Algérie (GBIF) ; statuts mondiaux de l'UICN.",
    },
  };
}
