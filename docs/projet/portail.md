# Portail visiteur

> Pages de Navinum en Twig + Stimulus : carte, expositions, connexion, profil, RGPD, QR codes. Index et règles communes : `CLAUDE.md`. À tenir à jour avec le code.

- **Portail visiteur (#88)** : pages de Navinum en **Twig + Stimulus** (AssetMapper) — `/` carte du musée,
  `/expositions/{id}` chemin des étapes (`AccueilController`, gabarits `templates/portail/`, styles
  `assets/styles/portail.css`, contrôleurs `assets/controllers/portail/` : joueur, carte, étapes). Le serveur rend le
  catalogue ; tout ce qui dépend du joueur (XP, Reprendre, état des étapes, lancement) est complété dans le navigateur
  via `@navinum/api` (`/build/navinum-api.js`), le joueur étant connu de l'appareil. Transitions entre pages par
  View Transitions. **Prod : `bin/console asset-map:compile`** après chaque déploiement (sinon les modules JS ne sont
  pas servis) ; `assets/lib` est exclu d'AssetMapper. Les interactifs, eux, sont des applications Vite indépendantes.
  **Connexion (#89)** : `/connexion?retour=…` (invité, compte, OAuth ; retour sur le même site uniquement), menu du
  joueur avec « Se déconnecter ». Un interactif hors borne appelle `api.auth.exigerJoueur()` : joueur de l'appareil
  repris (tous modes, `api.auth.reprendre()`), sinon écran de connexion du portail puis retour. Interactif hébergé
  ouvert sans `?nv=` (#173) : la connexion crée un lancement sans étape (`POST /api/portail/interactifs/{id}/lancer`,
  Bearer obligatoire) et renvoie avec `?nv=` ; joueur déjà connecté : renvoyé aussitôt ; jamais de boucle
  (`exigerJoueur()` rejette `NON_IDENTIFIE` au second retour sans joueur). Le quiz ne demande
  plus de pseudo (sauf `modeBorne`, saisie sur place).
  **Inscription courte et « Mon profil » (#91)** : création de compte = e-mail, mot de passe, pseudo, conditions
  d'utilisation obligatoires (`conditionsAcceptees`, date dans `Visiteur.conditionsAccepteesAt`) ; `/profil` :
  pseudo, avatar (galerie `/theme/avatars/*.svg`), et pour un compte prénom, nom, date de naissance, code postal,
  ville, newsletter (`App\Service\ProfilVisiteur`, `GET|PATCH /api/visiteur/moi/profil`, webhook
  `visiteur.modifie`). Écartés : genre, CSP, adresse postale, mobile ; langue en attente (#111).
  **RGPD (#92)** : pages légales `/conditions`, `/confidentialite` (Markdown rédigé dans Admin › Réglages › Pages
  légales, HTML échappé) ; « Mon profil » › Mes données : export JSON (`GET /api/visiteur/moi/export`) et
  suppression (`DELETE /api/visiteur/moi {confirmation: "SUPPRIMER"}`) = **anonymisation** (`DonneesPersonnelles`,
  webhook `visiteur.supprime`) : **tous** les champs personnels sont effacés, y compris ceux de l'ancien modèle
  (adresse, téléphone, réseaux sociaux, préférences), et l'export les contient (`autresDonnees`) ; un test échoue si un
  nouveau champ de `Visiteur` n'est pas traité (#215) ; `bin/console app:rgpd:purger` (planifiée chaque nuit à 3 h 15, heure de Paris,
  par **Symfony Scheduler** : `src/Schedule.php`, exécutée par le conteneur `worker` qui consomme `scheduler_default` ;
  `debug:scheduler` montre la prochaine exécution. Invités inactifs depuis
  `RGPD_INVITES_JOURS`, journaux d'envoi plus vieux que `RGPD_JOURNAUX_JOURS`, messages vocaux des parties de plus de
  6 h, #265).
  **QR codes (#94)** : adresse permanente d'une étape `/etapes/{id}` (crée le lancement au scan, joueur repris),
  QR code SVG/PNG par étape et planche imprimable par parcours dans l'admin (`App\Portail\QrCodes`,
  endroid/qr-code) ; les jetons de lancement (12 h) ne sont jamais imprimés.
  API utilisée par le portail via `api.portail` : `GET /api/portail/catalogue` (public, expositions en cours ou à venir → parcours → étapes, images
  absolues), `POST /api/portail/etapes/{id}/lancer` (jeton `?nv=`, rattaché au joueur si Bearer ; 60/min par IP),
  `GET /api/visiteur/moi/progression` (Bearer : XP, `xpParTypologie` (#150, bandeau), `niveau` d'après `App\Portail\Niveaux`, médailles, état par
  étape `termine`/`en_cours`, partie à `reprendre` de moins de 7 jours). Service `App\Portail\Portail`.
- **Plein écran** (#197) : bouton `.portail-plein-ecran` dans l'en-tête (contrôleur Stimulus `portail--plein-ecran`, `api.pleinEcran` de la librairie), affiché seulement
  si l'appareil le permet (pas sur iPhone) ; le même bouton existe dans le bandeau des jeux.
