// Ce que data-dz ajoute au relevé de Wikipédia : corrections vérifiées, notes en trois langues, pays à confirmer.
import type { Categorie } from "./releve.js";

/** Français, anglais, arabe. */
export type Textes = readonly [string, string, string];

/** Date de la dernière relecture complète, affichée sur le site. */
export const VERIFIE_LE = "2026-12-31";

/** Règles plus récentes que la page Wikipédia : date d'effet et source lue (presse qui cite le texte officiel). */
export const CORRECTIONS: Readonly<Record<string, { acces: Categorie; jours: number | null; depuis: string; source: string }>> = {
  TG: { acces: "libre", jours: 30, depuis: "2026-05-18", source: "https://visasnews.com/le-togo-supprime-le-visa-pour-les-voyageurs-africains/" },
  KE: { acces: "libre", jours: 60, depuis: "2025-07-14", source: "https://www.algerie360.com/passeport-algerien-pays-sans-visa-evisa/" },
  CV: { acces: "visa", jours: null, depuis: "2026-01-01", source: "https://www.algerie360.com/ce-pays-met-fin-au-visa-a-larrivee-pour-les-algeriens/" },
  MA: { acces: "restreint", jours: null, depuis: "2026-09-16", source: "https://observalgerie.com/2026/10/04/voyage/algeriens-interdits-dentree-au-maroc-ce-que-rapporte-la-presse-marocaine/" },
};

/** Noms écrits à la main quand `Intl.DisplayNames` ne convient pas. */
export const NOMS: Readonly<Record<string, Textes>> = {
  PS: ["Palestine", "Palestine", "فلسطين"],
  EH: ["Sahara occidental", "Western Sahara", "الصحراء الغربية"],
  CD: ["République démocratique du Congo", "Democratic Republic of the Congo", "جمهورية الكونغو الديمقراطية"],
  CG: ["Congo (Brazzaville)", "Congo (Brazzaville)", "الكونغو (برازافيل)"],
  HK: ["Hong Kong", "Hong Kong", "هونغ كونغ"],
  MO: ["Macao", "Macao", "ماكاو"],
  MM: ["Birmanie (Myanmar)", "Myanmar (Burma)", "ميانمار (بورما)"],
  VA: ["Vatican", "Vatican City", "الفاتيكان"],
  TR: ["Turquie", "Türkiye", "تركيا"],
};

/** Les sources consultées ne disent pas la même chose : la fiche le signale. */
export const A_CONFIRMER: ReadonlySet<string> = new Set(["BH", "BO", "DJ", "FJ", "GE", "IR", "LB", "LS", "MH", "SL", "SO", "SY", "ZA"]);

const EN_LIGNE: Textes = ["La demande de visa peut se faire en ligne.", "The visa application can be made online.", "يمكن تقديم طلب التأشيرة عبر الإنترنت."];

/** Conditions utiles, en une phrase simple. Un visa ou une carte de séjour d'un autre pays change souvent la règle. */
export const NOTES: Readonly<Record<string, Textes>> = {
  AL: ["Sans visa avec un visa Schengen, britannique ou américain à entrées multiples déjà utilisé, ou une carte de séjour de ces pays.", "No visa needed with a multiple-entry Schengen, UK or US visa already used once, or a residence permit from these countries.", "بدون تأشيرة لمن يحمل تأشيرة شنغن أو بريطانية أو أمريكية متعددة الدخول سبق استعمالها، أو بطاقة إقامة في هذه البلدان."],
  AO: ["Trois entrées par an au maximum, 30 jours chacune.", "Three entries a year at most, 30 days each.", "ثلاث مرات دخول في السنة على الأكثر، 30 يومًا في كل مرة."],
  AG: ["Visa à l'arrivée possible avec un visa ou une carte de séjour Schengen, canadien, britannique ou américain.", "Visa on arrival possible with a Schengen, Canadian, UK or US visa or residence permit.", "التأشيرة عند الوصول ممكنة لمن يحمل تأشيرة أو إقامة شنغن أو كندا أو بريطانيا أو الولايات المتحدة."],
  AM: ["Règles plus simples avec une carte de séjour de l'Union européenne, des États-Unis ou d'un pays du Golfe.", "Easier rules with a residence permit from the European Union, the United States or a Gulf country.", "إجراءات أسهل لمن يحمل بطاقة إقامة في الاتحاد الأوروبي أو الولايات المتحدة أو إحدى دول الخليج."],
  AU: EN_LIGNE,
  AZ: ["Visa à l'arrivée possible avec une carte de séjour d'un pays du Golfe.", "Visa on arrival possible with a residence permit from a Gulf country.", "التأشيرة عند الوصول ممكنة لمن يحمل بطاقة إقامة في إحدى دول الخليج."],
  BT: ["Une taxe de séjour s'ajoute au prix du visa.", "A daily tourist fee is added to the price of the visa.", "تُضاف رسوم إقامة سياحية إلى ثمن التأشيرة."],
  CA: ["Sans visa pour les titulaires de la carte verte américaine.", "No visa needed for US green card holders.", "بدون تأشيرة لحاملي البطاقة الخضراء الأمريكية."],
  CV: ["Plus de visa à l'arrivée depuis le 1er janvier 2026. Dispense avec une carte de séjour d'un pays de l'Union européenne.", "No more visa on arrival since 1 January 2026. Not needed with a residence permit from a European Union country.", "أُلغيت التأشيرة عند الوصول منذ 1 جانفي 2026. يُعفى من يحمل بطاقة إقامة في بلد من الاتحاد الأوروبي."],
  CG: ["Le pays a annoncé la fin du visa pour les Africains à partir du 1er janvier 2027. Les règles pratiques ne sont pas encore publiées.", "The country has announced the end of visas for Africans from 1 January 2027. The practical rules have not been published yet.", "أعلن البلد إلغاء التأشيرة للأفارقة ابتداءً من 1 جانفي 2027. لم تُنشر القواعد العملية بعد."],
  TD: ["Le pays a annoncé la fin du visa pour les Africains à partir du 1er janvier 2027. Les règles pratiques ne sont pas encore publiées.", "The country has announced the end of visas for Africans from 1 January 2027. The practical rules have not been published yet.", "أعلن البلد إلغاء التأشيرة للأفارقة ابتداءً من 1 جانفي 2027. لم تُنشر القواعد العملية بعد."],
  CR: ["Sans visa 30 jours avec un visa Schengen, canadien ou américain à entrées multiples.", "No visa needed for 30 days with a multiple-entry Schengen, Canadian or US visa.", "بدون تأشيرة لمدة 30 يومًا لمن يحمل تأشيرة شنغن أو كندية أو أمريكية متعددة الدخول."],
  DO: ["Sans visa avec un visa Schengen à entrées multiples.", "No visa needed with a multiple-entry Schengen visa.", "بدون تأشيرة لمن يحمل تأشيرة شنغن متعددة الدخول."],
  EG: ["Sans visa pour les moins de 14 ans.", "No visa needed for children under 14.", "بدون تأشيرة لمن هم دون 14 سنة."],
  GA: ["Avec le visa en ligne, l'arrivée se fait par l'aéroport de Libreville.", "With the e-visa, arrival must be through Libreville airport.", "بالتأشيرة الإلكترونية، يكون الوصول عبر مطار ليبرفيل."],
  GT: ["Sans visa avec une carte de séjour Schengen, britannique, américaine, canadienne, australienne ou d'un pays du Golfe.", "No visa needed with a residence permit from Schengen, the UK, the US, Canada, Australia or a Gulf country.", "بدون تأشيرة لمن يحمل بطاقة إقامة في شنغن أو بريطانيا أو الولايات المتحدة أو كندا أو أستراليا أو إحدى دول الخليج."],
  HN: ["Sans visa avec un visa Schengen, canadien ou américain valable encore 6 mois.", "No visa needed with a Schengen, Canadian or US visa valid for 6 more months.", "بدون تأشيرة لمن يحمل تأشيرة شنغن أو كندية أو أمريكية صالحة لستة أشهر أخرى."],
  JP: ["Demande en ligne possible pour les Algériens qui vivent dans certains pays.", "Online application possible for Algerians living in certain countries.", "الطلب عبر الإنترنت ممكن للجزائريين المقيمين في بعض البلدان."],
  JO: ["Visa gratuit.", "The visa is free of charge.", "التأشيرة مجانية."],
  KE: ["Ni visa, ni autorisation en ligne depuis juillet 2025.", "Neither a visa nor an online authorisation since July 2025.", "لا تأشيرة ولا تصريح إلكتروني منذ جويلية 2025."],
  KR: ["L'île de Jeju se visite sans visa pendant 30 jours.", "Jeju Island can be visited without a visa for 30 days.", "يمكن زيارة جزيرة جيجو بدون تأشيرة لمدة 30 يومًا."],
  KW: ["Visa en ligne possible avec une carte de séjour d'un pays du Golfe.", "E-visa possible with a residence permit from a Gulf country.", "التأشيرة الإلكترونية ممكنة لمن يحمل بطاقة إقامة في إحدى دول الخليج."],
  LB: ["Sous conditions : réservation d'hôtel ou adresse sur place, billet retour et 2 000 dollars en espèces.", "Conditions apply: hotel booking or local address, return ticket and 2,000 US dollars in cash.", "بشروط: حجز فندق أو عنوان في البلد، وتذكرة عودة، و2000 دولار نقدًا."],
  MY: ["Une carte d'arrivée est à remplir en ligne dans les 3 jours avant le voyage.", "A digital arrival card must be filled in online within the 3 days before arrival.", "يجب ملء بطاقة وصول رقمية عبر الإنترنت خلال الأيام الثلاثة التي تسبق الوصول."],
  MV: ["Visa gratuit. Une déclaration est à remplir en ligne dans les 4 jours avant l'arrivée.", "The visa is free. A declaration must be filled in online within the 4 days before arrival.", "التأشيرة مجانية. يجب ملء تصريح عبر الإنترنت خلال الأيام الأربعة التي تسبق الوصول."],
  MA: ["Aucun visa n'est demandé officiellement, mais depuis le 16 septembre 2026 les Algériens qui n'habitent pas au Maroc sont refusés à l'embarquement. Aucun texte officiel n'a été publié.", "No visa is officially required, but since 16 September 2026 Algerians who do not live in Morocco have been refused boarding. No official text has been published.", "لا تُطلب تأشيرة رسميًا، لكن منذ 16 سبتمبر 2026 يُمنع الجزائريون غير المقيمين في المغرب من الصعود إلى الطائرة. لم يُنشر أي نص رسمي."],
  MD: ["Sans visa avec un visa ou une carte de séjour de l'Union européenne, du Canada, du Royaume-Uni ou des États-Unis.", "No visa needed with a visa or residence permit from the European Union, Canada, the UK or the US.", "بدون تأشيرة لمن يحمل تأشيرة أو بطاقة إقامة في الاتحاد الأوروبي أو كندا أو بريطانيا أو الولايات المتحدة."],
  MK: ["Sans visa 15 jours avec un visa Schengen, britannique, canadien ou américain à entrées multiples.", "No visa needed for 15 days with a multiple-entry Schengen, UK, Canadian or US visa.", "بدون تأشيرة لمدة 15 يومًا لمن يحمل تأشيرة شنغن أو بريطانية أو كندية أو أمريكية متعددة الدخول."],
  MX: ["Sans visa avec un visa ou une carte de séjour Schengen, britannique, canadien, japonais ou américain.", "No visa needed with a Schengen, UK, Canadian, Japanese or US visa or residence permit.", "بدون تأشيرة لمن يحمل تأشيرة أو إقامة شنغن أو بريطانيا أو كندا أو اليابان أو الولايات المتحدة."],
  OM: ["Sans visa, sous conditions, avec un visa ou une carte de séjour Schengen, britannique, canadien, australien, japonais ou américain.", "No visa needed, under conditions, with a Schengen, UK, Canadian, Australian, Japanese or US visa or residence permit.", "بدون تأشيرة، بشروط، لمن يحمل تأشيرة أو إقامة شنغن أو بريطانيا أو كندا أو أستراليا أو اليابان أو الولايات المتحدة."],
  PA: ["Sans visa avec un visa à entrées multiples européen, britannique, canadien, australien, japonais ou américain valable encore 6 mois.", "No visa needed with a multiple-entry European, UK, Canadian, Australian, Japanese or US visa valid for 6 more months.", "بدون تأشيرة لمن يحمل تأشيرة أوروبية أو بريطانية أو كندية أو أسترالية أو يابانية أو أمريكية متعددة الدخول وصالحة لستة أشهر أخرى."],
  PS: ["La Palestine ne demande pas de visa, mais elle ne contrôle pas ses frontières : en pratique, on n'y entre pas librement.", "Palestine does not ask for a visa, but it does not control its borders: in practice, entry is not free.", "فلسطين لا تطلب تأشيرة، لكنها لا تتحكم في حدودها: عمليًا، الدخول إليها ليس حرًا."],
  PH: ["Visa en ligne possible pour les Algériens qui vivent aux Émirats arabes unis.", "E-visa possible for Algerians living in the United Arab Emirates.", "التأشيرة الإلكترونية ممكنة للجزائريين المقيمين في الإمارات العربية المتحدة."],
  SA: ["Visa de tourisme à l'arrivée avec un visa Schengen, britannique ou américain déjà utilisé. Le hadj et la omra ont leurs propres visas.", "Tourist visa on arrival with a Schengen, UK or US visa already used. Hajj and Umrah have their own visas.", "تأشيرة سياحية عند الوصول لمن يحمل تأشيرة شنغن أو بريطانية أو أمريكية سبق استعمالها. للحج والعمرة تأشيرات خاصة."],
  SC: ["Pas de visa, mais une autorisation à demander en ligne avant le départ.", "No visa, but an authorisation to request online before departure.", "بدون تأشيرة، لكن يجب طلب تصريح عبر الإنترنت قبل السفر."],
  RS: ["Sans visa 90 jours avec un visa ou une carte de séjour de l'Union européenne ou des États-Unis.", "No visa needed for 90 days with a visa or residence permit from the European Union or the US.", "بدون تأشيرة لمدة 90 يومًا لمن يحمل تأشيرة أو بطاقة إقامة في الاتحاد الأوروبي أو الولايات المتحدة."],
  SG: ["Demande en ligne possible, par un contact à Singapour ou une agence agréée.", "Online application possible, through a contact in Singapore or an approved agency.", "الطلب عبر الإنترنت ممكن عن طريق معارف في سنغافورة أو وكالة معتمدة."],
  TG: ["Une déclaration de voyage est à remplir en ligne au moins 24 heures avant l'arrivée.", "A travel declaration must be filled in online at least 24 hours before arrival.", "يجب ملء تصريح سفر عبر الإنترنت قبل 24 ساعة على الأقل من الوصول."],
  TR: ["Sans visa 90 jours avant 15 ans et après 50 ans. Visa en ligne de 15 à 18 ans et de 35 à 50 ans avec un visa ou une carte de séjour Schengen, britannique, irlandais ou américain. Sinon, visa au consulat.", "No visa needed for 90 days under 15 and over 50. E-visa from 15 to 18 and from 35 to 50 with a Schengen, UK, Irish or US visa or residence permit. Otherwise, a visa from the consulate.", "بدون تأشيرة لمدة 90 يومًا لمن هم دون 15 سنة وفوق 50 سنة. تأشيرة إلكترونية من 15 إلى 18 سنة ومن 35 إلى 50 سنة لمن يحمل تأشيرة أو إقامة شنغن أو بريطانيا أو إيرلندا أو الولايات المتحدة. وإلا فالتأشيرة من القنصلية."],
  AE: EN_LIGNE,
  ZA: ["Autorisation en ligne ouverte aux Algériens fin 2026, pour une arrivée par avion à Johannesburg, Le Cap ou Durban.", "Online authorisation opened to Algerians in late 2026, for arrivals by plane in Johannesburg, Cape Town or Durban.", "تصريح إلكتروني فُتح للجزائريين في نهاية 2026، للوصول جوًا إلى جوهانسبرغ أو كيب تاون أو ديربان."],
  TW: ["Visite possible seulement dans certains cas : affaires, famille, soins ou invitation officielle.", "Visits are only possible in certain cases: business, family, medical care or official invitation.", "الزيارة ممكنة في حالات معينة فقط: أعمال أو عائلة أو علاج أو دعوة رسمية."],
  XK: ["Sans visa 15 jours avec un visa Schengen à entrées multiples ou une carte de séjour Schengen.", "No visa needed for 15 days with a multiple-entry Schengen visa or a Schengen residence permit.", "بدون تأشيرة لمدة 15 يومًا لمن يحمل تأشيرة شنغن متعددة الدخول أو بطاقة إقامة في شنغن."],
  EH: ["Règles d'entrée non connues.", "Entry rules not known.", "قواعد الدخول غير معروفة."],
};
