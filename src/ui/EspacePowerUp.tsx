import { useEffect, useState } from "react";

const CLE_JETON = "power-up:jeton";

export function lireJeton(): string | null {
  try {
    const j = sessionStorage.getItem(CLE_JETON);
    if (!j) return null;
    return Number(j.split(".")[0]) > Date.now() ? j : null;
  } catch {
    return null;
  }
}
export function oublierJeton() {
  try {
    sessionStorage.removeItem(CLE_JETON);
  } catch {
    /* ignore */
  }
}

export function Connexion({ onConnecte, onFermer }: { onConnecte: (jeton: string) => void; onFermer: () => void }) {
  const [mdp, setMdp] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [encours, setEncours] = useState(false);

  async function valider(e: React.FormEvent) {
    e.preventDefault();
    setEncours(true);
    setErreur(undefined);
    try {
      const rep = await fetch("/api/admin/connexion", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ motDePasse: mdp }) });
      const corps = await rep.json().catch(() => ({}));
      if (!rep.ok) throw new Error(corps.erreur ?? `HTTP ${rep.status}`);
      try {
        sessionStorage.setItem(CLE_JETON, corps.jeton);
      } catch {
        /* ignore */
      }
      onConnecte(corps.jeton);
    } catch (err) {
      setErreur((err as Error).message);
    } finally {
      setEncours(false);
    }
  }

  return (
    <div className="voile" role="dialog" aria-modal="true" aria-labelledby="titre-connexion" onClick={onFermer}>
      <form className="fenetre" onClick={(e) => e.stopPropagation()} onSubmit={valider}>
        <h2 id="titre-connexion">Espace Power Up</h2>
        <p className="discret">Accès réservé à Power Up : dimensionnement détaillé, schémas, nomenclature et demandes reçues.</p>
        <label>Mot de passe<input type="password" autoFocus value={mdp} onChange={(e) => setMdp(e.target.value)} autoComplete="current-password" /></label>
        {erreur && <p className="bandeau erreur">{erreur}</p>}
        <div className="boutons">
          <button type="button" className="lien" onClick={onFermer}>Annuler</button>
          <button className="principal" type="submit" disabled={!mdp || encours}>{encours ? "Connexion…" : "Se connecter"}</button>
        </div>
      </form>
    </div>
  );
}

interface ResumeDemande {
  numero: string; recu: string; profil?: string; nom?: string; societe?: string; email?: string; telephone?: string;
  chantier?: string; delai?: string; message?: string; projet?: string; circuits?: number; differentiels?: number; abonnementKva?: number;
}

export function DemandesRecues({ jeton, onExpire }: { jeton: string; onExpire: () => void }) {
  const [demandes, setDemandes] = useState<ResumeDemande[] | null>(null);
  const [erreur, setErreur] = useState<string>();

  useEffect(() => {
    let actif = true;
    fetch("/api/admin/demandes", { headers: { authorization: `Bearer ${jeton}` } })
      .then(async (r) => {
        if (r.status === 401) return onExpire();
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = await r.json();
        if (actif) setDemandes(d);
      })
      .catch((e) => actif && setErreur(e.message));
    return () => {
      actif = false;
    };
  }, [jeton, onExpire]);

  async function ouvrirPdf(numero: string) {
    const r = await fetch(`/api/admin/demandes/${numero}.pdf`, { headers: { authorization: `Bearer ${jeton}` } });
    if (!r.ok) return setErreur(`PDF indisponible (HTTP ${r.status})`);
    const url = URL.createObjectURL(await r.blob());
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  if (erreur) return <p className="bandeau erreur">{erreur}</p>;
  if (!demandes) return <p className="discret">Chargement…</p>;
  if (!demandes.length) return <p className="discret">Aucune demande de devis reçue pour l'instant.</p>;
  return (
    <div className="contenu defile">
      <table>
        <thead><tr><th>Reçue le</th><th>N°</th><th>Client</th><th>Contact</th><th>Chantier</th><th>Projet</th><th>Délai</th><th></th></tr></thead>
        <tbody>
          {demandes.map((d) => (
            <tr key={d.numero} title={d.message ?? ""}>
              <td>{new Date(d.recu).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</td>
              <td className="ref">{d.numero}</td>
              <td>{d.nom}{d.societe ? <div className="notes">{d.societe}</div> : null}<div className="notes">{d.profil}</div></td>
              <td><a href={`mailto:${d.email}`}>{d.email}</a>{d.telephone ? <div className="notes">{d.telephone}</div> : null}</td>
              <td>{d.chantier || "—"}</td>
              <td>{d.projet}<div className="notes">{d.circuits} circuits · {d.differentiels} ID{d.abonnementKva ? ` · ${d.abonnementKva} kVA` : ""}</div></td>
              <td>{d.delai || "—"}</td>
              <td><button className="lien" onClick={() => ouvrirPdf(d.numero)}>Dossier PDF</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
