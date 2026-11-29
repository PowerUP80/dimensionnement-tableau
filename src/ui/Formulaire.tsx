import { EQUIPEMENTS as PROFILS, LIBELLE_PIECE } from "../shared/libelles";
import type { Allumage, Equipement, Piece, Projet, TypeEquipement, TypePiece } from "../engine/types";

const GROUPES: { titre: string; types: TypeEquipement[] }[] = [
  { titre: "Éclairage et prises", types: ["spot", "eclairage", "prise", "prise_commandee"] },
  { titre: "Cuisine / électroménager", types: ["plaque", "four", "lave_vaisselle", "lave_linge", "seche_linge", "refrigerateur", "congelateur", "hotte", "micro_ondes"] },
  { titre: "Chauffage / confort", types: ["radiateur", "seche_serviettes", "plancher_chauffant", "chauffe_eau", "climatisation", "pac"] },
  { titre: "Automatismes / courants faibles", types: ["vmc", "interphone", "alarme", "volet_roulant", "portail", "coffret_communication"] },
  { titre: "Énergie / force", types: ["irve", "pv", "moteur", "pompe_piscine", "circuit_libre"] },
];

const ALLUMAGES: Allumage[] = ["simple", "va-et-vient", "double-allumage", "telerupteur", "detecteur", "variateur"];

let compteur = 0;
const nouvelId = () => `p${Date.now().toString(36)}${compteur++}`;

export function FormulairePieces({ projet, onChange }: { projet: Projet; onChange: (p: Projet) => void }) {
  const majPiece = (id: string, f: (p: Piece) => Piece) =>
    onChange({ ...projet, pieces: projet.pieces.map((p) => (p.id === id ? f(p) : p)) });
  const majEq = (id: string, i: number, patch: Partial<Equipement>) =>
    majPiece(id, (p) => ({ ...p, equipements: p.equipements.map((e, j) => (j === i ? { ...e, ...patch } : e)) }));

  const ajouterPiece = (type: TypePiece) => {
    const memes = projet.pieces.filter((p) => p.type === type).length;
    const nom = LIBELLE_PIECE[type].split(" /")[0] + (memes ? ` ${memes + 1}` : "");
    onChange({ ...projet, pieces: [...projet.pieces, { id: nouvelId(), nom, type, equipements: [] }] });
  };

  return (
    <div className="pieces">
      {projet.pieces.map((p) => (
        <fieldset key={p.id} className="piece">
          <legend>
            <input className="nom-piece" value={p.nom} onChange={(e) => majPiece(p.id, (x) => ({ ...x, nom: e.target.value }))} aria-label="Nom de la pièce" />
          </legend>
          <div className="ligne">
            <label>
              Type
              <select value={p.type} onChange={(e) => majPiece(p.id, (x) => ({ ...x, type: e.target.value as TypePiece }))}>
                {Object.entries(LIBELLE_PIECE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>
              Surface (m²)
              <input type="number" min={0} value={p.surfaceM2 ?? ""} onChange={(e) => majPiece(p.id, (x) => ({ ...x, surfaceM2: e.target.value ? Number(e.target.value) : undefined }))} />
            </label>
            <label>
              Distance au tableau (m)
              <input type="number" min={0} value={p.longueurM ?? ""} placeholder="défaut" onChange={(e) => majPiece(p.id, (x) => ({ ...x, longueurM: e.target.value ? Number(e.target.value) : undefined }))} />
            </label>
            <button className="lien danger" onClick={() => onChange({ ...projet, pieces: projet.pieces.filter((x) => x.id !== p.id) })}>Supprimer la pièce</button>
          </div>

          {p.equipements.length > 0 && (
            <table className="equipements">
              <thead>
                <tr><th>Équipement</th><th>Qté</th><th>Puissance (W)</th><th>Commande</th><th>Longueur (m)</th><th>Tri</th><th></th></tr>
              </thead>
              <tbody>
                {p.equipements.map((e, i) => (
                  <tr key={i}>
                    <td>
                      <select value={e.type} onChange={(ev) => majEq(p.id, i, { type: ev.target.value as TypeEquipement })}>
                        {GROUPES.map((g) => (
                          <optgroup key={g.titre} label={g.titre}>
                            {g.types.map((t) => <option key={t} value={t}>{PROFILS[t].libelle}</option>)}
                          </optgroup>
                        ))}
                      </select>
                      {e.type === "circuit_libre" || e.type === "moteur" ? (
                        <input className="libelle" placeholder="libellé" value={e.libelle ?? ""} onChange={(ev) => majEq(p.id, i, { libelle: ev.target.value || undefined })} />
                      ) : null}
                    </td>
                    <td><input type="number" min={1} className="court" value={e.quantite} onChange={(ev) => majEq(p.id, i, { quantite: Math.max(1, Number(ev.target.value)) })} /></td>
                    <td><input type="number" min={0} className="moyen" placeholder={String(PROFILS[e.type].puissanceW)} value={e.puissanceW ?? ""} onChange={(ev) => majEq(p.id, i, { puissanceW: ev.target.value ? Number(ev.target.value) : undefined })} /></td>
                    <td>
                      {e.type === "spot" || e.type === "eclairage" ? (
                        <select value={e.allumage ?? "simple"} onChange={(ev) => majEq(p.id, i, { allumage: ev.target.value as Allumage })}>
                          {ALLUMAGES.map((a) => <option key={a}>{a}</option>)}
                        </select>
                      ) : "—"}
                    </td>
                    <td><input type="number" min={0} className="court" placeholder="—" value={e.longueurM ?? ""} onChange={(ev) => majEq(p.id, i, { longueurM: ev.target.value ? Number(ev.target.value) : undefined })} /></td>
                    <td><input type="checkbox" checked={!!e.tri} disabled={projet.alimentation === "mono"} onChange={(ev) => majEq(p.id, i, { tri: ev.target.checked })} /></td>
                    <td><button className="lien danger" aria-label="Retirer" onClick={() => majPiece(p.id, (x) => ({ ...x, equipements: x.equipements.filter((_, j) => j !== i) }))}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <select className="ajout" value="" onChange={(ev) => ev.target.value && majPiece(p.id, (x) => ({ ...x, equipements: [...x.equipements, { type: ev.target.value as TypeEquipement, quantite: 1 }] }))}>
            <option value="">+ Ajouter un équipement…</option>
            {GROUPES.map((g) => (
              <optgroup key={g.titre} label={g.titre}>
                {g.types.map((t) => <option key={t} value={t}>{PROFILS[t].libelle}</option>)}
              </optgroup>
            ))}
          </select>
        </fieldset>
      ))}
      <div className="ajout-piece">
        <select value="" onChange={(e) => e.target.value && ajouterPiece(e.target.value as TypePiece)}>
          <option value="">+ Ajouter une pièce…</option>
          {Object.entries(LIBELLE_PIECE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
    </div>
  );
}
