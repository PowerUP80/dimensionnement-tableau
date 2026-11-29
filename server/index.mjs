// Serveur de l'application : fichiers statiques (dist/) + API d'analyse IA du besoin client.
// Démarrage : ANTHROPIC_API_KEY=... node server/index.mjs   (ou via un fichier .env)

import { createServer } from "node:http";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { createHmac, timingSafeEqual } from "node:crypto";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
// Moteur de calcul compilé (npm run build) : il ne quitte jamais le serveur
import { analyserTexte, depuisIA, dimensionner, pdfDemande, resumer, validerProjet } from "../build/serveur/api.js";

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

// Demandes de devis : archivées sur disque, et envoyées par e-mail si un serveur SMTP est configuré
const DOSSIER_DEMANDES = process.env.DEMANDES_DIR ?? join(racine, "data/demandes");
const DESTINATAIRE = process.env.DEVIS_DESTINATAIRE; // ex. devis@power-up.fr
const SMTP_URL = process.env.SMTP_URL; // ex. smtps://utilisateur:motdepasse@smtp.exemple.fr
const EXPEDITEUR = process.env.SMTP_FROM ?? DESTINATAIRE;

async function enregistrerDemande(corps) {
  const { demande } = corps ?? {};
  const email = String(demande?.email ?? "").trim();
  if (!demande?.nom?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !demande?.consentement) {
    throw Object.assign(new Error("Coordonnées incomplètes"), { status: 400 });
  }
  const projet = validerProjet(corps.projet);
  const resultat = dimensionner(projet);
  const synthese = {
    circuits: resultat.circuits.length,
    differentiels: resultat.differentiels.length,
    abonnementKva: resultat.bilan.abonnementKva,
    coffret: resultat.coffret.reference,
  };
  const numero = `DDV-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  await mkdir(DOSSIER_DEMANDES, { recursive: true });
  const recu = new Date().toISOString();
  await writeFile(join(DOSSIER_DEMANDES, `${numero}.json`), JSON.stringify({ numero, recu, demande, projet, synthese, resultat }, null, 2));
  let pdfBuffer = null;
  try {
    pdfBuffer = Buffer.from(await pdfDemande(resultat, demande, numero));
    await writeFile(join(DOSSIER_DEMANDES, `${numero}.pdf`), pdfBuffer);
  } catch (e) {
    console.error(`PDF de la demande ${numero} non généré :`, e);
  }

  let envoyeParEmail = false;
  if (SMTP_URL && DESTINATAIRE) try {
    const { createTransport } = await import("nodemailer");
    const transport = createTransport(SMTP_URL);
    const lignes = [
      `Nouvelle demande de devis ${numero} (${demande.profil})`,
      "",
      `Client : ${demande.nom}${demande.societe ? " — " + demande.societe : ""}`,
      `E-mail : ${email}`,
      `Téléphone : ${demande.telephone || "—"}`,
      `Chantier : ${[demande.adresse, demande.codePostal, demande.ville].filter(Boolean).join(", ") || "—"}`,
      `Délai : ${demande.delai || "—"}`,
      `Message : ${demande.message || "—"}`,
      "",
      `Projet : ${projet?.nom ?? ""} — ${synthese?.circuits ?? "?"} circuits, ${synthese?.differentiels ?? "?"} ID, abonnement ${synthese?.abonnementKva ?? "?"} kVA`,
      "Le dossier complet (nomenclature, note de calcul, schémas) est en pièce jointe.",
    ];
    await transport.sendMail({
      from: EXPEDITEUR,
      to: DESTINATAIRE,
      replyTo: email,
      subject: `Demande de devis ${numero} — ${demande.nom}`,
      text: lignes.join("\n"),
      attachments: [
        ...(pdfBuffer ? [{ filename: `${numero}.pdf`, content: pdfBuffer }] : []),
        { filename: `${numero}.json`, content: JSON.stringify({ demande, projet, synthese, resultat }, null, 2) },
      ],
    });
    envoyeParEmail = true;
  } catch (e) {
    // la demande reste archivée : elle apparaît dans l'espace Power Up même si l'e-mail échoue
    console.error(`E-mail de la demande ${numero} non envoyé :`, e.message);
  }
  return { numero, envoyeParEmail };
}

const client = process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN ? new Anthropic() : null;

async function analyser(texte) {
  if (!client) {
    const { projet, nonReconnu } = analyserTexte(texte);
    return { projet, source: "locale", remarques: nonReconnu.length ? [`Non reconnu : « ${nonReconnu.join(" », « ")} »`] : [] };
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
  const { projet, remarques } = depuisIA(JSON.parse(bloc.text));
  return { projet, source: "ia", remarques };
}

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".json": "application/json", ".png": "image/png", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon",
};

// --- Espace Power Up : jeton signé (HMAC), sans base de données ---------------------------
const MOT_DE_PASSE_ADMIN = process.env.ADMIN_PASSWORD;
const SECRET = process.env.ADMIN_SECRET ?? (MOT_DE_PASSE_ADMIN ? createHmac("sha256", "power-up").update(MOT_DE_PASSE_ADMIN).digest("hex") : "");
const DUREE_JETON_MS = 12 * 3600 * 1000;

function signer(expire) {
  return createHmac("sha256", SECRET).update(String(expire)).digest("hex");
}
function creerJeton() {
  const expire = Date.now() + DUREE_JETON_MS;
  return `${expire}.${signer(expire)}`;
}
function jetonValide(req) {
  if (!SECRET) return false;
  const m = /^Bearer (\d+)\.([a-f0-9]{64})$/.exec(req.headers.authorization ?? "");
  if (!m || Number(m[1]) < Date.now()) return false;
  const attendu = Buffer.from(signer(m[1]), "hex");
  return timingSafeEqual(attendu, Buffer.from(m[2], "hex"));
}
function egal(a, b) {
  const x = createHmac("sha256", "cmp").update(a).digest();
  const y = createHmac("sha256", "cmp").update(b).digest();
  return timingSafeEqual(x, y);
}
const tentatives = new Map();
function exigerAdmin(req) {
  if (!jetonValide(req)) throw Object.assign(new Error("Accès réservé à Power Up"), { status: 401 });
}

async function listerDemandes() {
  let fichiers = [];
  try {
    fichiers = (await readdir(DOSSIER_DEMANDES)).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
  const demandes = await Promise.all(
    fichiers.map(async (f) => {
      const d = JSON.parse(await readFile(join(DOSSIER_DEMANDES, f), "utf8"));
      return {
        numero: d.numero, recu: d.recu, profil: d.demande?.profil, nom: d.demande?.nom, societe: d.demande?.societe,
        email: d.demande?.email, telephone: d.demande?.telephone,
        chantier: [d.demande?.adresse, d.demande?.codePostal, d.demande?.ville].filter(Boolean).join(", "),
        delai: d.demande?.delai, message: d.demande?.message, projet: d.projet?.nom,
        circuits: d.synthese?.circuits, differentiels: d.synthese?.differentiels, abonnementKva: d.synthese?.abonnementKva,
      };
    }),
  );
  return demandes.sort((a, b) => String(b.recu).localeCompare(String(a.recu)));
}

async function lireCorps(req) {
  const morceaux = [];
  let taille = 0;
  for await (const m of req) {
    taille += m.length;
    if (taille > 1_000_000) throw Object.assign(new Error("Texte trop long"), { status: 413 });
    morceaux.push(m);
  }
  return JSON.parse(Buffer.concat(morceaux).toString("utf8") || "{}");
}

createServer(async (req, res) => {
  try {
    if (req.url === "/api/statut") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ ia: !!client, modele: MODELE, espacePowerUp: !!MOT_DE_PASSE_ADMIN }));
    }
    if (req.url === "/api/admin/connexion" && req.method === "POST") {
      const ip = req.socket.remoteAddress ?? "?";
      const t = tentatives.get(ip) ?? { n: 0, depuis: Date.now() };
      if (Date.now() - t.depuis > 15 * 60_000) Object.assign(t, { n: 0, depuis: Date.now() });
      if (t.n >= 10) throw Object.assign(new Error("Trop de tentatives, réessayez dans 15 minutes"), { status: 429 });
      const { motDePasse } = await lireCorps(req);
      if (!MOT_DE_PASSE_ADMIN || typeof motDePasse !== "string" || !egal(motDePasse, MOT_DE_PASSE_ADMIN)) {
        t.n++;
        tentatives.set(ip, t);
        throw Object.assign(new Error(MOT_DE_PASSE_ADMIN ? "Mot de passe incorrect" : "Espace Power Up non configuré (ADMIN_PASSWORD)"), { status: 401 });
      }
      tentatives.delete(ip);
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ jeton: creerJeton() }));
    }
    if (req.url === "/api/admin/demandes" && req.method === "GET") {
      exigerAdmin(req);
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(await listerDemandes()));
    }
    const mPdf = /^\/api\/admin\/demandes\/([A-Z0-9-]+)\.(pdf|json)$/i.exec(req.url ?? "");
    if (mPdf && req.method === "GET") {
      exigerAdmin(req);
      const contenu = await readFile(join(DOSSIER_DEMANDES, `${mPdf[1]}.${mPdf[2]}`)).catch(() => null);
      if (!contenu) throw Object.assign(new Error("Demande introuvable"), { status: 404 });
      res.writeHead(200, { "content-type": mPdf[2] === "pdf" ? "application/pdf" : "application/json" });
      return res.end(contenu);
    }
    if (req.url === "/api/analyse" && req.method === "POST") {
      const { texte } = await lireCorps(req);
      if (typeof texte !== "string" || !texte.trim()) throw Object.assign(new Error("Texte manquant"), { status: 400 });
      let reponse;
      try {
        reponse = await analyser(texte);
      } catch (e) {
        // IA indisponible ou refus : analyse locale
        console.error("Analyse IA :", e.message);
        const { projet, nonReconnu } = analyserTexte(texte);
        reponse = { projet, source: "locale", remarques: nonReconnu.length ? [`Non reconnu : « ${nonReconnu.join(" », « ")} »`] : [] };
      }
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(reponse));
    }
    if (req.url === "/api/dimensionner" && req.method === "POST") {
      const { projet } = await lireCorps(req);
      const resultat = dimensionner(validerProjet(projet));
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(jetonValide(req) ? { niveau: "complet", ...resultat } : resumer(resultat)));
    }
    if (req.url === "/api/demande-devis" && req.method === "POST") {
      const resultat = await enregistrerDemande(await lireCorps(req));
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(resultat));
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
  console.log(`DimElec : http://localhost:${PORT}  (IA ${client ? "active, " + MODELE : "désactivée"})`);
});
