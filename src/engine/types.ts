// Modèle de données du dimensionnement (entrée = besoin client, sortie = tableau dimensionné)

export type Alimentation = "mono" | "tri";
export type TypeProjet = "residentiel" | "tertiaire";
export type Gamme = "resi9" | "acti9";
export type Allumage = "simple" | "va-et-vient" | "double-allumage" | "telerupteur" | "detecteur" | "variateur";
export type ModePose = "B1" | "B2" | "C" | "E" | "D1";
export type Isolant = "PVC" | "PR";
export type Courbe = "B" | "C" | "D";
export type TypeDiff = "AC" | "A" | "F" | "B";
export type Poles = "1P+N" | "2P" | "3P" | "3P+N" | "4P";
export type Phase = "L1" | "L2" | "L3" | "TRI";
export type Source = "reseau_public_bt" | "poste_prive";

export type TypePiece =
  | "sejour" | "chambre" | "cuisine" | "sdb" | "wc" | "entree" | "couloir" | "bureau"
  | "cellier" | "garage" | "exterieur" | "buanderie" | "local_technique" | "commerce" | "atelier" | "autre";

export type TypeEquipement =
  // éclairage et prises
  | "eclairage" | "spot" | "prise" | "prise_commandee"
  // cuisine / électroménager
  | "plaque" | "four" | "lave_vaisselle" | "lave_linge" | "seche_linge" | "refrigerateur" | "congelateur"
  | "hotte" | "micro_ondes"
  // confort / chauffage
  | "chauffe_eau" | "radiateur" | "seche_serviettes" | "plancher_chauffant" | "climatisation" | "pac"
  // courants faibles et automatismes
  | "vmc" | "interphone" | "alarme" | "volet_roulant" | "portail" | "coffret_communication"
  // énergie et force
  | "irve" | "pv" | "moteur" | "pompe_piscine" | "circuit_libre";

export interface Equipement {
  type: TypeEquipement;
  quantite: number;
  /** puissance unitaire en W (si absente : valeur par défaut du type) */
  puissanceW?: number;
  allumage?: Allumage;
  /** triphasé (moteur, IRVE 11/22 kW, PAC tri…) */
  tri?: boolean;
  /** longueur réelle du câble depuis le tableau, en m (sinon longueur de la pièce / du projet) */
  longueurM?: number;
  libelle?: string;
}

export interface Piece {
  id: string;
  nom: string;
  type: TypePiece;
  surfaceM2?: number;
  /** longueur moyenne tableau → pièce, en m */
  longueurM?: number;
  equipements: Equipement[];
}

export interface Projet {
  nom: string;
  client?: string;
  adresse?: string;
  typeProjet: TypeProjet;
  alimentation: Alimentation;
  /** "auto" = Resi9 en résidentiel, Acti9 en tertiaire */
  gamme?: Gamme | "auto";
  surfaceTotaleM2?: number;
  source?: Source;
  /** chute de tension déjà consommée en amont du tableau (%), ex. tableau divisionnaire */
  chuteAmontPct?: number;
  modePose?: ModePose;
  isolant?: Isolant;
  temperatureC?: number;
  /** nombre de circuits jointifs (facteur de groupement) */
  circuitsJointifs?: number;
  longueurDefautM?: number;
  options?: {
    /** compter les spots par puissance (≤ 2300 VA / circuit) plutôt que 8 points max */
    spotsParPuissance?: boolean;
    /** tous les ID en type A (au lieu de AC pour éclairage / prises) */
    toutTypeA?: boolean;
    parafoudre?: boolean;
    /** réserve de modules libres (%) — NF C 15-100 : 20 % minimum */
    reservePct?: number;
  };
  pieces: Piece[];
}

export interface Circuit {
  repere: string;
  designation: string;
  categorie: CategorieCircuit;
  pieces: string[];
  /** nombre de points / socles / appareils */
  nbPoints: number;
  puissanceW: number;
  cosPhi: number;
  tri: boolean;
  ib: number;
  in: number;
  courbe: Courbe;
  poles: Poles;
  sectionMm2: number;
  sectionNormeMm2: number;
  longueurM: number;
  chuteTensionPct: number;
  chuteMaxPct: number;
  iz: number;
  cable: string;
  phase: Phase;
  typeDiffRequis: TypeDiff;
  /** circuit qui exige son propre différentiel (IRVE, PV…) */
  diffDedie: boolean;
  differentiel?: string;
  reference: string;
  modules: number;
  notes: string[];
}

export type CategorieCircuit =
  | "eclairage" | "prises" | "prises_cuisine" | "specialise" | "chauffage" | "eau_chaude"
  | "courants_faibles" | "automatisme" | "irve" | "pv" | "moteur" | "climatisation" | "divers";

export interface Differentiel {
  repere: string;
  calibre: number;
  type: TypeDiff;
  sensibiliteMa: number;
  poles: "2P" | "4P";
  circuits: string[];
  reference: string;
  designation: string;
  modules: number;
  phase: Phase;
}

export interface LigneNomenclature {
  reference: string;
  designation: string;
  gamme: string;
  quantite: number;
  categorie: string;
}

export interface ModuleImplantation {
  repere: string;
  libelle: string;
  largeur: number;
  genre: "diff" | "dj" | "tete" | "contacteur" | "parafoudre" | "reserve" | "autre";
}

export interface Rangee {
  numero: number;
  modules: ModuleImplantation[];
  utilises: number;
}

export interface Avertissement {
  niveau: "info" | "attention" | "non_conforme";
  message: string;
}

export interface Resultat {
  projet: Projet;
  gamme: Gamme;
  circuits: Circuit[];
  differentiels: Differentiel[];
  tete: {
    designation: string;
    reference: string;
    calibre: number;
    poles: Poles;
    abonnementKva?: number;
    note: string;
  };
  bilan: {
    puissanceInstalleeW: number;
    puissanceFoisonneeW: number;
    courantEmploiA: number;
    coefSimultaneite: number;
    abonnementKva?: number;
    phases?: { L1: number; L2: number; L3: number };
  };
  coffret: { reference: string; designation: string; rangees: number; modulesParRangee: number };
  implantation: Rangee[];
  nomenclature: LigneNomenclature[];
  avertissements: Avertissement[];
}

/** Ce que le client (non connecté) reçoit : pas de références, de sections ni de schémas */
export interface Resume {
  niveau: "resume";
  gamme: Gamme;
  circuits: Pick<Circuit, "repere" | "designation" | "in" | "differentiel" | "pieces">[];
  differentiels: Pick<Differentiel, "repere" | "calibre" | "type" | "poles" | "phase" | "circuits">[];
  tete: { designation: string; note: string; calibre: number };
  bilan: Resultat["bilan"];
  coffret: { rangees: number; modulesParRangee: number };
  avertissements: Avertissement[];
}
