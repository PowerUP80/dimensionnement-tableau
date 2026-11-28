import { describe, expect, it } from "vitest";
import { dimensionner } from "../src/engine/dimensionner";
import { chuteTension, iz } from "../src/engine/normes";
import { EXEMPLE_APPARTEMENT_2P, EXEMPLE_ATELIER } from "../src/exemples";
import type { Projet } from "../src/engine/types";

const parDesignation = (r: ReturnType<typeof dimensionner>, motif: RegExp) => r.circuits.filter((c) => motif.test(c.designation));

describe("Exemple client : appartement 2 pièces", () => {
  const r = dimensionner(EXEMPLE_APPARTEMENT_2P);

  it("utilise la gamme Resi9 en résidentiel", () => {
    expect(r.gamme).toBe("resi9");
  });

  it("répartit les 12 spots sur 2 circuits d'éclairage 16 A / 1,5 mm² (8 points max)", () => {
    const ecl = parDesignation(r, /^Éclairage/);
    expect(ecl).toHaveLength(2);
    expect(ecl.reduce((s, c) => s + c.nbPoints, 0)).toBe(12);
    for (const c of ecl) {
      expect(c.nbPoints).toBeLessThanOrEqual(8);
      expect(c.in).toBe(16);
      expect(c.sectionMm2).toBe(1.5);
    }
  });

  it("met les prises de la cuisine sur un circuit dédié (hotte comprise)", () => {
    const cuisine = r.circuits.find((c) => c.categorie === "prises_cuisine")!;
    expect(cuisine.nbPoints).toBe(5);
    expect(cuisine.in).toBe(20);
    expect(cuisine.sectionMm2).toBe(2.5);
  });

  it("dimensionne les circuits spécialisés selon la NF C 15-100", () => {
    const attendu: [RegExp, number, number][] = [
      [/^Plaque/, 32, 6], [/^Four/, 20, 2.5], [/^Lave-vaisselle/, 20, 2.5], [/^Lave-linge/, 20, 2.5],
      [/^Réfrigérateur/, 20, 2.5], [/^Interphone/, 2, 1.5], [/^VMC/, 2, 1.5],
    ];
    for (const [motif, inA, s] of attendu) {
      const [c] = parDesignation(r, motif);
      expect(c, motif.source).toBeDefined();
      expect(c.in).toBe(inA);
      expect(c.sectionMm2).toBe(s);
      expect(c.courbe).toBe("C");
    }
  });

  it("protège plaque et lave-linge par un ID 30 mA type A", () => {
    for (const motif of [/^Plaque/, /^Lave-linge/]) {
      const c = parDesignation(r, motif)[0];
      const id = r.differentiels.find((d) => d.repere === c.differentiel)!;
      expect(id.type).toBe("A");
      expect(id.sensibiliteMa).toBe(30);
    }
  });

  it("prévoit au moins 2 ID type AC + 1 ID type A (35 < S ≤ 100 m²), 8 circuits max par ID", () => {
    expect(r.differentiels.filter((d) => d.type === "AC").length).toBeGreaterThanOrEqual(2);
    expect(r.differentiels.filter((d) => d.type === "A").length).toBeGreaterThanOrEqual(1);
    for (const d of r.differentiels) expect(d.circuits.length).toBeLessThanOrEqual(8);
  });

  it("place les 2 circuits d'éclairage sur des ID différents", () => {
    const ids = new Set(parDesignation(r, /^Éclairage/).map((c) => c.differentiel));
    expect(ids.size).toBe(2);
  });

  it("respecte les chutes de tension (3 % éclairage, 5 % autres)", () => {
    for (const c of r.circuits) expect(c.chuteTensionPct).toBeLessThanOrEqual(c.chuteMaxPct);
  });

  it("signale la cuisine sous-équipée en prises (6 minimum)", () => {
    expect(r.avertissements.some((a) => a.niveau === "non_conforme" && a.message.startsWith("Cuisine"))).toBe(true);
  });

  it("garde 20 % de réserve dans le coffret et propose un abonnement", () => {
    const total = r.coffret.rangees * r.coffret.modulesParRangee;
    const utilises = r.implantation.reduce((s, x) => s + x.utilises, 0);
    expect(total - utilises).toBeGreaterThanOrEqual(utilises * 0.2);
    expect(r.bilan.abonnementKva).toBeGreaterThanOrEqual(6);
    expect(r.bilan.abonnementKva).toBeLessThanOrEqual(12);
  });

  it("produit une nomenclature avec les références Resi9 XP", () => {
    const refs = r.nomenclature.map((l) => l.reference);
    expect(refs).toContain("R9PFC616");
    expect(refs).toContain("R9PFC632");
    expect(refs).toContain("R9PRA240");
    expect(refs).toContain("R9PRC240");
  });
});

describe("Calculs de base", () => {
  it("calcule la chute de tension monophasée (UTE C 15-105)", () => {
    // 2 × 0,0225 × 30 / 2,5 × 20 A = 10,8 V → 4,7 %
    expect(chuteTension({ ib: 20, longueurM: 30, section: 2.5, cosPhi: 1, tri: false })).toBeCloseTo(4.7, 1);
  });

  it("lit les courants admissibles", () => {
    expect(iz(1.5, "B1", "PVC", 2)).toBe(17.5);
    expect(iz(2.5, "B1", "PVC", 2)).toBe(24);
    expect(iz(6, "B1", "PVC", 2)).toBe(41);
  });

  const base = (equipements: Projet["pieces"][number]["equipements"], extra: Partial<Projet> = {}): Projet => ({
    nom: "t", typeProjet: "residentiel", alimentation: "mono", surfaceTotaleM2: 80,
    pieces: [{ id: "p", nom: "Garage", type: "garage", equipements }], ...extra,
  });

  it("augmente la section quand la longueur fait dépasser la chute de tension", () => {
    const r = dimensionner(base([{ type: "four", quantite: 1, longueurM: 60 }]));
    const four = parDesignation(r, /^Four/)[0];
    expect(four.in).toBe(20);
    expect(four.sectionMm2).toBeGreaterThan(2.5);
    expect(four.chuteTensionPct).toBeLessThanOrEqual(5);
  });

  it("donne à chaque borne IRVE son propre différentiel", () => {
    const r = dimensionner(base([{ type: "irve", quantite: 2, puissanceW: 7400 }]));
    const bornes = r.circuits.filter((c) => c.categorie === "irve");
    expect(bornes).toHaveLength(2);
    expect(new Set(bornes.map((c) => c.differentiel)).size).toBe(2);
    for (const c of bornes) {
      expect(c.in).toBe(40);
      expect(r.differentiels.find((d) => d.repere === c.differentiel)!.circuits).toHaveLength(1);
    }
  });

  it("recommande le triphasé au-delà de 12 kVA en monophasé", () => {
    const r = dimensionner(base([{ type: "radiateur", quantite: 12, puissanceW: 2000 }, { type: "irve", quantite: 1, puissanceW: 7400 }]));
    expect(r.avertissements.some((a) => a.message.includes("triphasé est recommandé"))).toBe(true);
  });

  it("limite les radiateurs à 4 500 W par circuit en 20 A / 2,5 mm²", () => {
    const r = dimensionner(base([{ type: "radiateur", quantite: 4, puissanceW: 2000 }]));
    const ch = r.circuits.filter((c) => c.categorie === "chauffage");
    expect(ch).toHaveLength(2);
    for (const c of ch) expect(c.puissanceW).toBeLessThanOrEqual(4500);
  });
});

describe("Projet tertiaire triphasé", () => {
  const r = dimensionner(EXEMPLE_ATELIER);
  it("passe en Acti9, protège le moteur en courbe D et équilibre les phases", () => {
    expect(r.gamme).toBe("acti9");
    const comp = parDesignation(r, /^Compresseur/)[0];
    expect(comp.courbe).toBe("D");
    expect(comp.poles).toBe("3P");
    const { L1, L2, L3 } = r.bilan.phases!;
    const max = Math.max(L1, L2, L3), min = Math.min(L1, L2, L3);
    expect(max - min).toBeLessThan(max * 0.35);
  });
});
