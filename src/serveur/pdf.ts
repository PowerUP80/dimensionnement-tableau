import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { Resultat } from "../engine/types";
import type { DemandeDevis } from "../shared/demande";
import { svgImplantation, svgUnifilaire } from "../shared/schemas";

/** Rasterise un SVG en PNG (fourni par le serveur : resvg) */
export type Rasteriseur = (svg: string) => Promise<{ data: Uint8Array; largeur: number; hauteur: number }>;

const fmt = (n: number) => String(n).replace(".", ",");

/**
 * Dossier de demande de devis adressé à Power Up : coordonnées du client, nomenclature (sans prix),
 * note de calcul et schémas. Généré dans le navigateur puis transmis au serveur.
 */
export async function genererDemandePdf(r: Resultat, d: DemandeDevis, numero: string, rasteriser: Rasteriseur): Promise<Uint8Array> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const date = new Date().toLocaleDateString("fr-FR");
  const L = 210;

  // --- Page 1 : demande ----------------------------------------------------
  doc.setFont("helvetica", "bold").setFontSize(18).setTextColor(31, 138, 58).text("POWER UP", 14, 18);
  doc.setTextColor(0).setFont("helvetica", "normal").setFontSize(9).text("Demande de devis — dossier DimElec", 14, 24);
  doc.setFont("helvetica", "bold").setFontSize(14).text("DEMANDE DE DEVIS", L - 14, 18, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(9).text([`N° ${numero}`, `Date : ${date}`], L - 14, 24, { align: "right" });

  doc.setDrawColor(200).roundedRect(14, 34, L - 28, 34, 2, 2);
  doc.setFont("helvetica", "bold").text(`Client ${d.profil === "professionnel" ? "professionnel" : "particulier"}`, 18, 40);
  doc.setFont("helvetica", "normal").text(
    [
      [d.nom, d.societe].filter(Boolean).join(" — "),
      `E-mail : ${d.email}    Téléphone : ${d.telephone || "—"}`,
      `Chantier : ${[d.adresse, d.codePostal, d.ville].filter(Boolean).join(", ") || "—"}`,
      `Délai souhaité : ${d.delai || "—"}`,
    ],
    18, 46,
  );
  if (d.message) {
    doc.setFont("helvetica", "italic").text(doc.splitTextToSize(`Message : ${d.message}`, L - 36).slice(0, 3), 18, 66 - 2);
    doc.setFont("helvetica", "normal");
  }

  doc.setFont("helvetica", "bold").setFontSize(11).text(`Projet : ${r.projet.nom}`, 14, 78);
  doc.setFont("helvetica", "normal").setFontSize(9).text(
    [
      `${r.projet.typeProjet === "residentiel" ? "Logement" : "Local professionnel"} · ${r.projet.alimentation === "tri" ? "triphasé 400 V" : "monophasé 230 V"}` +
        (r.projet.surfaceTotaleM2 ? ` · ${r.projet.surfaceTotaleM2} m²` : "") +
        ` · ${r.circuits.length} circuits · ${r.differentiels.length} interrupteurs différentiels 30 mA`,
      `Dimensionnement selon NF C 15-100. Matériel Schneider Electric ${r.gamme === "resi9" ? "Resi9" : "Acti9"}. ${r.tete.note}`,
    ],
    14, 84, { maxWidth: L - 28 },
  );

  autoTable(doc, {
    startY: 96,
    head: [["Référence", "Désignation", "Qté"]],
    body: r.nomenclature.map((l) => [l.reference, l.designation, String(l.quantite) + (l.categorie === "Câbles" ? " m" : "")]),
    styles: { fontSize: 8, cellPadding: 1.6 },
    headStyles: { fillColor: [61, 205, 88], textColor: 20 },
    columnStyles: { 0: { cellWidth: 40 }, 2: { halign: "right", cellWidth: 16 } },
  });
  // @ts-expect-error propriété ajoutée par jspdf-autotable
  const y: number = doc.lastAutoTable.finalY + 6;
  doc.setFontSize(7.5).setTextColor(110).text(
    "* Références à confirmer sur le catalogue Schneider Electric. Dimensionnement indicatif établi à partir de la description du client, à valider lors du chiffrage.",
    14, Math.min(y, 285), { maxWidth: L - 28 },
  );
  doc.setTextColor(0);

// --- Page 2 : tableau des circuits ------------------------------------------
  let y2 = 0;
  doc.addPage("a4", "landscape");
  doc.setFont("helvetica", "bold").setFontSize(13).text("Note de calcul — circuits", 14, 14);
  doc.setFont("helvetica", "normal").setFontSize(8.5).text(
    `Puissance installée ${(r.bilan.puissanceInstalleeW / 1000).toFixed(1)} kW · foisonnée ${(r.bilan.puissanceFoisonneeW / 1000).toFixed(1)} kW (ks ${r.bilan.coefSimultaneite}) · Ib ${fmt(r.bilan.courantEmploiA)} A` +
      (r.bilan.phases ? ` · L1 ${fmt(r.bilan.phases.L1)} A / L2 ${fmt(r.bilan.phases.L2)} A / L3 ${fmt(r.bilan.phases.L3)} A` : ""),
    14, 20,
  );
  autoTable(doc, {
    startY: 24,
    head: [["Rep.", "Circuit", "ID", "Ph.", "P (W)", "Ib (A)", "DJ", "Câble", "L (m)", "dU %", "Réf. DJ"]],
    body: r.circuits.map((c) => [
      c.repere, c.designation, c.differentiel ?? "", c.phase, String(c.puissanceW), fmt(c.ib), `${c.poles} ${c.in} A ${c.courbe}`,
      c.cable, String(c.longueurM), `${fmt(c.chuteTensionPct)} / ${c.chuteMaxPct}`, c.reference,
    ]),
    styles: { fontSize: 7.5, cellPadding: 1.3 },
    headStyles: { fillColor: [30, 41, 59] },
  });
  // @ts-expect-error propriété ajoutée par jspdf-autotable
  y2 = doc.lastAutoTable.finalY + 6;
  autoTable(doc, {
    startY: y2,
    head: [["ID", "Calibre", "Type", "Pôles", "Circuits", "Référence"]],
    body: r.differentiels.map((d) => [d.repere, `${d.calibre} A`, `${d.type} 30 mA`, d.poles, d.circuits.join(", "), d.reference]),
    styles: { fontSize: 7.5, cellPadding: 1.3 },
    headStyles: { fillColor: [30, 41, 59] },
  });
  const avert = r.avertissements.filter((a) => a.niveau !== "info");
  if (avert.length) {
    // @ts-expect-error propriété ajoutée par jspdf-autotable
    y2 = doc.lastAutoTable.finalY + 6;
    autoTable(doc, {
      startY: y2,
      head: [["Points de vigilance"]],
      body: avert.map((a) => [`${a.niveau === "non_conforme" ? "Non conforme" : "Attention"} : ${a.message}`]),
      styles: { fontSize: 7.5 },
      headStyles: { fillColor: [217, 119, 6] },
    });
  }

  // --- Pages 3 et 4 : schémas ------------------------------------------------------
  for (const [titre, svg] of [["Schéma unifilaire", svgUnifilaire(r)], ["Implantation du tableau", svgImplantation(r)]] as const) {
    const png = await rasteriser(svg);
    doc.addPage("a4", "landscape");
    const maxW = 297 - 20;
    const maxH = 210 - 20;
    const k = Math.min(maxW / png.largeur, maxH / png.hauteur);
    doc.addImage(png.data, "PNG", 10, 10, png.largeur * k, png.hauteur * k, undefined, "FAST");
    doc.setFontSize(7).setTextColor(130).text(`${titre} — ${r.projet.nom}`, 10, 205);
    doc.setTextColor(0);
  }

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(7).setTextColor(150);
    const w = doc.internal.pageSize.getWidth();
    const h = doc.internal.pageSize.getHeight();
    doc.text(`Demande ${numero} — page ${i}/${n}`, w - 10, h - 5, { align: "right" });
    doc.setTextColor(0);
  }
  return new Uint8Array(doc.output("arraybuffer"));
}
