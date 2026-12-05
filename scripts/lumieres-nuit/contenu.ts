// Textes de la donnée « Lumières de la nuit par wilaya » à partir de rapport.json (fonction pure, testée dans
// test/lumieres-nuit.test.ts).

export interface RapportNuit {
  annees: number[];
  nb_wilayas: number;
  tuiles: string[];
  lumiere_nationale: Record<string, number>;
  evolution_pct: number;
  premiere_wilaya: string;
  plus_forte_progression: { wilaya: string; indice: number }[];
  nb_lignes_wilayas: number;
  nb_lignes_nationales: number;
}

export const SLUG = "lumieres-nuit-wilayas";
export const FICHIERS = ["lumieres-nuit-wilayas", "lumieres-nuit-nationales"] as const;

const nombre = (n: number, decimales = 0) => n.toLocaleString("fr-FR", { maximumFractionDigits: decimales }).replace(/ /g, " ");
/** « de Sétif », « d'Alger » : élision devant une voyelle. */
export const deWilaya = (nom: string) => (/^[aeiouyàâéèêîïôûAEIOUYÀÂÉÈÊÎÏÔÛ]/.test(nom) ? `d'${nom}` : `de ${nom}`);
/** « +23,5 % » ou « −4 % ». */
export const variation = (pct: number) => `${pct >= 0 ? "+" : "−"}${nombre(Math.abs(pct), 1)} %`;

export function champsNuit(r: RapportNuit) {
  const premiere = r.annees[0];
  const derniere = r.annees.at(-1)!;
  const hausse = r.plus_forte_progression.slice(0, 3);
  const hausseTexte = hausse.map((l) => `${l.wilaya} (${variation(l.indice - 100)})`).join(", ");
  return {
    titre: {
      fr: `Lumières de la nuit par wilaya (${premiere}–${derniere})`,
      en: `Night lights by wilaya (${premiere}–${derniere})`,
      ar: `أضواء الليل حسب الولاية (${premiere}–${derniere})`,
    },
    description: {
      fr: `Lumière émise la nuit par chacune des 69 wilayas, chaque année de ${premiere} à ${derniere}, mesurée par le satellite VIIRS (NASA Black Marble). C'est un bon reflet de l'urbanisation, des équipements et de l'activité. Entre ${premiere} et ${derniere}, la lumière des zones peuplées de l'Algérie a évolué de ${variation(r.evolution_pct)}. Plus fortes progressions : ${hausseTexte}.`,
      en: `Light emitted at night by each of the 69 wilayas, every year from ${premiere} to ${derniere}, measured by the VIIRS satellite instrument (NASA Black Marble). It reflects urbanisation, infrastructure and activity. Between ${premiere} and ${derniere}, light from Algeria's populated areas changed by ${r.evolution_pct >= 0 ? "+" : ""}${r.evolution_pct.toLocaleString("en-US", { maximumFractionDigits: 1 })}%.`,
      ar: `الضوء المنبعث ليلا من كل ولاية من الولايات الـ69، كل سنة من ${premiere} إلى ${derniere}، مقيسا بالقمر الصناعي VIIRS (NASA Black Marble). يعكس التوسع العمراني والتجهيزات والنشاط.`,
    },
    readme: [
      `## Lumières de la nuit par wilaya (${premiere}–${derniere})`,
      "",
      "Lumière nocturne de chacune des 69 wilayas, d'après les composites annuels NASA Black Marble (VNP46A4) de l'instrument VIIRS, corrigés de la lune, des nuages, de la neige et de la lumière parasite.",
      "",
      "| Année | Lumière des zones peuplées (nW/cm²/sr × km²) |",
      "|---|---|",
      ...r.annees.map((a) => `| ${a} | ${nombre(r.lumiere_nationale[String(a)])} |`),
      "",
      `Évolution ${premiere}–${derniere} : ${variation(r.evolution_pct)}. Wilaya la plus lumineuse en ${derniere} : ${r.premiere_wilaya}. Plus fortes progressions : ${hausseTexte}.`,
      "",
      "### Fichiers",
      `- \`lumieres-nuit-wilayas\` (principal) : une ligne par wilaya et par année : \`lumiere_zones_peuplees\` (somme de la radiance × surface), \`indice_${premiere}_100\`, \`part_lumiere_nationale_pct\`, \`surface_eclairee_km2\` et \`part_eclairee_pct\` (radiance d'au moins 1 nW/cm²/sr), \`lumiere_par_1000_habitants\` (à partir de 2015, avec la donnée « Population par wilaya »), \`lumiere_zones_sans_habitants\`, \`part_surface_mesuree_pct\`. Carte des wilayas colorée, avec un sélecteur d'année.`,
      "- `lumieres-nuit-nationales` : totaux nationaux en format long (courbe avec sélecteur d'indicateur).",
      "",
      "### À savoir",
      "- La lumière de la nuit est un indicateur indirect : elle suit l'urbanisation, l'éclairage public et l'activité, mais ce n'est ni une mesure de la richesse ni une statistique officielle.",
      "- Les torchères de gaz et les sites pétroliers brillent beaucoup. Leur lumière est comptée à part (`lumiere_zones_sans_habitants`) quand elle se trouve loin de toute zone peuplée (grille de population GHS-POP 2020). La séparation est approximative : une torchère proche d'une base de vie reste dans les zones peuplées.",
      "- Unité : nW/cm²/sr (nanowatts par centimètre carré et par stéradian), multipliée par la surface en km². Pour comparer, mieux vaut regarder l'évolution (indice) et la part nationale que la valeur brute.",
      "- Le satellite passe vers 1 h 30 du matin : les lumières éteintes plus tôt ne sont pas vues.",
      "",
      "### Méthode",
      `Le robot télécharge les tuiles de 10° × 10° qui couvrent l'Algérie (${r.tuiles.join(", ")}), garde la couche « AllAngle_Composite_Snow_Free » (15 secondes d'arc ≈ 460 m), écarte les cellules sans donnée et additionne, dans les contours des wilayas, la radiance de chaque cellule multipliée par sa surface.`,
      "",
      "### Sources et licences",
      "- Román, M.O. et al. (2018), NASA's Black Marble nighttime lights product suite, Remote Sensing of Environment 210, 113–143. Produit VNP46A4, collection 2, LAADS DAAC, https://doi.org/10.5067/VIIRS/VNP46A4.002 — données de la NASA, sans restriction d'utilisation.",
      "- Grille de population : GHS-POP R2023A 2020 (Commission européenne, JRC), CC BY 4.0. Contours des wilayas : GeoAlgeria (ODbL), via data-dz.",
      "",
      "Source : NASA Black Marble (VNP46A4). Calcul par wilaya par data-dz, licence CC BY 4.0.",
    ].join("\n"),
    categorie_slug: "environnement",
    source_slug: "nasa-black-marble",
    licence_code: "CC-BY-4.0",
    licence_details:
      "Données NASA Black Marble VNP46A4 (domaine public de la NASA) ; masque de population GHS-POP 2020 (JRC, CC BY 4.0) ; contours GeoAlgeria (ODbL). Calcul par wilaya publié par data-dz sous CC BY 4.0 : citer la NASA (Román et al., 2018) et data-dz.",
    url_source: "https://blackmarble.gsfc.nasa.gov/",
    mots_cles: ["lumières de la nuit", "éclairage", "urbanisation", "satellite", "VIIRS", "NASA", "Black Marble", "wilayas", "أضواء الليل", "night lights"],
    frequence_maj: "annuelle",
    infos_source: {
      nb_indicateurs: 6,
      premiere_annee_observee: premiere,
      derniere_annee_observee: derniere,
      produit: "VNP46A4 collection 2 (AllAngle_Composite_Snow_Free)",
      tuiles: r.tuiles,
      evolution_pct: r.evolution_pct,
      methode: "Somme de la radiance × surface des cellules VIIRS dans les contours des 69 wilayas ; zones sans habitants séparées avec GHS-POP 2020.",
    },
  };
}
