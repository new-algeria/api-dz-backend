/**
 * Fichier des animaux d'Algérie : liste tenue à la main (`animaux.ts`) + signalements de la donnée `faune-algerie`.
 *
 *   npx tsx scripts/animaux/calculer.ts [--sortie DOSSIER]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { enCsv } from "../commun/publication.js";
import { ClientApi } from "../osm/api.js";
import { erreursListe, FAUNE, lignesAnimaux, rapportAnimaux, type EspeceFaune } from "./contenu.js";

const arguments_ = process.argv.slice(2);
const sortie = arguments_.includes("--sortie") ? arguments_[arguments_.indexOf("--sortie") + 1] : join(import.meta.dirname, "sortie");

const erreurs = erreursListe();
if (erreurs.length > 0) throw new Error(`Liste des animaux :\n${erreurs.join("\n")}`);

const api = new ClientApi((process.env.API_URL?.trim() || "https://api.data-dz.com").replace(/\/+$/, ""), process.env.CLE_SYNCHRO?.trim() || null);
const texte = await api.lireFichier(FAUNE.slug, FAUNE.fichier, "json");
if (!texte) throw new Error(`Fichier ${FAUNE.fichier} introuvable : signalements impossibles à lire.`);
const especes = JSON.parse(texte) as EspeceFaune[];
if (!Array.isArray(especes) || especes.length < 5000) throw new Error(`${FAUNE.fichier} : ${especes.length ?? 0} espèces, fichier incomplet.`);

const lignes = lignesAnimaux(especes);
const rapport = rapportAnimaux(lignes);
await mkdir(sortie, { recursive: true });
await writeFile(join(sortie, "animaux.json"), JSON.stringify(lignes));
await writeFile(join(sortie, "animaux.csv"), enCsv(lignes));
await writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
console.log(`${rapport.nb_animaux} animaux, dont ${rapport.nb_avec_signalements} avec des signalements → ${sortie}`);
