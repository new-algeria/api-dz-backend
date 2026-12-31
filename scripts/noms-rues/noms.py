"""
Noms de rues : lecture d'un nom OpenStreetMap et regroupement de ses écritures. Fonctions pures, sans réseau.

« Avenue du 1er Novembre 1954;نهج أول نوفمبر » → type Avenue, partie latine « 1er Novembre 1954 », partie arabe
« أول نوفمبر ». Deux écritures d'un même nom ont la même clé (`cle_latine`, `cle_arabe`) : accents, « ou / u »,
« ch / sh », « dj / j », lettres doublées, « Ben M'Hidi / Benmhidi » et ordre des mots (« Boudiaf Mohamed ») ne
comptent pas. Jamais la phonétique seule d'un mot court : « Omar » et « Amar » restent deux prénoms.
"""

from __future__ import annotations

import re
import unicodedata

ARABE = re.compile(r"[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]")
TIFINAGH = re.compile(r"[\u2d30-\u2d7f]")
LATIN = re.compile(r"[A-Za-zÀ-ɏɣɛḍḥṛṣṭẓčǧƔƐ]")

# --- Types de voie ------------------------------------------------------------------------------------------------

# (motif en tête du nom sans accents ni majuscules, type publié). Du plus long au plus court.
TYPES_LATINS = (
    (r"rond[ -]?points?", None), (r"grande? rue", "Rue"), (r"rues?|street|r", "Rue"), (r"ruelles?|zenka[t]?|zanket", "Ruelle"),
    (r"avenues?|ave?|av", "Avenue"), (r"boulevards?|boulvards?|boulevared|bouevard|bouelvard|boulevar|boulvar|bvd|bld|blvd|bd|b[lv]d", "Boulevard"),
    (r"allees?|alle", "Allée"), (r"impasses?|imp", "Impasse"), (r"places?|placette|pl|square", "Place"),
    (r"passages?", "Passage"), (r"escaliers?", "Escalier"), (r"rampes?", "Rampe"), (r"chemins?|sentiers?|che?m", "Chemin"),
    (r"routes?|road|rte|abrid|avrid|avridh|abridh", "Route"), (r"esplanades?", "Esplanade"), (r"promenades?|corniche|front de mer(?= )", "Promenade"),
    (r"quais?", "Quai"), (r"azniq|aznik", "Rue"),
)
TYPES_ARABES = (
    ("الشارع", "Rue"), ("شارع", "Rue"), ("شارغ", "Rue"), ("شار ع", "Rue"), ("شار", "Rue"), ("نهج", "Boulevard"), ("جادة", "Avenue"), ("زنقة", "Ruelle"), ("زقاق", "Ruelle"),
    ("ساحة", "Place"), ("الطريق", "Route"), ("طريق", "Route"), ("ممر", "Passage"), ("درج", "Escalier"), ("مسلك", "Chemin"),
    ("نهج", "Boulevard"), ("رصيف", "Quai"), ("منحدر", "Rampe"), ("ممشى", "Promenade"),
)
_MOTIFS_LATINS = [(re.compile(rf"^(?:{motif})\b\.?\s*"), type_) for motif, type_ in TYPES_LATINS]
LIAISON = re.compile(r"^(?:(?:de|du|des|d|la|le|les|l|n|the|of)[ '°]+)+")
STREET_FIN = re.compile(r"\s+(street|road|avenue|boulevard|st)$")

# Voies qui ne portent pas un nom de rue : numéros de route, évitements, bretelles, pistes, trajets.
HORS_SUJET = re.compile(
    r"\b(evitements?|contournements?|rocades?|penetrantes?|voies? (?:rapide|express|expresse)|autoroutes?|bretelles?|echangeurs?|branchement|"
    r"embranchement|deviation|dedoublement|peripherique|bypass|highway|roadway|motorway|transsaharienne|trans sahara\w*|sahara highway|"
    r"route nationale|aghelnaw|route communale|chemin de wilaya|chemin communal|chemin vicinal|chemin wilaya|pistes?|4x4|4 x 4|ronds? points?|carrefour|"
    r"tunnel|viaduc|ponts?|passerelle|trajet|circuit|randonnee|sentier|parking|entree|entre|sortie|acces|acceder|acce|vers|via|projet|travaux|"
    r"r ?n ?\d+\w?|c ?w ?\d+\w?|c ?c ?\d+\w?|a[1-4]|w ?\d+)\b"
)
HORS_SUJET_AR = re.compile(
    r"(التجنب|الاجتناب|اجتناب|إجتناب|تجنب|الطريق السيار|طريق سيار|الطريق السريع|طريق سريع|الوطني رقم|الطريق الوطني|طريق وطني|الولائي|البلدي|"
    r"العابر|دوران|مفترق|تقاطع|محول|نفق|جسر|مدخل|مخرج|المنفذ|مسار |نحو |ازدواج|المحيطي|الإزدواجي|مؤدي)"
)
# Quartiers, cités, lotissements : un nom de lieu habité posé sur une voie, pas un nom de rue.
QUARTIER = re.compile(r"^(?:n )?(?:complexes?|cites?|city|hai|hay|quartiers?|lotissements?|lot|cooperative|douar|zone|residences?|logements?|\d+ (?:lots?|logts?|logements?|villas?)|bloc|ksar|village|ilot|centre|camp|domaine|ferme|haouch|hameau|dechra|bat|batiment)\b")
QUARTIER_AR = re.compile(r"^(?:حي|الحي|دوار|قصر|تجزئة|تعاونية|إقامة|منطقة|قرية|مزرعة|\d+ مسكن|مشتة|تحصيص)(?= |$)")

# --- Titres --------------------------------------------------------------------------------------------------------

TITRES = {
    "chahid", "chahida", "chahide", "echahid", "chaid", "shahid", "shaheed", "martyr", "moudjahid", "moudjahida", "elmoudjahid", "mujahid", "mudjahid", "feu", "colonel", "col", "colonnel", "clonel", "commandant",
    "cdt", "cmdt", "capitaine", "cne", "lieutenant", "lt", "adjudant", "sergent", "general", "docteur", "dr", "doctor", "professeur", "pr",
    "president", "defunt", "sahid", "heros", "maitre", "allama", "imam", "akid", "lakid", "aqid", "elchahid", "chadid", "mudjahida", 
}
TITRES_AR = {
    "الشهيد", "شهيد", "الشهيدة", "الشهيدين", "المجاهد", "المجاهدة", "مجاهد", "المرحوم", "العقيد", "الرائد", "النقيب", "الملازم", "الدكتور", "الرئيس", "الراحل",
    "البطل", "العلامة", "الإمام", "اللواء", "الأستاذ", "المناضل", "الرمز", "القائد", "الشاعر", "الشهيده", "المسبل", "الفدائي",
}
FRERES = {"frere", "freres", "brothers", "2freres", "fr"}
FRERES_AR = {"الاخوه", "الاخوين", "اخوه", "الاخوان", "الاشقاء", "الشقيقين"}

NOMBRES_AR = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
MOIS = {
    "janvier": 1, "january": 1, "fevrier": 2, "february": 2, "mars": 3, "march": 3, "avril": 4, "april": 4, "mai": 5, "may": 5, "juin": 6, "june": 6,
    "juillet": 7, "july": 7, "aout": 8, "august": 8, "septembre": 9, "september": 9, "octobre": 10, "october": 10, "novembre": 11, "november": 11,
    "novombre": 11, "novembe": 11, "nov": 11, "decembre": 12, "december": 12,
}
MOIS_AR = {
    "جانفي": 1, "يناير": 1, "فيفري": 2, "فبراير": 2, "مارس": 3, "افريل": 4, "ابريل": 4, "ماي": 5, "مايو": 5, "جوان": 6, "يونيو": 6, "جويليه": 7, "يوليو": 7,
    "اوت": 8, "اغسطس": 8, "سبتمبر": 9, "اكتوبر": 10, "نوفمبر": 11, "ديسمبر": 12,
}


def sans_accents(texte: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", texte) if not unicodedata.combining(c))


def aplatir(texte: str) -> str:
    """Minuscules sans accents, ponctuation remplacée par une espace, apostrophes gardées comme séparateurs."""
    texte = sans_accents(texte.replace("ɣ", "gh").replace("Ɣ", "gh").replace("ɛ", "a").replace("Ɛ", "a").replace("×", "x")).lower()
    texte = re.sub(r"\((?:[^)]*)\)", " ", texte)
    return re.sub(r"[^a-z0-9]+", " ", texte).strip()


def aplatir_arabe(texte: str) -> str:
    texte = unicodedata.normalize("NFKC", texte).translate(NOMBRES_AR)
    texte = re.sub(r"[\u0640\u064b-\u065f\u0670\u200b-\u200f\u202a-\u202e]", "", texte)  # tatweel, voyelles, marques de sens
    texte = re.sub(r"\([^)]*\)", " ", texte)
    return re.sub(r"[^\u0621-\u064a\u0671-\u06d30-9]+", " ", texte).strip()


def separer(nom: str) -> tuple[str | None, str | None]:
    """Parties latine et arabe d'un nom, qu'elles soient séparées par « ; », « , », « - », ou collées. Tifinagh retiré."""
    nom = TIFINAGH.sub(" ", nom)
    if not ARABE.search(nom):
        premier = re.split(r"[;|]", nom)[0].strip()
        return (premier if LATIN.search(premier) or re.search(r"\d", premier) else None), None
    if not LATIN.search(nom):
        premier = re.split(r"[;|؛]", nom)[0].strip()
        return None, premier or None
    latins, arabes, courant, genre = [], [], [], None
    for mot in re.split(r"(\s+|[;,،؛/|-])", nom):
        g = "ar" if ARABE.search(mot) else "la" if LATIN.search(mot) else None
        if g and g != genre:
            if genre:
                (arabes if genre == "ar" else latins).append("".join(courant))
                courant = []
            genre = g
        courant.append(mot)
    (arabes if genre == "ar" else latins).append("".join(courant))
    nettoyer = lambda t: re.sub(r"^[\s;,،؛/|.:-]+|[\s;,،؛/|:-]+$", "", t)  # noqa: E731
    latin = next((p for p in map(nettoyer, latins) if p), None)
    arabe = next((p for p in map(nettoyer, arabes) if p), None)
    return latin, arabe


def lire_latin(nom: str) -> tuple[str | None, str, bool]:
    """(type de voie, reste sans type ni liaison, hors sujet)."""
    plat = aplatir(nom)
    if HORS_SUJET.search(plat) or re.search(r"\w\s+[-–—>→]+\s+\w|→|=>", nom) and not re.match(r"(?i)(rue|avenue|boulevard|bd)\b", nom):
        return None, plat, True
    type_ = None
    for motif, valeur in _MOTIFS_LATINS:
        if m := motif.match(plat):
            if valeur is None:
                return None, plat, True
            type_, plat = valeur, plat[m.end():]
            break
    else:
        if m := STREET_FIN.search(plat):
            type_ = {"street": "Rue", "st": "Rue", "road": "Route", "avenue": "Avenue", "boulevard": "Boulevard"}[m.group(1)]
            plat = plat[: m.start()]
    plat = LIAISON.sub("", plat + " ").strip()
    return type_, plat, False


def lire_arabe(nom: str) -> tuple[str | None, str, bool]:
    plat = aplatir_arabe(nom)
    if HORS_SUJET_AR.search(plat + " "):
        return None, plat, True
    for mot, type_ in TYPES_ARABES:
        if plat == mot or plat.startswith(mot + " "):
            return type_, plat[len(mot):].strip(), False
    return None, plat, False


# --- Clés ----------------------------------------------------------------------------------------------------------

PARTICULES = {"ben", "bin", "bou", "abou", "el", "al", "ibn", "abd", "abdel", "m", "n", "ech", "es", "ez", "er", "ed", "et", "en", "ait", "aid", "ouled", "ould"}
VARIANTES = {
    "med": "mohamed", "mouhamed": "mohamed", "mohammed": "mohamed", "mohamad": "mohamed", "muhammad": "mohamed", "mhamad": "mhamed", "aek": "abdelkader", "abdlkader": "abdelkader",
    "abdelkadir": "abdelkader", "ahmad": "ahmed", "larbi": "larbi", "laarbi": "larbi", "elarbi": "larbi", "arbi": "larbi", "ibrahim": "brahim", "moustapha": "mustapha", "mostefa": "mustapha", "mustafa": "mustapha", "mostafa": "mustapha", "mostapha": "mustapha",
    "smain": "smail", "ismail": "smail", "slimane": "slimane", "souleimane": "slimane", "sulaiman": "slimane", "yusef": "youcef", "youssef": "youcef", "yousef": "youcef", "yucef": "youcef",
    "hossein": "hocine", "houcine": "hocine", "hussein": "hocine", "hussain": "hocine", "houssine": "hocine", "saleh": "salah", "taher": "tahar", "abdallah": "abdellah", "abdullah": "abdellah", "khodja": "khodja",
    "othman": "athmane", "othmane": "athmane", "atmane": "athmane", "abdrahmane": "abderrahmane", "abdelrahmane": "abderrahmane", "abdurrahmane": "abderrahmane", "abdelrahman": "abderrahmane", "boualam": "boualem", "belgacem": "belkacem",
    "belkassem": "belkacem", "kacem": "kacem", "gacem": "kacem", "lakhder": "lakhdar", "akhdar": "lakhdar", "messaoude": "messaoud", "masoud": "messaoud", "bachire": "bachir", "miloude": "miloud",
}


def replier(mot: str) -> str:
    """Prononciation d'un mot transcrit en français, voyelles comprises : « Haouès » = « Hawes »."""
    mot = VARIANTES.get(mot, mot)
    if mot.isdigit():
        return str(int(mot))
    if len(mot) > 4:
        mot = re.sub(r"(?<=[^aeiouy])e$", "", mot)  # « Slimane / Sliman » ; un a final compte (« Amar », « Amara »)
    for motif, valeur in (
        (r"ph", "f"), (r"sch|tch|ch|sh", "S"), (r"kh", "K"), (r"gh", "G"), (r"dj", "j"), (r"th", "t"), (r"dh", "d"), (r"qu|q|ck", "k"), (r"c(?=[eiy])", "s"), (r"c", "k"),
        (r"oue(?=[a-z])", "ue"), (r"ou|oo|w|u", "u"), (r"o", "u"),
        (r"(?<![aeiouy])h|h(?![aeiouy])", ""),  # muet sauf entre deux voyelles : « Meddahi » n'est pas « Mehdi »
        (r"ay|ei|ey", "ai"), (r"ie|y|ii", "i"), (r"ea|ae|e", "a"), (r"ss", "s"), (r"(.)\1+", r"\1"),
    ):
        mot = re.sub(motif, valeur, mot)
    return mot


def cle_latine(reste: str) -> tuple[str, bool]:
    """(clé, « frères »). Mots repliés, sans titre ni particule, dans l'ordre alphabétique."""
    mots = reste.split()
    freres = any(m in FRERES for m in mots)
    dates = _date(mots, MOIS, {"1er": 1, "premier": 1, "first": 1, "01er": 1, "ler": 1, "1st": 1})
    if dates:
        return dates, False
    utiles = [m for m in mots if m not in TITRES and m not in FRERES and m not in {"de", "du", "des", "la", "le", "les", "l", "d", "dit", "et", "ou", "the", "ex", "of", "n"}]
    if not utiles:
        utiles = mots
    utiles = [m for m in utiles if not re.fullmatch(r"1[89]\d\d|20\d\d", m)] or utiles  # années de naissance et de mort
    # Particules collées au mot qui suit : « ben m hidi » → « benmhidi ».
    colles, attente = [], ""
    for m in utiles:
        if m in PARTICULES:
            attente += "" if m in {"el", "al", "ech", "es", "ez", "er", "ed", "en"} and not attente else m
            continue
        m = VARIANTES.get(m, m)
        if not attente:
            m = re.sub(r"^el(?=[^l].{3})", "", m) if m.startswith("el") and m not in {"elias", "elhadj"} else m
        colles.append(attente + m)
        attente = ""
    if attente:
        colles.append(attente)
    return " ".join(sorted(replier(m) for m in colles)), freres


def _date(mots: list[str], mois: dict[str, int], premiers: dict[str, int]) -> str | None:
    """« 1er Novembre 1954 » → « @1-11 » ; None sans mois."""
    for k, m in enumerate(mots):
        if m in mois:
            for voisin in (k - 1, k + 1, k - 2):
                if 0 <= voisin < len(mots):
                    jour = premiers.get(mots[voisin]) or (int(mots[voisin]) if re.fullmatch(r"\d{1,2}", mots[voisin]) else None)
                    if jour and jour <= 31:
                        return f"@{jour}-{mois[m]}"
    return None


def replier_arabe(mot: str) -> str:
    mot = re.sub(r"[أإآٱ]", "ا", mot).replace("ى", "ي").replace("ة", "ه").replace("ؤ", "و").replace("ئ", "ي").replace("ء", "").replace("ڨ", "ق").replace("گ", "ق").replace("ڤ", "ق").replace("پ", "ب")
    return mot


VARIANTES_AR = {"ابراهيم": "براهيم", "الرحمان": "الرحمن", "رحمان": "رحمن", "بالقاسم": "بلقاسم", "ابن": "بن", "يحيي": "يحي", "اسماعيل": "سماعيل", "ابو": "بو", "هيبه": "هيبه"}
_TITRES_AR = {replier_arabe(t) for t in TITRES_AR}


def cle_arabe(reste: str) -> tuple[str, bool]:
    mots = [replier_arabe(m) for m in reste.split()]
    freres = any(m in FRERES_AR for m in mots)
    if date := _date(mots, MOIS_AR, {"اول": 1, "الاول": 1, "فاتح": 1}):
        return date, False
    utiles = [m for m in mots if m not in _TITRES_AR and m not in FRERES_AR and m not in {"و", "رقم", "المدعو"}] or mots
    utiles = [m for m in utiles if not re.fullmatch(r"1[89]\d\d|20\d\d", m)] or utiles
    colles, attente = [], ""
    for m in utiles:
        m = VARIANTES_AR.get(m, m)
        if m in {"بن", "بو", "عبد", "ايت", "اولاد", "ولد"}:
            attente += m
            continue
        if not attente or attente[-3:] != "عبد":
            m = re.sub(r"^ال(?=.{3})", "", m)
        colles.append(re.sub(r"(\D)\1+", r"\1", attente + m))
        attente = ""
    if attente:
        colles.append(attente)
    return " ".join(sorted(colles)), freres


# --- Affichage -----------------------------------------------------------------------------------------------------


def _plier(texte: str) -> str:
    """Un caractère replié par caractère d'origine : les positions restent valables."""
    return "".join((sans_accents(c).lower() or " ")[0] if c not in "’‘`´" else "'" for c in texte)


def sans_type(nom: str) -> str:
    """« Avenue de l'Indépendance » → « Indépendance » ; « RUE DIDOUCHE MOURAD » → « Didouche Mourad »."""
    nom = re.sub(r"\s*\((?:[^)]*)\)", "", nom).strip()
    plie = _plier(nom)
    debut = 0
    for motif, type_ in _MOTIFS_LATINS:
        if type_ and (m := motif.match(plie)):
            debut = m.end()
            break
    if m := LIAISON.match(plie[debut:]):
        debut += m.end()
    reste = nom[debut:].strip(" -.,:'") or nom
    if m := STREET_FIN.search(_plier(reste)):
        reste = reste[: m.start()] or reste
    reste = re.sub(r"(?i)^(?:(?:el[ -]?)?(?:chahide?a?|moudjahida?|mou?djahid|martyr)\s+)+(?=\S+\s+\S)", "", reste)
    return casse(re.sub(r"\s+(?:\(?1[89]\d\d\s*[-–/]\s*(?:1[89]|20)\d\d\)?)$", "", reste))


PETITS = {"de", "du", "des", "la", "le", "les", "et", "dit", "n"}


def casse(texte: str) -> str:
    """Majuscules rétablies quand le nom est tout en capitales ou en minuscules."""
    texte = re.sub(r"\s+", " ", texte).strip()
    mots = [m if any(c.islower() for c in m) and any(c.isupper() for c in m) else m.lower() if k and m.lower() in PETITS else (m[:1].upper() + m[1:].lower() if len(m) > 3 or m.islower() or len(texte) > 6 and m.isalpha() else m) for k, m in enumerate(texte.split(" "))]
    return " ".join(mots)


def sans_type_arabe(nom: str) -> str:
    nom = re.sub(r"\s+", " ", re.sub(r"[\u0640\u200b-\u200f\u202a-\u202e]", "", unicodedata.normalize("NFKC", nom))).strip()
    for mot, _ in TYPES_ARABES:
        if nom.startswith(mot + " "):
            nom = nom[len(mot) + 1:].strip()
            break
    nom = re.sub(r"\s*\(?1[89]\d\d\s*[-–/]\s*(?:1[89]|20)\d\d\)?$", "", nom)
    return re.sub(r"^(?:(?:الشهيد|الشهيدة|المجاهد|المجاهدة|شهيد|المرحوم)\s+)+(?=\S)", "", nom)


# --- Rapprochement prudent dans une même commune ------------------------------------------------------------------


def a_une_lettre(a: str, b: str) -> bool:
    """Une lettre ajoutée, retirée, changée ou deux voisines inversées."""
    if a == b:
        return True
    if abs(len(a) - len(b)) > 1:
        return False
    k = next((i for i, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
    if len(a) == len(b):
        return a[k + 1:] == b[k + 1:] or (a[k:k + 2] == b[k:k + 2][::-1] and a[k + 2:] == b[k + 2:])
    court, long_ = sorted((a, b), key=len)
    return court[k:] == long_[k + 1:]


def ecritures_proches(a: str, b: str) -> bool:
    """Deux clés de la même commune, à une lettre près sur un seul mot long : « bunjem ali » et « bunjam ali »."""
    ma, mb = a.split(), b.split()
    if len(ma) < 2 or len(ma) != len(mb):
        return False
    communs = list(ma)
    reste_b = []
    for m in mb:
        if m in communs:
            communs.remove(m)
        else:
            reste_b.append(m)
    if len(communs) != 1:
        return False
    x, y = communs[0], reste_b[0]
    return min(len(x), len(y)) >= 5 and not re.search(r"\d", x + y) and a_une_lettre(x, y)
