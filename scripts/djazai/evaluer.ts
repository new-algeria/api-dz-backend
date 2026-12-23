import { lireConfig } from "../../src/config.js";
import { repondreSansModele } from "../../src/lib/djazai/chiffres.js";
import { chiffresSansSource, demanderAuModele } from "../../src/lib/djazai/conversation.js";
import { appelerFournisseur, coutDe } from "../../src/lib/djazai/fournisseur.js";
import { accesPublic } from "./acces-public.js";
import { QUESTIONS, type QuestionEvaluee } from "./questions.js";

/**
 * Pose les questions de `questions.ts` et contrôle les réponses : `npx tsx scripts/djazai/evaluer.ts [--sans-ia] [filtre]`.
 * `--sans-ia` ne vérifie que l'aiguillage et les réponses directes, sans rien dépenser. Sinon il faut `OPENAI_API_KEY`
 * (ou `DJAZAI_URL`) ; l'essai s'arrête à 0,50 $.
 */
Object.entries({ SUPABASE_URL: "https://inutilise.supabase.co", SUPABASE_PUBLISHABLE_KEY: "inutilise", R2_ACCOUNT_ID: "x", R2_ACCESS_KEY_ID: "x", R2_SECRET_ACCESS_KEY: "x" })
  .forEach(([nom, valeur]) => (process.env[nom] ??= valeur));

const PLAFOND_ESSAI = 0.5;
const sansIa = process.argv.includes("--sans-ia");
const filtre = process.argv.slice(2).find((argument) => !argument.startsWith("--"))?.toLowerCase();

function defauts(attendu: QuestionEvaluee, mode: string, reponse: { markdown: string; slugs: string[]; images: string[] } | null): string[] {
  const liste: string[] = [];
  if (mode !== attendu.mode) liste.push(`mode ${mode} au lieu de ${attendu.mode}`);
  if (!reponse) return liste;
  // Donnée attendue pas encore publiée : rien à contrôler de plus.
  if (attendu.slugs && !attendu.slugs.some((slug) => publiees.has(slug))) return liste;
  if (attendu.slugs && !attendu.slugs.some((slug) => reponse.slugs.includes(slug))) liste.push(`source attendue : ${attendu.slugs.join(" ou ")}`);
  for (const motif of attendu.contient ?? []) if (!motif.test(reponse.markdown)) liste.push(`absent : ${motif}`);
  for (const motif of attendu.sans ?? []) if (motif.test(reponse.markdown)) liste.push(`interdit : ${motif}`);
  if (attendu.image && reponse.images.length === 0) liste.push("aucune image");
  return liste;
}

const publiees = new Set((await accesPublic.catalogue()).map((donnee) => donnee.slug));
const choisies = QUESTIONS.filter((q) => !filtre || q.question.toLowerCase().includes(filtre));
let total = 0;
let ecarts = 0;

async function poser(attendu: QuestionEvaluee): Promise<void> {
  const debut = Date.now();
  const directe = await repondreSansModele(attendu.question, undefined, accesPublic);
  let liste: string[];
  let detail = "";
  if (directe || sansIa) {
    liste = defauts(attendu, directe ? "directe" : "modele", directe);
    detail = directe?.markdown.slice(0, 160).replace(/\n+/g, " ⏎ ") ?? "(au modèle)";
  } else {
    if (total > PLAFOND_ESSAI) {
      console.log(`– ${attendu.question}\n  non posée : ${PLAFOND_ESSAI} $ dépensés`);
      return;
    }
    let cout = 0;
    try {
      const r = await demanderAuModele(accesPublic, appelerFournisseur, { question: attendu.question, historique: [], slugsPrecedents: [] }, (usage) => {
        cout += coutDe(usage, lireConfig());
      });
      liste = defauts(attendu, "modele", r);
      detail = `${r.markdown}\n  ${r.outils.map((outil) => `${outil.nom}(${outil.arguments}) → ${outil.resultat.slice(0, 200)}`).join("\n  ")}\n  sources ${r.slugs.join(", ")} · images ${r.images.join(", ")} · ${r.usage.entree} (${r.usage.cache} en cache) + ${r.usage.sortie} jetons · ${cout.toFixed(5)} $ · ${((Date.now() - debut) / 1000).toFixed(1)} s`;
      const aRelire = chiffresSansSource(r.markdown, attendu.question + r.outils.map((outil) => outil.resultat).join(" "));
      if (aRelire.length > 0) detail += `\n  chiffres à relire : ${aRelire.join(", ")}`;
    } catch (erreur) {
      liste = [`erreur ${(erreur as { code?: string }).code ?? erreur}`];
    }
    total += cout;
  }
  if (liste.length > 0) ecarts++;
  console.log(`${liste.length === 0 ? "✓" : "✗"} ${attendu.question}\n  ${detail}${liste.length > 0 ? `\n  → ${liste.join(" ; ")}` : ""}`);
}

// Quatre questions à la fois : l'essai complet tient en une à deux minutes.
const file = [...choisies];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let attendu = file.shift(); attendu; attendu = file.shift()) await poser(attendu);
}));
console.log(`\n${choisies.length - ecarts} / ${choisies.length} conformes · ${total.toFixed(4)} $`);
