import { useState } from "react";
import type { Resultat } from "../engine/types";
import type { DemandeDevis } from "./cle";

type Etat = { etat: "saisie" } | { etat: "envoi" } | { etat: "envoye"; numero: string } | { etat: "erreur"; message: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function blobVersBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const lecteur = new FileReader();
    lecteur.onload = () => resolve(String(lecteur.result).split(",")[1] ?? "");
    lecteur.onerror = reject;
    lecteur.readAsDataURL(b);
  });
}

export function FormulaireDemandeDevis({ r, demande, setDemande }: { r: Resultat; demande: DemandeDevis; setDemande: (d: DemandeDevis) => void }) {
  const [etat, setEtat] = useState<Etat>({ etat: "saisie" });
  const maj = (patch: Partial<DemandeDevis>) => setDemande({ ...demande, ...patch });
  const valide = demande.nom.trim() && EMAIL.test(demande.email.trim()) && demande.consentement && (demande.profil === "particulier" || demande.societe.trim());

  async function envoyer(e: React.FormEvent) {
    e.preventDefault();
    if (!valide) return;
    setEtat({ etat: "envoi" });
    try {
      const numero = `DDV-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const { genererDemandePdf } = await import("./pdf");
      const pdf = await blobVersBase64(await genererDemandePdf(r, demande, numero));
      const rep = await fetch("/api/demande-devis", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          numero,
          demande,
          projet: r.projet,
          synthese: {
            circuits: r.circuits.length,
            differentiels: r.differentiels.length,
            abonnementKva: r.bilan.abonnementKva,
            coffret: r.coffret.reference,
            nomenclature: r.nomenclature,
          },
          pdf,
        }),
      });
      const corps = await rep.json().catch(() => ({}));
      if (!rep.ok) throw new Error(corps.erreur ?? `HTTP ${rep.status}`);
      setEtat({ etat: "envoye", numero: corps.numero ?? numero });
    } catch (err) {
      setEtat({ etat: "erreur", message: (err as Error).message });
    }
  }

  if (etat.etat === "envoye") {
    return (
      <div className="contenu confirmation">
        <h3>Demande envoyée à Power Up</h3>
        <p>Votre demande <strong>{etat.numero}</strong> a bien été transmise avec le dimensionnement de votre tableau. Power Up vous recontacte à l'adresse {demande.email} pour vous adresser son devis.</p>
        <button className="secondaire" onClick={() => setEtat({ etat: "saisie" })}>Faire une nouvelle demande</button>
      </div>
    );
  }

  return (
    <form className="contenu" onSubmit={envoyer}>
      <p>Recevez le devis de <strong>Power Up</strong> pour ce tableau : la nomenclature Schneider, la note de calcul et les schémas sont joints automatiquement à votre demande.</p>
      <div className="bascule" role="radiogroup" aria-label="Profil">
        {(["particulier", "professionnel"] as const).map((p) => (
          <button type="button" key={p} role="radio" aria-checked={demande.profil === p} className={demande.profil === p ? "actif" : ""} onClick={() => maj({ profil: p })}>
            {p === "particulier" ? "Particulier" : "Professionnel"}
          </button>
        ))}
      </div>
      <div className="grille">
        <label>Nom et prénom *<input required value={demande.nom} onChange={(e) => maj({ nom: e.target.value })} autoComplete="name" /></label>
        {demande.profil === "professionnel" && <label>Société *<input required value={demande.societe} onChange={(e) => maj({ societe: e.target.value })} autoComplete="organization" /></label>}
        <label>E-mail *<input required type="email" value={demande.email} onChange={(e) => maj({ email: e.target.value })} autoComplete="email" /></label>
        <label>Téléphone<input type="tel" value={demande.telephone} onChange={(e) => maj({ telephone: e.target.value })} autoComplete="tel" /></label>
        <label className="large">Adresse du chantier<input value={demande.adresse} onChange={(e) => maj({ adresse: e.target.value })} autoComplete="street-address" /></label>
        <label>Code postal<input value={demande.codePostal} onChange={(e) => maj({ codePostal: e.target.value })} autoComplete="postal-code" /></label>
        <label>Ville<input value={demande.ville} onChange={(e) => maj({ ville: e.target.value })} autoComplete="address-level2" /></label>
        <label>Délai souhaité
          <select value={demande.delai} onChange={(e) => maj({ delai: e.target.value })}>
            <option value="">Non précisé</option>
            <option>Urgent (moins de 2 semaines)</option>
            <option>Dans le mois</option>
            <option>Dans les 3 mois</option>
            <option>Plus tard / projet en réflexion</option>
          </select>
        </label>
        <label className="large">Message<textarea rows={3} value={demande.message} onChange={(e) => maj({ message: e.target.value })} placeholder="Précisions sur le chantier, pose souhaitée, accès…" /></label>
        <label className="case large">
          <input type="checkbox" checked={demande.consentement} onChange={(e) => maj({ consentement: e.target.checked })} />
          J'accepte que Power Up utilise ces informations pour établir mon devis et me recontacter. *
        </label>
      </div>
      {etat.etat === "erreur" && <p className="bandeau erreur">L'envoi a échoué : {etat.message}. Réessayez dans un instant.</p>}
      <button className="principal" type="submit" disabled={!valide || etat.etat === "envoi"}>
        {etat.etat === "envoi" ? "Envoi en cours…" : "Envoyer ma demande de devis à Power Up"}
      </button>
    </form>
  );
}
