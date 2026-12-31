// « Les satellites algériens » (`satellites-algeriens`) : fichier, contrôles et textes de la fiche. La liste est dans
// `satellites.ts`, l'orbite est calculée d'après les orbites publiques lues par `src/lib/satellites.ts`.
import { decrireOrbite, FIXES, SUIVIS, type Orbite } from "../../src/lib/satellites.js";
import { nombre } from "../commun/publication.js";
import { SATELLITES, type Satellite } from "./satellites.js";

export const CODE = "satellites";
export const SLUG = "satellites-algeriens";
export const MIGRATION = "20270130000100";
export const FICHIERS = [{ nom: "satellites", formats: ["json", "csv"], principal: "json" }] as const;

/** Colonnes relues par le site (`estSatellites()` de `src/lib/satellites.ts` de data-dz) : les deux changent ensemble. */
export function lignesSatellites(orbites: readonly Orbite[], satellites: readonly Satellite[] = SATELLITES) {
  const parNumero = new Map(orbites.map((o) => [o.norad, o]));
  return satellites.map((s) => {
    const lue = parNumero.get(s.norad);
    const orbite = lue ? decrireOrbite(lue) : null;
    return {
      norad: s.norad,
      nom: s.nom,
      type: s.type,
      statut: s.statut,
      date_lancement: s.lance_le,
      fin_mission: s.fin_mission,
      fusee: s.fusee[0],
      fusee_en: s.fusee[1],
      fusee_ar: s.fusee[2],
      base_lancement: s.base[0],
      base_lancement_en: s.base[1],
      base_lancement_ar: s.base[2],
      resolution_m: s.resolution_m,
      masse_kg: s.masse_kg,
      altitude_km: orbite?.altitude_km ?? null,
      altitude_min_km: orbite?.altitude_min_km ?? null,
      altitude_max_km: orbite?.altitude_max_km ?? null,
      periode_minutes: orbite?.periode_minutes ?? null,
      tours_par_jour: orbite?.tours_par_jour ?? null,
      vitesse_km_h: orbite?.vitesse_km_h ?? null,
      inclinaison_deg: orbite?.inclinaison_deg ?? null,
      orbite_relevee_le: lue?.relevee_le?.slice(0, 10) ?? null,
      mission: s.mission[0],
      mission_en: s.mission[1],
      mission_ar: s.mission[2],
    };
  });
}
export type LigneSatellite = ReturnType<typeof lignesSatellites>[number];

export function erreursListe(satellites: readonly Satellite[] = SATELLITES): string[] {
  const erreurs: string[] = [];
  const numeros = satellites.map((s) => s.norad);
  if (new Set(numeros).size !== numeros.length) erreurs.push("numéro en double");
  // Un satellite dont la mission n'est pas finie doit avoir une position sur le globe, et chaque orbite sa fiche.
  const positions = new Set<number>([...SUIVIS, ...Object.keys(FIXES).map(Number)]);
  for (const s of satellites) if (s.statut !== "Mission terminée" && !positions.has(s.norad)) erreurs.push(`${s.nom} : sans orbite dans src/lib/satellites.ts`);
  for (const norad of positions) if (!numeros.includes(norad)) erreurs.push(`${norad} : orbite sans fiche`);
  for (const s of satellites) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.lance_le)) erreurs.push(`${s.nom} : date de lancement`);
    if ([...s.mission, ...s.base, ...s.fusee].some((texte) => !texte.trim())) erreurs.push(`${s.nom} : texte manquant`);
  }
  return erreurs;
}

export const rapportSatellites = (lignes: readonly LigneSatellite[], calculeLe: string) => ({
  nb_lignes: { satellites: lignes.length },
  nb_satellites: lignes.length,
  nb_suivis: lignes.filter((l) => l.altitude_km !== null).length,
  nb_a_suivre: SUIVIS.length + Object.keys(FIXES).length,
  calcule_le: calculeLe,
});
export type RapportSatellites = ReturnType<typeof rapportSatellites>;

export function champs(r: RapportSatellites) {
  return {
    titre: { fr: "Les satellites algériens en direct", en: "Algeria's satellites, live", ar: "الأقمار الصناعية الجزائرية مباشرة" },
    description: {
      fr: `Où sont les satellites algériens en ce moment ? Un globe en 3D montre leur position et leur prochain passage près de ta wilaya. Avec la fiche des ${r.nb_satellites} satellites, d'Alsat-1 (2002) à Alsat-3B (2026) : lancement, fusée, mission, altitude, vitesse.`,
      en: `Where are Algeria's satellites right now? A 3D globe shows their position and their next pass near your wilaya. With details on all ${r.nb_satellites} satellites, from Alsat-1 (2002) to Alsat-3B (2026): launch, rocket, mission, altitude, speed.`,
      ar: `أين الأقمار الصناعية الجزائرية الآن؟ كرة أرضية ثلاثية الأبعاد تُظهر مواقعها ومرورها القادم قرب ولايتك. مع بطاقة الأقمار الـ${r.nb_satellites}، من ألسات-1 (2002) إلى ألسات-3ب (2026): الإطلاق والصاروخ والمهمة والارتفاع والسرعة.`,
    },
    readme: `## Les satellites algériens

Les ${nombre(r.nb_satellites)} satellites lancés par l'Algérie depuis 2002 : sept à quelques centaines de kilomètres de haut, et Alcomsat-1, à près de 36 000 km.

### Fichier
\`satellites\` : une ligne par satellite.
- \`norad\` : numéro du catalogue spatial, utile pour le retrouver ailleurs
- \`type\`, \`statut\`, \`mission\` (aussi en anglais et en arabe)
- \`date_lancement\` (temps universel), \`fusee\`, \`base_lancement\`, \`fin_mission\`
- \`resolution_m\` : détail le plus fin de ses images ; \`masse_kg\` au lancement
- \`altitude_km\` (moyenne, avec le minimum et le maximum), \`periode_minutes\` (durée d'un tour), \`tours_par_jour\`, \`vitesse_km_h\`, \`inclinaison_deg\`
- \`orbite_relevee_le\` : date de l'orbite utilisée

### À savoir
- **Les positions du globe sont calculées, pas mesurées en direct** : à partir de l'orbite publiée, le modèle SGP4 donne la position à chaque seconde. L'écart est en général de quelques kilomètres. Si le satellite vient de manœuvrer, il peut être plus grand.
- **« En orbite » ne veut pas dire « en service »** : l'ASAL ne publie pas l'état de chaque satellite. Alsat-1 a terminé sa mission en 2010 et n'est plus suivi par notre source : il n'a ni altitude ni position ; l'activité d'Alsat-1N n'est pas confirmée.
- **Alcomsat-1** est géostationnaire : il est montré à sa position orbitale, 24,8° Ouest.
- Une case vide veut dire que l'information n'est pas publiée, ou que les sources ne sont pas d'accord. C'est le cas du détail des images d'Alsat-3A et 3B.
- Les masses varient de quelques kilos selon les sources.
- Un passage près d'une wilaya ne veut pas dire que le satellite la photographie à ce moment-là.

### Sources et licence
Liste et textes : data-dz, d'après Wikipédia. Orbites : données publiques de l'US Space Force, lues sur [SatNOGS](https://db.satnogs.org), un réseau ouvert de radioamateurs (CC BY-SA 4.0) ; altitude, vitesse et durée d'un tour sont calculées par data-dz.
L'ensemble est sous licence **CC BY-SA 4.0**, comme les orbites : cite data-dz et SatNOGS, et garde la même licence si tu publies une version modifiée.
data-dz n'est pas lié à l'Agence spatiale algérienne (ASAL).
`,
    categorie_slug: "telecom",
    source_slug: "compilation-data-dz",
    licence_code: "CC-BY-SA-4.0",
    licence_details: "Liste, textes et calculs data-dz, d'après les orbites de SatNOGS (US Space Force) — CC BY-SA 4.0.",
    url_source: "https://db.satnogs.org",
    mots_cles: ["satellite", "satellites", "Alsat", "Alcomsat", "ASAL", "espace", "orbite", "fusée", "agence spatiale algérienne", "3D", "أقمار صناعية", "ألسات", "الفضاء"],
    frequence_maj: "mensuelle",
    infos_source: {
      nb_enregistrements: r.nb_satellites,
      methode: "Liste tenue à la main ; altitude, vitesse et durée d'un tour calculées d'après les orbites publiques.",
    },
  };
}
