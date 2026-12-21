// Textes de « Nappes et réserves d'eau vues par satellite (GRACE) » à partir du rapport.json du calcul Python
// (fonctions pures, testées dans test/grace.test.ts).
import { nombre } from "../commun/publication.js";

export const SLUG = "reserves-eau-grace";
export const CODE = "grace";
export const MIGRATION = "20270102000072";
export const PAGE_GRACE = "https://grace.jpl.nasa.gov/data/get-data/jpl_global_mascons/";

export const FICHIERS = [
  { nom: "reserves-eau-tendances-wilayas", formats: ["json", "csv"], principal: "json" },
  { nom: "reserves-eau-wilayas", formats: ["json", "csv"] },
  { nom: "reserves-eau-nationale", formats: ["json", "csv"] },
  { nom: "reserves-eau-mensuelle-wilayas", formats: ["json", "csv"] },
] as const;

interface WilayaTendance {
  wilaya: string;
  tendance_cm_par_an: number;
}

export interface RapportGrace {
  fichier: string;
  premier_mois: string;
  dernier_mois: string;
  nb_mois: number;
  derniere_annee_complete: number;
  surface_algerie_km2: number;
  tendance_nationale_cm_par_an: number;
  tendance_nationale_km3_par_an: number;
  variation_nationale_cm: number;
  variation_nationale_km3: number;
  baisses_les_plus_fortes: WilayaTendance[];
  hausses_les_plus_fortes: WilayaTendance[];
  nb_wilayas_en_baisse: number;
  nb_lignes: Record<string, number>;
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « 2025-06 » → « juin 2025 ». */
export const moisEnClair = (cle: string) => `${MOIS[Number(cle.slice(5, 7)) - 1]} ${cle.slice(0, 4)}`;
/** Nombre signé : « +1,2 » ou « −0,45 ». */
export const signe = (n: number, decimales = 1) => `${n >= 0 ? "+" : "−"}${nombre(Math.abs(n), decimales)}`;
/** « de juin 2025 », « d'avril 2002 ». */
export const deMois = (cle: string) => (/^[aeiouéèêâô]/i.test(moisEnClair(cle)) ? `d'${moisEnClair(cle)}` : `de ${moisEnClair(cle)}`);
const liste = (noms: string[]) => (noms.length < 2 ? noms.join("") : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`);

/** Phrase du bilan national, qui suit le sens réel de la variation (jamais de baisse annoncée d'avance). */
export function phraseBilan(r: RapportGrace): string {
  const sens = r.variation_nationale_km3 < 0 ? "a perdu" : "a gagné";
  return `Entre 2003 et ${r.derniere_annee_complete}, l'Algérie ${sens} environ **${nombre(Math.abs(r.variation_nationale_km3), 0)} km³ d'eau stockée** (${signe(r.variation_nationale_cm, 1)} cm d'eau en moyenne sur tout le pays), d'après les satellites GRACE et GRACE-FO.`;
}

export function champs(r: RapportGrace) {
  const titre = {
    fr: "Nappes et réserves d'eau vues par satellite (GRACE)",
    en: "Groundwater and water storage seen from space (GRACE)",
    ar: "المياه الجوفية ومخزون المياه من الفضاء (GRACE)",
  };
  const description = {
    fr: `Variations de l'eau stockée sous nos pieds (nappes, sols, lacs) dans les 69 wilayas, chaque mois ${deMois(r.premier_mois)} à ${moisEnClair(r.dernier_mois)}, mesurées par les satellites GRACE et GRACE-FO de la NASA : tendance par wilaya, bilan annuel en centimètres d'eau et en km³, série nationale.`,
    en: `Changes in water stored underground (aquifers, soils, lakes) in the 69 wilayas, every month from ${r.premier_mois} to ${r.dernier_mois}, measured by NASA's GRACE and GRACE-FO satellites: trend by wilaya, yearly balance in centimetres of water and km³, national series.`,
    ar: `تغيرات المياه المخزنة تحت الأرض (المياه الجوفية، التربة، البحيرات) في الولايات الـ69، كل شهر من ${r.premier_mois} إلى ${r.dernier_mois}، كما تقيسها أقمار GRACE وGRACE-FO التابعة لناسا: الاتجاه حسب الولاية، الحصيلة السنوية بالسنتيمترات من الماء وبالكيلومترات المكعبة، والسلسلة الوطنية.`,
  };
  const baisses = r.baisses_les_plus_fortes.filter((w) => w.tendance_cm_par_an < 0);
  const hausses = r.hausses_les_plus_fortes.filter((w) => w.tendance_cm_par_an > 0);
  const readme = `## Nappes et réserves d'eau vues par satellite

${phraseBilan(r)} La tendance sur toute la période est de ${signe(r.tendance_nationale_cm_par_an, 2)} cm par an, soit ${signe(r.tendance_nationale_km3_par_an, 1)} km³ par an.
${r.nb_wilayas_en_baisse} wilayas sur 69 ont une tendance à la baisse.${baisses.length ? ` Les baisses les plus marquées : ${liste(baisses.map((w) => `${w.wilaya} (${signe(w.tendance_cm_par_an, 2)} cm/an)`))}.` : ""}${hausses.length ? ` Les hausses les plus marquées : ${liste(hausses.map((w) => `${w.wilaya} (${signe(w.tendance_cm_par_an, 2)} cm/an)`))}.` : ""}

### Fichiers
- \`reserves-eau-tendances-wilayas\` (principal) : une ligne par wilaya : tendance de l'eau stockée (cm d'eau par an et km³ par an, sur ${moisEnClair(r.premier_mois)} → ${moisEnClair(r.dernier_mois)}), variation entre 2003 et ${r.derniere_annee_complete} (cm et km³), surface.
- \`reserves-eau-wilayas\` : une ligne par wilaya et par année : écart moyen à la moyenne 2004–2009 (cm), variation depuis 2003 (cm et km³), nombre de mois mesurés (années de 6 mois mesurés au moins).
- \`reserves-eau-nationale\` : chaque mois pour toute l'Algérie : écart à la moyenne 2004–2009 (cm) et variation depuis 2003 (km³).
- \`reserves-eau-mensuelle-wilayas\` : chaque mois dans chaque wilaya, écart à la moyenne 2004–2009 (cm).

### Comment lire ces chiffres
- Les satellites jumeaux GRACE (2002–2017) puis GRACE-FO (depuis 2018) mesurent de minuscules variations de la gravité terrestre. Quand de l'eau s'accumule ou disparaît sous une région, sa masse change, et la gravité aussi.
- Ce n'est **pas seulement la nappe** : c'est toute l'eau stockée (nappes, humidité des sols, lacs et barrages, neige). Dans le Sahara, où les sols sont secs et les lacs rares, les variations viennent surtout des nappes (Système aquifère du Sahara septentrional, nappe albienne) ; dans le Nord, la pluie et les barrages comptent beaucoup.
- Les valeurs sont des **écarts**, en centimètres d'eau, à la moyenne 2004–2009 : −5 cm veut dire 5 cm d'eau de moins qu'à cette époque sur toute la surface. Volume : 1 cm d'eau sur 1 000 km² = 0,01 km³ (10 millions de m³).
- **Résolution grossière (≈ 300 km)** : une petite wilaya reçoit en réalité le signal de toute sa région. Comparer de grandes zones, pas deux wilayas voisines.
- Mois absents (pannes de GRACE, et pause de juillet 2017 à mai 2018 entre les deux missions) : jamais complétés.

### À savoir
- Mesure satellite indépendante, à distinguer des relevés de niveaux de nappe de l'Agence nationale des ressources hydrauliques (ANRH).
- Le signal est corrigé du rebond du sol après les glaciations et des marées par le JPL ; il reste une incertitude de l'ordre de quelques centimètres par mois.
- Fichier du JPL utilisé : \`${r.fichier}\`.

### Source et licence
NASA JPL, GRACE et GRACE-FO, solution mascons RL06.3 (version 4, CRI), distribuée par PO.DAAC (${PAGE_GRACE}) : Watkins et al. (2015), Wiese et al. (2016). Données de la NASA, sans restriction d'usage. Contours des wilayas : donnée \`divisions-administratives\` de data-dz (GeoAlgeria, ODbL). Calcul data-dz publié sous CC BY 4.0.
`;
  return {
    titre,
    description,
    readme,
    categorie_slug: "environnement",
    source_slug: "nasa-grace",
    licence_code: "CC-BY-4.0",
    licence_details: "NASA JPL GRACE / GRACE-FO (mascons RL06.3), calcul par wilaya data-dz — CC BY 4.0",
    url_source: PAGE_GRACE,
    mots_cles: ["eau", "nappes", "eau souterraine", "GRACE", "satellite", "sécheresse", "aquifère", "albien", "NASA", "wilayas"],
    frequence_maj: "mensuelle",
    infos_source: {
      producteur: "NASA Jet Propulsion Laboratory (GRACE, GRACE-FO)",
      fichier_jpl: r.fichier,
      premier_mois: r.premier_mois,
      dernier_mois: r.dernier_mois,
      nb_mois: r.nb_mois,
      premiere_annee_observee: Number(r.premier_mois.slice(0, 4)),
      derniere_annee_observee: Number(r.dernier_mois.slice(0, 4)),
      nb_indicateurs: 2,
      tendance_nationale_km3_par_an: r.tendance_nationale_km3_par_an,
      methode: "Mascons JPL RL06.3 CRI (0,5°, résolution réelle ≈ 300 km), recopiés à 0,05° et moyennés dans chaque wilaya en pondérant par la surface ; mois absents jamais complétés.",
    },
  };
}

export const resume = (r: RapportGrace) =>
  `GRACE ${r.premier_mois} → ${r.dernier_mois} (${r.nb_mois} mois), tendance nationale ${signe(r.tendance_nationale_km3_par_an, 1)} km³/an`;

export function controler(r: RapportGrace) {
  if (r.nb_mois < 150) throw new Error(`Seulement ${r.nb_mois} mois mesurés.`);
  if (r.nb_lignes["reserves-eau-tendances-wilayas"] !== 69) throw new Error("Tendances incomplètes (69 wilayas attendues).");
  if (Math.abs(r.tendance_nationale_cm_par_an) > 5) throw new Error(`Tendance nationale invraisemblable (${r.tendance_nationale_cm_par_an} cm/an).`);
  const age = (Date.now() - Date.parse(`${r.dernier_mois}-15T00:00:00Z`)) / 86_400_000;
  if (age > 730) throw new Error(`Dernier mois trop ancien (${r.dernier_mois}) : le JPL a-t-il changé de collection ?`);
}
