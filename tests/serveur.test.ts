import { execSync, spawn, type ChildProcess } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PORT = 18787 + Math.floor(Math.random() * 1000);
const URL_BASE = `http://localhost:${PORT}`;
let serveur: ChildProcess;

beforeAll(async () => {
  execSync("npx vite build --ssr src/serveur/api.ts --outDir build/serveur --emptyOutDir --logLevel error", { stdio: "inherit" });
  const env: Record<string, string | undefined> = { ...process.env, PORT: String(PORT), ADMIN_PASSWORD: "test", DEMANDES_DIR: "/tmp/dimelec-test-demandes" };
  delete env["ANTHROPIC_API_KEY"];
  delete env["ANTHROPIC_AUTH_TOKEN"];
  serveur = spawn("node", ["server/index.mjs"], { env, stdio: "pipe" });
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${URL_BASE}/api/statut`)).ok) return;
    } catch {
      /* pas encore prêt */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Le serveur n'a pas démarré");
}, 60_000);

afterAll(() => serveur?.kill());

const post = (chemin: string, corps: unknown, entetes: Record<string, string> = {}) =>
  fetch(URL_BASE + chemin, { method: "POST", headers: { "content-type": "application/json", ...entetes }, body: JSON.stringify(corps) });

describe("Serveur DimElec", () => {
  it("bascule sur l'analyseur local quand l'IA n'est pas configurée", async () => {
    const rep = await post("/api/analyse", { texte: "Dans la cuisine une plaque et 6 prises" });
    expect(rep.status).toBe(200);
    const corps = await rep.json();
    expect(corps.source).toBe("locale");
    expect(corps.projet.pieces[0].equipements.map((e: { type: string }) => e.type)).toEqual(["plaque", "prise"]);
  });

  it("renvoie un résumé sans références au client, et le détail à Power Up connecté", async () => {
    const projet = { nom: "t", typeProjet: "residentiel", alimentation: "mono", pieces: [{ id: "c", nom: "Cuisine", type: "cuisine", equipements: [{ type: "plaque", quantite: 1 }] }] };
    const resume = await (await post("/api/dimensionner", { projet })).json();
    expect(resume.niveau).toBe("resume");
    expect(JSON.stringify(resume)).not.toContain("R9P");

    const { jeton } = await (await post("/api/admin/connexion", { motDePasse: "test" })).json();
    const complet = await (await post("/api/dimensionner", { projet }, { authorization: `Bearer ${jeton}` })).json();
    expect(complet.niveau).toBe("complet");
    expect(JSON.stringify(complet)).toContain("R9PFC632");
  });

  it("refuse l'espace Power Up avec un mauvais mot de passe", async () => {
    expect((await post("/api/admin/connexion", { motDePasse: "faux" })).status).toBe(401);
    expect((await fetch(`${URL_BASE}/api/admin/demandes`)).status).toBe(401);
  });
});
