import { analyserRecherche, motApproche, motsBruts, normaliserTexte, racine, type WilayaReconnue } from "../moteur-recherche.js";
import { rangDe, type ChiffresWilayas } from "../wilayas.js";
import { couvertureDe, estOsm, estPartielle, type DonneeDjazAI } from "./acces.js";
import { langueDe, nombreLisible, texteDans, type LangueDjazAI } from "./langue.js";

/**
 * Réponses sans modèle (coût : zéro) aux questions simples et fréquentes : « combien de pharmacies à Oran ? »,
 * « population de Sétif », « quelle wilaya a le plus de mosquées ? », « combien de communes à Blida et Médéa ? ».
 *
 * Règle de prudence : on ne répond que si TOUS les mots de la question sont compris (wilaya, thème, mots de liaison).
 * Au moindre mot inconnu (« combien de pharmacies de garde à Oran »), `null` : la question part au modèle.
 */

interface Theme {
  slug: string;
  /** Façons de nommer le thème (fr, en, ar) ; une suffit, mot pour mot (pluriels et petites fautes acceptés). */
  noms: string[];
  unite: Record<LangueDjazAI, string>;
}

/** Seulement des données dont chaque ligne est bien l'objet nommé (« hôpitaux » n'y est pas : la donnée mélange CHU, EPH et EPSP). */
export const THEMES: Theme[] = [
  { slug: "pharmacies", noms: ["pharmacie", "pharmacies", "officine", "pharmacy", "صيدلية", "صيدليات"], unite: { fr: "pharmacies", en: "pharmacies", ar: "صيدلية" } },
  { slug: "ecoles", noms: ["école", "écoles", "établissement scolaire", "établissements scolaires", "school", "schools", "مدرسة", "مدارس"], unite: { fr: "écoles", en: "schools", ar: "مدرسة" } },
  { slug: "mosquees", noms: ["mosquée", "mosquées", "mosque", "mosques", "مسجد", "مساجد", "jam3", "djamaa"], unite: { fr: "mosquées", en: "mosques", ar: "مسجد" } },
  { slug: "gas-stations", noms: ["station service", "stations service", "station essence", "stations essence", "gas station", "fuel station", "محطة وقود", "محطات وقود", "محطة بنزين", "محطات الوقود"], unite: { fr: "stations-service", en: "fuel stations", ar: "محطة وقود" } },
  { slug: "bureaux-de-poste", noms: ["bureau de poste", "bureaux de poste", "poste", "post office", "post offices", "مكتب بريد", "مكاتب البريد", "مكاتب بريد"], unite: { fr: "bureaux de poste", en: "post offices", ar: "مكتب بريد" } },
  { slug: "bibliotheques", noms: ["bibliothèque", "bibliothèques", "library", "libraries", "مكتبة", "مكتبات"], unite: { fr: "bibliothèques", en: "libraries", ar: "مكتبة" } },
  { slug: "plages", noms: ["plage", "plages", "beach", "beaches", "شاطئ", "شواطئ"], unite: { fr: "plages", en: "beaches", ar: "شاطئ" } },
  { slug: "kindergartens", noms: ["crèche", "crèches", "jardin d'enfants", "jardins d'enfants", "kindergarten", "kindergartens", "روضة", "روضات"], unite: { fr: "crèches et jardins d'enfants", en: "kindergartens", ar: "روضة أطفال" } },
  { slug: "parks", noms: ["jardin public", "jardins publics", "public garden", "public gardens", "حديقة عمومية", "حدائق عمومية"], unite: { fr: "parcs et jardins publics", en: "parks and public gardens", ar: "حديقة عمومية" } },
  { slug: "terrains-de-football", noms: ["terrain de foot", "terrains de foot", "terrain de football", "terrains de football", "football pitch", "football pitches", "ملعب كرة القدم", "ملاعب كرة القدم"], unite: { fr: "terrains de football", en: "football pitches", ar: "ملعب كرة قدم" } },
  { slug: "town-halls", noms: ["mairie", "mairies", "town hall", "town halls", "مقر بلدية", "مقرات البلديات"], unite: { fr: "mairies (sièges d'APC)", en: "town halls", ar: "مقر بلدية" } },
  { slug: "water-towers", noms: ["château d'eau", "châteaux d'eau", "water tower", "water towers", "خزان مياه", "خزانات المياه"], unite: { fr: "châteaux d'eau", en: "water towers", ar: "خزان مياه" } },
  { slug: "divisions-administratives", noms: ["commune", "communes", "municipalities", "بلدية", "بلديات"], unite: { fr: "communes", en: "communes", ar: "بلدية" } },
];

const ensemble = (mots: string) => new Set(mots.split(/\s+/).filter(Boolean).map(normaliserTexte));

const COMPTE = ensemble("combien nombre nb total how many number count ch7al chhal chehal شحال كم عدد قداش قداه");
const CLASSEMENT = ensemble("plus most classement top اكثر الاكثر ترتيب");
const POPULATION = ensemble("population populations habitant habitants habite habitent peuple peuplee peuplees people inhabitants inhabitant live populated populous سكان السكان نسمة ساكن");
const COMPARER = ensemble("compare comparer comparaison comparison vs versus entre between قارن مقارنة بين");
const DONNEES = ensemble("jeu jeux donnee donnees dataset datasets data catalogue");
const LISTE = ensemble("liste lister list affiche afficher tous toutes all complet complete entier قائمة جميع كل كافة");
const RELANCE = ensemble("et and w و وفي alors");
/** Mots sans information : liaisons, politesse, pays. « ville » n'y est pas : « la ville d'Oran » est une commune, pas une wilaya. */
const LIAISONS = ensemble(`
  a y t il elle est sont ce c que qu qui on ont l la le les d de des du un une en au aux dans par sur pour chez moi me nous
  quel quelle quels quelles ou existe existent trouve trouvent compte comptent recense recensees recenses ya
  donne donner dis dire montre svp stp merci bonjour salut salam slm wilaya wilayas willaya chaque actuellement environ
  algerie algerien algerienne algeriens algeriennes algeria algerian dz dzair pays national toute tout
  the is are there in of does do has have which what where province provinces country please hello hi give tell show whole
  fi f kayen kayn kayna men ta3 dyal lwilaya b
  في من على ما هو هي هل يوجد توجد هناك كاين كاينة ولاية الولاية ولايات الولايات التي بها فيها تاع اي الجزائر جزائر بلاد لكل سلام السلام عليكم
`);

const NOMS_THEMES = THEMES.map((theme) => ({
  theme,
  noms: theme.noms.map((nom) => motsBruts(nom).filter((mot) => !["d", "de"].includes(mot)).map(racine)),
}));

export interface Intention {
  type: "nombre" | "population" | "classement" | "nb_wilayas" | "nb_donnees" | "liste_donnees";
  /** `null` pour la population. */
  theme: Theme | null;
  wilayas: WilayaReconnue[];
}

const MAX_WILAYAS = 5;

/** Wilayas citées (dans l'ordre, sans doublon) et mots qui restent. « بوهران » (à Oran) est compris comme « وهران ». */
export function extraireWilayas(question: string): { wilayas: WilayaReconnue[]; mots: string[] } {
  const mots = motsBruts(question);
  const wilayas: WilayaReconnue[] = [];
  const restants: string[] = [];
  const trouver = (suite: string[]) => {
    const analyse = analyserRecherche(suite.join(" "));
    return analyse.wilaya && analyse.mots.length === 0 ? analyse.wilaya : null;
  };
  for (let i = 0; i < mots.length; ) {
    let pris = 0;
    // De la plus longue écriture (« bordj bou arreridj ») à la plus courte ; elle doit commencer et finir au nom.
    for (let longueur = Math.min(5, mots.length - i); longueur >= 1 && !pris; longueur--) {
      const suite = mots.slice(i, i + longueur);
      if (longueur > 1 && (LIAISONS.has(suite[0]) || LIAISONS.has(suite.at(-1)!))) {
        const nomEntier = trouver(suite);
        // « الجزائر العاصمة » commence par un mot vide mais désigne bien Alger.
        if (!nomEntier || trouver(suite.slice(1)) || trouver(suite.slice(0, -1))) continue;
      }
      const wilaya = trouver(suite) ?? (/^[بلوف]/.test(suite[0]) && suite[0].length >= 4 ? trouver([suite[0].slice(1), ...suite.slice(1)]) : null);
      if (!wilaya) continue;
      if (!wilayas.some((autre) => autre.code === wilaya.code)) wilayas.push(wilaya);
      pris = longueur;
    }
    if (!pris) restants.push(mots[i]);
    i += pris || 1;
  }
  return { wilayas, mots: restants };
}

function themeDe(mots: string[]): Theme | null {
  const racines = mots.map(racine);
  const memes = (a: string[], b: string[], egal: (x: string, y: string) => boolean) => a.length === b.length && a.every((mot, i) => egal(mot, b[i]));
  const exact = NOMS_THEMES.find(({ noms }) => noms.some((nom) => memes(racines, nom, (x, y) => x === y)));
  if (exact) return exact.theme;
  const approches = NOMS_THEMES.filter(({ noms }) => noms.some((nom) => memes(racines, nom, (x, y) => x === y || motApproche(x, y, false))));
  return approches.length === 1 ? approches[0].theme : null;
}

/** Mots qui renvoient à la donnée affichée (« combien d'entrées à Oran ? »), compris seulement depuis sa fiche. */
const RENVOI = ensemble("celles ci ceux cette ces cet enregistrement enregistrements entree entrees lieu lieux these those this records record entries places here");

/**
 * Ce que demande la question, ou `null` si un seul mot n'est pas compris. `precedente` : la question d'avant, pour
 * « et à Sétif ? ». `fiche` : donnée affichée, pour « combien à Oran ? » posé depuis sa page.
 */
export function comprendre(question: string, precedente?: string, fiche?: string): Intention | null {
  if (question.length > 160) return null;
  const parDefaut = THEMES.find((theme) => theme.slug === fiche) ?? null;
  const { wilayas, mots } = extraireWilayas(question);
  if (wilayas.length > MAX_WILAYAS) return null;
  const a = (liste: Set<string>) => mots.some((mot) => liste.has(mot));
  const connus = [COMPTE, CLASSEMENT, POPULATION, COMPARER, RELANCE, LIAISONS, ...(parDefaut ? [RENVOI] : [])];
  const reste = mots.filter((mot) => !connus.some((liste) => liste.has(mot)));

  if (reste.length > 0 && reste.every((mot) => DONNEES.has(mot))) {
    return a(COMPTE) && wilayas.length === 0 ? { type: "nb_donnees", theme: null, wilayas: [] } : null;
  }
  // « liste de tous les jeux de données », sans autre mot : « toutes les données sur l'eau » va au modèle.
  if (a(DONNEES) && a(LISTE) && wilayas.length === 0 && reste.every((mot) => DONNEES.has(mot) || LISTE.has(mot))) {
    return { type: "liste_donnees", theme: null, wilayas: [] };
  }
  const nomme = reste.length > 0 ? themeDe(reste) : null;
  if (reste.length > 0 && !nomme) return null;
  const population = a(POPULATION);
  // Depuis une fiche, une question sans sujet porte sur sa donnée ; sauf une relance (« et à Sétif ? »), qui suit la question d'avant.
  const relancee = precedente !== undefined && wilayas.length > 0 && !a(COMPTE) && !a(CLASSEMENT);
  const parleDeWilayas = mots.some((mot) => ["wilaya", "wilayas", "ولايه", "ولايات"].includes(mot));
  const sansSujet = !nomme && !population && !relancee && (wilayas.length > 0 || a(CLASSEMENT) || (a(COMPTE) && !parleDeWilayas));
  const theme = nomme ?? (sansSujet ? parDefaut : null);
  if (theme && population) return null; // « pharmacies par habitant » : au modèle.

  if (a(CLASSEMENT)) {
    return (theme || population) && wilayas.length === 0 ? { type: "classement", theme, wilayas: [] } : null;
  }
  if (population) {
    const relance = RELANCE.has(mots[0]) && wilayas.length === 0 && precedente ? comprendre(precedente, undefined, fiche) : null;
    return { type: "population", theme: null, wilayas: relance?.wilayas ?? wilayas };
  }
  if (theme) {
    if (!a(COMPTE) && !a(COMPARER) && mots.length + wilayas.length > 6) return null;
    const relance = RELANCE.has(mots[0]) && wilayas.length === 0 && precedente ? comprendre(precedente, undefined, fiche) : null;
    return { type: "nombre", theme, wilayas: relance?.wilayas ?? wilayas };
  }
  // Ni thème ni population : « combien de wilayas ? », ou une relance (« et à Constantine ? »).
  if (wilayas.length > 0 && precedente) {
    const avant = comprendre(precedente, undefined, fiche);
    return avant && (avant.type === "nombre" || avant.type === "population") ? { ...avant, wilayas } : null;
  }
  return a(COMPTE) && wilayas.length === 0 && parleDeWilayas ? { type: "nb_wilayas", theme: null, wilayas: [] } : null;
}

export interface ReponseDirecte {
  markdown: string;
  slugs: string[];
  images: string[];
  /** Wilaya sur laquelle ouvrir la carte de la donnée. */
  zone: string | null;
}

const nomWilaya = (wilaya: WilayaReconnue, langue: LangueDjazAI) =>
  langue === "ar" ? wilaya.nom.ar : langue === "en" && wilaya.code === "16" ? "Algiers" : wilaya.nom.fr;

/** « la wilaya d'Oran », « la wilaya de Blida ». */
const deWilaya = (nom: string) => (/^[aeiouyàâéèêîïôû]/i.test(nom) ? `d'**${nom}**` : `de **${nom}**`);

/** Ordinal d'un rang : 1re, 2e… ; 1st, 2nd… ; « المرتبة 3 » en arabe. */
function rangLisible(rang: number, langue: LangueDjazAI): string {
  if (langue === "fr") return rang === 1 ? "1re" : `${rang}e`;
  if (langue === "ar") return `المرتبة ${rang}`;
  const suffixe = rang % 100 >= 11 && rang % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][rang % 10] ?? "th");
  return `${rang}${suffixe}`;
}

/** Avertissement sur ce que compte la donnée : recensement partiel ou relevé collaboratif. */
export function reserveDe(donnee: DonneeDjazAI, langue: LangueDjazAI): string | null {
  const pct = couvertureDe(donnee);
  if (estPartielle(donnee) && pct !== null) {
    const part = nombreLisible(Math.round(pct), langue);
    return {
      fr: `⚠️ Recensement partiel : cette donnée couvre environ ${part} % du total réel du pays, de façon inégale selon les wilayas. Le vrai nombre est sans doute plus élevé.`,
      en: `⚠️ Partial count: this dataset covers about ${part}% of the real national total, unevenly across wilayas. The true number is probably higher.`,
      ar: `⚠️ إحصاء جزئي: تغطي هذه البيانات حوالي ${part}% من العدد الحقيقي في البلاد، وبشكل متفاوت بين الولايات. العدد الفعلي أكبر على الأرجح.`,
    }[langue];
  }
  if (estOsm(donnee)) {
    return {
      fr: "Nombre estimé d'après OpenStreetMap, une carte collaborative : des lieux peuvent manquer.",
      en: "Estimated from OpenStreetMap, a collaborative map: some places may be missing.",
      ar: "عدد تقديري حسب OpenStreetMap، وهي خريطة تشاركية: قد تنقص بعض الأماكن.",
    }[langue];
  }
  return null;
}

function reponsePopulation(wilayas: WilayaReconnue[], chiffres: ChiffresWilayas, langue: LangueDjazAI): ReponseDirecte | null {
  const populations = Object.fromEntries(chiffres.wilayas.flatMap((w) => (w.population ? [[w.code, w.population.valeur]] : [])));
  const annee = chiffres.population_source?.annee;
  const slug = chiffres.population_source?.slug;
  if (!slug || !annee || Object.keys(populations).length < chiffres.wilayas.length) return null;
  const n = (valeur: number) => nombreLisible(valeur, langue);
  const suite = { slugs: [slug], images: [slug], zone: null };
  const source = {
    fr: `Estimations WorldPop pour ${annee}, à distinguer des chiffres officiels de l'ONS.`,
    en: `WorldPop estimates for ${annee}, not to be confused with official ONS figures.`,
    ar: `تقديرات WorldPop لسنة ${annee}، وهي تختلف عن الأرقام الرسمية للديوان الوطني للإحصائيات.`,
  }[langue];
  if (wilayas.length === 0) {
    const total = Object.values(populations).reduce((somme, valeur) => somme + valeur, 0);
    const millions = nombreLisible(total / 1e6, langue, 1);
    return {
      ...suite,
      markdown: {
        fr: `L'Algérie compte environ **${millions} millions d'habitants** (somme des ${chiffres.wilayas.length} wilayas).\n\n${source}`,
        en: `Algeria has about **${millions} million inhabitants** (sum of the ${chiffres.wilayas.length} wilayas).\n\n${source}`,
        ar: `يبلغ عدد سكان الجزائر حوالي **${millions} مليون نسمة** (مجموع ${chiffres.wilayas.length} ولاية).\n\n${source}`,
      }[langue],
    };
  }
  const lignes = wilayas.map((wilaya) => {
    // Une estimation s'arrondit au millier : l'unité près laisserait croire à un recensement.
    const valeur = n(Math.round(populations[wilaya.code] / 1000) * 1000);
    const nom = nomWilaya(wilaya, langue);
    return { fr: `**${nom}** : environ **${valeur} habitants**`, en: `**${nom}**: about **${valeur} inhabitants**`, ar: `**${nom}**: حوالي **${valeur} نسمة**` }[langue];
  });
  const corps = lignes.length === 1 ? lignes[0] : lignes.map((ligne) => `- ${ligne}`).join("\n");
  return { ...suite, markdown: `${corps}\n\n${source}` };
}

function reponseNombre(theme: Theme, wilayas: WilayaReconnue[], donnee: DonneeDjazAI, chiffres: ChiffresWilayas, langue: LangueDjazAI): ReponseDirecte | null {
  const compte = chiffres.donnees.find((d) => d.slug === theme.slug);
  if (!compte) return null;
  const n = (valeur: number, decimales = 0) => nombreLisible(valeur, langue, decimales);
  const unite = theme.unite[langue];
  const reserve = reserveDe(donnee, langue);
  const suite = { slugs: [theme.slug], images: [theme.slug], zone: wilayas.length === 1 ? wilayas[0].code : null };
  const finir = (parties: (string | null)[]) => ({ ...suite, markdown: parties.filter(Boolean).join("\n\n") });
  const recense = { fr: "recense", en: "lists", ar: "تُحصي" }[langue];

  if (wilayas.length === 0) {
    return finir([
      { fr: `data-dz ${recense} **${n(compte.total)} ${unite}** en Algérie.`, en: `data-dz ${recense} **${n(compte.total)} ${unite}** in Algeria.`, ar: `${recense} data-dz **${n(compte.total)} ${unite}** في الجزائر.` }[langue],
      reserve,
    ]);
  }
  if (wilayas.length > 1) {
    const titres = { fr: ["Wilaya", "Nombre"], en: ["Wilaya", "Number"], ar: ["الولاية", "العدد"] }[langue];
    const lignes = wilayas.map((wilaya) => `| ${nomWilaya(wilaya, langue)} | **${n(compte.comptes[wilaya.code] ?? 0)}** |`);
    const intro = { fr: `Nombre de ${unite} dans data-dz :`, en: `Number of ${unite} listed by data-dz:`, ar: `عدد (${unite}) حسب data-dz:` }[langue];
    return finir([intro, `| ${titres[0]} | ${titres[1]} |\n|---|---:|\n${lignes.join("\n")}`, reserve]);
  }

  const wilaya = wilayas[0];
  const nom = nomWilaya(wilaya, langue);
  const valeur = compte.comptes[wilaya.code] ?? 0;
  const phrase = {
    fr: `Dans la wilaya ${deWilaya(nom)}, data-dz ${recense} **${n(valeur)} ${unite}**, sur ${n(compte.total)} dans tout le pays.`,
    en: `In the wilaya of **${nom}**, data-dz ${recense} **${n(valeur)} ${unite}**, out of ${n(compte.total)} nationwide.`,
    ar: `في ولاية **${nom}**، ${recense} data-dz **${n(valeur)} ${unite}** من أصل ${n(compte.total)} في كامل البلاد.`,
  }[langue];
  // Rang seulement pour un vrai recensement et une wilaya bien placée : jamais pour pointer les dernières.
  const rang = rangDe(compte.comptes, wilaya.code);
  const avecRang = !estPartielle(donnee) && !estOsm(donnee) && valeur > 0 && rang <= 10;
  const place = {
    fr: `C'est la ${rangLisible(rang, "fr")} wilaya sur ${chiffres.wilayas.length}.`,
    en: `It ranks ${rangLisible(rang, "en")} out of ${chiffres.wilayas.length} wilayas.`,
    ar: `وهي في ${rangLisible(rang, "ar")} من بين ${chiffres.wilayas.length} ولاية.`,
  }[langue];
  return finir([phrase, avecRang ? place : null, reserve]);
}

const TAILLE_CLASSEMENT = 5;

function reponseClassement(theme: Theme | null, donnee: DonneeDjazAI | null, chiffres: ChiffresWilayas, langue: LangueDjazAI): ReponseDirecte | null {
  const comptes = theme
    ? chiffres.donnees.find((d) => d.slug === theme.slug)?.comptes
    : Object.fromEntries(chiffres.wilayas.flatMap((w) => (w.population ? [[w.code, w.population.valeur]] : [])));
  const slug = theme?.slug ?? chiffres.population_source?.slug;
  if (!comptes || !slug || Object.keys(comptes).length < TAILLE_CLASSEMENT) return null;
  const noms = new Map(chiffres.wilayas.map((w) => [w.code, langue === "ar" ? (w.nom.ar ?? w.nom.fr) : w.nom.fr]));
  const premieres = Object.entries(comptes).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, TAILLE_CLASSEMENT);
  const unite = theme ? theme.unite[langue] : { fr: "habitants", en: "inhabitants", ar: "نسمة" }[langue];
  const tete = noms.get(premieres[0][0]) ?? premieres[0][0];
  const intro = {
    fr: `**${tete}** arrive en tête. Les ${TAILLE_CLASSEMENT} premières wilayas :`,
    en: `**${tete}** comes first. The top ${TAILLE_CLASSEMENT} wilayas:`,
    ar: `**${tete}** في الصدارة. الولايات ${TAILLE_CLASSEMENT} الأولى:`,
  }[langue];
  const annee = chiffres.population_source?.annee;
  const reserve = donnee
    ? reserveDe(donnee, langue)
    : { fr: `Estimations WorldPop pour ${annee}.`, en: `WorldPop estimates for ${annee}.`, ar: `تقديرات WorldPop لسنة ${annee}.` }[langue];
  const liste = premieres.map(([code, valeur], i) => `${i + 1}. ${noms.get(code) ?? code} : **${nombreLisible(theme ? valeur : Math.round(valeur / 1000) * 1000, langue)}** ${unite}`).join("\n");
  return { markdown: [intro, liste, reserve].filter(Boolean).join("\n\n"), slugs: [slug], images: [slug], zone: null };
}

/**
 * Réponse directe à une question comprise, ou `null` (le modèle prend le relais).
 * Le catalogue et les chiffres ne sont lus que si la question est comprise.
 */
export async function repondreSansModele(
  question: string,
  precedente: string | undefined,
  lire: { catalogue: () => Promise<DonneeDjazAI[]>; chiffres: () => Promise<ChiffresWilayas> },
  options: { langue?: LangueDjazAI; fiche?: string } = {}
): Promise<ReponseDirecte | null> {
  const intention = comprendre(question, precedente, options.fiche);
  if (!intention) return null;
  const langue = options.langue ?? langueDe(question);
  const catalogue = await lire.catalogue();
  if (intention.type === "nb_donnees") {
    const total = nombreLisible(catalogue.length, langue);
    return {
      markdown: {
        fr: `Le catalogue data-dz compte **${total} jeux de données** publiés, tous gratuits.`,
        en: `The data-dz catalogue has **${total} published datasets**, all free.`,
        ar: `يضم فهرس data-dz **${total} مجموعة بيانات** منشورة، كلها مجانية.`,
      }[langue],
      slugs: [],
      images: [],
      zone: null,
    };
  }
  if (intention.type === "liste_donnees") {
    const total = nombreLisible(catalogue.length, langue);
    const intro = {
      fr: `Voici les **${total} jeux de données** publiés sur data-dz :`,
      en: `Here are the **${total} datasets** published on data-dz:`,
      ar: `هذه هي **${total} مجموعة بيانات** المنشورة على data-dz:`,
    }[langue];
    const collateur = new Intl.Collator(langue);
    const lignes = [...catalogue].sort((a, b) => collateur.compare(titreDonnee(a, langue), titreDonnee(b, langue))).map((d) => `- [[${d.slug}]]`);
    return { markdown: `${intro}\n\n${lignes.join("\n")}\n\n[[catalogue]]`, slugs: [], images: [], zone: null };
  }
  const { theme, wilayas } = intention;
  const donnee = theme ? (catalogue.find((d) => d.slug === theme.slug) ?? null) : null;
  if (theme && (!donnee || donnee.diffusion_restreinte)) return null;
  const chiffres = await lire.chiffres();
  switch (intention.type) {
    case "nb_wilayas": {
      const total = chiffres.wilayas.length;
      return {
        markdown: { fr: `L'Algérie compte **${total} wilayas**.`, en: `Algeria has **${total} wilayas**.`, ar: `تضم الجزائر **${total} ولاية**.` }[langue],
        slugs: ["divisions-administratives"],
        images: ["divisions-administratives"],
        zone: null,
      };
    }
    case "population":
      return reponsePopulation(wilayas, chiffres, langue);
    case "classement":
      return reponseClassement(theme, donnee, chiffres, langue);
    default:
      return theme && donnee ? reponseNombre(theme, wilayas, donnee, chiffres, langue) : null;
  }
}

/** Titre d'une donnée dans la langue de la question. */
export const titreDonnee = (donnee: DonneeDjazAI, langue: LangueDjazAI) => texteDans(donnee.titre, langue) || donnee.slug;
