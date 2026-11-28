// Génération des schémas en SVG (texte) : schéma unifilaire et implantation du tableau.
// Les SVG servent à l'affichage et sont convertis en image pour le PDF.

import type { Resultat } from "../engine/types";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmt = (n: number) => String(n).replace(".", ",");
const COULEUR_DIFF: Record<string, string> = { AC: "#2563eb", A: "#16a34a", F: "#9333ea", B: "#dc2626" };

export function svgUnifilaire(r: Resultat): string {
  const pas = 64;
  const marge = 40;
  const largeurBlocs = r.differentiels.map((d) => Math.max(d.circuits.length, 1) * pas + 20);
  const largeur = Math.max(700, marge * 2 + 170 + largeurBlocs.reduce((s, w) => s + w, 0));
  const hauteur = 640;
  const yBus = 120;
  const yDiff = 190;
  const ySousBus = 250;
  const yDj = 300;
  const parts: string[] = [];
  parts.push(`<rect width="${largeur}" height="${hauteur}" fill="#fff"/>`);
  parts.push(`<text x="${marge}" y="28" font-size="16" font-weight="700">Schéma unifilaire — ${esc(r.projet.nom)}</text>`);
  parts.push(`<text x="${marge}" y="48" font-size="11" fill="#555">${r.projet.alimentation === "tri" ? "3 × 400 V + N" : "230 V monophasé"} · NF C 15-100 · ${r.gamme === "resi9" ? "Schneider Resi9" : "Schneider Acti9"}</text>`);

  // Source et tête
  const xSrc = marge + 20;
  parts.push(`<circle cx="${xSrc}" cy="${yBus - 40}" r="12" fill="none" stroke="#111"/>`);
  parts.push(`<text x="${xSrc}" y="${yBus - 36}" font-size="10" text-anchor="middle">~</text>`);
  parts.push(`<line x1="${xSrc}" y1="${yBus - 28}" x2="${xSrc}" y2="${yBus}" stroke="#111" stroke-width="2"/>`);
  parts.push(`<rect x="${xSrc - 10}" y="${yBus + 10}" width="20" height="34" fill="#fff" stroke="#111" stroke-width="2"/>`);
  parts.push(`<line x1="${xSrc}" y1="${yBus}" x2="${xSrc}" y2="${yBus + 10}" stroke="#111" stroke-width="2"/>`);
  parts.push(`<text x="${xSrc + 16}" y="${yBus + 24}" font-size="10" font-weight="700">${esc(r.tete.calibre + " A")}</text>`);
  parts.push(`<text x="${xSrc + 16}" y="${yBus + 37}" font-size="9" fill="#555">${r.bilan.abonnementKva ? "AGCP 500 mA" : "Général"}</text>`);
  if (r.bilan.abonnementKva) parts.push(`<text x="${xSrc + 16}" y="${yBus + 50}" font-size="9" fill="#555">${r.bilan.abonnementKva} kVA</text>`);

  const xBus0 = xSrc + 90;
  const xBus1 = largeur - marge;
  parts.push(`<line x1="${xSrc}" y1="${yBus + 44}" x2="${xSrc}" y2="${yBus + 70}" stroke="#111" stroke-width="2"/>`);
  parts.push(`<line x1="${xSrc}" y1="${yBus + 70}" x2="${xBus0}" y2="${yBus + 70}" stroke="#111" stroke-width="2"/>`);
  parts.push(`<line x1="${xBus0}" y1="${yBus + 70}" x2="${xBus0}" y2="${yBus}" stroke="#111" stroke-width="2"/>`);
  parts.push(`<line x1="${xBus0}" y1="${yBus}" x2="${xBus1}" y2="${yBus}" stroke="#111" stroke-width="4"/>`);

  // Parafoudre
  const pf = r.nomenclature.find((l) => l.designation.startsWith("Parafoudre"));
  if (pf) {
    const x = xBus0 + 30;
    parts.push(`<line x1="${x}" y1="${yBus}" x2="${x}" y2="${yBus + 30}" stroke="#111"/>`);
    parts.push(`<rect x="${x - 8}" y="${yBus + 30}" width="16" height="22" fill="#fef3c7" stroke="#111"/>`);
    parts.push(`<path d="M${x + 2} ${yBus + 33} l-5 8 h6 l-5 8" fill="none" stroke="#b45309"/>`);
    parts.push(`<line x1="${x}" y1="${yBus + 52}" x2="${x}" y2="${yBus + 62}" stroke="#111"/><line x1="${x - 7}" y1="${yBus + 62}" x2="${x + 7}" y2="${yBus + 62}" stroke="#111"/>`);
    parts.push(`<text x="${x}" y="${yBus + 76}" font-size="9" text-anchor="middle">PF</text>`);
  }

  let x = xBus0 + 90;
  r.differentiels.forEach((d, i) => {
    const w = largeurBlocs[i];
    const xd = x + 10;
    const couleur = COULEUR_DIFF[d.type];
    parts.push(`<line x1="${xd}" y1="${yBus}" x2="${xd}" y2="${yDiff - 18}" stroke="#111" stroke-width="2"/>`);
    parts.push(`<rect x="${xd - 12}" y="${yDiff - 18}" width="24" height="36" rx="3" fill="#fff" stroke="${couleur}" stroke-width="2.5"/>`);
    parts.push(`<ellipse cx="${xd}" cy="${yDiff}" rx="7" ry="4" fill="none" stroke="${couleur}"/>`);
    parts.push(`<text x="${xd + 16}" y="${yDiff - 6}" font-size="10" font-weight="700" fill="${couleur}">${d.repere}</text>`);
    parts.push(`<text x="${xd + 16}" y="${yDiff + 6}" font-size="9">${d.calibre} A ${d.type}</text>`);
    parts.push(`<text x="${xd + 16}" y="${yDiff + 17}" font-size="9">30 mA${d.phase !== "L1" || r.projet.alimentation === "tri" ? " · " + d.phase : ""}</text>`);
    parts.push(`<line x1="${xd}" y1="${yDiff + 18}" x2="${xd}" y2="${ySousBus}" stroke="#111" stroke-width="2"/>`);
    const x0 = x + 10;
    const x1 = x + 10 + (d.circuits.length - 1) * pas;
    parts.push(`<line x1="${x0}" y1="${ySousBus}" x2="${Math.max(x1, x0 + 1)}" y2="${ySousBus}" stroke="#111" stroke-width="3"/>`);
    d.circuits.forEach((rep, j) => {
      const c = r.circuits.find((k) => k.repere === rep)!;
      const xc = x + 10 + j * pas;
      parts.push(`<line x1="${xc}" y1="${ySousBus}" x2="${xc}" y2="${yDj}" stroke="#111" stroke-width="1.5"/>`);
      parts.push(`<rect x="${xc - 9}" y="${yDj}" width="18" height="30" fill="#fff" stroke="#111" stroke-width="1.5"/>`);
      parts.push(`<line x1="${xc - 6}" y1="${yDj + 22}" x2="${xc + 6}" y2="${yDj + 8}" stroke="#111"/>`);
      parts.push(`<line x1="${xc}" y1="${yDj + 30}" x2="${xc}" y2="${yDj + 60}" stroke="#111" stroke-width="1.5"/>`);
      parts.push(`<polygon points="${xc - 4},${yDj + 56} ${xc + 4},${yDj + 56} ${xc},${yDj + 63}" fill="#111"/>`);
      parts.push(`<text x="${xc}" y="${yDj + 78}" font-size="10" font-weight="700" text-anchor="middle">${c.repere}</text>`);
      parts.push(`<text x="${xc}" y="${yDj + 91}" font-size="9" text-anchor="middle">${c.poles === "1P+N" ? "" : c.poles + " "}${c.in}A ${c.courbe}</text>`);
      parts.push(`<text x="${xc}" y="${yDj + 103}" font-size="9" text-anchor="middle" fill="#555">${fmt(c.sectionMm2)} mm²</text>`);
      parts.push(`<text x="${xc}" y="${yDj + 115}" font-size="8" text-anchor="middle" fill="#555">${c.longueurM} m · ${fmt(c.chuteTensionPct)}%</text>`);
      const texte = esc(c.designation.length > 42 ? c.designation.slice(0, 41) + "…" : c.designation);
      parts.push(`<text transform="translate(${xc + 3} ${yDj + 125}) rotate(90)" font-size="9.5">${texte}</text>`);
    });
    x += w;
  });

  // légende
  const yl = hauteur - 22;
  let xl = marge;
  for (const [t, c] of Object.entries(COULEUR_DIFF)) {
    if (!r.differentiels.some((d) => d.type === t)) continue;
    parts.push(`<rect x="${xl}" y="${yl - 9}" width="12" height="12" fill="none" stroke="${c}" stroke-width="2.5"/><text x="${xl + 18}" y="${yl + 1}" font-size="10">ID type ${t}</text>`);
    xl += 90;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${largeur} ${hauteur}" width="${largeur}" height="${hauteur}" font-family="Helvetica, Arial, sans-serif">${parts.join("")}</svg>`;
}

const COULEUR_MODULE: Record<string, string> = {
  diff: "#dbeafe", dj: "#f8fafc", tete: "#fde68a", contacteur: "#e9d5ff", parafoudre: "#fef3c7", reserve: "#f1f5f9", autre: "#fff",
};

export function svgImplantation(r: Resultat): string {
  const m = 34; // largeur d'un module (18 mm) à l'écran
  const hRangee = 170;
  const marge = 30;
  const largeur = marge * 2 + r.coffret.modulesParRangee * m;
  const hauteur = 70 + r.implantation.length * (hRangee + 20) + 20;
  const p: string[] = [];
  p.push(`<rect width="${largeur}" height="${hauteur}" fill="#fff"/>`);
  p.push(`<text x="${marge}" y="26" font-size="15" font-weight="700">Implantation du tableau</text>`);
  p.push(`<text x="${marge}" y="44" font-size="10" fill="#555">${esc(r.coffret.designation)} — réf. ${esc(r.coffret.reference)}</text>`);
  p.push(`<rect x="${marge - 10}" y="56" width="${largeur - 2 * marge + 20}" height="${hauteur - 66}" rx="8" fill="#f8fafc" stroke="#94a3b8"/>`);
  r.implantation.forEach((rg, i) => {
    const y = 66 + i * (hRangee + 20);
    p.push(`<rect x="${marge}" y="${y + hRangee / 2 - 4}" width="${r.coffret.modulesParRangee * m}" height="8" fill="#cbd5e1"/>`);
    let x = marge;
    for (const mod of rg.modules) {
      const w = mod.largeur * m;
      const fill = mod.genre === "diff" ? (COULEUR_DIFF[mod.libelle.split(" ")[3]] ?? "#2563eb") + "22" : COULEUR_MODULE[mod.genre];
      p.push(`<rect x="${x + 1}" y="${y}" width="${w - 2}" height="${hRangee}" rx="3" fill="${fill}" stroke="${mod.genre === "reserve" ? "#cbd5e1" : "#334155"}" ${mod.genre === "reserve" ? 'stroke-dasharray="4 3"' : ""}/>`);
      if (mod.genre === "reserve") {
        p.push(`<text x="${x + w / 2}" y="${y + hRangee / 2 + 22}" font-size="10" fill="#94a3b8" text-anchor="middle">Réserve (${mod.largeur})</text>`);
      } else {
        p.push(`<text x="${x + w / 2}" y="${y + 16}" font-size="10" font-weight="700" text-anchor="middle">${esc(mod.repere)}</text>`);
        const t = esc(mod.libelle.length > 30 ? mod.libelle.slice(0, 29) + "…" : mod.libelle);
        p.push(`<text transform="translate(${x + w / 2 + 3} ${y + 26}) rotate(90)" font-size="8.5">${t}</text>`);
      }
      x += w;
    }
    p.push(`<text x="${marge - 4}" y="${y + hRangee + 13}" font-size="9" fill="#64748b">Rangée ${rg.numero} — ${rg.utilises}/${r.coffret.modulesParRangee} modules</text>`);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${largeur} ${hauteur}" width="${largeur}" height="${hauteur}" font-family="Helvetica, Arial, sans-serif">${p.join("")}</svg>`;
}

/** Convertit un SVG en PNG (data URL) pour l'insérer dans le PDF */
export function svgVersPng(svg: string, echelle = 2): Promise<{ data: string; largeur: number; hauteur: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const w = Number(svg.match(/width="(\d+(?:\.\d+)?)"/)![1]);
    const h = Number(svg.match(/height="(\d+(?:\.\d+)?)"/)![1]);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = w * echelle;
      canvas.height = h * echelle;
      const ctx = canvas.getContext("2d")!;
      ctx.scale(echelle, echelle);
      ctx.drawImage(img, 0, 0, w, h);
      resolve({ data: canvas.toDataURL("image/png"), largeur: w, hauteur: h });
    };
    img.onerror = reject;
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}
