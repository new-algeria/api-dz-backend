import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { lireConfig } from "../../config.js";
import { URL_SITE } from "../catalogue.js";
import { ErreurApi } from "../erreurs.js";
import { supabaseAdmin } from "../supabase.js";
import type { LangueDjazAI } from "./langue.js";

/**
 * Partage d'une réponse de DjazAI (`/djazai/answers/<id>` sur le site) : une page publique, son image et ses balises
 * pour les réseaux sociaux. Seule une réponse écrite par l'API peut être partagée : elle part avec une signature, à
 * rendre telle quelle. Sans cela, n'importe qui pourrait publier un faux chiffre sous le nom de data-dz.
 * Aucun compte n'est enregistré avec un partage.
 */

export interface ReponsePartageable {
  question: string;
  answer_markdown: string;
  slugs: string[];
  zone: string | null;
  langue: LangueDjazAI;
  /** Rédigée par le modèle (et non calculée directement) : la page et l'image le disent. */
  ia: boolean;
}

export interface Partage extends ReponsePartageable {
  id: string;
  cree_le: string;
}

export const LONGUEUR_QUESTION_PARTAGE = 300;
export const ID_PARTAGE = /^[a-z2-7]{12}$/;

/** Texte signé : toujours les mêmes champs, dans le même ordre. */
const canonique = (r: ReponsePartageable) => JSON.stringify([1, r.question, r.answer_markdown, r.slugs, r.zone, r.langue, r.ia]);

/** Clé propre au partage, tirée du secret de l'API : rien de plus à configurer. */
function clePartage(): Buffer | null {
  const secret = lireConfig().SUPABASE_SECRET_KEY;
  return secret ? createHmac("sha256", secret).update("data-dz:djazai:partage:v1").digest() : null;
}

/** Ni email, ni numéro de téléphone, ni question trop longue ; et une réponse qui s'appuie sur au moins une donnée. */
export const estPartageable = (r: Pick<ReponsePartageable, "question" | "slugs">) =>
  r.slugs.length > 0 && r.question.length <= LONGUEUR_QUESTION_PARTAGE && !/\S+@\S+/.test(r.question) && !/(?:\d[\s.-]?){8,}/.test(r.question);

/** Signature à joindre à la réponse, ou `null` si elle ne se partage pas. */
export function signerPartage(reponse: ReponsePartageable): string | null {
  const cle = clePartage();
  return cle && estPartageable(reponse) ? createHmac("sha256", cle).update(canonique(reponse)).digest("hex") : null;
}

export function signatureValable(reponse: ReponsePartageable, signature: string): boolean {
  const attendue = signerPartage(reponse);
  if (!attendue || signature.length !== attendue.length) return false;
  return timingSafeEqual(Buffer.from(signature), Buffer.from(attendue));
}

/** Identifiant tiré du contenu : la même réponse partagée dix fois garde le même lien. */
export function idPartage(reponse: ReponsePartageable): string {
  const octets = createHash("sha256").update(canonique(reponse)).digest();
  return Array.from({ length: 12 }, (_, i) => "abcdefghijklmnopqrstuvwxyz234567"[octets[i] % 32]).join("");
}

const indisponible = () => new ErreurApi(503, "share_unavailable", "Le partage est momentanément indisponible. Réessaie plus tard.");

/** Enregistre la réponse et renvoie son identifiant. Une page retirée par l'équipe ne revient pas. */
export async function enregistrerPartage(reponse: ReponsePartageable): Promise<string> {
  const id = idPartage(reponse);
  const base = supabaseAdmin();
  const { question, answer_markdown, slugs, zone, langue, ia } = reponse;
  const { error } = await base.from("djazai_partages").upsert({ id, question, reponse: answer_markdown, slugs, zone, langue, ia }, { onConflict: "id", ignoreDuplicates: true });
  if (error) {
    console.error("DjazAI : partage", error.code, error.message);
    throw indisponible();
  }
  if (!(await lirePartage(id))) throw new ErreurApi(403, "share_removed", "Cette réponse a été retirée par l’équipe.");
  return id;
}

/** Réponse partagée, ou `null` (inconnue ou retirée). */
export async function lirePartage(id: string): Promise<Partage | null> {
  if (!ID_PARTAGE.test(id)) return null;
  const { data, error } = await supabaseAdmin().from("djazai_partages").select("id, question, reponse, slugs, zone, langue, ia, cree_le").eq("id", id).is("retire_le", null).maybeSingle();
  if (error) {
    console.error("DjazAI : partage", error.code, error.message);
    throw indisponible();
  }
  if (!data) return null;
  const { reponse, ...reste } = data as Omit<Partage, "answer_markdown"> & { reponse: string };
  return { ...reste, answer_markdown: reponse };
}

// ---------------------------------------------------------------- Ce que montre l'image (fonctions pures, testées)

const EMOJIS = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\uFE0F\u200D]/gu;
/** Phrase de prudence : recensement partiel, estimation, projection. Elle doit toujours figurer sur l'image. */
const RESERVE = /⚠|partiel|partial|estim|collaborati|projection|جزئي|تقدير|إسقاط/i;

/** Lien vers une fiche posé en fin de phrase : c'est une citation (la source est déjà écrite sur l'image), pas le sujet. */
const CITATION = /([^\n]{25,}?)[ \t]*\[(?:\\.|[^\]\\])*\]\(https?:\/\/(?:www\.)?data-dz\.com\/datasets\/[^)]*\)(?=[ \t]*(?:[.!?;,…)]|$))/gm;

/** Lignes de tableau : en-tête et trait retirés, une ligne devient « • Oran : 137 ». */
function sansTableaux(markdown: string): string {
  const lignes = markdown.split("\n");
  const trait = (ligne: string | undefined) => ligne !== undefined && ligne.includes("|") && /^[\s:|-]+$/.test(ligne) && ligne.includes("-");
  return lignes
    .filter((ligne, i) => !trait(ligne) && !(ligne.includes("|") && trait(lignes[i + 1])))
    .map((ligne) => (/^\s*\|.*\|\s*$/.test(ligne) ? `• ${ligne.split("|").map((cellule) => cellule.trim()).filter(Boolean).join(" : ")}` : ligne))
    .join("\n");
}

/** Markdown → texte simple : liens réduits à leur titre, sans citations, ni gras, ni émojis. */
export function texteSimple(markdown: string): string {
  return sansTableaux(markdown)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(CITATION, "$1")
    .replace(/\[((?:\\.|[^\]\\])*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/\*\*|__|`/g, "")
    .replace(/\\([[\]\\])/g, "$1")
    .replace(EMOJIS, "")
    .replace(/[^\S\n\u00a0\u202f]+/g, " ")
    .replace(/^ +| +$/gm, "")
    .trim();
}

export interface ContenuCarte {
  /** Ce qui s'écrit en très grand (« 137 pharmacies »), ou `null` si la réponse n'a pas un seul chiffre clé. */
  vedette: string | null;
  lignes: string[];
  reserve: string | null;
}

export function contenuCarte(markdown: string): ContenuCarte {
  const paragraphes = markdown.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const indiceReserve = paragraphes.findIndex((p, i) => i > 0 && RESERVE.test(p) && !/^\s*(?:[|\-*]|\d+\.)/.test(p));
  const premier = paragraphes[0] ?? "";
  const gras = /^\s*(?:[|\-*] |\d+\.)/.test(premier) ? [] : [...premier.matchAll(/\*\*([^*]+)\*\*/g)].map((trouve) => texteSimple(trouve[1])).filter((texte) => texte.length > 0 && texte.length <= 40);
  // Une année seule n'est pas le chiffre de la réponse.
  const chiffres = gras.filter((texte) => /\d/.test(texte) && !/^(?:19|20)\d\d$/.test(texte));
  const vedette = chiffres.length === 1 ? chiffres[0] : chiffres.length === 0 && gras.length === 1 ? gras[0] : null;
  const lignes = paragraphes
    .filter((_, i) => i !== indiceReserve)
    .flatMap((p) => texteSimple(p).split("\n"))
    .map((ligne) => ligne.trim())
    .filter(Boolean);
  return { vedette, lignes, reserve: indiceReserve < 0 ? null : texteSimple(paragraphes[indiceReserve]).replace(/\n+/g, " ") };
}

// ---------------------------------------------------------------- Page lue par les robots des réseaux sociaux

const echapper = (texte: string) => texte.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const couper = (texte: string, max: number) => (texte.length <= max ? texte : `${texte.slice(0, max - 1).trimEnd()}…`);
const LOCALES: Record<LangueDjazAI, string> = { fr: "fr_FR", en: "en_US", ar: "ar_DZ" };

export const urlPartage = (partage: Pick<Partage, "id" | "langue">) => `${URL_SITE}/djazai/answers/${partage.id}?lng=${partage.langue}`;
export const urlImagePartage = (id: string, format?: "post") => `${lireConfig().URL_API}/v1/assistant/shared/${id}/preview.png${format ? `?format=${format}` : ""}`;

export function pageRobots(partage: Partage): string {
  const titre = couper(partage.question, 110);
  // Toute la réponse, réserve comprise ; coupée, la réserve passe devant.
  const { lignes, reserve } = contenuCarte(partage.answer_markdown);
  const texte = lignes.join(" ");
  const description = couper([couper(texte, reserve ? 130 : 200), reserve].filter(Boolean).join(" "), 260);
  const url = urlPartage(partage);
  const image = urlImagePartage(partage.id);
  const balises: [string, string, string][] = [
    ["property", "og:type", "article"],
    ["property", "og:site_name", "DjazAI · data-dz"],
    ["property", "og:title", titre],
    ["property", "og:description", description],
    ["property", "og:url", url],
    ["property", "og:locale", LOCALES[partage.langue]],
    ["property", "og:image", image],
    ["property", "og:image:type", "image/png"],
    ["property", "og:image:width", "1200"],
    ["property", "og:image:height", "630"],
    ["property", "og:image:alt", titre],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", titre],
    ["name", "twitter:description", description],
    ["name", "twitter:image", image],
    ["name", "description", description],
    ["name", "robots", "noindex"],
  ];
  return `<!doctype html>
<html lang="${partage.langue}"${partage.langue === "ar" ? ' dir="rtl"' : ""}>
<head>
<meta charset="utf-8">
<title>${echapper(titre)} · DjazAI</title>
${balises.map(([attribut, nom, valeur]) => `<meta ${attribut}="${nom}" content="${echapper(valeur)}">`).join("\n")}
<meta http-equiv="refresh" content="0; url=${echapper(url)}">
</head>
<body><p><a href="${echapper(url)}">${echapper(titre)}</a> · DjazAI</p></body>
</html>
`;
}
