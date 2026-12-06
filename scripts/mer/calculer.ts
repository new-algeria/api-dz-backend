/**
 * Température de la mer au large des 14 wilayas côtières (NOAA OISST v2.1, domaine public), depuis 1982.
 * Une requête ERDDAP par année (≈ 8 Mo de CSV, sans clé), **une seule à la fois** (règle d'ERDDAP : plusieurs requêtes
 * simultanées mènent à la liste noire) ; les années passées sont gardées dans --cache.
 *
 *   npx tsx scripts/mer/calculer.ts [--sortie DOSSIER] [--cache DOSSIER] [--derniere-annee AAAA]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import { ClientApi } from "../osm/api.js";
import { preparerWilayas, type Wilaya } from "../osm/nettoyage.js";
import {
  arrondi,
  climatologie,
  estListeNoire,
  lignesNationales,
  lireCsvErddap,
  moyenneZone,
  pente,
  PREMIERE_ANNEE,
  rattacherMailles,
  synthese,
  urlAnnee,
  type LigneMensuelle,
  type LigneWilaya,
  type RapportMer,
  type Serie,
} from "./contenu.js";

const AGENT = "data-dz-temperature-mer/1.0 (+https://github.com/new-algeria/api-dz-backend)";
const arguments_ = process.argv.slice(2);
const valeurDe = (option: string) => (arguments_.includes(option) ? arguments_[arguments_.indexOf(option) + 1] : undefined);
const sortie = valeurDe("--sortie") ?? join(import.meta.dirname, "sortie");
const cache = valeurDe("--cache") ?? join(import.meta.dirname, "cache");
const derniere = Number(valeurDe("--derniere-annee") ?? new Date().getUTCFullYear() - 1);

class ListeNoire extends Error {
  constructor(annee: number) {
    super(
      `ERDDAP refuse cette adresse IP (liste noire) dès ${annee}. Relancer l'action plus tard (autre runner, autre adresse) ; ` +
        "les années déjà lues restent dans le cache. Sinon, renseigner la variable ERDDAP_URL avec un autre serveur ERDDAP qui publie ncdcOisst21Agg_LonPM180."
    );
  }
}

/** Petite pause entre deux requêtes, par politesse envers le serveur. */
const pause = () => new Promise((r) => setTimeout(r, 1500));

async function texteAnnee(annee: number): Promise<string> {
  const fichier = join(cache, `oisst-${annee}.csv`);
  // L'année écoulée peut encore être révisée (données provisoires) : on ne la garde pas en cache.
  if (annee < derniere) {
    try {
      return await readFile(fichier, "utf8");
    } catch {
      /* pas en cache */
    }
  }
  for (let essai = 1; ; essai++) {
    try {
      const reponse = await fetch(urlAnnee(annee), { headers: { "User-Agent": AGENT } });
      if (!reponse.ok) {
        const texte = await reponse.text();
        if (estListeNoire(reponse.status, texte)) throw new ListeNoire(annee);
        throw new Error(`ERDDAP ${reponse.status} pour ${annee} : ${texte.slice(0, 200)}`);
      }
      const texte = await reponse.text();
      if (annee < derniere) await writeFile(fichier, texte);
      await pause();
      return texte;
    } catch (erreur) {
      if (erreur instanceof ListeNoire || essai >= 5) throw erreur;
      console.warn(`Nouvel essai ${annee} (${essai}) : ${(erreur as Error).message}`);
      await new Promise((r) => setTimeout(r, 10000 * essai));
    }
  }
}

await mkdir(cache, { recursive: true });
const api = new ClientApi((process.env.API_URL?.trim() || "https://api.data-dz.com").replace(/\/+$/, ""), null);
const [texteContours, texteNoms] = await Promise.all([
  api.lireFichier("divisions-administratives", "wilaya-boundaries", "geojson"),
  api.lireFichier("divisions-administratives", "wilayas", "json"),
]);
if (!texteContours || !texteNoms) throw new Error("Contours ou noms des wilayas introuvables (divisions-administratives).");
const wilayas = preparerWilayas(JSON.parse(texteContours), JSON.parse(texteNoms));

let rattachement: Map<string, Wilaya> | null = null;
const zones = new Map<string, string[]>(); // code wilaya → mailles
const series = new Map<string, Serie>(); // code wilaya (ou "DZ") → série quotidienne
// Une requête à la fois (≈ 20 s chacune côté serveur : ≈ 15 minutes au premier passage, puis une seule année).
const annees = Array.from({ length: derniere - PREMIERE_ANNEE + 1 }, (_, i) => PREMIERE_ANNEE + i);
for (const annee of annees) {
  const texte = await texteAnnee(annee);
  const donnees = lireCsvErddap(annee, texte);
  if (!rattachement) {
    const mer = [...donnees.mailles].filter(([, s]) => s.some(Number.isFinite)).map(([cle]) => cle);
    rattachement = rattacherMailles(mer, wilayas);
    for (const [cle, w] of rattachement) zones.set(w.code, [...(zones.get(w.code) ?? []), cle]);
    zones.set("DZ", [...rattachement.keys()]);
    console.log(`${rattachement.size} mailles de mer rattachées à ${zones.size - 1} wilayas côtières.`);
  }
  for (const [code, cles] of zones) {
    const moyennes = moyenneZone(donnees, cles);
    const serie = series.get(code) ?? { dates: [], valeurs: [] };
    serie.dates.push(...donnees.jours);
    serie.valeurs.push(...moyennes);
    series.set(code, serie);
  }
  if (annee % 10 === 0) console.log(`${annee} lue.`);
}
if (!rattachement) throw new Error("Aucune année lue.");

const parCode = new Map(wilayas.map((w) => [w.code, w]));
const codes = [...zones.keys()].filter((c) => c !== "DZ").sort();
const lignesWilayas: LigneWilaya[] = [];
const lignesMois: LigneMensuelle[] = [];
for (const code of codes) {
  const serie = series.get(code)!;
  const s = synthese(serie, climatologie(serie));
  const w = parCode.get(code)!;
  for (const a of s.parAnnee) {
    lignesWilayas.push({
      code_wilaya: code,
      wilaya: w.nom_fr,
      wilaya_ar: w.nom_ar,
      annee: a.annee,
      temperature_moyenne_c: a.moyenne,
      temperature_ete_c: a.ete,
      temperature_max_c: a.max,
      ecart_normale_c: a.ecart,
      jours_vague_chaleur: a.vague,
      jours_au_dessus_26_c: a.au26,
    });
  }
  for (const m of s.parMois) lignesMois.push({ date: m.date, code_wilaya: code, wilaya: w.nom_fr, temperature_c: m.moyenne, ecart_normale_c: m.ecart });
}
lignesWilayas.sort((a, b) => a.annee - b.annee || a.code_wilaya.localeCompare(b.code_wilaya));
lignesMois.sort((a, b) => a.date.localeCompare(b.date) || a.code_wilaya.localeCompare(b.code_wilaya));

const national = series.get("DZ")!;
const sn = synthese(national, climatologie(national));
const nationales = lignesNationales(sn.parAnnee);
const vagues = sn.vagues;

// Contrôles : années complètes, valeurs plausibles pour la Méditerranée.
const nbAnnees = derniere - PREMIERE_ANNEE + 1;
if (codes.length < 12 || codes.length > 16) throw new Error(`${codes.length} wilayas côtières (14 attendues).`);
if (sn.parAnnee.length !== nbAnnees) throw new Error(`${sn.parAnnee.length} années nationales pour ${nbAnnees}.`);
for (const a of sn.parAnnee) if (a.moyenne < 15 || a.moyenne > 24) throw new Error(`Température moyenne ${a.annee} invraisemblable : ${a.moyenne} °C.`);

const derniereAnnee = sn.parAnnee[sn.parAnnee.length - 1];
const plusChaude = sn.parAnnee.reduce((m, a) => (a.moyenne > m.moyenne ? a : m));
const derniereWilayas = lignesWilayas.filter((l) => l.annee === derniere);
const wilayaChaude = derniereWilayas.reduce((m, l) => (l.temperature_moyenne_c > m.temperature_moyenne_c ? l : m));
const rapport: RapportMer = {
  premiere_annee: PREMIERE_ANNEE,
  derniere_annee: derniere,
  nb_wilayas: codes.length,
  nb_mailles: rattachement.size,
  wilayas: codes.map((c) => parCode.get(c)!.nom_fr),
  derniere: { moyenne: derniereAnnee.moyenne, ete: derniereAnnee.ete, ecart: derniereAnnee.ecart, vague: derniereAnnee.vague, max: derniereAnnee.max },
  rechauffement_par_decennie_c: arrondi(10 * pente(sn.parAnnee.map((a) => ({ x: a.annee, y: a.moyenne }))), 2),
  annee_la_plus_chaude: { annee: plusChaude.annee, moyenne: plusChaude.moyenne },
  plus_longue_vague: vagues.length ? vagues.reduce((m, v) => (v.duree_jours > m.duree_jours ? v : m)) : null,
  wilaya_la_plus_chaude: { wilaya: wilayaChaude.wilaya, temperature: wilayaChaude.temperature_moyenne_c },
  nb_lignes: {
    "temperature-mer-wilayas": lignesWilayas.length,
    "temperature-mer-nationale": nationales.length,
    "temperature-mer-mensuelle": lignesMois.length,
    "vagues-de-chaleur-marines": vagues.length,
  },
};

await mkdir(sortie, { recursive: true });
const tableaux: Record<string, object[]> = {
  "temperature-mer-wilayas": lignesWilayas,
  "temperature-mer-nationale": nationales,
  "temperature-mer-mensuelle": lignesMois,
  "vagues-de-chaleur-marines": vagues,
};
await Promise.all([
  ...Object.entries(tableaux).flatMap(([nom, lignes]) => [
    writeFile(join(sortie, `${nom}.json`), JSON.stringify(lignes, null, 1)),
    writeFile(join(sortie, `${nom}.csv`), enCsv(lignes as Record<string, unknown>[])),
  ]),
  writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2)),
]);
console.log(`${codes.length} wilayas, ${nbAnnees} années : ${derniereAnnee.moyenne} °C en ${derniere}, +${rapport.rechauffement_par_decennie_c} °C/décennie, ${vagues.length} vagues de chaleur. Fichiers dans ${sortie}.`);
