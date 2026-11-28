import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { Resultat } from "../engine/types";
import { cleLigne, type InfosDevis } from "./cle";
export type { InfosDevis };
import { svgImplantation, svgUnifilaire, svgVersPng } from "./schemas";



const euros = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const fmt = (n: number) => String(n).replace(".", ",");

export async function genererDevisPdf(r: Resultat, infos: InfosDevis): Promise<Blob> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const date = new Date().toLocaleDateString("fr-FR");
  const L = 210;

  // --- Page 1 : devis -----------------------------------------------------
  doc.setFont("helvetica", "bold").setFontSize(16).text(infos.entreprise || "Votre entreprise", 14, 18);
  doc.setFont("helvetica", "normal").setFontSize(9).text((infos.coordonnees || "").split("\n"), 14, 24);
  doc.setFont("helvetica", "bold").setFontSize(18).text("DEVIS", L - 14, 18, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(9);
  doc.text([`N° ${infos.numero}`, `Date : ${date}`, `Validité : ${infos.validiteJours} jours`], L - 14, 24, { align: "right" });

  doc.setDrawColor(200).roundedRect(L - 90, 40, 76, 24, 2, 2);
  doc.setFont("helvetica", "bold").text("Client", L - 87, 46);
  doc.setFont("helvetica", "normal").text([r.projet.client || "—", r.projet.adresse || ""], L - 87, 51);

  doc.setFont("helvetica", "bold").setFontSize(11).text(`Objet : fourniture d'un tableau électrique — ${r.projet.nom}`, 14, 74);
  doc.setFont("helvetica", "normal").setFontSize(9).text(
    [
      `${r.projet.typeProjet === "residentiel" ? "Logement" : "Local professionnel"} · ${r.projet.alimentation === "tri" ? "triphasé 400 V" : "monophasé 230 V"}` +
        (r.projet.surfaceTotaleM2 ? ` · ${r.projet.surfaceTotaleM2} m²` : "") +
        ` · ${r.circuits.length} circuits · ${r.differentiels.length} interrupteurs différentiels 30 mA`,
      `Dimensionnement selon NF C 15-100. Matériel Schneider Electric ${r.gamme === "resi9" ? "Resi9" : "Acti9"}. ${r.tete.note}`,
    ],
    14, 80, { maxWidth: L - 28 },
  );

  let totalHt = 0;
  let incomplet = false;
  const lignes = r.nomenclature.map((l) => {
    const pu = infos.prix[cleLigne(l)];
    if (pu === undefined || Number.isNaN(pu)) incomplet = true;
    else totalHt += pu * l.quantite;
    return [
      l.reference,
      l.designation,
      String(l.quantite) + (l.categorie === "Câbles" ? " m" : ""),
      pu === undefined ? "Sur demande" : euros(pu),
      pu === undefined ? "—" : euros(pu * l.quantite),
    ];
  });
  autoTable(doc, {
    startY: 92,
    head: [["Référence", "Désignation", "Qté", "PU HT", "Total HT"]],
    body: lignes,
    styles: { fontSize: 8, cellPadding: 1.6 },
    headStyles: { fillColor: [61, 205, 88], textColor: 20 },
    columnStyles: { 0: { cellWidth: 34 }, 2: { halign: "right", cellWidth: 14 }, 3: { halign: "right", cellWidth: 24 }, 4: { halign: "right", cellWidth: 24 } },
  });
  // @ts-expect-error propriété ajoutée par jspdf-autotable
  let y: number = doc.lastAutoTable.finalY + 6;
  doc.setFontSize(10);
  if (totalHt > 0) {
    const tva = totalHt * (infos.tva / 100);
    doc.text([`Total HT : ${euros(totalHt)}`, `TVA ${infos.tva} % : ${euros(tva)}`], L - 14, y, { align: "right" });
    doc.setFont("helvetica", "bold").text(`Total TTC : ${euros(totalHt + tva)}`, L - 14, y + 11, { align: "right" });
    doc.setFont("helvetica", "normal");
    y += 16;
  }
  if (incomplet) {
    doc.setFontSize(8.5).text("Les lignes « Sur demande » seront chiffrées sur demande de devis (tarif Schneider Electric en vigueur).", 14, y);
    y += 5;
  }
  doc.setFontSize(7.5).setTextColor(110).text(
    "* Références marquées d'un astérisque : à confirmer sur le catalogue Schneider Electric avant commande. Main d'œuvre, pose et mise en service non comprises sauf mention.",
    14, Math.min(y + 4, 285), { maxWidth: L - 28 },
  );
  doc.setTextColor(0);
  doc.text("Bon pour accord — date et signature du client :", 14, 280);

  // --- Page 2 : tableau des circuits ------------------------------------------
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
  y = doc.lastAutoTable.finalY + 6;
  autoTable(doc, {
    startY: y,
    head: [["ID", "Calibre", "Type", "Pôles", "Circuits", "Référence"]],
    body: r.differentiels.map((d) => [d.repere, `${d.calibre} A`, `${d.type} 30 mA`, d.poles, d.circuits.join(", "), d.reference]),
    styles: { fontSize: 7.5, cellPadding: 1.3 },
    headStyles: { fillColor: [30, 41, 59] },
  });
  const avert = r.avertissements.filter((a) => a.niveau !== "info");
  if (avert.length) {
    // @ts-expect-error propriété ajoutée par jspdf-autotable
    y = doc.lastAutoTable.finalY + 6;
    autoTable(doc, {
      startY: y,
      head: [["Points de vigilance"]],
      body: avert.map((a) => [`${a.niveau === "non_conforme" ? "Non conforme" : "Attention"} : ${a.message}`]),
      styles: { fontSize: 7.5 },
      headStyles: { fillColor: [217, 119, 6] },
    });
  }

  // --- Pages 3 et 4 : schémas ------------------------------------------------------
  for (const [titre, svg] of [["Schéma unifilaire", svgUnifilaire(r)], ["Implantation du tableau", svgImplantation(r)]] as const) {
    const png = await svgVersPng(svg);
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
    doc.text(`Devis ${infos.numero} — page ${i}/${n}`, w - 10, h - 5, { align: "right" });
    doc.setTextColor(0);
  }
  return doc.output("blob");
}
