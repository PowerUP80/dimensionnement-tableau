// Libellés et valeurs par défaut partagés avec le navigateur (aucune règle de calcul ici)
import type { ModePose, TypeEquipement, TypePiece } from "../engine/types";

export const LIBELLE_PIECE: Record<TypePiece, string> = {
  "sejour": "Séjour / salon",
  "chambre": "Chambre",
  "cuisine": "Cuisine",
  "sdb": "Salle de bain",
  "wc": "WC",
  "entree": "Entrée",
  "couloir": "Couloir / dégagement",
  "bureau": "Bureau",
  "cellier": "Cellier",
  "garage": "Garage",
  "exterieur": "Extérieur",
  "buanderie": "Buanderie",
  "local_technique": "Local technique",
  "commerce": "Surface de vente",
  "atelier": "Atelier",
  "autre": "Autre"
};

export const LIBELLE_POSE: Record<ModePose, string> = {
  "B1": "Conducteurs isolés sous conduit encastré (ICTA)",
  "B2": "Câble multiconducteur sous conduit / goulotte",
  "C": "Câble fixé sur paroi",
  "E": "Câble sur chemin de câbles perforé",
  "D1": "Câble enterré sous fourreau"
};

/** Libellé et puissance par défaut affichés dans le formulaire */
export const EQUIPEMENTS: Record<TypeEquipement, { libelle: string; puissanceW: number }> = {
  "eclairage": {
    "libelle": "Point lumineux",
    "puissanceW": 100
  },
  "spot": {
    "libelle": "Spot",
    "puissanceW": 10
  },
  "prise": {
    "libelle": "Prise 16 A",
    "puissanceW": 300
  },
  "prise_commandee": {
    "libelle": "Prise commandée",
    "puissanceW": 300
  },
  "hotte": {
    "libelle": "Hotte",
    "puissanceW": 250
  },
  "micro_ondes": {
    "libelle": "Micro-ondes",
    "puissanceW": 1200
  },
  "plaque": {
    "libelle": "Plaque de cuisson",
    "puissanceW": 7200
  },
  "four": {
    "libelle": "Four",
    "puissanceW": 3500
  },
  "lave_vaisselle": {
    "libelle": "Lave-vaisselle",
    "puissanceW": 2200
  },
  "lave_linge": {
    "libelle": "Lave-linge",
    "puissanceW": 2200
  },
  "seche_linge": {
    "libelle": "Sèche-linge",
    "puissanceW": 2500
  },
  "refrigerateur": {
    "libelle": "Réfrigérateur",
    "puissanceW": 300
  },
  "congelateur": {
    "libelle": "Congélateur",
    "puissanceW": 300
  },
  "chauffe_eau": {
    "libelle": "Chauffe-eau électrique",
    "puissanceW": 3000
  },
  "radiateur": {
    "libelle": "Radiateur",
    "puissanceW": 1500
  },
  "seche_serviettes": {
    "libelle": "Sèche-serviettes",
    "puissanceW": 750
  },
  "plancher_chauffant": {
    "libelle": "Plancher chauffant",
    "puissanceW": 3000
  },
  "climatisation": {
    "libelle": "Climatisation",
    "puissanceW": 2500
  },
  "pac": {
    "libelle": "Pompe à chaleur",
    "puissanceW": 6000
  },
  "vmc": {
    "libelle": "VMC",
    "puissanceW": 100
  },
  "interphone": {
    "libelle": "Interphone / visiophone",
    "puissanceW": 50
  },
  "alarme": {
    "libelle": "Alarme",
    "puissanceW": 50
  },
  "volet_roulant": {
    "libelle": "Volet roulant",
    "puissanceW": 150
  },
  "portail": {
    "libelle": "Portail motorisé",
    "puissanceW": 400
  },
  "coffret_communication": {
    "libelle": "Coffret de communication",
    "puissanceW": 200
  },
  "irve": {
    "libelle": "Borne de recharge VE",
    "puissanceW": 7400
  },
  "pv": {
    "libelle": "Onduleur photovoltaïque",
    "puissanceW": 3000
  },
  "moteur": {
    "libelle": "Moteur",
    "puissanceW": 4000
  },
  "pompe_piscine": {
    "libelle": "Pompe de piscine",
    "puissanceW": 1100
  },
  "circuit_libre": {
    "libelle": "Circuit",
    "puissanceW": 2000
  }
};

