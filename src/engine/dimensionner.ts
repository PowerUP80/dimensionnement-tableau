import {
  ABONNEMENTS_MONO, ABONNEMENTS_TRI, CALIBRES, KS_GLOBAL, LIBELLE_PIECE, MIN_PRISES, PROFILS, REGLES_RESIDENTIEL, SECTIONS,
  TENSION_MONO, TENSION_TRI, calibreBranchement, calibreSuperieur, chuteMax, chuteTension, facteurGroupement,
  facteurTemperature, idMinimumSelonSurface, iz,
} from "./normes";
import {
  CONTACTEUR_HC, coffret, contacteurPuissance, disjoncteur, interrupteurDifferentiel, interrupteurGeneral, parafoudre, peigne,
  type Article,
} from "./catalogue";
import type {
  Avertissement, CategorieCircuit, Circuit, Courbe, Differentiel, Equipement, Gamme, Isolant, LigneNomenclature,
  ModePose, ModuleImplantation, Phase, Piece, Poles, Projet, Rangee, Resultat, TypeDiff, TypeEquipement,
} from "./types";

interface Contexte {
  projet: Projet;
  gamme: Gamme;
  pose: ModePose;
  isolant: Isolant;
  k: number;
  source: "reseau_public_bt" | "poste_prive";
  chuteAmont: number;
  longueurDefaut: number;
  residentiel: boolean;
  tri: boolean;
}

/** Brouillon de circuit avant calcul électrique */
interface Brouillon {
  designation: string;
  categorie: CategorieCircuit;
  pieces: string[];
  nbPoints: number;
  puissanceW: number;
  puissanceFoisonneeW: number;
  cosPhi: number;
  tri: boolean;
  neutre: boolean;
  courbe: Courbe;
  typeDiff: TypeDiff;
  diffDedie: boolean;
  /** calibre / section imposés par la norme (résidentiel) */
  inImpose?: number;
  sectionMin: number;
  /** Ib pris pour le calcul de chute de tension (prises : In) */
  ibChuteEgalIn?: boolean;
  longueurM: number;
  notes: string[];
  accessoires: Article[];
  moteur?: boolean;
}

const ORDRE_CATEGORIES: CategorieCircuit[] = [
  "eclairage", "prises", "prises_cuisine", "specialise", "chauffage", "eau_chaude", "climatisation",
  "automatisme", "courants_faibles", "moteur", "irve", "pv", "divers",
];

const ARTICLE_TELERUPTEUR: Article = {
  reference: "A9C30811",
  designation: "Télérupteur Acti9 iTL 16 A 1F 230 V",
  gamme: "Acti9 iTL",
  modules: 1,
  verifie: false,
};

export function dimensionner(projetEntree: Projet): Resultat {
  const projet: Projet = structuredClone(projetEntree);
  const residentiel = projet.typeProjet === "residentiel";
  const ctx: Contexte = {
    projet,
    gamme: projet.gamme && projet.gamme !== "auto" ? projet.gamme : residentiel ? "resi9" : "acti9",
    pose: projet.modePose ?? (residentiel ? "B1" : "E"),
    isolant: projet.isolant ?? (residentiel ? "PVC" : "PR"),
    k: 1,
    source: projet.source ?? "reseau_public_bt",
    chuteAmont: projet.chuteAmontPct ?? 0,
    longueurDefaut: projet.longueurDefautM ?? (residentiel ? 15 : 25),
    residentiel,
    tri: projet.alimentation === "tri",
  };
  ctx.k = facteurTemperature(ctx.isolant, projet.temperatureC ?? 30) * facteurGroupement(projet.circuitsJointifs ?? 1);

  const avertissements: Avertissement[] = [];
  ajouterObligatoires(projet, avertissements);
  controlesPieces(projet, avertissements);

  const brouillons = construireBrouillons(ctx, avertissements);
  const circuits = brouillons.map((b, i) => calculerCircuit(ctx, b, `C${i + 1}`, avertissements));

  const differentiels = grouperDifferentiels(ctx, circuits, brouillons);
  equilibrerPhases(ctx, circuits, differentiels, brouillons);

  // Bilan de puissance
  const puissanceInstalleeW = brouillons.reduce((s, b) => s + b.puissanceW, 0);
  const ks = residentiel ? KS_GLOBAL.residentiel : KS_GLOBAL.tertiaire;
  const puissanceFoisonneeW = ks * brouillons.reduce((s, b) => s + b.puissanceFoisonneeW, 0);
  const courantEmploiA = ctx.tri
    ? puissanceFoisonneeW / (Math.sqrt(3) * TENSION_TRI * 0.95)
    : puissanceFoisonneeW / (TENSION_MONO * 0.95);
  const phases = ctx.tri ? chargeParPhase(circuits, brouillons) : undefined;

  // Tête de tableau
  const kva = puissanceFoisonneeW / 1000 / 0.95;
  let abonnementKva: number | undefined;
  let tete: Resultat["tete"];
  const articlesTete: Article[] = [];
  if (!ctx.tri && kva > 12) {
    avertissements.push({
      niveau: "attention",
      message: `Puissance foisonnée ${kva.toFixed(1)} kVA > 12 kVA : un branchement triphasé est recommandé.`,
    });
  }
  if (kva <= 36) {
    const liste = ctx.tri ? ABONNEMENTS_TRI : ABONNEMENTS_MONO;
    abonnementKva = liste.find((p) => p >= kva) ?? liste[liste.length - 1];
    const cal = calibreBranchement(abonnementKva, ctx.tri);
    tete = {
      designation: `Disjoncteur de branchement (AGCP) différentiel 500 mA ${ctx.tri ? "4P" : "2P"}, réglé à ${cal} A`,
      reference: "Fourni par le gestionnaire de réseau (Enedis)",
      calibre: cal,
      poles: ctx.tri ? "4P" : "2P",
      abonnementKva,
      note: `Abonnement conseillé : ${abonnementKva} kVA ${ctx.tri ? "triphasé" : "monophasé"} (puissance foisonnée env. ${kva.toFixed(1)} kVA).`,
    };
    if (!residentiel) {
      const ig = interrupteurGeneral(calibreSuperieurDe([40, 63, 100, 125], cal), ctx.tri);
      articlesTete.push(ig);
      tete.note += ` ${ig.designation} en tête de tableau.`;
    }
  } else {
    const ibTete = courantEmploiA * 1.1;
    const cal = calibreSuperieur(ibTete);
    tete = {
      designation: `Disjoncteur général ComPacT NSX ${cal} A 4P (tarif jaune / vert)`,
      reference: `ComPacT NSX ${cal}A 4P (réf. à confirmer)`,
      calibre: cal,
      poles: "4P",
      note: `Puissance > 36 kVA (${kva.toFixed(0)} kVA) : raccordement tarif jaune ou poste de livraison. Étude de sélectivité à réaliser.`,
    };
    articlesTete.push({ reference: tete.reference, designation: tete.designation, gamme: "ComPacT NSX", modules: 0, verifie: false });
  }

  const parafoudreActif = projet.options?.parafoudre ?? true;
  if (parafoudreActif) {
    articlesTete.push(parafoudre(ctx.tri));
    avertissements.push({
      niveau: "info",
      message: "Parafoudre type 2 (In ≥ 5 kA) prévu en tête : obligatoire selon la NF C 15-100 2024 dans les cas prévus (zone, alimentation aérienne, équipements sensibles). Section de raccordement 6 mm² minimum.",
    });
  }

  // Implantation + coffret
  const { rangees, coffretArticle, modulesParRangee } = implanter(ctx, circuits, differentiels, brouillons, articlesTete);

  const nomenclature = construireNomenclature(ctx, circuits, differentiels, brouillons, articlesTete, coffretArticle, rangees.length);

  return {
    projet,
    gamme: ctx.gamme,
    circuits,
    differentiels,
    tete,
    bilan: {
      puissanceInstalleeW: Math.round(puissanceInstalleeW),
      puissanceFoisonneeW: Math.round(puissanceFoisonneeW),
      courantEmploiA: arrondi(courantEmploiA, 1),
      coefSimultaneite: ks,
      abonnementKva,
      phases,
    },
    coffret: { reference: coffretArticle.reference, designation: coffretArticle.designation, rangees: rangees.length, modulesParRangee },
    implantation: rangees,
    nomenclature,
    avertissements,
  };
}

// ---------------------------------------------------------------------------

function ajouterObligatoires(projet: Projet, av: Avertissement[]) {
  if (projet.typeProjet !== "residentiel") return;
  const tous = projet.pieces.flatMap((p) => p.equipements.map((e) => e.type));
  let general = projet.pieces.find((p) => p.id === "general");
  const assurerGeneral = () => {
    if (!general) {
      general = { id: "general", nom: "Général", type: "autre", equipements: [] };
      projet.pieces.push(general);
    }
    return general;
  };
  if (!tous.includes("vmc")) {
    assurerGeneral().equipements.push({ type: "vmc", quantite: 1 });
    av.push({ niveau: "info", message: "Circuit VMC ajouté automatiquement (ventilation obligatoire en logement). Supprimez-le si la ventilation existe déjà." });
  }
  if (!tous.includes("coffret_communication")) {
    assurerGeneral().equipements.push({ type: "coffret_communication", quantite: 1 });
    av.push({ niveau: "info", message: "Circuit dédié au coffret de communication (GTL) ajouté automatiquement, conformément à la NF C 15-100." });
  }
}

function controlesPieces(projet: Projet, av: Avertissement[]) {
  if (projet.typeProjet !== "residentiel") return;
  for (const piece of projet.pieces) {
    if (piece.id === "general") continue;
    const socles = piece.equipements.filter((e) => PROFILS[e.type].socle && e.type !== "hotte").reduce((s, e) => s + e.quantite, 0);
    const regle = MIN_PRISES[piece.type];
    let min = regle?.min ?? 0;
    if (piece.type === "sejour" && piece.surfaceM2) min = Math.max(5, Math.ceil(piece.surfaceM2 / 4));
    if (regle && socles < min) {
      av.push({ niveau: "non_conforme", message: `${piece.nom} : ${socles} socle(s) prévu(s), ${min} minimum (${regle.message}).` });
    }
    const habitable = ["sejour", "chambre", "cuisine", "sdb", "bureau", "entree", "couloir", "wc"].includes(piece.type);
    const lumiere = piece.equipements.some((e) => e.type === "eclairage" || e.type === "spot");
    if (habitable && !lumiere) {
      av.push({ niveau: "non_conforme", message: `${piece.nom} : aucun point d'éclairage prévu (1 point minimum par pièce).` });
    }
    if (piece.type === "sdb") {
      av.push({ niveau: "info", message: `${piece.nom} : respecter les volumes 0 à 2 de la salle d'eau (pas de prise en volumes 0-1-2, liaison équipotentielle supplémentaire si nécessaire).` });
    }
  }
}

function longueur(ctx: Contexte, piece: Piece | undefined, e?: Equipement): number {
  return e?.longueurM ?? piece?.longueurM ?? ctx.longueurDefaut;
}

interface Lot {
  piece: Piece;
  qte: number;
  charge: number;
  puissance: number;
  e: Equipement;
}

/** Remplissage « first-fit » : les pièces ne sont coupées que si elles dépassent la capacité d'un circuit */
function remplir(lots: Lot[], capacite: number): Lot[][] {
  const bacs: { lots: Lot[]; charge: number }[] = [];
  const unitaires: Lot[] = [];
  for (const lot of lots) {
    if (lot.charge <= capacite + 1e-9) {
      unitaires.push(lot);
      continue;
    }
    // découpe d'une pièce trop chargée
    const parUnite = lot.charge / lot.qte;
    let reste = lot.qte;
    while (reste > 0) {
      const n = Math.min(reste, Math.max(1, Math.floor((capacite + 1e-9) / parUnite)));
      unitaires.push({ ...lot, qte: n, charge: n * parUnite, puissance: (lot.puissance / lot.qte) * n });
      reste -= n;
    }
  }
  for (const lot of unitaires) {
    const bac = bacs.find((b) => b.charge + lot.charge <= capacite + 1e-9);
    if (bac) {
      bac.lots.push(lot);
      bac.charge += lot.charge;
    } else bacs.push({ lots: [lot], charge: lot.charge });
  }
  return bacs.map((b) => b.lots);
}

function nomsPieces(lots: Lot[]): string[] {
  return [...new Set(lots.map((l) => l.piece.nom))];
}

function construireBrouillons(ctx: Contexte, av: Avertissement[]): Brouillon[] {
  const { projet } = ctx;
  const R = REGLES_RESIDENTIEL;
  const brouillons: Brouillon[] = [];
  const spotsParPuissance = projet.options?.spotsParPuissance ?? false;

  // --- Éclairage -----------------------------------------------------------
  const lotsEclairage: Lot[] = [];
  const telerupteurs: string[] = [];
  for (const piece of projet.pieces) {
    for (const e of piece.equipements.filter((x) => x.type === "eclairage" || x.type === "spot")) {
      const p = e.puissanceW ?? PROFILS[e.type].puissanceW;
      const charge = e.type === "spot" && spotsParPuissance ? (p * e.quantite) / R.eclairage.maxVaSpots : e.quantite / R.eclairage.maxPoints;
      lotsEclairage.push({ piece, qte: e.quantite, charge, puissance: Math.max(p, e.type === "eclairage" ? R.eclairage.vaParPoint : p) * e.quantite, e });
      if (e.allumage === "telerupteur") telerupteurs.push(piece.nom);
    }
  }
  for (const bac of remplir(lotsEclairage, 1)) {
    const nb = bac.reduce((s, l) => s + l.qte, 0);
    const pw = bac.reduce((s, l) => s + l.puissance, 0);
    const notes = [
      ...new Set(
        bac.map((l) => `${l.piece.nom} : ${l.qte} ${l.e.type === "spot" ? "spot(s)" : "point(s)"}${l.e.allumage ? `, allumage ${l.e.allumage}` : ""}`),
      ),
    ];
    const tlr = bac.filter((l) => l.e.allumage === "telerupteur").length;
    brouillons.push({
      designation: `Éclairage ${nomsPieces(bac).join(" + ")}`,
      categorie: "eclairage",
      pieces: nomsPieces(bac),
      nbPoints: nb,
      puissanceW: pw,
      puissanceFoisonneeW: pw * PROFILS.eclairage.foisonnement,
      cosPhi: 0.95,
      tri: false,
      neutre: true,
      courbe: "C",
      typeDiff: "AC",
      diffDedie: false,
      inImpose: ctx.residentiel ? R.eclairage.in : undefined,
      sectionMin: 1.5,
      longueurM: Math.max(...bac.map((l) => longueur(ctx, l.piece, l.e))),
      notes,
      accessoires: Array.from({ length: tlr }, () => ARTICLE_TELERUPTEUR),
    });
  }

  // --- Prises (hors cuisine) ---------------------------------------------------
  const maxSocles = R.prises20.maxSocles;
  const lotsPrises: Lot[] = [];
  const lotsCuisine: Lot[] = [];
  for (const piece of projet.pieces) {
    for (const e of piece.equipements.filter((x) => PROFILS[x.type].socle)) {
      const lot: Lot = { piece, qte: e.quantite, charge: 0, puissance: (e.puissanceW ?? PROFILS[e.type].puissanceW) * e.quantite, e };
      if (piece.type === "cuisine" && ctx.residentiel) {
        lot.charge = e.quantite / R.prisesCuisine.maxSocles;
        lotsCuisine.push(lot);
      } else {
        lot.charge = e.quantite / Math.min(8, maxSocles);
        lotsPrises.push(lot);
      }
    }
  }
  const creerPrises = (bac: Lot[], cuisine: boolean) => {
    const nb = bac.reduce((s, l) => s + l.qte, 0);
    const pw = bac.reduce((s, l) => s + l.puissance, 0);
    const typeDiff: TypeDiff = bac.some((l) => PROFILS[l.e.type].typeDiff === "A") ? "A" : "AC";
    brouillons.push({
      designation: cuisine ? `Prises cuisine (plan de travail)` : `Prises ${nomsPieces(bac).join(" + ")}`,
      categorie: cuisine ? "prises_cuisine" : "prises",
      pieces: nomsPieces(bac),
      nbPoints: nb,
      puissanceW: pw,
      puissanceFoisonneeW: Math.min(pw, 3680) * 0.3,
      cosPhi: 0.9,
      tri: false,
      neutre: true,
      courbe: "C",
      typeDiff,
      diffDedie: false,
      inImpose: ctx.residentiel ? R.prises20.in : undefined,
      sectionMin: 2.5,
      ibChuteEgalIn: true,
      longueurM: Math.max(...bac.map((l) => longueur(ctx, l.piece, l.e))),
      notes: [
        ...bac.map((l) => `${l.piece.nom} : ${l.qte} ${l.e.type === "prise" ? "socle(s)" : PROFILS[l.e.type].libelle.toLowerCase()}`),
        cuisine ? "Circuit dédié cuisine : 6 socles maximum" : "Norme : 12 socles max en 2,5 mm² / 20 A — limité à 8 par confort d'exploitation",
      ],
      accessoires: [],
    });
  };
  for (const bac of remplir(lotsPrises, 1)) creerPrises(bac, false);
  for (const bac of remplir(lotsCuisine, 1)) creerPrises(bac, true);

  // --- Chauffage par pièce -----------------------------------------------------
  for (const piece of projet.pieces) {
    const rads = piece.equipements.filter((e) => e.type === "radiateur" || e.type === "seche_serviettes");
    if (!rads.length) continue;
    const unitaires: Lot[] = rads.map((e) => {
      const p = e.puissanceW ?? PROFILS[e.type].puissanceW;
      return { piece, qte: e.quantite, charge: (p * e.quantite) / 4500, puissance: p * e.quantite, e };
    });
    for (const bac of remplir(unitaires, 1)) {
      const pw = bac.reduce((s, l) => s + l.puissance, 0);
      const palier = R.chauffageMono.find((c) => c.maxW >= pw) ?? R.chauffageMono[R.chauffageMono.length - 1];
      brouillons.push({
        designation: `Chauffage ${piece.nom}`,
        categorie: "chauffage",
        pieces: [piece.nom],
        nbPoints: bac.reduce((s, l) => s + l.qte, 0),
        puissanceW: pw,
        puissanceFoisonneeW: pw * 0.8,
        cosPhi: 1,
        tri: false,
        neutre: true,
        courbe: "C",
        typeDiff: "AC",
        diffDedie: false,
        inImpose: ctx.residentiel ? palier.in : undefined,
        sectionMin: palier.section,
        longueurM: longueur(ctx, piece, bac[0].e),
        notes: [`${bac.map((l) => `${l.qte} × ${PROFILS[l.e.type].libelle.toLowerCase()} ${l.puissance / l.qte} W`).join(", ")}`, "Fil pilote recommandé"],
        accessoires: [],
      });
    }
  }

  // --- Volets roulants (regroupés) -----------------------------------------------
  const volets: Lot[] = [];
  for (const piece of projet.pieces)
    for (const e of piece.equipements.filter((x) => x.type === "volet_roulant"))
      volets.push({ piece, qte: e.quantite, charge: e.quantite / 10, puissance: (e.puissanceW ?? 150) * e.quantite, e });
  for (const bac of remplir(volets, 1)) {
    const pw = bac.reduce((s, l) => s + l.puissance, 0);
    brouillons.push({
      designation: "Volets roulants",
      categorie: "automatisme",
      pieces: nomsPieces(bac),
      nbPoints: bac.reduce((s, l) => s + l.qte, 0),
      puissanceW: pw,
      puissanceFoisonneeW: pw * 0.5,
      cosPhi: 0.8,
      tri: false,
      neutre: true,
      courbe: "C",
      typeDiff: "AC",
      diffDedie: false,
      inImpose: ctx.residentiel ? 16 : undefined,
      sectionMin: 1.5,
      longueurM: Math.max(...bac.map((l) => longueur(ctx, l.piece, l.e))),
      notes: bac.map((l) => `${l.piece.nom} : ${l.qte} volet(s)`),
      accessoires: [],
    });
  }

  // --- Circuits spécialisés / dédiés -----------------------------------------------
  const regroupes: TypeEquipement[] = ["eclairage", "spot", "radiateur", "seche_serviettes", "volet_roulant"];
  for (const piece of projet.pieces) {
    for (const e of piece.equipements) {
      const profil = PROFILS[e.type];
      if (profil.socle || regroupes.includes(e.type)) continue;
      for (let i = 0; i < e.quantite; i++) brouillons.push(brouillonSpecialise(ctx, piece, e, av));
    }
  }

  // tri par catégorie pour un tableau lisible
  brouillons.sort((a, b) => ORDRE_CATEGORIES.indexOf(a.categorie) - ORDRE_CATEGORIES.indexOf(b.categorie));
  if (telerupteurs.length) {
    av.push({ niveau: "info", message: `Télérupteur(s) prévu(s) au tableau pour : ${[...new Set(telerupteurs)].join(", ")}.` });
  }
  return brouillons;
}

function brouillonSpecialise(ctx: Contexte, piece: Piece, e: Equipement, av: Avertissement[]): Brouillon {
  const profil = PROFILS[e.type];
  const p = e.puissanceW ?? profil.puissanceW;
  let tri = !!e.tri;
  if (tri && !ctx.tri) {
    av.push({ niveau: "attention", message: `${e.libelle ?? profil.libelle} (${piece.nom}) demandé en triphasé alors que l'alimentation est monophasée : calculé en monophasé.` });
    tri = false;
  }
  // IRVE / plaque : passage auto en tri au-delà de 7,4 kW si alimentation tri
  if (ctx.tri && !tri && (e.type === "irve" || e.type === "plaque" || e.type === "pac" || e.type === "moteur") && p > 7400) tri = true;

  const categorie: CategorieCircuit =
    e.type === "irve" ? "irve" : e.type === "pv" ? "pv" : e.type === "moteur" || e.type === "pompe_piscine" ? "moteur"
      : e.type === "chauffe_eau" ? "eau_chaude" : e.type === "climatisation" || e.type === "pac" ? "climatisation"
      : e.type === "plancher_chauffant" ? "chauffage"
      : ["vmc", "interphone", "alarme", "coffret_communication"].includes(e.type) ? "courants_faibles"
      : e.type === "portail" ? "automatisme" : e.type === "circuit_libre" ? "divers" : "specialise";

  const notes: string[] = [];
  const accessoires: Article[] = [];
  let inImpose: number | undefined;
  let sectionMin = 1.5;
  let typeDiff = profil.typeDiff;
  let courbe: Courbe = profil.courbe;
  const moteur = e.type === "moteur" || e.type === "pompe_piscine";

  if (ctx.residentiel && profil.specialise && !tri) {
    inImpose = profil.specialise.in;
    sectionMin = profil.specialise.section;
  }
  if (tri && e.type === "plaque") {
    inImpose = 20;
    sectionMin = 2.5;
    notes.push("Plaque raccordée en triphasé 3P+N 20 A");
  }
  if (e.type === "chauffe_eau") {
    accessoires.push(CONTACTEUR_HC);
    notes.push("Commande heures creuses par contacteur jour/nuit");
  }
  if (e.type === "irve" || e.type === "pv") sectionMin = 2.5;
  if (e.type === "irve") {
    notes.push("Point de recharge : circuit et DDR 30 mA dédiés (non partagés)");
    notes.push("DDR type F ; type B obligatoire si la borne n'intègre pas la détection de courant continu 6 mA (RDC-DD)");
    notes.push("Borne Schneider Charge / EVlink — gestion de charge recommandée");
  }
  if (e.type === "pv") {
    notes.push("Côté AC de l'onduleur uniquement ; partie DC (sectionneur, parafoudre DC) à étudier séparément");
    notes.push("DDR type A, ou type B si l'onduleur ne garantit pas l'absence de courant continu");
  }
  if (moteur) {
    courbe = "D";
    notes.push("Courbe D (courant de démarrage). Alternative : disjoncteur-moteur TeSys GV2/GV3 + contacteur TeSys");
  }
  if (e.type === "refrigerateur" || e.type === "congelateur") notes.push("Différentiel type F conseillé : limite les déclenchements intempestifs");
  if (e.type === "pac" || e.type === "climatisation") notes.push("Type F : équipement à variation de vitesse (NF C 15-100 2024)");
  if (ctx.projet.options?.toutTypeA && typeDiff === "AC") typeDiff = "A";

  // puissance électrique absorbée (moteur : puissance utile / rendement)
  const puissanceAbsorbee = moteur ? p / 0.85 : p;
  const contacteur = moteur && ctx.residentiel === false ? contacteurPuissance(calibreSuperieur(puissanceAbsorbee / ((tri ? Math.sqrt(3) * TENSION_TRI : TENSION_MONO) * profil.cosPhi)), tri) : undefined;
  if (contacteur) accessoires.push(contacteur);

  return {
    designation: `${e.libelle ?? profil.libelle}${piece.id === "general" ? "" : ` — ${piece.nom}`}`,
    categorie,
    pieces: [piece.nom],
    nbPoints: 1,
    puissanceW: puissanceAbsorbee,
    puissanceFoisonneeW: puissanceAbsorbee * profil.foisonnement,
    cosPhi: profil.cosPhi,
    tri,
    neutre: !(tri && moteur),
    courbe,
    typeDiff,
    diffDedie: !!profil.diffDedie,
    inImpose,
    sectionMin,
    longueurM: longueur(ctx, piece, e),
    notes,
    accessoires,
    moteur,
  };
}

function calculerCircuit(ctx: Contexte, b: Brouillon, repere: string, av: Avertissement[]): Circuit {
  const u = b.tri ? Math.sqrt(3) * TENSION_TRI : TENSION_MONO;
  let ib = b.puissanceW / (u * b.cosPhi);
  if (b.categorie === "prises" || b.categorie === "prises_cuisine") ib = Math.max(ib, 16);
  // charges continues (IRVE, onduleur PV) : calibre strictement supérieur au courant assigné (32 A → 40 A)
  const continu = b.categorie === "irve" || b.categorie === "pv";
  const marge = continu ? (CALIBRES.find((c) => c > Math.round(ib)) ?? ib) / ib : 1;
  let inA = b.inImpose ?? calibreSuperieur(ib * marge);
  if (b.categorie === "eclairage") inA = Math.max(inA, 10);
  if (b.categorie === "prises" || b.categorie === "prises_cuisine") inA = Math.max(inA, 16);
  if (b.inImpose && ib * marge > b.inImpose) inA = calibreSuperieur(ib * marge);
  // calibre minimal pratique
  if (inA < 2) inA = 2;
  // Resi9 XP n'a pas de 4 A ni 13 A : on arrondit au calibre disponible
  if (!CALIBRES.includes(inA)) inA = calibreSuperieur(inA);

  const conducteursCharges: 2 | 3 = b.tri ? 3 : 2;
  const notes = [...b.notes];

  // Section au courant admissible : Iz × k ≥ In
  let section = SECTIONS.find((s) => s >= b.sectionMin && iz(s, ctx.pose, ctx.isolant, conducteursCharges) * ctx.k >= inA) ?? SECTIONS[SECTIONS.length - 1];
  const sectionNorme = section;

  // Chute de tension
  const eclairage = b.categorie === "eclairage";
  const limite = chuteMax(ctx.source, eclairage) - ctx.chuteAmont;
  const ibChute = b.ibChuteEgalIn ? inA : ib;
  let du = chuteTension({ ib: ibChute, longueurM: b.longueurM, section, cosPhi: b.cosPhi, tri: b.tri });
  while (du > limite && section < SECTIONS[SECTIONS.length - 1]) {
    section = SECTIONS[SECTIONS.indexOf(section) + 1];
    du = chuteTension({ ib: ibChute, longueurM: b.longueurM, section, cosPhi: b.cosPhi, tri: b.tri });
  }
  if (section > sectionNorme) {
    notes.push(`Section portée de ${fmtS(sectionNorme)} à ${fmtS(section)} mm² pour la chute de tension (${b.longueurM} m)`);
  }
  if (du > limite) {
    av.push({ niveau: "non_conforme", message: `${repere} ${b.designation} : chute de tension ${du.toFixed(1)} % > ${limite} % même en ${section} mm².` });
  }
  if (b.moteur) {
    const duDem = chuteTension({ ib: ib * 6, longueurM: b.longueurM, section, cosPhi: 0.35, tri: b.tri });
    notes.push(`Chute de tension au démarrage ≈ ${duDem.toFixed(1)} % (limite usuelle 15 %)`);
    if (duDem > 15) av.push({ niveau: "attention", message: `${repere} ${b.designation} : chute de tension au démarrage ${duDem.toFixed(1)} % > 15 %. Prévoir un démarreur progressif ou augmenter la section.` });
  }

  const poles: Poles = b.tri ? (b.neutre ? "3P+N" : "3P") : "1P+N";
  const art = disjoncteur(ctx.gamme, poles, inA, b.courbe);
  const izVal = iz(section, ctx.pose, ctx.isolant, conducteursCharges) * ctx.k;

  return {
    repere,
    designation: b.designation,
    categorie: b.categorie,
    pieces: b.pieces,
    nbPoints: b.nbPoints,
    puissanceW: Math.round(b.puissanceW),
    cosPhi: b.cosPhi,
    tri: b.tri,
    ib: arrondi(ib, 1),
    in: inA,
    courbe: b.courbe,
    poles,
    sectionMm2: section,
    sectionNormeMm2: sectionNorme,
    longueurM: b.longueurM,
    chuteTensionPct: arrondi(du + ctx.chuteAmont, 2),
    chuteMaxPct: chuteMax(ctx.source, eclairage),
    iz: arrondi(izVal, 1),
    cable: designationCable(ctx, section, b.tri, b.neutre),
    phase: b.tri ? "TRI" : "L1",
    typeDiffRequis: b.typeDiff,
    diffDedie: b.diffDedie,
    reference: art.reference,
    modules: art.modules,
    notes,
  };
}

function designationCable(ctx: Contexte, s: number, tri: boolean, neutre: boolean): string {
  const nb = tri ? (neutre ? 5 : 4) : 3;
  if (ctx.pose === "B1") return `H07V-U/R ${nb} × ${fmtS(s)} mm² sous conduit ICTA`;
  return `U-1000 R2V ${nb}G${fmtS(s)} mm²`;
}

// --- Différentiels ------------------------------------------------------------

function grouperDifferentiels(ctx: Contexte, circuits: Circuit[], brouillons: Brouillon[]): Differentiel[] {
  const max = REGLES_RESIDENTIEL.maxCircuitsParId;
  const differentiels: Differentiel[] = [];
  const foisonne = (c: Circuit) => {
    const b = brouillons[circuits.indexOf(c)];
    return b.puissanceFoisonneeW / ((c.tri ? Math.sqrt(3) * TENSION_TRI : TENSION_MONO) * b.cosPhi);
  };

  // 1. différentiels dédiés (IRVE, PV)
  for (const c of circuits.filter((x) => x.diffDedie)) {
    const cal = calibreSuperieurDe([25, 40, 63, 80, 100], c.in);
    differentiels.push(nouveauDiff(ctx, cal, c.typeDiffRequis, c.tri, [c]));
  }

  // 2. groupes par type, mono / tri séparés
  const surface = ctx.projet.surfaceTotaleM2 ?? ctx.projet.pieces.reduce((s, p) => s + (p.surfaceM2 ?? 0), 0);
  const chauffageW = brouillons.filter((b) => b.categorie === "chauffage").reduce((s, b) => s + b.puissanceW, 0);
  const minima = ctx.residentiel ? idMinimumSelonSurface(surface || 50, chauffageW) : [];
  const toutA = ctx.projet.options?.toutTypeA ?? false;

  for (const tri of [false, true]) {
    for (const type of ["AC", "A", "F", "B"] as TypeDiff[]) {
      const liste = circuits.filter((c) => !c.diffDedie && c.tri === tri && (toutA && c.typeDiffRequis === "AC" ? "A" : c.typeDiffRequis) === type);
      if (!liste.length) continue;
      let nb = Math.ceil(liste.length / max);
      if (!tri && ctx.residentiel) {
        const mini = minima.filter((m) => (toutA && m.type === "AC" ? "A" : m.type) === type).length;
        nb = Math.min(liste.length, Math.max(nb, mini));
      }
      const groupes: Circuit[][] = Array.from({ length: nb }, () => []);
      const charges = Array(nb).fill(0);
      // répartition équilibrée : les éclairages d'abord, sur des ID différents
      const tries = [...liste].sort((a, b) => ORDRE_CATEGORIES.indexOf(a.categorie) - ORDRE_CATEGORIES.indexOf(b.categorie));
      for (const c of tries) {
        let meilleur = -1;
        for (let i = 0; i < nb; i++) {
          if (groupes[i].length >= max) continue;
          const memeCat = groupes[i].filter((x) => x.categorie === c.categorie).length;
          const score = memeCat * 1000 + groupes[i].length * 10 + charges[i] / 100;
          if (meilleur < 0) meilleur = i;
          else {
            const memeCatM = groupes[meilleur].filter((x) => x.categorie === c.categorie).length;
            const scoreM = memeCatM * 1000 + groupes[meilleur].length * 10 + charges[meilleur] / 100;
            if (score < scoreM) meilleur = i;
          }
        }
        if (meilleur < 0) {
          groupes.push([]);
          charges.push(0);
          meilleur = groupes.length - 1;
        }
        groupes[meilleur].push(c);
        charges[meilleur] += foisonne(c);
      }
      groupes.forEach((g, i) => {
        if (!g.length) return;
        const calMini = ctx.residentiel && !tri ? (minima.find((m) => m.type === type)?.calibre ?? 40) : 25;
        const inMax = Math.max(...g.map((c) => c.in));
        const cal = calibreSuperieurDe([25, 40, 63, 80, 100], Math.max(charges[i], calMini, inMax));
        differentiels.push(nouveauDiff(ctx, cal, type, tri, g));
      });
    }
  }

  // ordre d'affichage : AC, A, F, B puis dédiés
  const ordre: Record<TypeDiff, number> = { AC: 0, A: 1, F: 2, B: 3 };
  differentiels.sort((a, b) => {
    const da = a.circuits.length === 1 && circuits.find((c) => c.repere === a.circuits[0])?.diffDedie ? 1 : 0;
    const db = b.circuits.length === 1 && circuits.find((c) => c.repere === b.circuits[0])?.diffDedie ? 1 : 0;
    return da - db || ordre[a.type] - ordre[b.type];
  });
  differentiels.forEach((d, i) => {
    d.repere = `ID${i + 1}`;
    for (const r of d.circuits) {
      const c = circuits.find((x) => x.repere === r)!;
      c.differentiel = d.repere;
    }
  });
  // renumérotation des circuits dans l'ordre du tableau
  const ordreCircuits = differentiels.flatMap((d) => d.circuits);
  const map = new Map<string, string>();
  ordreCircuits.forEach((r, i) => map.set(r, `C${i + 1}`));
  for (const c of circuits) c.repere = map.get(c.repere) ?? c.repere;
  for (const d of differentiels) d.circuits = d.circuits.map((r) => map.get(r) ?? r);
  const indexParRepere = new Map(circuits.map((c, i) => [c, i] as const));
  const triees = [...circuits].sort((a, b) => Number(a.repere.slice(1)) - Number(b.repere.slice(1)));
  const brouillonsTries = triees.map((c) => brouillons[indexParRepere.get(c)!]);
  circuits.splice(0, circuits.length, ...triees);
  brouillons.splice(0, brouillons.length, ...brouillonsTries);
  return differentiels;
}

function nouveauDiff(ctx: Contexte, calibre: number, type: TypeDiff, tri: boolean, circuits: Circuit[]): Differentiel {
  if (ctx.gamme === "resi9" && type === "F") calibre = Math.max(calibre, 63);
  const art = interrupteurDifferentiel(ctx.gamme, tri, calibre, type);
  return {
    repere: "",
    calibre,
    type,
    sensibiliteMa: 30,
    poles: tri ? "4P" : "2P",
    circuits: circuits.map((c) => c.repere),
    reference: art.reference,
    designation: art.designation,
    modules: art.modules,
    phase: tri ? "TRI" : "L1",
  };
}

function equilibrerPhases(ctx: Contexte, circuits: Circuit[], diffs: Differentiel[], brouillons: Brouillon[]) {
  if (!ctx.tri) return;
  const charge: Record<"L1" | "L2" | "L3", number> = { L1: 0, L2: 0, L3: 0 };
  const courant = (repere: string) => {
    const i = circuits.findIndex((c) => c.repere === repere);
    const b = brouillons[i];
    return b.puissanceFoisonneeW / (TENSION_MONO * b.cosPhi);
  };
  // les tri chargent les 3 phases également
  for (const d of diffs.filter((x) => x.poles === "4P")) {
    const total = d.circuits.reduce((s, r) => {
      const i = circuits.findIndex((c) => c.repere === r);
      return s + brouillons[i].puissanceFoisonneeW / 3 / (TENSION_MONO * brouillons[i].cosPhi);
    }, 0);
    charge.L1 += total; charge.L2 += total; charge.L3 += total;
  }
  const mono = diffs.filter((x) => x.poles === "2P").map((d) => ({ d, i: d.circuits.reduce((s, r) => s + courant(r), 0) }));
  mono.sort((a, b) => b.i - a.i);
  for (const { d, i } of mono) {
    const ph = (Object.keys(charge) as ("L1" | "L2" | "L3")[]).reduce((m, p) => (charge[p] < charge[m] ? p : m), "L1");
    d.phase = ph as Phase;
    charge[ph] += i;
    for (const r of d.circuits) {
      const c = circuits.find((x) => x.repere === r)!;
      c.phase = ph;
    }
  }
}

function chargeParPhase(circuits: Circuit[], brouillons: Brouillon[]) {
  const res = { L1: 0, L2: 0, L3: 0 };
  circuits.forEach((c, i) => {
    const b = brouillons[i];
    if (c.phase === "TRI") {
      const ip = b.puissanceFoisonneeW / (Math.sqrt(3) * TENSION_TRI * b.cosPhi);
      res.L1 += ip; res.L2 += ip; res.L3 += ip;
    } else res[c.phase as "L1" | "L2" | "L3"] += b.puissanceFoisonneeW / (TENSION_MONO * b.cosPhi);
  });
  return { L1: arrondi(res.L1, 1), L2: arrondi(res.L2, 1), L3: arrondi(res.L3, 1) };
}

// --- Implantation ---------------------------------------------------------------

function implanter(ctx: Contexte, circuits: Circuit[], diffs: Differentiel[], brouillons: Brouillon[], tete: Article[]) {
  const largeur = ctx.gamme === "resi9" ? 13 : 18;
  const blocs: ModuleImplantation[][] = [];
  const blocTete: ModuleImplantation[] = tete
    .filter((a) => a.modules > 0)
    .map((a) => ({ repere: a.gamme.includes("iPRD") ? "PF" : "IG", libelle: a.designation, largeur: a.modules, genre: a.gamme.includes("iPRD") ? "parafoudre" : "tete" }));
  if (blocTete.length) blocs.push(blocTete);
  for (const d of diffs) {
    const bloc: ModuleImplantation[] = [{ repere: d.repere, libelle: `ID ${d.calibre} A ${d.type} 30 mA`, largeur: d.modules, genre: "diff" }];
    for (const r of d.circuits) {
      const i = circuits.findIndex((c) => c.repere === r);
      const c = circuits[i];
      bloc.push({ repere: c.repere, libelle: `${c.in} A — ${c.designation}`, largeur: c.modules, genre: "dj" });
      for (const a of brouillons[i].accessoires)
        bloc.push({ repere: `${c.repere}-K`, libelle: a.designation, largeur: a.modules, genre: "contacteur" });
    }
    blocs.push(bloc);
  }

  const rangees: Rangee[] = [];
  let courante: Rangee = { numero: 1, modules: [], utilises: 0 };
  const pousser = () => {
    rangees.push(courante);
    courante = { numero: rangees.length + 1, modules: [], utilises: 0 };
  };
  for (const bloc of blocs) {
    const total = bloc.reduce((s, m) => s + m.largeur, 0);
    if (courante.utilises > 0 && courante.utilises + total > largeur) pousser();
    for (const m of bloc) {
      if (courante.utilises + m.largeur > largeur) pousser();
      courante.modules.push(m);
      courante.utilises += m.largeur;
    }
  }
  if (courante.modules.length) pousser();

  // réserve 20 % minimum
  const reservePct = ctx.projet.options?.reservePct ?? 20;
  const utilises = rangees.reduce((s, r) => s + r.utilises, 0);
  let libres = rangees.length * largeur - utilises;
  while (libres < (utilises * reservePct) / 100) {
    rangees.push({ numero: rangees.length + 1, modules: [], utilises: 0 });
    libres += largeur;
  }
  for (const r of rangees) {
    const reste = largeur - r.utilises;
    if (reste > 0) r.modules.push({ repere: "", libelle: "Réserve", largeur: reste, genre: "reserve" });
  }
  const coffretArticle = coffret(ctx.gamme, rangees.length, largeur);
  return { rangees, coffretArticle, modulesParRangee: largeur };
}

// --- Nomenclature ---------------------------------------------------------------

function construireNomenclature(
  ctx: Contexte, circuits: Circuit[], diffs: Differentiel[], brouillons: Brouillon[], tete: Article[], coffretArt: Article, nbRangees: number,
): LigneNomenclature[] {
  const lignes = new Map<string, LigneNomenclature>();
  const ajouter = (a: { reference: string; designation: string; gamme: string; verifie?: boolean }, categorie: string, qte = 1) => {
    const cle = a.reference;
    const l = lignes.get(cle);
    if (l) l.quantite += qte;
    else lignes.set(cle, { reference: a.reference, designation: a.designation + (a.verifie === false ? " *" : ""), gamme: a.gamme, quantite: qte, categorie });
  };
  ajouter(coffretArt, "Enveloppe");
  ajouter(peigne(ctx.gamme, nbRangees), "Enveloppe", nbRangees);
  for (const a of tete) ajouter(a, "Tête de tableau");
  for (const d of diffs) {
    const art = interrupteurDifferentiel(ctx.gamme, d.poles === "4P", d.calibre, d.type);
    ajouter(art, "Protection différentielle");
  }
  circuits.forEach((c, i) => {
    ajouter(disjoncteur(ctx.gamme, c.poles, c.in, c.courbe), "Protection des circuits");
    for (const a of brouillons[i].accessoires) ajouter(a, "Commande");
  });
  // Câbles (longueurs cumulées par section)
  const cables = new Map<string, number>();
  for (const c of circuits) cables.set(c.cable, (cables.get(c.cable) ?? 0) + c.longueurM);
  for (const [cable, l] of cables) {
    lignes.set(cable, { reference: "—", designation: `${cable} — ${Math.ceil(l * 1.1)} m (longueurs + 10 %)`, gamme: "Câble", quantite: Math.ceil(l * 1.1), categorie: "Câbles" });
  }
  return [...lignes.values()];
}

// --- utilitaires -------------------------------------------------------------------

function arrondi(x: number, d: number) {
  const f = 10 ** d;
  return Math.round(x * f) / f;
}
function fmtS(s: number) {
  return String(s).replace(".", ",");
}
function calibreSuperieurDe(liste: number[], x: number) {
  return liste.find((c) => c >= x - 1e-9) ?? liste[liste.length - 1];
}

export { LIBELLE_PIECE };
