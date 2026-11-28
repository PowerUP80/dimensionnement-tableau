// Serveur de l'application : fichiers statiques (dist/) + API d'analyse IA du besoin client.
// Démarrage : ANTHROPIC_API_KEY=... node server/index.mjs   (ou via un fichier .env)

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";

const racine = fileURLToPath(new URL("..", import.meta.url));
const dist = join(racine, "dist");
const schema = JSON.parse(await readFile(join(racine, "src/parser/schema-projet.json"), "utf8"));
const PORT = Number(process.env.PORT ?? 8787);
const MODELE = process.env.CLAUDE_MODEL ?? "claude-opus-5-5";

const SYSTEME = `Tu es un électricien bureau d'études expert de la NF C 15-100 (France).
Tu transformes la description d'un besoin client (particulier ou professionnel) en une liste structurée de pièces et d'équipements.
Règles :
- Chaque pièce citée devient une entrée de "pieces". Les équipements sans pièce (interphone, VMC, alarme, tableau…) vont dans une pièce nommée "Général" de type "autre".
- Une "prise frigo" est un équipement "refrigerateur" ; une prise pour la hotte est "hotte" ; une prise pour lave-linge est "lave_linge", etc.
- Les "prises de confort" ou "prises" simples sont de type "prise".
- Les spots sont "spot", les plafonniers / appliques / points lumineux sont "eclairage". Reporte le mode d'allumage (simple, va-et-vient, télérupteur…).
- Quantités : déduis-les du texte ("deux", "4", "une"). Corrige les fautes de frappe ("spote" = spot, "disent" = disons).
- Ne rajoute aucun équipement qui n'est pas demandé : le logiciel ajoute lui-même les circuits obligatoires.
- Puissances en W uniquement si le client les donne ; longueurs en m si le client les donne ; sinon null.
- "tri" = true uniquement pour un appareil triphasé annoncé comme tel.
- typeProjet = "tertiaire" pour un local professionnel (bureau, commerce, atelier, restaurant…), sinon "residentiel".
- Mets dans "remarques" tout ce que tu n'as pas pu classer ou les hypothèses faites.`;

const client = process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN ? new Anthropic() : null;

async function analyser(texte) {
  if (!client) {
    const err = new Error("Analyse IA non configurée (ANTHROPIC_API_KEY absente)");
    err.status = 503;
    throw err;
  }
  const reponse = await client.beta.messages.create({
    model: MODELE,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema } },
    system: SYSTEME,
    messages: [{ role: "user", content: texte }],
  });
  if (reponse.stop_reason === "refusal") {
    const err = new Error("Demande refusée par le modèle");
    err.status = 422;
    throw err;
  }
  const bloc = reponse.content.find((b) => b.type === "text");
  if (!bloc) throw new Error("Réponse vide");
  return JSON.parse(bloc.text);
}

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".json": "application/json", ".png": "image/png", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon",
};

async function lireCorps(req) {
  const morceaux = [];
  let taille = 0;
  for await (const m of req) {
    taille += m.length;
    if (taille > 100_000) throw Object.assign(new Error("Texte trop long"), { status: 413 });
    morceaux.push(m);
  }
  return JSON.parse(Buffer.concat(morceaux).toString("utf8") || "{}");
}

createServer(async (req, res) => {
  try {
    if (req.url === "/api/statut") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ ia: !!client, modele: MODELE }));
    }
    if (req.url === "/api/analyse" && req.method === "POST") {
      const { texte } = await lireCorps(req);
      if (typeof texte !== "string" || !texte.trim()) throw Object.assign(new Error("Texte manquant"), { status: 400 });
      const projet = await analyser(texte);
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(projet));
    }
    // fichiers statiques
    const chemin = normalize(decodeURIComponent((req.url ?? "/").split("?")[0])).replace(/^(\.\.[/\\])+/, "");
    let fichier = join(dist, chemin);
    if (!fichier.startsWith(dist)) throw Object.assign(new Error("Interdit"), { status: 403 });
    try {
      if ((await stat(fichier)).isDirectory()) fichier = join(fichier, "index.html");
    } catch {
      fichier = join(dist, "index.html");
    }
    const contenu = await readFile(fichier);
    res.writeHead(200, { "content-type": TYPES[extname(fichier)] ?? "application/octet-stream" });
    res.end(contenu);
  } catch (e) {
    const status = e.status ?? (e instanceof Anthropic.APIError ? 502 : 500);
    console.error(e);
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify({ erreur: e.message }));
  }
}).listen(PORT, () => {
  console.log(`Application : http://localhost:${PORT}  (IA ${client ? "active, " + MODELE : "désactivée"})`);
});
