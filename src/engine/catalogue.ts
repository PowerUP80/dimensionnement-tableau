// Catalogue Schneider Electric (Resi9 XP peignable / Acti9).
// `verifie: true` = référence contrôlée sur une fiche produit publique.
// `verifie: false` = référence construite selon la codification Schneider, à confirmer avant commande.

import type { Courbe, Gamme, Poles, TypeDiff } from "./types";

export interface Article {
  reference: string;
  designation: string;
  gamme: string;
  modules: number;
  verifie: boolean;
}

const deux = (n: number) => String(n).padStart(2, "0");

const RESI9_DJ_CALIBRES = [2, 6, 10, 16, 20, 25, 32, 40];
const RESI9_DJ_VERIFIES = new Set([16]);

export function disjoncteur(gamme: Gamme, poles: Poles, calibre: number, courbe: Courbe): Article {
  // Resi9 XP : disjoncteurs 1P+N courbe C jusqu'à 40 A. Le reste bascule en Acti9.
  if (gamme === "resi9" && poles === "1P+N" && courbe === "C" && RESI9_DJ_CALIBRES.includes(calibre)) {
    return {
      reference: `R9PFC6${deux(calibre)}`,
      designation: `Disjoncteur Resi9 XP 1P+N ${calibre} A courbe C 3 kA peignable`,
      gamme: "Resi9 XP",
      modules: 1,
      verifie: RESI9_DJ_VERIFIES.has(calibre),
    };
  }
  if (calibre > 63) {
    if (calibre <= 125) {
      return {
        reference: `C120N ${poles} ${calibre}A ${courbe} (réf. à confirmer)`,
        designation: `Disjoncteur Acti9 C120N ${poles} ${calibre} A courbe ${courbe}`,
        gamme: "Acti9 C120",
        modules: poles === "1P+N" || poles === "2P" ? 3 : 6,
        verifie: false,
      };
    }
    return {
      reference: `ComPacT NSX ${calibre}A ${poles} (réf. à confirmer)`,
      designation: `Disjoncteur ComPacT NSX ${calibre} A ${poles} déclencheur MicroLogic`,
      gamme: "ComPacT NSX",
      modules: 0,
      verifie: false,
    };
  }
  // Acti9 iC60N : A9F7 + courbe + pôles + calibre
  const prefixeCourbe: Record<Courbe, string> = { B: "A9F78", C: "A9F77", D: "A9F75" };
  const chiffrePoles: Record<Poles, string> = { "1P+N": "6", "2P": "2", "3P": "3", "3P+N": "4", "4P": "4" };
  const ref = `${prefixeCourbe[courbe]}${chiffrePoles[poles]}${deux(calibre)}`;
  const modules = poles === "1P+N" || poles === "2P" ? 2 : poles === "3P" ? 3 : 4;
  return {
    reference: ref,
    designation: `Disjoncteur Acti9 iC60N ${poles === "3P+N" ? "4P" : poles} ${calibre} A courbe ${courbe} 6 kA`,
    gamme: "Acti9 iC60N",
    modules,
    verifie: ref === "A9F77616" || ref === "A9F77416",
  };
}

const RESI9_ID_VERIFIES = new Set(["R9PRC240", "R9PRA240", "R9PRF263", "R9PRF463"]);

export function interrupteurDifferentiel(gamme: Gamme, tetra: boolean, calibre: number, type: TypeDiff): Article {
  const lettre: Record<TypeDiff, string> = { AC: "C", A: "A", F: "F", B: "B" };
  // Resi9 XP type F : calibre 63 A uniquement
  if (gamme === "resi9" && type === "F") calibre = 63;
  if (gamme === "resi9" && type !== "B" && [25, 40, 63].includes(calibre)) {
    const ref = `R9PR${lettre[type]}${tetra ? 4 : 2}${calibre}`;
    return {
      reference: ref,
      designation: `Interrupteur différentiel Resi9 XP ${tetra ? "4P" : "2P"} ${calibre} A 30 mA type ${type} peignable`,
      gamme: "Resi9 XP",
      modules: tetra ? 4 : 2,
      verifie: RESI9_ID_VERIFIES.has(ref),
    };
  }
  // Acti9 iID : A9R + code type + code sensibilité (1 = 30 mA) + pôles + calibre (ex. A9R11240 = 2P 40 A 30 mA AC)
  const c = [25, 40, 63, 80, 100].find((x) => x >= calibre) ?? 100;
  const codeType: Partial<Record<TypeDiff, string>> = { AC: "1", A: "2" };
  return {
    reference: codeType[type] ? `A9R${codeType[type]}1${tetra ? 4 : 2}${deux(c)}` : `iID ${tetra ? "4P" : "2P"} ${c}A 30mA type ${type} (réf. à confirmer)`,
    designation: `Interrupteur différentiel Acti9 iID ${tetra ? "4P" : "2P"} ${c} A 30 mA type ${type === "A" ? "A" : type === "F" ? "F" : type === "B" ? "B-SI" : "AC"}`,
    gamme: "Acti9 iID",
    modules: tetra ? 4 : 2,
    verifie: false,
  };
}

export const CONTACTEUR_HC: Article = {
  reference: "A9C22722",
  designation: "Contacteur Acti9 iCT 25 A 2F 230 V (heures creuses chauffe-eau)",
  gamme: "Acti9 iCT",
  modules: 1,
  verifie: false,
};

export function contacteurPuissance(calibre: number, tetra: boolean): Article {
  return {
    reference: `iCT ${tetra ? "4F" : "2F"} ${calibre}A (réf. à confirmer)`,
    designation: `Contacteur modulaire Acti9 iCT ${calibre} A ${tetra ? "4F" : "2F"}`,
    gamme: "Acti9 iCT",
    modules: tetra ? 2 : 1,
    verifie: false,
  };
}

export function parafoudre(tri: boolean): Article {
  return {
    reference: tri ? "iPRD 40r 3P+N (réf. à confirmer)" : "iPRD 40r 1P+N (réf. à confirmer)",
    designation: `Parafoudre Acti9 iPRD type 2, In 5 kA mini, ${tri ? "3P+N" : "1P+N"}, avec protection associée`,
    gamme: "Acti9 iPRD",
    modules: tri ? 4 : 2,
    verifie: false,
  };
}

export function coffret(gamme: Gamme, rangees: number, modulesParRangee: number): Article {
  if (gamme === "resi9") {
    return {
      reference: `R9H134${deux(rangees)}`,
      designation: `Coffret Resi9 ${rangees} rangée${rangees > 1 ? "s" : ""} de 13 modules (${rangees * 13} modules), porte blanche`,
      gamme: "Resi9",
      modules: 0,
      verifie: false,
    };
  }
  return {
    reference: `Pragma / PrismaSeT ${rangees}×${modulesParRangee} (réf. à confirmer)`,
    designation: `Coffret ${modulesParRangee <= 18 ? "Pragma" : "PrismaSeT G"} ${rangees} rangée${rangees > 1 ? "s" : ""} de ${modulesParRangee} modules`,
    gamme: modulesParRangee <= 18 ? "Pragma" : "PrismaSeT G",
    modules: 0,
    verifie: false,
  };
}

export function peigne(gamme: Gamme, rangees: number): Article {
  if (gamme === "resi9") {
    return {
      reference: "Peigne Resi9 XP 13 modules (réf. à confirmer)",
      designation: "Peigne d'alimentation Resi9 XP 1P+N 13 modules (1 par rangée)",
      gamme: "Resi9 XP",
      modules: 0,
      verifie: false,
    };
  }
  return {
    reference: "Peigne Acti9 (réf. à confirmer)",
    designation: `Peignes d'alimentation Acti9 (${rangees} rangée${rangees > 1 ? "s" : ""})`,
    gamme: "Acti9",
    modules: 0,
    verifie: false,
  };
}

export function interrupteurGeneral(calibre: number, tetra: boolean): Article {
  return {
    reference: `iSW ${tetra ? "4P" : "2P"} ${calibre}A (réf. à confirmer)`,
    designation: `Interrupteur-sectionneur général Acti9 iSW ${tetra ? "4P" : "2P"} ${calibre} A`,
    gamme: "Acti9 iSW",
    modules: tetra ? 4 : 2,
    verifie: false,
  };
}
