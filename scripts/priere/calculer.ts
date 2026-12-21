/**
 * Heures de prière et du Ramadan dans chaque wilaya : calcul astronomique (voir contenu.ts), sans source extérieure
 * autre que les chefs-lieux (fichier ouvert `wilayas` de la donnée data-dz « Divisions administratives »).
 *
 *   npx tsx scripts/priere/calculer.ts [--sortie DOSSIER] [--date AAAA-MM-JJ]
 *
 * `--date` (par défaut aujourd'hui) choisit le Ramadan en cours ou à venir et les années couvertes (celle de la date
 * et la suivante).
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import { anomalies, choisirPoints, horairesAnnuels, prochainRamadan, ramadanParJour, ramadanParWilaya, rapportPriere, type WilayasGeoJson } from "./contenu.js";

const AGENT = "data-dz-priere/1.0 (+https://github.com/new-algeria/api-dz-backend)";
const URL_WILAYAS = "https://api.data-dz.com/v1/datasets/divisions-administratives/download?format=geojson&file=wilayas&inline=1";
const arguments_ = process.argv.slice(2);
const option = (nom: string) => (arguments_.includes(nom) ? arguments_[arguments_.indexOf(nom) + 1] : undefined);
const sortie = option("--sortie") ?? join(import.meta.dirname, "sortie");
const date = option("--date") ? new Date(`${option("--date")}T12:00:00Z`) : new Date();
if (Number.isNaN(date.getTime())) throw new Error(`Date invalide : ${option("--date")}`);

async function lireWilayas(): Promise<WilayasGeoJson> {
  for (let essai = 1; ; essai++) {
    try {
      const reponse = await fetch(URL_WILAYAS, { headers: { "User-Agent": AGENT, Accept: "application/geo+json, application/json" }, signal: AbortSignal.timeout(60_000) });
      if (!reponse.ok) throw new Error(`HTTP ${reponse.status} sur ${URL_WILAYAS}`);
      return (await reponse.json()) as WilayasGeoJson;
    } catch (erreur) {
      if (essai >= 4) throw erreur;
      console.warn(`Nouvel essai (${essai}) : ${(erreur as Error).message}`);
      await new Promise((r) => setTimeout(r, 5000 * essai));
    }
  }
}

const points = choisirPoints(await lireWilayas());
const ramadan = prochainRamadan(date);
const annees = [date.getUTCFullYear(), date.getUTCFullYear() + 1];
const parWilaya = ramadanParWilaya(points, ramadan);
const parJour = ramadanParJour(points, ramadan);
const horaires = horairesAnnuels(points, annees);
const fautes = anomalies([...parJour, ...horaires]);
if (fautes.length) throw new Error(`Heures invraisemblables : ${fautes.slice(0, 10).join(", ")}`);
const rapport = rapportPriere(ramadan, parWilaya, parJour, annees);

await mkdir(sortie, { recursive: true });
const ecrire = (nom: string, lignes: object[], json = true) =>
  Promise.all([
    json ? writeFile(join(sortie, `${nom}.json`), JSON.stringify(lignes, null, 1)) : null,
    writeFile(join(sortie, `${nom}.csv`), enCsv(lignes as Record<string, unknown>[])),
  ]);
await Promise.all([
  ecrire("ramadan-wilayas", parWilaya),
  ecrire("ramadan-par-jour", parJour),
  // Deux années × 69 wilayas × 365 jours : CSV seulement.
  ecrire("horaires-priere", horaires, false),
  writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2)),
]);
console.log(
  `Ramadan ${rapport.annee_hegire} : ${rapport.premier_jour} → ${rapport.dernier_jour} (${rapport.nb_jours} jours). ` +
    `Alger : Fajr ${rapport.alger.fajr_premier_jour}, iftar ${rapport.alger.iftar_premier_jour}. ` +
    `Iftar le plus tôt : ${rapport.iftar_plus_tot.wilaya} ${rapport.iftar_plus_tot.heure}, le plus tard : ${rapport.iftar_plus_tard.wilaya} ${rapport.iftar_plus_tard.heure}. ` +
    `${horaires.length} lignes d'horaires (${annees.join(", ")}). Fichiers dans ${sortie}.`
);
