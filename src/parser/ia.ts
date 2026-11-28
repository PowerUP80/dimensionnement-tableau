// Conversion de la réponse structurée de Claude (schema-projet.json) vers le modèle Projet.
import type { Equipement, Piece, Projet, TypeEquipement, TypePiece } from "../engine/types";
import { PROFILS, LIBELLE_PIECE } from "../engine/normes";

interface EquipementIA {
  type: string; quantite: number; puissanceW: number | null; allumage: Equipement["allumage"] | null;
  tri: boolean; longueurM: number | null; libelle: string | null;
}
interface PieceIA { nom: string; type: string; surfaceM2: number | null; longueurM: number | null; equipements: EquipementIA[] }
export interface ProjetIA {
  nom: string; typeProjet: Projet["typeProjet"]; alimentation: Projet["alimentation"];
  surfaceTotaleM2: number | null; pieces: PieceIA[]; remarques: string[];
}

const def = <T,>(v: T | null | undefined): T | undefined => (v === null ? undefined : v);

export function depuisIA(ia: ProjetIA, actuel?: Projet): { projet: Projet; remarques: string[] } {
  const remarques = [...(ia.remarques ?? [])];
  const pieces: Piece[] = ia.pieces.map((p, i) => {
    const general = /^g[ée]n[ée]ral/i.test(p.nom);
    const type = (p.type in LIBELLE_PIECE ? p.type : "autre") as TypePiece;
    return {
      id: general ? "general" : `${type}-${i + 1}`,
      nom: p.nom,
      type,
      surfaceM2: def(p.surfaceM2),
      longueurM: def(p.longueurM),
      equipements: p.equipements
        .filter((e) => {
          const ok = e.type in PROFILS;
          if (!ok) remarques.push(`Équipement inconnu ignoré : ${e.type}`);
          return ok;
        })
        .map((e) => ({
          type: e.type as TypeEquipement,
          quantite: Math.max(1, Math.round(e.quantite)),
          puissanceW: def(e.puissanceW),
          allumage: def(e.allumage),
          tri: e.tri || undefined,
          longueurM: def(e.longueurM),
          libelle: def(e.libelle),
        })),
    };
  });
  return {
    projet: {
      ...(actuel ?? {}),
      nom: ia.nom,
      typeProjet: ia.typeProjet,
      alimentation: ia.alimentation,
      surfaceTotaleM2: def(ia.surfaceTotaleM2),
      gamme: actuel?.gamme ?? "auto",
      pieces,
    },
    remarques,
  };
}
