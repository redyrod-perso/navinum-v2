# Portail visiteur

> Pages de Navinum en Twig + Stimulus : accueil et expositions sur un chemin animé, connexion, profil, RGPD, QR codes. Index et règles communes : `CLAUDE.md`. À tenir à jour avec le code.

- **On tutoie le visiteur partout** (#610) : pages du portail et de compte (`templates/compte`), e-mails (`templates/emails` et
  leurs objets), messages d'erreur de l'API, librairie et jeux. `tests/Unit/TutoiementTest.php` échoue si un « vous », un « votre » ou un
  verbe en « -ez » y revient. L'admin vouvoie l'organisateur ; la page de confidentialité tutoie aussi (texte de Navinum ;
  celui que le musée rédige dans l'admin reste libre).
- **Portail visiteur (#88)** : pages de Navinum en **Twig + Stimulus** (AssetMapper) — `/` l'accueil (le
  chemin des expositions, plus bas), `/expositions/{exposition}` la page d'une exposition (un carrefour et une ligne par
  parcours, plus bas) (`AccueilController`, gabarits `templates/portail/`, styles `assets/styles/portail.css`, contrôleurs
  `assets/controllers/portail/`). L'ancienne liste des parcours, avec son chemin en lacets, est retirée (#606) ; ses deux
  adresses mènent à la page de l'exposition (« Adresses lisibles », plus bas).
  **Présentation d'un jeu** (#602, plus bas) : en plein écran sur la page de l'exposition, à l'adresse de l'étape.
  **Titre d'une exposition** `_entete_exposition.html.twig` : retour, titre, synopsis sur deux lignes au plus sur téléphone ; sur
  le chemin dessiné, c'est le texte du carrefour ; quand il a défilé, contrôleur `contexte`, le titre et le retour glissent
  dans l'en-tête du portail (bloc Twig `contexte` du gabarit, partiel `_contexte_exposition.html.twig`). Zones de toucher de 44 px au moins (#455). Le serveur rend le
  catalogue ; tout ce qui dépend du joueur (XP, Reprendre, état des étapes, lancement) est complété dans le navigateur
  via `@navinum/api` (`/build/navinum-api.js`), le joueur étant connu de l'appareil. Transitions entre pages par
  View Transitions. **Prod : `bin/console asset-map:compile`** après chaque déploiement (sinon les modules JS ne sont
  pas servis) ; `assets/lib` est exclu d'AssetMapper. Les interactifs, eux, sont des applications Vite indépendantes.
  **Connexion (#89)** : `/connexion?retour=…` (invité, compte, OAuth ; retour sur le même site uniquement), menu du
  joueur avec « Se déconnecter ». Depuis les pages du portail, « Se connecter » ouvre le même écran en popin (#317 :
  partiel `_connexion.html.twig` dans un `<template>` du gabarit, créé à la première ouverture par le contrôleur
  `fenetre`, en bas de l'écran sur un téléphone debout, Fermer, Échap, clic sur le fond ; retour à la page en cours ; ouverte
  d'elle-même au retour d'un fournisseur OAuth, y compris une connexion refusée : message « Connexion interrompue »
  dans l'écran, #478). La page `/connexion`, où arrivent les interactifs, a la même
  présentation et un Fermer vers `retour` (nettoyé par `Retour`, sinon l'accueil), sans « Se connecter » dans l'en-tête. **Un `retour`
  vers `/connexion` est remplacé par le sien**, autant de fois qu'il le faut (#688) : l'adresse du jeu n'est jamais perdue. La règle est
  écrite deux fois, à garder identiques : `App\Portail\Retour` (Fermer, mot de passe oublié, e-mail) et `assets/portail/connexion.js`
  (retour après la connexion). **Ordre de l'écran** (#603, maquette
  #596) : le pseudo et « Jouer » d'abord, puis deux rubriques repliées, « J'ai un compte » et « Créer un compte ». Un lien
  en déplie une : `/connexion#connexion-compte` (retour de « Mot de passe oublié ») et `/connexion#connexion-creer`
  (« Créer un compte » du profil d'un invité). Avec `#connexion-compte`, un invité du portail n'est pas remis d'office au jeu (#688). Les formulaires sont envoyés par le script ; sans lui, ils reviennent au même
  écran (POST `/connexion`, sans effet), qui dit que JavaScript est nécessaire (#606). Un interactif hors borne appelle `api.auth.exigerJoueur()` : joueur de l'appareil
  repris (tous modes, `api.auth.reprendre()`), sinon écran de connexion du portail puis retour. WorldTrip s'ouvre sans joueur et
  demande le pseudo dans le jeu, à la première action à garder (#677) ; « J'ai déjà un compte » y passe par
  `api.auth.allerSeConnecter()`, et Fermer ramène au jeu sans joueur. Retour vers un interactif
  hébergé (#173, #681) : la connexion crée toujours un lancement neuf (`POST /api/portail/interactifs/{id}/lancer`,
  Bearer obligatoire ; `{ lancement }`, le `?nv=` d'où l'on vient, facultatif : son étape et son exposition sont reprises, sinon sans
  étape) et renvoie avec ce `?nv=`, les autres paramètres et l'ancre gardés ; la partie notée pour le retour au portail (#602) suit
  (`suivrePartie()`) ; joueur déjà connecté : renvoyé aussitôt ; jamais de boucle
  (`exigerJoueur()` rejette `NON_IDENTIFIE` au second retour sans joueur). Le quiz ne demande
  plus de pseudo (sauf en mode borne, exposition sur place : saisie sur place).
  **Inscription courte et « Mon profil » (#91)** : création de compte = e-mail, mot de passe, pseudo, conditions
  d'utilisation obligatoires (`conditionsAcceptees`, date dans `Visiteur.conditionsAccepteesAt`) ; `/profil` :
  pseudo, avatar, et pour un compte prénom, nom, date de naissance, genre (#669), code postal,
  ville, newsletter (`App\Service\ProfilVisiteur`, `GET|PATCH /api/visiteur/moi/profil`, webhook
  `visiteur.modifie`). Écartés : CSP, adresse postale, mobile ; langue en attente (#111).
  **Genre (#669)** : facultatif, `femme`, `homme` ou vide (« Je préfère ne pas le dire », par défaut), compte seulement comme les
  autres champs personnels ; liste `Visiteur::GENRES`, la même dans l'admin ; hors liste : 400 `VALIDATION`. Jamais demandé pour
  jouer. Lu par son propriétaire seul : présent dans `/api/visiteur/moi/profil` et l'export, **absent** de `/api/visiteur/moi`, de
  la présence, des parties, des classements et des webhooks (dont `champs` dit seulement qu'il a changé). Donnée et usage décrits
  dans `/confidentialite#genre`.
  **Invité d'un jeu, vers un compte (#677, #688)** : `/connexion?retour=<jeu>&invite=1#connexion-creer` (`api.auth.allerCreerCompte()`). Un
  lancement neuf, demandé par le jeu (`?nv=` de `retour`, #681), dit qui est l'invité, et le remet au moment d'envoyer le formulaire (une fois, 15 min) ; le joueur du
  portail n'est remplacé qu'une fois le compte créé. L'écran propose les fournisseurs (« Continuer avec Google »), puis le formulaire,
  pseudo repris. L'invité, remis une seule fois, est gardé dans l'onglet (`sessionStorage`) jusqu'à la connexion : annulée chez le
  fournisseur, elle peut être recommencée. Invité plus transmissible : une erreur, jamais un compte vide.
  « J'ai déjà un compte » passe à l'autre écran, `&invite=compte`, où mène aussi « Se connecter » dans le jeu
  (`api.auth.allerSeConnecter()`) : « J'ai un compte », fournisseurs compris, et une phrase qui dit que les points et les médailles de
  l'invité n'y seront pas ajoutés. Le fournisseur reçoit quand même l'invité : sans compte existant, il devient ce compte et garde tout.
  Compte déjà existant alors qu'on voulait en créer un : « Te revoilà », puis « Retour au jeu ». Rien n'est fusionné côté serveur ; la
  mémoire du jeu de l'invité est proposée au compte par la librairie (`docs/projet/visiteurs.md`).
  Partout où un invité est invité à créer un compte (profil, « En ce moment », parties ouvertes), « Se connecter » est à côté ; dans la
  popin, `data-portail--fenetre-rubrique-param` (`creer`, `compte`) déplie la bonne partie.
  **Profil ouvert depuis un jeu (#542)** : `/profil/jeu` (`portail_profil_jeu`) = la même page (pseudo, avatar,
  compte, « Être vu ») sans les médailles, dans un gabarit sans en-tête, pied, présence ni popin de connexion (`_layout_jeu.html.twig`,
  `body.portail--jeu`), et **sans « Mon badge » ni « Mes données »** (export et suppression du compte restent sur le portail).
  Faite pour la popin de la librairie (iframe dans l'interactif) : seule page du site encadrable par le sous-domaine
  des interactifs (`Content-Security-Policy: frame-ancestors 'self' <origine de INTERACTIFS_URL>` posé par
  `AccueilController` ; le Caddyfile n'y met pas `X-Frame-Options` ; la CSP des interactifs a `frame-src` vers le site
  principal). **Joueur = celui du jeu**, pas celui conservé sur le portail (un interactif a son propre joueur, remis
  au lancement) : la page envoie `{type: 'navinum:profil-pret'}` à la fenêtre parente, qui répond
  `{type: 'navinum:profil-joueur', joueur: {pseudo, token, expiresAt, …}}` ; seuls les messages de la fenêtre parente
  et de l'origine des interactifs (`data-origine-jeu` du `<body>`) sont acceptés, le joueur est gardé **en mémoire**
  (instance de la librairie avec un `storage` en mémoire, `assets/portail/navinum.js`, `joueurDuJeu`), rien n'est écrit
  dans le stockage du portail. Après « Enregistrer », la page envoie `{type: 'navinum:profil-modifie', profil: {pseudo,
  avatar, avatarReglages}}` au jeu (pour redessiner son bandeau). Sans réponse du jeu en 5 s (ou page ouverte hors
  iframe) ou session finie : « Se connecter », « Créer un compte », et « Choisir un pseudo » si le jeu le propose. Ces actions, comme
  « Créer un compte » pour un invité, sont confiées au jeu (`{type: 'navinum:profil-compte', action}`), qui garde la progression puis
  ouvre l'écran de connexion à sa place, jamais dans la popin (#677). Côté jeu : la popin des coins de la librairie (`api.bandeau`,
  `VueCoins` : `dialog.nv-popin-profil`, cadre et bouton Fermer posé sur la page, d'où le titre décalé de
  `.portail--jeu`), qui répond à `navinum:profil-pret` pour la seule origine du site et reporte
  `navinum:profil-modifie` sur son joueur (`api.auth.appliquerProfil`).
  **Avatar dessiné (#404)** : réglages `avatarReglages` validés par `App\Service\AvatarReglages`, dessinés par
  `NavinumAPI.avatar.dessinerAvatar` (le même dessin que dans les jeux). Carte du profil (partiel `_avatar.html.twig`,
  contrôleur `portail--avatar`, relié à `portail--profil` par un outlet) : l'avatar en grand (112 px), « Personnaliser »,
  « Au hasard », les 6 modèles de départ (`aria-pressed`). Créateur en `<dialog>` modal (focus gardé dedans, Échap =
  Annuler, focus rendu à « Personnaliser ») : barre Annuler / Mon avatar / Valider, aperçu avec « Au hasard » et une zone
  `role=status` (« Coupe : bouclés »), onglets Visage, Yeux et bouche, Cheveux, Accessoire, Tenue (flèches, Début, Fin),
  une grille de boutons radio par réglage (vignettes redessinées avec les autres réglages du moment pour les formes,
  pastilles pour les couleurs) construite d'après le catalogue de la librairie. Plein écran sur téléphone (portrait :
  aperçu en haut ; paysage : aperçu à gauche), fenêtre centrée sur grand écran. « Valider » ne change que la carte : les
  réglages partent avec « Enregistrer », comme le pseudo ; « Annuler » garde l'avatar d'avant. Tant que rien n'est
  personnalisé, l'ancien avatar de la galerie (`/theme/avatars/*.svg`, champ `avatar`) reste affiché, et le créateur
  part du modèle qui le redessine ; « palette » et « poisson » n'ont pas de modèle : le créateur part alors de
  l'avatar par défaut. Le modèle choisi est reconnu réglage par réglage (l'ordre des clés ne compte pas). L'en-tête (`portail--joueur`) dessine l'avatar et suit `api.auth.onChange` : il
  change dès l'enregistrement.
  **Avatar composé à partir d'une photo (#405)** : `App\Avatar\AnalysePortrait` fait choisir à un modèle de vision
  (Cloudflare Workers AI) des réglages du créateur (`coupe`, `cheveux`, `peau`, `accessoire` : `REGLAGES_DEMANDES`,
  la forme du visage n'étant pas fiable), avec une consigne fixe et une réponse en JSON contrainte par un schéma tiré
  du catalogue ; toute valeur inconnue est ignorée. `GET /api/portail/avatar/analyse` → `{ disponible, autorise }` ;
  `POST` (Bearer) `{ image, consentement: true }` → `{ proposition }` ; image JPEG ou WebP vérifiée sur son contenu,
  700 Ko et 1024 px au plus (corps sous la limite de 1 MB du Caddyfile). Refus : 400 `VALIDATION`, 403 `NON_AUTORISE`
  (moins de 15 ans d'après la date de naissance : accord des parents pas encore recueilli, le portail garde le mode
  « couleurs seulement » sans envoi), 429 `TROP_DE_TENTATIVES` (5 par jour et par visiteur, 60 par heure et par IP),
  503 `SERVEUR` (désactivé ou modèles en échec). **Rien n'est gardé** : l'image reste en mémoire le temps de l'appel,
  jamais écrite ni journalisée (journaux : modèle et nature de l'échec seulement). Analyseur choisi par
  `AnalyseurPortraitFabrique` : Cloudflare si `CLOUDFLARE_AI_COMPTE` et `CLOUDFLARE_AI_JETON` sont réglés (dans
  `.env.local` ou `.env.prod.local`, jamais dans le dépôt), sinon désactivé ; modèles dans `AVATAR_ANALYSE_MODELES`
  (Llama 4 Scout, puis Mistral Small 3.1 en secours).
  **Dans le créateur** (« À partir d'une photo », contrôleur `portail--avatar`, étapes dans le même `<dialog>`) :
  `api.portail.analysePortrait()` choisit le mode. **Complet** si le service est disponible et que le serveur ne refuse
  pas l'âge ; un joueur sans date de naissance (invité) répond d'abord « As-tu 15 ans ou plus ? » (réponse gardée le
  temps de la page). **« Couleurs seulement »** sinon (moins de 15 ans, service absent) : rien n'est envoyé. Puis la
  caméra frontale (`getUserMedia`, affichée en miroir) avec l'ovale de `NavinumAPI.avatar.CADRAGE`, ou « Choisir une
  photo » (fichier, aussi sans caméra) ; la photo est cadrée sur le carré central et redessinée en 512 px dans un canvas
  (métadonnées EXIF perdues), les couleurs de la peau et des cheveux mesurées aussitôt sur l'appareil
  (`mesurerCouleurs`). Consentement juste avant l'envoi (« Ta photo sert seulement à choisir ton avatar, puis elle est
  effacée »), avec « Couleurs seulement » pour ne rien envoyer ; envoi en JPEG (`analyserPortrait`), puis fusion par
  `reglagesDepuisPhoto` : couleurs mesurées d'abord, coupe et accessoire du serveur, ses couleurs en secours ; un
  refus du serveur (429, 503…) laisse les couleurs mesurées, avec son message. Résultat : « Garder » (= Valider),
  « Retoucher » (retour aux onglets), « Recommencer ». La caméra est coupée et la toile vidée dès qu'on quitte l'étape
  ou le créateur (Échap, Annuler) ; une réponse attendue (état du service, décodage d'une photo choisie, analyse) qui
  arrive après la sortie, ou après une réouverture, est jetée sans rien dessiner ni afficher (session de l'écran photo). **Borne** : le mode
  « sur place » du portail (#504) ne masque pas encore « À partir d'une photo » ; à faire avec les réglages de l'écran (#583).
  **RGPD (#92)** : pages légales `/conditions`, `/confidentialite` (Markdown rédigé dans Admin › Réglages › Pages
  légales, HTML échappé) ; « Mon profil » › Mes données (comptes seulement : caché pour un invité, #542) : export JSON (`GET /api/visiteur/moi/export`) et
  suppression (`DELETE /api/visiteur/moi {confirmation: "SUPPRIMER"}`) = **anonymisation** (`DonneesPersonnelles`,
  webhook `visiteur.supprime`) : **tous** les champs personnels sont effacés, y compris ceux de l'ancien modèle
  (adresse, téléphone, réseaux sociaux, préférences), et l'export les contient (`autresDonnees`) ; un test échoue si un
  nouveau champ de `Visiteur` n'est pas traité (#215) ; `bin/console app:rgpd:purger` (planifiée chaque nuit à 3 h 15, heure de Paris,
  par **Symfony Scheduler** : `src/Schedule.php`, exécutée par le conteneur `worker` qui consomme `scheduler_default` ;
  `debug:scheduler` montre la prochaine exécution. Invités inactifs depuis
  `RGPD_INVITES_JOURS`, journaux d'envoi plus vieux que `RGPD_JOURNAUX_JOURS`, messages vocaux des parties de plus de
  6 h, #265, découvertes comptées de plus de 30 jours, #587).
  **QR codes (#94)** : adresse permanente d'une étape `/expositions/{exposition}/{parcours}/{etape}` (ouvre la
  présentation du jeu, #602 ; « Jouer » crée le lancement, joueur repris), QR code SVG/PNG par étape et planche imprimable par parcours dans l'admin
  (`App\Portail\QrCodes`, endroid/qr-code), dans la première exposition du parcours (`ordre`, puis date de début, puis libellé, #598 ;
  une autre au choix sur la planche, `?exposition=<id>`) ; les jetons de lancement (12 h) ne sont jamais imprimés.
  **Adresses lisibles (#399)** : les pages du portail sont désignées par des slugs, jamais par des identifiants :
  `/expositions/<exposition>` (exposition), `/expositions/<exposition>/<parcours>` (un parcours : redirige vers la page de
  l'exposition, devant son premier jeu, ancre `#jeu-<étape>`), `/expositions/<exposition>/parcours` (ancienne liste des
  parcours : redirige vers la page de l'exposition, #606), `/expositions/<exposition>/<parcours>/<étape>` (étape, celle des QR codes : la page de
  l'exposition, le jeu présenté). Colonne `slug` d'`Exposition`, `Parcours` et `ParcoursInteractif`
  (`App\Portail\Slugs`, écouteur Doctrine) : calculé à la création par `AsciiSlugger` (minuscules ASCII, 80
  caractères au plus) depuis le libellé, ou le titre vu par le visiteur pour une étape (`Portail::titre` : champ
  `titre` de l'étape (#464), sinon nom de l'élément unique, sinon libellé de l'interactif ; jamais la clé `titre` de
  la configuration, qui est un réglage du jeu quand son schéma la déclare) ; **unique**
  partout pour une exposition et un parcours (un parcours peut être dans plusieurs expositions, comme son libellé),
  dans son parcours pour une étape (`-2`, `-3`… en cas de doublon) ; un parcours ne s'appelle jamais `parcours`.
  **Stable** : changer le libellé ne change pas l'adresse (liens partagés, QR codes imprimés) ; seule une saisie dans
  l'admin la change (formulaires de l'exposition et du parcours, « Adresse de l'étape dans le portail » sur la page
  de configuration d'une étape ; format contrôlé ; vidée, elle est recalculée). Jeux de données : clé `slug`
  facultative (`data/jeux/README.md`). Les adresses d'avant #399 (`/etapes/{id}`) ne sont pas
  redirigées. Seul identifiant accepté : `/expositions/<identifiant>` renvoie vers
  l'adresse lisible, car le bouton « portail » du bandeau des jeux (`api.bandeau.urlPortail()`) part de l'identifiant
  du contexte de lancement. 404 sur un slug inconnu, un parcours hors de cette exposition ou une étape hors de ce
  parcours, sauf ancienne adresse (ci-dessous). **L'API garde les identifiants** (lancement, progression) ; le catalogue ajoute `slug` à chaque exposition,
  parcours et étape.
  **Anciennes adresses (#773)** : une étape qui change de parcours (`ParcoursInteractif::deplacerVers()`, qui garde
  l'identifiant), un parcours qui quitte une exposition ou une adresse modifiée laissent leur ancienne adresse en service
  (QR codes imprimés, liens partagés). `App\Portail\AnciennesAdresses` (écouteur Doctrine `onFlush`) garde dans la table
  `ancienne_adresse` les adresses **entières** quittées par l'élément et par son contenu (renommer l'adresse d'une exposition
  garde celles de ses parcours et de leurs étapes). Chacune désigne **l'élément**, pas sa nouvelle adresse : elle suit tous les déplacements,
  même si le parcours ou l'exposition d'origine est supprimé, et part avec l'élément (404 ensuite). Règles :
  - l'adresse **actuelle** d'un élément l'emporte toujours, même s'il n'est pas montré (exposition terminée : 404) ; entre deux
    anciens porteurs, le dernier à l'avoir quittée ;
  - redirection **302** (l'élément peut revenir), paramètres gardés (`?nvgroupe=`…), aussi sur la redirection d'un parcours et
    d'un identifiant d'exposition ;
  - la cible est cherchée dans le catalogue du portail : un élément non montré répond 404 ;
  - parcours dans plusieurs expositions : celle de l'ancienne adresse d'abord, sinon la première dans l'ordre du portail ;
  - une écriture en SQL ou en DQL (`UPDATE`) ne passe pas par l'écouteur : déplacer et renommer par les entités.

  API utilisée par le portail via `api.portail` : `GET /api/portail/catalogue` (public, expositions en cours ou à venir qui ont un jeu → parcours → étapes, images
  absolues ; pour chaque interactif `synopsis`, `description` et `images` (image1 à 3), #317 ; `image` de chaque étape, #650, et sa `fiche`, #705, plus bas ; `scene` de chaque exposition et étape, #597 ; `joueurs` de chaque étape, #602 ; `ordre`, `question` et `reponse` de chaque exposition, #598 ; son `mode`, #313), `POST /api/portail/etapes/{id}/lancer` (jeton `?nv=`, rattaché au joueur si Bearer ; corps facultatif `{ exposition: <id> }`, #611, plus bas ; 60/min par IP),
  `GET /api/visiteur/moi/progression` (Bearer ; avec `?lancement=<jeton nv>`, aussi `gains` `{ xp, medailles }` de cette partie, #602 : XP, `xpParTypologie` (#150, bandeau), `niveau` d'après `App\Portail\Niveaux`, médailles, état par
  étape `termine`/`en_cours` (`termine` : une fin de partie reçue, `App\Partie\FinDePartie`, #855), partie à `reprendre` de moins de 7 jours : la plus récente,
  même si son jeu a déjà été fini une fois ; la dernière partie de chaque jeu compte, jamais une partie finie, #882. Ce jeu reste « Exploré » et
  propose « Reprendre » et « Nouvelle partie »),
  `GET /api/visiteur/moi/medailles` (Bearer, sinon 401 `NON_IDENTIFIE` ; #603 : médailles du joueur, puis celles à gagner ; `interactif` null pour une médaille commune à plusieurs jeux, #502). Service `App\Portail\Portail`.
- **Exposition ou parcours sans jeu (#775)** : une exposition dont aucun parcours n'a d'étape n'existe pas pour les visiteurs :
  ni sur le chemin, ni dans les listes, ni dans `GET /api/portail/catalogue`, ni dans `GET /api/expositions` ; son
  adresse répond 404. Dans une exposition montrée, un parcours sans étape n'est pas proposé (adresse : 404). Aucun réglage : la
  première étape placée les fait apparaître, la dernière retirée les cache. Règle : `Exposition::aDesJeux()` et
  `estDansLePortail()` (qui compte aussi la date de fin et la préparation), `ExpositionRepository::montree()` dans une requête. Tests : `ExpositionSansJeuTest`.
- **Exposition en préparation (#818)** : case « En préparation » de sa fiche, ou panneau « Programmation » (`Exposition::isEnPreparation()`, faux par
  défaut). Ni elle ni ses jeux ne s'ouvrent aux visiteurs : absente du chemin, des listes, des crédits, de `GET /api/portail/catalogue` et de
  `GET /api/expositions` ; ses adresses et ses QR codes répondent 404 (sauf ancienne adresse d'un élément montré ailleurs), aucun
  lancement (`INTROUVABLE`), ni rendez-vous annoncé ou ouvert, ni partie dans les parties ouvertes, ni présence. Un écran du musée réglé sur
  elle dit « Une exposition se prépare », sans son nom, et l'ouvre dès qu'elle est montrée. L'admin la voit et essaie ses jeux.
  - Un parcours aussi dans une exposition montrée s'ouvre dans celle-là (`Parcours::expositionPour()`, `estEnPreparation()`).
  - Un jeu **déjà ouvert** quand on la cache se termine normalement : son lancement reste valable, 12 h au plus.
  - `GET /api/interactifs` reste le catalogue des jeux, placés ou non : il ne dit rien des expositions ni des réglages d'une étape.
  - Règle : `Exposition::estDansLePortail()`, `ExpositionRepository::montree()` dans une requête. Toute nouvelle page ou API publique
    passe par elles. Tests : `ExpositionEnPreparationTest`.
- **Jeux d'un parcours l'un après l'autre (#818)** : `Parcours::isSuccessif()`, « Libre » par défaut. Un jeu s'ouvre quand le joueur a fini au
  moins une fois tous ceux d'avant. Service `App\Portail\OuvertureDesJeux`, appelé par **tout** ce qui crée ou rattache un lancement de joueur :
  `lancer`, `lancerInteractif`, `POST /api/launch/{jeton}/visiteur` (409 `VERROUILLE`, `avant: { id, titre }`), partie d'une autre étape
  (`ETAPE_INACCESSIBLE`, `EtapePartie`). Tests : `JeuxSuccessifsTest`.
  - **Fini** : le jeu a envoyé un événement qui se termine par `.completed`, `.ended`, `.termine(s)` ou `.terminee(s)` (`LogVisite::FIN`,
    colonne `fini`), ou une fin de partie déclarée par le jeu (`App\Partie\FinDePartie`, #855). Dans un jeu à niveaux, un niveau ou une mission suffit. Plus large que l'état `termine` de la progression,
    qui attend la fin de la partie (#855) : un jeu à missions reste « En cours » et se reprend.
  - Un jeu **déjà commencé** reste ouvert, même si l'ordre ou le réglage change. Un jeu sans adresse ne bloque pas les suivants.
  - **Sans joueur**, seul le premier jeu s'ouvre : la présentation invite à se connecter ou à prendre un pseudo.
  - **Écran du musée réglé sur un jeu** : il l'ouvre toujours, l'organisateur l'a choisi.
  - Affichage : `apres` de chaque étape (catalogue) comparé à `fini` (progression) par `assets/portail/progression.js` : « Après « X » » sur
    la scène, « Finis d'abord « X » : ce jeu s'ouvrira ensuite. » dans la présentation, sans bouton. L'adresse (QR code) s'ouvre quand même.
- **Ordre, question et nombre de parcours d'une exposition (#598)** :
  - **Ordre** : le catalogue trie par `ordre` (entier de 0 à 9999), puis date de début, puis nom. Sans ordre, une
    exposition vient après celles qui en ont un ; sans date, après celles qui en ont une.
  - **Question à découvrir** : `question` (150 caractères au plus) et `reponse` (400 au plus), petite surprise posée sur le
    chemin avant l'exposition (« D'où vient ce mot ? »). Les deux ou aucune ; texte simple, à afficher échappé.
    La réponse est dans le catalogue public : ce n'est pas une épreuve, elle ne rapporte rien.
  - **5 parcours au plus** par exposition en chemin (`Exposition::PARCOURS_MAX`), 20 en carte (`PARCOURS_MAX_CARTE`), contrôlés dans l'admin et les jeux de données
    (`admin.md`). Le portail doit quand même afficher une exposition qui en a plus : les liens d'avant la règle restent.
- **Exposition en carte (#874)** : `affichage` (`chemin`, par défaut, ou `carte`) et `fondCarte` d'une exposition ; `latitude`, `longitude`, `phrase` et
  `repere` d'un parcours, tous dans le catalogue. Un parcours dans plusieurs expositions a la même place partout. Fonds et repères sont des données
  (`public/cartes/README.md`, `App\Portail\Cartes`) : aucun nom de lieu dans le code. Réglages : `admin.md`.
  - **Page** : même adresse que le chemin ; `PageExposition::gabarit()` rend `carte.html.twig` quand l'exposition est en carte, que son fond existe et qu'un
    parcours au moins y a sa place, sinon le chemin. `Cartes::page()` sépare les `lieux` (posés) et les `ailleurs` (sans place : dans la « Liste » seulement).
  - **Le serveur rend une liste de liens complète**, lisible sans JavaScript ; `portail--carte` (chargé seulement sur cette page) pose ces mêmes textes sur la carte.
    `PageDExposition` (`assets/portail/page_chemin.js`) réunit ce que les deux vues partagent : parties, rendez-vous, fenêtres.
  - **Calcul sans écran**, testé par `node --test tests/Portail/*.test.mjs`, dans `assets/portail/carte/` : `geo.js` (places), `tour.js` (tracé, caméra, nord toujours
    en haut), `vue.js` (projection), `etiquettes.js` (noms qui ne se chevauchent pas), `lieux.js` (états en mots, lieu de départ), `relief.js`, `reperes.js`.
    **Dessin** : `scene.js` et `moteur.js` (WebGL 2, sans librairie), `maquette.js` (boucle d'images, vol, plongée), `carte-fixe.js`.
  - **Défilement** : la position de la page donne celle de la caméra ; rien n'est dessiné au repos. Le lieu où l'on est grossit
    (`GROS`, `tour.js`), moins si un voisin est tout près. La page s'ouvre sur la partie en cours, sinon le dernier lieu
    joué, sinon le premier ; retour arrière et rechargement retrouvent le lieu (`history.state.lieu`). Au doigt (`pointer: coarse`), un
    glissement mène au lieu suivant : des crans (`.carte-cran`), tenus par le défilement du navigateur (`scroll-snap`).
    Un lieu touché (carte, « Liste », petite carte, flèches) : la caméra parcourt le tour jusqu'à lui, comme au glissement (`parcourir`, 2,8 s au plus), et sa fiche
    est là dès le départ. « Partir » note aussitôt le lieu : en fermant la présentation, on y revient.
  - **Ouverture** : rien ne s'attend. La page annonce le code de la carte (`portail-carte`, `importmap.php`) et les fichiers du fond (`preload`) ;
    les programmes de dessin se préparent pendant ce temps, derrière la carte vue de haut, floue.
  - **Carte fixe** : mouvements réduits, pas de WebGL 2, 3D perdue, ou moins de 20 images par seconde malgré une image moins fine ; la bascule garde le lieu choisi, et l'onglet s'en souvient
    (`sessionStorage`, `navinum.portail.carte-fixe`).
  - **Accessibilité (#878)** : flèches gauche et droite (lieu d'avant, d'après), tabulation (chaque nom mène devant son lieu, puis à ses jeux), Entrée, Échap (arrête la
    plongée, ferme la présentation) ; le lieu choisi est annoncé à l'arrivée (« Le port, 3 sur 15, exploré »). Zones tactiles de 44 px ; sur la carte fixe, toucher près
    d'un point choisit le plus proche. Mêmes lieux et mêmes boutons partout, et dans la « Liste ».
  - **Crédits** : ceux du fond (`credits` de `carte.json`) sont dans `/credits`, « Expositions et parcours », tant qu'une carte est montrée.
  - **Présentation d'un jeu** : `portail--presentation` demande à la page qui la porte (`pageDExposition()` de `navinum.js`, variable `page` de
    `_presentation.html.twig`) `couvrir`, `cercleDe`, `montrerJeu` et `sansAnneau` (en relief, la plongée remplace l'anneau).
  - **Lieu « Bientôt » (#877)**, facultatif : `bientot` de l'exposition (`{ nom, latitude, longitude, phrase, repere }`), posé au bout du tour. Sans jeu, sans bouton,
    sans identifiant ni adresse, et hors du compte des lieux. Le catalogue est public : n'y écrire que ce qui peut être annoncé. Seul, il ne fait pas une carte.
  - **Joueur (#877)** : mêmes sources et mêmes mots que le chemin (`progression.js`, `parties.js`). Lieu fini ou en cours : une pastille de forme différente à côté de
    son nom, et l'état en mots dans la fiche, la liste et pour le lecteur d'écran. Nombre de joueurs : dans la fiche, jeu par jeu. Parties à rejoindre : « Tom attend un
    2e joueur » dans la fiche avec un compte, leur nombre en haut pour tous. Un parcours dans deux expositions y a la même progression (même étape).
  - **Poids mesuré le 02/01/2027** : 998 Ko pour toute la page avec 15 lieux (chemin : 550 Ko, inchangé), aucune ressource d'un autre site.
- **Scènes du portail animé (#596, #597)** : une scène est ce que le portail dessinera dans l'anneau d'une exposition ou
  d'une étape. C'est une **donnée** (colonne JSON facultative `scene` d'`Exposition` et de `ParcoursInteractif`, même
  format), jamais du HTML ni un script. Service `App\Portail\Scenes`.

  ```json
  {
    "sol": { "image": "/medias/2026/12/….webp", "cadrage": { "x": 10, "y": 0, "largeur": 80, "hauteur": 60 } },
    "forme": "globe",
    "couleur": "#5cc2b5",
    "objets": [{ "image": "/medias/2026/12/….webp", "taille": 1.2, "animation": "flotte" }]
  }
  ```

  | Clé | Valeur |
  |---|---|
  | `sol` | facultatif : `image` (obligatoire dans `sol`) et `cadrage` facultatif, en pourcentage de l'image (`x`, `y` de 0 à 100, `largeur`, `hauteur` de 1 à 100, sans en sortir) |
  | `forme` | `plat` (défaut) ou `globe` |
  | `couleur` | facultatif, `#rrggbb` : couleur propre à la scène ; absente, le portail prend celle du thème |
  | `objets` | **0 à 5** ; sans objet, `sol` est obligatoire (#604). `image` détourée (PNG ou WebP), `taille` de 0,25 à 2 (défaut 1), `animation` : `aucune` (défaut), `flotte`, `balance`, `tourne`, `brille`, `traverse`. Pas de position : le portail a des emplacements prévus selon le nombre d'objets |

  - **Contrôle** (contrainte `App\Validator\SceneValide`, donc formulaires et API Platform) : clé inconnue, valeur hors
    liste ou hors bornes, image absente de la médiathèque ; une erreur par champ (`scene.objets[1].animation`).
  - **Saisie dans l'admin** (#604) : onglet « Scène » d'une exposition et d'une étape (`admin.md`).
  - **Ordre de choix** : une étape prend sa scène, sinon son image (#650) posée au sol, sinon la scène de l'interactif (`x-navinum.scene` à la racine de son
    `configSchema`, images du dossier de l'interactif, interactif hébergé seulement), sinon l'image de l'interactif ; une
    exposition prend sa scène, sinon son image. Sans image : scène neutre (boussole). Une scène dont le format n'est plus
    accepté est ignorée, le choix suivant s'applique.
  - **Scène livrée par un interactif** : format contrôlé à l'import du manifeste et dans le champ « Configuration » de
    l'admin (`Scenes::erreursDuSchema()`), fichiers vérifiés à l'import (`Scenes::erreursDesFichiers()` : présents dans le
    dossier du jeu, objet PNG ou WebP d'après son contenu). Ses images restent dans ce dossier, hors de la médiathèque.
  - **Médiathèque** : une image utilisée par une scène ne peut pas être supprimée (`admin.md`). **Jeux de données** : clé
    `scene` d'une exposition et d'un placement (`data/jeux/README.md`). Sept expositions livrées et
    toutes les étapes des jeux montrés aux visiteurs ont la leur (#605) ; règles des objets détourés au même endroit. Une
    exposition ou une étape créée dans l'admin reçoit la sienne d'un jeu de données par son adresse (section `scene`, #870).
  - **Catalogue** : `scene` de chaque exposition et de chaque étape, déjà choisie, toutes les clés présentes et adresses
    absolues : `{ origine, sol: { image, cadrage } | null, forme, couleur, objets }`. `origine` dit d'où elle vient :
    `scene`, `interactif`, `image` (l'image posée au sol, `objets` vide) ou `neutre` (`sol` null, `objets` vide).
- **Accueil : le chemin des expositions (#600)** : `templates/portail/accueil.html.twig`, contrôleur `portail--accueil`.
  - **Le serveur rend une liste de liens** (`nav` « Expositions ») : nom, nombre de jeux, présentation. Sans JavaScript, sans
    canvas ou si le script n'arrive pas (4 s), c'est cette liste qu'on voit. Le contrôleur ajoute
    `portail-accueil--anime`, dessine le chemin et déplace **ces mêmes liens** à côté de leur scène.
  - **Texte d'une scène** : progression, nom, présentation (écran large, scène devant soi), « Entrer ». Écran debout : pas de
    présentation, faute de place. Toucher la scène suit le même lien ; encore fermée, on s'en approche d'abord.
    Un nom rapetisse, jusqu'à 0,8 rem, plutôt que de couper son plus long mot (#820) : `--portail-mot`, ses lettres, écrit par `mot_le_plus_long()` ; de
    même pour les noms des jeux d'une exposition. Trop long encore (écran de 320 px) : coupé avec un trait d'union.
  - **Joueur connecté** : son avatar avance sur le chemin, entre les scènes (`assets/portail/jeton.js` : avatar dessiné, de
    la galerie, ou initiale) ; « 2 sur 7 explorés » ou « Tout exploré », segments de l'anneau (`assets/portail/progression.js`),
    et « Reprendre » à la place d'« Entrer » si sa partie en cours est dans l'exposition (elle lance le jeu ; en cas
    d'échec, message en bas de l'écran).
  - **Partie à reprendre** (décision du 24/12) : l'exposition où le joueur en a une passe en premier, puis l'ordre de l'admin.
    Le serveur rend toujours l'ordre de l'admin ; le contrôleur range la liste (que suit le clavier) et « Liste » avant le premier
    dessin, en attendant la progression 1,5 s au plus. En retard ou sans JavaScript : l'ordre de l'admin.
  - **« Liste »** : toutes les expositions en texte, dans une fenêtre (Échap, × ou un clic à côté la ferme).
  - **Visiteurs présents** (#400) : nombre du musée en bas à gauche, lien vers `/en-ce-moment` ; nombre par exposition à
    côté de son nombre de jeux. Autour de chaque scène, une lumière anonyme par visiteur (6 au plus) et, pour un compte
    connecté, l'avatar et le pseudo de ceux qui ont coché « Me montrer aux autres visiteurs » (3 au plus). Un invité ne voit
    que des lumières. Le dessin n'est pas lu par un lecteur d'écran : le nombre et `/en-ce-moment` disent la même chose.
  - **Question à découvrir** (#598) : un rond « ? » sur le chemin, avant son exposition ; rien ne mène à la première, sa
    question est juste après elle. Le texte est un `<details>` rendu par le serveur (il s'ouvre donc aussi sans JavaScript,
    et avec Entrée ou Espace) ; toucher le rond l'ouvre ou le referme. Une longue réponse défile dans son cadre sur un
    téléphone couché ; un texte d'exposition qui serait dessous s'efface.
  - **Clavier** : Tab va d'une exposition ou d'une question à la suivante et le chemin suit ; Entrée ouvre.
  - **Bouton Précédent, rechargement** : retour à la même place, notée en avancée dans `history.state` (`avancee`) et non en
    px : elle reste bonne si le téléphone a été tourné entre-temps. Un lien vers l'accueil (le logo) mène au départ.
  - **Une seule exposition** : `/` redirige vers elle (302), et sa page n'a plus de bouton retour. Sa question à
    découvrir, posée sur le chemin de l'accueil, n'est alors pas montrée. **Aucune** : un message.
  - **Pied de page** au bout du chemin, avec « Revenir au départ » (bloc Twig `pied_debut`) et, comme sur toutes les pages,
    le lien « Crédits » (#447, `_layout.html.twig`). Écran étroit (32rem au plus) : il laisse vide la colonne du bouton « Liste », fixe en
    bas à droite, qui couvrait « Crédits » pendant que le pied arrivait à l'écran (#882).
  - Le récapitulatif (étapes jouées, médailles, niveau) et la liste « Ils se montrent en ce moment » ont quitté l'accueil.
- **Page d'une exposition : un carrefour, une ligne de couleur par parcours (#601)** : `templates/portail/exposition.html.twig`,
  contrôleur `portail--exposition`.
  - **Le serveur rend la liste des jeux par parcours** (`nav` « Jeux de l'exposition »), complète sans JavaScript : le lien
    d'un jeu est son adresse permanente `/expositions/{exposition}/{parcours}/{etape}` (celle des QR codes), sa présentation.
    Toucher le jeu l'ouvre sur place, sans changer de page ; Ctrl + clic garde le lien.
  - **Carrefour** : la scène de l'exposition, son nom et sa phrase au-dessus, **au milieu de l'espace libre** entre l'en-tête
    et la scène, quelle que soit la longueur du titre (#674, `placerEtiquette()`) ; il en part une ligne par parcours
    (`--nv-ligne-1` à `5`, dans l'ordre des parcours), avec le nom du parcours et son avancement, ses jeux, puis un petit anneau
    d'arrivée, **allumé quand tout est exploré**. Toucher le nom d'un parcours mène à son premier jeu.
  - **Un parcours d'un seul jeu qui porte le même nom que lui** (casse et espaces ignorés, `nomme` faux) n'a pas de panneau.
  - **Ordinateur, lignes côte à côte**, de deux façons : 1 à 3 parcours, texte à côté de chaque scène ; 4 ou 5 (ou une fenêtre
    où ce texte aurait moins de 130 px), jeux en quinconce, texte dessous, nom posé sur la ligne.
  - **Téléphone, debout ou couché, tour à tour** : la ligne en cours est au centre, les suivantes longent le bord gauche et
    viennent chacune à leur tour, la prochaine étant la plus près du centre. Aussi dans une fenêtre trop étroite ou trop
    basse pour des lignes côte à côte (`lignesPossibles()` : moins de 175 px par ligne, ou moins de 480 px de haut). Couché,
    le texte de l'exposition est à gauche de sa scène. Quand la hauteur manque, sa phrase est coupée ou cachée ; elle est
    entière dans « Liste ».
  - **Fenêtre minuscule** (`carrefourPossible()` : moins de 300 px de large ou de 260 px de haut) : la page reste la liste. Le
    choix est refait quand la largeur change, et pas pour la hauteur seule : la barre d'adresse d'un téléphone va et vient.
  - **Joueur connecté** : « 2 sur 4 explorés » pour l'exposition et chaque parcours, « Exploré » ou « En cours » pour un jeu ;
    son avatar avance sur la ligne de sa partie en cours (sinon la première ; tour à tour, sur
    celle que l'on suit), et « Reprendre » est proposé dès l'arrivée.
  - **« Liste »** : tous les jeux avec le nom de leur parcours, sous la phrase de l'exposition. **Visiteurs présents** (#400) :
    nombre de l'exposition et de chaque jeu, pions et lumières autour des scènes, comme à l'accueil.
- **Image d'une étape (#650)** : `ParcoursInteractif.image`, facultative, prise dans la médiathèque (`admin.md`, « Titre, image
  et adresse d'une étape ») ou donnée par un jeu de données (clé `image` du placement). Le même jeu peut ainsi montrer une image
  par exposition.
  - **Catalogue** : `image` de chaque étape, l'image à montrer : `{ adresse, texteAlternatif, origine }`, ou null. `origine` :
    `etape` (la sienne, avec le texte alternatif de la médiathèque) ou `interactif` (celle du jeu, texte vide).
    `interactif.image` reste l'image du jeu.
  - **Où on la voit** : sur l'affiche de la présentation du jeu, à la place des images du jeu ; et dans l'anneau du chemin si
    l'étape n'a pas de scène composée. Sans image d'étape, rien ne change : images 1 à 3 de l'interactif, sinon son logo.
  - Montrée avant la partie : ne pas choisir une image qui donne une réponse.
- **En-tête commun (#704)** : l'exposition, la présentation d'un jeu et les jeux ont le même, dans le même ordre : accueil, retour, nom, XP,
  profil. Outils de droite dans `templates/portail/_entete_outils.html.twig` (plein écran, XP, menu, « Terminer », « Se connecter »), pour le gabarit
  et pour la présentation (`.portail-entete--jeu`, dans la fenêtre : celui de la page est derrière). Le nom tient sur une ligne, coupé par « … » ;
  le plein écran passe dans le menu du profil quand la page est debout. Dans les jeux : `api.bandeau` (`interactifs.md`).
- **Présentation d'un jeu (#602)** : `templates/portail/_presentation.html.twig`, contrôleur `portail--presentation`, sur la page
  d'une exposition. Un `<dialog>` modal en plein écran : l'anneau de la scène touchée grandit jusqu'à couvrir l'écran, et se
  referme sur elle (bouton retour, Échap, Précédent). Mouvement réduit : sans animation.
  - **Une affiche, puis un chemin en pointillés (#705)**, ci-dessous « Fiche d'un jeu ».
  - **En-tête** (#674), toujours visible, posé sur l'image : bouton retour (« Retour à l'exposition », le même dessin que
    celui d'une exposition ; pas de croix).
  - **Affiche**, qui défile : image de l'étape (#650), de la fiche du jeu ou du jeu, parcours (absent s'il porte le nom de son seul jeu), titre,
    durée, seul ou à plusieurs, état et parties du joueur (« Exploré · meilleur score : 12 · 3 parties »),
    texte de la fiche, sinon `synopsis` puis `description` de l'interactif (une seule fois s'ils sont identiques), joueurs en ce moment. En bas,
    toujours visibles : « Jouer », « Reprendre » et « Nouvelle partie » (#540), ou « Rejouer » ; sans joueur sur l'appareil,
    « Un pseudo suffit pour jouer » et le lien de connexion. Jeu pas encore lançable : « Bientôt disponible », sans bouton.
  - **Seul ou à plusieurs** : `joueurs` `{ min, max, seul }` de chaque étape du catalogue (`Portail::joueurs()`), avec la règle des
    parties (`App\Partie\Places` : `x-navinum.joueurs` de l'interactif, réduit par `joueursMax` de l'étape) ; null, et rien
    n'est écrit, si aucun des deux ne le dit. Texte : `Portail::texteJoueurs()`.
  - **Adresse** : ouverte, la page prend celle de l'étape (partage, rechargement, Précédent la ferme). **Lien direct ou QR code** :
    la même page, la présentation déjà ouverte et remplie par le serveur (`data-ouverte`, lisible avant le script) ; la fermer
    mène à l'exposition, devant ce jeu. Rien n'est lancé tant qu'on n'a pas touché « Jouer » : le lancement (`?nv=`) est créé à
    ce moment, comme avant. Sans JavaScript, elle se lit et le dit, sans bouton.
  - **Appui pris en compte (#689)** : « Jouer », « Reprendre », « Nouvelle partie », les parties à rejoindre et les boutons de connexion passent
    par `api.boutons.occuper()` : un rond tourne aussitôt, jusqu'à ce que la page s'en aille ; rendu sur une erreur ou au retour arrière.
  - **Clavier** : le focus arrive sur « Jouer » ; Maj + Tab va au texte, que les flèches font défiler ; Échap ferme et rend le
    focus au jeu.
  - **Connexion depuis la présentation** : la popin passe devant ; une fois connecté, on revient à la présentation.
  - Pendant ce temps le chemin n'est pas dessiné (`chemin.couvrir(true)`).
- **Fiche d'un jeu (#705)** : l'affiche (sous-titre, durée, texte, image), de 0 à 4 étapes d'un chemin en pointillés (titre, texte, image) et une
  arrivée facultative. Une donnée en texte simple, jamais de HTML. Format et contrôles : `App\Portail\Fiches`.
  - **Ordre de choix, champ par champ** : le musée (`ParcoursInteractif.fiche`, `admin.md`, « Fiche du portail »), puis le jeu (`x-navinum.fiche`
    de son manifeste, `kit-developpeur.md`), puis la description et l'image de l'interactif. Image de l'affiche : celle de l'étape (#650),
    celle de la fiche du jeu, image 1 du jeu, son logo.
  - **Étapes du chemin par rang** : le musée change un seul champ d'une étape du jeu, la cache, ou en ajoute une. Si une nouvelle version du
    jeu change l'ordre de ses étapes, les textes du musée restent à leur rang.
  - **Plusieurs contenus** : le jeu donne une version par valeur d'un champ de sa configuration (`champ`, `versions`). Une étape qui en réunit
    plusieurs montre la fiche commune.
  - **Durée** : le texte du musée, sinon les minutes de l'étape (« Environ 15 min », réglées sur la page du parcours, #819), sinon le texte du jeu.
  - **Catalogue** : `fiche` de chaque étape, tous les choix faits : `{ sousTitre, duree, texte, image, etapes, arrivee }` ; null ou liste vide
    pour ce qui n'est réglé nulle part. Images : `{ adresse, texteAlternatif }`, adresses absolues.
  - **Niveaux de difficulté (#706)** : une étape du chemin ou l'arrivée liée à un `niveau` disparaît si le musée ne le propose pas. `apres` donne
    `verrou: { cle, texte }` (« S'ouvre quand le niveau 1 est fini »), absent sinon. Le catalogue est le même pour tous : la page le cache
    si la `cle` (`<interactif>/<contenu>/<niveau>`) est dans `progression.niveauxFinis`, lu dans la mémoire du joueur (clé `niveauxFinis`,
    `Fiches::niveauxFinis()`, relue et bornée). Sans joueur ou sans JavaScript, il reste affiché.
  - **Sans rien de réglé** : l'affiche seule, avec l'image et la description du jeu ; ses autres images dessous. Pas de chemin.
  - **Titre** : très grand, sans couper un mot (taille d'après son plus long mot et sa longueur, `--mot` et `--longueur`). S'il finit par le
    sous-titre, celui-ci n'est pas répété (« Bordeaux » puis « vers 1880 »).
  - **Chemin** (`_fiche_chemin.html.twig`) : un trait SVG étiré à la largeur, d'un bord à l'autre par-dessus les images. `assets/portail/fiche.js`
    allume chaque étape quand elle arrive aux trois quarts de l'écran. Mouvements réduits ou sans script : tout est allumé.
  - **Images** : hauteur fixée d'avance, la page ne saute pas. Celles du chemin se chargent un écran à l'avance ; celles des autres jeux de
    l'exposition attendent dans des `<template>`. 600 Ko au plus dans un manifeste ; dans l'admin, une image plus lourde est signalée.
  - **Couché et ordinateur** : texte et image côte à côte, boutons posés sur l'image, en bas.
  - Tests : `FichePortailTest`, `FichesTest`, `tests/Portail/fiche.test.mjs`.
- **Retour d'une partie, avec ses gains (#602)** : on revient devant la scène du jeu, par « Autres jeux »
  (adresse de l'exposition) comme par Précédent.
  - **Médaille** : elle tombe dans l'anneau (3 au plus sont dessinées, avec leur image ou une étoile), et le texte du jeu laisse
    la place à « Nouvelle médaille », son nom, « +60 XP » et « Voir mes médailles » (`/profil#medailles`). Le visiteur parti plus
    loin, la scène redevient comme les autres. Toucher la scène ouvre toujours la présentation du jeu.
  - **XP seuls** : « +25 XP » au-dessus du jeu, sans médaille. L'XP de l'en-tête monte depuis sa valeur d'avant la partie.
    **Aucun gain** : on est devant le jeu, rien de plus ; après Précédent, sa présentation reste ouverte.
  - Annoncé aux lecteurs d'écran (`role="status"`). Mouvement réduit : médaille posée, XP à jour, sans animation. Fenêtre
    minuscule : les mêmes textes dans la liste.
  - **Comment** : `ouvrirJeu()` (`assets/portail/navinum.js`), seule façon de lancer un jeu depuis le portail, note l'étape et le
    jeton dans le `sessionStorage` de l'onglet (`assets/portail/retour.js`). La page de l'exposition qui contient ce jeu lit cette
    note une seule fois (`partieDeRetour()`) et demande `progression({ lancement })` : le serveur rend les `gains` de cette partie,
    pour ce joueur seulement (`Portail::gains()`). Recharger ne les montre donc pas deux fois. Rien ne change dans `?nv=`.
  - **Quelle exposition** (#611) : un parcours peut être dans plusieurs. `ouvrirJeu()` donne au lancement l'exposition affichée
    (`data-exposition` de la page, ou de la scène sur l'accueil) ; `Parcours::expositionPour()` la garde si elle contient ce
    parcours et n'est pas terminée. Sinon (absente, étrangère, terminée), le jeu se lance quand même, dans la première qui
    n'est pas terminée (ordre du portail : `ordre`, date de début, nom) ; à défaut, la première. Cette exposition suit la
    partie : bouton de retour du bandeau, présence, parties ouvertes, journal de visite et webhook `partie.terminee`.
  - Page ressortie du cache du navigateur (`pageshow`) : rechargée, sinon elle montrerait la progression d'avant la partie.
  - **Limite** : un jeu ouvert dans un autre onglet, ou dont le joueur n'est pas connu du portail, revient sans gains affichés.
- **Mon profil : le joueur et ses médailles (#603)** : `/profil`, `templates/portail/profil.html.twig`, contrôleur
  `portail--medailles`. Le joueur n'est connu que du navigateur : le serveur ne rend que la première scène, vide, et des modèles.
  - **Première scène** : son avatar, « Niveau 4 » (« Invité, niveau 1 » sans compte), l'XP qui reste avant le niveau suivant, en
    mots et en anneau d'or, et son nombre de médailles. « Modifier mon profil », ou la scène touchée, ouvre le **panneau des
    formulaires** (`_profil_formulaires.html.twig`, contrôleur `portail--profil`, plus haut), une fenêtre. Pseudo ou avatar
    enregistrés : la scène suit.
  - **Panneau des formulaires** : pseudo et avatar toujours visibles, puis des rubriques repliées, « Mon compte », « Être vu des
    autres visiteurs », « Mon badge » et « Mes données » (comptes seulement). « Enregistrer » vaut pour le pseudo, l'avatar et « Mon compte » ;
    un champ refusé par le navigateur (date incomplète) rouvre sa rubrique. Après un enregistrement ou une erreur, le panneau
    défile jusqu'au message.
  - **« Mon badge » (#5)** : `_badge.html.twig`, contrôleur `portail--badge`, textes dans `assets/portail/badge.js`. État (« Badge
    actif depuis le… »), « Activer mon badge », « Remplacer », « Retirer mon badge », par `api.rfid` ; attente de 30 s avec
    « Annuler », confirmation avant de remplacer ou de retirer. **Montré si** un badge est déjà actif, ou si l'appareil peut en lire un :
    Web NFC, ou lecteur USB **en mode « sur place »** seulement (#504), car la librairie suppose un lecteur sur tout ordinateur.
    Jamais dans `/profil/jeu` ni pour un invité. Pendant l'attente, le focus est sur la consigne, pas sur un champ ni un bouton
    (le lecteur USB est un clavier) ; fermer le panneau, replier la rubrique ou aller dans un champ annule. Tests :
    `tests/Portail/badge.test.mjs`, `AccueilTest`.
  - **Un seul habillage** pour ce panneau, « Se connecter », `/connexion` et mot de passe oublié : classes
    `portail-connexion-page`, `portail-rubrique` (un `<details>`, filet au-dessus) et `portail-feuille` (le panneau posé sur une
    page). Téléphone debout : en bas de l'écran, comme « Liste » ; ailleurs : fenêtre centrée.
  - **Puis ses médailles, une scène chacune** : obtenues (la plus récente d'abord, avec sa date et ce qu'elle récompense), puis à
    gagner (contour en pointillés, façon de la gagner, jeu ou exposition où la gagner). Touchée, une médaille tourne sur
    elle-même. « Liste » les donne toutes en texte, et mène devant celle qu'on choisit.
  - **À gagner** (`App\Portail\Medailles`) : celles des expositions en cours ou à venir et des jeux de leurs parcours (rattachées au
    jeu, ou citées par ses règles) ; à la fin, celles du musée (sans exposition ni interactif) si leur condition est écrite.
    Jamais une médaille d'une exposition finie, d'un jeu qui n'est dans aucun parcours, ou qu'aucune règle ne peut donner (#641,
    `gamification.md`), sauf si le joueur l'a déjà.
  - **Ancres** : `/profil#medailles` (retour d'un jeu) arrive devant la première médaille, `/profil#etre-vu` ouvre le panneau et
    cette rubrique. Sans joueur : écran de connexion, comme avant.
  - Médailles illisibles (réseau) : le joueur et ses formulaires restent, avec un message. Sans canvas : la même page en liste.
  - `/profil/jeu` (popin d'un jeu, #542) garde les formulaires seuls (`profil_jeu.html.twig`), sans chemin ni médailles.
- **Poids et vitesse de l'accueil (#606)**, mesurés le 24/12/2026 au premier chargement, cache vide, visiteur sans compte,
  4 expositions (médiane de 5 essais dans Chrome, assets compilés, HTTP/1.1 sur le poste de développement). « 4G lente » :
  1,6 Mbit/s, 150 ms de latence, processeur 4 fois plus lent. « Avant » : l'accueil en cartes, avant #596.

  | | Avant | Après |
  |---|---|---|
  | Poids reçu | 812 Ko, 31 requêtes | 603 Ko, 56 requêtes |
  | dont images / scripts | 663 / 116 Ko | 363 / 201 Ko |
  | Premier affichage, 4G lente | 1,2 s | 1,3 s |
  | Contenu principal, 4G lente | téléphone 4,0 s, ordinateur 1,2 s | première scène ouverte : 2,2 s |
  | Contenu principal, sans limite | 0,14 s | 0,17 à 0,18 s |

  Les images des scènes lointaines ne sont demandées qu'à leur approche : le poids total dépend du chemin parcouru.
- **`PageChemin`** (`assets/portail/page_chemin.js`) : ce que l'accueil, la page d'une exposition et le profil ont en commun, étendu par
  leurs contrôleurs. Démarrage et retour à la liste, textes posés à côté des scènes, place gardée dans l'historique, visiteurs
  présents, avatar, « Reprendre », fenêtre « Liste ». Une page remplit `this.scenes`, appelle `demarrer()`, et surcharge
  `textes` et `placerAutres()` pour ses propres textes. Bas de l'écran commun : `_chemin_bas.html.twig`.
- **Moteur du chemin animé (#596, #599)** : `assets/portail/chemin/`, modules JavaScript sans librairie ni lien avec les pages
  (il servira aussi à l'aperçu de l'admin). Dessin sur un `canvas` 2D ; les liens et les textes restent du HTML posé
  par-dessus par la page. Utilisé par l'accueil (#600), la page d'une exposition (#601) et le profil (#603).

  | Module | Rôle |
  |---|---|
  | `chemin.js` | `Chemin`, le moteur : taille, défilement, images, arrêt |
  | `trace.js` | `tracerChemin()` rend un **plan** : place des scènes, ligne brisée, pointillés, hauteur de page. Calcul seulement |
  | `carrefour.js` | `tracerCarrefour()` rend un plan à plusieurs lignes, côte à côte ou tour à tour selon l'écran ; `lignesPossibles()`, `carrefourPossible()`. Calcul seulement |
  | `camera.js` | cadre de la toile (`cadrer()`, `cadrerPartie()` pour un aperçu) ; sol vu de haut : `projeter()` (sol → écran), `versLeSol()` (écran → sol). Calcul seulement |
  | `scene.js` | place des objets, animations, ouverture, segments de l'anneau, zone à toucher, cadrage du sol. Calcul seulement |
  | `mouvement.js` | la caméra rattrape le défilement ; mouvement réduit. Calcul seulement |
  | `finesse.js` | moins de points dessinés quand l'appareil peine. Calcul seulement |
  | `etiquette.js` | largeur, place et opacité du texte d'une scène (du côté libre `scene.cote`, ou selon `scene.texte`) et du nom d'une ligne. Calcul seulement |
  | `halte.js` | haltes (ronds à toucher entre deux scènes) : avancée, place et largeur de leur texte. Calcul seulement |
  | `visiteurs.js` | visiteurs présents autour d'une scène : combien, où. Calcul seulement |
  | `partie.js` | partie ouverte ou rendez-vous greffé sur une scène : place de l'hôte, de la place vide, de l'horloge et de ses aiguilles, zone à toucher. Calcul seulement |
  | `images.js` | chargement des images des scènes |
  | `couleurs.js` | couleurs lues dans les variables `--nv-*` |
  | `dessin.js` | sol, pointillés, repère du visiteur, nom et arrivée d'une ligne, cercle, trait de lumière, halo |
  | `dessin-scene.js` | `preparerScene()` (images mises à leur taille, une fois) et `dessinerScene()` |
  | `dessin-medaille.js` | `placerMedailles()` (calcul de la chute), `dessinerMedailles()`, et la médaille d'une scène (`dessinerMedailleDeScene()`) |
  | `dessin-visiteurs.js` | pion du joueur, sa scène sur le profil, visiteurs présents, partie ouverte, horloge d'un rendez-vous, haltes |

  ```js
  const chemin = new Chemin(toile, {
      scenes: [{ ...exposition.scene, progression: ['termine', 'en_cours', 'dispo'] }, {}],   // `scene` du catalogue
      espace,                                       // élément qui reçoit la hauteur nécessaire au défilement
      auDessin({ plan, vue, avancee, etats }) {},   // après chaque image : placer les textes avec projeter(vue, x, y, z)
      auToucher(rang) {},                           // scène touchée ou cliquée
      haltes: [{ v: 0.5, ouverte: false }],         // facultatif ; `v` : avanceesDesHaltes(rangs)
      auToucherHalte(rang) {},
      auToucherPartie(rang) {},                     // facultatif : partie greffée sur la scène `rang`
      depart: 1.4,                                  // facultatif : avancée où commencer (retour sur la page) ; les scènes d'avant s'ouvrent aussi
  });
  chemin.joueur = toile;                            // jeton du joueur (toile carrée), voir assets/portail/jeton.js
  scenes[0].presents = { autres: 2, visibles: [{ nom, jeton }] };   // voir repartirPresents(), puis chemin.demander()
  scenes[0].partie = { jeton };                     // partie ouverte greffée sur son bord : avatar de l'hôte ; null : aucune
  scenes[0].rendezVous = { heures: 15, minutes: 0 };   // sans partie : horloge d'un rendez-vous annoncé ; null : aucun
  chemin.ligneDuJoueur = 1;                         // plusieurs lignes : celle où il avance (0 par défaut)
  chemin.allerAScene(2);   // défile jusqu'à la troisième scène ; allerA(v) : jusqu'à une avancée
  chemin.designer(2);  // met une scène en valeur, comme la souris (lien de la page survolé ou choisi au clavier) ; -1 : aucune
  chemin.recompenser(2, [adresse, null]);   // médailles qui tombent dans une scène ouverte (null : une étoile) ; -1 : les retire
  chemin.tourner(2);      // fait tourner sur elle-même la médaille d'une scène
  chemin.couvrir(true);   // une fenêtre recouvre la toile : plus de dessin ; `false` le reprend, tout de suite à la bonne place
  chemin.arreter();    // à la déconnexion du contrôleur Stimulus
  ```

  - **Aperçu** (#604, onglet « Scène » de l'admin, `assets/admin/scene-apercu.js`) : l'option `cadreur` remplace `cadrer()` ;
    `cadrerPartie()` montre en petit une partie d'un écran, aux mêmes proportions. `defileur` : un élément qui ne défile pas.
    `chemin.changerScene(rang, scene)` remplace une scène sans la refermer, `rejouer(rang)` rejoue son ouverture,
    `reduire(true)` montre le mouvement réduit, `placeDObjet(rang, objet)` dit où est un objet sur la toile.

  - **Avancée** `v` : 0 sur la première scène, 1 sur la deuxième… Le **défilement natif** la donne (`plan.pas` px par
    scène) ; `defileur` remplace la fenêtre par une zone qui défile. Écran tourné ou redimensionné : le visiteur reste
    devant la même scène. Hauteur de la toile : `100%`, puis `100lvh` si le navigateur le connaît, pour que la barre
    d'adresse d'un téléphone ne la redimensionne pas à chaque défilement.
  - **Scène** : format du catalogue (plus haut), toutes les clés facultatives. Fermée (cercle en pointillés), elle s'ouvre
    quand le visiteur approche et le reste. `forme: globe` : ciel de la couleur de la scène et objets sous une demi-sphère
    de verre. Sans aucune image, ou si toutes manquent : une boussole.
  - **Objets** : places prévues pour 1 à 5 objets (`EMPLACEMENTS`), **le premier de la liste est devant** ; `nomDePlace(rang, nombre)` en donne le nom (« derrière à gauche »), pour l'admin. La taille est
    bornée pour qu'aucun ne dépasse l'anneau, animation comprise. `traverse` suppose un objet dessiné tourné vers la droite.
  - **Sol** : la zone du `cadrage`, exactement ; sans cadrage, une photo 4:3 est montrée entière, une image haute ou un
    panorama sont recentrés (`cadrerSol()`).
  - **Anneau de progression** : `progression` donne l'état de chaque jeu (valeurs de `/api/visiteur/moi/progression`), un
    segment chacun sur l'avant de l'anneau : `termine` plein, `en_cours` à moitié tracé, autre valeur à faire ; tout
    terminé : couleur de la récompense. Vide, ou un seul jeu jamais ouvert : anneau simple. Pour la changer en cours de
    visite : `scenes[i].progression = […]`, puis `chemin.demander()`. La page dit la même chose en texte.
  - **Chargement** : les images sont demandées quand le visiteur est à environ deux scènes ; l'anneau se trace avec elles
    (`etats[i].trace`, 0 à 1), puis la scène s'ouvre (`etats[i].ouverture`). Tout est déjà là : aucune attente ajoutée.
    Une image absente, ou plus lente que 8 s, ne bloque pas la scène ; en retard, elle y est ajoutée.
  - **Zone à toucher** : le rond et ce qui se dresse au-dessus, 44 px au moins. La toile n'est pas accessible au clavier :
    chaque scène a aussi son lien dans la page.
  - **Performance** : sols et objets préparés une fois à leur taille, libérés loin du visiteur. Sous 38 images par seconde
    environ, la toile perd des points par paliers (`chemin.finesse.valeur`, de 1 à 0,56) ; si cela ne change rien (écran
    limité à 30 images par seconde), la finesse est rendue.
  - **Tailles validées** (`RAYONS`, testées) : exposition 206 px à 390 × 844 et 381 px à 1440 × 900, jeu 133 et 239 px.
  - **Plusieurs lignes** : l'option `tracer` accepte toute fonction qui rend un plan de même forme, comme
    `(nombre, cadre, options) => tracerCarrefour(parcours, cadre, options)`, avec `parcours` : `[{ jeux, nomme }]`. En plus :
    `scenes[i].ligne` (-1 : le départ ; la scène prend la couleur de sa ligne, son ciel garde la sienne) et `scenes[i].texte`
    (`place` : `cote`, `dessus` ou `dessous`) ; `lignes[j]` : `teinte` (rang de couleur ; ou `couleur` `[r, v, b]`), `rangs`
    (ses scènes), `debut` et `fin` (avancées de son tour ; avant `debut`, son pointillé reste pâle), `nom` et `arrivee`.
    `tourATour` : une ligne en cours à la fois, le joueur avance sur elle et `ligneDuJoueur` est sans effet. L'arrivée
    s'allume quand la `progression` de toutes ses scènes est `termine`.
  - **Scène `inerte`** (`scenes[i].inerte`) : la toucher ne fait rien.
  - **Scène d'une médaille ou du joueur** (#603), à la place du sol et des objets : `medaille: { image, obtenue }` (sans image : une
    étoile) ou `joueur: { jeton, part }` (avatar, part d'XP du niveau de 0 à 1). `teinte` (`recompense`, `doux`…) donne à une scène
    une couleur du thème. Taille : `genre: 'medaille'`.
  - **Mouvement réduit** (`prefers-reduced-motion`, suivi même s'il change pendant la visite) : aucune image tant que le
    visiteur ne fait rien et que rien n'arrive, caméra tout de suite à sa place, scènes ouvertes d'un coup, objets au
    repos, même contenu. **Onglet caché** : rien ne tourne.
  - **Thème** : `--nv-ligne-1` à `--nv-ligne-5`, une couleur par parcours d'une exposition (dans les deux variantes ;
    distinctes et lisibles en texte, testé par `CouleursJoueursThemeTest`). Thème changé page ouverte : `chemin.mesurer()`.
  - **Chemin qui se parcourt seul** (#747) : l'option `duree` (secondes) remplace le défilement, une seule fois ; mouvement réduit :
    déjà parcouru. Un nœud `[v, x, z]` donne sa place au sol (boucles, retours en arrière), avec `ecart: 0` dans le plan pour
    une caméra immobile. `lignes[j].cachee` : ce qui reste à parcourir ne se voit pas.
  - **Tests** : `node --test tests/Portail/*.test.mjs` (CI et `bin/verifier-pr.sh`). Page d'essai sans Symfony, avec les
    images par seconde : `tests/Portail/essai-chemin.html` (mode d'emploi en tête du fichier).
- **Pages d'erreur (#747)** : `templates/bundles/TwigBundle/Exception/`. Un seul message pour toutes les erreurs, en ligne comme sur
  un écran du musée : « Le chemin s'arrête ici. » et « Revenir à l'accueil ». Codes HTTP inchangés ; ni le code, ni l'adresse
  demandée, ni l'erreur ne sont montrés.
  - **4xx** (`_portail.html.twig`) : le chemin dessine « 4 0 4 » d'un trait puis va au bouton, tout seul, en 5 s (`portail--erreur`,
    tracé dans `assets/portail/erreur.js`, moteur ci-dessus). Décor caché aux lecteurs d'écran ; message et bouton sont dans la
    page dès le départ. Sur un écran du musée, `portail--poste` y tourne aussi : badge, et fin de session d'un joueur parti (#5).
    Pas d'autre retour automatique. Base injoignable : l'écran est traité comme un visiteur ordinaire (`poste_si_connu()`).
  - **5xx** (`_sobre.html.twig`) : mêmes mots, sans base, session, service ni JavaScript.
  - **Bouton** : `/poste`, l'accueil de l'écran du musée ; sur un autre appareil, il renvoie à l'accueil du portail.
  - **Admin** (`/admin`, `/login`, `/logout`) : page Bootstrap à part. **API** : toujours en JSON, même demandée par un navigateur
    (`App\EventListener\ErreursDeLApi`).
  - **Voir la page en local** : `/_error/404`, `/_error/500` (en mise au point, une vraie erreur montre la page de Symfony). Tests :
    `PagesDErreurTest`, `tests/Portail/erreur.test.mjs`.
- **« En ce moment » : présence du portail (#400)** : service `App\Portail\EnCeMoment`, sans table.
  - **Collecte** : chaque page (portail, jeu) demande `POST /api/portail/presence/abonnement` `{ exposition?, interactif?, lancement? }`
    (Bearer facultatif ; 120/min par visiteur connecté, sinon 600/min par adresse : les visiteurs d'un musée sortent souvent
    par la même adresse) et s'abonne au canal Mercure `/navinum/presence` ; le jeton porte, signé par le
    serveur, `{ visiteur, exposition, interactif }` (visiteur null sans connexion). Seuls les lieux du musée comptent
    (#497) : une exposition enregistrée et pas finie, un interactif enregistré ; un autre identifiant est ignoré (la page
    compte au musée seulement). **Étape** (#703) : une page de jeu donne son jeton de lancement (`lancement`), le serveur y lit
    l'étape et l'ajoute au jeton (`etape`, et `lancement`, son repère : les 16 premiers caractères sur 48, inutilisables pour
    entrer dans le jeu). Lancement absent (librairie avant 0.113.0), expiré, inconnu ou d'un autre interactif : la page compte
    pour l'interactif seulement. Sans connexion, le jeton porte aussi `source`, empreinte de l'adresse (réseau /64 en
    IPv6 ; jamais l'adresse) : les pages sans connexion d'une même source comptent **100 fois au plus**
    (`EnCeMoment::ANONYMES_PAR_ADRESSE`). Le hub sait qui est abonné ; la page
    fermée, l'abonnement disparaît : **rien n'est gardé après le départ** (ni table, ni journal des visiteurs : la ligne
    `presence` du journal temps réel ne porte que des noms de joueurs, ici aucun). Côté navigateur :
    `api.presence.suivre({ exposition, interactif }, callback)` de la librairie (0.59.0) ; les nombres sont lus tout de
    suite (sans attendre le jeton), puis à chaque `presence.nombres` et à chaque reconnexion ; la déconnexion referme
    l'abonnement qui portait l'identité et en rouvre un sans elle ; une page quittée ne compte plus (`pagehide`, même
    gardée en mémoire par le navigateur pour le retour arrière). Une page qui affiche les nombres (avec `callback`) les
    **relit au retour** (`visibilitychange` quand l'onglet redevient visible, `pageshow` d'un retour arrière : une seule
    lecture) **puis toutes les minutes** tant qu'elle est visible, sans rechargement ; onglet caché, aucun appel (#537,
    0.76.0 : la page ressortie du cache du navigateur gardait le compteur du départ). Les **interactifs** comptent sans rien faire
    (`api.configuration.charger()` s'abonne avec leur identifiant, l'exposition et l'étape du lancement). Un interactif **caché
    depuis plus de 2 minutes** (`Presence.RETRAIT_CACHE`), ou gelé par le navigateur, quitte ce canal et y revient dès qu'il
    redevient visible (#703) : un onglet oublié ne compte pas. Sa partie n'est pas touchée ; une borne visible compte toujours.
  - **Nombres** (pour tous, borne comprise) : `GET /api/portail/presence` → `{ disponible, musee, expositions: {id: n},
    interactifs: {id: n}, etapes: {id: n}, parties, partiesParEtape: {id: n} }` (`parties` : parties ouvertes, #498, et les mêmes par étape, #500 ;
    lues en base même sans hub, cache de 5 s, vidé quand une partie s'ouvre ou se ferme) ; un visiteur connecté compte une fois par lieu (plusieurs onglets ou pages), une page sans
    visiteur pour un. Présence relue au hub au plus toutes les 15 s (cache) ; tâche planifiée `app:portail:presence`
    (`src/Schedule.php`, toutes les 15 s) qui publie `presence.nombres` sur le canal quand les nombres changent.
    `disponible: false` si le hub ne répond pas.
  - **Joueurs d'une étape, jamais soi-même** (#703) : « 1 joueur en ligne » sur la fiche ou la scène d'un jeu veut dire quelqu'un
    d'autre. `GET /api/portail/presence?lancements=` retire de `etapes` les pages du demandeur : celles de son compte ou de son
    invité (Bearer facultatif), et celles des jeux ouverts par ce navigateur, même sans joueur (`lancements` : leurs repères,
    20 au plus, gardés 12 h dans le navigateur par `noterOuvert()` de `assets/portail/retour.js`). Le retrait se fait sur la
    présence en cache : la fiche est juste dès le premier affichage au retour du jeu. Les nombres publiés sur le canal sont les
    mêmes pour tous et comptent tout le monde : quand ceux des étapes changent, la librairie relit donc les siens (attente au
    hasard de 1,5 s au plus ; page cachée : à son retour). Aucun repère ni identifiant n'est publié.
  - **Se montrer aux autres** : `Visiteur.montrerAuxAutres` (« Me montrer aux autres visiteurs »), **décochée par
    défaut**, compte seulement (un invité : 400 `VALIDATION`) ; `GET|PATCH /api/visiteur/moi/profil` (`montrerAuxAutres`),
    dans l'export (`profil`), remise à `false` à la suppression du compte.
  - **Qui est là** : `GET /api/portail/presence/visibles?exposition=&interactif=&q=` (Bearer d'un **compte** obligatoire : un invité,
    qui ne peut pas se montrer, reçoit 401 `NON_IDENTIFIE` et ne voit que les nombres ; 30/min par visiteur) →
    `{ disponible, total, joueurs: [{ cle, pseudo, avatar, avatarReglages, expositions, interactifs, etapes, enPartie, partie }] }` :
    comptes présents qui ont coché la case, sans le demandeur, triés par pseudo, 50 au plus (`q` : début d'un mot du
    pseudo, pour l'autocomplétion) ; `enPartie` : joueur d'une partie commencée active depuis moins d'une heure
    (`partie` : son interactif). Jamais le nom, l'e-mail ni l'identifiant du visiteur. La borne n'appelle pas cette liste
    (nombres seulement). `cle` : désigne le joueur pour une invitation nominative (#426), propre au demandeur.
  - **Parties ouvertes** (#498, #401 1/7 : socle ; pages du portail : #500) : `GET /api/portail/parties-ouvertes?exposition=&interactif=`
    (contrôleur `Api\PartiesOuvertesController`, service `App\Partie\PartiesOuvertes`) → `{ total, parties: [{ id,
    interactif, etape, exposition, jeu, titre, rendezVous, hote: { pseudo, avatar, avatarReglages }, joueurs, max, depuis, lien }] }` : parties en lobby que
    leur hôte a ouvertes (voir `interactifs.md`), les plus récentes d'abord, 50 au plus, sans celles où le demandeur joue
    déjà. Cercle (décision du 17/12) : **comptes qui se montrent aux autres** seulement ; un compte caché reçoit 403
    `PROFIL_CACHE` avec `total` et `parEtape` (les nombres), un invité ou un visiteur sans jeton 401 `NON_IDENTIFIE` ; 30/min par visiteur
    (limiteur `parties_ouvertes`, 429 `TROP_DE_REQUETES`). Jamais le code de la partie, le nom du groupe ni l'identifiant
    d'un visiteur ; `id` sert à rejoindre (`POST /api/session/ouverte/{id}/join`), `lien` = adresse de l'étape du
    lancement avec `?nvouverte=<id>` (null pour une partie lancée hors d'une étape : elle reste listée, pour « Rejouer
    avec d'autres ») ; la présentation du jeu
    (`portail--presentation`) montre alors « Rejoindre la partie » et transmet ce paramètre au jeu. `titre` = nom de l'étape où se
    joue la partie (#499). `rendezVous` (#501) = `{ titre, heure }` (ISO 8601) pour la partie d'un rendez-vous programmé, sinon
    null ; tant que personne n'y est entré, `hote` est null et `joueurs` vaut 0. Temps réel : `partie.ouverte` / `partie.fermee` `{ interactif, exposition }` sur `/navinum/presence`.
  - **Parties ouvertes sur le chemin** (#500). Trois affichages, tenus à jour en direct, puis chaque minute :
    - **Greffe sur une scène**, pour un compte qui se montre aux autres : à l'accueil sur la scène de l'exposition, sur la page
      d'une exposition sur celle du jeu (son étape : le même interactif peut être placé dans plusieurs). L'avatar de l'hôte et une
      place vide « + » sur le bord, puis, sous le texte, « Tom attend un 2e joueur », le jeu (à l'accueil) et « Rejoindre »
      (gabarit `_partie.html.twig`, un vrai bouton ; le « + » et l'avatar se touchent aussi). Il lance l'étape de la partie avec
      `?nvouverte=<id>`. Plusieurs parties sur la même scène : leur nombre et « Choisir », qui ouvre une fenêtre
      (`_parties_choix.html.twig` : qui attend, jeu, places, depuis quand). La plus récente donne l'avatar.
    - **Nombre**, pour tous, en bas de l'écran (`_chemin_bas.html.twig`) : « 3 parties à rejoindre ». Touché : toutes les parties de
      la page dans la même fenêtre ; pour un **compte caché** ou un **invité**, l'invitation `_parties_invitation.html.twig`
      (« Me montrer aux autres », enregistré dans le profil, ou « Créer un compte »).
    - **Présentation d'un jeu** : ses parties et « Rejoindre » ; compte caché ou invité : « 3 parties attendent des joueurs : en
      rejoindre une ? », qui ouvre l'invitation. Rien si la page a été ouverte par le lien d'une partie (`?nvouverte=`, #499).

    **Sur place** (écran partagé du musée, borne) : le nombre seul, sans bouton ni invitation : sur la page d'une exposition
    d'après son mode, à l'accueil d'après celui du portail (#504, #313, ci-dessous). L'accueil d'un portail en ligne montre
    aussi le nombre seul quand toutes les parties sont dans des expositions sur place (`nombreOuvrable()`). Une partie
    greffée sur sa scène garde « Rejoindre » dans les deux modes : seul un compte qui se montre la voit.

    Seulement les parties dont l'étape est sur la page et peut être lancée. `PageChemin.suivreParties(filtre)` suit
    `api.multijoueur.ouvertes` ; `montrerParties()` remplit la page, sans le chemin dessiné aussi. Le nombre vient de `parEtape`,
    limité aux étapes de la page : un invité le reçoit pour tout le musée. Textes et tri dans `assets/portail/parties.js`.
  - **Rendez-vous programmés sur le chemin** (#501), pour tous les visiteurs, connectés ou non. Le prochain rendez-vous est greffé
    sur la scène de son exposition (accueil) ou de son jeu (page d'une exposition), jamais posé seul : une horloge arrêtée sur son
    heure, à plat sur le bord, et, sous la ligne pointillée, « À 15 h, tous en équipe » puis le compte à rebours
    (gabarit `_rendez_vous.html.twig`, rien à toucher). « Demain à 15 h », « Samedi à 15 h » dans la semaine, sinon « Le 12 janvier
    à 15 h ».
    - **Données** : `App\Portail\RendezVousAVenir::liste()`, écrites dans la page (valeur Stimulus `rendezVous` de `PageChemin`) :
      les deux prochaines dates de chaque rendez-vous actif, dont le jeu se lance et se joue à plusieurs. Un changement dans
      l'admin se voit au prochain chargement de la page.
    - **Compte à rebours** : à partir de 24 h avant, si l'admin l'a coché ; à la seconde la dernière heure (à la minute si
      l'appareil demande un mouvement réduit). Heure du serveur (`api.horloge`), jours et heures du musée (Europe/Paris) quel que
      soit le réglage de l'appareil. Textes et calculs : `assets/portail/rendez_vous.js`.
    - **Partie ouverte** (10 min avant par défaut) : pour un compte qui se montre, elle prend la place de l'annonce, avec le même
      texte, l'horloge à la place de l'hôte et « Rejoindre ». Dès qu'un joueur est arrivé : « Tom attend un 2e joueur » et
      « rendez-vous à 15 h ». Les autres visiteurs gardent l'annonce, et le nombre de parties en bas de l'écran.
    - **Fin de l'annonce** : l'heure passée, ou plus tôt si la partie n'attend plus personne (complète, déjà lancée) ; le rendez-vous
      suivant prend la place. Une partie d'un visiteur sur la même scène passe avant l'annonce.
    - Tests : `tests/Portail/rendez_vous.test.mjs`, `tests/Functional/RendezVousTest.php`.
  - **Mode et textes de présence (#504, #313)** : « en ligne » (chacun sur son appareil) ou « sur place » (écrans du musée,
    bornes), `ReglagesPortail::EN_LIGNE` et `SUR_PLACE` partout.
    - **Chaque exposition a le sien** (`Exposition::mode`, réglé dans sa fiche) : il vaut pour sa page et la présentation de ses
      jeux. À l'accueil, chaque scène suit son exposition (`data-mode`) ; dans « En ce moment », le filtre d'une exposition aussi.
    - **Celui du portail** (Admin › Réglages › Portail, `admin.md` ; en ligne au départ ; entité `ReglagesPortail`, une ligne ;
      service `App\Portail\Reglages`) vaut pour les pages communes : accueil, « En ce moment » pour tout le musée, profil,
      confidentialité. Il est aussi proposé pour une nouvelle exposition, et donné à celle qu'on enregistre sans mode par l'API ou
      un jeu de données (`App\Portail\ModeDesExpositions`). Le changer ne change pas les expositions existantes.
    - **Phrases** : « 12 joueurs en ligne » ou « 12 joueurs ici » selon le mode, les mêmes pour le musée, une exposition et un
      jeu. Le musée peut écrire les siennes, communes aux deux modes, au singulier (0 et 1) et au pluriel, par lieu, avec `{n}`. Aucune n'est écrite dans un
      gabarit ou un script (vérifié par `tests/Portail/presence.test.mjs`).
    - **Aux pages** : fonction Twig `reglages_portail(mode)` (mode de l'exposition de la page ; sans lui, celui du portail) →
      `{ mode, presence: { en_ligne|sur_place: { musee|exposition|interactif: { un, plusieurs } } } }`, posée en JSON dans
      `data-reglages` de `<body>` (deux gabarits de base) ; `reglages` et `textesPresence(mode)` de `assets/portail/navinum.js`,
      puis `phrasePresence()` et `resumePresence()` de `assets/portail/presence.js`. En Twig, dans le mode du portail :
      `phrase_presence('exposition', 12)`.
    - **Ce que change le mode** : les phrases, la section « En ce moment » de la confidentialité (« qui est au musée » ou « en
      ligne »), le nombre de parties à rejoindre, sans bouton sur place, et, pour celui d'une exposition, le mode borne de ses
      jeux (`visiteurs.md`, « Borne partagée »). Il **ne ferme pas la session** du visiteur sur un écran
      partagé et n'affiche pas de veille : #583.
    - Réglés, avec l'ordre et les réglages des expositions, dans la page du portail de l'admin, qui les montre avant de les mettre en ligne (`admin.md`, « Page du portail »).
    - Un changement se voit au prochain chargement de la page. Tests : `ReglagesPortailTest`, `ModeExpositionTest`,
      `tests/Portail/parties.test.mjs`.
  - **Pages du portail** (partie 2, maquette validée le 12/12) : contrôleur Stimulus `portail--presence` sur le
    `<body>` de toutes les pages (valeurs `exposition` : celle de la page ; `visibles` : la page lit aussi qui se
    montre, bloc Twig `presence_visibles`). Il remplit ses cibles `nombre` (`data-lieu="musee|exposition:<id>|etape:<id>"`,
    enfants `[data-n]`, le nombre seul, et `[data-phrase]`, « 12 joueurs ici »), cachées quand personne n'est là ou que
    `disponible` est faux) et partage l'état (`etatPresence()`, événement `portail:presence`, `assets/portail/navinum.js`) ;
    chaque relecture de la librairie (retour sur la page, chaque minute) le met à jour, et donc la présentation d'un jeu
    (`portail--presentation`), la page « En ce moment » et, pour un compte, les avatars (relus au plus toutes les 15 s).
    - **Accueil** (#600) : nombre de visiteurs du musée, lien vers `/en-ce-moment`, nombre dans chaque exposition à côté
      de son nombre de jeux, et visiteurs dessinés autour des scènes (`portail--accueil`).
    - **Exposition** (#601) : visiteurs de l'exposition, les autres joueurs de chaque étape (#703 ; en nombre, et dessinés autour des scènes).
      **Présentation d'un jeu** : « N joueurs en ligne » ou le texte du musée (avatars et « Jade et Malo, et 1 autre qui ne se montre pas » pour un
      compte ; « Personne n'y joue en ce moment… » sinon). Nombre, avatars et pseudos sont ceux de l'étape (#703).
    - **Page `/en-ce-moment`** (`portail_en_ce_moment`, contrôleur `portail--en-ce-moment`) : résumé (« 27 joueurs en
      ligne. 7 se montrent aux autres… »), filtre par exposition (une ligne qui défile de côté), ligne « Toi » avec
      « Modifier », une ligne par visiteur qui se montre (exposition, jeu de sa partie, « En partie » ou « Disponible »).
      Liste relue au plus toutes les 15 s, aux changements des nombres. Sans compte : les nombres et l'invitation.
    - **Profil** : rubrique « Être vu des autres visiteurs » (`#etre-vu`, comptes seulement), interrupteur enregistré
      dès qu'on le bascule (hors du formulaire), explication et aperçu de ce que voient les autres.
    - **Confidentialité** : section fixe `#en-ce-moment` publiée par Navinum sous le texte du musée
      (`page_legale.html.twig`) : nombres, choix de se montrer, rien gardé, base légale (consentement ; intérêt
      légitime pour les nombres), moins de 15 ans, export et suppression.
- **Crédits (#447)** : page `/credits` (`CreditsController`, service `App\Portail\Credits`), titre, auteur, source, licence et
  modifications des œuvres montrées aux visiteurs. Une section par interactif (`#interactif-<id>`), puis « Expositions et
  parcours ». Lien « Crédits » en pied de toutes les pages, et dans les jeux (panneau du profil des coins
  Navinum, #614 : nouvel onglet, à la section du jeu ; masqué en `modeBorne`).
  - **Deux sources pour les œuvres** : la médiathèque (auteur, source, licence de chaque image) et la clé `credits`
    du manifeste d'un interactif (`Interactif.credits`, remplacée à chaque import) pour ce qui est livré dans son dossier.
    Pour la même œuvre (même source) dans un jeu, le manifeste l'emporte ; ce qu'un jeu cite n'est pas répété à la fin.
  - **Navinum lui-même** (logo, avatars ; #614) : `public/theme/credits.json`, même format que la clé `credits`. Vide pour
    l'instant (décision du porteur, 24/12) : rien n'est affiché. Y ajouter une entrée crée une section « Navinum » à la fin de la
    page, sans changer le code. Le fichier est vérifié par `tests/Unit/Portail/CreditsTest.php`.
  - **Ce qui y figure** : images du catalogue (expositions en cours ou à venir, parcours, étapes, tout nouveau champ
    image compris), des médailles et des configurations d'étapes. Une image de la médiathèque sans auteur, source ni
    licence n'y est pas : la compléter dans Admin › Médiathèque.
  - **Jamais les images secrètes** d'une configuration (leur titre serait un indice) : le jeu les crédite lui-même quand il
    les montre.
  - `App\Portail\Licences` donne l'adresse du texte d'une licence connue ; sinon le nom est affiché sans lien.
- **Plein écran** (#197) : bouton `.portail-plein-ecran` dans l'en-tête (contrôleur Stimulus `portail--plein-ecran`, `api.pleinEcran` de la librairie), affiché seulement
  si l'appareil le permet (pas sur iPhone) ; page debout : dans le menu du profil (#704) ; le même bouton existe dans l'en-tête des jeux.
- **Écran du musée (#128)** : un écran enregistré dans l'admin (`admin.md`, « Postes ») est reconnu par son cookie `navinum_poste`
  (`HttpOnly`, `Secure`, `SameSite=Lax`, sans domaine : jamais envoyé au sous-domaine des interactifs), et par rien d'autre.
  - **Lire le poste** : `App\Service\PosteCourant::pour($request)`, ou `poste_courant()` dans un gabarit ; null sur un écran
    ordinaire, un cookie inconnu ou un poste révoqué, sans erreur. **Jamais** un paramètre d'adresse ni un en-tête.
  - **`/poste/enregistrer/{code}`** : ouvrir le lien ne l'utilise pas (un aperçu de lien le consommerait) ; la page envoie
    d'elle-même son formulaire, ou par un bouton sans script. Lien expiré, déjà utilisé, remplacé ou inconnu : même page, 410.
  - **`/poste`** : renvoie à la destination du poste, et prolonge son cookie (400 jours). Destination « étape » avec un joueur en
    place : lance le jeu, sans repasser par sa présentation. Étape retirée : la page de l'exposition ;
    exposition terminée, ou écran ordinaire : l'accueil. Exposition en préparation : une page sans son nom (#818). Exposition sans jeu (#775) : une page « Les jeux de cette exposition
    arrivent bientôt » ; toutes les minutes, si personne ne se sert de l'écran, `portail--attente` redemande `/poste`, qui ouvre la
    destination dès le premier jeu.
  - **Mode** : les pages communes (accueil, profil…) prennent, sur un poste, le mode de son exposition ; la page d'une exposition
    garde le sien (#313). Un jeu lancé sans dire l'exposition l'est dans celle du poste.
  - **Présence** : le dernier contact est écrit après la réponse, à chaque requête du poste, au plus une fois par minute
    (`PosteCourant::noterContact()`), sans compter `/admin`. `portail--poste` appelle `POST /api/portail/poste/contact` toutes les
    5 minutes, sur un poste seulement.
  - **Joueur en place** (#5) : la session est tenue par le serveur, `POST /api/poste/session` dit qui joue. Une connexion faite
    depuis l'écran (badge, invité, e-mail) ferme celle du joueur précédent, et sa réponse n'a pas `appareil`. Règles : `visiteurs.md`,
    « Connexion par badge sur un écran du musée ».
  - **Pages sur un poste** (`data-poste` sur `<body>`, `SUR_POSTE` de `assets/portail/navinum.js`) : le joueur est lu au serveur avant
    les contrôleurs (`await api.poste.demarrer()`), et rien de lui n'est écrit dans le navigateur ; `sessionStorage` ne garde que
    le jeu lancé, sans son jeton (au retour, les gains de la partie ne sont donc pas animés), et se vide à chaque changement. Pages
    en `no-store` (`PosteCourant::nePasGarder()`) et rechargées si le navigateur les ressort : « Retour » ne ramène pas le joueur.
  - **`portail--poste`** réagit à `api.poste` : pseudo et « Terminer » toujours visibles (aussi dans la présentation d'un jeu), badge lu,
    refusé (avec « Jouer sans badge » si l'écran est libre, simple message sinon), hors ligne, fin. Nouveau joueur ou fin :
    `location.replace('/poste')`. Une page qui a mieux à ouvrir le dit dans `suites` (`assets/portail/poste.js`) : `/connexion`
    ouverte par un jeu y ramène. Fenêtres : `_poste.html.twig`.
  - **`portail--pseudo`** : « Choisis ton pseudo » au clavier de l'écran (AZERTY, accents, 64 px ; 44 px sur un téléphone couché),
    calculs dans `assets/portail/clavier.js`. La zone n'est pas un champ : un badge n'y écrit rien. Premier passage : 2 minutes.
    L'ouvrir : `demanderPseudo({ valider, abandonner, delai })`.
  - **Connexion** (`_connexion.html.twig`) : badge, « Jouer sans badge », compte par e-mail (qui sert à activer son badge). Pas de
    fournisseur (Google…) : il garderait sa propre session dans ce navigateur. L'e-mail et le mot de passe demandent un clavier.
  - **« Mon profil » d'une session par badge** (`joueur.portee === 'jeu'`) : progression et médailles, sans le panneau du compte.
  - **Jeux** : le lancement garde le poste (`LaunchToken.poste`), donné au jeu dans `ctx.poste` (`contrat-lancement.md`).
