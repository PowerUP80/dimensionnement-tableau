import type { Resultat, Resume } from "./types";

/** Réduit le résultat complet à ce qui peut être montré au client */
export function resumer(r: Resultat): Resume {
  return {
    niveau: "resume",
    gamme: r.gamme,
    circuits: r.circuits.map(({ repere, designation, in: calibre, differentiel, pieces }) => ({ repere, designation, in: calibre, differentiel, pieces })),
    differentiels: r.differentiels.map(({ repere, calibre, type, poles, phase, circuits }) => ({ repere, calibre, type, poles, phase, circuits })),
    tete: { designation: r.tete.designation, note: r.tete.note, calibre: r.tete.calibre },
    bilan: r.bilan,
    coffret: { rangees: r.coffret.rangees, modulesParRangee: r.coffret.modulesParRangee },
    avertissements: r.avertissements,
  };
}
