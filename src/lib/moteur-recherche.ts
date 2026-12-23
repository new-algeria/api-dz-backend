/**
 * Moteur de recherche du catalogue, partagé à l'identique par l'API (`src/lib/moteur-recherche.ts`) et le site
 * (`src/lib/moteur-recherche.ts`) : les deux fichiers changent ensemble. Aucune dépendance, fonctions pures.
 *
 * 1. Accents, casse, signes arabes et formes des lettres ignorés ; pluriels et terminaisons simples ramenés à une
 *    racine commune, en français, en anglais (« pharmacies » = « pharmacy ») et en arabe (« صيدلية » = « صيدليات »).
 * 2. Une wilaya dans la recherche (« pharmacies oran », « écoles de Béjaïa ») est reconnue et retirée des mots
 *    cherchés : le site ouvre alors chaque fiche sur cette wilaya (`?zone=31`).
 * 3. Synonymes en français, anglais et arabe (hôpital → santé, feux → incendies…), à compléter d'après les
 *    recherches sans résultat de /admin/analytics.
 * 4. Fautes de frappe : un mot qui ne trouve rien tel quel est cherché de façon approchée (« farmacie »,
 *    « electrisite », « hopitl ») : même prononciation (ph = f, qu = k, y = i, lettres doublées…), puis une
 *    lettre de différence (deux à partir de 8 lettres). Jamais en dessous de 4 lettres.
 */

// ---------------------------------------------------------------- Normalisation

/** Minuscules, sans accents latins ni signes arabes, formes des lettres arabes unifiées. */
export function normaliserTexte(texte: string): string {
  return texte
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي");
}

/** Mots normalisés (lettres et chiffres), sans racine : sert à reconnaître les wilayas. */
export function motsBruts(texte: string): string[] {
  return normaliserTexte(texte).match(/[\p{L}\p{N}]+/gu) ?? [];
}

const ARABE = /[؀-ۿ]/;

/** Racine d'un mot déjà normalisé : pluriels et terminaisons retirés, identiques des deux côtés de la comparaison. */
export function racine(mot: string): string {
  if (ARABE.test(mot)) {
    let m = mot;
    for (const prefixe of ["وال", "بال", "كال", "فال", "لل", "ال"]) {
      if (m.startsWith(prefixe) && m.length - prefixe.length >= 3) {
        m = m.slice(prefixe.length);
        break;
      }
    }
    for (const suffixe of ["يات", "ات", "ون", "ين", "يه", "ه", "ي"]) {
      if (m.endsWith(suffixe) && m.length - suffixe.length >= 3) {
        m = m.slice(0, -suffixe.length);
        break;
      }
    }
    return m;
  }
  let m = mot;
  if (m.length > 5 && m.endsWith("aux")) m = `${m.slice(0, -3)}al`;
  if (m.length > 4 && /[sx]$/.test(m)) m = m.slice(0, -1);
  // « pharmacie » / « pharmacy », « énergie » / « energy », « université » / « university » → même racine.
  if (m.length > 4 && /(ie|e|y)$/.test(m)) m = m.replace(/(ie|e|y)$/, "");
  return m;
}

/** Racines des mots d'un texte. */
export const racinesDe = (texte: string): string[] => motsBruts(texte).map(racine);

/** Mots sans valeur pour la recherche : liaisons, et le pays lui-même (tout le catalogue parle de l'Algérie). */
const MOTS_VIDES = new Set(
  [
    "le", "la", "les", "l", "de", "des", "du", "d", "un", "une", "et", "en", "au", "aux", "a", "pour", "par", "sur",
    "dans", "avec", "ou", "the", "of", "in", "and", "for", "on", "by", "to", "at", "per",
    "في", "من", "على", "عن", "الى", "و",
    "algerie", "algerien", "algerienne", "algeriens", "algeriennes", "algeria", "algerian", "algerians", "dz", "dzair",
    "جزائر", "الجزائر", "جزائري", "جزائريه", "الجزائري", "الجزائريه",
    "donnee", "donnees", "data", "dataset", "datasets", "بيانات",
    // Mots d'une question (« combien d'écoles à Sétif ? ») : ils ne décrivent aucune donnée.
    "combien", "nombre", "quel", "quelle", "quels", "quelles", "est", "sont", "ya", "y", "il", "plus", "how", "many", "much", "what", "which", "is", "are", "there", "most", "number",
    "كم", "عدد", "شحال", "ما", "هي", "هو", "اكثر",
  ].map(normaliserTexte)
);

// ---------------------------------------------------------------- Wilayas

export interface WilayaReconnue {
  code: string;
  nom: { fr: string; ar: string };
}

/**
 * Les 69 wilayas (noms du fichier `wilayas` de `divisions-administratives`), avec les écritures courantes.
 * « الجزائر » seul désigne le pays : seule « الجزائر العاصمة » désigne Alger.
 */
const WILAYAS: [code: string, fr: string, ar: string, variantes?: string[]][] = [
  ["01", "Adrar", "أدرار"],
  ["02", "Chlef", "الشلف", ["chleff", "شلف"]],
  ["03", "Laghouat", "الأغواط", ["أغواط"]],
  ["04", "Oum El Bouaghi", "أم البواقي", ["oum el bouagui"]],
  ["05", "Batna", "باتنة"],
  ["06", "Béjaïa", "بجاية", ["bejaya", "bougie"]],
  ["07", "Biskra", "بسكرة"],
  ["08", "Béchar", "بشار"],
  ["09", "Blida", "البليدة", ["بليدة"]],
  ["10", "Bouira", "البويرة", ["بويرة"]],
  ["11", "Tamanrasset", "تمنراست", ["tamanghasset"]],
  ["12", "Tébessa", "تبسة"],
  ["13", "Tlemcen", "تلمسان"],
  ["14", "Tiaret", "تيارت"],
  ["15", "Tizi Ouzou", "تيزي وزو", ["tizi"]],
  ["16", "Alger", "الجزائر العاصمة", ["algiers", "alger centre", "el djazair"]],
  ["17", "Djelfa", "الجلفة", ["جلفة"]],
  ["18", "Jijel", "جيجل"],
  ["19", "Sétif", "سطيف"],
  ["20", "Saïda", "سعيدة"],
  ["21", "Skikda", "سكيكدة"],
  ["22", "Sidi Bel Abbès", "سيدي بلعباس", ["sba", "sidi bel abbes", "sidi belabbes"]],
  ["23", "Annaba", "عنابة"],
  ["24", "Guelma", "قالمة"],
  ["25", "Constantine", "قسنطينة"],
  ["26", "Médéa", "المدية", ["مدية"]],
  ["27", "Mostaganem", "مستغانم"],
  ["28", "M'Sila", "المسيلة", ["msila", "مسيلة"]],
  ["29", "Mascara", "معسكر"],
  ["30", "Ouargla", "ورقلة"],
  ["31", "Oran", "وهران", ["wahran"]],
  ["32", "El Bayadh", "البيض"],
  ["33", "Illizi", "إليزي"],
  ["34", "Bordj Bou Arreridj", "برج بوعريريج", ["bba", "bordj bou arreridj"]],
  ["35", "Boumerdès", "بومرداس"],
  ["36", "El Tarf", "الطارف", ["طارف"]],
  ["37", "Tindouf", "تندوف"],
  ["38", "Tissemsilt", "تيسمسيلت"],
  ["39", "El Oued", "الوادي", ["oued souf"]],
  ["40", "Khenchela", "خنشلة"],
  ["41", "Souk Ahras", "سوق أهراس"],
  ["42", "Tipaza", "تيبازة", ["tipasa"]],
  ["43", "Mila", "ميلة"],
  ["44", "Aïn Defla", "عين الدفلى"],
  ["45", "Naâma", "النعامة", ["naama", "نعامة"]],
  ["46", "Aïn Témouchent", "عين تموشنت"],
  ["47", "Ghardaïa", "غرداية"],
  ["48", "Relizane", "غليزان"],
  ["49", "Timimoun", "تيميمون"],
  ["50", "Bordj Badji Mokhtar", "برج باجي مختار"],
  ["51", "Ouled Djellal", "أولاد جلال"],
  ["52", "Béni Abbès", "بني عباس"],
  ["53", "In Salah", "إن صالح", ["ain salah"]],
  ["54", "In Guezzam", "عين قزام"],
  ["55", "Touggourt", "توقرت"],
  ["56", "Djanet", "جانت"],
  ["57", "El M'Ghair", "المغير", ["el mghair", "el meghaier"]],
  ["58", "El Meniaa", "المنيعة", ["el menia"]],
  ["59", "Aflou", "آفلو"],
  ["60", "Barika", "بريكة"],
  ["61", "El Kantara", "القنطرة"],
  ["62", "Bir El Ater", "بئر العاتر"],
  ["63", "El Aricha", "العريشة"],
  ["64", "Ksar Chellala", "قصر الشلالة"],
  ["65", "Aïn Ouessara", "عين وسارة"],
  ["66", "Messaad", "مسعد"],
  ["67", "Ksar El Boukhari", "قصر البخاري"],
  ["68", "Bou Saâda", "بوسعادة", ["bou saada", "boussaada"]],
  ["69", "El Abiodh Sidi Cheikh", "الأبيض سيدي الشيخ"],
];

/** Chaque écriture d'une wilaya, en suite de mots normalisés ; les plus longues d'abord. */
const ECRITURES_WILAYAS: { mots: string[]; wilaya: WilayaReconnue }[] = WILAYAS.flatMap(([code, fr, ar, variantes = []]) => {
  const wilaya = { code, nom: { fr, ar } };
  const ecritures = new Set([fr, ar, ...variantes].map((ecriture) => motsBruts(ecriture).join(" ")));
  return [...ecritures].map((ecriture) => ({ mots: ecriture.split(" "), wilaya }));
}).sort((a, b) => b.mots.length - a.mots.length);

// ---------------------------------------------------------------- Synonymes

/**
 * Groupes de mots équivalents (fr, en, ar). Un mot de la recherche qui est un mot simple d'un groupe (ou son
 * début, à partir de 5 lettres) peut être trouvé sous n'importe quel mot du groupe. Un synonyme doit être
 * trouvé en mot entier (« port » ne trouve pas « portail ») ; une expression (« bureau de poste »), en entier.
 */
const GROUPES_SYNONYMES: string[][] = [
  ["hôpital", "hôpitaux", "hospital", "clinique", "santé", "health", "chu", "مستشفى", "مستشفيات", "عيادة", "صحة"],
  ["médecin", "docteur", "doctor", "cabinet médical", "medical", "طبيب", "أطباء"],
  ["pharmacie", "pharmacy", "officine", "médicament", "صيدلية", "صيدليات", "دواء"],
  ["école", "school", "scolaire", "lycée", "collège", "primaire", "مدرسة", "مدارس", "ثانوية", "تعليم"],
  ["université", "university", "faculté", "fac", "enseignement supérieur", "جامعة", "جامعات"],
  ["crèche", "jardin d'enfants", "kindergarten", "maternelle", "روضة", "حضانة"],
  ["incendie", "feu", "feux", "fire", "wildfire", "brûlé", "brûlée", "حريق", "حرائق"],
  ["météo", "climat", "température", "chaleur", "canicule", "weather", "climate", "heat", "طقس", "مناخ", "حرارة"],
  ["pluie", "précipitation", "sécheresse", "rain", "rainfall", "drought", "مطر", "أمطار", "جفاف"],
  ["eau", "water", "barrage", "dam", "dessalement", "desalination", "ماء", "مياه", "سد", "سدود"],
  ["électricité", "électrique", "énergie", "centrale", "electricity", "power", "energy", "كهرباء", "طاقة", "ضو"],
  ["chômage", "emploi", "travail", "unemployment", "employment", "job", "بطالة", "شغل", "توظيف"],
  ["population", "habitant", "démographie", "people", "inhabitant", "سكان", "تعداد"],
  ["pétrole", "gaz", "hydrocarbure", "oil", "gas", "petroleum", "نفط", "بترول", "غاز", "محروقات"],
  ["route", "autoroute", "road", "highway", "طريق", "طرق"],
  ["train", "gare", "ferroviaire", "railway", "rail", "قطار", "سكة"],
  ["bus", "gare routière", "autocar", "حافلة", "محطة"],
  ["aéroport", "avion", "airport", "aviation", "مطار"],
  ["mosquée", "mosque", "مسجد", "مساجد"],
  ["police", "commissariat", "gendarmerie", "شرطة", "درك"],
  ["poste", "bureau de poste", "post office", "بريد"],
  ["banque", "bank", "gab", "atm", "distributeur", "بنك", "بنوك", "مصرف"],
  ["séisme", "tremblement de terre", "earthquake", "زلزال", "زلازل"],
  ["football", "foot", "soccer", "كرة القدم"],
  ["sport", "stade", "stadium", "رياضة", "ملعب"],
  ["commerce", "exportation", "importation", "export", "import", "trade", "تجارة", "صادرات", "واردات"],
  ["agriculture", "agricole", "farming", "céréale", "blé", "élevage", "زراعة", "فلاحة"],
  ["pêche", "poisson", "fishing", "fish", "aquaculture", "صيد", "سمك", "أسماك"],
  ["forêt", "arbre", "forest", "tree", "غابة", "غابات", "أشجار"],
  ["internet", "télécom", "mobile", "4g", "5g", "antenne", "réseau mobile", "اتصالات", "انترنت", "هاتف"],
  ["tourisme", "hôtel", "tourism", "touriste", "سياحة", "فندق", "فنادق"],
  ["patrimoine", "unesco", "monument", "heritage", "تراث", "آثار"],
  ["pollution", "émission", "co2", "carbone", "gaz à effet de serre", "تلوث", "انبعاثات"],
  ["diaspora", "émigré", "émigration", "immigré", "migration", "migrant", "هجرة", "مهاجرين", "جالية"],
  ["logement", "bâtiment", "building", "housing", "construction", "سكن", "مباني", "بناء"],
  ["sol", "soil", "terre agricole", "تربة"],
  ["relief", "altitude", "montagne", "élévation", "mountain", "elevation", "تضاريس", "ارتفاع", "جبل", "جبال"],
  ["neige", "snow", "ثلج", "ثلوج"],
  ["végétation", "verdure", "ndvi", "vegetation", "greenery", "نبات", "خضرة"],
  ["solaire", "soleil", "photovoltaïque", "solar", "sun", "شمس", "شمسية"],
  ["éolien", "vent", "wind", "رياح", "ريح"],
  ["mer", "méditerranée", "sea", "mediterranean", "côte", "بحر", "ساحل"],
  ["plage", "beach", "شاطئ", "شواطئ"],
  ["port", "marina", "harbour", "ميناء", "موانئ"],
  ["médaille", "olympique", "olympics", "medal", "ميدالية", "ميداليات", "أولمبي"],
  ["mine", "minier", "phosphate", "mining", "منجم", "مناجم"],
  ["mairie", "apc", "town hall", "مقر البلدية"],
  ["tribunal", "justice", "courthouse", "محكمة", "محاكم"],
  ["marché", "supérette", "supermarché", "market", "supermarket", "سوق", "أسواق"],
  ["prix", "price", "inflation", "cherté", "أسعار", "سعر"],
  ["carburant", "station-service", "essence", "fuel", "gas station", "وقود", "محطة بنزين"],
  ["loi", "journal officiel", "décret", "law", "قانون", "جريدة رسمية", "مرسوم"],
  ["économie", "pib", "gdp", "economy", "croissance", "اقتصاد", "نمو"],
  ["bac", "baccalauréat", "orientation", "بكالوريا"],
  ["parc", "jardin public", "park", "حديقة"],
  ["bibliothèque", "library", "مكتبة"],
  ["faune", "animal", "espèce", "wildlife", "species", "حيوانات", "حيوان"],
];

/** Racines de chaque expression, par groupe. */
const SYNONYMES: string[][][] = GROUPES_SYNONYMES.map((groupe) =>
  groupe.map((expression) => racinesDe(expression).filter((mot) => !MOTS_VIDES.has(mot))).filter((mots) => mots.length > 0)
);

/** Une façon de trouver un mot cherché : suite de racines, en début de mot (le mot tapé) ou en mot entier (synonyme). */
export interface Expression {
  mots: string[];
  exact: boolean;
}

const designeLeMot = (motRacine: string, synonyme: string[]) =>
  synonyme.length === 1 && (synonyme[0] === motRacine || (motRacine.length >= 5 && synonyme[0].startsWith(motRacine)));

/** Expressions équivalentes à un mot de la recherche : lui-même d'abord, puis les synonymes de ses groupes. */
export function equivalents(motRacine: string): Expression[] {
  const resultat: Expression[] = [{ mots: [motRacine], exact: false }];
  const vus = new Set([motRacine]);
  let groupes = SYNONYMES.filter((groupe) => groupe.some((synonyme) => designeLeMot(motRacine, synonyme)));
  // Aucun groupe : le mot est peut-être mal tapé (« hopitl », « medicamant »).
  if (groupes.length === 0) {
    groupes = SYNONYMES.filter((groupe) => groupe.some((synonyme) => synonyme.length === 1 && motApproche(motRacine, synonyme[0], false)));
  }
  for (const groupe of groupes) {
    for (const synonyme of groupe) {
      const cle = synonyme.join(" ");
      if (!vus.has(cle)) {
        vus.add(cle);
        resultat.push({ mots: synonyme, exact: true });
      }
    }
  }
  return resultat;
}

// ---------------------------------------------------------------- Fautes de frappe

const cachePrononciation = new Map<string, string>();

/** Clé de prononciation d'une racine latine : « pharmac » et « farmac » donnent « farmak ». L'arabe est gardé tel quel. */
export function prononciation(mot: string): string {
  if (ARABE.test(mot)) return mot;
  let cle = cachePrononciation.get(mot);
  if (cle === undefined) {
    cle = mot
      .replace(/ph/g, "f")
      .replace(/th/g, "t")
      .replace(/ck/g, "k")
      .replace(/qu?/g, "k")
      .replace(/c(?=[eiy])/g, "s")
      .replace(/c/g, "k")
      .replace(/y/g, "i")
      .replace(/z/g, "s")
      .replace(/h/g, "")
      .replace(/(.)\1+/g, "$1");
    if (cachePrononciation.size > 50_000) cachePrononciation.clear();
    cachePrononciation.set(mot, cle);
  }
  return cle;
}

/** Distance d'édition (insertion, suppression, remplacement, deux lettres inversées), arrêtée au-delà de `max`. */
export function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let avantDerniere: number[] = [];
  let derniere = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const ligne = [i];
    let minimum = i;
    for (let j = 1; j <= b.length; j++) {
      const cout = a[i - 1] === b[j - 1] ? 0 : 1;
      let valeur = Math.min(derniere[j] + 1, ligne[j - 1] + 1, derniere[j - 1] + cout);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) valeur = Math.min(valeur, avantDerniere[j - 2] + 1);
      ligne.push(valeur);
      minimum = Math.min(minimum, valeur);
    }
    if (minimum > max) return max + 1;
    avantDerniere = derniere;
    derniere = ligne;
  }
  return derniere[b.length];
}

/** Écart toléré selon la longueur de la clé : aucun sous 5 lettres (seule la prononciation compte), 1, puis 2 dès 8. */
const ecartTolere = (mot: string) => (mot.length >= 8 ? 2 : mot.length >= 5 ? 1 : 0);

/**
 * Le mot tapé ressemble-t-il à `candidat` ? Même prononciation, ou une ou deux lettres de différence.
 * `debut` : le mot tapé peut n'être que le début du candidat (frappe en cours).
 */
export function motApproche(mot: string, candidat: string, debut = true): boolean {
  if (mot.length < 4) return false;
  const a = prononciation(mot);
  // « zzzz » donnerait « s », qui commence presque tout.
  if (a.length < 4) return false;
  const b = prononciation(candidat);
  if (debut ? b.startsWith(a) : a === b) return true;
  const ecart = ecartTolere(a);
  if (ecart === 0 || b.length < a.length - ecart) return false;
  if (!debut) return distance(a, b, ecart) <= ecart;
  for (let longueur = Math.max(1, a.length - ecart); longueur <= Math.min(b.length, a.length + ecart); longueur++) {
    if (distance(a, b.slice(0, longueur), ecart) <= ecart) return true;
  }
  return false;
}

// ---------------------------------------------------------------- Analyse de la recherche

export interface AnalyseRecherche {
  /** Un élément par mot cherché : ses expressions équivalentes (une suffit). Vide = aucun filtre de texte. */
  mots: Expression[][];
  /** Wilaya citée dans la recherche, retirée des mots. */
  wilaya: WilayaReconnue | null;
}

const MOTS_MAX = 6;

export function analyserRecherche(terme: string): AnalyseRecherche {
  const bruts = motsBruts(terme.slice(0, 200));
  let wilaya: WilayaReconnue | null = null;
  let restants = bruts;
  // La première wilaya trouvée (écriture la plus longue) est retirée de la recherche.
  for (let i = 0; i < bruts.length && !wilaya; i++) {
    for (const ecriture of ECRITURES_WILAYAS) {
      if (ecriture.mots.every((mot, j) => bruts[i + j] === mot)) {
        wilaya = ecriture.wilaya;
        restants = [...bruts.slice(0, i), ...bruts.slice(i + ecriture.mots.length)];
        break;
      }
    }
  }
  const racines = [...new Set(restants.filter((mot) => !MOTS_VIDES.has(mot)).map(racine))].slice(0, MOTS_MAX);
  return { mots: racines.map(equivalents), wilaya };
}

// ---------------------------------------------------------------- Correspondance

/** Index d'une donnée : racines de ses textes (titres, descriptions, mots-clés, source, identifiant). */
export type IndexRecherche = string[];

export function indexerDonnee(champs: (string | null | undefined)[]): IndexRecherche {
  return [...new Set(champs.flatMap((champ) => (champ ? racinesDe(champ.replace(/-/g, " ")) : [])))];
}

const expressionTrouvee = (expression: Expression, index: IndexRecherche) =>
  expression.mots.every((mot) => index.some((candidat) => (expression.exact ? candidat === mot : candidat.startsWith(mot))));

/** Le mot tapé (une seule racine), cherché de façon approchée dans l'index (fautes de frappe). */
const expressionApprochee = (expression: Expression, index: IndexRecherche) =>
  expression.mots.length === 1 && index.some((candidat) => motApproche(expression.mots[0], candidat));

/**
 * Chaque mot cherché doit être trouvé (lui ou l'un de ses équivalents), en début de mot ; à défaut, et si
 * `approche` (par défaut), le mot tapé est cherché de façon approchée.
 */
export function correspond(analyse: AnalyseRecherche, index: IndexRecherche, approche = true): boolean {
  return analyse.mots.every(
    (expressions) =>
      expressions.some((expression) => expressionTrouvee(expression, index)) || (approche && expressionApprochee(expressions[0], index))
  );
}

/**
 * 0 : chaque mot tapé est un mot du titre ; 1 : il commence un mot du titre ; 2 : dans le titre grâce aux
 * synonymes ; 3 : ailleurs (description, mots-clés, source) ou seulement de façon approchée.
 */
export function pertinence(analyse: AnalyseRecherche, indexTitre: IndexRecherche): number {
  const tapes = analyse.mots.map((expressions) => expressions[0]);
  if (tapes.every((expression) => expressionTrouvee({ ...expression, exact: true }, indexTitre))) return 0;
  if (tapes.every((expression) => expressionTrouvee(expression, indexTitre))) return 1;
  if (correspond(analyse, indexTitre, false)) return 2;
  return 3;
}
