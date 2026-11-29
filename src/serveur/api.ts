// Point d'entrée « serveur » : tout le savoir-faire (règles, catalogue, PDF) reste ici et n'est jamais envoyé au navigateur.
import { Resvg } from "@resvg/resvg-js";
import { dimensionner } from "../engine/dimensionner";
import { resumer } from "../engine/resume";
import type { Projet, Resultat } from "../engine/types";
import { analyserTexte } from "../parser/heuristique";
import type { DemandeDevis } from "../shared/demande";
import { depuisIA, type ProjetIA } from "./ia";
import { genererDemandePdf } from "./pdf";

export { analyserTexte, depuisIA, dimensionner, resumer };
export type { ProjetIA, Projet, Resultat };

/** Contrôle minimal de la forme du projet reçu du navigateur */
export function validerProjet(p: unknown): Projet {
  const projet = p as Projet;
  if (!projet || typeof projet !== "object" || !Array.isArray(projet.pieces)) throw Object.assign(new Error("Projet invalide"), { status: 400 });
  if (projet.pieces.length > 200 || projet.pieces.some((x) => !Array.isArray(x?.equipements) || x.equipements.length > 200)) {
    throw Object.assign(new Error("Projet trop volumineux"), { status: 413 });
  }
  for (const piece of projet.pieces) for (const e of piece.equipements) if (!(e.quantite >= 1 && e.quantite <= 500)) e.quantite = Math.min(500, Math.max(1, Math.round(Number(e.quantite) || 1)));
  return projet;
}

export async function pdfDemande(r: Resultat, d: DemandeDevis, numero: string): Promise<Uint8Array> {
  return genererDemandePdf(r, d, numero, async (svg) => {
    const rendu = new Resvg(svg, { fitTo: { mode: "zoom", value: 2 }, font: { loadSystemFonts: true, defaultFontFamily: "DejaVu Sans" } }).render();
    return { data: rendu.asPng(), largeur: rendu.width / 2, hauteur: rendu.height / 2 };
  });
}
