import type { Projet } from "./engine/types";

/** Exemple du client : appartement 2 pièces */
export const EXEMPLE_APPARTEMENT_2P: Projet = {
  nom: "Appartement 2 pièces",
  client: "Client particulier",
  typeProjet: "residentiel",
  alimentation: "mono",
  gamme: "auto",
  surfaceTotaleM2: 45,
  pieces: [
    { id: "general", nom: "Général", type: "autre", equipements: [{ type: "interphone", quantite: 1 }] },
    {
      id: "chambre", nom: "Chambre", type: "chambre", longueurM: 10,
      equipements: [
        { type: "prise", quantite: 4 },
        { type: "spot", quantite: 4, allumage: "simple" },
      ],
    },
    {
      id: "salon", nom: "Salon", type: "sejour", surfaceM2: 20, longueurM: 8,
      equipements: [
        { type: "spot", quantite: 4, allumage: "va-et-vient" },
        { type: "prise", quantite: 6 },
      ],
    },
    {
      id: "cuisine", nom: "Cuisine", type: "cuisine", longueurM: 6,
      equipements: [
        { type: "refrigerateur", quantite: 1 },
        { type: "plaque", quantite: 1 },
        { type: "four", quantite: 1 },
        { type: "lave_vaisselle", quantite: 1 },
        { type: "hotte", quantite: 1 },
        { type: "prise", quantite: 4 },
        { type: "spot", quantite: 2, allumage: "va-et-vient" },
      ],
    },
    {
      id: "sdb", nom: "Salle de bain", type: "sdb", longueurM: 7,
      equipements: [
        { type: "spot", quantite: 2, allumage: "simple" },
        { type: "prise", quantite: 1 },
        { type: "lave_linge", quantite: 1 },
      ],
    },
  ],
};

export const EXEMPLE_TEXTE =
  "J'ai un appartement 2 pièces, je souhaite un interphone. Dans la chambre 4 prises et 4 spots allumage simple. " +
  "Dans le salon 4 spots allumage va et vient avec 6 prises. Dans la cuisine une prise frigo, une plaque, un four, " +
  "un lave vaisselle, une pour la hotte, 4 prises de confort + deux spots allumage va et vient. " +
  "Dans la salle de bain deux spots allumage simple, une prise confort et un lave linge.";

/** Exemple tertiaire triphasé : petit atelier avec IRVE et PV */
export const EXEMPLE_ATELIER: Projet = {
  nom: "Atelier artisanal",
  client: "Client professionnel",
  typeProjet: "tertiaire",
  alimentation: "tri",
  gamme: "auto",
  surfaceTotaleM2: 180,
  pieces: [
    {
      id: "atelier", nom: "Atelier", type: "atelier", longueurM: 30,
      equipements: [
        { type: "eclairage", quantite: 12, puissanceW: 60 },
        { type: "prise", quantite: 10 },
        { type: "moteur", quantite: 1, puissanceW: 5500, tri: true, libelle: "Compresseur 5,5 kW", longueurM: 35 },
        { type: "circuit_libre", quantite: 1, puissanceW: 9000, tri: true, libelle: "Poste à souder", longueurM: 25 },
      ],
    },
    {
      id: "bureau", nom: "Bureau", type: "bureau", longueurM: 12,
      equipements: [
        { type: "eclairage", quantite: 4 },
        { type: "prise", quantite: 8 },
        { type: "climatisation", quantite: 1, puissanceW: 2500 },
      ],
    },
    {
      id: "ext", nom: "Parking", type: "exterieur", longueurM: 40,
      equipements: [
        { type: "irve", quantite: 1, puissanceW: 11000, tri: true },
        { type: "eclairage", quantite: 3, puissanceW: 40 },
      ],
    },
    { id: "toit", nom: "Toiture", type: "local_technique", longueurM: 20, equipements: [{ type: "pv", quantite: 1, puissanceW: 9000, tri: true, libelle: "Onduleur PV 9 kWc" }] },
  ],
};
