import { useCallback, useEffect, useState } from "react";
import type { Projet, Resultat, Resume } from "../engine/types";
import { EXEMPLE_APPARTEMENT_2P, EXEMPLE_ATELIER, EXEMPLE_TEXTE } from "../exemples";
import { DEMANDE_VIDE, type DemandeDevis } from "../shared/demande";
import { LIBELLE_POSE } from "../shared/libelles";
import { svgImplantation, svgUnifilaire } from "../shared/schemas";
import { FormulairePieces } from "./Formulaire";
import { FormulaireDemandeDevis } from "./DemandeDevis";
import { Connexion, DemandesRecues, lireJeton, oublierJeton } from "./EspacePowerUp";

const CLE_STOCKAGE = "dimelec:v1";

function charger<T>(cle: string, defaut: T): T {
  try {
    const v = localStorage.getItem(cle);
    return v ? (JSON.parse(v) as T) : defaut;
  } catch {
    return defaut;
  }
}
function sauver(cle: string, v: unknown) {
  try {
    localStorage.setItem(cle, JSON.stringify(v));
  } catch {
    /* stockage indisponible */
  }
}

type Reponse = Resume | (Resultat & { niveau: "complet" });

type Onglet = "synthese" | "circuits" | "unifilaire" | "implantation" | "nomenclature" | "devis" | "demandes";

export function App() {
  const [projet, setProjet] = useState<Projet>(() => charger(CLE_STOCKAGE + ":projet", EXEMPLE_APPARTEMENT_2P));
  const [saisie, setSaisie] = useState<"texte" | "formulaire">("texte");
  const [texte, setTexte] = useState(() => charger(CLE_STOCKAGE + ":texte", EXEMPLE_TEXTE));
  const [analyse, setAnalyse] = useState<{ etat: "repos" | "encours" | "ok" | "erreur"; message?: string }>({ etat: "repos" });
  const [onglet, setOnglet] = useState<Onglet>("synthese");
  const [jeton, setJeton] = useState<string | null>(() => lireJeton());
  const [connexion, setConnexion] = useState(false);
  const deconnecter = useCallback(() => {
    oublierJeton();
    setJeton(null);
    setOnglet("synthese");
  }, []);
  const [demande, setDemande] = useState<DemandeDevis>(() => charger(CLE_STOCKAGE + ":demande", DEMANDE_VIDE));

  useEffect(() => sauver(CLE_STOCKAGE + ":projet", projet), [projet]);
  useEffect(() => sauver(CLE_STOCKAGE + ":texte", texte), [texte]);
  useEffect(() => sauver(CLE_STOCKAGE + ":demande", demande), [demande]);

  // Le calcul est fait par le serveur : résumé pour le client, détail complet pour Power Up connecté
  const [resultat, setResultat] = useState<Reponse | { erreur: string } | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    const minuterie = setTimeout(async () => {
      try {
        const rep = await fetch("/api/dimensionner", {
          method: "POST",
          signal: ctrl.signal,
          headers: { "content-type": "application/json", ...(jeton ? { authorization: `Bearer ${jeton}` } : {}) },
          body: JSON.stringify({ projet }),
        });
        const corps = await rep.json().catch(() => ({}));
        if (!rep.ok) throw new Error(corps.erreur ?? `HTTP ${rep.status}`);
        setResultat(corps);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setResultat({ erreur: (e as Error).message });
      }
    }, 250);
    return () => {
      clearTimeout(minuterie);
      ctrl.abort();
    };
  }, [projet, jeton]);

  async function lancerAnalyse() {
    setAnalyse({ etat: "encours" });
    try {
      const rep = await fetch("/api/analyse", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ texte }) });
      const corps = await rep.json().catch(() => ({}));
      if (!rep.ok) throw new Error(corps.erreur ?? `HTTP ${rep.status}`);
      const p = corps.projet as Projet;
      setProjet({ ...p, client: projet.client, adresse: projet.adresse, options: projet.options, gamme: projet.gamme ?? "auto" });
      const remarques: string[] = corps.remarques ?? [];
      setAnalyse({
        etat: "ok",
        message: `${corps.source === "ia" ? "Analyse IA terminée." : "Analyse terminée."}${remarques.length ? " " + remarques.join(" · ") : ""} Vérifiez les pièces ci-dessous.`,
      });
      setSaisie("formulaire");
    } catch (e) {
      setAnalyse({ etat: "erreur", message: `L'analyse a échoué : ${(e as Error).message}` });
    }
  }

  const maj = (patch: Partial<Projet>) => setProjet({ ...projet, ...patch });
  const majOpt = (patch: NonNullable<Projet["options"]>) => setProjet({ ...projet, options: { ...projet.options, ...patch } });

  return (
    <div className="app">
      <header>
        <div className="marque">
          <span className="logo">⚡</span>
          <div>
            <h1>DimElec</h1>
            <p>Dimensionnement de tableau électrique · NF C 15-100 · Schneider Electric · par Power Up</p>
          </div>
        </div>
        <div className="actions-tete">
          <button className="secondaire" onClick={() => setProjet(EXEMPLE_APPARTEMENT_2P)}>Exemple appartement</button>
          <button className="secondaire" onClick={() => setProjet(EXEMPLE_ATELIER)}>Exemple atelier tri</button>
          <button className="secondaire" onClick={() => { setProjet({ ...EXEMPLE_APPARTEMENT_2P, nom: "Nouveau projet", pieces: [] }); setTexte(""); }}>Nouveau</button>
          {jeton ? (
            <button className="secondaire admin" onClick={deconnecter}>Quitter l'espace Power Up</button>
          ) : (
            <button className="secondaire" onClick={() => setConnexion(true)}>Espace Power Up</button>
          )}
        </div>
      </header>

      <main>
        <section className="panneau saisie">
          <h2>1. Projet</h2>
          <div className="grille">
            <label>Nom du projet<input value={projet.nom} onChange={(e) => maj({ nom: e.target.value })} /></label>
            <label>Client<input value={projet.client ?? ""} onChange={(e) => maj({ client: e.target.value })} /></label>
            <label className="large">Adresse du chantier<input value={projet.adresse ?? ""} onChange={(e) => maj({ adresse: e.target.value })} /></label>
            <label>Type
              <select value={projet.typeProjet} onChange={(e) => maj({ typeProjet: e.target.value as Projet["typeProjet"] })}>
                <option value="residentiel">Résidentiel (logement)</option>
                <option value="tertiaire">Tertiaire / professionnel</option>
              </select>
            </label>
            <label>Alimentation
              <select value={projet.alimentation} onChange={(e) => maj({ alimentation: e.target.value as Projet["alimentation"] })}>
                <option value="mono">Monophasé 230 V</option>
                <option value="tri">Triphasé 400 V</option>
              </select>
            </label>
            <label>Surface totale (m²)<input type="number" min={0} value={projet.surfaceTotaleM2 ?? ""} onChange={(e) => maj({ surfaceTotaleM2: e.target.value ? Number(e.target.value) : undefined })} /></label>
            <label>Gamme Schneider
              <select value={projet.gamme ?? "auto"} onChange={(e) => maj({ gamme: e.target.value as Projet["gamme"] })}>
                <option value="auto">Automatique</option>
                <option value="resi9">Resi9 (résidentiel)</option>
                <option value="acti9">Acti9 (tertiaire)</option>
              </select>
            </label>
          </div>
          <details>
            <summary>Paramètres de calcul</summary>
            <div className="grille">
              <label>Mode de pose
                <select value={projet.modePose ?? ""} onChange={(e) => maj({ modePose: (e.target.value || undefined) as Projet["modePose"] })}>
                  <option value="">Automatique</option>
                  {Object.entries(LIBELLE_POSE).map(([k, v]) => <option key={k} value={k}>{k} — {v}</option>)}
                </select>
              </label>
              <label>Isolant
                <select value={projet.isolant ?? ""} onChange={(e) => maj({ isolant: (e.target.value || undefined) as Projet["isolant"] })}>
                  <option value="">Automatique</option>
                  <option value="PVC">PVC (H07V-U)</option>
                  <option value="PR">PR / XLPE (U-1000 R2V)</option>
                </select>
              </label>
              <label>Température ambiante (°C)<input type="number" value={projet.temperatureC ?? 30} onChange={(e) => maj({ temperatureC: Number(e.target.value) })} /></label>
              <label>Circuits jointifs<input type="number" min={1} value={projet.circuitsJointifs ?? 1} onChange={(e) => maj({ circuitsJointifs: Math.max(1, Number(e.target.value)) })} /></label>
              <label>Longueur par défaut (m)<input type="number" min={1} value={projet.longueurDefautM ?? (projet.typeProjet === "residentiel" ? 15 : 25)} onChange={(e) => maj({ longueurDefautM: Number(e.target.value) })} /></label>
              <label>Origine
                <select value={projet.source ?? "reseau_public_bt"} onChange={(e) => maj({ source: e.target.value as Projet["source"] })}>
                  <option value="reseau_public_bt">Réseau public BT (3 % / 5 %)</option>
                  <option value="poste_prive">Poste privé HTA/BT (6 % / 8 %)</option>
                </select>
              </label>
              <label>Chute amont (%)<input type="number" min={0} step={0.1} value={projet.chuteAmontPct ?? 0} onChange={(e) => maj({ chuteAmontPct: Number(e.target.value) })} /></label>
              <label>Réserve (%)<input type="number" min={0} value={projet.options?.reservePct ?? 20} onChange={(e) => majOpt({ reservePct: Number(e.target.value) })} /></label>
              <label className="case"><input type="checkbox" checked={projet.options?.spotsParPuissance ?? false} onChange={(e) => majOpt({ spotsParPuissance: e.target.checked })} />Spots comptés en puissance (≤ 2 300 VA)</label>
              <label className="case"><input type="checkbox" checked={projet.options?.toutTypeA ?? false} onChange={(e) => majOpt({ toutTypeA: e.target.checked })} />Tous les ID en type A</label>
              <label className="case"><input type="checkbox" checked={projet.options?.parafoudre ?? true} onChange={(e) => majOpt({ parafoudre: e.target.checked })} />Parafoudre en tête</label>
            </div>
          </details>

          <h2>2. Besoin du client</h2>
          <div className="bascule" role="tablist">
            <button role="tab" aria-selected={saisie === "texte"} className={saisie === "texte" ? "actif" : ""} onClick={() => setSaisie("texte")}>Texte libre</button>
            <button role="tab" aria-selected={saisie === "formulaire"} className={saisie === "formulaire" ? "actif" : ""} onClick={() => setSaisie("formulaire")}>Pièce par pièce</button>
          </div>
          {saisie === "texte" ? (
            <div className="texte-libre">
              <textarea rows={9} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Décrivez le besoin du client, pièce par pièce…" />
              <button className="principal" disabled={analyse.etat === "encours" || !texte.trim()} onClick={lancerAnalyse}>
                {analyse.etat === "encours" ? "Analyse en cours…" : "Analyser le besoin"}
              </button>
              <p className="aide">L'analyse remplit le formulaire pièce par pièce : vérifiez-le et complétez les distances pour la chute de tension.</p>
            </div>
          ) : (
            <FormulairePieces projet={projet} onChange={setProjet} />
          )}
          {analyse.message && <p className="bandeau">{analyse.message}</p>}
        </section>

        <section className="panneau resultats">
          {!resultat ? (
            <p className="discret">Calcul en cours…</p>
          ) : "erreur" in resultat ? (
            <p className="bandeau erreur">Erreur de calcul : {resultat.erreur}</p>
          ) : (
            <Resultats r={resultat} projet={projet} onglet={onglet} setOnglet={setOnglet} demande={demande} setDemande={setDemande} jeton={jeton} onExpire={deconnecter} />
          )}
        </section>
      </main>
      <footer>
        Outil d'aide au dimensionnement. Les résultats doivent être vérifiés par un professionnel qualifié ; les références marquées * sont à confirmer sur le catalogue Schneider Electric.
      </footer>
      {connexion && <Connexion onFermer={() => setConnexion(false)} onConnecte={(j) => { setJeton(j); setConnexion(false); }} />}
    </div>
  );
}

function Resultats({ r, projet, onglet: ongletDemande, setOnglet, demande, setDemande, jeton, onExpire }: {
  r: Reponse; projet: Projet; onglet: Onglet; setOnglet: (o: Onglet) => void; demande: DemandeDevis; setDemande: (d: DemandeDevis) => void; jeton: string | null; onExpire: () => void;
}) {
  const admin = !!jeton && r.niveau === "complet";
  const rc = r as Resultat; // n'est utilisé que si admin (réponse complète)
  // Le client voit un résumé ; le détail (schémas, références) est réservé à l'espace Power Up
  const onglets: [Onglet, string][] = admin
    ? [["synthese", "Synthèse"], ["circuits", "Circuits"], ["unifilaire", "Unifilaire"], ["implantation", "Implantation"], ["nomenclature", "Nomenclature"], ["demandes", "Demandes reçues"]]
    : [["synthese", "Synthèse"], ["circuits", "Circuits"], ["devis", "Demande de devis"]];
  const onglet: Onglet = onglets.some(([k]) => k === ongletDemande) ? ongletDemande : "synthese";
  const nc = r.avertissements.filter((a) => a.niveau === "non_conforme").length;

  return (
    <>
      <div className="indicateurs">
        <div><strong>{r.circuits.length}</strong><span>circuits</span></div>
        <div><strong>{r.differentiels.length}</strong><span>ID 30 mA</span></div>
        <div><strong>{r.bilan.abonnementKva ? `${r.bilan.abonnementKva} kVA` : `${r.tete.calibre} A`}</strong><span>{r.bilan.abonnementKva ? "abonnement" : "tête"}</span></div>
        <div><strong>{r.coffret.rangees} × {r.coffret.modulesParRangee}</strong><span>coffret</span></div>
        <div className={nc ? "alerte" : "ok"}><strong>{nc}</strong><span>non-conformité{nc > 1 ? "s" : ""}</span></div>
      </div>
      <nav className="onglets" role="tablist">
        {onglets.map(([k, v]) => (
          <button key={k} role="tab" aria-selected={onglet === k} className={onglet === k ? "actif" : ""} onClick={() => setOnglet(k)}>{v}</button>
        ))}
      </nav>

      {onglet === "synthese" && (
        <div className="contenu">
          <h3>Tête de tableau</h3>
          <p><strong>{r.tete.designation}</strong><br />{admin && <>{rc.tete.reference}<br /></>}<span className="discret">{r.tete.note}</span></p>
          <h3>Bilan de puissance</h3>
          <ul className="bilan">
            <li>Puissance installée : <strong>{(r.bilan.puissanceInstalleeW / 1000).toFixed(1)} kW</strong></li>
            <li>Puissance foisonnée (ks {r.bilan.coefSimultaneite}) : <strong>{(r.bilan.puissanceFoisonneeW / 1000).toFixed(1)} kW</strong></li>
            <li>Courant d'emploi : <strong>{String(r.bilan.courantEmploiA).replace(".", ",")} A</strong></li>
            {r.bilan.phases && <li>Répartition : L1 {r.bilan.phases.L1} A · L2 {r.bilan.phases.L2} A · L3 {r.bilan.phases.L3} A</li>}
          </ul>
          <h3>Différentiels</h3>
          <table>
            <thead><tr><th>ID</th><th>Calibre</th><th>Type</th><th>Phase</th><th>Circuits</th>{admin && <th>Référence</th>}</tr></thead>
            <tbody>
              {r.differentiels.map((d) => (
                <tr key={d.repere}><td>{d.repere}</td><td>{d.poles} {d.calibre} A</td><td><span className={`pastille t${d.type}`}>{d.type}</span> 30 mA</td><td>{d.phase}</td><td>{d.circuits.join(", ")}</td>{admin && <td className="ref">{rc.differentiels.find((x) => x.repere === d.repere)?.reference}</td>}</tr>
              ))}
            </tbody>
          </table>
          <h3>Points de contrôle</h3>
          <ul className="avertissements">
            {r.avertissements.map((a, i) => <li key={i} className={a.niveau}>{a.message}</li>)}
          </ul>
        </div>
      )}

      {onglet === "circuits" && !admin && (
        <div className="contenu defile">
          <table>
            <thead><tr><th>Rep.</th><th>Circuit</th><th>Protection</th><th>Différentiel</th></tr></thead>
            <tbody>
              {r.circuits.map((c) => {
                const d = r.differentiels.find((x) => x.repere === c.differentiel);
                return (
                  <tr key={c.repere}>
                    <td>{c.repere}</td><td>{c.designation}</td><td>{c.in} A</td>
                    <td>{d ? <><span className={`pastille t${d.type}`}>{d.type}</span> {d.repere}</> : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="discret">Le schéma unifilaire, l'implantation du tableau et la nomenclature du matériel sont joints au devis de Power Up.</p>
          <button className="principal" onClick={() => setOnglet("devis")}>Demander mon devis</button>
        </div>
      )}

      {onglet === "circuits" && admin && (
        <div className="contenu defile">
          <table className="circuits">
            <thead>
              <tr><th>Rep.</th><th>Circuit</th><th>ID</th><th>Ph.</th><th>Pts</th><th>P (W)</th><th>Ib (A)</th><th>Protection</th><th>Section</th><th>Câble</th><th>L (m)</th><th>ΔU</th><th>Réf.</th></tr>
            </thead>
            <tbody>
              {rc.circuits.map((c) => (
                <tr key={c.repere} title={c.notes.join("\n")}>
                  <td>{c.repere}</td>
                  <td>{c.designation}{c.notes.length > 0 && <div className="notes">{c.notes.join(" · ")}</div>}</td>
                  <td>{c.differentiel}</td><td>{c.phase}</td><td>{c.nbPoints}</td><td>{c.puissanceW}</td><td>{String(c.ib).replace(".", ",")}</td>
                  <td>{c.poles} {c.in} A courbe {c.courbe}</td>
                  <td className={c.sectionMm2 > c.sectionNormeMm2 ? "augmente" : ""}>{String(c.sectionMm2).replace(".", ",")} mm²</td>
                  <td>{c.cable}</td><td>{c.longueurM}</td>
                  <td className={c.chuteTensionPct > c.chuteMaxPct ? "ko" : ""}>{String(c.chuteTensionPct).replace(".", ",")} % / {c.chuteMaxPct} %</td>
                  <td className="ref">{c.reference}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {onglet === "unifilaire" && <div className="contenu defile schema" dangerouslySetInnerHTML={{ __html: svgUnifilaire(rc) }} />}
      {onglet === "implantation" && <div className="contenu defile schema" dangerouslySetInnerHTML={{ __html: svgImplantation(rc) }} />}

      {onglet === "nomenclature" && (
        <div className="contenu defile">
          <table>
            <thead><tr><th>Référence</th><th>Désignation</th><th>Gamme</th><th>Qté</th></tr></thead>
            <tbody>
              {rc.nomenclature.map((l) => (
                <tr key={l.designation}>
                  <td className="ref">{l.reference}</td><td>{l.designation}</td><td>{l.gamme}</td><td>{l.quantite}{l.categorie === "Câbles" ? " m" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="discret">* référence à confirmer sur le catalogue Schneider Electric avant commande. Les prix sont communiqués par Power Up sur demande de devis.</p>
        </div>
      )}

      {onglet === "demandes" && jeton && <DemandesRecues jeton={jeton} onExpire={onExpire} />}
      {onglet === "devis" && <FormulaireDemandeDevis projet={projet} demande={demande} setDemande={setDemande} />}
    </>
  );
}
