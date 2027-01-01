// Les ports algériens d'après PortWatch (FMI et université d'Oxford) : navires suivis par satellite (signaux AIS) et
// quantités estimées. Le FMI permet de publier ses données transformées en le citant, sauf usage commercial, mais pas les
// téléchargements automatisés : le robot part d'un extrait mensuel gardé dans le dépôt (`trafic-mensuel.csv`).

export const SLUG = "activite-ports-algerie";
export const CODE = "ports";
export const MIGRATION = "20270204000105";

/** Les cinq genres de navires de PortWatch, tous de marchandises (aucune catégorie pour les ferries de passagers). */
export const NAVIRES = {
  container: { colonne: "porte_conteneurs", serie: "Escales de porte-conteneurs" },
  dry_bulk: { colonne: "vraquiers", serie: "Escales de vraquiers (céréales, minerais…)" },
  general_cargo: { colonne: "cargos", serie: "Escales de cargos (marchandises diverses)" },
  roro: { colonne: "rouliers", serie: "Escales de rouliers (voitures, camions)" },
  tanker: { colonne: "navires_citernes", serie: "Escales de navires-citernes (pétrole, gaz…)" },
} as const;
type Navire = keyof typeof NAVIRES;
const GENRES = Object.keys(NAVIRES) as Navire[];

export interface Port {
  nom: string;
  nom_ar: string;
  nom_en: string;
  code_wilaya: number;
  wilaya: string;
  wilaya_ar: string;
  /** Position donnée par PortWatch. */
  lat: number;
  lon: number;
}

/** Les neuf ports suivis par PortWatch, par identifiant. */
export const PORTS: Record<string, Port> = {
  port32: { nom: "Alger", nom_ar: "الجزائر", nom_en: "Algiers", code_wilaya: 16, wilaya: "Alger", wilaya_ar: "الجزائر", lat: 36.76669, lon: 3.06629 },
  port53: { nom: "Annaba", nom_ar: "عنابة", nom_en: "Annaba", code_wilaya: 23, wilaya: "Annaba", wilaya_ar: "عنابة", lat: 36.89623, lon: 7.76762 },
  port70: { nom: "Arzew", nom_ar: "أرزيو", nom_en: "Arzew", code_wilaya: 31, wilaya: "Oran", wilaya_ar: "وهران", lat: 35.81924, lon: -0.26762 },
  port138: { nom: "Béjaïa", nom_ar: "بجاية", nom_en: "Béjaïa", code_wilaya: 6, wilaya: "Béjaïa", wilaya_ar: "بجاية", lat: 36.74561, lon: 5.0823 },
  port293: { nom: "Djen Djen", nom_ar: "جن جن", nom_en: "Djen Djen", code_wilaya: 18, wilaya: "Jijel", wilaya_ar: "جيجل", lat: 36.82059, lon: 5.8869 },
  port392: { nom: "Ghazaouet", nom_ar: "الغزوات", nom_en: "Ghazaouet", code_wilaya: 13, wilaya: "Tlemcen", wilaya_ar: "تلمسان", lat: 35.1022, lon: -1.86254 },
  port771: { nom: "Mostaganem", nom_ar: "مستغانم", nom_en: "Mostaganem", code_wilaya: 27, wilaya: "Mostaganem", wilaya_ar: "مستغانم", lat: 35.9346, lon: 0.07689 },
  port856: { nom: "Oran", nom_ar: "وهران", nom_en: "Oran", code_wilaya: 31, wilaya: "Oran", wilaya_ar: "وهران", lat: 35.71085, lon: -0.63838 },
  port969: { nom: "Skikda", nom_ar: "سكيكدة", nom_en: "Skikda", code_wilaya: 21, wilaya: "Skikda", wilaya_ar: "سكيكدة", lat: 36.87272, lon: 6.95076 },
};

/** CSV simple (sans guillemets), comme le fichier de PortWatch et l'extrait. */
export function lireCsv(texte: string): Record<string, string>[] {
  const [entete, ...lignes] = texte.trim().split(/\r?\n/);
  const colonnes = entete.split(",");
  return lignes.map((ligne) => {
    const cellules = ligne.split(",");
    if (cellules.length !== colonnes.length) throw new Error(`Ligne illisible : ${ligne.slice(0, 80)}`);
    return Object.fromEntries(colonnes.map((c, i) => [c, cellules[i]]));
  });
}

function entier(valeur: string | undefined, colonne: string): number {
  const n = Number(valeur);
  if (valeur === undefined || valeur.trim() === "" || !Number.isFinite(n) || n < 0) throw new Error(`${colonne} : valeur illisible (${valeur}).`);
  return Math.round(n);
}

/** Une ligne par port et par mois. */
export interface LigneMois {
  portid: string;
  mois: string;
  escales: number;
  dechargees_t: number;
  chargees_t: number;
  [colonne: string]: string | number;
}

const sommeVide = () =>
  Object.fromEntries([
    "escales",
    ...GENRES.map((g) => `escales_${NAVIRES[g].colonne}`),
    "dechargees_t",
    ...GENRES.map((g) => `dechargees_${NAVIRES[g].colonne}_t`),
    "chargees_t",
    ...GENRES.map((g) => `chargees_${NAVIRES[g].colonne}_t`),
  ].map((c) => [c, 0])) as Record<string, number>;
export const MESURES = Object.keys(sommeVide());

/** Totaux mensuels du fichier quotidien. Un mois où il manque un seul jour à un port est retiré (ex. le mois en cours). */
export function regrouperParMois(quotidien: Record<string, string>[]): LigneMois[] {
  const groupes = new Map<string, { portid: string; mois: string; jours: Set<string>; somme: Record<string, number> }>();
  for (const ligne of quotidien) {
    if (ligne.ISO3 !== "DZA") continue;
    const { portid } = ligne;
    if (!PORTS[portid]) throw new Error(`Port inconnu : ${portid} (${ligne.portname}), à ajouter à PORTS.`);
    const jour = ligne.date.slice(0, 10);
    const mois = jour.slice(0, 7);
    const groupe = groupes.get(`${portid}|${mois}`) ?? { portid, mois, jours: new Set<string>(), somme: sommeVide() };
    if (groupe.jours.has(jour)) throw new Error(`${ligne.portname} : ${jour} présent deux fois.`);
    groupe.jours.add(jour);
    const s = groupe.somme;
    for (const g of GENRES) {
      const { colonne } = NAVIRES[g];
      const escales = entier(ligne[`portcalls_${g}`], `portcalls_${g}`);
      const dechargees = entier(ligne[`import_${g}`], `import_${g}`);
      const chargees = entier(ligne[`export_${g}`], `export_${g}`);
      s[`escales_${colonne}`] += escales;
      s[`dechargees_${colonne}_t`] += dechargees;
      s[`chargees_${colonne}_t`] += chargees;
      // Totaux refaits ici : la somme des genres et le total de PortWatch diffèrent parfois d'une tonne (arrondis).
      s.escales += escales;
      s.dechargees_t += dechargees;
      s.chargees_t += chargees;
    }
    groupes.set(`${portid}|${mois}`, groupe);
  }
  const joursDuMois = (mois: string) => new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0)).getUTCDate();
  const tous = [...groupes.values()];
  const nbPorts = Object.keys(PORTS).length;
  const complet = (mois: string) => {
    const ports = tous.filter((g) => g.mois === mois);
    return ports.length === nbPorts && ports.every((g) => g.jours.size === joursDuMois(mois));
  };
  const complets = new Set([...new Set(tous.map((g) => g.mois))].filter(complet));
  if (complets.size === 0) throw new Error("Aucun mois complet.");
  return tous
    .filter((g) => complets.has(g.mois))
    .sort((a, b) => a.mois.localeCompare(b.mois) || PORTS[a.portid].nom.localeCompare(PORTS[b.portid].nom, "fr"))
    .map((g) => ({ portid: g.portid, mois: g.mois, ...g.somme }) as LigneMois);
}

/** Relit l'extrait gardé dans le dépôt. */
export const lireExtrait = (texte: string): LigneMois[] =>
  lireCsv(texte).map((l) => ({ portid: l.portid, mois: l.mois, ...Object.fromEntries(MESURES.map((c) => [c, entier(l[c], c)])) }) as LigneMois);

const somme = (lignes: LigneMois[], mesure: string) => lignes.reduce((s, l) => s + Number(l[mesure]), 0);
const moisDe = (lignes: LigneMois[]) => [...new Set(lignes.map((l) => l.mois))].sort();
/** Années dont les douze mois sont là. */
export const anneesCompletes = (lignes: LigneMois[]) => {
  const mois = moisDe(lignes);
  return [...new Set(mois.map((m) => m.slice(0, 4)))].filter((a) => mois.filter((m) => m.startsWith(a)).length === 12).map(Number);
};
const portsTries = () => Object.entries(PORTS).sort(([, a], [, b]) => a.nom.localeCompare(b.nom, "fr"));

/** Fichier principal, format long : tous les ports ensemble, puis par genre de navire, puis port par port. */
export function seriesMensuelles(lignes: LigneMois[]) {
  const mesures = [
    ["escales", "escales", "escales"],
    ["dechargees_t", "marchandises déchargées", "tonnes"],
    ["chargees_t", "marchandises chargées", "tonnes"],
  ] as const;
  const series: { indicateur: string; mesure: string; unite: string; portid?: string }[] = [
    ...mesures.map(([mesure, nom, unite]) => ({ indicateur: `Tous les ports : ${nom}`, mesure, unite })),
    ...GENRES.map((g) => ({ indicateur: NAVIRES[g].serie, mesure: `escales_${NAVIRES[g].colonne}`, unite: "escales" })),
    ...portsTries().flatMap(([portid, port]) => mesures.map(([mesure, nom, unite]) => ({ indicateur: `${port.nom} : ${nom}`, mesure, unite, portid }))),
  ];
  return moisDe(lignes).flatMap((mois) => {
    const duMois = lignes.filter((l) => l.mois === mois);
    return series.map(({ indicateur, mesure, unite, portid }) => ({
      date: mois,
      indicateur,
      valeur: somme(portid ? duMois.filter((l) => l.portid === portid) : duMois, mesure),
      unite,
    }));
  });
}

const identite = (portid: string) => ({ port: PORTS[portid].nom, port_ar: PORTS[portid].nom_ar, code_wilaya: PORTS[portid].code_wilaya, wilaya: PORTS[portid].wilaya });

export const parMois = (lignes: LigneMois[]) =>
  lignes.map(({ portid, mois, ...mesures }) => ({ mois, ...identite(portid), ...mesures }));

export const parAnnee = (lignes: LigneMois[]) =>
  anneesCompletes(lignes).flatMap((annee) =>
    portsTries().map(([portid]) => {
      const duPort = lignes.filter((l) => l.portid === portid && l.mois.startsWith(String(annee)));
      return { annee, ...identite(portid), ...Object.fromEntries(MESURES.map((m) => [m, somme(duPort, m)])) } as Record<string, string | number>;
    })
  );

const fr = (v: number, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d }).replace(/[\u202f\u00a0]/g, " ");
const millions = (t: number) => fr(t / 1e6, 1);
const evolution = (fin: number, debut: number) => (debut > 0 ? Math.round((1000 * (fin - debut)) / debut) / 10 : null);

/** Carte : un point par port, avec les chiffres de la dernière année complète. */
export function carte(lignes: LigneMois[]) {
  const annees = anneesCompletes(lignes);
  const [debut, fin] = [annees[0], annees.at(-1)!];
  const annuel = parAnnee(lignes);
  const de = (nom: string, annee: number) => annuel.find((l) => l.port === nom && l.annee === annee)!;
  return {
    type: "FeatureCollection" as const,
    features: portsTries().map(([, port]) => {
      const a = de(port.nom, fin);
      const [escales, dechargees, chargees] = [Number(a.escales), Number(a.dechargees_t), Number(a.chargees_t)];
      return {
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [port.lon, port.lat] },
        properties: {
          nom: `Port de ${port.nom}`.replace("de A", "d'A").replace("de O", "d'O"),
          resume: `${fin} : ${fr(escales)} escales de navires ; environ ${millions(dechargees)} millions de tonnes déchargées et ${millions(chargees)} chargées (estimations).`,
          nom_ar: `ميناء ${port.nom_ar}`,
          resume_ar: `${fin}: ${escales} رسوّ للسفن؛ نحو ${(dechargees / 1e6).toFixed(1)} مليون طن مفرّغة و${(chargees / 1e6).toFixed(1)} مليون طن مشحونة (تقديرات).`,
          code_wilaya: port.code_wilaya,
          wilaya: port.wilaya,
          wilaya_ar: port.wilaya_ar,
          annee: fin,
          escales,
          [`evolution_escales_depuis_${debut}_pct`]: evolution(escales, Number(de(port.nom, debut).escales)),
          dechargees_t: dechargees,
          chargees_t: chargees,
          ...Object.fromEntries(GENRES.map((g) => [`escales_${NAVIRES[g].colonne}`, a[`escales_${NAVIRES[g].colonne}`]])),
        },
      };
    }),
  };
}

export const FICHIERS = [
  { nom: "trafic-mensuel", formats: ["json", "csv"], principal: "json" },
  { nom: "ports", formats: ["geojson"] },
  { nom: "trafic-mensuel-par-port", formats: ["json", "csv"] },
  { nom: "trafic-annuel-par-port", formats: ["json", "csv"] },
] as const;

interface Annee {
  annee: number;
  escales: number;
  dechargees_t: number;
  chargees_t: number;
}

export interface RapportPorts {
  nb_lignes: Record<string, number>;
  nb_ports: number;
  premier_mois: string;
  dernier_mois: string;
  debut: Annee;
  fin: Annee;
  /** Dernière année complète, du port qui reçoit le plus d'escales à celui qui en reçoit le moins. */
  par_port: { port: string; escales: number; dechargees_t: number; chargees_t: number }[];
}

export function rapportPorts(lignes: LigneMois[], nbLignes: Record<string, number>): RapportPorts {
  const annees = anneesCompletes(lignes);
  if (annees.length < 2) throw new Error("Il faut au moins deux années complètes.");
  const annuel = parAnnee(lignes);
  const total = (annee: number): Annee => {
    const a = annuel.filter((l) => l.annee === annee);
    const s = (m: string) => a.reduce((t, l) => t + Number(l[m]), 0);
    return { annee, escales: s("escales"), dechargees_t: s("dechargees_t"), chargees_t: s("chargees_t") };
  };
  const mois = moisDe(lignes);
  return {
    nb_lignes: nbLignes,
    nb_ports: Object.keys(PORTS).length,
    premier_mois: mois[0],
    dernier_mois: mois.at(-1)!,
    debut: total(annees[0]),
    fin: total(annees.at(-1)!),
    par_port: annuel
      .filter((l) => l.annee === annees.at(-1))
      .map((l) => ({ port: String(l.port), escales: Number(l.escales), dechargees_t: Number(l.dechargees_t), chargees_t: Number(l.chargees_t) }))
      .sort((a, b) => b.escales - a.escales),
  };
}

const moisLisible = (mois: string, langue: string) =>
  new Intl.DateTimeFormat(langue, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${mois}-01T00:00:00Z`));

export function champs(r: RapportPorts) {
  const { debut, fin } = r;
  const [premier, deuxieme] = r.par_port;
  const chargeur = [...r.par_port].sort((a, b) => b.chargees_t - a.chargees_t)[0];
  const dechargeurs = [...r.par_port].sort((a, b) => b.dechargees_t - a.dechargees_t).slice(0, 4);
  const titre = {
    fr: "Les ports algériens : navires et marchandises, mois par mois",
    en: "Algeria's ports: ships and cargo, month by month",
    ar: "موانئ الجزائر: السفن والبضائع شهرًا بشهر",
  };
  const description = {
    fr: `Combien de navires font escale dans ${r.nb_ports} ports algériens, et combien de marchandises ils déchargent et chargent, chaque mois depuis ${debut.annee}. En ${fin.annee} : ${fr(fin.escales)} escales. Quantités estimées par le FMI (PortWatch) d'après le suivi des navires par satellite.`,
    en: `How many ships call at ${r.nb_ports} Algerian ports, and how much cargo they unload and load, every month since ${debut.annee}. In ${fin.annee}: ${fin.escales.toLocaleString("en-US")} port calls. Cargo volumes are estimated by the IMF (PortWatch) from satellite ship tracking.`,
    ar: `عدد السفن التي ترسو في ${r.nb_ports} موانئ جزائرية وكمية البضائع التي تفرّغها وتشحنها كل شهر منذ ${debut.annee}. في ${fin.annee}: ${fin.escales} عملية رسوّ. الكميات تقديرات لصندوق النقد الدولي (PortWatch) انطلاقًا من تتبّع السفن بالأقمار الصناعية.`,
  };
  const readme = `## Les ports algériens, mois par mois

En ${fin.annee}, **${fr(fin.escales)} escales de navires** ont été relevées dans ${r.nb_ports} ports algériens, contre ${fr(debut.escales)} en ${debut.annee}. Le FMI estime qu'ils y ont déchargé environ **${millions(fin.dechargees_t)} millions de tonnes** et chargé environ **${millions(fin.chargees_t)} millions de tonnes**.

- Le plus d'escales : ${premier.port} (${fr(premier.escales)}), puis ${deuxieme.port} (${fr(deuxieme.escales)}).
- Le plus de marchandises chargées : ${chargeur.port}, environ ${fr((100 * chargeur.chargees_t) / fin.chargees_t)} % du total. C'est un grand port de pétrole et de gaz.
- Le plus de marchandises déchargées : ${dechargeurs.map((p) => `${p.port} (${millions(p.dechargees_t)})`).join(", ")}, en millions de tonnes.

### Fichiers
- \`trafic-mensuel\` (principal) : escales et tonnes de ${moisLisible(r.premier_mois, "fr")} à ${moisLisible(r.dernier_mois, "fr")}, pour tous les ports ensemble, par genre de navire et port par port.
- \`ports\` : la carte des ${r.nb_ports} ports, avec leurs chiffres de ${fin.annee}.
- \`trafic-mensuel-par-port\` : une ligne par port et par mois, avec les escales et les tonnes de chaque genre de navire.
- \`trafic-annuel-par-port\` : la même chose par année, seulement pour les années complètes (${debut.annee}–${fin.annee}).

### Les colonnes
- **escales** : nombre d'arrivées de navires de commerce au port.
- **dechargees_t** et **chargees_t** : tonnes de marchandises déchargées et chargées, **estimées**.
- **porte_conteneurs**, **vraquiers** (céréales, minerais, ciment…), **cargos** (marchandises diverses), **rouliers** (voitures, camions), **navires_citernes** (pétrole, gaz, produits chimiques).

### Comment c'est mesuré
Les navires de commerce envoient leur position par radio (signaux AIS), captée par satellite. PortWatch, un projet du FMI et de l'université d'Oxford, compte leurs arrivées dans chaque port. Il estime ensuite les tonnes d'après la taille du navire et la profondeur à laquelle il s'enfonce dans l'eau avant et après l'escale.

data-dz a **transformé** ces données : les chiffres de chaque jour ont été additionnés par mois et par année, et les noms traduits. Un mois incomplet n'est pas publié.

### À savoir
- Les tonnes sont des **estimations**, pas des chiffres officiels. Pour ces derniers, voir les entreprises portuaires et les Douanes algériennes.
- La source suit cinq genres de navires, tous de marchandises : elle n'a pas de catégorie pour les ferries de passagers.
- Les autres ports algériens, comme Ténès, ne sont pas dans la source : les totaux portent sur ces ${r.nb_ports} ports.
- Pour savoir où se trouvent les ports de pêche et de plaisance, voir [Ports et marinas d'Algérie](https://data-dz.com/datasets/ports-marinas) (OpenStreetMap).
- « Déchargé » et « chargé » ne veulent pas dire « importé » et « exporté » : un navire peut aussi transporter des marchandises d'un port algérien à un autre.
- Une partie de la hausse depuis ${debut.annee} peut venir d'un meilleur suivi des navires, pas seulement d'une activité plus forte.
- Un mois plus bas que les autres (janvier 2026, par exemple) ne veut pas forcément dire moins d'activité : le mauvais temps et des signaux mal reçus jouent aussi.
- « Skikda » s'appelle « Skikda (Port Methanier) » dans la source, mais des porte-conteneurs et des vraquiers y sont aussi comptés.
- Le FMI corrige parfois les mois déjà publiés.

### Source et licence
Sources : UN Global Platform ; IMF PortWatch (portwatch.imf.org). Données transformées par data-dz, sans lien avec le FMI.
Réutilisation libre en citant la source, **sauf usage commercial** : autorisation à demander au FMI (copyright@imf.org).
`;
  return {
    titre,
    description,
    readme,
    categorie_slug: "transport",
    source_slug: "fmi-portwatch",
    licence_code: "fmi-conditions",
    licence_details:
      "Sources : UN Global Platform ; IMF PortWatch (portwatch.imf.org), données transformées par data-dz. Réutilisation libre en citant la source, sauf usage commercial : autorisation à demander au FMI (copyright@imf.org).",
    url_source: "https://portwatch.imf.org/",
    mots_cles: ["ports", "navires", "bateaux", "marchandises", "conteneurs", "transport maritime", "commerce", "importations", "exportations", "Arzew", "Béjaïa", "Djen Djen"],
    frequence_maj: "ponctuelle",
    infos_source: {
      nb_enregistrements: r.nb_ports,
      premiere_annee_observee: debut.annee,
      derniere_annee_observee: fin.annee,
      dernier_mois: r.dernier_mois,
      escales_derniere_annee: fin.escales,
      methode: "Suivi des navires par satellite (AIS) ; tonnes estimées d'après la taille et l'enfoncement des navires (PortWatch, FMI et université d'Oxford), additionnées par mois par data-dz.",
    },
  };
}
