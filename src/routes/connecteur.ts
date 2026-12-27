import type { McpHttpHandler } from "@modelcontextprotocol/server";
import { Hono } from "hono";
import { sansCache } from "../lib/cache-http.js";
import { URL_SITE } from "../lib/catalogue.js";
import { appelerConnecteur, INSTRUCTIONS, OUTILS_CONNECTEUR } from "../lib/connecteur.js";
import { accesApi } from "../lib/djazai/acces.js";
import { ErreurApi } from "../lib/erreurs.js";
import { limiteDebit } from "../middleware/limite-debit.js";
import type { EnvApp } from "../types.js";

/** `POST /mcp` : connecteur data-dz pour les assistants IA (Model Context Protocol, sans état ni connexion). */
export const routesConnecteur = new Hono<EnvApp>();

const CHEMINS = ["/mcp", "/mcp/"];
/** Une question tient en quelques centaines d'octets. */
const TAILLE_MAX_CORPS = 64 * 1024;

let gestionnaire: Promise<McpHttpHandler> | null = null;

/** Bibliothèque chargée au premier appel : le reste de l'API n'en a pas besoin pour démarrer. */
async function creerGestionnaire(): Promise<McpHttpHandler> {
  const { createMcpHandler, McpServer } = await import("@modelcontextprotocol/server");
  return createMcpHandler(
    () => {
      const serveur = new McpServer(
        {
          name: "data-dz",
          title: "data-dz : l'Algérie en données",
          version: "1.0.0",
          websiteUrl: URL_SITE,
          icons: [{ src: "https://www.data-dz.com/icon-512.png", mimeType: "image/png", sizes: ["512x512"] }],
        },
        { instructions: INSTRUCTIONS, capabilities: { tools: { listChanged: false } } }
      );
      for (const outil of OUTILS_CONNECTEUR) {
        serveur.registerTool(
          outil.nom,
          {
            title: outil.titre,
            description: outil.description,
            inputSchema: outil.entree,
            annotations: { title: outil.titre, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
          },
          async (entree) => {
            const { texte, erreur } = await appelerConnecteur(accesApi, outil.nom, entree);
            // Outil et issue seulement : ni question, ni adresse.
            console.info(`connecteur ${outil.nom} ${erreur ? "erreur" : "ok"}`);
            return { content: [{ type: "text" as const, text: texte }], ...(erreur ? { isError: true } : {}) };
          }
        );
      }
      return serveur;
    },
    { responseMode: "json", onerror: (erreur) => console.warn("Connecteur :", erreur.message) }
  );
}

routesConnecteur.on("POST", CHEMINS, limiteDebit("connecteur"), async (c) => {
  sansCache(c);
  const corps = await c.req.text();
  if (Buffer.byteLength(corps) > TAILLE_MAX_CORPS) throw new ErreurApi(413, "too_large", "Requête trop longue.");
  let message: unknown;
  try {
    message = JSON.parse(corps);
  } catch {
    message = null;
  }
  // Un lot contournerait la limite de débit ; un abonnement garderait la fonction ouverte alors que rien ne change en direct.
  if (Array.isArray(message)) return c.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batches are not supported." } }, 400);
  const { method, id } = (message ?? {}) as { method?: unknown; id?: unknown };
  if (method === "subscriptions/listen") return c.json({ jsonrpc: "2.0", id: id ?? null, error: { code: -32601, message: "Method not found" } }, 404);

  gestionnaire ??= creerGestionnaire().catch((erreur) => {
    gestionnaire = null;
    throw erreur;
  });
  const { fetch: servir } = await gestionnaire;
  const reponse = await servir(new Request(c.req.url, { method: "POST", headers: c.req.raw.headers, body: corps, signal: c.req.raw.signal }));
  return c.newResponse(reponse.body, reponse);
});

/** Ouvert dans un navigateur : la page de l'API. Un assistant qui demande un flux reçoit la réponse prévue par le protocole. */
routesConnecteur.on(["GET", "DELETE"], CHEMINS, (c) => {
  sansCache(c);
  if (c.req.method === "GET" && c.req.header("accept")?.includes("text/html")) return c.redirect(`${URL_SITE}/api`, 302);
  c.header("Allow", "POST");
  return c.json({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "Method not allowed." } }, 405);
});
