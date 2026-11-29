import { describe, expect, it } from "vitest";
import { dimensionner } from "../src/engine/dimensionner";
import { resumer } from "../src/engine/resume";
import { EXEMPLE_APPARTEMENT_2P } from "../src/exemples";

describe("Résumé envoyé au client", () => {
  const json = JSON.stringify(resumer(dimensionner(EXEMPLE_APPARTEMENT_2P)));
  it("ne contient ni références Schneider, ni câbles, ni nomenclature, ni implantation", () => {
    for (const interdit of ["R9P", "A9F", "H07V", "nomenclature", "implantation", "sectionMm2", "reference", "cable"]) {
      expect(json, interdit).not.toContain(interdit);
    }
  });
  it("garde les chiffres clés", () => {
    const r = JSON.parse(json);
    expect(r.circuits).toHaveLength(13);
    expect(r.bilan.abonnementKva).toBe(9);
  });
});
