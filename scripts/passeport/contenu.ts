// « Où aller avec un passeport algérien ? » (`passeport-algerien`) : fichier, contrôles, lecture de Wikipédia, textes de la fiche.
import { A_CONFIRMER, CORRECTIONS, NOMS, NOTES, VERIFIE_LE, type Textes } from "./destinations.js";
import { RELEVE, VERSION_PAGE, type Categorie, type LigneReleve } from "./releve.js";

export const CODE = "passeport";
export const SLUG = "passeport-algerien";
export const MIGRATION = "20270126000096";
export const PAGE = "https://en.wikipedia.org/wiki/Visa_requirements_for_Algerian_citizens";
export const URL_PAGE = "https://en.wikipedia.org/w/index.php?title=Visa_requirements_for_Algerian_citizens&action=raw";

export const FICHIERS = [{ nom: "destinations", formats: ["json", "csv"], principal: "json" }] as const;

/** Libellés écrits dans le fichier : le site les relit pour choisir la couleur (`src/lib/passeport.ts` de data-dz, à changer ensemble). */
export const ACCES: Readonly<Record<Categorie, Textes>> = {
  libre: ["Sans visa", "Visa-free", "بدون تأشيرة"],
  eta: ["Autorisation en ligne", "Online authorisation", "تصريح إلكتروني"],
  arrivee: ["Visa à l'arrivée", "Visa on arrival", "تأشيرة عند الوصول"],
  evisa: ["Visa en ligne", "E-visa", "تأشيرة إلكترونية"],
  visa: ["Visa avant le départ", "Visa before departure", "تأشيرة قبل السفر"],
  restreint: ["Entrée restreinte", "Restricted entry", "دخول مقيّد"],
  inconnu: ["Non connu", "Not known", "غير معروف"],
};

const CONTINENTS: Record<LigneReleve[2], Textes> = {
  Afrique: ["Afrique", "Africa", "أفريقيا"],
  "Amérique du Nord": ["Amérique du Nord", "North America", "أمريكا الشمالية"],
  "Amérique du Sud": ["Amérique du Sud", "South America", "أمريكا الجنوبية"],
  Asie: ["Asie", "Asia", "آسيا"],
  Europe: ["Europe", "Europe", "أوروبا"],
  Océanie: ["Océanie", "Oceania", "أوقيانوسيا"],
};

const affichages = (["fr", "en", "ar"] as const).map((langue) => new Intl.DisplayNames([langue], { type: "region" }));
export const nomsPays = (code: string): Textes => NOMS[code] ?? (affichages.map((a) => (a.of(code) ?? code).replace(/’/g, "'")) as unknown as Textes);

const parNom = new Intl.Collator("fr");

export function lignesDestinations(releve: readonly LigneReleve[] = RELEVE) {
  return releve
    .map(([iso2, iso3, continent, , categorie, jours, type]) => {
      const correction = CORRECTIONS[iso2];
      const acces = correction?.acces ?? categorie;
      const [nom, nomEn, nomAr] = nomsPays(iso2);
      const note = NOTES[iso2];
      return {
        code_iso2: iso2,
        code_iso3: iso3,
        pays: nom,
        pays_en: nomEn,
        pays_ar: nomAr,
        type,
        continent,
        continent_en: CONTINENTS[continent][1],
        continent_ar: CONTINENTS[continent][2],
        acces: ACCES[acces][0],
        acces_en: ACCES[acces][1],
        acces_ar: ACCES[acces][2],
        duree_jours: correction ? correction.jours : jours,
        a_savoir: note?.[0] ?? null,
        a_savoir_en: note?.[1] ?? null,
        a_savoir_ar: note?.[2] ?? null,
        a_confirmer: A_CONFIRMER.has(iso2),
        depuis: correction?.depuis ?? null,
        source: correction?.source ?? PAGE,
        verifie_le: VERIFIE_LE,
      };
    })
    .sort((a, b) => parNom.compare(a.pays, b.pays));
}

/** Erreurs de la liste ; vide si tout va bien. */
export function erreursListe(releve: readonly LigneReleve[] = RELEVE): string[] {
  const erreurs: string[] = [];
  const codes = new Set<string>();
  for (const [iso2, iso3, , nom, , jours] of releve) {
    if (!/^[A-Z]{2}$/.test(iso2) || !/^[A-Z]{3}$/.test(iso3)) erreurs.push(`${nom} : code ${iso2} / ${iso3}`);
    if (codes.has(iso2)) erreurs.push(`${nom} : doublon ${iso2}`);
    codes.add(iso2);
    if (jours !== null && (jours < 1 || jours > 365)) erreurs.push(`${nom} : ${jours} jours`);
    const noms = nomsPays(iso2);
    if (noms.some((n) => !n || n === iso2) || !/[\u0600-\u06ff]/.test(noms[2])) erreurs.push(`${nom} : nom incomplet`);
  }
  if (codes.has("IL")) erreurs.push("Israël ne doit pas être dans la liste");
  if (codes.has("DZ")) erreurs.push("L'Algérie n'est pas une destination");
  if (!codes.has("PS")) erreurs.push("La Palestine manque");
  for (const [table, valeurs] of Object.entries({ note: Object.keys(NOTES), correction: Object.keys(CORRECTIONS), confirmer: [...A_CONFIRMER] })) {
    for (const code of valeurs) if (!codes.has(code)) erreurs.push(`${table} : ${code} n'est pas une destination`);
  }
  for (const [code, note] of Object.entries(NOTES)) {
    if (note.length !== 3 || note.some((t) => !t.trim()) || !/[\u0600-\u06ff]/.test(note[2])) erreurs.push(`${code} : note incomplète`);
  }
  return erreurs;
}

// ---------------------------------------------------------------- Page Wikipédia

/** Catégorie écrite dans une cellule de la page (`{{yes|Visa not required}}`) ; `null` si elle n'est pas reconnue. */
export function categorieCellule(cellule: string): Categorie | null {
  const texte = cellule.replace(/<ref[^>/]*\/>|<ref[\s\S]*?<\/ref>/g, "").toLowerCase();
  if (/\|\s*eta\b|electronic travel authori[sz]ation/.test(texte)) return "eta";
  if (/visa not required|visa[- ]free/.test(texte)) return "libre";
  if (/on arrival/.test(texte)) return "arrivee";
  if (/e-?visa/.test(texte)) return "evisa";
  if (/visa required/.test(texte)) return "visa";
  return null;
}

/** Pays → catégorie, d'après les tableaux de la page (wikitexte brut). */
export function lirePage(wikitexte: string): Map<string, Categorie | null> {
  const pays = new Map<string, Categorie | null>();
  for (const bloc of wikitexte.split(/\n\|-/)) {
    const nom = /^\s*\|\s*\{\{\s*flag\s*\|([^|}]+)/m.exec(bloc);
    if (!nom) continue;
    const reste = bloc.slice(nom.index + nom[0].length);
    const cellule = /\n[ \t]*\|[ \t]*([\s\S]*?)(?=\n\s*\||$)/.exec(reste)?.[1] ?? "";
    pays.set(nom[1].trim(), cellule.trim() ? categorieCellule(cellule) : "inconnu");
  }
  return pays;
}

export interface Changement {
  pays: string;
  avant: Categorie;
  /** `null` : pays absent de la page ou case illisible. */
  maintenant: Categorie | null;
}

/** Ce qui a changé sur la page depuis le relevé. Jamais repris tout seul : un humain relit, puis change le relevé. */
export function comparerPage(page: Map<string, Categorie | null>, releve: readonly LigneReleve[] = RELEVE): Changement[] {
  return releve.flatMap(([iso2, , , nom, avant]) => {
    const maintenant = page.get(nom) ?? null;
    return maintenant === avant ? [] : [{ pays: nomsPays(iso2)[0], avant, maintenant }];
  });
}

// ---------------------------------------------------------------- Rapport et fiche

export interface RapportPasseport {
  nb_lignes: Record<string, number>;
  nb_destinations: number;
  par_acces: Record<Categorie, number>;
  nb_a_confirmer: number;
  /** Faux si Wikipédia n'a pas répondu : la liste est publiée, mais le contrôle reste à faire. */
  page_lue: boolean;
  changements: Changement[];
}

export function rapportPasseport(lignes: ReturnType<typeof lignesDestinations>, page: Map<string, Categorie | null> | null): RapportPasseport {
  const cles = Object.keys(ACCES) as Categorie[];
  return {
    nb_lignes: { destinations: lignes.length },
    nb_destinations: lignes.length,
    par_acces: Object.fromEntries(cles.map((cle) => [cle, lignes.filter((l) => l.acces === ACCES[cle][0]).length])) as Record<Categorie, number>,
    nb_a_confirmer: lignes.filter((l) => l.a_confirmer).length,
    page_lue: page !== null,
    changements: page ? comparerPage(page) : [],
  };
}

export const resumeChangements = (r: RapportPasseport) =>
  !r.page_lue
    ? "page Wikipédia non lue, contrôle à refaire"
    : r.changements.length > 0
      ? `à relire sur Wikipédia : ${r.changements.map((c) => `${c.pays} (${c.avant} → ${c.maintenant ?? "illisible"})`).join(", ")}`
      : "aucun changement sur Wikipédia";

export function champs(r: RapportPasseport) {
  const { libre, eta, arrivee, evisa, visa } = r.par_acces;
  const date = new Date(`${VERIFIE_LE}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return {
    titre: { fr: "Où aller avec un passeport algérien ?", en: "Where can you go with an Algerian passport?", ar: "إلى أين تسافر بجواز السفر الجزائري؟" },
    description: {
      fr: `Visa ou pas visa ? ${r.nb_destinations} destinations sur une carte : ${libre} sans visa, ${eta} avec une autorisation en ligne, ${arrivee} avec visa à l'arrivée, ${evisa} avec visa en ligne. Durée du séjour et conditions à connaître pour chaque pays.`,
      en: `Visa or no visa? ${r.nb_destinations} destinations on a map: ${libre} visa-free, ${eta} with an online authorisation, ${arrivee} with a visa on arrival, ${evisa} with an e-visa. Length of stay and conditions to know for each country.`,
      ar: `بتأشيرة أم بدونها؟ ${r.nb_destinations} وجهة على خريطة: ${libre} بدون تأشيرة، و${eta} بتصريح إلكتروني، و${arrivee} بتأشيرة عند الوصول، و${evisa} بتأشيرة إلكترونية. مدة الإقامة والشروط لكل بلد.`,
    },
    readme: `## Où aller avec un passeport algérien ?

Ce que demande chaque pays à un Algérien qui voyage avec un **passeport ordinaire**, pour un court séjour (tourisme, visite) :
- **${libre}** destinations sans visa
- **${eta}** avec une autorisation à demander en ligne
- **${arrivee}** avec un visa délivré à l'arrivée
- **${evisa}** avec un visa en ligne, à obtenir avant le voyage
- **${visa}** avec un visa à demander avant le départ, en général à l'ambassade

**C'est une information, pas une garantie.** Les règles changent vite et l'agent à la frontière a le dernier mot : vérifie toujours auprès de l'ambassade du pays avant d'acheter un billet. Dernière relecture : ${date}.

### Fichier
\`destinations\` : une ligne par destination.
- \`pays\`, \`pays_en\`, \`pays_ar\`, codes ISO, \`continent\`, \`type\` (pays ou territoire)
- \`acces\` : ce qui est demandé (aussi en anglais et en arabe)
- \`duree_jours\` : durée maximale du séjour ; vide si elle n'est pas connue. Un mois compte pour 30 jours
- \`a_savoir\` : la condition à connaître, en une phrase et en trois langues
- \`a_confirmer\` : vrai pour ${r.nb_a_confirmer} destinations où les sources consultées ne disent pas la même chose
- \`depuis\`, \`source\` : date d'effet et article lu, quand la règle est plus récente que la page Wikipédia

### À savoir
- **Un autre visa peut tout changer** : avec un visa Schengen ou une carte de séjour européenne ou américaine, plusieurs pays n'en demandent plus. C'est écrit dans \`a_savoir\`.
- **Maroc** : aucun visa n'est demandé officiellement, mais les Algériens qui n'habitent pas au Maroc sont refusés à l'embarquement depuis septembre 2026.
- **Congo (Brazzaville) et Tchad** ont annoncé la fin du visa pour les Africains à partir du 1er janvier 2027. Ils seront changés dès que les règles seront publiées.
- Pays qui proposent un visa à l'arrivée et un visa en ligne : ils sont rangés dans « Visa à l'arrivée ».
- Ne sont pas décrits : les passeports diplomatiques et de service, les visas de travail ou d'études, les binationaux.

### Méthode
Relevé de la page Wikipédia « Visa requirements for Algerian citizens » (version du ${VERSION_PAGE.split("-").reverse().join("/")}), relu et corrigé par data-dz quand une règle plus récente a été trouvée. Chaque mois, un robot compare la page au relevé et signale les pays qui ont changé ; rien n'est modifié sans relecture.

### Source et licence
Contributeurs de Wikipédia, [Visa requirements for Algerian citizens](${PAGE}), sous licence CC BY-SA 4.0, corrigé et complété par data-dz. La donnée est publiée sous la **même licence, CC BY-SA 4.0** : cite Wikipédia et data-dz, et garde la même licence si tu la modifies.
`,
    categorie_slug: "culture-tourisme",
    source_slug: "wikipedia",
    licence_code: "CC-BY-SA-4.0",
    licence_details: "Contributeurs de Wikipédia (Visa requirements for Algerian citizens), corrigé et complété par data-dz — CC BY-SA 4.0.",
    url_source: PAGE,
    mots_cles: ["visa", "passeport", "passeport algérien", "voyage", "sans visa", "e-visa", "visa à l'arrivée", "pays", "tourisme", "تأشيرة", "جواز السفر", "سفر", "فيزا"],
    frequence_maj: "mensuelle",
    infos_source: {
      nb_enregistrements: r.nb_destinations,
      sans_visa: libre,
      visa_a_l_arrivee: arrivee,
      verifie_le: VERIFIE_LE,
      methode: "Page Wikipédia relevée à la main, corrigée par data-dz quand une règle plus récente est connue ; information indicative.",
    },
  };
}
