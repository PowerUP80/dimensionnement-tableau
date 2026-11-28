// Analyseur local du besoin en texte libre (français), sans IA.
// Sert de secours quand l'API Claude n'est pas configurée, et de base de comparaison.

import type { Allumage, Equipement, Piece, Projet, TypeEquipement, TypePiece } from "../engine/types";

const NOMBRES: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20,
};

const PIECES: { motif: RegExp; type: TypePiece; nom: string }[] = [
  { motif: /\bsalle(?:s)? de bains?\b|\bsalle d'eau\b|\bsdb\b/, type: "sdb", nom: "Salle de bain" },
  { motif: /\bchambres?(?:\s+(?:n°\s*)?(\d+)(?=\s*[:,.;)]|\s*$))?/, type: "chambre", nom: "Chambre" },
  { motif: /\bsalon\b|\bs[ée]jour\b|\bliving\b|\bsalle [àa] manger\b/, type: "sejour", nom: "Salon" },
  { motif: /\bcuisine\b/, type: "cuisine", nom: "Cuisine" },
  { motif: /\bwc\b|\btoilettes?\b/, type: "wc", nom: "WC" },
  { motif: /\bentr[ée]e\b/, type: "entree", nom: "Entrée" },
  { motif: /\bcouloir\b|\bd[ée]gagement\b|\bhall\b/, type: "couloir", nom: "Couloir" },
  { motif: /\bbureaux?\b/, type: "bureau", nom: "Bureau" },
  { motif: /\bgarage\b/, type: "garage", nom: "Garage" },
  { motif: /\bcellier\b|\bcave\b/, type: "cellier", nom: "Cellier" },
  { motif: /\bbuanderie\b/, type: "buanderie", nom: "Buanderie" },
  { motif: /\bext[ée]rieur\b|\bjardin\b|\bterrasse\b|\bparking\b/, type: "exterieur", nom: "Extérieur" },
  { motif: /\batelier\b/, type: "atelier", nom: "Atelier" },
  { motif: /\bmagasin\b|\bboutique\b|\bsurface de vente\b/, type: "commerce", nom: "Surface de vente" },
];

/** Ordre important : du plus spécifique au plus générique */
const EQUIPEMENTS: { motif: RegExp; type: TypeEquipement }[] = [
  { motif: /frigo|r[ée]frig[ée]rateur/, type: "refrigerateur" },
  { motif: /cong[ée]lateur/, type: "congelateur" },
  { motif: /lave[- ]?vaisselle/, type: "lave_vaisselle" },
  { motif: /lave[- ]?linge|machine [àa] laver/, type: "lave_linge" },
  { motif: /s[èe]che[- ]?linge/, type: "seche_linge" },
  { motif: /s[èe]che[- ]?serviettes?/, type: "seche_serviettes" },
  { motif: /plaques?|table de cuisson|induction|vitroc[ée]ramique|cuisini[èe]re/, type: "plaque" },
  { motif: /micro[- ]?ondes?/, type: "micro_ondes" },
  { motif: /\bfours?\b/, type: "four" },
  { motif: /hotte/, type: "hotte" },
  { motif: /chauffe[- ]?eau|ballon d'eau chaude|cumulus/, type: "chauffe_eau" },
  { motif: /plancher chauffant/, type: "plancher_chauffant" },
  { motif: /pompe [àa] chaleur|\bpac\b/, type: "pac" },
  { motif: /clim/, type: "climatisation" },
  { motif: /radiateurs?|convecteurs?|chauffage/, type: "radiateur" },
  { motif: /\bvmc\b|ventilation/, type: "vmc" },
  { motif: /interphone|visiophone/, type: "interphone" },
  { motif: /alarme/, type: "alarme" },
  { motif: /volets?(?: roulants?)?/, type: "volet_roulant" },
  { motif: /portail/, type: "portail" },
  { motif: /borne|recharge|irve|v[ée]hicule [ée]lectrique|wallbox/, type: "irve" },
  { motif: /photovolta|panneaux? solaires?|onduleur/, type: "pv" },
  { motif: /pompe (?:de )?piscine|piscine/, type: "pompe_piscine" },
  { motif: /moteurs?|compresseur/, type: "moteur" },
  { motif: /spo?ts?|spote?s?|downlights?/, type: "spot" },
  { motif: /points? lumineux|plafonniers?|luminaires?|appliques?|lumi[èe]res?|lampes?|[ée]clairages?/, type: "eclairage" },
  { motif: /prises? command[ée]es?/, type: "prise_commandee" },
  { motif: /prises?/, type: "prise" },
];

const ALLUMAGES: { motif: RegExp; allumage: Allumage }[] = [
  { motif: /va-et-vient/, allumage: "va-et-vient" },
  { motif: /t[ée]l[ée]rupteur|plusieurs (?:endroits|points de commande)/, allumage: "telerupteur" },
  { motif: /d[ée]tecteur|pr[ée]sence/, allumage: "detecteur" },
  { motif: /double allumage/, allumage: "double-allumage" },
  { motif: /variateur/, allumage: "variateur" },
  { motif: /simple/, allumage: "simple" },
];

function normaliser(t: string): string {
  return t
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/va\s*et\s*vien[st]?/g, "va-et-vient")
    .replace(/\s+/g, " ");
}

function quantite(clause: string): number {
  const m = clause.match(/(\d+)\s*(?:x|×)?\s*(?=[a-zà-ü])/);
  const mots = clause.split(/[^a-zà-ü0-9]+/);
  // le premier nombre (chiffre ou mot) avant le premier mot-clé
  let premier: number | undefined;
  for (const w of mots) {
    if (/^\d+$/.test(w)) { premier = Number(w); break; }
    if (w in NOMBRES) { premier = NOMBRES[w]; break; }
  }
  if (m && premier === undefined) premier = Number(m[1]);
  return premier ?? 1;
}

function puissance(clause: string): number | undefined {
  const m = clause.match(/(\d+(?:[.,]\d+)?)\s*(kw|kva|kwc|w)\b/);
  if (!m) return undefined;
  const v = Number(m[1].replace(",", "."));
  return m[2] === "w" ? v : v * 1000;
}

function longueur(clause: string): number | undefined {
  const m = clause.match(/(\d+(?:[.,]\d+)?)\s*(?:m|m[eè]tres?)\b(?!²|2)/);
  return m ? Number(m[1].replace(",", ".")) : undefined;
}

export interface AnalyseTexte {
  projet: Projet;
  nonReconnu: string[];
}

export function analyserTexte(texte: string): AnalyseTexte {
  const t = normaliser(texte);
  const nonReconnu: string[] = [];

  // repérage des pièces et de leurs positions
  type Reperage = { index: number; fin: number; type: TypePiece; nom: string };
  const reperages: Reperage[] = [];
  for (const p of PIECES) {
    const re = new RegExp(p.motif.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(t))) {
      // « plaque de cuisson », « bureau d'études » etc. : on ignore les faux positifs connus
      const nom = p.type === "chambre" && m[1] ? `${p.nom} ${m[1]}` : p.nom;
      reperages.push({ index: m.index, fin: m.index + m[0].length, type: p.type, nom });
    }
  }
  reperages.sort((a, b) => a.index - b.index);
  // supprime les chevauchements
  const pieces: Reperage[] = [];
  for (const r of reperages) if (!pieces.length || r.index >= pieces[pieces.length - 1].fin) pieces.push(r);

  const general: Piece = { id: "general", nom: "Général", type: "autre", equipements: [] };
  const resultat = new Map<string, Piece>();
  const segments: { piece: Piece; texte: string }[] = [];
  const debut = pieces.length ? pieces[0].index : t.length;
  segments.push({ piece: general, texte: t.slice(0, debut) });
  pieces.forEach((r, i) => {
    let piece = resultat.get(r.nom);
    if (!piece) {
      piece = { id: `${r.type}-${resultat.size + 1}`, nom: r.nom, type: r.type, equipements: [] };
      resultat.set(r.nom, piece);
    }
    // tournure « 4 prises et 4 spots dans la chambre » : la pièce est citée après ses équipements
    const precedent = segments[segments.length - 1];
    const coupe = Math.max(precedent.texte.lastIndexOf(","), precedent.texte.lastIndexOf("."), precedent.texte.lastIndexOf(";"));
    const queue = precedent.texte.slice(coupe + 1);
    let prefixe = "";
    if (/\b(dans|pour|en)\s*(la|le|l'|les)?\s*$/.test(queue) && EQUIPEMENTS.some((e) => e.motif.test(queue))) {
      precedent.texte = precedent.texte.slice(0, coupe + 1);
      prefixe = queue.replace(/\b(dans|pour|en)\s*(la|le|l'|les)?\s*$/, "") + ",";
    }
    segments.push({ piece, texte: prefixe + t.slice(r.fin, i + 1 < pieces.length ? pieces[i + 1].index : t.length) });
  });

  for (const { piece, texte: seg } of segments) {
    const surf = seg.match(/(\d+(?:[.,]\d+)?)\s*m(?:²|2)\b/);
    if (surf && piece.id !== "general") piece.surfaceM2 = Number(surf[1].replace(",", "."));
    // découpe en propositions
    const clauses = seg.split(/(?<!\d)[,.]|[,.](?!\d)|[;\n+]| et (?!demi)| avec | plus | ainsi que /).map((c) => c.trim()).filter(Boolean);
    let dernierEclairage: Equipement | undefined;
    for (const clause of clauses) {
      const eq = EQUIPEMENTS.find((e) => e.motif.test(clause));
      const allumage = ALLUMAGES.find((a) => a.motif.test(clause))?.allumage;
      if (!eq) {
        if (allumage && dernierEclairage && !dernierEclairage.allumage) dernierEclairage.allumage = allumage;
        else if (/[a-z]{4,}/.test(clause) && !/^(dans|je|j'ai|il|elle|nous|on|souhaite|voudrais|veux|pour|le|la|les|disons|disent)\b/.test(clause) && piece.id !== "general") {
          nonReconnu.push(clause);
        }
        continue;
      }
      const e: Equipement = { type: eq.type, quantite: quantite(clause) };
      const p = puissance(clause);
      if (p) e.puissanceW = p;
      const l = longueur(clause);
      if (l) e.longueurM = l;
      if (/\btri(?:phas[ée]e?)?(?![a-zà-ü])/.test(clause)) e.tri = true;
      if (e.type === "spot" || e.type === "eclairage") {
        e.allumage = allumage ?? "simple";
        dernierEclairage = e;
      }
      piece.equipements.push(e);
    }
  }

  const surfaceTotale = t.match(/(\d+(?:[.,]\d+)?)\s*m(?:²|2)\b/);
  const nbPieces = t.match(/(\d+|un|deux|trois|quatre|cinq|six)\s*pi[èe]ces?/);
  const tertiaire = /local|commerce|magasin|boutique|restaurant|atelier|entreprise|bureaux|cabinet|usine|entrep[ôo]t|professionnel/.test(t);
  const tri = /\btri(?:phas[ée]e?)?(?![a-zà-ü])/.test(t);

  const toutes = [general, ...resultat.values()].filter((p) => p.equipements.length || p.id !== "general");
  const surfaceDeclaree = surfaceTotale && !pieces.some((p) => t.slice(p.fin, p.fin + 40).includes(surfaceTotale[0])) ? Number(surfaceTotale[1].replace(",", ".")) : undefined;
  let surface = surfaceDeclaree;
  if (!surface && nbPieces) {
    const n = /^\d+$/.test(nbPieces[1]) ? Number(nbPieces[1]) : NOMBRES[nbPieces[1]];
    surface = 20 + n * 15; // estimation : F2 ≈ 50 m²
  }

  return {
    projet: {
      nom: nbPieces ? `Logement ${nbPieces[0]}` : tertiaire ? "Local professionnel" : "Projet",
      typeProjet: tertiaire ? "tertiaire" : "residentiel",
      alimentation: tri ? "tri" : "mono",
      gamme: "auto",
      surfaceTotaleM2: surface,
      pieces: toutes,
    },
    nonReconnu,
  };
}
