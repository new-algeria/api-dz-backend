import { ErreurApi } from "./erreurs.js";

export interface Email {
  sujet: string;
  html: string;
  texte: string;
}

/** Envoie un email par l'API Resend ; la clé d'idempotence empêche un doublon (deux onglets, workflow relancé). */
export async function envoyerParResend(cle: string, expediteur: string, destinataire: string, email: Email, idempotence: string) {
  const reponse = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json", "Idempotency-Key": idempotence },
    body: JSON.stringify({ from: expediteur, to: [destinataire], subject: email.sujet, html: email.html, text: email.texte }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!reponse.ok) {
    console.error("email: Resend a refusé l'envoi", reponse.status, await reponse.text().catch(() => ""));
    throw new ErreurApi(502, "email_failed", "L'email n'a pas pu être envoyé.");
  }
}
