"""Thème d'un nom de rue et genre de la personne honorée. Règles prudentes : un nom douteux reste « Non classé »."""

from __future__ import annotations

import re

import noms as N

THEMES = {
    "P": "Personnage", "D": "Date historique", "R": "Révolution et nation", "L": "Lieu ou direction",
    "E": "Équipement ou lieu public", "N": "Nature et paysage", "X": "Numéro ou description", "?": "Non classé",
}

# Mots sans accents ni majuscules, cherchés dans le nom entier.
EQUIPEMENTS = re.compile(
    r"\b(mosquees?|mosque|masjid|ecoles?|school|lycee|college|cem|universit\w+|faculte|institut|campus|gare|port|aeroport|airport|stade|hopital|chu|clinique|polyclinique|dispensaire|"
    r"marches?|souk|cimetieres?|usines?|poste|theatre|musee|moulins?|minoterie|fort|caserne|abattoirs?|bains?|hammam|thermes|eglise|cathedrale|basilique|zaouia|bibliotheque|mairie|apc|daira|"
    r"wilaya|prefecture|tribunal|palais|chateau|barrage|phare|douanes?|gendarmerie|commissariat|police|station|centrale electrique|parc|zoo|piscine|plage|carrieres?|silos?|cooperative|"
    r"cinema|hotel|banque|industriel\w*|artisans?|tanneurs|forgerons|bouchers|abreuvoir|reservoir|lavoir|fontaine|aqueduc|citadelle|casbah|kasbah|remparts?|crete|entrepots?|sonatrach|total|naftal|mdn|protection civile|maison|direction|makbarat|algerie telecom)\b"
)
NATURE = re.compile(
    r"\b(jardins?|fleurs?|fleuries?|roses?|rosiers?|lilas|jasmins?|oliviers?|zitoune?s?|palmiers?|nakhil|pins?|cedres?|eucalyptus|mimosas?|orangers?|citronniers?|figuiers?|amandiers?|cypres|platanes?|peupliers?|acacias?|"
    r"glycines?|geraniums?|hibiscus|bougainvill\w+|violettes?|oeillets?|lauriers?|vignes?|forets?|forestier\w*|montagnes?|collines?|rocher|sources?|cascades?|grottes?|lac|oasis|dunes?|soleil|mer|corniche|panoramique|"
    r"front de mer|hirondelles?|colombes?|cigognes?|abricotiers?|grenadiers?|chenes?|frenes?|tulipes?|dahlias|iris|narcisses?|muguets?|verdure|vallee|ravin|falaises?)\b"
)
NATION = re.compile(r"\b(revolution\w*|independance|liberte|libre|victoire|paix|martyrs|chouhada|republique|nation\w*|fln|aln|anp|liberation|jeunesse|drapeau|concorde|fraternite|egalite|union|unite|democratie|peuple|socialis\w+|constitution|armistice|reconciliation|progres|avenir|esperance|renaissance|justice|travail\w*|ouvriers|paysans|etudiants|scouts|moudjahidin\w*)\b")
EQUIPEMENTS_AR = re.compile(r"(مسجد|جامع|مدرسة|ثانوية|متوسطة|جامعة|محطة|ميناء|مطار|ملعب|مستشفى|سوق|مقبرة|مصنع|بريد|مسرح|متحف|بلدية|حمام|زاوية|مكتبة|سد |شاطئ|عيادة|مركز|مطحنة|الصناعية)")
NATURE_AR = re.compile(r"(الزهور|الورود|الياسمين|الزيتون|النخيل|الصنوبر|الحدائق|البساتين|الأزهار|الازهار|الجبل|الغابة|البحر|البحيرة|الواحات|المنبع|الشمس)")
NATION_AR = re.compile(r"(الثورة|الاستقلال|الإستقلال|الحرية|النصر|السلام|الشهداء|الجمهورية|التحرير|الوحدة|الشعب|الوطن|المجاهدين|الوئام|الكرامة|العدالة|الأمة|الشباب|العمال|الاتحاد)")

LIEUX = (
    "alger oran constantine annaba paris france rome madrid londres le caire caire egypte tunisie maroc rabat casablanca fes libye mauritanie mali niger sahara occidental sahara sahara el gharbi afrique asie europe "
    "syrie damas liban beyrouth irak iraq baghdad bagdad jordanie amman yemen sanaa koweit qatar doha arabie saoudite emirats soudan khartoum somalie djibouti medine gaza ghaza hebron yafa haifa jaffa golan sinai "
    "vietnam hanoi cuba havane chine pekin inde new delhi indonesie djakarta jakarta bandoeng pakistan iran teheran turquie istanbul ankara senegal dakar nigeria congo angola luanda mozambique ghana accra guinee conakry "
    "addis abeba ethiopie kenya nairobi tanzanie zimbabwe namibie afrique du sud belgrade yougoslavie moscou suisse geneve belgique bruxelles allemagne berlin italie espagne portugal lisbonne amerique bresil argentine venezuela caracas "
    "andalousie cordoue grenade kairouan carthage bizerte sfax sousse oujda figuig tanger agadir kabylie mitidja hoggar atlas zaatcha hodna dahra mzab souf touat tidikelt gourara titteri aures ouarsenis djurdjura "
    "tassili soummam chelif tafna seybouse rhumel sebaou bosnie sarajevo tchad benghazi derna"
)
_lieux_mots = {"afrique du sud", "sahara occidental", "sahara el gharbi", "le caire", "arabie saoudite", "new delhi", "addis abeba"}

# « Rue secondaire », « Chemin piéton » : une description, pas un nom.
DESCRIPTIF = re.compile(r"^(secondaires?|principale?s?|centrale?|agricoles?|pieton\w*|forestier\w*|communale?|rurale?|privee?|publique|nouvelle?|ancienne?|sans nom|inconnue?|goudronnee?|non goudronnee?|test|service|main|new)$")
DESCRIPTIF_AR = re.compile(r"^(ثانوي|رئيسي|الرئيسي|فلاحي|الفلاحي|الريفي|ريفي|غابي|فرعي|ترابي|الراجلين|خاص)$")

# Prénoms féminins, sans accents ni majuscules. SURS : toujours une femme. AUTRES : aussi des noms de famille ou des
# prénoms d'homme (« Ghania Ahmed »), donc retenus seulement sans prénom masculin à côté.
FEMMES_SURS = set(
    "hassiba malika ourida ouarida ouardia meriem mariem meryem maryam fatma fatima fadhma fatma-zohra zohra zohora djamila zoulikha kheira kheyra khadidja khedidja khadija aicha houria yamina zineb zeineb rachida saliha sakina "
    "samia fatiha bahia dalila djouher halima hafsa hafida hafidha keltoum keltouma kelthoum louiza louisa messaouda mebarka mbarka nafissa naima nacera nassima rekia rokia saadia salima tassadit yasmina zakia zoubida souad annie "
    "danielle raymonde jeanne hizia tinhinan kahina khoukha atika attika chahla fadila farida mounira nedjma ouiza wahiba warda maimouna khaoula noussaiba bint bent chahida moudjahida lalla lala akila khaira oumelkheir badra leila".split()
)
FEMMES_AUTRES = set("taous cherifa djazia sadia rebiha safia hadda nora lila nadia karima latifa rahma rebha baya beya yamna aldjia bakhta mimouna aini daouia ghania habiba kamla".split())
FEMMES_AR = set(
    "حسيبة مليكة وريدة مريم فاطمة فضيلة جميلة زوليخة زليخة خيرة خديجة عائشة عايشة حورية يمينة زينب رشيدة صليحة سكينة فتيحة باية بهية دليلة جوهر حليمة حفصة حفيظة كلثوم لويزة لالة لالا "
    "مسعودة مباركة نفيسة نعيمة نصيرة وردية رقية سعدية سليمة تسعديت ياسمينة زكية زبيدة سعاد حيزية تينهنان الكاهنة خوخة هجيرة عتيقة فريدة نجمة وهيبة خولة ميمونة نسيبة بنت الشهيدة المجاهدة".split()
)
HOMMES = (
    "mohamed ahmed ali abdelkader abdellah abderrahmane abdelhamid abdelkrim abdelaziz abdelhafid abdelmadjid abdelmalek abdelouahab abderrazak abdesselam abdelhak abdelghani abdennour abdelhalim abdellatif abdelhakim abdelwahab abdeslam abderrezak abdelmoumen "
    "belkacem bachir brahim boualem boudjemaa bouzid bouziane bouabdellah benaissa benamar benyoucef cherif chaabane cheikh dahmane daoud djamel djelloul djilali djillali elhadj fodil ferhat ghanem habib hadj hafid hakim hamid hamza hamou hamidou hamana hassan hacene hachemi "
    "hocine houari idir idris ibrahim ismail issa aissa kaddour kada kamel karim khaled khelifa khelil khellil kouider lakhdar lahcene lahouari laid lamine larbi layachi lounes lounis maamar madani mahdi mahfoud mahieddine mahmoud malek mansour mebarek messaoud mhamed miloud mohand moh mokhtar mokrane "
    "mostefa moulay mouloud mourad moussa mustapha mabrouk menouar meziane nacer nasreddine noureddine omar amar ammar amara othmane athmane rabah rabie rachid ramdane redha rezki arezki sadek saad saadi said salah salem salim sebti seddik seghir slimane smail tahar taieb tayeb tewfik toufik toumi yahia yacine yacoub "
    "youcef youssef younes zakaria zine zoubir ziane messaoudi achour akli aissat allal allaoua ameur amirouche arab areski atallah attia azzedine badreddine baghdad bilal boumediene charef chadli derradji djaafar djaballah fares fateh fouad ghalem hamdane hammou hosni hamdi kaci kheireddine laala lyes mahiddine makhlouf maurice messaoude "
    "moncef nabil nadir naceur nourredine oussama ouali rafik rahim riad salhi samir sofiane tarek tarik tidjani torki yazid youb zitouni zoheir abbes abbas abed abid adda aek bekkai belaid belarbi benali benyamina benziane bentaleb boukhari bouhafs boumaza bouras brik chikh dris embarek fernand franz georges henri jean louis paul pierre emile rene marcel victor"
).split()
HOMMES_AR = (
    "محمد أحمد احمد علي عبد بلقاسم بشير البشير إبراهيم ابراهيم بوعلام بوجمعة بوزيد الشريف شريف شعبان دحمان داود جمال جلول الجيلالي جيلالي فرحات الحبيب حبيب الحاج حمزة حمو حسان حسن الهاشمي هاشمي حسين الحسين هواري الهواري يدير إيدير إدريس عيسى قدور كمال كريم خالد خليفة خليل قويدر لخضر الأخضر لحسن العيد لمين "
    "العربي العياشي لونيس معمر المدني محفوظ محمود مالك منصور مبارك مسعود امحمد ميلود محند مختار المختار مقران مصطفى مولاي مولود مراد موسى مبروك المبروك ناصر الناصر نور عمر عمار عمارة عثمان رابح ربيع رشيد رمضان رضا رزقي أرزقي الصادق سعد السعيد سعيد صالح الصالح سالم سليم السبتي الصديق الصغير سليمان إسماعيل اسماعيل الطاهر "
    "طاهر الطيب طيب توفيق يحيى يحي ياسين يعقوب يوسف يونس زكريا زين الزبير الزين عاشور أعمر اعمر عامر العامر عبان عباس التجاني التهامي بغداد بلال فارس فاتح خير صلاح عز ميسوم قاسم عطية المولدي مكي"
).split()

_cles = lambda mots: {N.replier(m) for m in mots}  # noqa: E731
_HOMMES = _cles(HOMMES)
_FEMMES_AR, _HOMMES_AR = {N.replier_arabe(m) for m in FEMMES_AR}, {N.replier_arabe(m) for m in HOMMES_AR}
# « ben Aïcha », « ould Fatma », « Aïn Aïcha » : un nom de famille ou de lieu, pas le prénom de la personne.
_FILIATION = {"ben", "bin", "bou", "abou", "ibn", "ibnou", "ould", "ouled", "ait", "ath", "ain", "oued", "hai", "bir", "sidi"}


_TOPONYMES = {"sidi", "ain", "oued", "ouled", "beni", "hassi", "bir", "djebel", "bab", "ras", "ksar", "dar", "bordj", "ait", "oum", "douar", "tizi", "djenane", "djnane", "ath", "at", "agouni", "tala", "ighil", "taourirt", "سيدي", "عين", "وادي", "اولاد", "أولاد", "بني", "حاسي", "بئر", "باب", "رأس", "برج", "دار"}


def cles_lieux(communes: list[dict]) -> set[str]:
    """Clés des wilayas, daïras et communes, et des pays et villes cités par les rues."""
    noms_ = {c[k] for c in communes for k in ("commune", "wilaya", "daira") if c.get(k)}
    texte = LIEUX
    for mots in _lieux_mots:
        texte = texte.replace(mots, "")
        noms_.add(mots)
    noms_.update(texte.split())
    return {N.cle_latine(N.aplatir(n))[0] for n in noms_}


def cles_lieux_arabes(communes: list[dict]) -> set[str]:
    return {N.cle_arabe(N.aplatir_arabe(c[k]))[0] for c in communes for k in ("commune_ar", "wilaya_ar") if c.get(k)}


def genre(latin: str, arabe: str) -> str | None:
    """« Femme » ou « Homme » d'après un prénom reconnu ; None sinon."""
    mots = latin.split()
    prenom = lambda liste: any(m in liste and (k == 0 or mots[k - 1] not in _FILIATION) for k, m in enumerate(mots))  # noqa: E731
    if mots:
        femme, douteux, homme = prenom(FEMMES_SURS), prenom(FEMMES_AUTRES), any(N.replier(m) in _HOMMES for m in mots)
        return "Femme" if femme or (douteux and not homme) else "Homme" if homme else None
    ar = [N.replier_arabe(m) for m in arabe.split()]
    if any(m in _FEMMES_AR and (k == 0 or ar[k - 1] not in {"بن", "بو", "عين", "اولاد", "سيدي"}) for k, m in enumerate(ar)):
        return "Femme"
    return "Homme" if any(m in _HOMMES_AR for m in ar) else None


def theme(cle: str, freres: bool, type_: str | None, latin: str, arabe: str, liaison: str, titre: bool, lieux: set[str], lieux_ar: set[str]) -> str:
    """Code de THEMES. `latin` : nom sans type, sans accents ; `liaison` : « de la », « des »… lu après le type."""
    if cle.startswith("@"):
        return "D"
    mots = (latin or arabe).split()
    if all(re.fullmatch(r"\d+[a-z]{0,2}|[a-z]{1,2}|[\u0621-\u064a]{1,2}|n|no", m) for m in mots) and not cle in lieux:
        return "X"
    if DESCRIPTIF.match(latin) or (not latin and DESCRIPTIF_AR.match(arabe)):
        return "X"
    if freres or titre:
        return "P"
    if EQUIPEMENTS.search(latin) or (not latin and EQUIPEMENTS_AR.search(arabe)):
        return "E"
    if NATION.search(latin) or (not latin and NATION_AR.search(arabe)):
        return "R"
    if NATURE.search(latin) or (not latin and NATURE_AR.search(arabe)):
        return "N"
    if cle in lieux or cle in lieux_ar:
        return "L"
    if type_ in ("Route", "Chemin") and not (genre(latin, arabe) and not liaison and len(mots) > 1 and mots[0] not in _TOPONYMES):
        return "L"
    if mots and mots[0] in _TOPONYMES:
        return "L"
    if genre(latin, arabe):
        return "P"
    if len(mots) >= 2 and not liaison:
        return "P"
    return "?"
