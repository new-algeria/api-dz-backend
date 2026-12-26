/**
 * Les animaux d'Algérie : liste TENUE À LA MAIN. Textes toujours dans l'ordre [français, anglais, arabe].
 *
 * Règles : un animal qui vit (ou a vécu) vraiment en Algérie ; une phrase simple et vérifiée ; une zone LARGE, jamais
 * un lieu précis pour une espèce menacée (braconnage) ; jamais un nombre d'animaux restants sans source sérieuse.
 * Les 12 premiers sont ceux que la galerie du site montre d'abord : des animaux connus, de milieux variés.
 * Une photo libre de Wikimedia Commons [fichier, auteur, licence], ou `null` : jamais la photo d'autre chose.
 */

export type Groupe = "Mammifère" | "Oiseau" | "Reptile" | "Amphibien" | "Poisson" | "Invertébré";
export type Milieu = "Sahara" | "Forêts et campagnes" | "Lacs et oueds" | "Mer" | "Auprès de l'homme";
export type Situation = "Présent" | "Domestique" | "Disparu d'Algérie" | "Disparu du Nord";
/** Catégories de la Liste rouge de l'UICN, au niveau mondial. */
export type StatutUicn = "LC" | "NT" | "VU" | "EN" | "CR" | "EX";
type Textes = readonly [fr: string, en: string, ar: string];

export interface Animal {
  /** Identifiant stable : nom de la photo hébergée par le site (`public/animaux/<id>.webp`). */
  id: string;
  nom: Textes;
  scientifique: string;
  /** Nom scientifique cherché dans `faune-algerie` pour les signalements ; `null` : animal domestique, ou chiffre trompeur
   *  (tortue caouanne : positions automatiques de balises, pas des rencontres). */
  signalements: string | null;
  groupe: Groupe;
  milieu: Milieu;
  situation: Situation;
  /** `null` : non évalué séparément à l'échelle mondiale. */
  statut: StatutUicn | null;
  wikidata: string | null;
  zone: Textes;
  texte: Textes;
  photo: readonly [fichier: string, auteur: string | null, licence: string] | null;
}

export const ANIMAUX: readonly Animal[] = [
  {
    id: "fennec", nom: ["Fennec", "Fennec fox", "الفنك"], scientifique: "Vulpes zerda", signalements: "Vulpes zerda",
    groupe: "Mammifère", milieu: "Sahara", situation: "Présent", statut: "LC", wikidata: "Q131564",
    zone: ["Sahara", "Sahara", "الصحراء"],
    texte: ["Le plus petit renard du monde. Ses grandes oreilles l'aident à se rafraîchir.", "The smallest fox in the world. Its big ears help it stay cool.", "أصغر ثعلب في العالم. أذناه الكبيرتان تساعدانه على تبريد جسمه."],
    photo: ["Fennec Fox (9163009503).jpg", "Daniel Ramirez", "CC BY 2.0"],
  },
  {
    id: "lion-de-l-atlas", nom: ["Lion de l'Atlas", "Barbary lion", "أسد الأطلس"], scientifique: "Panthera leo leo", signalements: "Panthera leo leo",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Disparu d'Algérie", statut: null, wikidata: "Q221094",
    zone: ["Autrefois : Nord", "Formerly: North", "سابقًا: الشمال"],
    texte: ["Dernière observation connue : 1956, du côté de Sétif. Cette photo a été prise en Algérie.", "Last known sighting: 1956, near Sétif. This photo was taken in Algeria.", "آخر مشاهدة معروفة: 1956 قرب سطيف. التُقطت هذه الصورة في الجزائر."],
    photo: ["Barbary lion.jpg", "Photograph by Fernandus (formerly of Biskra, Algeria), published by Alfred Edward Pease (2", "Public domain"],
  },
  {
    id: "chardonneret", nom: ["Chardonneret (maknine)", "European goldfinch (maknine)", "الحسون (المقنين)"], scientifique: "Carduelis carduelis", signalements: "Carduelis carduelis",
    groupe: "Oiseau", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q25418",
    zone: ["Nord", "North", "الشمال"],
    texte: ["Le maknine, l'oiseau chanteur adoré des Algériens. Menacé par la capture.", "The maknine, a songbird loved by Algerians. Threatened by trapping.", "المقنين، الطائر المغرد المحبوب عند الجزائريين. يهدده الصيد."],
    photo: ["Carduelis carduelis (2012).jpg", "Pierre Dalous", "CC BY-SA 3.0"],
  },
  {
    id: "macaque-de-barbarie", nom: ["Macaque de Barbarie", "Barbary macaque", "المكاك البربري"], scientifique: "Macaca sylvanus", signalements: "Macaca sylvanus",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: "EN", wikidata: "Q199962",
    zone: ["Kabylie, Chréa", "Kabylia, Chréa", "القبائل والشريعة"],
    texte: ["Le seul singe sauvage d'Afrique au nord du Sahara.", "The only wild monkey in Africa north of the Sahara.", "القرد البري الوحيد في إفريقيا شمال الصحراء."],
    photo: ["Portrait of a father.jpg", "Karyn Sig", "CC BY 2.0"],
  },
  {
    id: "flamant-rose", nom: ["Flamant rose", "Greater flamingo", "النحام الوردي"], scientifique: "Phoenicopterus roseus", signalements: "Phoenicopterus roseus",
    groupe: "Oiseau", milieu: "Lacs et oueds", situation: "Présent", statut: "LC", wikidata: "Q179863",
    zone: ["Chotts et sebkhas", "Chotts and sebkhas", "الشطوط والسبخات"],
    texte: ["Il devient rose grâce à ce qu'il mange.", "Its food turns it pink.", "يكتسب لونه الوردي من غذائه."],
    photo: ["Flamant rose Thyna009.jpg", "El Golli Mohamed", "CC BY-SA 4.0"],
  },
  {
    id: "guepard-saharien", nom: ["Guépard saharien", "Saharan cheetah", "الفهد الصحراوي"], scientifique: "Acinonyx jubatus hecki", signalements: "Acinonyx jubatus",
    groupe: "Mammifère", milieu: "Sahara", situation: "Présent", statut: "CR", wikidata: "Q23907",
    zone: ["Hoggar", "Hoggar", "الهقار"],
    texte: ["Photographié dans le parc de l'Ahaggar en 2020. L'un des félins les plus rares du monde.", "Photographed in Ahaggar park in 2020. One of the rarest cats in the world.", "صُوِّر في حظيرة الأهقار سنة 2020. من أندر السنوريات في العالم."],
    photo: ["TheCheethcat.jpg", "James Temple", "CC BY 2.0"],
  },
  {
    id: "sittelle-kabyle", nom: ["Sittelle kabyle", "Algerian nuthatch", "كاسر الجوز القبائلي"], scientifique: "Sitta ledanti", signalements: "Sitta ledanti",
    groupe: "Oiseau", milieu: "Forêts et campagnes", situation: "Présent", statut: "EN", wikidata: "Q780476",
    zone: ["Kabylie", "Kabylia", "القبائل"],
    texte: ["Découverte en 1975. Elle ne vit nulle part ailleurs qu'en Algérie.", "Discovered in 1975. It lives nowhere else but Algeria.", "اكتُشف سنة 1975، ولا يعيش إلا في الجزائر."],
    photo: ["Sitta ledanti - Karim Haddad - male.jpeg", "Karim Haddad (iNaturalist user karimhaddad)", "CC BY 4.0"],
  },
  {
    id: "dromadaire", nom: ["Dromadaire", "Dromedary", "الجمل"], scientifique: "Camelus dromedarius", signalements: "Camelus dromedarius",
    groupe: "Mammifère", milieu: "Auprès de l'homme", situation: "Domestique", statut: null, wikidata: "Q71516",
    zone: ["Sahara", "Sahara", "الصحراء"],
    texte: ["Sa bosse contient de la graisse, pas de l'eau.", "Its hump holds fat, not water.", "سنامه يخزّن الدهون لا الماء."],
    photo: ["Camelcalf-feeding.jpg", "Garrondo", "CC BY-SA 3.0"],
  },
  {
    id: "cameleon", nom: ["Caméléon", "Common chameleon", "الحرباء"], scientifique: "Chamaeleo chamaeleon", signalements: "Chamaeleo chamaeleon",
    groupe: "Reptile", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q577924",
    zone: ["Nord", "North", "الشمال"],
    texte: ["Ses deux yeux bougent chacun de leur côté.", "Its two eyes move separately.", "عيناه تتحركان كل واحدة على حدة."],
    photo: ["BennyTrapp Chamaeleo chamaeleon Samos Griechenland.jpg", "Benny Trapp", "CC BY 3.0"],
  },
  {
    id: "phoque-moine", nom: ["Phoque moine", "Mediterranean monk seal", "فقمة الراهب"], scientifique: "Monachus monachus", signalements: "Monachus monachus",
    groupe: "Mammifère", milieu: "Mer", situation: "Présent", statut: "VU", wikidata: "Q208549",
    zone: ["Côte, très rare", "Coast, very rare", "الساحل، نادر جدًا"],
    texte: ["L'un des phoques les plus rares du monde.", "One of the rarest seals in the world.", "من أندر الفقمات في العالم."],
    photo: ["Monachus monachus DSC 0274.jpg", "Marinko Babić", "CC BY-SA 4.0"],
  },
  {
    id: "cigogne-blanche", nom: ["Cigogne blanche", "White stork", "اللقلق الأبيض"], scientifique: "Ciconia ciconia", signalements: "Ciconia ciconia",
    groupe: "Oiseau", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q25352",
    zone: ["Villages et plaines", "Villages and plains", "القرى والسهول"],
    texte: ["Elle fait son nid sur les toits, les poteaux et les minarets.", "It nests on roofs, poles and minarets.", "يبني عشه فوق الأسطح والأعمدة والمآذن."],
    photo: ["Ciconia ciconia.jpg", "Krzysztof Kin", "CC BY-SA 3.0"],
  },
  {
    id: "mouflon-a-manchettes", nom: ["Mouflon à manchettes", "Barbary sheep", "الأروي"], scientifique: "Ammotragus lervia", signalements: "Ammotragus lervia",
    groupe: "Mammifère", milieu: "Sahara", situation: "Présent", statut: "VU", wikidata: "Q322141",
    zone: ["Atlas saharien, Tassili", "Saharan Atlas, Tassili", "الأطلس الصحراوي والطاسيلي"],
    texte: ["On le voit déjà gravé sur les rochers du Tassili.", "It can already be seen in the rock art of the Tassili.", "يظهر في الرسوم الصخرية القديمة للطاسيلي."],
    photo: ["Two Barbary sheep.JPG", "User:Laurita", "CC BY-SA 4.0"],
  },
  {
    id: "gazelle-dorcas", nom: ["Gazelle dorcas", "Dorcas gazelle", "غزال دوركاس"], scientifique: "Gazella dorcas", signalements: "Gazella dorcas",
    groupe: "Mammifère", milieu: "Sahara", situation: "Présent", statut: "VU", wikidata: "Q387240",
    zone: ["Sahara et steppe", "Sahara and steppe", "الصحراء والسهوب"],
    texte: ["Elle peut vivre presque sans boire, grâce à l'eau des plantes.", "It can live almost without drinking, thanks to the water in plants.", "يمكنها العيش دون شرب تقريبًا، بفضل ماء النباتات."],
    photo: ["Dorcasgazellemarwell.jpg", "Khendon", "CC BY-SA 3.0"],
  },
  {
    id: "gazelle-leptocere", nom: ["Gazelle leptocère", "Slender-horned gazelle", "غزال الريم"], scientifique: "Gazella leptoceros", signalements: "Gazella leptoceros",
    groupe: "Mammifère", milieu: "Sahara", situation: "Présent", statut: "EN", wikidata: "Q838554",
    zone: ["Grands ergs du Sahara", "Sand seas of the Sahara", "العروق الرملية الكبرى"],
    texte: ["La gazelle des dunes, très claire, comme le sable.", "The gazelle of the dunes, as pale as sand.", "غزال الكثبان، لونه فاتح كلون الرمل."],
    photo: ["Slender-horned gazelle (Cincinnati Zoo).jpg", "FisherQueen", "CC BY-SA 3.0"],
  },
  {
    id: "chat-des-sables", nom: ["Chat des sables", "Sand cat", "قط الرمال"], scientifique: "Felis margarita", signalements: "Felis margarita",
    groupe: "Mammifère", milieu: "Sahara", situation: "Présent", statut: "LC", wikidata: "Q175329",
    zone: ["Sahara", "Sahara", "الصحراء"],
    texte: ["Des poils sous les pattes le protègent du sable brûlant.", "Fur under its paws protects it from the hot sand.", "الشعر تحت قوائمه يحميه من الرمل الحار."],
    photo: ["SandCat12.jpg", "Greg Hume", "CC BY-SA 3.0"],
  },
  {
    id: "renard-famelique", nom: ["Renard famélique", "Rüppell's fox", "ثعلب الرمال"], scientifique: "Vulpes rueppellii", signalements: "Vulpes rueppellii",
    groupe: "Mammifère", milieu: "Sahara", situation: "Présent", statut: "LC", wikidata: "Q295994",
    zone: ["Tassili, Hoggar", "Tassili, Hoggar", "الطاسيلي والهقار"],
    texte: ["Plus fin que le renard roux, avec le bout de la queue blanc.", "Slimmer than the red fox, with a white tip on its tail.", "أنحف من الثعلب الأحمر، وطرف ذيله أبيض."],
    photo: ["Rüppell's fox.jpg", "HelmutBoehm", "CC BY-SA 3.0"],
  },
  {
    id: "gerboise", nom: ["Petite gerboise", "Lesser Egyptian jerboa", "اليربوع"], scientifique: "Jaculus jaculus", signalements: "Jaculus jaculus",
    groupe: "Mammifère", milieu: "Sahara", situation: "Présent", statut: "LC", wikidata: "Q920382",
    zone: ["Sahara et steppe", "Sahara and steppe", "الصحراء والسهوب"],
    texte: ["Elle saute sur ses pattes arrière, comme un mini-kangourou.", "It hops on its back legs like a tiny kangaroo.", "يقفز على رجليه الخلفيتين مثل كنغر صغير."],
    photo: ["Jaculus jaculus.jpg", "Elias Neideck", "CC BY-SA 3.0"],
  },
  {
    id: "goundi-du-mzab", nom: ["Goundi du Mzab", "Mzab gundi", "قندي مزاب"], scientifique: "Massoutiera mzabi", signalements: "Massoutiera mzabi",
    groupe: "Mammifère", milieu: "Sahara", situation: "Présent", statut: "LC", wikidata: "Q1766035",
    zone: ["Rochers du Sahara", "Rocks of the Sahara", "صخور الصحراء"],
    texte: ["Un petit rongeur tout rond qui porte le nom du Mzab.", "A round little rodent named after the Mzab.", "قارض صغير مستدير يحمل اسم مزاب."],
    photo: ["Massoutiera mzabi 206262897.jpg", "mourad-harzallah", "CC BY 4.0"],
  },
  {
    id: "daman-des-rochers", nom: ["Daman des rochers", "Rock hyrax", "الوبر"], scientifique: "Procavia capensis", signalements: "Procavia capensis",
    groupe: "Mammifère", milieu: "Sahara", situation: "Présent", statut: "LC", wikidata: "Q323847",
    zone: ["Tassili, Hoggar", "Tassili, Hoggar", "الطاسيلي والهقار"],
    texte: ["Il ressemble à une marmotte, mais c'est un cousin éloigné de l'éléphant.", "It looks like a marmot, but it is a distant cousin of the elephant.", "يشبه المرموط، لكنه قريب بعيد للفيل."],
    photo: ["الوبر الصخري ١.jpg", "Basem mosaa", "CC BY-SA 4.0"],
  },
  {
    id: "cerf-de-barbarie", nom: ["Cerf de Barbarie", "Barbary stag", "الأيل البربري"], scientifique: "Cervus elaphus barbarus", signalements: "Cervus elaphus barbarus",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: null, wikidata: "Q788101",
    zone: ["Forêts du Nord-Est", "Forests of the north-east", "غابات الشمال الشرقي"],
    texte: ["Le seul cerf originaire d'Afrique.", "The only deer native to Africa.", "الأيل الوحيد الذي موطنه إفريقيا."],
    photo: ["Cervus elaphus barbarus, Tierpark Berlin, 523-629.jpg", "Lotse", "CC BY-SA 3.0"],
  },
  {
    id: "gazelle-de-cuvier", nom: ["Gazelle de Cuvier", "Cuvier's gazelle", "غزال الأطلس"], scientifique: "Gazella cuvieri", signalements: "Gazella cuvieri",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: "VU", wikidata: "Q744173",
    zone: ["Atlas", "Atlas", "الأطلس"],
    texte: ["La gazelle des montagnes. Elle ne vit qu'au Maghreb.", "The mountain gazelle. It lives only in the Maghreb.", "غزال الجبال. لا يعيش إلا في المغرب الكبير."],
    photo: ["Cuvier's Gazelle.jpg", "en:User:Cburnett", "CC BY-SA 3.0"],
  },
  {
    id: "loup-dore-africain", nom: ["Loup doré africain", "African golden wolf", "الذئب الذهبي الإفريقي"], scientifique: "Canis lupaster", signalements: "Canis lupaster",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q105272263",
    zone: ["Presque partout", "Almost everywhere", "في كل مكان تقريبًا"],
    texte: ["Longtemps pris pour un chacal. C'est bien un loup !", "Long mistaken for a jackal. It really is a wolf!", "ظنّه الناس طويلًا ابن آوى، لكنه ذئب فعلًا!"],
    photo: ["Grey jackal from Haizer Algeria 4.jpeg", "mourad-harzallah", "CC BY 4.0"],
  },
  {
    id: "renard-roux", nom: ["Renard roux", "Red fox", "الثعلب الأحمر"], scientifique: "Vulpes vulpes", signalements: "Vulpes vulpes",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q8332",
    zone: ["Nord", "North", "الشمال"],
    texte: ["Malin et discret, il s'approche parfois des villages.", "Clever and shy, it sometimes comes close to villages.", "ذكي وحذر، يقترب أحيانًا من القرى."],
    photo: ["Portrait of a red fox in Rautas fjällurskog (4×3).jpg", "ClaudiaTen", "CC BY-SA 4.0"],
  },
  {
    id: "hyene-rayee", nom: ["Hyène rayée", "Striped hyena", "الضبع المخطط"], scientifique: "Hyaena hyaena", signalements: "Hyaena hyaena",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: "NT", wikidata: "Q188657",
    zone: ["Nord et steppe", "North and steppe", "الشمال والسهوب"],
    texte: ["Elle nettoie la nature en mangeant les animaux morts.", "It cleans up nature by eating dead animals.", "ينظف الطبيعة بأكل الحيوانات الميتة."],
    photo: ["Striped Hyena Adult.jpg", "Sumeet Moghe", "CC BY-SA 3.0"],
  },
  {
    id: "caracal", nom: ["Caracal", "Caracal", "الوشق الصحراوي"], scientifique: "Caracal caracal", signalements: "Caracal caracal",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q30847",
    zone: ["Montagnes du Nord-Ouest", "Mountains of the north-west", "جبال الشمال الغربي"],
    texte: ["Il attrape des oiseaux en plein vol. Devenu très rare.", "It can catch birds in mid-air. Now very rare.", "يصطاد الطيور وهي تطير. أصبح نادرًا جدًا."],
    photo: ["Caracal Caracal-001.jpg", "Leo za1", "CC BY-SA 3.0"],
  },
  {
    id: "chat-gante", nom: ["Chat ganté", "African wildcat", "القط البري الإفريقي"], scientifique: "Felis lybica", signalements: "Felis lybica",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q47482585",
    zone: ["Presque partout", "Almost everywhere", "في كل مكان تقريبًا"],
    texte: ["L'ancêtre de nos chats domestiques.", "The ancestor of our pet cats.", "جدّ قططنا المنزلية."],
    photo: ["Parc des Felins Chat de Gordoni 28082013 2.jpg", "Vassil", "CC0"],
  },
  {
    id: "genette", nom: ["Genette", "Common genet", "الزريقاء"], scientifique: "Genetta genetta", signalements: "Genetta genetta",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q261574",
    zone: ["Forêts du Nord", "Northern forests", "غابات الشمال"],
    texte: ["Un corps de chat, une queue rayée, et une vie de nuit.", "A cat-like body, a ringed tail and a night life.", "جسم يشبه القط وذيل مخطط، وتنشط ليلًا."],
    photo: ["A female common genet in the dining room, Satao Camp (cropped).jpg", "Frédéric SALEIN", "CC BY-SA 2.0"],
  },
  {
    id: "mangouste", nom: ["Mangouste", "Egyptian mongoose", "النمس"], scientifique: "Herpestes ichneumon", signalements: "Herpestes ichneumon",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q649306",
    zone: ["Nord", "North", "الشمال"],
    texte: ["Assez rapide pour s'attaquer à des serpents.", "Fast enough to take on snakes.", "سريع بما يكفي لمهاجمة الأفاعي."],
    photo: ["Herpestes ichneumon Египетский мангуст, или фараонова крыса, или ихневмо́н.jpg", "Anna Liflyand", "CC BY-SA 3.0"],
  },
  {
    id: "loutre", nom: ["Loutre", "Eurasian otter", "القضاعة"], scientifique: "Lutra lutra", signalements: "Lutra lutra",
    groupe: "Mammifère", milieu: "Lacs et oueds", situation: "Présent", statut: "NT", wikidata: "Q29995",
    zone: ["Rivières du Nord-Est", "Rivers of the north-east", "أنهار الشمال الشرقي"],
    texte: ["Une excellente nageuse, devenue rare. Elle mange surtout du poisson.", "An excellent swimmer, now rare. It mostly eats fish.", "سباحة ماهرة أصبحت نادرة. تتغذى أساسًا على السمك."],
    photo: ["Otter.png", "김진환, Korean National Institute of Biological Resources", "KOGL Type 1"],
  },
  {
    id: "sanglier", nom: ["Sanglier", "Wild boar", "الخنزير البري"], scientifique: "Sus scrofa", signalements: "Sus scrofa",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q58697",
    zone: ["Nord", "North", "الشمال"],
    texte: ["Très présent, il descend parfois jusque dans les villes.", "Very common, it sometimes wanders into towns.", "كثير الانتشار، وينزل أحيانًا إلى المدن."],
    photo: ["Wildschwein, Nähe Pulverstampftor.jpg", "Valentin Panzirsch", "CC BY-SA 3.0 at"],
  },
  {
    id: "porc-epic", nom: ["Porc-épic", "Crested porcupine", "الشيهم"], scientifique: "Hystrix cristata", signalements: "Hystrix cristata",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q262307",
    zone: ["Nord", "North", "الشمال"],
    texte: ["Ses piquants sont des poils durcis. Il ne les lance pas !", "Its quills are hardened hairs. It does not shoot them!", "أشواكه شعر متصلّب، وهو لا يرميها!"],
    photo: ["0 Hystrix cristata - Porc-épics à crête (1).JPG", "Jean-Pol GRANDMONT", "CC BY-SA 3.0"],
  },
  {
    id: "herisson-d-algerie", nom: ["Hérisson d'Algérie", "North African hedgehog", "القنفذ الجزائري"], scientifique: "Atelerix algirus", signalements: "Atelerix algirus",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q840762",
    zone: ["Jardins et campagnes", "Gardens and countryside", "الحدائق والأرياف"],
    texte: ["Il porte le nom du pays jusque dans son nom latin.", "Even its scientific name mentions Algiers.", "حتى اسمه العلمي يذكر الجزائر."],
    photo: ["Atelerix algirus.jpg", "Conselleria de Medi Ambient i Mobilitat, Govern des Illes Balears", "CC BY-SA 3.0"],
  },
  {
    id: "lievre-du-cap", nom: ["Lièvre du Cap", "Cape hare", "الأرنب البري"], scientifique: "Lepus capensis", signalements: "Lepus capensis",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q748185",
    zone: ["Presque partout", "Almost everywhere", "في كل مكان تقريبًا"],
    texte: ["Contrairement au lapin, il ne creuse pas de terrier.", "Unlike rabbits, it does not dig burrows.", "على عكس الأرنب، لا يحفر جحورًا."],
    photo: ["Cape Hare, near Prince Albert, Western Cape, South Africa - panoramio.jpg", "Caroluspoort", "CC BY-SA 3.0"],
  },
  {
    id: "huppe-fasciee", nom: ["Huppe fasciée", "Hoopoe", "الهدهد"], scientifique: "Upupa epops", signalements: "Upupa epops",
    groupe: "Oiseau", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q25247",
    zone: ["Presque partout", "Almost everywhere", "في كل مكان تقريبًا"],
    texte: ["Le « hudhud », cité dans le Coran.", "The \"hudhud\" mentioned in the Quran.", "الهدهد المذكور في القرآن الكريم."],
    photo: ["Upupa epops Madrid 02.jpg", "Keta", "CC BY-SA 2.5"],
  },
  {
    id: "guepier-d-europe", nom: ["Guêpier d'Europe", "European bee-eater", "الوروار"], scientifique: "Merops apiaster", signalements: "Merops apiaster",
    groupe: "Oiseau", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q170718",
    zone: ["Presque partout", "Almost everywhere", "في كل مكان تقريبًا"],
    texte: ["L'un des oiseaux les plus colorés. Il vient au printemps.", "One of the most colourful birds. It arrives in spring.", "من أجمل الطيور ألوانًا. يصل في الربيع."],
    photo: ["Бджолоїдка звичайна або щурка європейська.jpg", "Петро Катеринич", "CC BY 4.0"],
  },
  {
    id: "pie-du-maghreb", nom: ["Pie du Maghreb", "Maghreb magpie", "العقعق المغاربي"], scientifique: "Pica mauritanica", signalements: "Pica mauritanica",
    groupe: "Oiseau", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q49002445",
    zone: ["Nord et Hauts Plateaux", "North and High Plateaus", "الشمال والهضاب العليا"],
    texte: ["On la reconnaît à la tache bleue derrière son œil.", "Look for the blue patch behind its eye.", "تُعرف بالبقعة الزرقاء خلف عينها."],
    photo: ["Maghreb (European) Magpie, Morocco.jpg", "D. Gordon E. Robertson", "CC BY-SA 3.0"],
  },
  {
    id: "perdrix-gambra", nom: ["Perdrix gambra", "Barbary partridge", "الحجل البربري"], scientifique: "Alectoris barbara", signalements: "Alectoris barbara",
    groupe: "Oiseau", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q202423",
    zone: ["Presque partout", "Almost everywhere", "في كل مكان تقريبًا"],
    texte: ["La perdrix des collines du Maghreb.", "The partridge of the Maghreb hills.", "حجل تلال المغرب الكبير."],
    photo: ["Alectoris barbara Tenerife.jpg", "Frits van der Meer from Utrecht, Nederland", "CC BY 2.0"],
  },
  {
    id: "cheveche-d-athena", nom: ["Chevêche d'Athéna", "Little owl", "البومة الصغيرة"], scientifique: "Athene noctua", signalements: "Athene noctua",
    groupe: "Oiseau", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q129958",
    zone: ["Presque partout", "Almost everywhere", "في كل مكان تقريبًا"],
    texte: ["Une petite chouette qu'on peut voir en plein jour.", "A small owl you can see in broad daylight.", "بومة صغيرة يمكن رؤيتها في وضح النهار."],
    photo: ["Athene noctua, Ambula, Montenegro 2.jpg", "Frank Vassen from Brussels, Belgium", "CC BY 2.0"],
  },
  {
    id: "aigle-royal", nom: ["Aigle royal", "Golden eagle", "العقاب الذهبي"], scientifique: "Aquila chrysaetos", signalements: "Aquila chrysaetos",
    groupe: "Oiseau", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q41181",
    zone: ["Montagnes", "Mountains", "الجبال"],
    texte: ["Ses ailes ouvertes peuvent dépasser deux mètres.", "Its wingspan can exceed two metres.", "قد يتجاوز طول جناحيه المفتوحين مترين."],
    photo: ["Maakotka (Aquila chrysaetos) by Jarkko Järvinen.jpg", "Jarkko Järvinen", "CC BY-SA 2.0"],
  },
  {
    id: "vautour-fauve", nom: ["Vautour fauve", "Griffon vulture", "النسر الأسمر"], scientifique: "Gyps fulvus", signalements: "Gyps fulvus",
    groupe: "Oiseau", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q177856",
    zone: ["Montagnes du Nord", "Northern mountains", "جبال الشمال"],
    texte: ["Il plane pendant des heures sans battre des ailes.", "It glides for hours without flapping its wings.", "يحلق ساعات دون أن يرفرف."],
    photo: ["Gyps fulvus -Basque Country-8.jpg", "Markel Olano, goierritarra1", "CC BY-SA 2.0"],
  },
  {
    id: "percnoptere", nom: ["Percnoptère", "Egyptian vulture", "الرخمة"], scientifique: "Neophron percnopterus", signalements: "Neophron percnopterus",
    groupe: "Oiseau", milieu: "Forêts et campagnes", situation: "Présent", statut: "EN", wikidata: "Q33504",
    zone: ["Montagnes", "Mountains", "الجبال"],
    texte: ["Un vautour blanc qui casse les œufs avec des pierres.", "A white vulture that cracks eggs with stones.", "نسر أبيض يكسر البيض بالحجارة."],
    photo: ["Egyptian Vultures - Immature(L) and Adult (R).jpg", "Saswat Mishra", "CC BY-SA 4.0"],
  },
  {
    id: "faucon-pelerin", nom: ["Faucon pèlerin", "Peregrine falcon", "الشاهين"], scientifique: "Falco peregrinus", signalements: "Falco peregrinus",
    groupe: "Oiseau", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q30535",
    zone: ["Falaises", "Cliffs", "المنحدرات الصخرية"],
    texte: ["L'animal le plus rapide du monde quand il plonge.", "The fastest animal in the world when it dives.", "أسرع حيوان في العالم عند الانقضاض."],
    photo: ["Faucon pelerin 7 mai.jpg", "Georges Lignier (georges.lignier@wanadoo.fr)", "CC BY-SA 3.0"],
  },
  {
    id: "moula-moula", nom: ["Moula-moula", "White-crowned wheatear (moula-moula)", "مولى مولى"], scientifique: "Oenanthe leucopyga", signalements: "Oenanthe leucopyga",
    groupe: "Oiseau", milieu: "Sahara", situation: "Présent", statut: "LC", wikidata: "Q912081",
    zone: ["Sahara", "Sahara", "الصحراء"],
    texte: ["Un porte-bonheur pour les voyageurs, chez les Touaregs.", "A lucky charm for travellers, say the Tuareg.", "فأل خير للمسافرين عند التوارق."],
    photo: ["Traquet à tête blanche Jebil NP.jpg", "El Golli Mohamed", "CC BY-SA 4.0"],
  },
  {
    id: "outarde-houbara", nom: ["Outarde houbara", "African houbara", "الحبارى"], scientifique: "Chlamydotis undulata", signalements: "Chlamydotis undulata",
    groupe: "Oiseau", milieu: "Sahara", situation: "Présent", statut: "VU", wikidata: "Q290871",
    zone: ["Steppe et Sahara", "Steppe and Sahara", "السهوب والصحراء"],
    texte: ["Très chassée, elle est devenue rare.", "Heavily hunted, it has become rare.", "تعرضت لصيد مكثف فأصبحت نادرة."],
    photo: ["Houbara035.JPG", "Jimfbleak", "CC BY-SA 3.0"],
  },
  {
    id: "grand-duc-du-desert", nom: ["Grand-duc du désert", "Pharaoh eagle-owl", "البوم الفرعوني"], scientifique: "Bubo ascalaphus", signalements: "Bubo ascalaphus",
    groupe: "Oiseau", milieu: "Sahara", situation: "Présent", statut: "LC", wikidata: "Q584597",
    zone: ["Sahara et rochers", "Sahara and rocky areas", "الصحراء والصخور"],
    texte: ["Un grand hibou aux yeux orange.", "A large owl with orange eyes.", "بومة كبيرة بعينين برتقاليتين."],
    photo: ["Bubo ascalaphus, Abu Simbel, Aswan, Egypt 1.jpg", "jujurenoult", "CC BY 4.0"],
  },
  {
    id: "erismature-a-tete-blanche", nom: ["Érismature à tête blanche", "White-headed duck", "البط أبيض الرأس"], scientifique: "Oxyura leucocephala", signalements: "Oxyura leucocephala",
    groupe: "Oiseau", milieu: "Lacs et oueds", situation: "Présent", statut: "EN", wikidata: "Q241399",
    zone: ["Lacs du Nord", "Lakes of the north", "بحيرات الشمال"],
    texte: ["Un canard au bec bleu, menacé dans le monde entier.", "A duck with a blue bill, threatened worldwide.", "بط بمنقار أزرق، مهدد في العالم كله."],
    photo: ["Oxyura leucocephala, Clot-de-Galvany, Alicante 16.jpg", "Ferran Pestaña from Barcelona, España", "CC BY-SA 2.0"],
  },
  {
    id: "balbuzard-pecheur", nom: ["Balbuzard pêcheur", "Osprey", "العقاب النساري"], scientifique: "Pandion haliaetus", signalements: "Pandion haliaetus",
    groupe: "Oiseau", milieu: "Lacs et oueds", situation: "Présent", statut: "LC", wikidata: "Q25332",
    zone: ["Côtes et barrages", "Coasts and dams", "السواحل والسدود"],
    texte: ["Il plonge les serres en avant pour attraper des poissons.", "It dives feet first to catch fish.", "ينقض بمخالبه أولًا ليصطاد السمك."],
    photo: ["Balbuzard pecheur Lac de Tunis.jpg", "El Golli Mohamed", "CC BY-SA 4.0"],
  },
  {
    id: "martin-pecheur", nom: ["Martin-pêcheur", "Common kingfisher", "الرفراف"], scientifique: "Alcedo atthis", signalements: "Alcedo atthis",
    groupe: "Oiseau", milieu: "Lacs et oueds", situation: "Présent", statut: "LC", wikidata: "Q79915",
    zone: ["Rivières du Nord", "Rivers of the north", "أنهار الشمال"],
    texte: ["Une flèche bleue au ras de l'eau.", "A blue arrow just above the water.", "سهم أزرق فوق سطح الماء."],
    photo: ["Alcedo Atthis.jpg", "Artemy Voikhansky", "CC BY-SA 4.0"],
  },
  {
    id: "taleve-sultane", nom: ["Talève sultane", "Western swamphen", "الفرفر السلطاني"], scientifique: "Porphyrio porphyrio", signalements: "Porphyrio porphyrio",
    groupe: "Oiseau", milieu: "Lacs et oueds", situation: "Présent", statut: "LC", wikidata: "Q187902",
    zone: ["Marais du Nord", "Marshes of the north", "مستنقعات الشمال"],
    texte: ["Une grosse poule d'eau bleue au bec rouge.", "A big blue water bird with a red bill.", "طائر ماء كبير أزرق بمنقار أحمر."],
    photo: ["Purpurhuhn.jpg", "Andreas Trepte", "CC BY-SA 4.0"],
  },
  {
    id: "vipere-a-cornes", nom: ["Vipère à cornes", "Horned viper", "الأفعى المقرنة"], scientifique: "Cerastes cerastes", signalements: "Cerastes cerastes",
    groupe: "Reptile", milieu: "Sahara", situation: "Présent", statut: "LC", wikidata: "Q1476343",
    zone: ["Sahara", "Sahara", "الصحراء"],
    texte: ["Elle se cache sous le sable. Venimeuse : ne jamais la toucher.", "It hides under the sand. Venomous: never touch it.", "تختبئ تحت الرمل. سامة: لا تلمسها أبدًا."],
    photo: ["Hornviper Cerastes cerastes.jpg", "Holger Krisp", "CC BY 3.0"],
  },
  {
    id: "fouette-queue", nom: ["Fouette-queue (dob)", "Spiny-tailed lizard (dob)", "الضب"], scientifique: "Uromastyx acanthinura", signalements: "Uromastyx acanthinura",
    groupe: "Reptile", milieu: "Sahara", situation: "Présent", statut: "NT", wikidata: "Q1997560",
    zone: ["Sahara", "Sahara", "الصحراء"],
    texte: ["Le « dob » : un lézard qui se défend avec sa queue épineuse.", "The \"dob\": a lizard that defends itself with its spiny tail.", "سحلية تدافع عن نفسها بذيلها الشوكي."],
    photo: ["Nordafrikanischedornschwanzagame-02.jpg", null, "CC BY-SA 2.0 de"],
  },
  {
    id: "varan-du-desert", nom: ["Varan du désert", "Desert monitor", "الورل"], scientifique: "Varanus griseus", signalements: "Varanus griseus",
    groupe: "Reptile", milieu: "Sahara", situation: "Présent", statut: "LC", wikidata: "Q838735",
    zone: ["Sahara", "Sahara", "الصحراء"],
    texte: ["Le plus grand lézard d'Algérie.", "The largest lizard in Algeria.", "أكبر سحلية في الجزائر."],
    photo: ["Varanus griseus.JPG", "Knockout mouse", "CC BY-SA 3.0"],
  },
  {
    id: "poisson-de-sable", nom: ["Poisson de sable", "Sandfish", "سمكة الرمال"], scientifique: "Scincus scincus", signalements: "Scincus scincus",
    groupe: "Reptile", milieu: "Sahara", situation: "Présent", statut: "LC", wikidata: "Q620576",
    zone: ["Grands ergs du Sahara", "Sand seas of the Sahara", "العروق الرملية الكبرى"],
    texte: ["Un lézard qui « nage » sous le sable.", "A lizard that \"swims\" under the sand.", "سحلية «تسبح» تحت الرمل."],
    photo: ["Apothekerskink01.jpg", "Wilfried Berns", "CC BY-SA 2.0 de"],
  },
  {
    id: "tortue-grecque", nom: ["Tortue grecque", "Spur-thighed tortoise", "السلحفاة الإغريقية"], scientifique: "Testudo graeca", signalements: "Testudo graeca",
    groupe: "Reptile", milieu: "Forêts et campagnes", situation: "Présent", statut: "VU", wikidata: "Q504549",
    zone: ["Nord et steppe", "North and steppe", "الشمال والسهوب"],
    texte: ["Elle peut vivre plus de cinquante ans. À laisser dans la nature !", "It can live for more than fifty years. Leave it in the wild!", "قد تعيش أكثر من خمسين سنة. اتركوها في الطبيعة!"],
    photo: ["Tortoise.spur-thighed.arp.750pix.jpg", "Adrian Pingstone at en.wikipedia", "Public domain"],
  },
  {
    id: "tortue-d-eau", nom: ["Émyde lépreuse", "Mediterranean turtle", "السلحفاة المائية"], scientifique: "Mauremys leprosa", signalements: "Mauremys leprosa",
    groupe: "Reptile", milieu: "Lacs et oueds", situation: "Présent", statut: null, wikidata: "Q582797",
    zone: ["Oueds et mares", "Rivers and ponds", "الأودية والبرك"],
    texte: ["Elle prend le soleil sur les pierres et plonge au moindre bruit.", "It basks on stones and dives at the slightest noise.", "تتشمس فوق الحجارة وتغطس عند أدنى صوت."],
    photo: ["Mauremys leprosa 01.JPG", "Wilfreddehelm", "CC BY-SA 3.0"],
  },
  {
    id: "tarente", nom: ["Tarente (gecko)", "Moorish gecko", "الوزغ"], scientifique: "Tarentola mauritanica", signalements: "Tarentola mauritanica",
    groupe: "Reptile", milieu: "Forêts et campagnes", situation: "Présent", statut: "LC", wikidata: "Q901720",
    zone: ["Murs des maisons", "House walls", "جدران البيوت"],
    texte: ["Elle marche au plafond et mange les moustiques.", "It walks on ceilings and eats mosquitoes.", "يمشي على السقف ويأكل البعوض."],
    photo: ["Moorish Gecko (Tarentola mauritanica)(found by Jean NICOLAS) (34844955103).jpg", "Bernard DUPONT from FRANCE", "CC BY-SA 2.0"],
  },
  {
    id: "salamandre-d-algerie", nom: ["Salamandre d'Algérie", "North African fire salamander", "السلمندر الجزائري"], scientifique: "Salamandra algira", signalements: "Salamandra algira",
    groupe: "Amphibien", milieu: "Forêts et campagnes", situation: "Présent", statut: "VU", wikidata: "Q2148527",
    zone: ["Kabylie", "Kabylia", "القبائل"],
    texte: ["Noire et jaune, elle ne vit qu'au nord du Maghreb.", "Black and yellow, it lives only in the north of the Maghreb.", "سوداء وصفراء، لا تعيش إلا في شمال المغرب الكبير."],
    photo: ["Salamandra algira atlantica (10.3897-zookeys.893.46649) Figure 2.jpg", "[Photograph by Daniel Escoriza] Hernandez A, Escoriza D (2019) A new subspecies of African", "CC BY 4.0"],
  },
  {
    id: "grenouille-verte", nom: ["Grenouille verte", "Sahara frog", "الضفدع الأخضر"], scientifique: "Pelophylax saharicus", signalements: "Pelophylax saharicus",
    groupe: "Amphibien", milieu: "Lacs et oueds", situation: "Présent", statut: "LC", wikidata: "Q774597",
    zone: ["Oueds et oasis", "Rivers and oases", "الأودية والواحات"],
    texte: ["Elle vit même dans les oasis du Sahara.", "It even lives in Saharan oases.", "يعيش حتى في واحات الصحراء."],
    photo: ["Grenouille du Sahara -Pelophylax saharicus- Rana saharica. (Djebel El Haouaria Z.I.C.O).jpg", "El Golli Mohamed", "CC BY-SA 4.0"],
  },
  {
    id: "scorpion-jaune", nom: ["Scorpion jaune", "Fat-tailed scorpion", "العقرب الأصفر"], scientifique: "Androctonus australis", signalements: "Androctonus australis",
    groupe: "Invertébré", milieu: "Sahara", situation: "Présent", statut: null, wikidata: "Q136953",
    zone: ["Hauts Plateaux, Sahara", "High Plateaus, Sahara", "الهضاب العليا والصحراء"],
    texte: ["Parmi les plus dangereux du monde. En cas de piqûre : urgences.", "Among the most dangerous in the world. If stung, go to the emergency room.", "من أخطر العقارب في العالم. عند اللسع: إلى الاستعجالات فورًا."],
    photo: ["Androctonus australis 02.JPG", "HTO", "Public domain"],
  },
  {
    id: "fourmi-argentee", nom: ["Fourmi argentée", "Saharan silver ant", "النملة الفضية"], scientifique: "Cataglyphis bombycina", signalements: "Cataglyphis bombycina",
    groupe: "Invertébré", milieu: "Sahara", situation: "Présent", statut: null, wikidata: "Q2941588",
    zone: ["Sahara", "Sahara", "الصحراء"],
    texte: ["Elle sort aux heures les plus chaudes, quand personne n'ose.", "It goes out in the hottest hours, when no one else dares.", "تخرج في أشد ساعات الحر حين لا يجرؤ غيرها."],
    photo: ["Saharan Silver Ants Erg Chebbi 2011.jpg", "Bjørn Christian Tørrissen", "CC BY-SA 3.0"],
  },
  {
    id: "tortue-caouanne", nom: ["Tortue caouanne", "Loggerhead turtle", "السلحفاة كبيرة الرأس"], scientifique: "Caretta caretta", signalements: null,
    groupe: "Reptile", milieu: "Mer", situation: "Présent", statut: "VU", wikidata: "Q192095",
    zone: ["Toute la côte", "The whole coast", "الساحل كله"],
    texte: ["La tortue marine la plus courante de Méditerranée.", "The most common sea turtle in the Mediterranean.", "أكثر السلاحف البحرية انتشارًا في المتوسط."],
    photo: ["Loggerhead sea turtle.jpg", "ukanda", "CC BY 2.0"],
  },
  {
    id: "grand-dauphin", nom: ["Grand dauphin", "Bottlenose dolphin", "الدلفين الكبير"], scientifique: "Tursiops truncatus", signalements: "Tursiops truncatus",
    groupe: "Mammifère", milieu: "Mer", situation: "Présent", statut: "LC", wikidata: "Q174199",
    zone: ["Toute la côte", "The whole coast", "الساحل كله"],
    texte: ["Il vit en groupe et s'approche parfois des bateaux de pêche.", "It lives in groups and sometimes comes close to fishing boats.", "يعيش في مجموعات ويقترب أحيانًا من قوارب الصيد."],
    photo: ["Tursiops truncatus 01-cropped.jpg", "NASA", "Public domain"],
  },
  {
    id: "merou-brun", nom: ["Mérou brun", "Dusky grouper", "الهامور البني"], scientifique: "Epinephelus marginatus", signalements: "Epinephelus marginatus",
    groupe: "Poisson", milieu: "Mer", situation: "Présent", statut: "VU", wikidata: "Q192167",
    zone: ["Fonds rocheux", "Rocky seabed", "الأعماق الصخرية"],
    texte: ["Il naît femelle et devient mâle en vieillissant.", "It is born female and becomes male as it ages.", "يولد أنثى ثم يصبح ذكرًا مع التقدم في العمر."],
    photo: ["Mero (Epinephelus marginatus), Madeira, Portugal, 2019-05-31, DD 24.jpg", "Diego Delso", "CC BY-SA 4.0"],
  },
  {
    id: "hippocampe", nom: ["Hippocampe moucheté", "Long-snouted seahorse", "فرس البحر"], scientifique: "Hippocampus guttulatus", signalements: "Hippocampus guttulatus",
    groupe: "Poisson", milieu: "Mer", situation: "Présent", statut: null, wikidata: "Q1071955",
    zone: ["Herbiers côtiers", "Coastal seagrass", "الأعشاب البحرية الساحلية"],
    texte: ["Chez lui, c'est le papa qui porte les petits.", "In this species, the father carries the babies.", "الأب هو الذي يحمل الصغار."],
    photo: ["SeahorseHippocampus.jpg", "Alex Griffioen", "CC BY 2.0"],
  },
  {
    id: "corail-rouge", nom: ["Corail rouge", "Red coral", "المرجان الأحمر"], scientifique: "Corallium rubrum", signalements: "Corallium rubrum",
    groupe: "Invertébré", milieu: "Mer", situation: "Présent", statut: null, wikidata: "Q531601",
    zone: ["Côte est", "East coast", "الساحل الشرقي"],
    texte: ["C'est un animal ! Il a fait la richesse d'El Kala.", "It is an animal! It made El Kala wealthy.", "إنه حيوان! وقد صنع ثروة القالة."],
    photo: ["Corallo vivo.jpg", "Marco Busdraghi", "CC BY 2.5"],
  },
  {
    id: "cheval-barbe", nom: ["Cheval barbe", "Barb horse", "الحصان البربري"], scientifique: "Equus caballus", signalements: null,
    groupe: "Mammifère", milieu: "Auprès de l'homme", situation: "Domestique", statut: null, wikidata: "Q251505",
    zone: ["Hauts Plateaux", "High Plateaus", "الهضاب العليا"],
    texte: ["Le cheval de la fantasia.", "The horse of the fantasia.", "حصان الفانتازيا."],
    photo: ["Barb Horse tbourida Morocco.jpg", "Houssain tork", "CC BY-SA 4.0"],
  },
  {
    id: "sloughi", nom: ["Sloughi", "Sloughi", "السلوقي"], scientifique: "Canis lupus familiaris", signalements: null,
    groupe: "Mammifère", milieu: "Auprès de l'homme", situation: "Domestique", statut: null, wikidata: "Q37925",
    zone: ["Steppe", "Steppe", "السهوب"],
    texte: ["Le lévrier des nomades, très rapide.", "The nomads' greyhound, very fast.", "كلب صيد البدو، سريع جدًا."],
    photo: ["Sloughi.jpg", "Dr. Sabine Schlenkrich", "CC BY-SA 3.0"],
  },
  {
    id: "mouton-ouled-djellal", nom: ["Mouton Ouled Djellal", "Ouled Djellal sheep", "كبش أولاد جلال"], scientifique: "Ovis aries", signalements: null,
    groupe: "Mammifère", milieu: "Auprès de l'homme", situation: "Domestique", statut: null, wikidata: null,
    zone: ["Steppe", "Steppe", "السهوب"],
    texte: ["La race de mouton la plus répandue du pays.", "The most common sheep breed in the country.", "سلالة الأغنام الأكثر انتشارًا في البلاد."],
    photo: null,
  },
  {
    id: "ours-de-l-atlas", nom: ["Ours de l'Atlas", "Atlas bear", "دب الأطلس"], scientifique: "Ursus arctos crowtheri", signalements: "Ursus arctos crowtheri",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Disparu d'Algérie", statut: null, wikidata: "Q695431",
    zone: ["Autrefois : Atlas", "Formerly: Atlas", "سابقًا: الأطلس"],
    texte: ["Le seul ours d'Afrique, aujourd'hui éteint.", "Africa's only bear, now extinct.", "الدب الوحيد في إفريقيا، وقد انقرض."],
    photo: ["Ursus arctos Dessin ours brun grand.jpg", "Nicolas Maréchal / Simon-Charles Miger", "Public domain"],
  },
  {
    id: "oryx-algazelle", nom: ["Oryx algazelle", "Scimitar-horned oryx", "المها أبو حراب"], scientifique: "Oryx dammah", signalements: "Oryx dammah",
    groupe: "Mammifère", milieu: "Sahara", situation: "Disparu d'Algérie", statut: "EN", wikidata: "Q369817",
    zone: ["Autrefois : Sahara", "Formerly: Sahara", "سابقًا: الصحراء"],
    texte: ["Le dernier d'Algérie aurait été abattu au Tassili en 1987.", "The last one in Algeria is said to have been shot in the Tassili in 1987.", "يُقال إن آخر واحد في الجزائر قُتل في الطاسيلي سنة 1987."],
    photo: ["Oryx dammah 2.jpg", "Chrumps", "CC BY-SA 3.0"],
  },
  {
    id: "addax", nom: ["Addax", "Addax", "المهاة"], scientifique: "Addax nasomaculatus", signalements: "Addax nasomaculatus",
    groupe: "Mammifère", milieu: "Sahara", situation: "Disparu d'Algérie", statut: "CR", wikidata: "Q190154",
    zone: ["Autrefois : Sahara", "Formerly: Sahara", "سابقًا: الصحراء"],
    texte: ["L'antilope blanche du désert. Il en reste très peu dans le monde.", "The white desert antelope. Very few are left in the world.", "ظبي الصحراء الأبيض. لم يبق منه إلا القليل في العالم."],
    photo: ["Addax (Addax nasomaculatus) adult male and juvenile.jpg", "Charles J. Sharp", "CC BY-SA 4.0"],
  },
  {
    id: "bubale", nom: ["Bubale", "Bubal hartebeest", "البوبال"], scientifique: "Alcelaphus buselaphus buselaphus", signalements: "Alcelaphus buselaphus buselaphus",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Disparu d'Algérie", statut: "EX", wikidata: "Q1210851",
    zone: ["Autrefois : Hauts Plateaux", "Formerly: High Plateaus", "سابقًا: الهضاب العليا"],
    texte: ["Une grande antilope, éteinte partout. Le dernier d'Algérie aurait été tué vers 1950.", "A large antelope, extinct everywhere. The last one in Algeria is said to have been killed around 1950.", "ظبي كبير انقرض من العالم كله. يُقال إن آخر واحد في الجزائر قُتل حوالي 1950."],
    photo: ["Bubalhartebeest-londonzoo.jpg", "Lewis Medland", "Public domain"],
  },
  {
    id: "crocodile-du-tassili", nom: ["Crocodile du Tassili", "Tassili crocodile", "تمساح الطاسيلي"], scientifique: "Crocodylus niloticus", signalements: "Crocodylus niloticus",
    groupe: "Reptile", milieu: "Lacs et oueds", situation: "Disparu d'Algérie", statut: null, wikidata: "Q168745",
    zone: ["Autrefois : Tassili", "Formerly: Tassili", "سابقًا: الطاسيلي"],
    texte: ["Oui, des crocodiles en plein Sahara ! Signalés à Iherir jusqu'aux années 1920.", "Yes, crocodiles in the middle of the Sahara! Reported in Iherir until the 1920s.", "نعم، تماسيح في قلب الصحراء! شوهدت في إهرير حتى عشرينيات القرن الماضي."],
    photo: ["Crocodylus niloticus6.jpg", "Tim Muttoo", "CC BY-SA 2.0"],
  },
  {
    id: "leopard", nom: ["Léopard", "Leopard", "النمر"], scientifique: "Panthera pardus", signalements: "Panthera pardus",
    groupe: "Mammifère", milieu: "Forêts et campagnes", situation: "Disparu du Nord", statut: "VU", wikidata: "Q34706",
    zone: ["Autrefois : Nord", "Formerly: North", "سابقًا: الشمال"],
    texte: ["Disparu du Nord depuis au moins 50 ans. Une étude publiée en 2009 a trouvé des traces dans le Hoggar.", "Gone from the north for at least 50 years. Traces were found in the Hoggar in a study published in 2009.", "اختفى من الشمال منذ 50 سنة على الأقل. عُثر على آثار له في الهقار في دراسة نُشرت سنة 2009."],
    photo: ["Male leopard - Mara.jpg", "Sumeet Moghe", "CC BY-SA 4.0"],
  },
];
