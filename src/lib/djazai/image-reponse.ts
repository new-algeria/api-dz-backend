import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import type { LangueDjazAI } from "./langue.js";
import { contenuCarte, texteSimple, type Partage } from "./partage.js";

/**
 * Image d'une réponse partagée : « lien » (1200 × 630, aperçu des réseaux sociaux) ou « post » (1080 × 1350, à publier
 * soi-même). Dessinée en SVG puis rendue par resvg, qui sait lier les lettres arabes et mélanger les sens de lecture
 * (ce que ne fait pas satori, utilisé pour l'aperçu des fiches). Chargé à la demande : module natif.
 */
export type FormatImage = "lien" | "post";

const FORMATS = {
  lien: { l: 1200, h: 630, marge: 64, question: 34, vedette: 92, texte: 30, reserve: 21, pied: 22, logo: 58, lignesQuestion: 2, lignesTexte: 6, lignesReserve: 2 },
  post: { l: 1080, h: 1350, marge: 80, question: 54, vedette: 132, texte: 44, reserve: 30, pied: 28, logo: 84, lignesQuestion: 4, lignesTexte: 11, lignesReserve: 4 },
} as const;

const TEXTES: Record<LangueDjazAI, { source: string; ia: string; calcul: string }> = {
  fr: { source: "Source : ", ia: "Réponse rédigée par une IA, à vérifier avec la source", calcul: "Calculé à partir des données ouvertes de data-dz" },
  en: { source: "Source: ", ia: "Answer written by an AI, check it against the source", calcul: "Computed from data-dz open data" },
  ar: { source: "المصدر: ", ia: "إجابة كتبها ذكاء اصطناعي، تحقّق منها في المصدر", calcul: "محسوبة من البيانات المفتوحة لـ data-dz" },
};

const POLICES = ["inter-400.ttf", "inter-700.ttf", "plex-arabe-400.ttf", "plex-arabe-700.ttf"];

let ressources: Promise<{ polices: string[]; logo: string }> | undefined;
/** resvg ne lit une police que par son chemin : elles sont lues avec le code (donc livrées avec lui), puis posées dans /tmp. */
function chargerRessources() {
  ressources ??= (async () => {
    const [inter400, inter700, arabe400, arabe700, logo] = await Promise.all([
      readFile(new URL("../../../assets/inter-400.ttf", import.meta.url)),
      readFile(new URL("../../../assets/inter-700.ttf", import.meta.url)),
      readFile(new URL("../../../assets/plex-arabe-400.ttf", import.meta.url)),
      readFile(new URL("../../../assets/plex-arabe-700.ttf", import.meta.url)),
      readFile(new URL("../../../assets/logo-djazai.png", import.meta.url)),
    ]);
    const dossier = await mkdtemp(join(tmpdir(), "djazai-polices-"));
    const polices = await Promise.all(
      [inter400, inter700, arabe400, arabe700].map(async (octets, i) => {
        const chemin = join(dossier, POLICES[i]);
        await writeFile(chemin, octets);
        return chemin;
      })
    );
    return { polices, logo: `data:image/png;base64,${logo.toString("base64")}` };
  })();
  ressources.catch(() => (ressources = undefined));
  return ressources;
}

const echapper = (texte: string) => texte.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Coupe un texte en lignes qui tiennent dans `largeur` ; la dernière finit par « … » s'il en reste. */
export function enLignes(texte: string, largeur: number, max: number, mesurer: (texte: string) => number): string[] {
  const lignes: string[] = [];
  let courante = "";
  const mots = texte.split(/[ \n]+/).filter(Boolean);
  for (let i = 0; i < mots.length; i++) {
    const essai = courante ? `${courante} ${mots[i]}` : mots[i];
    if (!courante || mesurer(essai) <= largeur) {
      courante = essai;
      continue;
    }
    if (lignes.length === max - 1) {
      let fin = `${courante}…`;
      while (mesurer(fin) > largeur && courante.includes(" ")) {
        courante = courante.slice(0, courante.lastIndexOf(" "));
        fin = `${courante}…`;
      }
      return [...lignes, fin];
    }
    lignes.push(courante);
    courante = mots[i];
  }
  return courante ? [...lignes, courante] : lignes;
}

export async function imageReponse(partage: Partage, sources: string[], format: FormatImage): Promise<Uint8Array> {
  const { polices, logo } = await chargerRessources();
  const f = FORMATS[format];
  const rtl = partage.langue === "ar";
  const mots = TEXTES[partage.langue];
  // La police principale décide de la graisse : l'arabe passe d'abord par la sienne.
  const famille = rtl ? "IBM Plex Sans Arabic, Inter" : "Inter, IBM Plex Sans Arabic";
  const options = { font: { fontFiles: polices, loadSystemFonts: false, defaultFontFamily: "Inter" } };
  // Isolation de sens (RLI … PDI) : sans elle, une ligne arabe qui contient « data-dz » serait remise dans le désordre.
  // Espaces insécables ordinaires : « 3 808 » reste un seul nombre dans une ligne arabe.
  const preparer = (texte: string) => {
    const propre = echapper(texte.replace(/\u202f/g, "\u00a0"));
    return rtl ? `\u2067${propre}\u2069` : propre;
  };
  const balise = (texte: string, x: number, y: number, taille: number, gras: boolean, couleur: string, ancre: "start" | "end" | "middle") =>
    `<text x="${x}" y="${y}" text-anchor="${ancre}" font-family="${famille}" font-weight="${gras ? 700 : 400}" font-size="${taille}" fill="${couleur}">${preparer(texte)}</text>`;
  const mesure = (taille: number, gras: boolean) => (texte: string) =>
    new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="300">${balise(texte, 10, 200, taille, gras, "#fff", "start")}</svg>`, options).getBBox()?.width ?? 0;

  const largeur = f.l - 2 * f.marge;
  const debut = rtl ? f.l - f.marge : f.marge;
  const fin = rtl ? f.marge : f.l - f.marge;
  const elements: string[] = [];

  // En-tête : logo et nom.
  const hautLogo = f.marge * 0.75;
  elements.push(`<image href="${logo}" x="${rtl ? f.l - f.marge - f.logo : f.marge}" y="${hautLogo}" width="${f.logo}" height="${f.logo}"/>`);
  const tailleNom = f.logo * 0.6;
  const yNom = hautLogo + f.logo * 0.71;
  const nom = `<text x="${rtl ? f.l - f.marge - f.logo - 16 : f.marge + f.logo + 16}" y="${yNom}" text-anchor="${rtl ? "end" : "start"}" font-family="Inter" font-weight="700" font-size="${tailleNom}" fill="#ffffff">Djaz<tspan fill="#5aa2ff">AI</tspan></text>`;
  elements.push(nom);

  // Pied : source, nature de la réponse, adresse.
  const nomsSources = [...new Set(sources)].slice(0, 2).join(" · ");
  const yPied = f.h - f.marge * 0.8;
  elements.push(
    `<text x="${fin}" y="${yNom}" text-anchor="${rtl ? "start" : "end"}" font-family="Inter" font-weight="700" font-size="${tailleNom * 0.62}" fill="#ffffff">data<tspan fill="#34d399">-dz</tspan><tspan fill="#ffffff">.com</tspan></text>`
  );
  const nature = partage.ia ? mots.ia : mots.calcul;
  if (nomsSources) elements.push(balise(enLignes(`${mots.source}${nomsSources}`, largeur, 1, mesure(f.pied, true))[0], debut, yPied - f.pied * 1.5, f.pied, true, "#dbeafe", rtl ? "end" : "start"));
  elements.push(balise(nature, debut, yPied, f.pied * 0.88, false, "#93b4dd", rtl ? "end" : "start"));

  // Corps : question, vedette, texte, réserve. Le texte cède la place, jamais la réserve.
  const { vedette, lignes, reserve } = contenuCarte(partage.answer_markdown);
  type Bloc = { texte: string; taille: number; gras: boolean; couleur: string; avant: number };
  const ancre = rtl ? "end" : "start";
  const bloc = (textes: string[], taille: number, gras: boolean, couleur: string, avant: number): Bloc[] =>
    textes.map((texte, i) => ({ texte, taille, gras, couleur, avant: i === 0 ? avant : 0 }));
  const hauteur = (blocs: Bloc[]) => blocs.reduce((somme, b) => somme + b.avant + b.taille * 1.32, 0);

  const question = bloc(enLignes(texteSimple(partage.question), largeur, f.lignesQuestion, mesure(f.question, false)), f.question, false, "#bcd4f5", 0);
  let tailleVedette: number = f.vedette;
  if (vedette) {
    const l = mesure(tailleVedette, true)(vedette);
    if (l > largeur) tailleVedette = Math.floor((tailleVedette * largeur) / l);
  }
  const grande = vedette ? bloc([vedette], tailleVedette, true, "#ffffff", f.question * 0.35) : [];
  const basse = reserve ? bloc(enLignes(reserve, largeur - 28, f.lignesReserve, mesure(f.reserve, false)), f.reserve, false, "#fcd34d", f.texte * 0.7) : [];
  const haut = hautLogo + f.logo + f.marge * 0.55;
  const bas = yPied - f.pied * 2.9;
  const reste = bas - haut - hauteur(question) - hauteur(grande) - hauteur(basse) - f.texte * 0.5;
  // Une liste qui déborde s'écrit un peu plus petit ; si elle déborde encore, elle est coupée et le dit (« … »).
  let milieu: Bloc[] = [];
  for (const taille of [f.texte, Math.round(f.texte * 0.87), Math.round(f.texte * 0.75)]) {
    const permises = Math.max(1, Math.min(f.lignesTexte, Math.floor(reste / (taille * 1.32))));
    const corps: string[] = [];
    let coupe = false;
    lignes.forEach((ligne) => {
      if (corps.length >= permises) coupe = true;
      else corps.push(...enLignes(ligne, largeur, permises - corps.length, mesure(taille, false)));
    });
    coupe ||= corps.at(-1)?.endsWith("…") ?? false;
    if (coupe && !corps.at(-1)!.endsWith("…")) corps[corps.length - 1] += " …";
    milieu = bloc(corps, taille, false, "#e5efff", f.texte * 0.5);
    if (!coupe) break;
  }
  const blocs = [...question, ...grande, ...milieu, ...basse];
  // Centré dans la place libre, un peu plus haut que le milieu.
  let y = haut + Math.max(0, bas - haut - hauteur(blocs)) * 0.42;
  const debutReserve = blocs.length - basse.length;
  blocs.forEach((b, i) => {
    y += b.avant;
    const dansReserve = i >= debutReserve;
    if (dansReserve && i === debutReserve) {
      elements.push(`<rect x="${rtl ? debut - 5 : debut}" y="${y + b.taille * 0.12}" width="5" height="${hauteur(basse) - b.avant - b.taille * 0.1}" rx="2.5" fill="#f59e0b"/>`);
    }
    elements.push(balise(b.texte, dansReserve ? debut + (rtl ? -22 : 22) : debut, y + b.taille * 1.02, b.taille, b.gras, b.couleur, ancre));
    y += b.taille * 1.32;
  });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${f.l}" height="${f.h}" viewBox="0 0 ${f.l} ${f.h}">
<defs><linearGradient id="fond" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#071325"/><stop offset="0.6" stop-color="#0c2547"/><stop offset="1" stop-color="#12386b"/></linearGradient>
<radialGradient id="halo" cx="${rtl ? 0.1 : 0.9}" cy="0.05" r="0.7"><stop offset="0" stop-color="#2f80ed" stop-opacity="0.45"/><stop offset="1" stop-color="#2f80ed" stop-opacity="0"/></radialGradient></defs>
<rect width="100%" height="100%" fill="url(#fond)"/><rect width="100%" height="100%" fill="url(#halo)"/>
${elements.join("\n")}
<rect x="0" y="${f.h - 8}" width="${f.l}" height="8" fill="#2f80ed"/>
</svg>`;
  return new Resvg(svg, options).render().asPng();
}
