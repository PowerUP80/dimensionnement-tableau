# DimElec — dimensionnement de tableau électrique (NF C 15-100 / Schneider Electric)

Application web (installable sur PC comme logiciel de bureau) qui dimensionne un tableau électrique à partir
de la description du besoin d'un client, particulier ou professionnel.

## Ce que fait le logiciel

- **Saisie du besoin** : texte libre (analysé par l'IA Claude, ou par l'analyseur local si l'IA n'est pas configurée) ou formulaire pièce par pièce.
- **Moteur de règles NF C 15-100** (`src/engine`) :
  - regroupement des circuits : éclairage (8 points max ou 2 300 VA de spots), prises (20 A / 2,5 mm²), prises cuisine sur circuit dédié (6 max), radiateurs par pièce (paliers 16/20/25/32 A), volets roulants ;
  - circuits spécialisés : plaque 32 A / 6 mm², four, lave-linge, lave-vaisselle, sèche-linge, réfrigérateur/congélateur 20 A / 2,5 mm², chauffe-eau + contacteur heures creuses, VMC et interphone 2 A, coffret de communication, IRVE, photovoltaïque, moteurs (courbe D), PAC, climatisation ;
  - protection différentielle 30 mA : types AC / A / F selon les appareils, nombre minimum d'ID selon la surface, 8 circuits max par ID, différentiel dédié par point de recharge IRVE et pour le PV ;
  - sections : courant admissible (mode de pose, isolant, température, groupement) puis chute de tension avec les longueurs réelles (3 % éclairage, 5 % autres usages ; 6 % / 8 % depuis un poste privé) ;
  - monophasé et triphasé avec équilibrage des phases, résidentiel et tertiaire ;
  - bilan de puissance, abonnement conseillé, tête de tableau, parafoudre, coffret avec 20 % de réserve.
- **Livrables** : schéma unifilaire, implantation du tableau, nomenclature avec références Schneider (Resi9 XP / Acti9), formulaire « Demande de devis à Power Up » : le client n'obtient pas de prix ; sa demande est transmise à Power Up avec un dossier PDF (nomenclature, note de calcul, schémas).

## Architecture

Le calcul (règles NF C 15-100, catalogue Schneider, génération du dossier PDF) s'exécute **uniquement sur le serveur**
(`src/engine`, `src/serveur`, compilés dans `build/serveur` par `npm run build`). Le navigateur ne reçoit que
le résumé ; le détail complet n'est envoyé qu'après connexion à l'espace Power Up.

## Démarrer

```bash
npm install
npm test          # tests du moteur et de l'analyseur (exemple client appartement 2 pièces)
npm run build     # construit l'interface (dist/) et le moteur serveur (build/serveur/)
npm start         # sert l'application sur http://localhost:8787
```

En développement : `npm run build:serveur && npm run dev:api` dans un terminal et `npm run dev` dans un autre.

### Analyse IA du texte libre

Copier `.env.example` en `.env` à la racine et le compléter :

```
ANTHROPIC_API_KEY=sk-ant-...
# CLAUDE_MODEL=claude-opus-5-5   (modèle par défaut)
```

Sans clé, l'application utilise automatiquement l'analyseur local (`src/parser/heuristique.ts`).

### Réception des demandes de devis (Power Up)

Le client voit un résumé (chiffres clés, circuits, points de vigilance) et envoie une demande de devis.
Chaque demande est archivée dans `data/demandes/` (un `.json` et le dossier `.pdf`) et envoyée par e-mail
à `DEVIS_DESTINATAIRE` si `SMTP_URL` est renseigné (voir `.env.example`, réglages IONOS inclus).

### Espace Power Up

Bouton « Espace Power Up » en haut à droite, protégé par `ADMIN_PASSWORD` : schéma unifilaire, implantation,
nomenclature avec références Schneider, note de calcul complète et liste des demandes reçues avec leur PDF.

## Références Schneider

Le catalogue est dans `src/engine/catalogue.ts`. Les références vérifiées sur une fiche produit publique sont marquées
`verifie: true` ; les autres sont construites selon la codification Schneider et apparaissent avec un astérisque (*)
dans la nomenclature et le devis : elles doivent être confirmées avant commande.

## Avertissement

Outil d'aide au dimensionnement. Les règles (`src/engine/normes.ts`) reprennent la NF C 15-100 et le guide UTE C 15-105 ;
les résultats doivent être validés par un professionnel qualifié.
