import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Résumé du lundi : la semaine écoulée (lundi 00:00 → lundi 00:00, heure d'Alger) comparée à la précédente,
 * envoyé à EMAIL_ADMIN. Les chiffres viennent des fonctions analytics_* de la base (migration data-dz
 * 20261207000046, qui les ouvre au service_role) ; aucun calcul n'invente de valeur : une section sans donnée est omise.
 */

const JOUR = 86_400_000;
/** L'Algérie reste à UTC+1 toute l'année (pas d'heure d'été). */
const DECALAGE_ALGER = 60 * 60 * 1000;
const SITE = "https://data-dz.com";

export interface Semaine {
  debut: Date;
  fin: Date;
}

/** Semaine complète qui précède `maintenant` : du lundi 00:00 au lundi suivant 00:00, heure d'Alger. */
export function semaineEcoulee(maintenant = new Date()): Semaine {
  const local = new Date(maintenant.getTime() + DECALAGE_ALGER);
  const jourIso = (local.getUTCDay() + 6) % 7; // 0 = lundi
  const lundiLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - jourIso * JOUR;
  const fin = new Date(lundiLocal - DECALAGE_ALGER);
  return { debut: new Date(fin.getTime() - 7 * JOUR), fin };
}

export const semainePrecedente = ({ debut }: Semaine): Semaine => ({ debut: new Date(debut.getTime() - 7 * JOUR), fin: debut });

export interface DonneePeriode {
  slug: string;
  titre: Record<string, string> | null;
  vues: number;
  telechargements: number;
}

export interface ChiffresHebdo {
  semaine: Semaine;
  donnees: DonneePeriode[];
  donneesAvant: DonneePeriode[];
  inscrits: number;
  inscritsActifs: number;
  membresActifs: number;
  recherches: { terme: string; nombre: number }[];
  totalMembres: number | null;
}

const nombre = (valeur: unknown) => (typeof valeur === "number" ? valeur : Number(valeur ?? 0) || 0);

async function rpc<T>(client: SupabaseClient, nom: string, parametres: Record<string, unknown>): Promise<T[]> {
  const { data, error } = await client.rpc(nom, parametres);
  if (error) {
    console.error(`resume-hebdo: ${nom} a échoué`, error.code, error.message);
    throw error;
  }
  return (data as T[] | null) ?? [];
}

/** Lit les chiffres de la semaine avec la clé secrète (fonctions analytics_* ouvertes au service_role). */
export async function chargerChiffresHebdo(client: SupabaseClient, semaine: Semaine): Promise<ChiffresHebdo> {
  const avant = semainePrecedente(semaine);
  const bornes = (s: Semaine) => ({ p_debut: s.debut.toISOString(), p_fin: s.fin.toISOString() });
  const lireDonnees = async (s: Semaine) =>
    (await rpc<DonneePeriode>(client, "analytics_donnees", bornes(s))).map((d) => ({ ...d, vues: nombre(d.vues), telechargements: nombre(d.telechargements) }));

  const [donnees, donneesAvant, membres, recherches, total] = await Promise.all([
    lireDonnees(semaine),
    lireDonnees(avant),
    rpc<{ inscrits: unknown; inscrits_actifs: unknown; actifs: unknown }>(client, "analytics_membres", bornes(semaine)),
    rpc<{ terme: string; nombre: unknown }>(client, "analytics_recherches", { ...bornes(semaine), p_limite: 8 }),
    client.from("profils").select("id", { count: "exact", head: true }),
  ]);
  return {
    semaine,
    donnees,
    donneesAvant,
    inscrits: membres.reduce((s, m) => s + nombre(m.inscrits), 0),
    inscritsActifs: membres.reduce((s, m) => s + nombre(m.inscrits_actifs), 0),
    // Une seule semaine : la ligne de cette semaine donne les membres distincts qui ont téléchargé.
    membresActifs: membres.reduce((s, m) => Math.max(s, nombre(m.actifs)), 0),
    recherches: recherches.map((r) => ({ terme: r.terme, nombre: nombre(r.nombre) })),
    totalMembres: total.error ? null : (total.count ?? null),
  };
}

const totaux = (donnees: DonneePeriode[]) =>
  donnees.reduce((t, d) => ({ vues: t.vues + d.vues, telechargements: t.telechargements + d.telechargements }), { vues: 0, telechargements: 0 });

/** Évolution en %, `null` sans base de comparaison. */
export function evolution(actuel: number, precedent: number): number | null {
  return precedent > 0 ? Math.round(((actuel - precedent) / precedent) * 100) : null;
}

const titreFr = (d: DonneePeriode) => d.titre?.fr || d.titre?.en || d.slug;
const fr = (n: number) => new Intl.NumberFormat("fr-FR").format(n).replace(/ /g, " ");
const echapper = (texte: string) =>
  texte.replace(/[&<>"']/g, (caractere) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[caractere]!);

const texteEvolution = (valeur: number | null) => (valeur === null ? "" : ` (${valeur > 0 ? "+" : ""}${valeur} % vs semaine précédente)`);

/** Sujet, HTML (tableaux, couleurs du site) et texte du résumé. Les titres et termes cherchés sont échappés. */
export function construireResumeHebdo(chiffres: ChiffresHebdo): { sujet: string; html: string; texte: string } {
  const t = totaux(chiffres.donnees);
  const tAvant = totaux(chiffres.donneesAvant);
  const evolVues = evolution(t.vues, tAvant.vues);
  const evolTelech = evolution(t.telechargements, tAvant.telechargements);
  const top = chiffres.donnees
    .filter((d) => d.telechargements > 0)
    .sort((a, b) => b.telechargements - a.telechargements || b.vues - a.vues)
    .slice(0, 5);
  const precedents = new Map(chiffres.donneesAvant.map((d) => [d.slug, d.telechargements]));
  const hausses = chiffres.donnees
    .map((d) => ({ ...d, gain: d.telechargements - (precedents.get(d.slug) ?? 0) }))
    .filter((d) => d.gain > 0)
    .sort((a, b) => b.gain - a.gain)
    .slice(0, 3);
  const jours = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Africa/Algiers" });
  const periode = `du ${jours.format(chiffres.semaine.debut)} au ${jours.format(new Date(chiffres.semaine.fin.getTime() - 1))}`;

  const sujet = `📊 data-dz, ta semaine : ${fr(t.telechargements)} téléchargements, ${fr(chiffres.inscrits)} inscrits`;
  const chiffresCles: [string, string][] = [
    ["Vues des fiches", `${fr(t.vues)}${texteEvolution(evolVues)}`],
    ["Téléchargements", `${fr(t.telechargements)}${texteEvolution(evolTelech)}`],
    ["Nouveaux inscrits", `${fr(chiffres.inscrits)}${chiffres.inscrits > 0 ? ` (dont ${fr(chiffres.inscritsActifs)} ont déjà téléchargé)` : ""}`],
    ["Membres qui ont téléchargé", fr(chiffres.membresActifs)],
    ...(chiffres.totalMembres !== null ? ([["Membres au total", fr(chiffres.totalMembres)]] as [string, string][]) : []),
  ];

  const texte = [
    `Ta semaine sur data-dz (${periode}, heure d'Alger)`,
    "",
    ...chiffresCles.map(([cle, valeur]) => `${cle} : ${valeur}`),
    ...(top.length ? ["", "Les plus téléchargées :", ...top.map((d, i) => `${i + 1}. ${titreFr(d)} : ${fr(d.telechargements)}`)] : []),
    ...(hausses.length ? ["", "En hausse :", ...hausses.map((d) => `- ${titreFr(d)} : +${fr(d.gain)}`)] : []),
    ...(chiffres.recherches.length ? ["", "Cherché sans résultat :", chiffres.recherches.map((r) => `${r.terme} (${fr(r.nombre)})`).join(", ")] : []),
    "",
    `Tout le détail : ${SITE}/admin/analytics?period=7j`,
  ].join("\n");

  const ligne = (cle: string, valeur: string) =>
    `<tr><td style="padding:6px 12px 6px 0;color:#5b6470;vertical-align:top">${echapper(cle)}</td><td style="padding:6px 0;font-weight:bold">${echapper(valeur)}</td></tr>`;
  const section = (titre: string, contenu: string) =>
    `<tr><td style="padding:4px 28px 16px"><p style="margin:0 0 8px;font-size:13px;font-weight:bold;text-transform:uppercase;letter-spacing:.04em;color:#0d8a59">${echapper(titre)}</p>${contenu}</td></tr>`;
  const liste = (elements: string[]) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px">${elements.join("")}</table>`;

  const html = `<!doctype html>
<html lang="fr">
<body style="margin:0;padding:24px;background:#f4f6ef;font-family:Arial,Helvetica,sans-serif;color:#14171a">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px">
    <tr><td style="padding:24px 28px;background:#0d8a59;border-radius:16px 16px 0 0;color:#ffffff">
      <div style="font-size:20px;font-weight:bold">📊 Ta semaine sur data-dz</div>
      <div style="margin-top:4px;font-size:14px;opacity:.9">${echapper(periode)} · heure d'Alger</div>
    </td></tr>
    <tr><td style="padding:20px 28px 12px">${liste(chiffresCles.map(([cle, valeur]) => ligne(cle, valeur)))}</td></tr>
    ${top.length ? section("Les plus téléchargées", liste(top.map((d, i) => ligne(`${i + 1}.`, `${titreFr(d)} · ${fr(d.telechargements)}`)))) : ""}
    ${hausses.length ? section("En hausse", liste(hausses.map((d) => ligne("↗", `${titreFr(d)} · +${fr(d.gain)}`)))) : ""}
    ${
      chiffres.recherches.length
        ? section(
            "Cherché sans résultat",
            `<p style="margin:0;font-size:15px;line-height:1.8">${chiffres.recherches
              .map((r) => `<span style="display:inline-block;margin:0 6px 6px 0;padding:2px 10px;border-radius:999px;background:#eef2ea">${echapper(r.terme)} · ${fr(r.nombre)}</span>`)
              .join("")}</p>`
          )
        : ""
    }
    <tr><td style="padding:8px 28px 28px">
      <a href="${SITE}/admin/analytics?period=7j" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#0d8a59;color:#ffffff;text-decoration:none;font-weight:bold">Voir les statistiques</a>
    </td></tr>
  </table>
</body>
</html>`;

  return { sujet, html, texte };
}
