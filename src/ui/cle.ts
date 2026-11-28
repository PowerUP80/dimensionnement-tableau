export interface DemandeDevis {
  profil: "particulier" | "professionnel";
  nom: string;
  societe: string;
  email: string;
  telephone: string;
  adresse: string;
  codePostal: string;
  ville: string;
  delai: string;
  message: string;
  consentement: boolean;
}

export const DEMANDE_VIDE: DemandeDevis = {
  profil: "particulier", nom: "", societe: "", email: "", telephone: "", adresse: "", codePostal: "", ville: "", delai: "", message: "", consentement: false,
};
