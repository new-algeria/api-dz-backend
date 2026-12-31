// « Le cinéma algérien » (`cinema-algerien`) : tableaux, contrôles et textes de la fiche.
// Les listes sont tenues à la main dans films.json, prix.json, oscars.json et ecartes.json et images.json.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nombre } from "../commun/publication.js";

export const CODE = "cinema";
export const SLUG = "cinema-algerien";
export const MIGRATION = "20270129000099";
export const PREMIERE_ANNEE = 1962;

export const FICHIERS = [
  { nom: "films", formats: ["json", "csv"], principal: "json" },
  { nom: "films-par-annee", formats: ["json", "csv"] },
  { nom: "realisateurs", formats: ["json", "csv"] },
  { nom: "prix", formats: ["json", "csv"] },
  { nom: "algerie-aux-oscars", formats: ["json", "csv"] },
] as const;

export interface Film {
  wikidata: string;
  titre: string;
  titre_ar: string | null;
  titre_en: string | null;
  annee: number;
  realisation: string[];
  realisatrice: boolean;
  pays: string[];
  type: "Fiction" | "Documentaire" | "Animation";
  format: "Long métrage" | "Court ou moyen métrage" | null;
  duree_minutes: number | null;
  genres: string[];
  /** Sources qui comptent l'Algérie parmi les pays de production. */
  sources: ("Wikidata" | "Wikipédia")[];
  imdb: string | null;
  article: string | null;
}
export interface Prix {
  annee: number;
  recompense: string;
  festival: string;
  wikidata: string;
}
export interface EnvoiOscar {
  ceremonie: number;
  /** null : film envoyé par l'Algérie mais absent de la liste (aucune coproduction algérienne trouvée). */
  wikidata: string | null;
  resultat: "Oscar remporté" | "Nommé" | "Non nommé" | "Disqualifié" | "À venir";
  titre: string;
  realisation: string;
}

interface Credit {
  /** Nom du fichier sur Wikimedia Commons. */
  fichier: string;
  /** null : auteur inconnu. */
  auteur: string | null;
  licence: string;
}
export interface Images {
  /** Par film : son affiche, ou une photo qui s'y rapporte (scène, tournage, équipe). */
  films: Record<string, Credit & { genre: "affiche" | "photo" }>;
  /** Par personne : portrait montré pour ses films sans image. */
  portraits: Record<string, Credit & { nom: string }>;
}

const lire = <T>(nom: string) => JSON.parse(readFileSync(join(import.meta.dirname, nom), "utf8")) as T;
export const FILMS = lire<Film[]>("films.json");
export const PRIX = lire<Prix[]>("prix.json");
export const OSCARS = lire<EnvoiOscar[]>("oscars.json");
export const ECARTES = lire<{ wikidata: string; raison: string }[]>("ecartes.json");
export const IMAGES = lire<Images>("images.json");
/** Affiche dite « domaine public » : au plus 50 ans après le film (droit algérien). Au-delà, il faut une licence libre. */
export const DERNIERE_AFFICHE_LIBRE = 1976;

export const estCoproduction = (f: Film) => f.pays.length > 1;

/** Erreurs de saisie des listes ; vide si tout va bien. */
export function erreursListes(films: readonly Film[] = FILMS, prix: readonly Prix[] = PRIX, oscars: readonly EnvoiOscar[] = OSCARS, anneeMax = new Date().getUTCFullYear()): string[] {
  const erreurs: string[] = [];
  const ids = new Set<string>();
  const cles = new Set<string>();
  const ecartes = new Set(ECARTES.map((e) => e.wikidata));
  for (const f of films) {
    const dire = (quoi: string) => erreurs.push(`${f.wikidata} (${f.titre}) : ${quoi}`);
    if (!/^Q\d+$/.test(f.wikidata) || ids.has(f.wikidata)) dire("identifiant invalide ou en double");
    ids.add(f.wikidata);
    const cle = `${f.titre.toLowerCase()}|${f.annee}`;
    if (cles.has(cle)) dire("même titre et même année qu'un autre film");
    cles.add(cle);
    if (ecartes.has(f.wikidata)) dire("figure aussi dans les films écartés");
    if (!f.titre.trim() || f.titre !== f.titre.trim()) dire("titre vide ou mal coupé");
    if (f.titre_ar && !/[\u0600-\u06ff\d]/.test(f.titre_ar)) dire("titre arabe sans lettre arabe");
    if (!Number.isInteger(f.annee) || f.annee < PREMIERE_ANNEE || f.annee > anneeMax) dire(`année ${f.annee}`);
    if (f.realisation.length === 0 || f.realisation.some((r) => !r.trim() || /[[\]{}|;]/.test(r))) dire("réalisation");
    if (f.pays[0] !== "Algérie" || new Set(f.pays).size !== f.pays.length) dire("pays");
    if (f.sources.length === 0) dire("aucune source");
    if (f.duree_minutes !== null && (f.duree_minutes < 5 || f.duree_minutes > 240)) dire(`durée ${f.duree_minutes}`);
    if (f.duree_minutes !== null && (f.duree_minutes < 60) !== (f.format === "Court ou moyen métrage")) dire("format et durée se contredisent");
    if (f.imdb && !/^tt\d{7,8}$/.test(f.imdb)) dire("IMDb");
  }
  const parId = new Map(films.map((f) => [f.wikidata, f]));
  for (const p of prix) {
    const film = parId.get(p.wikidata);
    if (!film) erreurs.push(`prix ${p.recompense} ${p.annee} : film absent de la liste`);
    else if (p.annee < film.annee || p.annee > film.annee + 3) erreurs.push(`prix ${p.recompense} ${p.annee} : film de ${film.annee}`);
  }
  for (const o of oscars) if (o.wikidata && !parId.has(o.wikidata)) erreurs.push(`Oscars ${o.ceremonie} : film absent de la liste`);
  return erreurs;
}

const lien = (id: string | null) => (id ? `https://www.wikidata.org/wiki/${id}` : null);

/** Erreurs de saisie des images ; vide si tout va bien. */
export function erreursImages(images: Images = IMAGES, films: readonly Film[] = FILMS): string[] {
  const erreurs: string[] = [];
  const parId = new Map(films.map((f) => [f.wikidata, f]));
  const noms = new Set(films.flatMap((f) => f.realisation));
  const libre = (licence: string) => /^(Domaine public|CC0|CC BY(-SA)? \d\.\d|GODL-India)$/.test(licence);
  for (const [id, i] of [...Object.entries(images.films), ...Object.entries(images.portraits)]) {
    if (!/\.(jpe?g|png|webp)$/i.test(i.fichier)) erreurs.push(`${id} : fichier ${i.fichier}`);
    if (!libre(i.licence)) erreurs.push(`${id} : licence ${i.licence}`);
  }
  for (const [id, i] of Object.entries(images.films)) {
    const film = parId.get(id);
    if (!film) erreurs.push(`${id} : image d'un film absent de la liste`);
    else if (i.genre === "affiche" && i.licence === "Domaine public" && film.annee > DERNIERE_AFFICHE_LIBRE) erreurs.push(`${id} (${film.titre}) : affiche trop récente pour le domaine public`);
  }
  for (const [id, i] of Object.entries(images.portraits)) if (!noms.has(i.nom)) erreurs.push(`${id} : ${i.nom} n'a réalisé aucun film de la liste`);
  return erreurs;
}

/** Portrait d'un film sans image : la première personne citée à la réalisation qui en a un. */
export function portraitDe(film: Film, images: Images = IMAGES) {
  if (images.films[film.wikidata]) return null;
  for (const nom of film.realisation) {
    const trouve = Object.entries(images.portraits).find(([, p]) => p.nom === nom);
    if (trouve) return { wikidata: trouve[0], ...trouve[1] };
  }
  return null;
}

/** Une ligne par film : ceux qui ont une image d'abord, puis ceux qui ont un portrait, puis les autres, par année. */
export function lignesFilms(films: readonly Film[] = FILMS, prix: readonly Prix[] = PRIX, images: Images = IMAGES) {
  const rang = (f: Film) => (images.films[f.wikidata] ? 0 : portraitDe(f, images) ? 1 : 2);
  const ranges = [...films].sort((a, b) => rang(a) - rang(b) || a.annee - b.annee);
  return ranges.map((f) => {
    const image = images.films[f.wikidata];
    const portrait = portraitDe(f, images);
    return {
      titre: f.titre,
      titre_ar: f.titre_ar,
      titre_en: f.titre_en,
      annee: f.annee,
      realisation: f.realisation.join(", "),
      type: f.type,
      format: f.format,
      duree_minutes: f.duree_minutes,
      genres: f.genres.join(", ") || null,
      production: estCoproduction(f) ? "Coproduction" : "Algérie seule",
      pays: f.pays.join(", "),
      realisatrice: f.realisatrice ? "oui" : "non",
      prix: prix.filter((p) => p.wikidata === f.wikidata).map((p) => `${p.recompense} (${p.festival} ${p.annee})`).join(" ; ") || null,
      origine_algerienne_selon: f.sources.join(", "),
      wikidata: f.wikidata,
      imdb: f.imdb,
      article: f.article,
      wikimedia_commons: image ? `File:${image.fichier}` : null,
      image_genre: image?.genre ?? null,
      image_auteur: image?.auteur ?? null,
      image_licence: image?.licence ?? null,
      portrait_nom: portrait?.nom ?? null,
      portrait_wikidata: portrait?.wikidata ?? null,
      portrait_commons: portrait ? `File:${portrait.fichier}` : null,
      portrait_auteur: portrait?.auteur ?? null,
      portrait_licence: portrait?.licence ?? null,
    };
  });
}

/** Trois séries, une valeur par année (0 compris : aucun film trouvé cette année-là). */
export function lignesParAnnee(films: readonly Film[] = FILMS) {
  const derniere = Math.max(...films.map((f) => f.annee));
  const series: [string, (f: Film) => boolean][] = [
    ["Tous les films", () => true],
    ["Films produits par l'Algérie seule", (f) => !estCoproduction(f)],
    ["Coproductions avec d'autres pays", estCoproduction],
  ];
  return series.flatMap(([indicateur, garder]) =>
    Array.from({ length: derniere - PREMIERE_ANNEE + 1 }, (_, i) => {
      const annee = PREMIERE_ANNEE + i;
      return { annee, indicateur, valeur: films.filter((f) => f.annee === annee && garder(f)).length, unite: "films" };
    })
  );
}

export function lignesRealisateurs(films: readonly Film[] = FILMS) {
  const parNom = new Map<string, Film[]>();
  for (const f of films) for (const r of f.realisation) parNom.set(r, [...(parNom.get(r) ?? []), f]);
  return [...parNom]
    .map(([realisateur, liste]) => ({
      realisateur,
      nb_films: liste.length,
      premier_film: Math.min(...liste.map((f) => f.annee)),
      dernier_film: Math.max(...liste.map((f) => f.annee)),
      films: liste.map((f) => `${f.titre} (${f.annee})`).join(" ; "),
    }))
    .sort((a, b) => b.nb_films - a.nb_films || a.realisateur.localeCompare(b.realisateur, "fr"));
}

export function lignesPrix(films: readonly Film[] = FILMS, prix: readonly Prix[] = PRIX) {
  const parId = new Map(films.map((f) => [f.wikidata, f]));
  return prix.map((p) => {
    const f = parId.get(p.wikidata);
    return { annee: p.annee, festival: p.festival, recompense: p.recompense, film: f?.titre ?? "", realisation: f?.realisation.join(", ") ?? "", production: f && estCoproduction(f) ? "Coproduction" : "Algérie seule", wikidata: p.wikidata };
  });
}

export const lignesOscars = (oscars: readonly EnvoiOscar[] = OSCARS) =>
  oscars.map((o) => ({ ceremonie: o.ceremonie, film: o.titre, realisation: o.realisation, resultat: o.resultat, lien: lien(o.wikidata) }));

export interface RapportCinema {
  nb_lignes: Record<string, number>;
  nb_films: number;
  nb_seuls: number;
  nb_coproductions: number;
  nb_deux_sources: number;
  nb_longs: number;
  nb_documentaires: number;
  nb_realisateurs: number;
  nb_realisatrices: number;
  nb_prix: number;
  nb_sans_duree: number;
  nb_sans_titre_ar: number;
  nb_avec_image: number;
  nb_avec_portrait: number;
  nb_ecartes_incomplets: number;
  premiere_annee: number;
  derniere_annee: number;
  premier_realisateur: string;
  premier_nb: number;
  /** Films nouveaux sur Wikidata, à relire avant de les ajouter ; null si Wikidata n'a pas répondu. */
  a_relire: { wikidata: string; titre: string }[] | null;
}

export function rapportCinema(a_relire: RapportCinema["a_relire"], films: readonly Film[] = FILMS): RapportCinema {
  const real = lignesRealisateurs(films);
  const nb = (garder: (f: Film) => boolean) => films.filter(garder).length;
  return {
    nb_lignes: { "films-par-annee": lignesParAnnee(films).length, films: films.length, realisateurs: real.length, prix: PRIX.length, "algerie-aux-oscars": OSCARS.length },
    nb_films: films.length,
    nb_seuls: nb((f) => !estCoproduction(f)),
    nb_coproductions: nb(estCoproduction),
    nb_deux_sources: nb((f) => f.sources.length === 2),
    nb_longs: nb((f) => f.format === "Long métrage"),
    nb_documentaires: nb((f) => f.type === "Documentaire"),
    nb_realisateurs: real.length,
    nb_realisatrices: nb((f) => f.realisatrice),
    nb_prix: PRIX.length,
    nb_sans_duree: nb((f) => f.duree_minutes === null),
    nb_sans_titre_ar: nb((f) => !f.titre_ar),
    nb_avec_image: nb((f) => Boolean(IMAGES.films[f.wikidata])),
    nb_avec_portrait: nb((f) => portraitDe(f) !== null),
    nb_ecartes_incomplets: ECARTES.filter((e) => e.raison.startsWith("année")).length,
    premiere_annee: Math.min(...films.map((f) => f.annee)),
    derniere_annee: Math.max(...films.map((f) => f.annee)),
    premier_realisateur: real[0].realisateur,
    premier_nb: real[0].nb_films,
    a_relire,
  };
}

export const resume = (r: RapportCinema) =>
  `${r.nb_films} films (${r.nb_seuls} produits par l'Algérie seule, ${r.nb_coproductions} coproductions), ${r.nb_prix} prix, ${r.premiere_annee}–${r.derniere_annee}`;

export function champs(r: RapportCinema) {
  return {
    titre: { fr: "Le cinéma algérien, film par film", en: "Algerian cinema, film by film", ar: "السينما الجزائرية، فيلمًا بفيلم" },
    description: {
      fr: `${r.nb_films} films algériens ou coproduits par l'Algérie depuis l'indépendance : titre, année, réalisation, genre, durée et prix, de La Bataille d'Alger à Papicha. Avec la Palme d'or de 1975 et tous les films envoyés aux Oscars. La liste n'est pas complète.`,
      en: `${r.nb_films} films made or co-produced by Algeria since independence: title, year, director, genre, running time and awards, from The Battle of Algiers to Papicha. Includes the 1975 Palme d'Or and every film submitted to the Oscars. The list is not exhaustive.`,
      ar: `${r.nb_films} فيلمًا جزائريًا أو من إنتاج مشترك مع الجزائر منذ الاستقلال: العنوان والسنة والإخراج والنوع والمدة والجوائز، من «معركة الجزائر» إلى «بابيشة». مع السعفة الذهبية لسنة 1975 وكل الأفلام المرشَّحة من الجزائر للأوسكار. القائمة غير كاملة.`,
    },
    readme: `## Le cinéma algérien, film par film

${r.nb_films} films sortis entre ${r.premiere_annee} et ${r.derniere_annee} : ${r.nb_seuls} produits par l'Algérie seule et ${r.nb_coproductions} coproduits avec d'autres pays. ${r.nb_documentaires} sont des documentaires, et ${r.nb_realisatrices} ont été réalisés ou coréalisés par une femme.
Sur cette liste, ${r.premier_realisateur} est le plus présent, avec ${r.premier_nb} films.

### Fichiers
- \`films\` (principal) : une ligne par film. Titre (français, arabe, anglais), année, réalisation, type, format, durée, genres, pays, prix, identifiants Wikidata et IMDb, article Wikipédia, image libre avec son auteur et sa licence. Les films qui ont une image viennent en premier.
- \`films-par-annee\` : nombre de films de la liste par année, en trois séries (tous, Algérie seule, coproductions).
- \`realisateurs\` : les ${r.nb_realisateurs} réalisateurs et réalisatrices, avec leurs films de la liste.
- \`prix\` : ${r.nb_prix} grandes récompenses (Cannes, Venise, Berlin, Oscars, César, Carthage, FESPACO…). C'est une sélection, pas tout le palmarès.
- \`algerie-aux-oscars\` : les films envoyés par l'Algérie pour l'Oscar du meilleur film international, et leur résultat.

### À savoir
- **La liste n'est pas complète.** Elle contient les films que Wikidata ou Wikipédia en français décrivent assez bien. ${r.nb_ecartes_incomplets} autres ont été écartés, faute d'année ou de réalisation connues. Beaucoup de courts métrages et de films anciens manquent.
- **Une année à zéro veut dire « aucun film trouvé »**, pas « aucun film tourné ». La courbe donne une tendance, pas le compte officiel de la production.
- **« Film algérien » veut dire produit ou coproduit par l'Algérie**, pas tourné en Algérie ni réalisé par un Algérien. Z, de Costa-Gavras, en fait donc partie, mais pas Chouchou, de Merzak Allouache.
- La colonne \`origine_algerienne_selon\` dit qui compte l'Algérie parmi les producteurs : Wikidata, Wikipédia ou les deux (${r.nb_deux_sources} films). Avec une seule source, c'est moins sûr.
- \`pays\` réunit les pays donnés par les deux sources, qui ne sont pas toujours d'accord.
- L'année est celle de la sortie ou de la première présentation. Les sources diffèrent parfois d'un an ou deux.
- Une case vide veut dire « non connu » : la durée manque pour ${r.nb_sans_duree} films, le titre arabe pour ${r.nb_sans_titre_ar}. Certains titres arabes sont des traductions, pas le titre d'origine.
- **Images** : ${r.nb_avec_image} films ont une affiche ou une photo libre de droits. Pour ${r.nb_avec_portrait} autres, le fichier donne le portrait de la personne qui a réalisé le film. Les affiches récentes sont protégées et ne sont pas reprises.
- Les séries, les téléfilms et les émissions ne sont pas comptés.
- Deux films envoyés aux Oscars (La Route d'Istanbul et Nos frangins) ne sont pas dans \`films\` : aucune coproduction algérienne claire n'a été trouvée.

### Sources et licence
Wikidata (CC0) et les articles de Wikipédia en français, cités dans la colonne \`article\`, relus et recoupés par data-dz. Seuls des faits sont repris, aucun texte.
Les images viennent de Wikimedia Commons et gardent chacune leur licence (colonnes \`image_licence\` et \`portrait_licence\`).
Liste publiée sous licence CC BY 4.0. Il manque un film ? Dis-le en commentaire.
`,
    categorie_slug: "culture-tourisme",
    source_slug: "compilation-data-dz",
    licence_code: "CC-BY-4.0",
    licence_details: "Compilation data-dz d'après Wikidata (CC0) et les articles de Wikipédia en français (faits seulement) — CC BY 4.0.",
    url_source: "https://fr.wikipedia.org/wiki/Cin%C3%A9ma_alg%C3%A9rien",
    mots_cles: ["cinéma", "films", "cinéma algérien", "Palme d'or", "Chronique des années de braise", "La Bataille d'Alger", "Papicha", "Oscars", "réalisateurs", "culture", "movies", "سينما", "أفلام جزائرية"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_enregistrements: r.nb_films,
      nb_coproductions: r.nb_coproductions,
      nb_prix: r.nb_prix,
      premiere_annee_observee: r.premiere_annee,
      derniere_annee_observee: r.derniere_annee,
      methode: `Liste tenue à la main : fiches Wikidata recoupées avec les articles de Wikipédia en français. ${nombre(r.nb_deux_sources)} films confirmés par les deux.`,
    },
  };
}
