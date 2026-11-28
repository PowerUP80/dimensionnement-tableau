// Règles et tableaux de référence — NF C 15-100 (partie 1, version 2024 applicable au 01/09/2025),
// guide UTE C 15-105 pour la chute de tension, IEC 60364-5-52 pour les courants admissibles.
// ⚠ Ces valeurs doivent être validées par un professionnel avant toute exploitation commerciale.

import type { Courbe, Isolant, ModePose, TypeDiff, TypeEquipement, TypePiece } from "./types";

export const TENSION_MONO = 230;
export const TENSION_TRI = 400;

/** Sections normalisées (mm²) */
export const SECTIONS = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240];

/** Calibres normalisés des disjoncteurs (A) */
export const CALIBRES = [1, 2, 3, 4, 6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250];

/**
 * Courants admissibles Iz (A), cuivre, 30 °C, par mode de pose / isolant / nb de conducteurs chargés.
 * Source : IEC 60364-5-52 tableaux B.52.2 à B.52.5 (repris par la NF C 15-100 partie 5-52).
 * Index aligné sur SECTIONS jusqu'à 120 mm² (au-delà : extrapolation prudente).
 */
type TableIz = Record<ModePose, Record<Isolant, { 2: number[]; 3: number[] }>>;
export const IZ: TableIz = {
  B1: {
    PVC: { 2: [17.5, 24, 32, 41, 57, 76, 101, 125, 151, 192, 232, 269], 3: [15.5, 21, 28, 36, 50, 68, 89, 110, 134, 171, 207, 239] },
    PR: { 2: [23, 31, 42, 54, 75, 100, 133, 164, 198, 253, 306, 354], 3: [20, 28, 37, 48, 66, 88, 117, 144, 175, 222, 269, 312] },
  },
  B2: {
    PVC: { 2: [16.5, 23, 30, 38, 52, 69, 90, 111, 133, 168, 201, 232], 3: [15, 20, 27, 34, 46, 62, 80, 99, 118, 149, 179, 206] },
    PR: { 2: [22, 30, 40, 51, 69, 91, 119, 146, 175, 221, 265, 305], 3: [19.5, 26, 35, 44, 60, 80, 105, 128, 154, 194, 233, 268] },
  },
  C: {
    PVC: { 2: [19.5, 27, 36, 46, 63, 85, 112, 138, 168, 213, 258, 299], 3: [17.5, 24, 32, 41, 57, 76, 96, 119, 144, 184, 223, 259] },
    PR: { 2: [24, 33, 45, 58, 80, 107, 138, 171, 209, 269, 328, 382], 3: [22, 30, 40, 52, 71, 96, 119, 147, 179, 229, 278, 322] },
  },
  E: {
    PVC: { 2: [22, 30, 40, 51, 70, 94, 119, 148, 180, 232, 282, 328], 3: [18.5, 25, 34, 43, 60, 80, 101, 126, 153, 196, 238, 276] },
    PR: { 2: [26, 36, 49, 63, 86, 115, 149, 185, 225, 289, 352, 410], 3: [23, 32, 42, 54, 75, 100, 127, 158, 192, 246, 298, 346] },
  },
  D1: {
    PVC: { 2: [22, 29, 37, 46, 60, 78, 99, 119, 140, 173, 204, 231], 3: [18, 24, 30, 38, 50, 64, 82, 98, 116, 143, 169, 192] },
    PR: { 2: [25, 33, 43, 53, 71, 91, 116, 139, 164, 203, 239, 271], 3: [21, 28, 36, 44, 58, 75, 96, 115, 135, 167, 197, 223] },
  },
};

export const LIBELLE_POSE: Record<ModePose, string> = {
  B1: "Conducteurs isolés sous conduit encastré (ICTA)",
  B2: "Câble multiconducteur sous conduit / goulotte",
  C: "Câble fixé sur paroi",
  E: "Câble sur chemin de câbles perforé",
  D1: "Câble enterré sous fourreau",
};

/** Facteur de correction de température ambiante (référence 30 °C) */
export function facteurTemperature(isolant: Isolant, t: number): number {
  const pvc: [number, number][] = [[10, 1.22], [15, 1.17], [20, 1.12], [25, 1.06], [30, 1], [35, 0.94], [40, 0.87], [45, 0.79], [50, 0.71], [55, 0.61], [60, 0.5]];
  const pr: [number, number][] = [[10, 1.15], [15, 1.12], [20, 1.08], [25, 1.04], [30, 1], [35, 0.96], [40, 0.91], [45, 0.87], [50, 0.82], [55, 0.76], [60, 0.71]];
  const table = isolant === "PVC" ? pvc : pr;
  for (const [temp, k] of table) if (t <= temp) return k;
  return table[table.length - 1][1];
}

/** Facteur de groupement (circuits jointifs, tableau B.52.17) */
export function facteurGroupement(n: number): number {
  const t: [number, number][] = [[1, 1], [2, 0.8], [3, 0.7], [4, 0.65], [5, 0.6], [6, 0.57], [7, 0.54], [8, 0.52], [9, 0.5], [12, 0.45], [16, 0.41], [20, 0.38]];
  for (const [nb, k] of t) if (n <= nb) return k;
  return 0.38;
}

export function iz(section: number, pose: ModePose, isolant: Isolant, conducteursCharges: 2 | 3): number {
  const idx = SECTIONS.indexOf(section);
  const col = IZ[pose][isolant][conducteursCharges];
  if (idx < 0) return 0;
  if (idx < col.length) return col[idx];
  // extrapolation au-delà de 120 mm² (≈ S^0.8)
  const ref = col[col.length - 1];
  return Math.round(ref * Math.pow(section / 120, 0.8));
}

// --- Chute de tension (UTE C 15-105) -------------------------------------
export const RHO_CU = 0.0225; // Ω·mm²/m (cuivre, en service)
export const LAMBDA = 0.00008; // Ω/m (réactance linéique)

/** Limites de chute de tension depuis l'origine de l'installation (%) */
export function chuteMax(source: "reseau_public_bt" | "poste_prive", eclairage: boolean): number {
  if (source === "reseau_public_bt") return eclairage ? 3 : 5;
  return eclairage ? 6 : 8;
}

export function chuteTension(params: { ib: number; longueurM: number; section: number; cosPhi: number; tri: boolean }): number {
  const { ib, longueurM, section, cosPhi, tri } = params;
  const b = tri ? 1 : 2;
  const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
  const du = b * (RHO_CU * (longueurM / section) * cosPhi + LAMBDA * longueurM * sinPhi) * ib;
  return (100 * du) / TENSION_MONO;
}

// --- Règles résidentielles NF C 15-100 ------------------------------------

/** Coefficient de simultanéité global appliqué au bilan de puissance */
export const KS_GLOBAL = { residentiel: 0.8, tertiaire: 0.9 };

export const REGLES_RESIDENTIEL = {
  eclairage: { maxPoints: 8, maxVaSpots: 2300, vaParPoint: 100, in: 16, section: 1.5 },
  prises16: { maxSocles: 8, in: 16, section: 1.5 },
  prises20: { maxSocles: 12, in: 20, section: 2.5 },
  prisesCuisine: { maxSocles: 6, in: 20, section: 2.5 },
  maxCircuitsParId: 8,
  chauffageMono: [
    { maxW: 2250, in: 10, section: 1.5 },
    { maxW: 3500, in: 16, section: 1.5 },
    { maxW: 4500, in: 20, section: 2.5 },
    { maxW: 5750, in: 25, section: 4 },
    { maxW: 7250, in: 32, section: 6 },
  ],
};

/** Nombre et type des ID 30 mA minimum selon la surface (logement, NF C 15-100 tableau 771.3) */
export function idMinimumSelonSurface(surface: number, chauffageElecW: number): { type: TypeDiff; calibre: number }[] {
  const grosChauffage = chauffageElecW > 8000;
  if (surface <= 35) return [{ type: "AC", calibre: grosChauffage ? 40 : 25 }, { type: "A", calibre: 40 }];
  if (surface <= 100) return [{ type: "AC", calibre: grosChauffage ? 63 : 40 }, { type: "AC", calibre: 40 }, { type: "A", calibre: 40 }];
  return [{ type: "AC", calibre: grosChauffage ? 63 : 40 }, { type: "AC", calibre: 40 }, { type: "AC", calibre: 40 }, { type: "A", calibre: 40 }];
}

/** Minimum de socles par pièce (logement) */
export const MIN_PRISES: Partial<Record<TypePiece, { min: number; message: string }>> = {
  sejour: { min: 5, message: "séjour : 1 socle par tranche de 4 m², minimum 5" },
  chambre: { min: 3, message: "chambre : minimum 3 socles" },
  cuisine: { min: 6, message: "cuisine : minimum 6 socles dont 4 au-dessus du plan de travail" },
  bureau: { min: 3, message: "bureau : minimum 3 socles" },
  entree: { min: 1, message: "entrée / circulation : minimum 1 socle" },
  couloir: { min: 1, message: "circulation : minimum 1 socle" },
  sdb: { min: 1, message: "salle d'eau : minimum 1 socle hors volumes" },
};

/** Abonnements monophasés / triphasés usuels (kVA) et calibres du disjoncteur de branchement */
export const ABONNEMENTS_MONO = [3, 6, 9, 12];
export const ABONNEMENTS_TRI = [6, 9, 12, 15, 18, 24, 30, 36];
/** Calibre du disjoncteur de branchement (A par phase) : mono 5 A/kVA, tri 10 A pour 6 kVA */
export function calibreBranchement(kva: number, tri: boolean): number {
  return tri ? Math.round((kva * 10) / 6) : kva * 5;
}

// --- Profils des équipements ---------------------------------------------

export interface ProfilEquipement {
  libelle: string;
  puissanceW: number;
  cosPhi: number;
  /** coefficient d'utilisation × simultanéité pour le bilan */
  foisonnement: number;
  courbe: Courbe;
  typeDiff: TypeDiff;
  /** circuit spécialisé imposé par la norme : calibre / section (mono) */
  specialise?: { in: number; section: number };
  /** compte comme un socle sur un circuit prises */
  socle?: boolean;
  /** un circuit par appareil */
  dedie?: boolean;
  /** différentiel dédié obligatoire */
  diffDedie?: boolean;
}

export const PROFILS: Record<TypeEquipement, ProfilEquipement> = {
  eclairage: { libelle: "Point lumineux", puissanceW: 100, cosPhi: 0.95, foisonnement: 0.5, courbe: "C", typeDiff: "AC" },
  spot: { libelle: "Spot", puissanceW: 10, cosPhi: 0.9, foisonnement: 0.5, courbe: "C", typeDiff: "AC" },
  prise: { libelle: "Prise 16 A", puissanceW: 300, cosPhi: 0.9, foisonnement: 0.2, courbe: "C", typeDiff: "AC", socle: true },
  prise_commandee: { libelle: "Prise commandée", puissanceW: 300, cosPhi: 0.9, foisonnement: 0.2, courbe: "C", typeDiff: "AC", socle: true },
  hotte: { libelle: "Hotte", puissanceW: 250, cosPhi: 0.9, foisonnement: 0.5, courbe: "C", typeDiff: "AC", socle: true },
  micro_ondes: { libelle: "Micro-ondes", puissanceW: 1200, cosPhi: 0.95, foisonnement: 0.3, courbe: "C", typeDiff: "A", socle: true },
  plaque: { libelle: "Plaque de cuisson", puissanceW: 7200, cosPhi: 1, foisonnement: 0.5, courbe: "C", typeDiff: "A", specialise: { in: 32, section: 6 }, dedie: true },
  four: { libelle: "Four", puissanceW: 3500, cosPhi: 1, foisonnement: 0.5, courbe: "C", typeDiff: "A", specialise: { in: 20, section: 2.5 }, dedie: true },
  lave_vaisselle: { libelle: "Lave-vaisselle", puissanceW: 2200, cosPhi: 0.95, foisonnement: 0.6, courbe: "C", typeDiff: "A", specialise: { in: 20, section: 2.5 }, dedie: true },
  lave_linge: { libelle: "Lave-linge", puissanceW: 2200, cosPhi: 0.95, foisonnement: 0.6, courbe: "C", typeDiff: "A", specialise: { in: 20, section: 2.5 }, dedie: true },
  seche_linge: { libelle: "Sèche-linge", puissanceW: 2500, cosPhi: 0.95, foisonnement: 0.6, courbe: "C", typeDiff: "A", specialise: { in: 20, section: 2.5 }, dedie: true },
  refrigerateur: { libelle: "Réfrigérateur", puissanceW: 300, cosPhi: 0.8, foisonnement: 0.8, courbe: "C", typeDiff: "A", specialise: { in: 20, section: 2.5 }, dedie: true },
  congelateur: { libelle: "Congélateur", puissanceW: 300, cosPhi: 0.8, foisonnement: 0.8, courbe: "C", typeDiff: "A", specialise: { in: 20, section: 2.5 }, dedie: true },
  chauffe_eau: { libelle: "Chauffe-eau électrique", puissanceW: 3000, cosPhi: 1, foisonnement: 1, courbe: "C", typeDiff: "AC", specialise: { in: 20, section: 2.5 }, dedie: true },
  radiateur: { libelle: "Radiateur", puissanceW: 1500, cosPhi: 1, foisonnement: 0.8, courbe: "C", typeDiff: "AC" },
  seche_serviettes: { libelle: "Sèche-serviettes", puissanceW: 750, cosPhi: 1, foisonnement: 0.8, courbe: "C", typeDiff: "AC" },
  plancher_chauffant: { libelle: "Plancher chauffant", puissanceW: 3000, cosPhi: 1, foisonnement: 0.8, courbe: "C", typeDiff: "AC", dedie: true },
  climatisation: { libelle: "Climatisation", puissanceW: 2500, cosPhi: 0.9, foisonnement: 0.8, courbe: "C", typeDiff: "F", dedie: true },
  pac: { libelle: "Pompe à chaleur", puissanceW: 6000, cosPhi: 0.9, foisonnement: 0.9, courbe: "C", typeDiff: "F", dedie: true },
  vmc: { libelle: "VMC", puissanceW: 100, cosPhi: 0.8, foisonnement: 1, courbe: "C", typeDiff: "AC", specialise: { in: 2, section: 1.5 }, dedie: true },
  interphone: { libelle: "Interphone / visiophone", puissanceW: 50, cosPhi: 0.9, foisonnement: 1, courbe: "C", typeDiff: "AC", specialise: { in: 2, section: 1.5 } },
  alarme: { libelle: "Alarme", puissanceW: 50, cosPhi: 0.9, foisonnement: 1, courbe: "C", typeDiff: "AC", specialise: { in: 2, section: 1.5 } },
  volet_roulant: { libelle: "Volet roulant", puissanceW: 150, cosPhi: 0.8, foisonnement: 0.5, courbe: "C", typeDiff: "AC" },
  portail: { libelle: "Portail motorisé", puissanceW: 400, cosPhi: 0.8, foisonnement: 0.3, courbe: "C", typeDiff: "AC", specialise: { in: 16, section: 1.5 }, dedie: true },
  coffret_communication: { libelle: "Coffret de communication", puissanceW: 200, cosPhi: 0.9, foisonnement: 1, courbe: "C", typeDiff: "AC", specialise: { in: 16, section: 1.5 }, dedie: true },
  irve: { libelle: "Borne de recharge VE", puissanceW: 7400, cosPhi: 1, foisonnement: 1, courbe: "C", typeDiff: "F", dedie: true, diffDedie: true },
  pv: { libelle: "Onduleur photovoltaïque", puissanceW: 3000, cosPhi: 1, foisonnement: 1, courbe: "C", typeDiff: "A", dedie: true, diffDedie: true },
  moteur: { libelle: "Moteur", puissanceW: 4000, cosPhi: 0.85, foisonnement: 0.75, courbe: "D", typeDiff: "A", dedie: true },
  pompe_piscine: { libelle: "Pompe de piscine", puissanceW: 1100, cosPhi: 0.85, foisonnement: 0.8, courbe: "D", typeDiff: "A", dedie: true },
  circuit_libre: { libelle: "Circuit", puissanceW: 2000, cosPhi: 0.9, foisonnement: 0.7, courbe: "C", typeDiff: "A", dedie: true },
};

export const LIBELLE_PIECE: Record<TypePiece, string> = {
  sejour: "Séjour / salon", chambre: "Chambre", cuisine: "Cuisine", sdb: "Salle de bain", wc: "WC",
  entree: "Entrée", couloir: "Couloir / dégagement", bureau: "Bureau", cellier: "Cellier", garage: "Garage",
  exterieur: "Extérieur", buanderie: "Buanderie", local_technique: "Local technique", commerce: "Surface de vente",
  atelier: "Atelier", autre: "Autre",
};

export function calibreSuperieur(i: number): number {
  return CALIBRES.find((c) => c >= i - 1e-9) ?? CALIBRES[CALIBRES.length - 1];
}
