import { describe, expect, it } from "vitest";
import { analyserTexte } from "../src/parser/heuristique";
import { dimensionner } from "../src/engine/dimensionner";

// Texte exact du client, fautes de frappe comprises
const BRUT =
  "j'ai un appartement 2 pièce je souhaite interphone, 4 prise et 4 spote allumage simple dans la chambre, dans le salon 4 spote allumage va et vient  avec 6 prises, dans la cuisine une prise frigo , une plaque, une four, une lave vaisselle, une pour la hotte, disent 4 prise de confort + deux spote allumage va et vient, dans la salle de bain deux spote allumage simple , une prise confort et une lave linge";

describe("Analyse locale du texte libre", () => {
  const { projet } = analyserTexte(BRUT);
  const piece = (nom: string) => projet.pieces.find((p) => p.nom === nom)!;
  const qte = (nom: string, type: string) => piece(nom).equipements.filter((e) => e.type === type).reduce((s, e) => s + e.quantite, 0);

  it("reconnaît les pièces et l'interphone général", () => {
    expect(projet.pieces.map((p) => p.nom)).toEqual(["Général", "Chambre", "Salon", "Cuisine", "Salle de bain"]);
    expect(qte("Général", "interphone")).toBe(1);
  });

  it("gère la tournure « … dans la chambre » et les fautes (spote)", () => {
    expect(qte("Chambre", "prise")).toBe(4);
    expect(qte("Chambre", "spot")).toBe(4);
  });

  it("lit les allumages va-et-vient", () => {
    expect(piece("Salon").equipements.find((e) => e.type === "spot")!.allumage).toBe("va-et-vient");
  });

  it("lit l'équipement de la cuisine", () => {
    for (const t of ["refrigerateur", "plaque", "four", "lave_vaisselle", "hotte"]) expect(qte("Cuisine", t), t).toBe(1);
    expect(qte("Cuisine", "prise")).toBe(4);
    expect(qte("Cuisine", "spot")).toBe(2);
  });

  it("aboutit au même tableau que la saisie manuelle", () => {
    const r = dimensionner(projet);
    expect(r.circuits).toHaveLength(13);
    expect(r.differentiels.map((d) => d.type).sort()).toEqual(["A", "AC", "AC"]);
  });
});

describe("Tournures variées", () => {
  it("ne confond pas « chambre 4 prises » avec une chambre n° 4", () => {
    const { projet } = analyserTexte("Dans la chambre 4 prises et 3 spots. Dans la chambre 2 : 5 prises.");
    const ch = projet.pieces.filter((p) => p.type === "chambre");
    expect(ch.map((p) => p.nom)).toEqual(["Chambre", "Chambre 2"]);
    expect(ch[0].equipements.find((e) => e.type === "prise")!.quantite).toBe(4);
    expect(ch[1].equipements.find((e) => e.type === "prise")!.quantite).toBe(5);
  });

  it("détecte un projet tertiaire triphasé avec puissances", () => {
    const { projet } = analyserTexte("Local commercial en triphasé de 120 m². Atelier : un compresseur 5,5 kW triphasé, une borne de recharge 22 kW, 10 prises.");
    expect(projet.typeProjet).toBe("tertiaire");
    expect(projet.alimentation).toBe("tri");
    const at = projet.pieces.find((p) => p.type === "atelier")!;
    expect(at.equipements.find((e) => e.type === "moteur")!.puissanceW).toBe(5500);
    expect(at.equipements.find((e) => e.type === "irve")!.puissanceW).toBe(22000);
  });
});
