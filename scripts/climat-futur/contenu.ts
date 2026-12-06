// Le climat de demain par wilaya (NASA NEX-GDDP-CMIP6) : textes de la fiche et contrôles avant publication, calculés
// à partir du rapport de scripts/climat-futur/calculer.py. Testé par test/climat-futur.test.ts.

import { nombre } from "../commun/publication.js";

export const CODE = "climat-futur";
export const SLUG = "climat-futur-wilayas";
export const MIGRATION = "20261218000057";

export const FICHIERS = [
  { nom: "climat-futur-wilayas", formats: ["json", "csv"], principal: "json" },
  { nom: "climat-futur-national", formats: ["json", "csv"] },
  { nom: "climat-futur-mensuel", formats: ["json", "csv"] },
  { nom: "climat-futur-modeles", formats: ["json", "csv"] },
] as const;

export const INDICATEURS = ["tmax_moyenne", "tmax_ete", "jour_le_plus_chaud", "jours_plus_35", "jours_plus_40", "pluie_annuelle", "jours_de_pluie"] as const;
type Indicateur = (typeof INDICATEURS)[number];
export interface Projection {
  valeur: number | null;
  ecart: number | null;
  ecart_pct: number | null;
  min: number | null;
  max: number | null;
}
type Horizon = "intermediaire_2050" | "intermediaire_2090" | "fort_2050" | "fort_2090";

export interface RapportClimatFutur {
  modeles: string[];
  nb_modeles: number;
  annees_par_periode: number;
  nb_fichiers: number;
  national: { reference: Record<Indicateur, number | null> } & Record<Horizon, Record<Indicateur, Projection>>;
  plus_de_jours_40_en_2090_fort: { wilaya: string; jours_plus_40_fort: number; jours_plus_40_intermediaire: number }[];
  plus_fort_rechauffement_2050_intermediaire: { wilaya: string; ecart_tmax_intermediaire_degc: number }[];
  wilayas_sans_valeur: string[];
  nb_lignes: Record<string, number>;
}

const number = (n: number, d = 0) => n.toLocaleString("en-US", { maximumFractionDigits: d });
const liste = (noms: string[]) => (noms.length < 2 ? noms.join("") : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`);
/** « +1,8 °C », « −12 % ». */
export function signe(valeur: number | null, decimales: number, unite: string): string {
  if (valeur == null) return "—";
  const arrondi = Number(valeur.toFixed(decimales));
  return `${arrondi > 0 ? "+" : arrondi < 0 ? "−" : ""}${nombre(Math.abs(arrondi), decimales)} ${unite}`;
}
const fourchette = (p: Projection, d: number, unite: string) =>
  p.min != null && p.max != null ? ` (elle atteindrait de ${nombre(p.min, d)} à ${nombre(p.max, d)} ${unite} selon les modèles)` : "";

export function champs(r: RapportClimatFutur) {
  const n = r.national;
  const ref = n.reference;
  const i50 = n.intermediaire_2050;
  const f90 = n.fort_2090;
  const i90 = n.intermediaire_2090;
  const chaudes = liste(r.plus_de_jours_40_en_2090_fort.slice(0, 3).map((w) => `${w.wilaya} (${nombre(w.jours_plus_40_fort)} jours par an)`));
  const rechauffement = liste(r.plus_fort_rechauffement_2050_intermediaire.slice(0, 3).map((w) => `${w.wilaya} (${signe(w.ecart_tmax_intermediaire_degc, 1, "°C")})`));
  const modeles = r.modeles.join(", ");
  const readme = `## Le climat de demain, wilaya par wilaya

Que deviendraient les températures et la pluie dans chaque wilaya au milieu et à la fin du siècle ? Ces projections viennent de **${r.nb_modeles} modèles climatiques** du programme mondial CMIP6, corrigés et affinés à 25 km par la NASA (NEX-GDDP-CMIP6), sous deux scénarios d'émissions de gaz à effet de serre :
- **intermédiaire** (SSP2-4.5) : les émissions plafonnent vers 2050 puis baissent lentement ;
- **fort** (SSP5-8.5) : les émissions continuent d'augmenter tout au long du siècle.

Sur l'ensemble de l'Algérie, la température maximale moyenne était de **${nombre(ref.tmax_moyenne ?? 0, 1)} °C** sur 1995–2014 (médiane des modèles). Elle gagnerait **${signe(i50.tmax_moyenne.ecart, 1, "°C")}** vers 2041–2060 dans le scénario intermédiaire${fourchette(i50.tmax_moyenne, 1, "°C")}, et **${signe(f90.tmax_moyenne.ecart, 1, "°C")}** vers 2081–2100 dans le scénario fort (${signe(i90.tmax_moyenne.ecart, 1, "°C")} dans le scénario intermédiaire).
Le nombre de jours à 40 °C ou plus, en moyenne sur le pays, passerait de ${nombre(ref.jours_plus_40 ?? 0)} par an à ${nombre(i50.jours_plus_40.valeur ?? 0)} vers 2050 (scénario intermédiaire) et à ${nombre(f90.jours_plus_40.valeur ?? 0)} vers 2090 (scénario fort).
Les wilayas qui auraient le plus de jours à 40 °C ou plus en 2081–2100 dans le scénario fort : ${chaudes}. Les plus forts réchauffements vers 2050 (scénario intermédiaire) : ${rechauffement}.
Pluie annuelle sur le pays : ${signe(i50.pluie_annuelle.ecart_pct, 0, "%")} vers 2050 (scénario intermédiaire), ${signe(f90.pluie_annuelle.ecart_pct, 0, "%")} vers 2090 (scénario fort), avec un fort désaccord entre modèles.

### Fichiers
- \`climat-futur-wilayas\` (principal) : une ligne par wilaya et par période (\`annee\` 2005 = référence 1995–2014, 2050 = 2041–2060, 2090 = 2081–2100), avec pour chaque scénario la température maximale moyenne, celle de l'été (juin à août), le jour le plus chaud de l'année, les jours à 35 °C et à 40 °C ou plus, la pluie annuelle, les jours de pluie (1 mm ou plus), et les écarts à la référence (°C, %). Les colonnes portent le nom du scénario (\`…_intermediaire\`, \`…_fort\`) ; sur les lignes de référence, les deux scénarios ont les mêmes valeurs.
- \`climat-futur-national\` : les mêmes indicateurs pour l'ensemble de l'Algérie, en format long (une série par indicateur et par scénario).
- \`climat-futur-mensuel\` : température maximale moyenne et pluie de chaque mois, sur le pays, pour la référence et chaque scénario.
- \`climat-futur-modeles\` : les chiffres nationaux de chaque modèle, pour voir l'écart entre eux.

### Méthode
Pour chaque modèle (${modeles}), les fichiers quotidiens NEX-GDDP-CMIP6 de température maximale (\`tasmax\`) et de précipitations (\`pr\`) sont lus sur ${r.annees_par_periode} années réparties dans chaque période de 20 ans (${nombre(r.nb_fichiers)} fichiers en tout). Chaque cellule de 0,25° (≈ 25 km) est rangée dans la wilaya où elle tombe, au prorata de sa surface. Les indicateurs sont moyennés sur les années lues de chaque période ; le chiffre publié est la **médiane des modèles**, et chaque écart est calculé modèle par modèle (période future moins la référence du même modèle) avant d'en prendre la médiane. Contours des wilayas : donnée \`divisions-administratives\` de data-dz (Données : GeoAlgeria par Yasser's studio, https://geoalgeria.com, ODbL 1.0).

### À savoir
- Ce sont des **projections**, pas des prévisions : elles disent ce qui arriverait si les émissions suivaient chaque scénario. Personne ne sait lequel se réalisera.
- La référence 1995–2014 est **simulée par les modèles** (corrigés pour coller aux observations), pas mesurée par des stations : pour le climat observé, voir la donnée « Températures et chaleur par wilaya » (NASA POWER).
- Chaque période est résumée par ${r.annees_par_periode} années sur 20 : les moyennes sont fiables, les extrêmes d'une wilaya un peu moins.
- Les **températures** vont toutes dans le même sens d'un modèle à l'autre ; la **pluie**, non : selon le modèle, elle baisse ou monte, surtout dans le Sud où elle est rare. Prendre les chiffres de pluie comme une tendance incertaine, et regarder \`climat-futur-modeles\`.
- Mailles d'environ 25 km : les petites wilayas du Nord n'en couvrent que quelques-unes, et le relief (Kabylie, Aurès) est lissé.

### Sources et licences
- Thrasher, B. et al. (2022). *NASA Global Daily Downscaled Projections, CMIP6* (NEX-GDDP-CMIP6), Scientific Data 9, 262. https://www.nccs.nasa.gov/services/data-collections/land-based-products/nex-gddp-cmip6 — données sous CC BY-SA 4.0, donc cette donnée aussi.
- Modèles CMIP6 : ${modeles} (World Climate Research Programme).
- Contours des wilayas : GeoAlgeria (Yasser's studio), ODbL 1.0.
`;
  return {
    titre: {
      fr: "Le climat de demain dans chaque wilaya",
      en: "Tomorrow's climate in every wilaya",
      ar: "مناخ الغد في كل ولاية",
    },
    description: {
      fr: `Projections de température et de pluie pour les 69 wilayas vers 2050 et 2100, selon ${r.nb_modeles} modèles climatiques (NASA NEX-GDDP-CMIP6) et deux scénarios d'émissions : jours à 40 °C, jour le plus chaud, pluie annuelle. Vers 2081–2100, scénario fort : ${signe(f90.tmax_moyenne.ecart, 1, "°C")} sur la température maximale moyenne du pays.`,
      en: `Temperature and rainfall projections for the 69 wilayas around 2050 and 2100, from ${r.nb_modeles} climate models (NASA NEX-GDDP-CMIP6) and two emission scenarios: days at 40 °C, hottest day, annual rainfall. By 2081–2100 under the high scenario: ${(f90.tmax_moyenne.ecart ?? 0) >= 0 ? "+" : ""}${number(f90.tmax_moyenne.ecart ?? 0, 1)} °C on the country's average maximum temperature.`,
      ar: `إسقاطات الحرارة والأمطار للولايات الـ69 في حدود 2050 و2100، حسب ${r.nb_modeles} نماذج مناخية (NASA NEX-GDDP-CMIP6) وسيناريوهين للانبعاثات: أيام 40 درجة، أشد الأيام حرًّا، الأمطار السنوية.`,
    },
    readme,
    categorie_slug: "environnement",
    source_slug: "nasa-nex-gddp",
    licence_code: "CC-BY-SA-4.0",
    licence_details:
      "Projections © NASA NEX-GDDP-CMIP6 (modèles CMIP6 du WCRP), CC BY-SA 4.0, adaptées (moyennes par wilaya) ; contours des wilayas © GeoAlgeria (Yasser's studio), ODbL 1.0.",
    url_source: "https://www.nccs.nasa.gov/services/data-collections/land-based-products/nex-gddp-cmip6",
    mots_cles: ["climat", "changement climatique", "projections", "CMIP6", "température", "canicule", "pluie", "scénarios", "2050", "2100"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_indicateurs: INDICATEURS.length + 2,
      premiere_annee_observee: 1995,
      derniere_annee_observee: 2014,
      derniere_annee_projetee: 2100,
      nb_modeles: r.nb_modeles,
      modeles: r.modeles,
      scenarios: ["SSP2-4.5", "SSP5-8.5"],
      annees_par_periode: r.annees_par_periode,
      methode: "Médiane de modèles CMIP6 NEX-GDDP (0,25°) moyennés dans les wilayas ; référence 1995–2014 simulée, périodes 2041–2060 et 2081–2100.",
    },
  };
}

export const resume = (r: RapportClimatFutur) =>
  `${r.nb_modeles} modèles, 69 wilayas : ${signe(r.national.intermediaire_2050.tmax_moyenne.ecart, 1, "°C")} vers 2050 (intermédiaire), ${signe(r.national.fort_2090.tmax_moyenne.ecart, 1, "°C")} vers 2090 (fort)`;

export function controler(r: RapportClimatFutur) {
  if (r.nb_lignes["climat-futur-wilayas"] !== 69 * 3) throw new Error(`Lignes par wilaya inattendues : ${r.nb_lignes["climat-futur-wilayas"]}.`);
  if (r.wilayas_sans_valeur.length) throw new Error(`Wilayas sans valeur : ${r.wilayas_sans_valeur.join(", ")}.`);
  if (r.nb_modeles < 4) throw new Error(`Trop peu de modèles : ${r.nb_modeles}.`);
  const ref = r.national.reference.tmax_moyenne ?? 0;
  if (ref < 25 || ref > 35) throw new Error(`Température maximale moyenne de référence invraisemblable : ${ref} °C.`);
  const n = r.national;
  for (const horizon of ["intermediaire_2050", "intermediaire_2090", "fort_2050", "fort_2090"] as const) {
    const ecart = n[horizon].tmax_moyenne.ecart ?? -1;
    if (ecart <= 0 || ecart > 9) throw new Error(`Réchauffement invraisemblable (${horizon}) : ${ecart} °C.`);
  }
  if ((n.fort_2090.tmax_moyenne.ecart ?? 0) < (n.fort_2050.tmax_moyenne.ecart ?? 0)) throw new Error("Le scénario fort se réchauffe moins en 2090 qu'en 2050.");
}
