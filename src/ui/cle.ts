import type { LigneNomenclature } from "../engine/types";

export interface InfosDevis {
  entreprise: string;
  coordonnees: string;
  numero: string;
  validiteJours: number;
  /** prix unitaires HT saisis (clé = référence) ; vide = sur demande */
  prix: Record<string, number | undefined>;
  tva: number;
}

/** clé de prix d'une ligne de nomenclature */
export const cleLigne = (l: LigneNomenclature) => (l.reference === "—" ? l.designation.split(" — ")[0] : l.reference);
