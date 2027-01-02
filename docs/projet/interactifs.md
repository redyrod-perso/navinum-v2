# Interactifs

> Thème, règles d'accès à Navinum, quiz multijoueur, interactifs configurables, interactifs IA. Index et règles communes : `CLAUDE.md`. À tenir à jour avec le code.

- **Thème graphique « Exploration » (#82)** : `public/theme/navinum.css` (bleu nuit, sable, corail, turquoise ;
  variante claire `data-nv-theme="sable"`), logo `public/theme/logo.svg`, guide de style `/theme/index.html`.
  Toujours passer par les variables `--nv-*` et les composants `nv-*` (jamais de couleur en dur : marque blanche à
  venir ; dans la feuille elle-même, une couleur n'apparaît que dans la définition d'une variable `--nv-*`, vérifié
  par `tests/Unit/Kit/ThemeSansCouleurEnDurTest.php`, #220) ; aucune ressource en ligne (réseau local) ; `prefers-reduced-motion` respecté. Interactifs :
  `await api.theme.appliquer()`. L'admin garde Bootstrap.

- **Navinum API Client** : la librairie `@navinum/api` est le **seul point d'accès d'un interactif à Navinum**
  (API REST, temps réel Mercure, identification, lancement, manifeste). C'est une librairie indépendante, partagée
  avec les développeurs tiers, sur le même modèle que le futur module d'authentification.
  **Interdit dans un interactif** : `fetch`, `EventSource`, `XMLHttpRequest`, `WebSocket`, `navigator.sendBeacon`,
  `localStorage`/`sessionStorage`, `indexedDB`, `document.cookie`, `importScripts` directs. Vérifié par
  `bin/check-interactifs.sh` (CI, sources et builds ; seul le fichier `vendor-<moteur>-*.js` d'un moteur de jeu connu
  est ignoré, voir `kit-developpeur.md`) ; un besoin manquant → l'ajouter à la librairie (avec tests).
- React: Functional components avec hooks (useState, useEffect)
- Naming: camelCase pour variables/fonctions, PascalCase pour composants
- Async/await pour les appels asynchrones
- Try/catch pour la gestion d'erreurs avec types spécifiques

**Exemple d'utilisation de l'API:**
```javascript
// ✅ BON - Utiliser la librairie
const api = new NavinumAPI({ debug: true });
const partie = api.multijoueur.partie(); await partie.rejoindre('Classe 4B', 'Alice');

// ❌ MAUVAIS - Appel fetch direct
const res = await fetch('/api/session/create', { ... });
```

## Interactifs

### Quiz Multi-joueur

**Emplacement:** `public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/` (hébergé par Navinum)

**Technologies:** React 18 + Navinum API Client

**Fonctionnalités:** (logique dans les modules de la librairie — `api.multijoueur`, `api.auth`, `api.gamification` ;
`interactifs/quiz/src/App.jsx` ne contient que l'affichage et les questions : c'est l'exemple de référence pour un
nouvel interactif). **Construit avec Vite depuis #18** : sources dans `interactifs/quiz/` (`npm ci && npm run build`),
build commité dans `public/interactifs/01a1ff1a-…/` (ne pas modifier à la main), manifeste source
`interactifs/quiz/public/navinum.json` (copié par le build), React 18.3.1 épinglé et embarqué. **Depuis #234
(manifeste 1.3.0)** : logique pure dans `src/logique/` testée par `npm test` (CI), thème Navinum (`body.nv`, `--nv-*`,
aucune couleur en dur, `prefers-reduced-motion`), accessibilité (focus, annonces `aria-live`, réponses au clavier 1–4
ou A–D, verdict écrit). **Design « Cartel de musée » (#234, partie 2, manifeste 1.4.0)** : la question est le cartel
d'une œuvre (papier, typographie à empattements du système ; champs facultatifs `oeuvre`, `legende`, `lieu`, `image`
de chaque question), les réponses de grandes étiquettes, minuteur circulaire, anecdote « Le savais-tu ? » après la
réponse (champ **secret** `anecdote`, révélé avec le verdict), podium de fin (le premier au centre) ; paysage : cartel
à gauche, réponses à droite. Détails et tailles : `interactifs/quiz/README.md`. **Ergonomie téléphone (1.6.0, #427,
partie 3/4, maquette validée du 12/12)** : score façon arcade sous l'en-tête commun (score, question, rang à
plusieurs), temps en barre fine sous le score (à la place de l'anneau), et **places réservées** : le cartel prend la
place restante (une ligne pour le surtitre, l'œuvre et la légende, l'énoncé coupé à 3 lignes), quatre réponses de
hauteur fixe (2 lignes au plus ; 3 en 2 × 2 en paysage, l'une sous l'autre sous 700 px), une zone de retour toujours là
(« Touche une réponse » et « Quitter », puis le verdict et l'attente de la question suivante) ; l'anecdote prend la case
de l'image (mêmes dimensions) ou la place libre sous l'énoncé : après la réponse, seules les couleurs changent.
Longueurs limitées par le schéma : énoncé 150 caractères, réponse 60.
- Lobby multi-joueurs en temps réel (Mercure)
- Sélection de thème
- **En-tête commun** (#704, `api.bandeau.afficher({ entete: true })`, à la place des deux coins de #427), dans tous les jeux et comme sur le
  portail : accueil, retour, nom de l'étape (`etape.titre` du lancement), XP, avatar ou « Se connecter ». Le retour va à l'écran d'avant : jeu →
  choix du niveau (WorldTrip, seul) → page du jeu → exposition ; pendant une partie, accueil et retour demandent un appui maintenu. Un jeu
  construit avec une librairie plus ancienne garde ses deux coins. Avatar (panneau du profil : XP, médailles, notifications du groupe ; « Mon profil » ouvre une popin au-dessus
  du jeu, #542 ; « Crédits » ouvre la page des crédits du portail dans un nouvel onglet, #614) ; le score est affiché par le jeu (façon
  arcade, `api.arcade`) ; réglage `bandeau` (booléen, vrai par défaut) dans le manifeste du quiz et des 7 différences pour le
  désactiver. Le quiz (#234) et les 7 différences activent le thème sur `<body class="nv">`.
  Sans joueur ou invité, le panneau du profil propose de se connecter ou de créer un compte (#677, voir le kit), jamais en mode borne.
  Bouton **« Ce n'est pas moi »** (joueur connecté) : quitte la partie, déconnecte le joueur et recharge l'interactif
  (borne : pseudo à saisir ; sinon connexion du portail) ; gardé en mode borne (décision du porteur, 29/11). Sur un écran enregistré du
  musée (#5), **« Terminer »** le remplace, toujours visible en haut à gauche.
- Les thèmes livrés avec le quiz sont des **exemples** (bonnes réponses publiques dans le manifeste) : la description
  du champ `themes`, affichée dans l'éditeur de configuration de l'admin, invite à les remplacer.
- Questions à choix multiples, **vérifiées par le serveur** (#149) : `correcte` est un champ secret du manifeste
  (comparateur `egalite`), jamais envoyé au navigateur ; les questions du thème sont l'**épreuve** de la partie
  (`x-navinum.epreuve` : `partage: false`, `essais: 1`, `nombre: /nbQuestions`, `revele: [correcte, anecdote]`, #234 ;
  `anecdote` est un secret sans comparateur, comme l'explication des Archives oubliées) : le quiz démarre
  avec `{ epreuve: '/themes/<rang>/questions' }` et répond par `partie.verifier(réponse, { element: rang })` ; score,
  fin et gagnant sont tenus par le serveur (plus de `/score`). En mode
  autonome, le quiz désigne son interactif (id du manifeste). Les questions par défaut du manifeste restent lisibles
  dans `navinum.json` (public) : ce sont des exemples ; les vraies questions se règlent dans l'admin.
- **Fini avant les autres** (#609) : le résultat part dès la dernière réponse (`api.gamification.resultat()`), l'écran de fin dit
  « Les autres jouent encore », et les gains (victoire et bonus d'équipe compris) s'affichent à la fin de la partie. Le
  joueur qui part avant les reçoit aussi.
- Scores en temps réel
- Gestion des déconnexions. **Retour après un rechargement** (#505, manifeste 1.6.3) : au démarrage, une fois le
  joueur connu, le quiz appelle `partie.reprendre()` avant les écrans d'entrée en partie ; revenu dans une partie en
  cours, il reprend à la première question sans réponse (`score + erreurs` du joueur, tenus par le serveur : une seule
  réponse par question) avec son score ; toutes répondues, il a fini sa part (`partie.terminer()`). Le **minuteur
  reprend où il en était** (#566, manifeste 1.6.5) : à chaque question montrée, `partie.commencerElement(rang)` ; le
  serveur garde l'heure du premier appel et rend le temps passé. Temps écoulé pendant l'absence : question comptée sans
  réponse. Serveur injoignable : la question a tout son temps à l'écran. Même reprise par « Reprendre » (écrans communs, après
  plus de 15 s d'absence) : le quiz lit `etat.reprise`. Pas de second événement `quiz.started`. Mode borne : pas de retour.
- **Temps par question, une seule règle** (#586, manifeste 1.7.0) : `tempsParQuestion` et `toleranceReponse` (3 s par
  défaut, 0 à 10) sont la `limite` de l'épreuve ; le minuteur suit `etat.epreuve.limite`, lu sur l'horloge (une page
  mise en veille retrouve le vrai temps restant). Réponse arrivée trop tard : même écran que « Temps écoulé », avec la
  bonne réponse et l'anecdote. Réseau coupé au moment de répondre : la réponse est renvoyée jusqu'à son retour, la
  question n'est pas sautée.

**Routes API utilisées** (toutes avec le **jeton visiteur** du joueur, `Authorization: Bearer`, #58 : le joueur est
ce visiteur, `playerName` n'est que son libellé, unique dans le groupe → 409 `NOM_DEJA_PRIS` ; sans jeton 401
`NON_IDENTIFIE` ; l'état n'est lu que par les joueurs, 403 `NON_AUTORISE`, et ne contient jamais l'identifiant des
visiteurs ; `SessionScoreVerifier` reprend le score du visiteur crédité par l'événement, pas du nom annoncé) :
- `POST /api/session/create` - Créer session
- `POST /api/session/{id}/join` - Rejoindre
- `POST /api/session/{id}/start` - Démarrer
- `GET /api/session/{id}` - État session (lecture initiale)
- `POST /api/session/{id}/score` - Mettre à jour score (refusé si non plausible : hors partie, +1 au plus par appel → `SCORE_REFUSE`)
- `POST /api/session/{id}/leave` - Quitter (aussi à la fermeture de la page : `api.sessions.quitterEnPartant()`, avec
  `revenir: true` : le joueur d'une partie en cours garde sa place, voir « Retour dans une partie » ci-dessous)
- `POST /api/session/code/{code}/join` - Rejoindre par le code d'invitation (#105 ; 404 `SESSION_INTROUVABLE` si
  inconnu, 429 `TROP_DE_TENTATIVES` au-delà de 60 essais par minute et par adresse, limiteur `code_groupe`, ou après
  trop de codes inconnus, même avec le bon code : voir « Création de groupe »)
- `POST /api/session/{id}/reglages` - Hôte, lobby : `{ nom?, options? }` (nom d'un groupe privé, options libres ≤ 4 000
  caractères publiées dans `session.options`) ; niveau de difficulté `{ difficulte?, figer? }` (#571), aussi après le
  départ tant qu'il n'est pas figé (voir « Niveaux de difficulté au choix »)
- `POST /api/session/{id}/exclure` - Hôte, lobby : `{ joueur }` ; le visiteur exclu ne revient plus (403 `EXCLU`), son
  nom est publié dans `session.exclusions`
- `POST /api/session/{id}/signal` - Signal éphémère d'un joueur (#255) : `{ type, donnees }` → 202, publié
  `partie.signal` ; rien en base (voir « Signaux éphémères » ci-dessous)
- `GET`/`PUT /api/session/{id}/etat` - État partagé de la partie (#256) : `{ etat, version }`, 16 Ko, version
  obligatoire (409 `CONFLIT` si elle a changé), publié `partie.etat-partage` (voir « Dépendances et état partagé »)
- `GET /api/session/{id}/part`, `POST /api/session/{id}/partager` - Informations réparties (#257) : part du seul
  joueur qui la demande, partage d'un élément de sa part (voir « Informations réparties »)
- `POST /api/session/{id}/verifier` sur un élément conjoint (#258) : rend `attente`, publie `epreuve.attente` (voir
  « Éléments conjoints »)
- `POST /api/session/{id}/passer` - Épreuve avec `passer` (#345) : `{ elements: [rangs] }`, éléments réglés sans point
  (voir « Tirage par lots et éléments passés »)
- `POST /api/session/{id}/commencer` - Début d'un élément pour un joueur (#566) : `{ element }` → `{ debut, ecoule }`,
  gardé au premier appel (sauf activité, ci-dessous ; `players[].debuts`, `Deroulement::commencer()`, retiré de l'état publié), effacé à l'épreuve
  suivante. Avec `limite` (#586, `App\Partie\Epreuve\Limite`), `verifier` compte le temps depuis ce début :
  `TEMPS_ECOULE` au-delà de la durée et de la tolérance, élément réglé sans point ; règle figée au démarrage
- **Activité** (#850, `x-navinum.epreuve.activite: { champ, valeur, dureeMin }`, `App\Partie\Epreuve\Activite`) : élément que le joueur réussit
  en jouant dans son navigateur, sans réponse à trouver. `commencer` note chaque essai ; `verifier` avec `reponse: true` n'est accepté qu'à son
  tour, après un début et au bout de `dureeMin` secondes ; `passer` est toujours permis. Le serveur ne voit pas la partie jouée : récompense
  fixe, jamais de classement. Tests : `PartieActiviteTest`
- `POST /api/session/{id}/reset`, `POST /api/sessions/clear` - maintenance, **réservées à `ROLE_ADMIN`**

**Création de groupe (#105).** Chaque groupe a un **code** de 4 caractères (#426 ; sans I, O, 0, 1 ;
`App\Partie\Invitation`, colonne unique `partie.code`, tiré jusqu'à en trouver un libre ; saisie limitée à 60 essais par
minute et par adresse, `limiter.code_groupe` ; les codes inconnus sont comptés par visiteur, par adresse et en tout,
`App\Partie\TentativesCode` et limiteurs `code_groupe_echecs_*` (#496) : au-delà, l'entrée par code est refusée un
moment, même avec le bon code ; une adresse IPv6 compte pour son préfixe /64) et un **nom** affiché (`session.nom`, généré s'il n'est pas donné : « Les Castors
curieux »). Un groupe **public** (défaut de `create`) est rejoint par son nom (qui est son identifiant) ou son code. Un
groupe **privé** (`create` avec `prive: true`) n'est rejoint que par son code : son identifiant est `#<code>`, son nom
n'est qu'un libellé que l'hôte peut changer.
L'hôte est le leader : il règle le groupe, exclut un joueur (dans le lobby), démarre. Pour un jeu en ligne (public
mineur), pas de recherche de joueurs inconnus : l'hôte crée un groupe privé et partage le code ou le lien
(`partie.lienInvitation()`, `?nvgroupe=<code>`). Nettoyage : un groupe vide est supprimé au dernier départ ; un lobby
sans activité depuis une heure (`LOBBY_ABANDON`) est rouvert pour le joueur qui arrive, qui en devient l'hôte.
Limite connue : un joueur exclu garde jusqu'à son expiration (4 h) le jeton d'abonnement déjà reçu, mais ne peut ni
le renouveler, ni lire l'état, ni revenir.
Aucune liste ni annonce des groupes (#476) : on entre dans un groupe par son code, son lien ou le nom d'un groupe
public, seulement par l'API des parties. Le catalogue historique `/api/rfid_groupes` est réservé à l'admin.

Nombre de joueurs **imposé par le serveur** (`App\Partie\Places`, #426) : l'interactif déclare à la racine de son
`configSchema` `"x-navinum": { "joueurs": { "min": 2, "max": 6, "seul": true } }` (tout facultatif). `create`/`join`
reçoivent `launchToken` (jeton `?nv=`) : la session garde `maxPlayers` = `max` déclaré, réduit par `joueursMax` de la
configuration du lancement (sans déclaration : `joueursMax`, sinon 8 ; 50 au plus) ; au-delà, 409 `GROUPE_COMPLET`. Elle
garde aussi `minPlayers` (`min`, 1 par défaut) et `seul` : `start` sous le minimum → 409 `JOUEURS_INSUFFISANTS`, sauf
pour une partie d'un seul joueur quand `seul` est déclaré.

**Entrée en partie commune (#426).** Les écrans d'entrée (créer, rejoindre par le code ou le lien, salles d'attente du
créateur et d'un invité, lancer) sont fournis par la librairie : `api.multijoueur.entree(partie, options)`
(`modules/multijoueur/Entree.js` pour la logique, `VueEntree.js` pour le rendu, composant `nv-entree` du thème). Seul le
créateur partage (Web Share API, sinon copie du lien ; aucun champ qui affiche le lien). Mode d'emploi :
`docs/projet/kit-developpeur.md`. Jeux passés aux écrans communs (#426, partie 2) : Quiz 1.5.0, 7 différences 1.5.0,
Dévoilement 1.12.0, Archives oubliées 0.13.0, malle à ranger 0.8.0 (plus de liste de groupes ni de salle d'attente
propre au jeu) ; WorldTrip 0.9.0 (#406 : « Jouer seul » y garde le voyage solo ; à plusieurs, une partie de voyage dont chaque mission est une épreuve partagée enchaînée, #467). Ce que le jeu règle lui-même : le choix
de la scène (7 différences) ou du thème (Quiz) dans un panneau ouvert par « Lancer la partie », le niveau de départ
(Dévoilement), « Jouer seul » (bot ajouté par le serveur, ou entraînement des Archives).

**QR code du lien d'invitation (#649).** `GET /api/session/{id}/invitation-qr` → `{ lien, image }` (SVG en `data:`), réservé au
créateur, dans le lobby ; 20 par minute et par visiteur. Jamais un générateur libre : le serveur construit le lien
(`EtapePartie::lienInvitation()`) à partir de la partie enregistrée (adresse de l'interactif et `?nvgroupe=<code>`) et n'accepte
aucune adresse. Partie injouable depuis un autre appareil (borne, exposition terminée, interactif sans adresse) : 409
`ETAPE_INACCESSIBLE`, plutôt qu'un QR code qui mènerait à un refus. Autres refus : `NON_IDENTIFIE`, `NON_AUTORISE`, `NON_LEADER`,
`SESSION_INTROUVABLE`, `PARTIE_DEMARREE`, `TROP_DE_REQUETES`.

**Invitations nominatives (#426, partie 3).** Le créateur, dans le lobby, invite des joueurs présents qui se montrent
aux autres : `POST /api/session/{id}/inviter` `{ cles }` (clés de `GET /api/portail/presence/visibles`, propres à
celui qui invite : jamais l'identifiant du visiteur ; 20 au plus ; 30 invitations par minute et par visiteur). Les
invitations sont gardées dans l'état de la partie (`App\Partie\InvitationsNominatives`) : 10 minutes de validité,
une place réservée chacune (`isFull` les compte), annulées au lancement. L'invité les lit par `GET /api/invitations`
(`?interactif=`, avec l'abonnement à son topic Mercure privé : `invitation.recue`, `invitation.annulee`) et répond par
`POST /api/invitations/{id}/accepter` `{ playerName }` (entre comme `join`) ou `/refuser` (60 par minute et par
visiteur). L'état publié ne donne que `invitations: [{ pseudo, expireDans }]`. Erreurs `INVITATION_INTROUVABLE`,
`JOUEUR_INDISPONIBLE`, `NON_LEADER`, `GROUPE_COMPLET`.

**Parties ouvertes (#498, #401 1/7, socle).** L'hôte ouvre sa partie aux autres visiteurs, dans le lobby
(`POST /api/session/{id}/reglages` `{ ouverte: true|false }`) ou dès la création (`create` `{ ouverte: true }`) ; seul un
**compte qui se montre aux autres** le peut, sinon 409 `PROFIL_CACHE`. La partie porte alors `ouverte: { id, depuis }` :
`id`, 24 caractères hexadécimaux tirés au hasard, la désigne dans la liste du portail et pour la rejoindre
(`?nvouverte=<id>`), jamais le code ni le nom du groupe. L'interrupteur repart éteint à chaque nouveau lobby du groupe.
Service `App\Partie\PartiesOuvertes` (générique) : une partie est **listée** si elle est en lobby, ouverte, avec une place
libre (invitations nominatives comprises), active depuis moins de 30 min, son hôte présent et se montrant encore aux
autres (vérifié à la lecture). `POST /api/session/ouverte/{id}/join` `{ playerName }` : entrée sans code, sous verrou,
réservée aux comptes qui se montrent (403 `PROFIL_CACHE`, 401 `NON_IDENTIFIE`) ; partie inconnue ou plus listée : 404
`SESSION_INTROUVABLE` ; remplie entre-temps : 409 `GROUPE_COMPLET`. Le joueur entré ainsi porte `ouverte: true` dans
`players[]`. La partie garde le **lieu de son lancement** (`etape` = ParcoursInteractif, `exposition`, du jeton `?nv=`,
repris d'un lobby à l'autre) pour le lien de la liste. **Temps réel** : à chaque enregistrement, `EnregistrementPartie::enregistrer()` compare
la partie à son dernier état annoncé (drapeau interne `ouverteAnnoncee`, retiré de l'état publié) et publie
`partie.ouverte` ou `partie.fermee` sur le canal du portail `/navinum/presence`, avec `{ interactif, exposition }`
seulement (jamais qui) : ouverture, fermeture, démarrage, partie pleine, place libérée, groupe dispersé (partie
supprimée). Le portail relit alors la liste (`portail.md`, « Parties ouvertes »).
**Rendez-vous programmés (#501)** : une partie ouverte par le serveur à une heure réglée dans l'admin (`admin.md`, entité
`RendezVous`). Tâche planifiée `app:parties:rendez-vous` (`App\Partie\RendezVousProgrammes`, toutes les 30 s) : à l'heure
d'ouverture (10 min avant par défaut), elle crée un groupe privé **sans hôte** (`leader: null`, `players: []`) dans l'étape du
rendez-vous (lancement propre, donc configuration, places et lien de cette étape), ouvert, avec
`rendezVous: { id, titre, heure }` (heure en secondes ; les joueurs ne voient que `titre` et `heure`). Une seule partie par
date (`RendezVousRepository::reserver()`, une requête : deux tâches simultanées n'en créent pas deux).
- **Liste** : listée sans hôte, exception à la règle « hôte présent », pendant toute l'attente (`AttenteRendezVous`).
- **Premier arrivé = hôte**, sous verrou ; les suivants entrent comme dans toute partie ouverte. Entrer reste réservé aux
  comptes qui se montrent.
- **Tous repartis avant le lancement et avant la fin de l'attente** (départ, ou téléphone éteint vu par `Abandons`) : la partie
  redevient sans hôte, avec le même identifiant et le même code, sans les options ni les exclusions d'avant.
- **Personne 15 min après l'heure** : close par `Abandons` (`partie.fermee`). Un joueur présent garde la partie, qui suit
  alors les règles ordinaires. Une partie lancée n'est jamais remplacée.
- **Rendez-vous modifié (heure, jours, jeu), désactivé ou supprimé** pendant l'attente : la partie sans joueur est retirée,
  et rouverte à la nouvelle heure s'il y a lieu. Un nouveau titre ou d'autres places ne valent que pour la partie suivante.
L'état de départ d'un lobby est dans `App\Partie\Lobbies` (API des sessions et rendez-vous), l'annonce sur le canal du
portail dans `EnCeMoment::annoncerPartie()`, qui vide aussi le cache des nombres (clôture des abandons comprise).
Tests : `tests/Functional/RendezVousTest.php`, `tests/Unit/Entity/RendezVousTest.php`.
**Librairie (0.87.0, #499)** : `modules/multijoueur/PartiesOuvertes.js` (liste, droits d'accès, suivi en direct : relecture
regroupée après `partie.ouverte` / `partie.fermee`, 4 s au moins entre deux, puis chaque minute), interrupteur et retrait
d'un joueur dans `Entree`, panneau `Rejouer` / `VueRejouer` (thème : `nv-rejouer`, `nv-entree__ouverte`). « Me montrer aux
autres » coche la case du profil (`montrerAuxAutres`), sur un geste du joueur et sous l'explication. Une borne partagée est
traitée comme un invité.

**Dans les jeux (#503)** : quiz 1.8.0, 7 différences 1.10.0, Dévoilement 1.16.0, Archives oubliées 0.16.0 et malle à ranger
0.12.0 affichent ce panneau à la fin d'une partie **jouée seul** (`NavinumAPI.equipe.joueeSeul()`, bots non comptés), à la
place de leurs boutons de fin ; à plusieurs, l'écran de fin ne change pas. « Rejouer seul » relance tout de suite une partie
seul. En **borne**, l'écran de fin d'avant reste (« Joueur suivant » : le joueur y est déjà déconnecté ; joueur en place sur un écran du
musée, #5 : « Rejouer » et « Terminer », il n'est pas déconnecté). Librairie 0.87.0 :
une entrée refusée laisse le jeu sur son écran de fin, avec le message. WorldTrip : partie 2/2. Scénario de chaque jeu dans
`tests/parties/specs/` (« #503 »).

Les sessions (service `Parties`) sont des lignes de la table `partie` (#96) : état JSON de la partie, clé = hachage
de **interactif + nom du groupe** (#146, `Parties::id()` : un groupe « Classe 4B » du quiz et un des 7 différences
sont deux parties ; tout nom saisi reste une simple clé, 100 caractères max). L'interactif vient du lancement
(`launchToken`), sinon de `interactif` (mode autonome) ; il est retenu dans `session.interactif` et la librairie le
repasse aux appels suivants (`?interactif=`). Sans interactif connu : le nom seul. Chaque action qui modifie une partie
s'exécute sous un **verrou propre à la partie** (`sousVerrou`, verrou consultatif PostgreSQL) : pas de mise à jour
perdue quand plusieurs joueurs marquent en même temps. Parties sans activité depuis 2 jours supprimées.

**Temps réel :** chaque changement de session est publié sur le hub Mercure intégré, canal **privé**
`/navinum/parties/{hachage interactif + nom}` (type `partie.etat`). Le module `Partie` le suit avec le jeton remis par
`create`/`join`, relit l'état à chaque (re)connexion et suit la présence (`etat.presents`). Il n'y a plus de flux SSE
tenu par PHP : aucun thread PHP n'est bloqué pendant une partie. **Présence du portail** (#400) : tout interactif
chargé par `api.configuration.charger()` s'abonne aussi au canal `/navinum/presence` avec son identifiant et son lancement (d'où l'étape, #703), pour les
« joueurs en ce moment » du portail (voir `portail.md`, « En ce moment ») ; option `presence: false`. Les fichiers `public/interactifs/*`, `public/exemples/*`, `public/build/*` et `/config.js` sont servis avec
`Cache-Control: no-cache` (revalidation par ETag) pour que les navigateurs prennent la nouvelle version après un
déploiement ; seuls les fichiers à empreinte du build Vite (`assets/<nom>-<hash>.<ext>`) sont gardés un an
(`immutable`, #451, voir `environnements.md`).

**Configuration (thèmes, questions, temps, joueurs) :** déclarée dans le `navinum.json` du dossier du quiz (`configSchema`,
valeurs `default`), modifiable pour l'interactif (Admin › Listes › Interactifs › Configuration) et par parcours (Parcours →
Interactifs → Configurer). Plus de fichiers `.txt`.

### Interactifs configurables

**Principe :** l'interactif décrit lui-même ses réglages. Aucun formulaire spécifique par interactif dans Navinum.

- `Interactif.variable` = **JSON Schema** (les `default` = config initiale). Outils : `App\Service\ConfigSchema`
  (defaults, merge, validate). **Une seule validation du schéma** (`ConfigSchema::erreursDuSchema`, #226), à l'import
  d'un manifeste comme dans le champ « Configuration (JSON Schema) » de l'admin : un objet JSON Schema (pas une liste,
  pas un simple JSON de valeurs), sans valeur par défaut sur un champ secret, et applicable : `$ref` internes seulement
  (`#/definitions/…`, vérifiées toutes à l'import), drafts 4 à 7 (`$schema`, draft-07 par défaut). **Validation
  complète** des configurations (#19) par `justinrainbow/json-schema` (dépendance de production) : tous les mots-clés
  de validation (`oneOf`, `anyOf`, `allOf`, `not`, `pattern`, `const`, `additionalProperties`, `uniqueItems`…) ; messages
  en français dans `ConfigSchema` (une traduction par mot-clé, message générique « valeur non conforme (règle « … ») »
  sinon ; une seule erreur pour un `oneOf`/`anyOf`, pas celles de chaque forme essayée). Aucune `$ref` externe n'est
  chargée (pas de requête réseau) ; `format` n'est pas vérifié (indication pour le formulaire). Un ancien interactif dont `variable`
  contient un JSON de valeurs reste lu tel quel, mais il faut le convertir en schéma pour réenregistrer sa fiche.
- `Exposition → Parcours → ParcoursInteractif (ordre, config JSON) → Interactif`. Config effective (#97) =
  défauts du schéma ⊕ **configuration de l'interactif** (`Interactif.configuration`, Admin › Listes › Interactifs ›
  Configuration ; jamais écrasée par un import) ⊕ config du parcours. Les deux niveaux réglés dans l'admin
  n'enregistrent que leurs **écarts** (`ConfigSchema::difference`) : un changement du niveau du dessous s'applique aux
  réglages non modifiés.
- Mode autonome (sans `?nv=`) : `GET /api/interactifs/{id}/configuration` (public, comme le contexte de lancement) ;
  côté JS `api.configuration.charger()` choisit la source (lancement, Navinum, à défaut le manifeste).
- Admin : formulaire **généré** depuis le schéma (json-editor), validé aussi côté serveur. Messages (#225) : chaque
  champ est nommé par son `title` et situé (`ConfigSchema::messages()` : « « Rayon de la zone » (Scène 1 ›
  Différence 3) : un nombre entier attendu. ») ; dans le navigateur, les erreurs sont listées en tête du formulaire
  (plus d'`alert()`). Un JSON mal écrit donne sa cause et sa position (`App\Service\JsonLisible` : « ligne 3,
  colonne 1 : … (virgule de trop avant « } » ?) »). `validate()` garde ses chemins techniques (règles de
  gamification, jeux de données en ligne de commande). À l'import d'un manifeste, chaque champ sans `title` est
  signalé (avertissement, l'import se fait) ; ce que le serveur valide vraiment : `kit-developpeur.md`.
- **Image de la médiathèque** (#148) : un champ `{ "type": "string", "format": "navinum-media" }` devient dans l'admin
  une liste des images de la médiathèque (titre, aperçu), validée côté serveur (adresse d'une image existante, ou vide ;
  aussi au chargement d'un jeu de données). La configuration garde l'adresse relative `/medias/…` ; ce qui part vers
  les interactifs (lancement, mode autonome, mise à jour à chaud) reçoit l'adresse absolue (`App\Service\MediasConfiguration`).
  Un jeu de données y écrit `@image:cle`, remplacé par l'adresse de son image au chargement (#631, `data/jeux/README.md`).
  Champs trouvés par le parcours commun du schéma (#594, `App\Service\ParcoursSchema`) ; déclaré ailleurs (`oneOf`…) ou à
  côté d'une `$ref` : schéma refusé.
- **Image livrée avec le jeu** (#183) : la valeur d'un champ `navinum-media` peut aussi être un chemin relatif au dossier
  de l'interactif hébergé (`images/x.jpg`), le plus souvent sa valeur par défaut dans le manifeste. Une valeur qui
  commence par `/` est une adresse de la médiathèque ; toute autre valeur est un chemin livré. Ce chemin est refusé
  s'il commence par un schéma (`http:`, `data:`…), s'il est absolu, s'il sort du dossier (`..`, y compris par un lien
  symbolique), s'il contient `\`, `?` ou `#`, ou si le fichier n'existe pas dans `public/interactifs/<id>/`. Il est
  aussi refusé pour un interactif externe. La même validation s'applique à l'import du manifeste (valeurs par défaut),
  dans l'admin et au chargement d'un jeu de données. L'admin propose « Image livrée avec le jeu : … » (les chemins des
  valeurs par défaut, et ceux déjà choisis dans la configuration ouverte, #631) avant les images de la médiathèque. Les interactifs reçoivent l'adresse absolue
  `<INTERACTIFS_URL>/interactifs/<id>/<chemin>`.
- **Texte mis en forme** (#578) : champ `{ "type": "string", "format": "navinum-texte" }`, générique. Liste blanche
  `p`, `br`, `strong`, `em`, `ul`, `ol`, `li` (sans attribut) et `img` réduite à `data-media` (identifiant de la
  médiathèque) et `alt`, tous deux obligatoires. Deux barrières, mêmes règles, mêmes entrées hostiles en test
  (`tests/Fixtures/textes-mis-en-forme.json`) : à changer ensemble.
  - **Serveur** : `App\Service\TexteMisEnForme` (`symfony/html-sanitizer`, puis contrôle des images) et
    `App\Service\TextesConfiguration` (trouve les champs d'après le schéma). Le nettoyage est dans les setters
    `Interactif::setVariable()`, `setConfiguration()` et `ParcoursInteractif::setConfig()` : admin, import, jeu de données
    et API y passent tous. L'admin nettoie aussi avant de calculer les écarts aux défauts. Refusés avec un message
    plutôt que retirés en silence : image sans texte alternatif ou absente de la médiathèque, mot variable non déclaré,
    texte de plus de 20 000 octets. Champ déclaré hors de portée du parcours commun
    (#589 : `oneOf`, `if`…) : schéma refusé.
  - **Saisie dans l'admin** (#580) : éditeur Tiptap réduit à ces balises, un confort sans rôle de sécurité (`admin.md`,
    « Textes mis en forme »).
  - **Librairie** : `api.texte` (0.85.0) relit le texte dans un document inerte et recrée les seuls éléments permis.
  - **Images** : le texte enregistré n'a jamais d'adresse. `MediasConfiguration::adressesDesTextes()` donne à part
    `medias` (`{ identifiant: adresse absolue }`) au lancement, en mode autonome et dans la mise à jour à chaud ; les
    images citées par un texte secret n'y sont pas. Une image citée ne peut pas être supprimée de la médiathèque.
- Lancement : `<url>?nv=<jeton>` (`LaunchToken`, 12 h) → `GET /api/launch/{jeton}` (contexte + config),
  `POST /api/launch/{jeton}/events` (→ `LogVisite`, base de la gamification). Côté JS : `await api.launch()`.
- Temps réel (Mercure) : topic `/navinum/parcours-interactif/{id}/config` (config à chaud ; `…/config/sur-place` dans une exposition sur place, #313),
  `/navinum/parcours/{id}/events` (fil en direct de l'admin).
- Nouvel interactif = un manifeste `navinum.json` importé (admin → Interactifs → Importer, ou `app:interactif:import`).
- Contrat complet : `docs/projet/contrat-lancement.md`.

### Temps réel (#95)

Service `App\TempsReel\TempsReel` : toutes les publications Mercure y passent. Détail et topics :
`docs/projet/contrat-lancement.md` § 3.

- **Enveloppe unique** `{ id, type, version, date, donnees }` ; `id` = identifiant SSE (`Last-Event-ID`).
- **Canaux privés** (publication privée par défaut) : jeton d'abonnement JWT limité aux topics, remis par l'API
  (`mercure` de `create`/`join`, renouvelé par `POST /api/session/{id}/abonnement`, retenté après une coupure (#628) ; contexte de lancement pour la
  config ; jeton remis à la page du parcours pour le fil de l'admin, suivi par la librairie : pas de cookie, le hub
  public peut être sur un autre domaine). Aucun topic public n'est plus publié (#476). Côté librairie : lecteur SSE
  maison sur `fetch` (`core/Realtime.js`), jeton dans `Authorization`, aucune dépendance.
- **Reprise** : transport **bolt** du hub (`/data/caddy/mercure.db`, 5 000 événements, volume `caddy_data`),
  `Last-Event-ID` renvoyé à la reconnexion (1 s puis doublé jusqu'à 30 s), état relu à chaque connexion. Avec la
  présence, la première connexion part du dernier événement lu avec la liste des abonnés : le hub de FrankenPHP 1.14 le
  donne dans l'en-tête `Link` (`last-event-id="…"`), plus dans le corps ; la librairie le lisait dans le corps et
  partait sans `Last-Event-ID` jusqu'à la 0.56.1 (#425).
- **Journal temps réel** (#425) : canal Monolog `temps_reel` (`App\TempsReel\JournalTempsReel`), une ligne JSON par
  publication (type, code de la partie, émetteur, taille, durée, id rendu par le hub, réussite), par jeton d'abonnement
  délivré et par lecture de la présence ; chaque ligne porte la route et l'identifiant de connexion de l'en-tête
  `X-Navinum-Connexion` (`[A-Za-z0-9_-]{6,40}`, sinon ignoré), envoyé par la librairie (0.57.0) sur chaque appel, avec
  le topic marqueur `/navinum/connexions/<id>` dans ses abonnements au hub. Ni e-mail, ni IP, ni jeton.
  `TempsReel::publier(..., journal: ['partie' => code, 'emetteur' => pseudo])` ; dans les routes des parties,
  `CanalPartie::publier()` le fait pour le topic de la partie. **Journal du navigateur** : `api.tempsReel.journal` (connexions
  au hub, relectures, page cachée ou revenue, repères du jeu) envoyé par lots à `POST /api/session/{id}/journal`
  (`App\TempsReel\JournalNavigateur` : forme et limites ; débit `journal_navigateur`), lignes `navigateur.<événement>`
  datées de l'événement (horloge commune). Lecture : `app:temps-reel:chronologie` (voir `environnements.md`).
  **Au départ du joueur** (0.99.1, #637), le dernier lot précède `leave`, qui l'attend 1 s au plus (`Journal.finirEnvois`) puis
  l'abandonne : `leave` peut supprimer la partie, et un lot arrivé après lui donnerait un 404 en console.
- **Repères des jeux** (#440) : la librairie (0.67.0) note `partie.etape` (`{ etape, avant }`, `retard` au départ
  par rapport au `debut` du serveur, `duree` à la fin) pour tous les jeux ; chaque jeu y ajoute les siens, dans un
  module `reperes.js` testé avec un journal simulé (sans nom ni texte saisi, voir le kit, « Repères du journal ») :

  | Jeu | Repères |
  |---|---|
  | Modèle (`interactifs/modele`) | `enigme.verdict` `{ enigme, juste }` |
  | Quiz | `question.debut` `{ question, total, temps }`, `question.reponse` `{ question, juste, temps }` |
  | 7 différences | `clic.verdict` `{ type, difference? }`, `differences.recues` `{ trouvees, total }` |
  | Dévoilement | `manche.attente`, `manche.depart`, `manche.annoncee`, `manche.annonce-recue`, `manche.annonce-echec`, `manche.fin-recue` |
  | Archives oubliées | `salle.entree` `{ salle, premiere }`, `enigme.verdict` `{ enigme, ton \| code }`, `enigmes.recues` `{ resolues, ouvertes }`, `enigme.attente-conjointe` `{ enigme, prets, requis }` |
  | Malle à ranger | `arbitre.tache` `{ tache, entrepot }`, `entrepot.annonce-recue` `{ entrepot, dans }`, `vote.issue` `{ issue }`, `partie.fin-recue` `{ entrepot, score }` |
  | WorldTrip | `mission.debut` / `mission.fin` `{ mission }`, `mission.verdict` `{ etape, juste }`, `mission.reprise` `{ etape }` |
- **Retour de la page** (#428, librairie 0.63.0) : sortie de veille (`visibilitychange`), page restaurée (`pageshow`)
  ou réseau retrouvé (`online`) → `api.multijoueur` relit tout de suite l'état de la session et l'état partagé
  (`etat.relu` / `etat-partage.relu` avec `cause` : `connexion`, `retour`, `restauree`, `en-ligne`) ; flux resté muet
  4 s après le retour (`Partie.VERIFICATION_RETOUR`) → relancé avec `Last-Event-ID` (`connexion.relancee`). Une
  annonce publiée pendant la veille n'est plus perdue tant que le jeu réagit à l'état (pas à l'événement seul).
- **Relecture périmée** (#507, librairie 0.76.0) : sur un réseau lent, la réponse d'une relecture de l'état de la
  session peut arriver après un `partie.etat` plus récent reçu par le flux (une différence trouvée par l'autre joueur
  pendant la relecture faite à l'ouverture du flux). Elle l'écrasait par l'état d'avant, et le jeu restait en retard
  jusqu'à la publication suivante. Elle est désormais ignorée (`etat.relu` avec `perimee: true`) : le flux étant
  ouvert quand elle part, tout ce qu'elle aurait apporté arrive aussi par lui.
- **États numérotés** (#624, librairie 0.95.1) : la réponse à une action (`verifier`, `start`, `passer`…) peut aussi arriver
  après un état plus récent. Elle effaçait la dernière trouvaille d'un autre joueur, pour de bon si la partie était finie :
  30 points sur un écran, 40 sur l'autre. `Parties::save()` donne à chaque état un numéro croissant, `session.revision`, et
  `Partie.recevoir()` ignore tout état plus ancien que le dernier appliqué (réponse, publication, événement rejoué,
  relecture). Une route qui rend `session` rend l'état **enregistré** (retour de `EnregistrementPartie::enregistrer()`), jamais celui d'avant :
  il porterait un ancien numéro. Lire un tel cas : dans la chronologie, un compteur du jeu qui recule juste après le verdict.
- **Attente garantie** (#428, librairie 0.64.0) : `partie.attendre(condition, { delaiMax, signal, nom })` attend le
  départ ou une annonce de l'état partagé en relisant l'état de la session et l'état partagé à intervalle croissant
  (2 s, 4 s, puis 8 s, `Partie.INTERVALLES_ATTENTE`) tant que la condition n'est pas remplie ; `null` si le jeu
  abandonne. Journal : `attente.debut`, `attente.satisfaite` / `attente.abandonnee`, relectures `etat.relu` de cause
  `attente`. Règle pour les jeux : aucune attente d'annonce sans relecture (kit du développeur).
  Appliquée (partie 3/3, librairie 0.65.0) : salle d'attente des écrans communs (`depart`, pour tous les jeux qui les
  utilisent : quiz, 7 différences, Archives oubliées, Malle à ranger, Dévoilement), salon du modèle, manches et fins
  de Dévoilement, état de départ et pause de la Malle à ranger. WorldTrip (#406) : salle d'attente des écrans communs ;
  le départ du groupe vers la destination suivante est un état (destination de l'état partagé), relu à la reprise.
- **Arbitre ou hôte en veille** (#441, librairie 0.66.0) : le hub ne sort un abonné de la présence que quand sa
  connexion se ferme. Un téléphone en veille ne la ferme pas : elle reste ouverte jusqu'à ce que le hub échoue à
  écrire (battement toutes les 40 s, mais une écriture dans le tampon du système ne bloque pas) ou atteigne la durée
  maximale d'une connexion (`write_timeout`, 600 s par défaut du hub, non réglée dans le Caddyfile). Ordre de grandeur
  attendu : **de quelques minutes à 10 min**, pendant lesquelles l'ancien arbitre restait « présent ». Valeurs par
  défaut du hub, pas encore mesurées sur un téléphone : à confirmer à la recette avec
  `app:temps-reel:chronologie <code>` (écart entre `presence.retrait` ou la dernière note de l'appareil et le départ
  de sa présence chez les autres). Depuis 0.66.0, la page cachée pendant la partie ferme elle-même son flux
  (`visibilitychange` → `hidden`, ou `freeze`) : le hub publie son départ aussitôt et l'arbitre suivant prend la main
  (`Partie#arbitre`). Revenue, elle rouvre le flux avec `Last-Event-ID`, relit l'état et ne redevient arbitre
  qu'ensuite (`presence.retrait`, `connexion.suspendue`, `presence.reprise` dans le journal). Seulement en partie
  (`en_cours`) : au salon, une page cachée reste connectée. Délai `Partie.RETRAIT_CACHEE` à 0 : un téléphone mis en
  veille suspend la page presque aussitôt, un minuteur ne partirait qu'au réveil. Tâches d'arbitre par jeu :
  Dévoilement (hôte des ennemis, fin et départ des manches : `estHote()`, `ecrireFinDeManche()`), Malle à ranger
  (départ, votes, fin d'entrepôt, caisses orphelines : `estArbitre()`), toutes par `partie.arbitre()` et écrites par
  `etatPartage.modifier()` (état relu avant d'écrire, tâche déjà faite non refaite). Quiz, 7 différences et Archives
  oubliées n'ont pas de tâche d'arbitre (chaque joueur avance seul, le serveur arbitre l'épreuve ; le départ est
  donné par le créateur au salon) ; WorldTrip (#406) : l'arbitre écrit seulement le battement de l'état partagé
  (`avecVie()`, toutes les 5 min au plus).
- **Présence** : API d'abonnements de Mercure (`subscriptions` dans le Caddyfile) ; le jeton porte `{ joueur }`.
  `api.tempsReel.suivre(abonnement, { presence: true, onPresence })`.
- **Même joueur sur deux appareils** (#838, librairie 0.122.0) : deux abonnés du même joueur pendant 10 s
  (`Partie.DELAI_AUTRE_APPAREIL`) → `etat.autreAppareil`, message dans la salle d'attente des écrans communs. Le délai couvre un
  rechargement (l'ancienne connexion se ferme avec la page). Il ne peut pas couvrir une connexion coupée sans être fermée (veille,
  changement de réseau), que le hub garde jusqu'à 10 min (#441) : `Partie.guetterAutreAppareil()` retient l'abonné de la page
  avant sa reconnexion et ne le compte plus. Reste possible : page rechargée juste après une telle coupure, message affiché à tort
  jusqu'à ce que le hub oublie l'ancien abonné.
- **Protocole Mercure 0.x** (`protocol_version: '0.x'` dans `config/packages/mercure.yaml`, mercure-bundle ≥ 0.6
  prenant 1.0 par défaut) : jetons au format historique (claim `mercure.subscribe` + `mercure.payload`), créés par
  `TokenFactoryInterface::create([new Grant([Grant::ACTION_SUBSCRIBE], $topics)], $claims)`. Passer au protocole 1.0
  (RFC 9068 : claims `iss`, `sub`, `client_id`, `authorization_details`) demande d'adapter aussi le hub, la librairie et
  les tests de présence.
- **Horloge commune** : `GET /api/horloge` ; échéances absolues (`session.debut` en ms) ; `api.horloge`.
- Une indisponibilité du hub ne fait jamais échouer une requête (testé).
- Pour un nouveau jeu multijoueur (ex. 7 différences, #100) : publier ses événements par `TempsReel::publier()` sur le
  topic de la partie, échéances en absolu, et les écouter avec `api.tempsReel.suivre()`.

### Signaux éphémères (#255)

Messages courts entre les joueurs d'une partie (positions dans un jeu en temps réel, signaux prédéfinis, réactions),
publiés au groupe et **jamais gardés**. Route `POST /api/session/{id}/signal` `{ type, donnees }` → 202, publication
`partie.signal` → `{ joueur, type, donnees }` sur le topic de la partie ; librairie : `partie.signaler(type, donnees)`
et `partie.onSignal()` (0.41.0). Contrat : `docs/projet/contrat-lancement.md` § 3.

- **Rien en base** : la route lit la partie (joueurs) et le jeton visiteur, n'écrit rien (testé : seulement des
  `SELECT`). L'état de la partie n'est pas modifié.
- **Débit** (`App\Partie\Signaux`) : un signal par joueur et par `session.signaux.intervalle` ms, fixé à la création du
  lobby d'après `x-navinum.signaux.intervalle` (racine du `configSchema`, défaut 250 ms), jamais en dessous de
  `PARTIE_SIGNAL_INTERVALLE_MIN` (`.env`, 100 ms) ni au-dessus de 60 s. Comptage GCRA (seau de 3 jetons rempli d'un
  jeton par intervalle, à la milliseconde) dans le pool `cache.signaux` : rien en mémoire du service (mode worker).
  Le limiteur de Symfony n'est pas utilisé : il ne connaît que des intervalles en secondes entières. Au-delà : 429
  `TROP_DE_REQUETES`, signal ignoré, autres routes non touchées.
- **Journal** (#609, `App\Partie\JournalSignaux`) : un bilan par joueur et par minute dans `temps_reel`, tenu dans l'état du
  limiteur (aucune écriture de plus), avec les refus et les échecs ; voir `environnements.md`, « Logs du temps réel ».
- `type` `^[a-z][a-z0-9._-]{0,31}$`, `donnees` ≤ 512 octets en JSON (corps > 2 048 octets refusé avant décodage).
- La librairie regroupe : un signal trop tôt attend son tour, un nouveau du même type le remplace (seul le dernier
  part), les types en attente partent chacun leur tour. **Un seul envoi en cours par joueur** (#609) : quand le serveur
  ralentit, les positions se remplacent chez le joueur au lieu de s'empiler dans la file du serveur ; une position ratée
  n'est jamais renvoyée si une plus récente existe, et un refus (429) ou une coupure impose une seconde de pause. Un jeu
  dont les signaux se complètent attend `partie.signalEnCours(type)` (Dévoilement).
- **Historique du hub** : les signaux passent dans l'historique bolt (5 000 événements, partagé par tous les topics).
  Avec des parties en temps réel, il ne couvre plus que quelques dizaines de secondes : à une reconnexion plus longue,
  `Last-Event-ID` ne rejoue plus tout, mais la librairie relit l'état complet à chaque (re)connexion (rien de perdu
  pour `partie.etat`) ; les signaux rejoués après une coupure sont anciens : un jeu interpole vers la dernière
  position reçue.

### Bot du joueur seul (#332)

Décision du porteur (05/12/2026) : aucun jeu ne se joue seul. `App\Partie\Bots` (socle générique, aucun nom de jeu) :

- **Déclaration** : `x-navinum.bot` à la racine du `configSchema` : `mode` (`navigateur` ; `serveur` réservé et
  refusé tant qu'il n'existe pas), `noms`, `niveaux`, `defaut`, `champ` (champ de la configuration du placement qui
  règle le niveau, `niveauBot` par défaut, dont l'`enum` doit être pris dans `niveaux`). Vérifiée par
  `ConfigSchema::erreursDuSchema` (import du manifeste et champ « Configuration » de l'admin).
- **Départ** (`POST /api/session/{id}/start`) : si un seul joueur est présent (`Retour::presents`), le serveur ajoute
  `session.bots = [{ id: "bot-1", name, bot: true, niveau, score: 0, pilote }]`, `pilote` étant le visiteur de ce
  joueur. Un libellé est tiré parmi ceux qu'aucun joueur ne porte. Un nouveau départ recalcule la liste.
- **Liste à part** : les bots ne sont jamais dans `players`. Ainsi présence, hôte, places, répartition, épreuve,
  `SessionScoreVerifier` (`joueurs`), webhooks et portail ne voient que les humains, sans changement. Un bot n'a pas
  de visiteur : aucun XP, médaille ni mémoire ne peut lui revenir.
- **Publié** : `publique()` remplace `pilote` (visiteur, jamais publié) par `pilotePar` (libellé du joueur).
- **Pilotage** : `POST /score` `{ score, bot }` et `POST /signal` `{ type, donnees, bot }` : seul le visiteur `pilote`
  agit au nom du bot (sinon 403 `NON_AUTORISE`). Score : même règle que pour un joueur (+1 au plus par appel). Signal :
  publié avec le libellé du bot et `bot: <id>`, débit compté à part de celui du joueur.
- Librairie (0.50.0) : `partie.bots()`, `marquerPoint({ bot })`, `signaler(type, donnees, { bot })`, bot dans
  `etat.joueurs` (`bot: true`). Doc du développeur : `docs/projet/kit-developpeur.md`.
- **Bandeau** (0.51.0) : le bot porte la marque « robot » dans les notifications (« Pinceau (robot) joue avec toi » au
  départ, points marqués, victoire). Le bandeau n'a pas d'autre liste des joueurs.
- **Couleurs des joueurs** (thème, 0.51.0) : `--nv-joueur-1` à `--nv-joueur-6` dans `public/theme/navinum.css`
  (corail, lavande, bleu, rose, vert, sable ; valeurs propres à la variante sable), exposées par
  `api.theme.variables()` (`joueur1` à `joueur6`). Règle vérifiée par `tests/Unit/Kit/CouleursJoueursThemeTest.php` :
  ΔE ≥ 30 de la progression, de la récompense, de l'erreur, de l'accent et du texte, ΔE ≥ 25 entre joueurs,
  contraste ≥ 3 sur le fond et la surface.
- Tests : `tests/Functional/PartieBotTest.php`, `tests/Unit/Partie/BotsTest.php`, librairie (#332).

### Niveaux de difficulté au choix (#570, #571, #572)

`App\Partie\Difficultes` (socle générique, aucun nom de jeu ni de niveau) : le serveur ne connaît que les `id` des
niveaux, ce qu'ils changent est l'affaire de l'interactif.

- **Déclaration** : `x-navinum.difficultes` à la racine du `configSchema` : `niveaux` (2 à 6 : `id`, `nom`,
  `description`, `duree`, `details`), `defaut`, `champs` (noms des deux champs de configuration du placement,
  `niveauxProposes` et `niveauParDefaut` par défaut). Format et bornes : `docs/projet/kit-developpeur.md`.
- **Niveau optionnel** (#760) : `optionnel: true` sur un niveau dont un seul des contenus du jeu a besoin (une ville plus grande).
  Il n'est proposé qu'à l'étape dont `niveauxProposes` le nomme : une étape sans réglage, ou réglée avant son ajout, garde
  ses niveaux d'avant. Il ne peut pas être `defaut`, et il faut au moins un niveau non optionnel.
- **Nom, durée et phrase propres au contenu joué** (#706, #760) : `x-navinum.fiche.niveaux` (ou sa version pour ce contenu) les donne ;
  `App\Portail\Fiches` les remet au portail, à l'admin de l'étape (`schemaDeLEtape`) et au jeu (`contexte.niveaux`).
- **Vérifiée** par `ConfigSchema::erreursDuSchema` (import du manifeste, `--dry-run` compris, et champ
  « Configuration » de l'admin) : structure, bornes, `id` uniques, `defaut` parmi les niveaux. Les deux champs sont
  réservés : distincts, différents des autres réglages communs (`joueursMax`, `vocal`, `modeBorne`, `bandeau`, champ
  du bot) et, si l'interactif les déclare, une liste et un texte dont l'`enum` est pris dans les `id`. Sans
  déclaration, rien n'est réservé.
- **Lecture** : `declaration(schema)` (normalisée, ou null), `proposes(config, declaration)` (`id` proposés, dans
  l'ordre de la déclaration ; tous sauf les optionnels sans réglage utilisable), `defaut(config, declaration)` (placement, sinon manifeste ;
  s'il n'est pas proposé, le premier proposé), `valide(id, config, declaration)`. Pour une partie,
  `ConfigurationPartie::difficultes(source)` donne `{ proposes, defaut }` de sa configuration, ou null.
- **Réglages** : `OngletsConfiguration::reglagesCommuns` ajoute les deux champs à l'onglet Général (libellés : les
  `nom`). Une configuration dont le niveau par défaut n'est pas proposé est refusée par l'admin et par les jeux de
  données ; `proposes()` et `defaut()` restent tolérants pour une configuration devenue incohérente après coup (niveau
  retiré du manifeste, réglage de l'interactif changé sous une étape). Fiche et réglages : `docs/projet/admin.md`.
- **Niveau d'une partie** (#571) : `session.difficulte = { id, figee }`, publié à tous les joueurs ; absent si
  l'interactif ne déclare pas de niveaux. À l'ouverture du lobby (nouvelle partie du même groupe comprise) : niveau par
  défaut du placement du lancement de l'hôte, sans lancement celui de l'interactif ; `figee: false`.
  - **Réglage** par l'hôte seul : `POST /api/session/{id}/reglages` `{ difficulte?, figer? }`. Permis **aussi une fois
    la partie démarrée**, tant que le niveau n'est pas figé : un jeu peut faire choisir le niveau après la salle
    d'attente. Après le départ, le corps ne porte que le niveau (avec `nom`, `options` ou `ouverte` : 409
    `PARTIE_DEMARREE`). Niveau non proposé, ou jeu sans niveaux : 400 `DIFFICULTE_INVALIDE` ; déjà figé : 409
    `DIFFICULTE_FIGEE` ; partie finie : 409 `PARTIE_TERMINEE`. Un refus ne change rien.
  - **Gel** (`Difficultes::figer()`) : `figer: true` (seul, il est sans effet sur un niveau déjà figé), ou au lancement
    de la première épreuve (`start` avec `epreuve`, `POST …/epreuve`). Une partie sans épreuve vérifiée par le serveur
    n'est figée que par `figer`. Rien ne défige un niveau avant le lobby suivant.
  - Le joueur qui rejoint ou revient (#276) lit le niveau dans l'état rendu. Si l'hôte part, son relais choisit.
  - `options.difficulte` reste une option libre : ni contrôlée, ni liée à ce niveau.
- **Gamification** (#571) : variable `difficulte` des règles, niveau de la partie pour un événement de `scoreSession`,
  valeur déclarée et bornée aux niveaux du placement pour les autres. Détail : `docs/projet/gamification.md`.
- **Phrase et image par contenu** (#706) : `x-navinum.fiche.niveaux`, réglable par étape ; transmises au lancement (`niveaux`), voir `kit-developpeur.md`,
  « Fiche du portail ».
- **Librairie** (#572) : `api.difficultes` applique à la configuration chargée les mêmes règles que `proposes()` et
  `defaut()` ci-dessus (à changer des deux côtés) ; `partie.regler({ difficulte, figer })`, `partie.figerDifficulte()`
  et `etat.difficulte`. Tests : `library.test.cjs` (#572).
- Tests : `tests/Functional/PartieDifficulteTest.php` (niveau d'une partie),
  `tests/Functional/GamificationDifficulteTest.php`, `tests/Unit/Partie/DifficultesTest.php`, `tests/Functional/ManifestImportTest.php`,
  `tests/Unit/Service/OngletsConfigurationTest.php`, `tests/Functional/AdminConfigurationOngletsTest.php`,
  `tests/Functional/JeuxDeDonneesTest.php`.

### Messages vocaux (#265)

Un joueur maintient un bouton, sa voix (20 s au plus) part à son groupe, qui l'entend à la fin de l'enregistrement :
pas de conversation continue, aucun service extérieur (décision du porteur). Serveur : `App\Partie\Vocaux`, routes
dans `Api\PartieVocalController`, tests `PartieVocalTest`. Librairie : module `api.voix` (0.48.0 ; micro demandé à l'appui,
`MediaRecorder`, lecture à la suite, clavier), voir le kit du développeur et le README de la librairie.

- **Réglages connus des joueurs** : la session porte `vocal` → `{ actif, duree }` (calculé à l'ouverture du lobby
  d'après le jeu et la configuration du lancement), pour afficher ou non le bouton et régler l'arrêt automatique. Le
  serveur recalcule tout à chaque envoi : c'est lui qui fait foi.

- `POST /api/session/{id}/vocal` (multipart : `fichier`, `duree` en ms, plus `launchToken` ou `interactif` comme les
  autres appels) → 201 `{ url, duree }` ; publication `partie.vocal` → `{ joueur, url, duree }` sur le topic de la
  partie. Joueurs d'une partie **en cours** seulement (`playing` ; lobby, partie finie ou temps écoulé : 409
  `PARTIE_TERMINEE`, une partie échue est alors terminée). Contrôle d'état et écriture sous le verrou de la partie :
  aucun message écrit après sa fin. Partie d'**au moins deux joueurs** (sinon 403 `NON_AUTORISE`, « Les messages
  vocaux demandent au moins deux joueurs. » : pas de message en entraînement seul).
- **Contrôles** : type reconnu au **contenu** (WebM, Ogg, MP4 pour Safari), jamais au nom ni au type déclaré ; durée
  déclarée ≤ durée maximale + 1 s ; taille ≤ 480 000 octets et ≤ 16 000 + 16 000 × secondes (128 kbit/s : la durée
  n'est pas mesurée, la taille borne le contenu réel). Débit : un message toutes les 3 s par joueur dans la
  partie, **et** par visiteur toutes parties confondues (rafale de 3, comptage de `Signaux`, clés `vocal|<partie>|<visiteur>`
  et `vocal|<visiteur>`) → 429 `TROP_DE_REQUETES`. Erreurs `VALIDATION` (400), `NON_AUTORISE` (403).
- `GET /api/session/{id}/vocal/{fichier}` : joueurs de la partie seulement (jeton Bearer, la librairie lira le fichier
  et le jouera), `Cache-Control: private, no-store`, `nosniff` ; nom de fichier contrôlé (UUID + extension).
- **Réglages** : le jeu, à la racine de son `configSchema` : `"x-navinum": { "vocal": false }` (aucun message) ou
  `{ "vocal": { "duree": 15 } }` (défaut 20 s, 30 s au plus) ; le musée : `vocal: false` dans la configuration du
  placement ou de l'interactif, et le mode borne les coupe aussi (403 `NON_AUTORISE`). Dans une partie ouverte depuis une
  exposition en ligne, la librairie les coupe sur la page d'une borne (#313).
- **Conservation courte** : fichiers dans `var/vocaux/<env>/<partie>/` (hors `public/`, hors base : jamais dans ses
  sauvegardes) ; effacés dès que la partie n'est plus en cours (fin, nouveau lobby, suppression, groupe dispersé) ;
  filet de sécurité au-delà de 6 h (`Vocaux::purger()`), appelé par l'application à chaque envoi et création de partie,
  et par `app:rgpd:purger`. 60 messages gardés par partie au plus (`MAX_PAR_PARTIE`, noms UUID v7 ordonnés dans le
  temps) : au-delà, les plus anciens, déjà entendus, sont effacés (leur adresse répond 404). **Place totale** bornée
  par `VOCAUX_DISQUE_MAX` (`.env`, 200 Mo ; métadonnées comprises, somme calculée par un `glob` des dossiers) : un
  envoi qui la dépasserait purge d'abord les messages oubliés, puis est refusé tant que la place manque (429
  `TROP_DE_REQUETES`, réessayable : le catalogue n'a pas de code « service indisponible »).
- **Signaler** : `POST /api/session/{id}/vocal/{fichier}/signaler` → 202, journalisé sur le canal Monolog
  `moderation` (interactif, groupe, émetteur et son visiteur, joueur qui signale ; écrit en production même sans
  erreur). L'écran de modération pour l'organisateur reste à préciser.

#### Mesure de charge (01/12/2026, serveur local)

Conteneur jetable de l'image de l'application (FrankenPHP **mode worker**, `APP_ENV=prod`, hub Mercure intégré,
PostgreSQL du poste), script Node hors dépôt sur la même machine : N parties de **8 joueurs**, chacun abonné au canal
privé de sa partie (SSE) et envoyant **4 signaux/s** (`position`, ~70 octets) ; latence = réception chez chaque
abonné − envoi (même horloge). Mesures de 45 s (90 s pour 1 partie) ; CPU en % d'un cœur (`docker stats`). Seule
modification pour la mesure : limite de création d'invités relevée dans le conteneur (300/h par adresse).

| Processeurs | Parties | Signaux/s | Réponse p50 / p99 | Latence d'arrivée p50 / p99 | Pertes | CPU app + hub | CPU base | Mémoire app |
|---|---|---|---|---|---|---|---|---|
| 16 fils | 1 (90 s) | 32 | 8 / 21 ms | 7 / 19 ms | 0 | 23 % | 5 % | 165 Mo |
| 16 fils | 5 | 160 | 5 / 24 ms | 5 / 24 ms | 0 | 92 % | ~17 % | 230 Mo |
| 16 fils | 10 | 320 | 4 / 23 ms | 4 / 24 ms | 0 | 154 % | 30 % | 320 Mo |
| 16 fils | 20 | 640 | 5 / 18 ms | 5 / 23 ms | 0 | 281 % | 55 % | 490 Mo |
| 16 fils | 40 | 1 220 | 29 / 143 ms | **1,2 / 3,4 s** | 0 | 656 % | 139 % | 835 Mo |
| 16 fils | 80 | 1 470 (sur 2 560) | 391 / 913 ms | **32 / 39 s** | 56 % | 729 % | 159 % | 890 Mo |
| 2 CPU (`--cpus=2`) | 1 | 32 | 7 / 21 ms | 7 / 20 ms | 0 | 22 % | 5 % | 100 Mo |
| 2 CPU | 5 | 160 | 5 / 28 ms | 5 / 28 ms | 0 | 90 % | 18 % | 155 Mo |
| 2 CPU | 10 | 240 (sur 320) | **4,7 / 13 s** | **4,7 / 13 s** | 0 | 199 % (saturé) | 41 % | 490 Mo |
| 2 CPU | 20 | 360 (sur 640) | 13 / 21 s | 13 / 21 s | 0 | 198 % (saturé) | 41 % | 970 Mo |

Lecture :
- **4 signaux/s par joueur sont tenables** : une partie de 8 joueurs coûte ~0,2 cœur (≈ 5,5 ms de CPU par signal,
  requête PHP + publication + diffusion aux 8 abonnés), latence d'arrivée p99 ≈ 20 ms, aucune perte. Aucun 429 au rythme de
  250 ms (un seul, en saturation).
- Le coût croît **linéairement** avec le nombre de parties ; quand les processeurs sont pleins, rien n'échoue, mais
  les requêtes attendent : la latence passe de quelques ms à plusieurs secondes (injouable). La base n'est jamais le
  goulot (lectures seulement).
- **Sur 2 CPU** (taille d'un petit VPS ; un cœur de serveur peut être plus lent que celui de la mesure) : 5 parties
  simultanées (40 joueurs) à ~45 % du total, **ça coince entre 8 et 10 parties**. Avec 1 vCPU : 2 à 3 parties
  confortables. Sur la machine de mesure (16 fils, partagés avec le script de charge) : 20 parties à l'aise, 40
  saturent le hub (latence > 1 s).
- Pistes si besoin de plus : n'envoyer qu'aux **changements** de direction (en ligne droite rien ne part : le débit
  réel d'un joueur est plutôt 1 à 2/s, deux à quatre fois plus de parties) ; intervalle plus long par la
  configuration (`x-navinum.signaux.intervalle`) ; publication par la fonction Mercure native de FrankenPHP au lieu
  d'une requête HTTP interne au hub (à mesurer, non fait) ; plus de vCPU.

### Dépendances et état partagé (#256)

- **Dépendances** (`App\Partie\Epreuve\Dependances::dependances()`) : `x-navinum.epreuve.requiert` (`true` ou nom du champ) ; chaque
  élément liste les identifiants (champ `identifiant`, défaut `id`) ou rangs des éléments requis. Calculées au
  démarrage et gardées dans `epreuve.requiert` (rang → rangs, objet JSON, seulement s'il y en a) ; entrées inconnues,
  hors des éléments joués ou en cycle (tri de Kahn) ignorées. `verrouilles` est **déduit** à chaque publication
  (`LecturePartie::publique()`, par joueur, à partir des éléments réglés) : rien à écrire par le client.
  `verifier` : élément visé fermé → 409 `VERROUILLE` ; sans cible, les éléments fermés sont exclus de la recherche (une
  bonne réponse à une étape fermée ne fuit pas) ; réponse avec `debloques`. `indice` saute les éléments fermés.
- **État partagé** : `session.etatPartage = { json, version }` (gardé **encodé** pour qu'un objet vide reste un objet),
  dans la ligne de la partie : effacé avec elle, absent d'un nouveau lobby, retiré de `publique()` (ni dans
  `GET /api/session/{id}` ni dans `partie.etat`). `PUT` sous le verrou de la partie : version comparée puis +1,
  publication `partie.etat-partage` → `{ etat, version, joueur }`. 16 384 octets (`ETAT_PARTAGE_MAX`), version
  obligatoire, lobby ou partie en cours. La librairie le relit à chaque (re)connexion si le jeu s'en sert.

### Retour dans une partie après un rechargement (#276)

- **Problème** : une page rechargée ou fermée (téléphone qui change d'application, page tuée par le système) envoyait
  le départ du joueur, et le serveur refusait ensuite d'entrer dans une partie lancée (`PARTIE_EN_COURS`).
- **Départ « pour revenir »** : la librairie envoie `leave` avec `revenir: true` à la fermeture de la page (`pagehide`).
  Dans une partie **en cours** (`playing`), le joueur n'est pas retiré : `players[i].parti` = date du départ (secondes),
  publié `parti: true` ; son rang (donc son avatar), son libellé et son score restent. **Lobby** (#480) : de même si le
  joueur est le **dernier présent** (le créateur seul qui recharge retrouve sa salle d'attente et son code, au lieu de
  `SESSION_INTROUVABLE`) ; s'il reste d'autres joueurs présents, il est retiré (le groupe continue sans lui). Partie
  finie, délai 0 ou départ volontaire (`partie.quitter()`, sans `revenir`) : retiré comme avant. L'hôte qui part passe
  la main au premier joueur présent (s'il n'en reste aucun, le premier qui revient ou **arrive** dans le lobby la
  reprend). Un lobby dont l'hôte est parti n'est plus listé dans les parties ouvertes (#498) tant qu'il n'est pas revenu.
- **Retour** (`App\Partie\Retour`) : `join` (nom ou code) d'une partie en cours par **le même visiteur** (jeton) rend sa
  place au joueur présent ou parti depuis moins du délai ; il garde son ancien libellé. Tout autre visiteur, ou le
  joueur après le délai : 409 `PARTIE_EN_COURS`. `reprendre: true` dans le corps : revenir seulement (partie finie ou
  abandonnée → 404 `SESSION_INTROUVABLE`, pas de nouveau lobby).
- **Délai** : `x-navinum.retour.delai` à la racine du `configSchema` (secondes, défaut 120, 0 : pas de retour, borné à
  900 = abandon d'une partie), fixé à l'ouverture du lobby dans `session.retour.delai` (connu des joueurs).
  **Jeux livrés** (#629) : 300 dans Quiz, 7 différences, Dévoilement, Archives et la malle ; 900 dans WorldTrip. Ce délai règle
  tout ensemble : la place gardée d'un joueur parti, la fermeture d'une partie sans personne, le temps où un groupe public garde
  son nom pris par une partie quittée, et l'attente de ceux qui ont fini quand le dernier joueur attendu a fermé sa page (Quiz :
  gagnant et XP affichés 5 à 6 min après ce départ ; les XP sont comptés même s'ils s'en vont). Un départ par « Quitter » ne
  fait jamais attendre.
- **Partie lancée par un seul joueur** (#809, librairie 0.119.0) : `x-navinum.retour.seul` (secondes, 47 h au plus, rien par défaut). Au
  lancement avec un seul joueur (`Retour::lancer()`), `session.retour` devient `{ delai, seul: true }` : la partie est gardée tout ce temps,
  même sans activité (`LecturePartie::estFinie()`), avec ses étapes réussies ; le serveur reste seul juge. Elle n'est pas listée, personne
  n'y entre, et son joueur n'est plus « en partie » dès que le suivi constate son absence. Jamais pour une partie lancée à plusieurs, même
  s'il n'y reste qu'un joueur, ni sur un écran du musée. WorldTrip : 169200 (47 h). Tests : `PartieSeulTest`.
- **Place gardée par l'équipe** (#842, librairie 0.123.0) : `x-navinum.retour.equipe` (secondes, 4 h au plus, rien par défaut ; sans effet si `delai` vaut 0).
  Dans une partie en cours lancée à plusieurs, un joueur parti peut revenir pendant ce délai tant qu'un autre joueur est là (`Retour::peutRevenir()`). « Là » se
  lit dans la partie : pas parti (un téléphone à l'écran éteint n'est plus abonné au hub, #441, mais compte), ou parti depuis moins de `delai` (il recharge sa
  page). **Rien d'autre ne s'allonge** : la fermeture d'une partie vide ou inactive, le nom d'un groupe public et l'attente du dernier joueur d'une épreuve
  suivent `Retour::attendu()`, c'est-à-dire `delai`. Jamais pour un joueur sur un écran du musée. Le retour par le code depuis un autre appareil est reconnu par
  le visiteur ; un inconnu reçoit toujours `PARTIE_EN_COURS`. Place d'une partie déjà lancée : rien à compter dans une jauge d'entrée. WorldTrip : 7200.
  La librairie garde la partie aussi longtemps sur l'appareil ; passé `delai`, elle lit d'abord son état (`GET /api/session/{id}`, réservé à ses joueurs,
  partis compris) avant de la proposer. Tests : `PartieRetourEquipeTest`.
- **Léger pour le serveur** : le délai est comparé à la date de départ à chaque demande. Une partie dont tous les
  joueurs sont partis reste fermée aux nouveaux venus pendant le délai, puis est abandonnée (`LecturePartie::estFinie()` : personne de
  présent ni de revenable ; de même pour un lobby, #480 : le suivant qui arrive ouvre un nouveau lobby, qu'il entre par
  `join`, par le code ou en « créant » le groupe public du même nom : `EntreePartie::entrer()` fait le retour, #609). Les joueurs partis ne bloquent pas la fin d'une épreuve (« chacun a tout réglé »,
  `Deroulement::enJeu()`).
- **Le dernier joueur attendu s'en va** (#609, épreuve `partage: false`, `Deroulement::plusPersonneAttendu()`) : les autres ont
  fini leur part, la fin et le vainqueur sont calculés. Départ volontaire : tout de suite. Page fermée : une fois le délai de
  retour passé, par la tâche des abandons (à une minute près) ; un joueur qui recharge sa page reste attendu et continue. Si
  personne n'a fini sa part, la partie continue pour ceux qui restent. Un robot n'est jamais attendu. Un téléphone en veille
  n'est pas un départ : son joueur reste attendu. Un joueur qui a fini sa part et quitte la partie garde sa place au
  classement (`sorti`, interne au serveur ; publié `parti: true`), sans pouvoir revenir. Test : `PartieDernierAttenduTest`.
- **Parties abandonnées closes** (#532, `App\Partie\Abandons`, tâche `app:parties:abandons` toutes les 60 s dans
  `src/Schedule.php`) : `pagehide` manque souvent sur téléphone, le départ n'arrive alors jamais. La tâche relit la
  présence du hub sur le canal de chaque partie active : plus aucun joueur humain là (abonné et non parti ; hub muet :
  seuls les départs notés comptent) → note interne `personneDepuis` (jamais publiée, sans compter comme une activité) ;
  passé le délai de retour, la partie est supprimée comme un groupe vide (vocaux effacés, `partie.fermee` si elle était
  listée). Un joueur revenu entre-temps (abonné, ou `join` avec reprise) efface la note (`Retour::suivreAbandon()`,
  `Retour::revenir()`) ; une partie finie n'est pas suivie, ni relue (conservation ordinaire, `Parties::aSuivre()`), sauf
  si un gain y attend un nouvel essai (#629, `gamification.md`).
  **Réglages de #609** : le délai part de la dernière activité enregistrée si elle est plus récente (un joueur dont le réseau
  bloque le temps réel n'est pas abonné, mais il joue) ; une **salle d'attente** où personne n'est noté parti est gardée
  15 min (`Retour::DELAI_LOBBY` : l'hôte dont le téléphone dort, ou qui envoie le code), sauf celle d'un rendez-vous. Partie d'un rendez-vous programmé (#501) :
  remise en attente au lieu d'être close, jusqu'à 15 min après l'heure.
- **Retour après la fermeture** (#609, librairie 0.95.0) : la relecture au retour de veille (ou l'action suivante) reçoit
  `SESSION_INTROUVABLE` ; la librairie sort le joueur (`etat.fermee`, étape `hors`, `Partie#constaterFermeture`) et les écrans
  communs disent « Ta partie s'est arrêtée pendant ton absence ». Un 404 sans code (déploiement) ne ferme rien. Archives et
  Dévoilement ferment leur salle ou leur manche ; WorldTrip continue seul, et une mission solo est à recommencer auprès du
  même personnage (depuis #809, seulement après 47 h d'absence).
- **Librairie** : la partie (code, libellé, interactif, visiteur, délai, dernière activité, heure du départ) est gardée
  sur l'appareil (`navinum.partie`, aucun secret) ; `partie.reprendre()` au démarrage y revient par le code ; une page
  restaurée du cache de navigation (`pageshow` persistant) revient seule. L'état partagé est relu à la reconnexion.
  Depuis #532 : reprise d'un autre visiteur ignorée, expiration aussi d'après la dernière activité (sans `pagehide`),
  effacée par `api.auth.deconnecter()` / `oublier()`.
- **Un seul onglet par jeu et par joueur** (#506, librairie 0.76.0, module `multijoueur/Onglet.js`) : la page qui
  entre dans une partie prend un verrou Web Locks (`navinum:partie:<interactif>:<visiteur>`), gardé jusqu'à sa sortie
  ou sa fermeture ; dans un autre onglet du même navigateur, le même joueur reçoit `JEU_OUVERT_AILLEURS` (reprise,
  création, entrée par le code ou par invitation), sans appel au serveur. Constat d'origine : deux onglets ouvrent
  chacun trois flux temps réel (présence, invitations, partie) ; en HTTP/1.1 (serveur local, `http://`), ces six flux
  prennent les six connexions que Chrome permet vers un même hôte, et plus aucun appel ne part (le `start` de l'hôte
  restait en attente : partie démarrée chez lui seul, faux message de configuration dans la Malle, B en salle
  d'attente). En HTTP/2 (production), pas de blocage, mais le joueur aurait joué en double. Sans Web Locks (cadre
  isolé, navigateur ancien) : aucune vérification. Un onglet ouvert directement et un autre dans le cadre du portail
  ont des verrous séparés (stockage partitionné par site) : non couvert.
- **Une partie se joue dans son étape** (#591, librairie 0.86.0) : une partie est désignée par l'interactif et le groupe,
  sa configuration vient du lancement de l'hôte (`source`). Un joueur venu d'une autre étape, ou d'un lien sans lancement,
  jouait avec la configuration de sa propre page. Le contrôle est au même endroit pour tous les chemins
  (`EntreePartie::accueillir()` et `EtapePartie::refus()`, avant tout enregistrement) ; la librairie remplace la page
  par le lancement reçu, puis `partie.reprendre()` termine l'entrée. Garanties : jamais deux changements de page de suite
  (`AUTRE_ETAPE` reçu une seconde fois est rendu comme une erreur), une seule place, verrou « un seul onglet » repris par
  la nouvelle page, gains et progression dans l'étape de la partie. Pendant le changement de page, la place n'est réservée
  que pour une invitation nominative ; par code, un refus éventuel (partie complète) s'affiche dans la nouvelle page, avec
  « Revenir à ta partie » si le joueur en avait une encore reprenable (#790, librairie 0.118.0) : c'est lui qui repart, jamais la page. Le
  nom d'étape donné au joueur est son titre, sinon celui de son parcours. Appareil partagé : une borne ne quitte pas son
  étape, et un téléphone n'entre pas dans une partie jouée en mode borne depuis une autre étape (le mode vient de
  l'exposition du lancement, #313 ; la même étape ouverte dans deux expositions reste la même étape, chacun garde son mode). Tests :
  `PartieAutreEtapeTest`, `tests/parties` (quiz et WorldTrip).
- **Reprendre ou Nouvelle partie** (#540, librairie seulement) : le retour n'est silencieux que pendant le **délai
  d'inactivité** (`x-navinum.retour.inactivite`, 15 s par défaut, depuis le départ ou la dernière activité notée) ;
  au-delà, `partie.reprendre()` rend null en gardant la partie (`partie.repriseEnAttente()`) et l'entrée commune
  affiche l'écran `reprise` : « Reprendre » (`reprendre({ forcer: true })`) ou « Nouvelle partie »
  (`abandonnerReprise()` : `join` avec reprise puis `leave`, sans que la page entre dans la partie).
  Un coéquipier y joue encore (#842) : l'écran le dit d'abord, avec les deux mêmes choix, et rien n'est quitté ; de même avec `?nvnouvelle=1`. Portail : une étape
  en cours propose dans sa présentation (#602) « Reprendre » et « Nouvelle partie » (lancement avec `?nvnouvelle=1`, lu une fois par
  la librairie, qui quitte la partie gardée, puis retiré de l'adresse). WorldTrip garde le retour silencieux
  (`inactivite: 900`, missions solo reprises sans l'entrée, même des heures après : `repriseEnAttente().seul`, #809).
- **Un seul onglet actif** (#540, partie 2/2, librairie 0.76.0, sur le verrou de #506) : la reprise refusée par le
  verrou rend null (plus d'erreur) et met l'état à `ailleurs: true` (`partie.ouverteAilleurs()`), comme une création ou
  une entrée refusée (`JEU_OUVERT_AILLEURS`) ; l'entrée commune affiche l'écran **`ailleurs`** (« Le jeu est ouvert dans
  un autre onglet ») avec **« Jouer dans cet onglet »** (`partie.jouerIci()`) : le verrou est pris à l'autre onglet
  (Web Locks `steal`), qui se retire sans quitter la partie côté serveur ni effacer la reprise (journal
  `partie.ailleurs`), puis **recharge sa page** (option `retrait: 'recharger'` par défaut ; `'etat'` : le jeu gère
  lui-même `etat.ailleurs`) et affiche à son tour l'écran `ailleurs`. Aucun jeu modifié : tous montrent leur accueil
  quand `reprendre()` rend null. Le verrou est vérifié **avant** le délai d'inactivité, et `abandonnerReprise()` lève
  `JEU_OUVERT_AILLEURS` au lieu de quitter la partie jouée dans l'autre onglet (avec `?nvnouvelle=1`, `reprendre()` rend
  alors null, `ailleurs: true`).
- **Sortie pendant le jeu** (#532) : chaque jeu multijoueur a un bouton « Quitter la partie » en cours de partie (Malle
  à ranger, Archives oubliées, 7 différences : outils du jeu ; quiz « Quitter » ; Dévoilement « Abandonner » ; WorldTrip
  « Quitter le groupe » au menu, le voyage continue seul).
- **Mode borne** : pas de retour. Rien n'est gardé sur l'appareil (`memoriser: false`) et le joueur suivant est un
  autre visiteur ; une page rechargée en borne repart de l'accueil.

### Éléments conjoints (#258)

- `x-navinum.epreuve.conjoint = { joueurs, fenetre, delai?, champ? }` (`Conjoint::reglesConjoint()`) : l'élément n'est
  trouvé que quand `joueurs` joueurs distincts ont donné la bonne réponse dans `fenetre` ms. Les activations en
  attente sont dans la ligne de la partie (`epreuve.attentes`, rang → `[{ joueur, a }]`), écrites sous le verrou de la
  partie : **jamais** dans une propriété de service (mode worker de FrankenPHP). Horloge du serveur seulement
  (`ClockInterface`), aucune heure du client. `joueur` y est l'**identifiant du visiteur**, pas son rang, qui se décale quand un
  autre s'en va (#628) ; il n'est jamais publié (`Conjoint::attentesPubliques()` rend le rang). Les activations d'un joueur
  parti sont écartées (`Conjoint::valables()`).
- `verifier` : bonne réponse à un élément conjoint pas encore réglé → `Conjoint::activer()` (purge de la fenêtre, règle
  du joueur déjà compté, petit groupe, compté sur les joueurs présents (`Retour::presents`, #276) : même joueur après `delai` ms) ; incomplet → réponse `attente`, rien de révélé ;
  complet → `Verdict::jouer()` comme d'habitude. Publication `epreuve.attente` après l'enregistrement.
- Tests : `PartieConjointTest` (Archives oubliées : deux leviers ; quiz d'équipe « appuyer ensemble » ; départs et retour),
  `EpreuveTest` (règles, fenêtre, petit groupe).

### Tirage par lots et éléments passés (#345)

- `x-navinum.epreuve.tirage = { lots, propositions?, distinct? }` (`Tirage::reglesTirage()`, lu par `resoudre()`) ;
  le tirage a lieu au `start` (`Tirage::tirer()`, `Random\Randomizer` au générateur sûr par défaut, une graine
  `Mt19937` dans les tests) et son résultat est gardé dans la partie (`epreuve.lots`) : rien n'est retiré à chaque
  appel. Les rangs restent ceux de la liste de la configuration ; `Tirage::joues()` / `joue()` disent ce qui est de la
  partie, le contrôleur écarte les autres (`nonTires()`) de `verifier` et `indice`.
- `distinct` : répartition par chemins augmentants (`repartir()`, `placer()`), au hasard mais exacte : elle échoue
  seulement si aucune répartition n'existe (le démarrage est alors refusé, 400 `VALIDATION`).
- `propositions` : bonnes réponses du lot (comparateur `egalite`), mélangées indépendamment de l'ordre des éléments :
  le lien élément → réponse n'est jamais publié.
- `passer: true` : `Verdict::passer()` ; partagée → `epreuve.passes` (rang → `{ joueur, a, revele }`), sinon
  `players[].resolus` et `players[].passes`. `resolu()` et `fini()` comptent les éléments passés ; `terminer()` ne
  compte que les trouvés pour `gagne` ; le score contrôlé (`trouvesEquipe`) ne compte pas les passés.
- Avec un tirage, une réponse fausse qui vise un élément est aussi comptée **par élément** (`epreuve.erreurs`, rang →
  nombre, #348). `Tirage::lotsTrouves()` en déduit, pour une épreuve partagée, les lots tout trouvés par le groupe et
  ceux trouvés sans aucune erreur : valeurs `lotsTrouves` et `lotsSansErreur` des règles `scoreSession` (null sans
  tirage ou sans partage).
- Tests : `PartieTirageTest` (la malle à ranger : lots, propositions, rangs non tirés refusés, objets passés à la fin
  du temps, rien de secret publié ; option absente ; tirage impossible), `EpreuveTest` (graine, sans remise,
  propositions, réponses distinctes, passer partagé ou non, prérequis non tiré).

### Épreuves enchaînées dans une même partie (#467)

- Déclaration `x-navinum.partie.enchainement: true` (racine du `configSchema`), lue au lobby
  (`ConfigurationPartie::enchainement()`, `Enchainement::declare()`) et gardée dans la partie (`session.enchainement`,
  publiée). `Deroulement::terminer()` ne passe plus la partie à `finished` quand elle est active : l'épreuve est figée
  (`epreuve.fin`), la partie reste `playing` (donc rien à changer pour la présence, les signaux, l'état partagé, les
  messages vocaux, le retour ni « En partie » du portail).
- `POST /api/session/{id}/epreuve` (`PartieEpreuveController::epreuveSuivante()`, contrôles communs `parLeLeader()`) :
  `Enchainement::suivante()` archive l'épreuve finie dans `session.epreuves` (50 au plus : rang, clé, résultat,
  gagnant, fin, scores par libellé), efface `indicesVus` et `passes` des joueurs, redémarre l'épreuve
  (`Deroulement::demarrer()` remet `score`, `erreurs`, `indices`, `resolus`, `essais`) avec `rang` +1 et son `debut`,
  puis la répartition est refaite (`repartir()`). Le tirage passe par `lancerEpreuve()`, commun avec `start`.
- `POST /api/session/{id}/terminer` : `Enchainement::terminerPartie()` (épreuve en cours terminée, puis `finished`).
  Sans appel, `LecturePartie::estFinie()` libère le groupe après `ABANDON_DELAY` comme pour toute partie en cours.
- Gamification : `SessionScoreVerifier` lit l'épreuve courante (en cours ou juste terminée), `duree` depuis
  `epreuve.debut`, et ajoute `epreuveRang`. Résultat envoyé en retard (#481) : `suivante()` garde aussi les 3 dernières
  épreuves telles qu'à leur fin (`session.epreuvesRecentes` : épreuve, score / erreurs / indices des joueurs, éléments
  partagés ; retiré par `publique()`) ; un événement qui nomme une autre épreuve (`payload.epreuveRang`) est jugé sur
  elle si elle a fini depuis moins de `Enchainement::RETARD_MAX` (10 min), sinon rien n'est compté.
- Résultat envoyé deux fois (#563) : `SessionScoreVerifier::uneFois()` traite l'événement sous le verrou de la partie et
  garde la réponse dans l'épreuve (`epreuve.recus`, visiteur → type → réponse ; retiré par `publique()`, suit
  l'épreuve figée). Le même envoi reçoit cette réponse, sans XP, médaille, journal, publication ni webhook de plus.
  Toute partie avec une épreuve, enchaînée ou non (#577) ; avant la fin de l'épreuve, seulement si l'envoi a rapporté.
- Tests : `PartieEnchainementTest` (quiz à manches fictif : sans déclaration inchangé, manche finie sans fin de
  partie, refus non-leader / épreuve en cours / pointeur invalide / lobby, gamification par manche, reprise ;
  WorldTrip : deux missions à la suite), `JeuWorldTripVoyageAPlusieursTest` (#481 : fin de mission envoyée en
  retard ; #563 : résultat envoyé deux fois, aussi dans `PartieEnchainementTest`) ; librairie : `library.test.cjs`
  (#467, #563).

### Indices progressifs en texte (#259)

- `Indices::indicesTexte()` lit à **chaque demande** les textes dans la configuration (champ `indices` ou celui de
  `x-navinum.epreuve.indices`), seulement s'ils sont secrets ; ils ne sont jamais copiés dans l'état de la partie avant
  d'être révélés. `Indices::indiceTexte()` : progression par joueur (`players[].indicesVus`) ou commune
  (`epreuve.indices`, textes révélés publiés avec `reste`, le nombre d'indices encore disponibles) avec `equipe` dans
  une épreuve partagée ; compte `indices` +1.
- `PartieEpreuveController::indice()` : `{ element? }` ; zone élargie d'abord (comportement d'origine), puis texte.
- Tests : `PartieIndicesTest` (Archives oubliées : indices d'équipe, ordre, fin de liste, rien d'exposé avant la
  demande ; quiz : chacun les siens ; liste non secrète ignorée ; élément verrouillé) ; zone : `PartieTrouvaillesTest`.

### Indice de coopération (#283)

- `Cooperation::cooperation()` : déduit à chaque publication (`LecturePartie::publique()`, `players[].cooperation`),
  rien de stocké en plus. +1 par élément réparti partagé (`repartition.partages`, pointeur sous `<cle>/<rang>/`) avant
  la résolution de l'élément `rang` ; +1 par élément conjoint résolu dont le joueur est un des `participants` (au moins
  deux). Les participants sont gardés dans la résolution (`Conjoint::noterParticipants()`, au moment où l'élément
  conjoint est trouvé, car les attentes s'effacent alors). 0 pour une partie d'un seul joueur. Les signaux ne comptent
  jamais.
- Tests : `EpreuveTest` (règles), `PartieArchivesEnigmesTest` (partage utile, validation à deux, signal ignoré).
- Gamification : `cooperation` du joueur est reprise par `SessionScoreVerifier` pour les événements `scoreSession`
  (règle `cooperation >= …`, voir `gamification.md`).

### Informations réparties (#257)

- `App\Partie\Repartition` (logique pure) : `elements()` parcourt schéma et configuration et retient les éléments des
  listes **secrètes** déclarées `x-navinum.repartition` (pointeur → valeur ; une liste publique est ignorée) ;
  `demarrer()` les attribue en tourniquet aux visiteurs (dans l'ordre des joueurs) au `start`. La partie garde
  `repartition = { attribution: { pointeur: [visiteurs] }, partages, absence, absents }` : **jamais le contenu** d'un
  élément non partagé (relu dans la configuration à chaque `GET …/part`), et `publique()` remplace le tout par
  `{ total, absence, partages }`.
- Redistribution (copie : l'absent qui revient garde sa part) : au `leave`, et à chaque `GET …/part` en partie, après
  lecture de la présence par le serveur (`App\TempsReel\Presence` : API des abonnements du hub intégré, jeton
  d'abonnement limité au topic, délai 1 s ; hub muet → rien ne change). Un élément dont aucun détenteur n'est là va au
  présent qui en détient le moins. `partie.part` → `{ joueurs }` (noms) prévient, sans contenu ; la librairie relit
  aussi la part quand un nom quitte sa liste de présence (tout de suite, puis après `absence` s).
- Tests de non-fuite : `PartieRepartitionTest` (réponses des autres joueurs, état de la partie, configuration publique,
  toutes les publications Mercure).

### Champs secrets et vérification par le serveur (#98, simplifié)

- Dans le `configSchema`, un nœud `"x-navinum": { "secret": true, "verification": { "type": "zone"|"egalite", … },
  "revele": [champs] }` n'est **jamais envoyé au navigateur** : `ConfigSchema::sansSecrets()` le retire du contexte de
  lancement, de la configuration autonome et des mises à jour à chaud (`Interactif::configurationPublique()`). Un secret
  ne peut pas avoir de `default` non vide (le manifeste est public) : l'import le refuse.
- **Un seul parcours du schéma** (#589, `App\Service\ParcoursSchema`) pour toutes les options de champ (`secret`,
  `epreuve`, `repartition`, `titre`, `variables`…), les textes `navinum-texte` et les images `navinum-media` (#594) :
  `properties`, `items`, `additionalProperties`, et les `$ref` internes de ces endroits, y compris récursives. Une option déclarée ailleurs est
  refusée à l'import (`ConfigSchema::erreursSecrets()`). Une nouvelle option se lit avec `enfant()`, `enfants()` (avec une
  valeur) ou `declarations()` (sans valeur), jamais en lisant `$schema['properties']` soi-même. Même parcours dans
  l'admin (`assets/admin/schema.js`, vues JSON masquées, aperçu du jeu), mêmes cas de test (`tests/Fixtures/parcours-schema.json`) : à
  changer ensemble.
- La partie retient d'où vient sa configuration (`source` : id du lancement ou de l'interactif, jamais le jeton).
- **Une partie garde ses réglages du début à la fin** (#821). Au départ (`start`), le serveur garde `{ schema, config }`, secrets compris,
  dans `partie.reglages`, à part de `donnees` (lues et réécrites à chaque geste). L'état n'a que leur clé, au hasard : `session.reglages`,
  absente dans le lobby, qui suit les réglages du moment. Réponses, indices, parts réparties, niveaux de difficulté, seuils `medailles.*`,
  découvertes et résultats jugés plus tard se lisent dans ces réglages ; toujours passer par `ConfigurationPartie::resoudre($session)`,
  jamais par le lancement. Une nouvelle partie du groupe prend les nouveaux ; tout est effacé avec la partie.
  - **Page rechargée** : `GET /api/launch/{jeton}?reglages=<clé>` et `GET /api/interactifs/{id}/configuration?reglages=<clé>` rendent les
    réglages de la partie tant qu'elle est en cours, dans le même interactif et la même étape, sans secret (ceux du schéma gardé et ceux du
    schéma actuel) ; sinon ceux du moment, sans erreur, avec `reglages: null`. La librairie s'en charge.
  - **Reste au moment présent** : les messages vocaux (un musée qui les coupe les coupe tout de suite) et le mode borne de l'appareil.
  - Une partie déjà commencée au moment de la mise en ligne de #821 n'a pas de réglages gardés : elle suit ceux du moment, comme avant.
  - **Limite** : une page ouverte **avant** un enregistrement, dans un jeu qui n'écoute pas `ctx.onConfigChange()`, montre les anciens réglages
    jusqu'à son rechargement, alors que la partie qu'elle lance prend les nouveaux (c'était déjà le cas).
- `App\Partie\ConfigurationPartie` retrouve la configuration, `App\Partie\Verification` compare (`egalite` : valeur ; `zone` : point
  dans un cercle + `tolerance`), les classes de `src/Partie/Epreuve/` appliquent les règles, **communes à tous les
  jeux** et réglées par `x-navinum.epreuve` (partage, essais, nombre, mode, durée ; voir le contrat de lancement).
  Routes : `start` avec `epreuve` (pointeur JSON), `verifier` (avec `element` pour viser un élément), `indice`, `fin`.
- **Élément visé obligatoire** (#590, `Verdict::elementRequis()`) : quand chaque joueur a ses propres essais
  (`partage: false` et `essais`), avec ou sans temps limité, chaque réponse de `verifier` indique son `element`. Sans lui :
  400 `VALIDATION`, ni erreur ni essai compté. Règle lue dans la partie, donc fixée au `start`. Concernés : le quiz et le
  modèle, qui l'envoient toujours ; les autres épreuves (partagées, ou à essais illimités) acceptent une réponse sans
  élément. Tests : `PartieElementRequisTest`, un scénario dans `QuizVerifieTest` et `ModeleInteractifTest`.
- **Où est chaque règle de l'épreuve** (`App\Partie\Epreuve\…`, #368) : fonctions pures sur le tableau de la partie
  (ni base, ni horloge propre, rien de gardé entre deux requêtes) ; une nouvelle règle va dans la classe de son
  domaine, ou dans une nouvelle classe du dossier si elle n'entre dans aucune (moins de 300 lignes par fichier).

  | Classe | Règles | Méthodes |
  |---|---|---|
  | `Regles` | lecture de la configuration : éléments, `partage`, `essais`, `nombre`, `mode`, `duree` | `resoudre()`, `MODES` |
  | `Deroulement` | démarrage, état ajouté à la partie, modes, échéance, fin, victoire | `demarrer()`, `enCours()`, `echue()`, `fini()`, `terminer()`, `victoire()` |
  | `Verdict` | réponses, essais, éléments réglés, `passer` | `chercher()`, `jouer()`, `elementRequis()`, `passer()`, `resolu()`, `resolus()` |
  | `Tirage` | `tirage` (#345), lots trouvés (#348) | `reglesTirage()`, `tirer()`, `joues()`, `joue()`, `lotsTrouves()` |
  | `Dependances` | `requiert` (#256) | `dependances()`, `verrouilles()`, `verrouille()` |
  | `Conjoint` | `conjoint` (#258) | `reglesConjoint()`, `requisConjoint()`, `activer()`, `noterParticipants()` |
  | `Limite` | `limite` (#586) : temps par élément, tolérance, réponse hors délai | `regle()`, `active()`, `commence()`, `depassee()`, `horsDelai()`, `regler()` |
  | `Indices` | `indices` (#259), compte des indices | `indicesTexte()`, `indiceTexte()`, `compterIndice()` |
  | `Cooperation` | indice de coopération (#283) | `cooperation()` |

  Appelants : `Api\PartieEpreuveController` (routes `start`, `verifier`, `indice`, `passer`, `commencer`, `fin`),
  `SessionController` (départ d'un joueur) et `SessionScoreVerifier` (score contrôlé). Tests :
  `tests/Unit/Partie/EpreuveTest.php` et les `Partie*Test` fonctionnels ; garde-fou `EpreuveDecoupeTest` (300 lignes au
  plus par fichier, classes finales sans propriété, méthodes statiques).
- **Socle générique** : le moteur (`src/Partie`, contrôleurs des parties, gamification, portail, `ConfigSchema`, module
  `multijoueur`) ne contient aucun nom ni comportement propre à un jeu (vérifié par
  `tests/Unit/Partie/SocleGeneriqueTest.php`) ; un besoin d'un jeu devient une option générique de la déclaration. Les
  tests, eux, ont un scénario par jeu.
- **Titre d'une étape** (portail, QR codes) : champ `titre` de l'étape (#464, saisi dans l'admin, hors
  configuration) ; sinon une liste du `configSchema` peut déclarer `"x-navinum": { "titre": "<champ>" }` : si la
  configuration n'en contient qu'un élément, l'étape s'appelle « <premier mot de l'interactif> : <champ> » (le quiz le
  déclare sur `themes`, champ `libelle`) ; sinon le libellé de l'interactif. Une clé `titre` de la configuration
  n'est jamais lue pour cela : elle n'existe que si le `configSchema` la déclare comme réglage du jeu (la malle).

### 7 différences (#100)

**Emplacement :** `public/interactifs/01a2240c-0aaa-7209-9a74-ca602ee32fd1/` (**build**, ne pas modifier à la main) ;
sources React + Vite dans `interactifs/sept-differences/` (`npm run build`, voir son README). C'est le premier interactif
construit : React est embarqué par Vite (plus d'unpkg ni de Babel dans le navigateur), la librairie et le thème restent
servis par Navinum. La CI reconstruit et vérifie que le build publié correspond aux sources.

- **Ergonomie téléphone** (1.6.0, #427, partie 3/4) : score façon arcade sous l'en-tête commun (trouvées, temps qui
  rougit sous 20 s, mauvais clics), une ligne d'annonce réservée (aucun saut quand un résultat s'affiche), outils (zoom,
  indice) en boutons-icônes ronds : sous les images en portrait, dans une bande à gauche en paysage. Le titre de
  la scène n'est plus affiché pendant la partie sur téléphone (il reste lu par les lecteurs d'écran).
- **Écran de fin** (1.8.0, #453) : posé sur les images depuis la 1.14.0, après 1,5 s où elles restent seules ; « Revoir les
  différences » le replie (images et repères, zoom), « Voir mon résultat » le ramène (pas de
  liste « Ce que tu as découvert » ; les anecdotes restent dans la configuration mais ne sont plus montrées), et le jeu tient dans
  l'écran sans défilement, ordinateur compris : résultat, points en compteur arcade (`api.arcade`,
  barème de la règle d'XP : 10 par trouvaille, -2 par mauvais clic, -5 par indice), trouvées (les siennes en course à
  plusieurs, celles du groupe sinon) et durée de la partie (heures du serveur), classement à plusieurs avec les points,
  puis « Rejouer » (« Joueur suivant » en borne, qui ramène à la saisie du nom) et « Autres jeux » (portail hors
  lancement). Gains sous les boutons (rien ne se décale à leur arrivée), résultat annoncé (`role="status"`), focus sur
  le premier bouton. Jouée seul (1.10.0, #503) : panneau « Rejouer avec d'autres » à la place des boutons. Logique pure : `bilanFin()` et `pointsJoueur()` (`src/logique/partie.js`, testées).
- Deux images côte à côte (l'une sous l'autre sur mobile), zoom (boutons, pincement autorisé), toucher une différence sur
  l'une ou l'autre ; repères trouvés = cercle + numéro (pas seulement une couleur), indice = cercle en pointillés.
- **Au clavier** (#233) : chaque image prend le focus (`role="application"`), les flèches déplacent un viseur commun aux
  deux images (5 % de l'image par appui, Maj : 1 %, Origine : centre), Entrée ou Espace désigne le point ; position
  (« Viseur en haut à gauche : 10 % … ») et résultat annoncés par `aria-live`. Logique dans
  `src/logique/viseur.js` et `src/logique/partie.js`, testée par `npm test`.
- **Niveaux** (#166) : chaque scène a un `niveau` (`facile` par défaut, ou `difficile` : 7 petits détails discrets,
  rayon 7 à 30 px, images retouchées par `interactifs/sept-differences/outils/retouches.py`). Le choix de la scène, au
  lancement, propose le niveau ; aucune règle de jeu dans le socle, ce sont des scènes de plus dans la configuration.
- Modes `course` (le premier qui trouve marque, la différence se dévoile chez tous) et `cooperatif` (tout trouver avant
  l'échéance) ; chrono commun (`duree`, échéance absolue du serveur, `api.horloge`) ; mauvais clics et indices comptés
  par le serveur et retirés de l'XP ; anecdote dévoilée à chaque différence.
- Médailles « Œil de lynx », « Éclair », « Esprit d'équipe » (règles du manifeste, seuils `medailles.*` réglables dans la
  configuration) ; illustrations dans la médiathèque.
- Données : jeu `data/jeux/sept-differences` (interactif, deux scènes avec leurs 7 différences secrètes, exposition
  « Œil de lynx au musée », parcours course et coopératif, médailles). Images générées par IA (FLUX.2 Klein), puis
  composées : image d'origine = médiane des retouches, image modifiée = zones changées collées (zones vérifiées à l'œil).
  Deux scènes de plus (#409), des tableaux du domaine public retouchés par `outils/retouches.py`, sont dans le jeu de données
  `passion-cuisine`, six dans `passion-faune-marine` (#738) et cinq dans `passion-peintres` (#739) (`JeuPassionTestCase`, commun aux jeux « passion », compare leurs
  pixels hors des zones). Les deux images d'une scène sont des champs
  `navinum-media` (1.12.1, #631) : médiathèque, ou fichier du dossier du jeu.
- **Éditeur des scènes et des zones dans l'admin (1.7.0, #412)** : onglet « Éditeur du jeu » de la configuration
  (`x-navinum.editeur`, `"secrets": true` pour voir les zones) : images de la médiathèque, zones posées et déplacées
  à la souris, au doigt ou au clavier, contrôle, aperçu jouable sans partie ni score. Détails : README du jeu et kit.

### Mini-jeux (#746)

- **Principe** : des jeux d'environ une minute, chacun un interactif à part entière, jouable depuis le portail. Leur cœur (règles, dessin,
  cartes) est dans le paquet partagé `interactifs/mini-jeux`, importable sans copie par un autre jeu ; options de `monter()` et
  morceaux communs : `interactifs/mini-jeux/README.md`.
- **Lever de rideau** (`interactifs/lever-de-rideau`) : attraper ce qui tombe, éviter les pièges. Seul, sans partie ni épreuve. Décor, objets,
  pièges, artistes, durée et vitesse sont réglables. 50 XP à la réussite (découverte `spectacle.reussi`).
- **Rayon de soleil** (`interactifs/rayon-de-soleil`, #851) : renvoyer un rayon avec un miroir pour allumer des vitraux. Image à révéler, forme des fenêtres, rayons,
  vitesse et part à éclairer réglables. 50 XP à la réussite (découverte `vitraux.allumes`).
- **La tour du sonneur** (`interactifs/tour-du-sonneur`, #644) : grimper une tour carrée qui pivote, avant la nuit, pour sonner la cloche. De un à quatre étages, chacun avec
  son décor, ses pigeons, ses gouttes et ses planches qui cèdent. Boutons à l'écran ou clavier. 50 XP à la réussite (découverte `cloche.sonnee`).
- **Cartons percés** (`interactifs/cartons-perces`, #867) : percer les cartons d'un métier à tisser, ligne après ligne, pour faire apparaître un dessin en soie. Dessin, couleurs, rythme et
  part à réussir réglables. Cases à toucher ou clavier. À la réussite, une image plus fine remplace l'étoffe et cligne de l'œil : celle des réglages (`imageFin`, `imageFinClin`), sinon le lion du jeu. 50 XP à la
  réussite (découverte `etoffe.tissee`). WorldTrip sait l'ouvrir comme étape (`cartons-perces`).
- **XP d'un mini-jeu joué seul** : une fois par jour et par joueur, même en relançant le jeu (`parJour`, #854, `gamification.md`). L'écran de fin n'annonce pas de points.
- **Dans une mission de WorldTrip** (#850) : étape `mini-jeu`, voir « WorldTrip ».
- **Jeu de données** : `mini-jeux`, exposition « Les petits jeux », une étape par mini-jeu.

### Dévoilement (#177)

**Emplacement :** `public/interactifs/579aa144-dca7-4ed9-bb5a-c82d218a5154/` (**build**, ne pas modifier à la main) ;
sources JavaScript sans framework + Vite dans `interactifs/devoilement/` (créé avec `bin/nouvel-interactif`), tests de
la logique par `npm test` (Node, lancés par la CI avant le build).

- Jeu **à plusieurs** de capture de zones (1.7.0, #333 ; solo jusqu'en 1.6.0) : chaque mineur circule sur les bords
  dévoilés, trace une ligne dans le voile, et chaque morceau fermé sans **rôdeur** est capturé (diffusion sur une grille de 160 × 100, calculée seulement à la
  fermeture). Ennemis : rôdeurs (étoiles, coupent le tracé), gardiens (carrés, sur les bords), traqueur (triangle,
  remonte le tracé) ; **mèche** si le curseur s'arrête dans le voile. Bonus et pièges pris en les touchant avec le
  curseur ou en les entourant.
- **À plusieurs** (1.7.0, #333, logique ; graphisme en 1.7.1) : `etat.joueurs[]` dans
  `src/logique/moteur.js`, 2 à 6 mineurs, jamais seul : seul, le joueur affronte un bot (1.8.0, #334, voir « Bot »
  plus bas) ; à plusieurs, chacun sur son téléphone (1.10.0, #335, voir « Réseau » plus bas).
  - **Départs** (`departs(n)`) régulièrement espacés sur le pourtour : le joueur 1 au milieu du bord haut, puis dans le
    sens des aiguilles d'une montre (à 2 : milieu haut et bas ; à 4 : milieu de chaque bord).
  - Une zone fermée revient à celui qui la ferme : `grille.proprietaires` (rang + 1 par case), surface par joueur.
    `grille.traces` retient à qui est chaque case de tracé en cours.
  - **Contact** : un mineur qui entre dans le tracé en cours d'un autre (il est arrêté net), ou une capture dont la
    zone traverse ce tracé, allume une **mèche de contact** au début du tracé touché ; elle le remonte à la vitesse de
    la mèche d'arrêt, même quand le mineur avance. Refermé à temps : sauvé ; sinon une vie en moins, retour au bord.
    L'auteur du contact ne perd rien. La diffusion de la capture traverse les tracés des autres ; si un tracé effacé
    était dans la zone d'un autre, ses cases reviennent dévoilées à ce dernier.
  - À zéro vie, le joueur est **éliminé** de la manche (il garde sa surface) ; **vies remises** à chaque manche.
  - **Fin de manche** : objectif atteint (bonus de fin à chaque joueur en jeu), temps limite, ou dernier joueur en jeu
    (`etat.fini` = `objectif`, `temps`, `dernier`) ; événement `fin` avec le **classement à la surface** (ex aequo au
    même rang). Plus de « partie perdue » : tout le monde passe au cartel, au quiz, puis à la manche suivante.
  - Ennemis moins nombreux à plusieurs humains : `rodeursAPlusieurs`, `gardiensAPlusieurs` par niveau (par défaut la
    moitié, arrondie au-dessus). Seul face au robot, tous ceux du niveau (1.17.3 ; avant, le robot comptait et les
    niveaux 2 à 5 avaient les mêmes ennemis) ; gardiens partis du milieu d'arcs égaux du pourtour, entre les départs (`departsGardiens`,
    1.7.2), jamais sur un mineur. Gel : pour tous ; ralenti, brouillard, pinceau, bouclier, vie : pour celui qui les
    prend.
  - **Gardien englobé par une capture** (1.8.0, décision du porteur) : il est replacé sur le bord **le plus éloigné du
    mineur qui a capturé** (`bordLePlusLoin`), à plus de 12 cases des autres mineurs et des gardiens déjà replacés
    quand c'est possible (`DISTANCE_GARDIEN_REPLACE`). Avant, il revenait au bord le plus proche, souvent sur le mineur,
    qui perdait une vie sans recours.
  - **Couleurs des joueurs** (six : corail, lavande, bleu, rose, vert, sable) : palette `theme`, celles du thème
    Navinum (`--nv-joueur-1` à `6`, #332, lues par `api.theme.variables()` ; `couleursJoueurs(palette, variables)`) ;
    palettes `parchemin` et `nuit`, les leurs (`COULEURS_JOUEURS` de `palette.js`, qui garde aussi les couleurs de
    secours de `theme`). Les couleurs propres au jeu sont à ΔE ≥ 35 (`ecartCouleurs`, CIELAB) du voile, des bords, du
    tracé, de la mèche, des ennemis et des objets, et à ΔE ≥ 25 des autres joueurs ; celles du thème, à ΔE ≥ 30 des
    pièces du plateau dans les variantes nuit et sable (`tests/palette.test.js` lit `public/theme/navinum.css`).
  - **Repères des joueurs** (1.7.1) : la couleur seule ne suffit jamais. Sur le plateau, chaque mineur a une ellipse
    de sa couleur à ses pieds, une **étiquette à son initiale** au-dessus de la tête (ronde pour un humain, **carrée
    pour un bot** ; à côté de la tête le long du bord haut), son tracé à sa couleur, la pose « inquiet » quand son
    tracé est touché ; il est dessiné entier dans le cadre, comme les gardiens. Initiales sans doublon
    (`initiales(noms)`, `src/logique/joueurs.js` : « M1 », « M2 » si deux noms commencent pareil). Chaque zone
    capturée garde une **teinte de 30 %** de la couleur de son propriétaire, visible aussi sur l'image entière en fin
    de manche.
  - **Panneau** (1.7.1) : une carte par joueur (pastille à l'initiale, nom, « robot », % dévoilé, vies ; la sienne
    soulignée de sa couleur, contour or quand son tracé est touché, estompée si éliminé), son score, une
    **jauge commune empilée** par couleur (`partsDevoilees`) avec la marque de l'objectif. Annonces dans une zone
    `role="status"` (« Pioche a touché ton tracé. Referme-le avant que la mèche te rattrape. »).
  - **Fin de manche** (1.7.1) : sur l'image dévoilée aux teintes des joueurs, le **classement** (rang, initiale, nom,
    % dévoilé, vies perdues, points de la manche, cause de la fin), le total cumulé, puis « Voir le cartel » (cartel
    et quiz, chacun pour soi). **Fin de partie** : classement au total des scores.
- **Bot** (1.8.0, #334, parties 2/3 et 3/3) : seul, le joueur affronte un mineur animé par sa page, branché sur le moteur
  comme un joueur de plus (`src/logique/bot.js`, logique pure : `decider()` rend à chaque pas la direction tenue, même
  vitesse et mêmes règles, il ne lit que ce qu'un joueur voit). Déclaré par `x-navinum.bot` du manifeste (noms
  « Pioche », « Lanterne », « Burin », « Fouine », jamais celui du joueur ; niveaux `facile`, `moyen`, `difficile`),
  lu dans le manifeste rendu par `api.configuration.charger()` ; niveau réglé dans l'admin par placement
  (`niveauBot`, facile par défaut, pris en compte à la manche suivante). Il n'envoie aucun événement : ni XP ni
  médaille pour lui (scénario PHP : `tests/Functional/JeuDevoilementTest.php`). Le serveur l'ajoute aussi aux parties
  en groupe d'un seul joueur (#332), pour le réseau (#335).
  - Boucle : à l'abri sur un bord → cible → tracé → retour. Cible : rectangles candidats notés par la capture simulée
    (vrai `fermerTrace` sur une copie de la grille) contre le danger (rôdeurs, gardiens à la fermeture, traqueur,
    **autres mineurs** à `MENACE_MINEURS` de leur vitesse) ; abandon et retour par le plus court si un danger
    approche ; tracé touché par un autre (mèche de contact) : refermer par le plus court.
  - **À plusieurs** (1.9.0, partie 3/3) : il ne marche jamais sur un tracé adverse sauf pour l'attaquer. Attaque
    (`attaque` du niveau) : facile jamais (il écarte aussi les zones qui engloberaient un tracé adverse) ; moyen au
    passage (tracé adverse juste à côté de lui) ; difficile aussi de loin, en longeant le bord sans gardien jusqu'à un
    tracé adverse d'au moins 6 cases.
  - Trois niveaux = mêmes règles, réglages différents (`NIVEAUX_BOT` : réaction, pause, taille des zones, marge,
    arrêts et distractions voulus, pièges, bonus).
  - **Sans à-coup** : le choix d'une cible (une capture simulée coûte environ 0,3 ms) est un générateur
    (`chercherPlan`) avancé de `CALCULS_PAR_SECONDE` (480) captures simulées par seconde au plus, pendant la pause du
    bot sur son bord ; seule la fuite devant un gardien calcule tout de suite, depuis sa seule case. La boucle du jeu
    découpe les images longues en pas de 1/60 s au plus (le moteur n'avance jamais un mineur de deux cases d'un coup).
  - Outils : `outils/simulation.js` (`jouerPartie` : manche entre bots et mineurs immobiles, en Node ;
    `jouerEnParallele` sur les cœurs), `npm run tournoi` (statistiques par niveau, pour régler les niveaux sur des
    chiffres ; `--duels` : niveaux face à face), `outils/essai-bot.html` (essai à l'œil avec `npm run dev`, hors du
    build). Tests : `tests/bot.test.js`. Comment un jeu anime son bot : kit du développeur, « Animer le bot ».
- **Réseau** (1.10.0 et 1.11.0, #335) : plusieurs joueurs, chacun sur son appareil. Logique pure dans
  `src/logique/reseau.js` (`tests/reseau.test.js` : deux moteurs jouent la même manche comme deux appareils).
  - **Salle d'attente** `api.multijoueur` (hors mode borne, qui garde un joueur et son bot sur la borne) : créer une
    partie (groupe privé ; niveau de départ = option `niveau` de la partie, celui à reprendre de l'hôte ou le premier),
    la rejoindre par code ou lien d'invitation ; joueurs avec couleur, initiale et place de départ ; seul, le bot et son
    niveau (le serveur l'ajoute au départ, #332 ; la page l'anime) ; « Commencer » par l'hôte. Réglage `joueursMax`
    (1 à 6, 6 par défaut), imposé par le serveur ; en paysage court, joueurs à gauche, boutons à droite, sans défiler.
  - **Positions** par les signaux éphémères (#255), type `mineur` : les coins du chemin (changements de direction) et
    la position, au plus un signal par intervalle (250 ms, donc 4 par seconde), rien à l'arrêt ; une vie perdue est un
    point « saut ». Chez les autres, le mineur **distant** suit ce chemin par le moteur, à sa vitesse (jusqu'à 2 fois
    plus vite pour rattraper un retard) : même tracé, mêmes captures. Ses contacts d'ennemis, sa mèche et ses vies sont
    décidés par son appareil (moteur : `distant`, `replacerDistant`, `changerVies`). Le saut ne se déduit jamais de la
    distance parcourue en une image (plusieurs cases sur un appareil lent).
  - **Ennemis simulés par l'hôte** (premier présent, `partie.arbitre()`), leur état (rôdeurs, gardiens, objets, gel)
    ajouté à son signal deux fois par seconde ; ailleurs ils avancent sans hasard entre deux états (`etat.suivi`) et
    aucun objet n'apparaît. **Reprise** : si l'hôte part, le suivant simule à partir du dernier état reçu ; deux hôtes
    à la fois (présence pas encore complète) : celui de rang supérieur cède dès qu'il reçoit l'état de l'autre.
  - **Échéances** à l'heure du serveur (`api.horloge`) : graine commune par manche, départ 3 s après le démarrage,
    temps restant compté depuis ce départ ; l'hôte annonce la fin et l'heure de la manche suivante (50 s plus tard)
    dans l'état partagé `{ manches, fins }` ; les autres terminent une fois joués ses derniers chemins (1,5 s au plus).
    « Commencer maintenant » sur l'attente de la manche suivante (#541) : l'hôte de la partie (leader) avance ce départ
    à dans 3 s pour tous, le joueur seul part dès le chargement. Pause : seul son propre mineur s'arrête.
  - Mesuré sur le serveur d'essai, deux navigateurs (ordinateur, 812 × 375, 640 × 360, 375 × 812) : grilles et
    surfaces identiques sur les deux appareils, mineur distant 2 cases derrière en moyenne, rôdeurs à 0,4 case près en
    moyenne, au plus 4 signaux par seconde et par joueur, 100 octets au plus.
  - **Annonces** (1.11.0, partie 2/2 ; `tests/annonces.test.js`, plusieurs appareils simulés) : chaque appareil est
    seul juge de son mineur. Contact : vu ailleurs, il devient une demande (`t`, avec le début du tracé touché, une
    demande en retard ne vaut rien) ; l'appareil touché allume la mèche et l'annonce (`c`), les autres l'affichent et
    la font avancer. Capture : annoncée avec les rôdeurs vus par celui qui capture (`k`), qui décident de la zone
    gagnée partout (moteur : `annoncerCapture`). Totaux (`s` : surface, score, points de la manche) dans chaque signal,
    le plus récent l'emporte dans n'importe quel ordre (`fusionnerTotaux`) ; le classement attend le dernier signal de
    chacun (`f`, 3,5 s au plus) : même classement sur tous les appareils.
  - **Départs** : `parti` de la partie, ou absent de `presents` plus de 5 s (une page tuée n'envoie rien) : son mineur
    disparaît (`retirerJoueur`), sa surface reste, pas de bot, la manche continue même à un seul joueur ; revenu, il
    reprend au bord (`rendreJoueur`).
  - **Reconnexion** : page rechargée en pleine manche, elle demande la grille (`q` dans son signal) ; le premier
    joueur présent autre que lui écrit un instantané dans l'état partagé (`instantane` : grille, totaux, vies,
    ennemis ; 8 500 caractères au pire cas sur 16 Ko, grille en plages ou sur 3 bits par case en base64, la plus
    courte, #394 ; au-delà de 12 000, « Reprise à la manche suivante » plutôt qu'une autre grille que les autres) ;
    son mineur reste immobile jusque-là (4 s au plus) et ses totaux ne partent qu'après. Numéros des signaux à partir
    du temps écoulé dans la manche (`numeroDeDepart`) : plus grands qu'avant le rechargement, d'où un saut chez les
    autres.
  - Code de la page découpé (relecture de la partie 1) : `src/partie/reseau.js`, `src/ecrans/salle.js`,
    `src/contexte.js`, `src/affichage/dom.js`.
  - Recette partie 2 (serveur d'essai) : à 2, 3 et 4 navigateurs (ordinateur), et à 2 en 812 × 375, 640 × 360 et
    375 × 812 : mèche du joueur touché vue sur chaque appareil, grilles, surfaces, positions et classements identiques
    partout, départ vu par les autres (surface gardée), page rechargée qui retrouve la même grille, au plus 4 signaux
    par seconde et par joueur (115 octets au plus). Test serveur : `PartieSignauxTest`, scénario Dévoilement.
- **Rôdeurs en fuite** (1.3.0, décision du porteur) : si chaque zone fermée abrite un rôdeur, la **plus petite est
  dévoilée quand même** et ses rôdeurs s'enfuient dans la plus grande (traînée d'étincelles, « Le rôdeur s'enfuit ») :
  un tracé dévoile toujours quelque chose, sans retirer d'ennemi. S'il existe une zone sans rôdeur, elle seule est
  capturée, comme avant.
- **Cartel et quiz** (1.2.0) : niveau gagné, le cartel montre titre, légende et anecdote **sans le lieu**, puis un quiz
  (« Dans quelle ville est ce monument ? ») : trois boutons dans un ordre au hasard, **30 s** pour répondre. Une bonne
  réponse rapporte 500 points + 25 par seconde restante, ajoutés au score (depuis #427, affiché par le jeu façon arcade ; `api.bandeau.score` ne fait que le retenir)
  et l'événement `quiz.repondu` (XP, médailles « Petit voyageur » et « Globe-trotteur », célébrées sous l'avatar des coins Navinum).
  La bonne réponse et le crédit de la photo n'apparaissent qu'après la réponse. Configuration : `quiz` de chaque
  niveau (`question`, `reponse`, deux `leurres` ; incomplet : pas de quiz).
- **Gardiens toujours visibles** (1.2.1) : contour clair et halo sombre (un carré doré se perdait sur une image
  dorée), dessinés entiers dans le plateau ; deux gardiens qui se rejoignent dans le même sens se séparent ; le
  plateau se place sous le bandeau Navinum au lancement d'un niveau (le bord haut, où ils patrouillent, y était caché).
- **Plateau maximisé** (1.14.0, #427, partie 2/4, maquette validée du 12/12) : plus de panneau, le plateau prend la
  place, en portrait comme en paysage, sans défilement (`html` en `overflow: hidden` pendant la partie) :
  - **score façon arcade** (`api.arcade`) : chiffres à largeur fixe et vies du joueur en cœurs, en haut entre les coins
    Navinum en portrait, en haut de la colonne de droite (sous l'avatar si la place manque) en paysage ;
  - **progression sous le plateau**, à sa largeur : jauge commune empilée (une part par joueur) avec la marque de
    l'objectif, puis « Dévoilé 42 % / 75 % » et « Manche 3/8 · 1:24 » en chiffres à largeur fixe ;
  - **joueurs** : une puce de 36 px par joueur (pastille, nom, %, vies ; deux colonnes à partir de 4 joueurs, la
    pastille seule en paysage ; sur téléphone en paysage, « (toi) » et « robot » ne sont lus que par un lecteur
    d'écran, pour que le nom tienne, #455) ;
  - **places réservées** : une ligne pour les effets en cours, deux lignes pour l'annonce (trois en paysage), coupées
    au-delà ; rien ne bouge quand un message arrive ;
  - **pause et son** : deux boutons-icônes de 44 px en bas à gauche (en colonne sous le coin Navinum en paysage) ;
  - **joystick commun** (`api.commandes`) en bas à droite, à la place des quatre flèches de 64 px ; masqué pendant le
    cartel, le quiz et la pause ;
  - **en paysage** : bande étroite à gauche pour le coin Navinum (en colonne, règle du thème), plateau sur toute la
    hauteur, colonne de droite (score, joueurs, messages) qui laisse le bas au joystick ; cartel, quiz et pause sur
    tout l'écran hors de cette bande, en deux colonnes ;
  - **en portrait** : classement, cartel et quiz sur tout l'écran, calés en bas, l'image restant visible au-dessus ;
  - **ordinateur et tablette** (≥ 48rem) : plateau à gauche (deux tiers), joueurs, messages et nom du jeu à droite ;
    record personnel seulement à l'accueil et en fin de partie.
- **Pause et son dans le bandeau** (1.4.0, #212) : `api.bandeau.actions` ; sans bandeau, les boutons restent dans le panneau.
  **Depuis 1.13.0 (#427, partie 1/4)**, ils sont toujours dans le panneau du jeu : les coins Navinum n'ont plus d'actions.
- **La pause arrête tout** (1.4.1, #253) : le plateau et ses animations, et aussi le compte à rebours du quiz du cartel
  (`src/logique/chrono.js`, testé : le temps restant est figé puis repris). Elle est possible pendant le niveau et pendant
  le quiz tant qu'il n'a pas de réponse. Le voile commun du thème `nv-voile-pause` est opaque et couvre toute la page
  sous le bandeau, avec un grand bouton ▶ au centre ; le reste devient `inert`. ▶, Échap ou le bandeau reprennent la
  partie. « Abandonner » reste dans le voile pendant le niveau, mais pas pendant le quiz (le niveau est déjà gagné).
- **Curseur toujours sur un bord** (1.2.2) : après une capture qui entoure sa case de zones dévoilées, il rejoint le
  bord le plus proche (`recalerCurseur`) ; il ne traverse jamais l'image déjà conquise (avant, il pouvait y errer et ne
  plus suivre les tracés).
- **Commandes** (1.14.0) : commandes communes `api.commandes` (`src/affichage/commandes.js`) : flèches, ZQSD ou WASD,
  le curseur avance tant qu'une direction est tenue ; au clavier, la dernière touche enfoncée l'emporte
  (`directionCardinale()`, on tourne sans lâcher la précédente) ; joystick tactile en bas à droite. Échap ou page en
  arrière-plan : pause.
- **Nom affiché** : libellé de l'interactif du lancement (admin), sinon celui du manifeste ; jamais en dur.
- **Configuration** (`configSchema`) : `niveaux` (`image`, de type `navinum-media` : par défaut l'image livrée dans
  `images/`, sinon une image de la médiathèque ; le champ `imageLivree` a été retiré en 1.5.0, #183 ; cartel : `titre`, `legende`, `anecdote`, `credit`, `texteAlternatif`, `quiz` ; réglages : `objectif`,
  `rodeurs`, `gardiens`, `rodeursAPlusieurs`, `gardiensAPlusieurs`, `traqueur`, `vitesse`, `vitesseGardiens`, `bonus`,
  `pieges`, `partPieges`, `duree`), `vies` (par manche),
  `palette` (1.6.0), `modeBorne`, `bandeau`. Les 8 niveaux par défaut suivent la progression du ticket (huit monuments, un par pays).
- **Score calculé par le jeu** (pas de vérification par le serveur) ; depuis #477, ses événements sont gardés au journal
  mais ne rapportent ni XP ni médaille (résultats déclarés par le navigateur, voir docs/projet/gamification.md) : points par case capturée, multipliés pour les
  grandes zones, bonus de fin (pourcentage au-delà de l'objectif, temps restant), 500 points par rôdeur éliminé.
- **Mémoire du joueur** (`api.memoire`, #176) : `{ niveau, record }` ; écrite à chaque manche terminée (niveau
  suivant) et en fin de partie (abandon) ; l'accueil propose « Reprendre au niveau N », image recouverte.
- **Événements** : `niveau.termine` (`niveau`, `niveaux`, `pourcentage`, `score` du niveau, `duree`,
  `viesRestantes`, `viesPerdues`, plus `rang` à la surface et `joueurs` depuis 1.7.0) et `partie.terminee`
  (`niveauAtteint`, `niveaux`, `score`, `victoire` = dernière manche gagnée, plus `rang` au total des scores et
  `joueurs`).
- **XP et médailles** (décision du porteur, 1.7.0) :
  - XP de fin de manche pour tous, gagnant ou non (`10 + 5 * niveau`) ; 50 de plus pour une `victoire` ;
  - médailles réservées au vainqueur de la manche (`rang == 1`, ex aequo compris : chacun des premiers la gagne) :
    « Premier coup de pinceau » (manche 1 gagnée), « Sans une égratignure » (manche gagnée sans perdre de vie,
    `rang == 1 and viesPerdues == 0`), « Grand dévoilement » (dernière manche gagnée, `victoire`) ;
  - les médailles du quiz du cartel (« Petit voyageur », « Globe-trotteur ») restent pour chacun.
- **Graphisme du plateau** (1.6.0, #319) :
  - **voile** : la couleur de la palette, une matière de tissu (`voile.png`, tissage et plis raccordables), un
    vignettage, et l'ombre qu'il projette sur l'image (il semble soulevé) ;
  - **bords** dévoilés : liseré en relief avec une lueur ; **tracé** en cours : trait lumineux cerné de sombre,
    pointillés clairs qui avancent vers le mineur ; **cadre** du plateau en CSS (liseré, marge, filet, comme un
    tableau ; hors du canvas, où les gardiens du bord restent entiers) ;
  - le curseur devient **le mineur** (`mineur.png`, 5 poses) : il marche quand il avance, regarde dans sa direction,
    cligne des yeux au repos, s'inquiète quand la **mèche** (étincelle) brûle sur son tracé ; lampe frontale allumée ;
    il signe aussi le titre des écrans (accueil, fin ; inquiet après une défaite) ;
  - ennemis, bonus et pièges gardent **leur forme** (étoile, carré, triangle, rond, panneau triangulaire) et prennent
    un dégradé, un double contour sombre puis clair (lisibles sur une image claire comme sombre) et un œil (rôdeur
    tourné vers sa direction, traqueur vers le mineur, fente des gardiens) ;
  - effets : étincelles de capture et de fuite, secousse et éclair à la vie perdue ;
  - le panneau et le cartel reprennent le filet et le cadre du plateau.
- **Palette d'ambiance** (`src/affichage/palette.js`, seul endroit où sont déclarées les couleurs du plateau) :
  réglage `palette` de la configuration : `theme` (défaut, dérivée des variables du thème Navinum,
  `api.theme.variables()` : marque blanche), `parchemin` (papier ancien et ors, images claires), `nuit` (encre bleu
  nuit et cyan, images sombres). L'interface (panneau, boutons, textes, écrans) garde les variables `--nv-*`. Tests :
  `tests/palette.test.js` (rôles complets, dérivation du thème, contrastes des palettes fixes).
- **Ressources** : `public/graphismes/` (`mineur.png`, `voile.png`, 28 Ko en tout), dessinées par
  `outils/generer-graphismes.py` (Pillow, reproductible, aucune ressource téléchargée), licence CC0 dans
  `LICENCE-GRAPHISMES.md`.
- **Fluidité** : le voile composé (matière, vignettage, ombre) est mis en cache et refait seulement quand il change
  (fondu d'une capture, brouillard, taille) ; les bords aussi. 60 images/s mesurées sur un téléphone simulé en
  densité 3 (1644 × 1029 pixels de canvas).
- Animations réduites (`prefers-reduced-motion`) : mineur sans marche ni clignement, pointillés et rôdeurs fixes, sans
  particules, traînées, secousse ni éclair, fondus courts. Sons synthétisés (Web Audio), coupés par défaut.
- Données : jeu `data/jeux/devoilement` (interactif, exposition « Monuments du monde », parcours). Test :
  `tests/Functional/JeuDevoilementTest.php`.

### Les Archives oubliées (#254, phase 1 : #260, phase 2 : #261, phase 3 : #262, phase 4 : #263)

**Emplacement :** `public/interactifs/2c8cd72a-9b69-4b47-a1aa-27bd0aaaba65/` (**build**) ; sources Vite + **Phaser
3.90.0** dans `interactifs/archives-oubliees/` (README du dossier : organisation, projection, carte Tiled).

- **Ergonomie téléphone** (0.14.0, #427, partie 4/4) : déplacement par les commandes communes (`api.commandes`) ; le
  joystick du thème est placé par le jeu dans la salle, en bas à droite (la colonne d'actions reste libre) ;
  « Examiner » passe en bas à gauche sur un écran tactile. HUD et « ? » en haut de la salle, sous l'en-tête commun (en portrait,
  « Objets : 2 / 5 ») ; en paysage, colonne d'actions à droite. Commandes propres au
  jeu retirées (`src/interface/commandes.js`, `src/monde/commandes.js`).

- Escape game coopératif en vue isométrique (spécifications : #254). **Phase 1** : une salle jouable en solo,
  déplacement libre (flèches, ZQSD, joystick tactile), collisions et profondeur calculées dans le monde
  (`src/monde/`, testé par `npm test`), caméra bornée, trois objets à examiner (Entrée ou bouton « Examiner »,
  panneau `<dialog>`), fiches des objets dans la configuration (`objets`).
- **Phase 2 (#261)** : équipe de 2 à 8 joueurs. Accueil : « Créer une équipe » (l'hôte, groupe privé
  `partie.creer`), « Rejoindre une équipe » (code, ou lien `?nvgroupe=` qui ouvre directement ce choix), « S'entraîner
  seul » (phase 1). Salon : nom généré, code lisible, lien à copier, joueurs ; seul l'hôte lance
  (`partie.demarrer('salle-archives')`, sans épreuve en phase 2). Dans la salle : avatars distincts (teinte selon le
  rang dans la partie, le même chez tous ; départ décalé), libellé du joueur au-dessus de lui, positions par
  la brique `partie.positions()` (signal `position`, #369 : seul ce qui change part, au départ, à l'arrêt, au
  changement d'orientation ou de salle et pendant la marche ; au plus une par intervalle
  `x-navinum.signaux.intervalle`, 250 ms), battement toutes les 5 s à l'arrêt, renvoi quand un joueur arrive ; **interpolation** des
  autres avec un retard d'intervalle + 100 ms ; présence (arrivées et départs annoncés, joueur déconnecté estompé) ;
  **chronomètre commun** = `etat.debut` (serveur) + `duree` de la configuration (900 s par défaut), lu par
  `api.horloge.restant()`, annonces à 10, 5, 1 min et 10 s ; à 0, panneau « Temps écoulé » (la vraie fin viendra avec
  l'épreuve, phase 3). Signaux prédéfinis (touches 1 à 4 ou boutons) : « Viens ici », « J'ai trouvé » (avec l'objet à
  portée), « Aide-moi », « Repère » (posé au doigt ou à la souris, Entrée : à ses pieds) ; affichés 5 s dans la
  salle, annoncés aux lecteurs d'écran ; un même signal au plus toutes les 1,5 s. Logique dans `src/reseau/`
  (interpolation, positions, signaux, équipe), testée par `npm test`.
- **Messages vocaux (#293)** : bouton « Parler » à maintenir (souris, doigt, Espace / Entrée) ou touche **V**,
  « Couper le son », dernier message reçu avec « Signaler » ; « 🔊 Nom » au-dessus de qui parle, « 🎙 » au-dessus de
  soi pendant l'enregistrement, « Nom parle » dans le journal (annoncé). Tout par `api.voix` (librairie 0.48.0) ;
  logique d'affichage dans `src/reseau/voix.js` (testée). Pas de bouton en entraînement, à moins de deux joueurs, voix
  coupée par le musée, ou librairie sans `api.voix`. Manifeste 0.9.0 : `x-navinum.vocal.duree` = 20 s.
- Essai du 02/12 (3 joueurs dans 3 onglets, conteneur local à part) : positions reçues toutes les 245 à 255 ms en
  marche ; signal reçu et annoncé ; serveur coupé 10 s et 60 s en pleine partie : reconnexion, présence, étape et
  chronomètre repris ; départ d'un joueur annoncé. Deux défauts de la librairie trouvés et corrigés (0.41.1, présence
  en direct). Un joueur qui recharge sa page en pleine partie y revient (`partie.reprendre()` au démarrage, #276 ; pas
  en mode borne) ; une coupure réseau, elle, est reprise.
- **Phase 3 (#262)** : énigmes pilotées par la configuration (`enigmes` : `id`, `objet`, `type` parmi `code`,
  `choix`, `ordre`, `association`, `zone`, `titre`, `enonce`, `choix`, `associes`, `image`, grille, `requiert`,
  `ensemble` ; secrets : `solution`, `indices`, `indicesRepartis`, `explication`, `anecdote`). Le jeu lance la partie
  avec l'épreuve `/enigmes` (`x-navinum.epreuve` du champ `solution` : comparateur `egalite`, `revele` explication et
  anecdote, `requiert`, `conjoint` sur le champ `ensemble`, indices d'équipe) ; le serveur fixe l'échéance (`duree`)
  et le mode (`mode`, coopératif par défaut). Réponses mises en forme par le jeu (texte, texte du choix, `2,4,3,1`,
  `3,1,2`, case `F2`). Examiner un objet liste ses énigmes (ouverte, fermée, résolue) ; panneau « Indices » (touche I) :
  mes indices répartis à partager, indices de l'équipe ; annonces (énigme résolue par un coéquipier, énigme ouverte,
  coéquipier qui attend un second joueur) ; bilan de fin avec le débriefing de chaque énigme. Entraînement seul :
  partie à un joueur lancée sans salon (mécanisme à deux en deux temps). Mission de démonstration : jeu de données
  `archives-oubliees` (secrets dans la configuration du placement, jamais dans le manifeste public). Tests :
  `tests/enigmes.test.js` du jeu et `PartieArchivesEnigmesTest` (vrai schéma, vraie mission, une énigme de chaque
  type, aucun secret dans la configuration publique ni dans les publications).
- Essai du 02/12 (#262, conteneur local à part, mode borne) : entraînement seul de bout en bout, puis équipe de deux
  (indices répartis 7 / 7, partage, validation à deux annoncée au coéquipier, fin et bilan chez les deux). Deux défauts
  de la librairie trouvés et corrigés (0.46.1) : part vide pour l'hôte, `etat.epreuve.indices` jamais rempli.
- **Phase 4 (#263), salles** : trois cartes Tiled (`vestibule`, `chroniques`, `observatoire`, générées par
  `outils/generer-carte.py`) reliées par des portes (objets `porte`, propriété `vers`) ; configuration `salles`
  (`id`, `titre`, `carte`, `texte`, `requiert` : énigmes à résoudre pour entrer). Changement de salle = redémarrage de
  la scène Phaser avec l'autre carte, arrivée devant la porte du retour. En équipe, la salle voyage dans les positions
  et les signaux (`s`) : seuls les coéquipiers de la salle sont dessinés, les autres sont nommés avec leur salle. Rien
  côté serveur : le verrou des salles est une aide (le serveur refuse déjà les énigmes fermées).
- **Phase 4 (#263), mission complète** « La bibliothèque interdite » : objets `chronique` (lutrin, salle des
  chroniques) et `lunette` (observatoire) ajoutés ; configuration `mission` (`titre`, `briefing` montré au départ,
  `alertes` avant la fin, défaut 15, 10 et 5 min) ; durée par défaut 25 min ; écran de résultats (temps, indices,
  réponses fausses, énigmes de chaque joueur, débriefings). Jeu de données : cinq énigmes réparties dans les salles,
  finale à deux dans l'observatoire ; `PartieArchivesEnigmesTest` vérifie qu'elle se résout sans blocage.
  Correctif #320 (manifeste 0.9.1) : les énigmes de chaque joueur s'affichaient en `[object HTMLElement]` en
  multijoueur (`el()` n'aplatissait qu'un niveau de tableaux ; il aplatit maintenant à toute profondeur, test
  `tests/dom.test.js`) ; les valeurs chiffrées des résultats ne se coupent plus, les libellés (noms longs) prennent la
  moitié de la largeur au plus.
  Téléphone (#321, manifeste 0.10.0) : actions d'équipe (indices, signaux, voix) hors de la salle, en colonne opaque
  à droite en paysage et en barre en bas en portrait (boutons de 56 px) ; HUD sur une ligne en paysage ; « Tourne
  ton téléphone » en portrait, ignorable ; paysage verrouillé en plein écran (librairie 0.49.0,
  `api.pleinEcran.verrouillerOrientation`) ; quelques pixels entre les listes des panneaux et le bouton qui suit.
  Corrigé au passage : fermer le panneau du dernier objet d'une salle levait une erreur (`salle` non déclarée) et
  l'annonce « Tous les objets du vestibule ont été examinés » ne partait pas (`phraseSalleExaminee`, testée).
  Appel d'attention (#322, manifeste 0.11.0) : « Examiner » / « Entrer » / « Parler » se signalent quand ils deviennent
  utiles (objet pas encore examiné, coéquipier qui attend sur une énigme à deux, porte ouverte avec une flèche dans la
  salle, premier message vocal), trois pulsations au plus, contour seul si mouvement réduit, éteints dès qu'on agit ;
  « Signaler » un message vocal demande une confirmation.
  Tutoriel (#323, manifeste 0.12.0) : proposé une seule fois à la première partie (mémoire du joueur), puis par le
  bouton « ? » ; carte non bloquante (le chrono tourne), étapes selon la partie, Échap pour passer, textes dans
  `configSchema.tutoriel`.
- **Phase 4 (#263), gamification** (manifeste 0.6.0) : à la fin, chaque joueur envoie `mission.terminee`
  (`{ groupe, joueur }`, règle `scoreSession` : le serveur reprend le résultat de la partie). XP : énigmes de l'équipe
  (×20) et les siennes (×10), moins 5 par indice demandé par l'équipe ; victoire 50 + 1 par 30 s restantes ; 30 sans
  aucun indice ; 10 par point de coopération. Médailles d'équipe (à deux ou plus) : « Gardiens des archives »
  (mission réussie), « Sans un indice », « Contre la montre » (`medailles.rapideSecondes`, 900 par défaut) ; et « Main
  dans la main » (indice de coopération ≥ `medailles.cooperationMin`, 2 par défaut). Bonus et médaille « En équipe » (#502,
  `gamification.md`), même sans réussir. Découvertes : `objet.examine`,
  `salle.exploree`, une fois par partie et par objet ou salle (`x-navinum.decouvertes`, #587, manifeste 0.15.2 ; le jeu
  envoie `groupe`). Test : `JeuArchivesGamificationTest` (vrai jeu de données, valeurs déclarées par le navigateur
  ignorées).
- Pas de pause (jeu en direct, décision du porteur) : aucune action dans le bandeau. Pas de son en phase 1.
- Événements `objet.examine` et `salle.exploree` (XP du manifeste), envoyés seulement lors d'un lancement (`?nv=`).
- Graphismes et carte dessinés par les scripts `outils/` du dossier, en **CC0** (`LICENCE-GRAPHISMES.md`) ; ils
  seront remplacés par les décors définitifs (#264).
- **Décors définitifs (#264)**, en trois parties. Partie 1/3 (vestibule, manifeste 0.6.1) : la scène est décrite et
  rendue par `outils/blender/vestibule.py`, avec une géométrie et des matières procédurales, et un rendu reproductible.
  `outils/blender/assembler.py` monte ensuite les planches `graphismes/vestibule/sol.png` et `blocs.png`, avec les
  **mêmes indices** que les tuiles du prototype. Chaque carte Tiled peut déclarer les images de ses tilesets `sol` et
  `blocs` (`imagesTilesets()` de `src/monde/carte.js`) ; sinon, ce sont les graphismes communs. Les sources Blender
  (`.blend`, rendus bruts) restent hors dépôt (`blender/`, ignoré par git). Les graphismes du jeu ne dépassent pas
  3 Mo au total.
  Partie 2/3 (manifeste 0.7.0) : la salle des chroniques et l'observatoire, avec la même méthode et une bibliothèque
  commune (`outils/blender/commun.py` : lumière, palette, toutes les tuiles ; un script par salle). Effets d'ambiance
  déclarés par la carte (objets `effet` : torches, poussière, étincelles, lus par `src/monde/effets.js`) ;
  `prefers-reduced-motion` les fige (torches fixes) ou les retire (particules). Graphismes : environ 80 Ko au total.
  Partie 3/3 (manifeste 0.8.0) : le personnage rendu dans Blender (`outils/blender/personnage.py`), sur une planche
  de 40 × 56 px : 4 directions (aucune image retournée) × repos, marche, interaction (examiner un objet) et victoire
  (mission gagnée : tous les personnages sautent de joie avant le bilan). Le manteau est aussi rendu seul
  (`personnage-vetement.png`) et teinté par le jeu à la couleur de chaque coéquipier. Le choix de l'animation et les
  numéros d'images sont dans `src/monde/animation.js` (testé, avec une pose fixe si le mouvement est réduit).
  Graphismes : environ 105 Ko au total.

### La malle à ranger (#346, #347, #348, #360, #361)

Jeu de casse-tête à plusieurs (`interactifs/rangement`, identifiant `61e70d90-0753-4ad6-933e-b3f9317c8944`) : des
dockers poussent des caisses dans un entrepôt vu de côté, chaque caisse doit finir dans la zone qui lui correspond.
Livré en trois tickets : moteur solo (#346), à plusieurs et bot (#347), savoir et Navinum (#348) ; il s'appuie sur
l'épreuve tirée par lots du socle (#345). #346 : logique pure (partie 1) et affichage d'une partie **seule, hors
ligne** (partie 2). #347 partie 1 : **à plusieurs en ligne** (1 à 4 joueurs, bot déclaré pour le joueur seul) ;
partie 2 : **cerveau du bot**. #348 partie 1 : **verdict par l'épreuve du serveur** (tirage des objets par lots,
`verifier`, `passer`) ; partie 2 : **carnets, indices, récompenses**. #360 : **ergonomie** (fiche hors du plateau,
plateau de taille fixe, nom des marchandises, retour avant un blocage, pause « Entrepôt suivant », pas de caisse
lourde seul avec le bot) ; #361 : **design du tableau** (dessins SVG embarqués des marchandises, drapeaux d'époque
ou emblèmes neutres des zones, dockers animés, décor d'entrepôt, polices sur téléphone, plateau en grand sur
ordinateur). Décrits ci-dessous ; détails dans `interactifs/rangement/README.md`.

- **Ergonomie téléphone** (0.9.0, #427, partie 4/4) : la croix de 4 flèches laisse la place au joystick commun
  (`api.commandes`), placé par le jeu dans une zone réservée (à droite des messages et des outils en portrait, colonne
  de droite en paysage) : il ne couvre jamais le plateau. Un pas tout de suite, puis 5 par seconde tant qu'une
  direction est tenue (`pasImmediat`, testé). Score de l'équipe façon arcade (`api.arcade`) dans l'en-tête du jeu, sous
  l'en-tête commun, un seul compteur pour la partie (jeu et pause).

- `src/logique/monde.js` : grille, caisses, dockers ; règles de déplacement (marcher, échelles, chute, marche,
  poussée, chute des caisses, caisse lourde à deux dockers dans la seconde, heure du serveur en paramètre).
- `src/logique/entrepot.js` : verdict (fixée, ou retour au départ / replacement), annulations (3 par entrepôt),
  `jouer()`, `juger()`, `annuler()` et `recommencer()` rendent `aJuger` (caisses immobilisées dans une zone, y compris
  celles qui tombent quand la caisse du dessous est renvoyée ou annulée),
  vote pour recommencer (20 s, le bot dit oui), caisses coincées (bloquées seules **et** entrepôt qui ne peut plus être
  rangé : une caisse qui attend qu'une autre remplisse la fosse n'est pas signalée ; dans le doute, rien), temps limite
  et alerte, caisses à passer, suite des entrepôts, tirage d'un plan (miroir une fois sur deux).
- `src/logique/bot.js` (#347 partie 2) : cerveau du bot (mode `navigateur`, animé par l'appareil du joueur seul). Il ne
  connaît aucune réponse et ne pousse jamais une caisse dans une zone (écarté par `decider()`, et refusé à l'écriture
  par `pousser(…, { horsZone })`) : il ne fait juger aucune caisse, donc n'entre ni dans l'inventaire ni dans le score,
  et rien n'est envoyé en son nom. Tous niveaux : il vient pousser une caisse lourde que le joueur tente, se promène
  près de lui ; moyen : rapproche une caisse d'une zone par une poussée sans risque (chaque affectation encore
  possible reste livrable, `nonLivrables()`) ; difficile : propose aussi l'ordre des chutes (`conseil()`). Calculs
  bornés à 150 ms (au-delà, il s'abstient).
- `src/logique/jeu.js` : entraînement (caisses marquées de leur zone, tirage des objets et des étiquettes, table du
  verdict local), score affiché, coéquipier qui pousse les caisses lourdes depuis la même case.
- `src/logique/plan.js`, `solveur.js`, `plans.js` : format des plans (11 × 8), solveur en largeur (deux dockers
  supposés) et validation d'un plan :
  - soluble en lui-même et en miroir **pour chaque affectation caisse → zone** : les étiquettes viennent des
    propositions du serveur, posées au hasard ; une caisse qui repose dans une autre zone que la sienne serait jugée
    fausse (transition interdite). `nonLivrables()` cherche pour chaque affectation un ordre où les caisses sont
    livrées une à une : condition suffisante, rapide, proche de la façon dont on joue ;
  - tout atteignable (une caisse posée sur une caisse mobile à portée compte comme à portée), docker jamais coincé,
    au départ et après chaque poussée de la solution ;
  - règles de difficulté : poussées (facile ≤ 8, moyen 8 à 14, difficile ≥ 14) ; échelle continue en facile ; échelles
    en zigzag, muret de deux briques et poussées sur deux étages en difficile.
  50 plans embarqués (15 faciles, 18 moyens, 17 difficiles, #362). Chaque plan ajouté à la bibliothèque a au moins 12
  cases d'architecture (vide, bloc, échelle, zone) différentes de chaque autre plan, miroir compris (testé), et le
  conseil du bot vient au départ. Plans « à fosses » : une zone sous le niveau où roulent les caisses forme une fosse ;
  remplie, elle sert de pont, ce qui permet toutes les affectations. `configuration.js` : contrôles de la
  configuration, et
  `validerPlansDuMusee()` : plans du musée validés au chargement, un par image, écartés (message en console) s'ils
  sont invalides ; le solveur reçoit une **échéance** (2 s) et s'arrête de lui-même. Toutes les affectations ne sont
  vérifiées que sur le plan : les règles sont symétriques, le miroir donne le même résultat (contrôlé par un test).
- Affichage (`src/affichage/`, écrans dans `src/ecrans/`, #370 : voir l'organisation des sources dans le README du
  jeu) : grille DOM 8 × 11 (container queries), zones repérées par une lettre
  et nommées dans une légende, croix de 52 px et clavier (flèches, ZQSD, U), fiche (verdict) dans une zone réservée
  hors du plateau, bilan d'entrepôt, fin de partie avec inventaire ; paysage : outils et zone réservée à gauche (la
  fiche y prend la place des outils le temps de la lire, #630), croix à droite. Pack du thème
  dans `src/themes/<thème>/` (`voyage`, `epices` ; textes et zones de l'entraînement ; tuiles dessinées en CSS avec les variables du thème).
- **À plusieurs** (#347, `src/logique/equipe.js`, `src/reseau/equipe.js`) : tout passe par l'état partagé
  (`partie.etatPartage.modifier()`, moins de 4 Ko) ; chaque action est rejouée sur l'état relu et abandonnée si ce
  qu'a vu le joueur ne tient plus (deux poussées simultanées d'une caisse : une seule compte). Caisse lourde : deux
  dockers, même sens, moins d'une seconde à l'heure du serveur (`api.horloge`, écart d'horloge toléré 250 ms).
  Arbitre : joueur présent de plus petit rang (brique `arbitre()` de la librairie, #369 ; `presents` n'a jamais un
  joueur parti, #357) ;
  il écrit le départ, clôt les votes « Recommencer », règle la fin de chaque entrepôt (temps commun : `debut` dans
  l'état) et juge une caisse orpheline ; vote d'équipe de la librairie (`ouvrirVote`, `voter`, `cloreVote`, #369).
  Positions des dockers par la brique `partie.positions()`, signal `pos` (200 ms, battement 3 s). Retour
  après rechargement : `partie.reprendre()` (`x-navinum.retour.delai` = 300). Hors ligne, une équipe locale (le joueur
  et son bot) joue les mêmes règles, en entraînement.
- **Savoir** (#348 partie 1) : épreuve `/objets` (champ `zone` secret, `egalite`, `revele: [fiche, zone]`, mode
  `cooperatif`, partagée, sans durée ; `tirage: { lots: /caissesParEntrepot, propositions, distinct }`, `passer`).
  Le serveur tire les objets de chaque entrepôt (une zone au plus par lot) et publie les bonnes zones mélangées ;
  l'arbitre les pose dans les zones du plan (`lotsDuServeur()`). Verdict : `partie.verifier(zone, { element })`
  (erreurs comptées par le serveur, fiche révélée à l'équipe). Temps écoulé : l'arbitre écrit la fin de l'entrepôt
  puis passe les objets restants (`aPasserAuServeur()` reprend un `passer` manqué). Le dernier verdict juste termine
  l'épreuve : l'état partagé ne s'écrit plus, chaque appareil en déduit la même fin (`finParLeServeur()`). L'écran de
  fin ne dit jamais « perdu » ; une ligne par joueur (caisses rangées et erreurs du serveur, bot sans résultat). Sans
  `objets` (ou hors ligne) : entraînement, chaque caisse porte la lettre de sa zone. **Aucune bonne zone dans le
  build** : le pack du thème ne garde que les zones de l'entraînement (`src/themes/<thème>/zones.json`).
- **Carnets, indices, récompenses** (#348 partie 2, `src/logique/savoir.js`) : bouton « Carnet » (touche C) pendant le
  jeu, panneau modal. Pages du carnet (`carnets`, liste secrète répartie, `absence` 30 s) : chacun voit sa part
  (`partie.onPart`) et la partage (`partie.partager`, « Pages de l'équipe » chez les autres, en direct). Seul avec le
  bot : « Demander à <bot> » sur une caisse de l'entrepôt (`partie.indice(rang)`, indices d'équipe, comptés au joueur),
  présenté comme le carnet du bot. Réponse `deja` d'un verdict : juste si l'objet est trouvé, faux s'il est passé,
  d'après l'épreuve de la réponse (`verdictDeja()`). Bilan d'un entrepôt et écran de fin : caisses passées à part
  (« Passées »), avec leur zone et leur fiche révélées par le serveur, complétées à leur arrivée. Fin : événement
  `rangement.termine` (une fois par appareil) ; XP et médailles calculées par le serveur seul (`scoreSession` :
  `trouvesEquipe`, `score`, `erreurs`, `lotsTrouves`, `lotsSansErreur`), médailles « Premier entrepôt » et « Du premier
  coup », bonus et médaille « En équipe » à plusieurs (#502). Inventaire du joueur dans `api.memoire` (noms des marchandises déjà rangées, toutes parties confondues ;
  jamais leur zone ni leur fiche), affiché en fin de partie.
- **Ergonomie** (#360, jeu seulement, rien dans le socle) :
  - **Plateau de taille fixe** : sa ligne est la seule à hauteur variable de l'écran. Message, blocage, ligne du
    coéquipier et fiche sont dans une zone réservée de hauteur fixe sous le plateau (à côté en paysage), qu'ils ne
    recouvrent jamais. Cause mesurée : la ligne du message passait de 0 à 49 px quand un message apparaissait (plateau
    de 233 × 320 à 198 × 272 en 375 × 812).
  - **Nom d'une marchandise** près de sa caisse (2,5 s) quand le docker du joueur la touche ou la pousse, ou quand on
    tape sa case ; il est annoncé aux lecteurs d'écran.
  - **« L'ordre compte »** à l'accueil et à l'annonce de chaque entrepôt.
  - **Blocage** : le message porte « Revenir avant le blocage » et « Recommencer » ; au premier blocage de la partie, il
    explique la règle du plancher. `revenirAvantBlocage()` défait les poussées une à une jusqu'à une position que le
    solveur sait ranger (300 ms au plus, sinon une seule poussée), par l'état partagé (n'importe quel joueur), sans
    consommer d'annulation : 50 points par poussée défaite, retirés au bilan de l'entrepôt.
  - **Fin d'entrepôt** : le plateau réglé reste affiché (positions finales dans le bilan de l'état partagé) avec le
    bilan, le score et « Entrepôt suivant » : n'importe quel joueur ouvre le suivant (`entrepotSuivant()`), sinon il
    s'ouvre seul après 30 s. Le premier entrepôt a « Commencer » ; seul avec le bot, son annonce dure 2 s au lieu de 6
    (mesure : aucun calcul ne retardait le premier plateau, seulement cette préparation).
  - **Seul avec le bot** : plans allégés (caisses lourdes ordinaires), chaque plan embarqué restant soluble en miroir
    pour chaque affectation (testé) ; à deux humains ou plus, rien ne change.
- **Design du tableau** (#361, jeu seulement, rien dans le socle) : dessins SVG embarqués (`src/affichage/dessins.js`,
  faits pour le jeu, aucune ressource en ligne) choisis d'après l'emoji `icone` des objets et l'`id` des zones, sans
  changer la configuration ; une image de la médiathèque passe avant, un emoji ou une zone sans dessin restent
  affichés comme avant. Zones : drapeau d'époque (vers 1880) pour un État, **emblème neutre** (paysage ou plante, dans
  un cartouche) pour une colonie, jamais de drapeau colonial ; jamais de drapeau sur une caisse. Dockers en petit
  personnage aux couleurs du joueur, bot en marinière, animés (marche, échelle, poussée), immobiles avec
  `prefers-reduced-motion`. Décor d'entrepôt en CSS (couleurs tirées des variables du thème), titres ramenés d'un cran
  sur téléphone, plateau sur toute la hauteur à gauche sur grand écran. Choix et crédits : README du jeu.
- Jeu de données `data/jeux/rangement-voyage` : 8 zones, 15 marchandises avec deux indices chacune, 8 pages de carnet
  (textes à valider par le musée), exposition « Les entrepôts du monde ». **Second thème** (#362), second parcours du même jeu : « La route
  des épices », Venise vers 1490, mêmes tailles, source de chaque fait en commentaire ; choisi par `theme: epices`, avec un
  emblème neutre pour chaque zone (aucun drapeau). Contrôles de cohérence (entrepôts, zones connues, zones assez nombreuses) dans le test PHP ; le
  serveur refuse aussi de démarrer une partie dont le tirage est impossible (400 `VALIDATION`).
- Tests : `npm test` (node --test, comme les autres jeux), un test par règle des sections 2 et 3 ; chaque plan et
  son miroir validés, allégés aussi (`tests/bibliotheque-<lot>.test.js`, huit lots joués en parallèle, avec le contrôle du bot sur chaque plan) ; retour avant le blocage et entrepôt suivant (#360) ; dessins de chaque thème (#361, #362) ; tailles des caisses et dockers dans leur case (#366, règles de `styles.css`) ; `PartieMalleARangerTest` (PHP : vrai manifeste et vrai jeu de données, partie complète par
  l'API, rien de secret publié, carnets répartis et partagés, indices d'équipe, deux parties aux objets différents,
  chargement et retrait du jeu de données) et `PartieMalleARangerEpicesTest` (les mêmes sur le thème « epices ») ; `JeuMalleARangerGamificationTest` (XP et médailles sur les valeurs du
  serveur, jamais celles du navigateur).

### WorldTrip (#373, lots 1 à 5 ; lot 7 en cours)

Voyages éducatifs en 3D (12-18 ans) : `interactifs/worldtrip`, identifiant `321b5d33-b5da-446b-9b93-089f113df25a`,
moteur **Babylon.js** (kit : « Babylon.js pour la 3D », #372). Lot 1 : un joueur explore une destination, « Le
marché », pour mesurer poids, chargement et images par seconde avant la suite (multijoueur, bot, missions,
enseignants). Détails, organisation et mesures : `interactifs/worldtrip/README.md`.

- **Ergonomie téléphone** (0.7.0, #427, partie 4/4) : déplacement par les commandes communes (`api.commandes`,
  Entrée laissée aux raccourcis du jeu) ; joystick fixe en bas à droite, hors de la scène, masqué pendant un
  panneau ; glisser n'importe où sur la scène tourne la caméra (avant : joystick sous le pouce dans la moitié gauche).
  Bouton d'action en bas à gauche au toucher ; HUD sous l'en-tête commun (#704).
- **Courir** (0.25.2, #515) : Maj au clavier ; au toucher, joystick poussé au-delà de 0,6 d'intensité (bouton presque
  à son arrêt), course à pleine vitesse (4,6 m/s contre 2,2 m/s en marche, animation `course`). Avant, l'intensité 1
  du clavier dépassait le seuil du joystick (0,95) : on courait toujours à l'ordinateur, et jamais au doigt sans sortir
  du joystick. Décision dans `allureDemandee()` (`src/logique/commandes.js`), testée. Socle : rien.
- **Super course (0.70.0)** : après 5 s de course, si la voie est libre, 12 m/s pendant 3,9 s avec un son (`src/logique/elan.js`,
  `src/affichage/sons.js` ; « Sons du jeu » dans le menu). La caméra passe derrière lui et, si la vue est dégagée, fait un plan de
  drone (0.71.0, `src/logique/drone.js`).
- **Tour d'arrivée et véhicules (0.85.0, #670)** : à l'arrivée dans une ville, tour de drone à 360° qu'un geste passe ; à bord de tout
  véhicule, vue de drone derrière le joueur. Même module, rien en mouvements réduits (détails : README du jeu).
- **Cadrage (0.110.0, #713)** : toits et ciel visibles derrière le joueur comme pendant le tour, un seul tour par arrivée, en 14 s, et Lou à
  côté du joueur au lieu de derrière (détails : README du jeu).
- **Caméra en course et bulle de direction (0.86.0, #675)** : dès la course normale, la caméra passe derrière le joueur, cap gardé ; la
  bulle de direction est remplacée par les chevrons du vrai chemin (#779).
- **Conversation continue (0.113.0, #712)** : tant que la suite se passe avec le même personnage ou devant le même objet, elle glisse dans le
  volet déjà ouvert ; sinon « J'y vais » le ferme et Lou part devant (`src/logique/conversation.js`, détails : README du jeu).
- **Fenêtres en volet (0.112.0, #710)** : toutes passent par `ouvrirPanneau()` ; fond du thème, trait doré, volet du bas (écran debout) ou de la
  droite (écran couché, ordinateur) ; carte, photo et tutoriel en grand. À l'écran, la croix est la seule façon de fermer.
- **Un seul bouton pour Lou (0.111.0, #709)** : un appui la fait partir vers l'objectif et ouvre une bulle sans couper le jeu (« Ne me guide plus », lieux
  proches, indice) ; « Autour de moi » est retiré. La distance n'est plus que dans la ligne « À faire » (détails : README du jeu).
- **Session expirée (0.88.0, #671)** : reprise en silence par la librairie ; si elle ne peut plus l'être, le voyage attend dans l'onglet et le
  joueur se reconnecte ou continue sans joueur (`sessionPerdue()`, `continuerSansJoueur()`).
- **Trajet en véhicule et sons (0.87.0, #676)** : une barre fine du départ à l'arrivée (elle remplace « Continuer » et son rappel) ;
  « Passer » finit le trajet en accéléré en 2,5 s, pour toute l'équipe à la fois (`passe` dans l'état partagé `ferry`) ; bouton « Sons du
  jeu » dans l'écran. Mouvements réduits : arrivée directe.

- **Partie 1/2** : scène du marché et personnage en `.glb` construits par des scripts Blender
  (`outils/blender/`), caméra à la 3e personne qui ne passe jamais derrière un mur, commandes clavier, souris et
  tactile (joystick sous le pouce, glisser, pincer), collisions, qualité automatique (baisse d'un cran après 3 s
  sous 30 i/s), écran de chargement avec barre de progression. Configuration : titre et texte d'accueil de la
  destination, bandeau.
- **Partie 2/2** : Rosa, la marchande (une copie du personnage, à sa place derrière l'étal aux poissons) et son
  dialogue (réplique, 2 choix, 2 réponses) ; 2 objets à examiner (fiche : nom, dessin, texte) et à « Mettre dans le
  carnet » (`objets.glb`, un nœud par objet, caché une fois ramassé) ; repères jaunes en losange au-dessus des points
  d'intérêt, qui grossissent à l'approche, avec leur nom tout près (en contour quand un bâtiment
  les cache : `src/logique/vue.js` ; la distance est dans la ligne « À faire », #709) ; bouton d'action (« Parler »,
  « Examiner ») ; **carnet de voyage** (lieux visités, objets trouvés, cases « à trouver ») et réglages gardés par
  **`api.memoire`** (sans joueur, il attend dans l'onglet jusqu'au pseudo demandé à la première mission ou au premier objet, #677) ; **lieux proches**
  (Tab, dans la bulle de Lou depuis #709) : liste des points avec leur distance, le personnage marche seul jusqu'à celui choisi (chemin A* sur une grille,
  testé) ; menu (Échap : qualité, vitesse de la caméra, axe vertical, mouvements réduits, couleur du personnage parmi
  les 6 `--nv-joueur-*`, aide). Panneaux en `<dialog>` modal ; eau teintée par le thème (le ciel et la brume viennent de la scène depuis #616).
  Configuration : nom, métier et textes du PNJ, nom et texte de chaque objet.
- **Lot 2, partie 1/2 (#387)** : **catalogue de scènes** (`src/scenes/<id>/plan.json` : `marche`, et le nouveau
  **village côtier**, port, quai, ponton, barques, maisons aux volets colorés, olivier, filets, construit par
  `outils/blender/village.py`, 130 Ko, 2 056 triangles). Chaque scène a 6 à 10 **emplacements nommés** (identifiant,
  libellé pour l'admin, position, angle, réservés aux PNJ, aux objets ou aux deux) ; les PNJ et objets d'une
  destination y sont posés (`src/logique/voyage.js`), un élément invalide est ignoré. Test par scène : un chemin mène
  du départ à portée de chaque emplacement, tous occupés. Rosa et les deux objets sont replacés sur les emplacements du
  marché.
- **Lot 2, partie 2/2 (#387) : le voyage réglé dans l'admin**, sans code ni build. Configuration `destinations` (1 à 3,
  jouées dans l'ordre) : scène du catalogue, titre, texte d'accueil, 0 à 4 PNJ (16 depuis #488) (emplacement, nom, métier, apparence
  parmi 5 (12 depuis #493), réplique, 2 choix et leurs 2 réponses) et 0 à 6 objets (24 depuis #488) (emplacement, nom, texte, forme parmi 6 (9 depuis #493), image de la
  médiathèque facultative, sinon le dessin de la forme). Par défaut, le voyage du lot 1. Le schéma est construit à
  partir du catalogue (`node outils/schema.js`, test de cohérence) ; emplacements en une seule liste « Scène ·
  libellé » (pas de `oneOf` par scène : voir le kit, « Une image de la médiathèque dans un `oneOf` »). Le jeu revérifie
  tout (`lireVoyage()`) et ignore un élément invalide. **Point de sortie** de chaque scène (« Prendre le bateau »,
  « Suivre le chemin ») vers la destination suivante, puis son écran de chargement. **Carnet** de tout le voyage,
  rangé par destination ; mémoire **version 2** (objets identifiés par destination et emplacement, reprise à la
  destination en cours ; la version 1 du lot 1 est relue). Correctif : un trajet vers un lieu proche en plusieurs étapes
  n'est plus abandonné 1,5 s après la première (`suivreTrajet()`, testé dans chaque scène pleine).
- **Lot 3, partie 1/2 (#392) : missions**, réglées dans l'admin (`destinations[].missions`, 0 à 3 par destination ; 4 depuis #493).
  Une mission est confiée par un PNJ de la destination (titre, introduction, conclusion) et compte 1 à 5 étapes jouées
  dans l'ordre : **quiz** (une question, 2 à 4 choix, posée par un PNJ ou devant un objet) ou **dialogue** (une
  réplique du PNJ, 2 à 4 réponses du joueur, chacune avec sa réaction publique). **Une mission = une partie solo** dont
  l'épreuve est la liste de ses étapes (`/destinations/<d>/missions/<m>/etapes`, rangs de la configuration) :
  `solution` (numéro du bon choix, comparateur `egalite`), `indices` (0 à 3) et `explication` sont des champs
  **secrets**, jugés et révélés par le serveur (essais illimités, indices texte #259 ; depuis le lot 4, #406 :
  `partage: true`, `indices.equipe`, `revele: ["solution", "explication"]` ; seul, une équipe d'un, rien ne change). Le jeu vise l'étape en cours (`verifier(…, { element })`) ; l'étape en cours est le score de la partie.
  Une réponse fausse est grisée et le PNJ réagit ; « Indice » révèle le suivant. Bandeau de mission dans le HUD (titre,
  « Étape 2/3 », barre par étape, consigne), replié en pastille en paysage court. Mémoire **version 3** (missions
  réussies, explications découvertes, mission en cours avec ses choix essayés et ses indices ; au-delà de `TAILLE_MEMOIRE`, les plus
  vieilles explications cèdent la place). Une page rechargée revient dans la mission (`partie.reprendre()`,
  `x-navinum.retour.seul` 47 h, #809) ; au-delà, la mission reprend au début. **Socle : rien de nouveau** (épreuve
  existante). Le manifeste étant public, la mission d'exemple de Rosa (un quiz, un dialogue) est dans le jeu de données
  `data/jeux/worldtrip` (configuration du placement), pas dans les valeurs par défaut. Tests : `tests/missions.test.js`
  (lecture, enchaînement, reprise, mémoire), `JeuWorldTripMissionsTest` (épreuve partagée jugée par le serveur,
  aucun secret publié) et `JeuWorldTripVoyageAPlusieursTest` (deux joueurs, voir lot 4).
- **Lot 3, partie 2/2 (#392) : collecte, repères, carnet, gamification.** Étape **collecte** : le joueur rapporte un
  objet à un PNJ ; « Donner… » ouvre les objets de la destination déjà dans le carnet (dessin et nom), la réponse
  envoyée est l'emplacement de l'objet (`marche/pres-fontaine`), la `solution` en accepte un ou plusieurs (liste `enum`
  dans l'admin : numéros de choix et emplacements d'objets). Un mauvais objet est rendu (il reste dans le carnet) avec
  la réaction du PNJ (`reaction` par défaut, `reactions` par objet, publiques : à tous ou à aucun). **Repères de
  mission** : « ! » corail au-dessus d'un PNJ qui a une mission à confier (sans mission en cours), cible de l'étape en
  cours en corail (son nom tout près, #709) ; la liste des lieux proches le dit aussi (« mission à
  confier », « étape de mission »). **Carnet** : onglets « Objets » et « Missions n/N » (motif ARIA des onglets), par
  destination : réussies (XP, « Choses apprises » repliées ; sans explication gardée, la réussite seule), en cours
  (étape, consigne), à découvrir. **Gamification** (règles du manifeste, `scoreSession`) : `mission.terminee`
  `{ groupe, joueur, mission }` envoyé à la fin de chaque mission, **avant** de quitter la partie ; XP
  `max(10, total * 15 - indicesEquipe * 5)` (depuis #850, sans compter les mini-jeux : 50 chacun s'il est réussi, 0 s'il est passé) plus 20 sans indice (`si: termine` ; `indicesEquipe` depuis #530 : à
  plusieurs, l'indice d'un joueur coûte à toute l'équipe, compté une fois ; seul, = `indices`) ; médailles « Première mission » et « Mission
  sans indice » (uniques ; « Sans un indice » est déjà celle des Archives oubliées) ; à plusieurs, bonus de 20 XP par mission et
  médaille « En équipe » (#502). XP et médailles s'affichent dans
  « Mission réussie », les XP restent dans le carnet (mémoire `reussies[].x`). Jeu de données : la mission de Rosa
  en 3 étapes (quiz, dialogue, collecte de l'amphore) et un second parcours, « Le village côtier », avec la mission de
  Marco : deux placements, deux voyages aux missions différentes. Tests : `tests/missions.test.js` (collecte, repères,
  carnet, XP, manifeste) et `JeuWorldTripGamificationTest` (XP et médailles calculés par le serveur sur les deux
  voyages, rien pour une mission pas finie).
- **Plan unique** : le plan de chaque scène (`src/scenes/<id>/plan.json`) décrit les obstacles ; le jeu s'en sert pour les collisions et la
  caméra, le script Blender pour construire le modèle. Aucune physique (WebAssembly interdit par la CSP) : collisions
  maison en JavaScript, testées (`npm test`).
- Aucun échange avec Navinum au lot 1 en dehors de la configuration, du bandeau, du joueur (`api.auth.reprendre()`)
  et de sa mémoire (`api.memoire`) : pas d'événement, pas de gamification.
- **Voyage à plusieurs** (0.8.0, #406, partie 1/2) : `x-navinum.joueurs` `{ min: 1, max: 8, seul: true }` ; joueur
  connecté (pas en mode borne) : écrans communs d'entrée en partie (`api.multijoueur.entree`) ; « Jouer seul » garde le
  voyage solo (une partie par mission, comme au lot 3). Le créateur lance une **partie de voyage** sans épreuve
  (variante `@voyage`, jamais un identifiant de mission), qui dure tout le voyage. Positions par `partie.positions()`
  (signal `pos` : centimètres, angle, allure, destination ; 4 par seconde au plus, battement de 3 s), interpolées
  (`creerSuivi()`, 350 ms de retard) ; chaque autre joueur est une copie du personnage à la couleur `--nv-joueur-n` de
  son rang (n = rang modulo 6), son nom et son initiale au-dessus ; départ décalé selon le rang. Liste de l'équipe
  dans le HUD (avatar #404 lu dans l'état partagé, sinon initiale ; « parti », « de retour », annoncés). **État
  partagé** : `destination` (quelqu'un prend la sortie : toute l'équipe part, panneaux refermés ; un joueur en
  chargement y va dès l'entrée), `avatars`, `vie` (battement de l'arbitre toutes les 5 min : la partie n'est
  abandonnée qu'après 15 min **sans écriture**, et les signaux n'en sont pas). Reprise : `partie.reprendre()` ramène
  dans la partie, à la destination du groupe. La mémoire garde la destination du voyage seul. Tests :
  `tests/equipe.test.js`.
- **Voyage à plusieurs, partie 2/2** (0.9.0, #406) : `x-navinum.partie.enchainement: true` (#467) : chaque **mission
  d'équipe est une épreuve** de la partie de voyage, lancée par le leader (`partie.epreuveSuivante(cle, { variante:
  '@voyage' })`) ; un coéquipier la **propose** (`proposition` dans l'état partagé), le leader lance ou refuse. Étapes
  `partage: true`, indices d'équipe, `revele: ["solution", "explication"]` : le premier qui répond juste règle l'étape
  pour tous (« Léa a répondu : … » chez les autres), un indice demandé par l'un s'affiche chez tous (#530 : bouton
  « Indice · −5 XP » dans les consignes d'équipe du HUD, « Indice de Tom : … » chez les autres). Fin d'épreuve :
  chacun envoie son `mission.terminee` (XP pour chacun, avec les indices de l'équipe comptés une fois, #530) sans quitter la partie, le leader attend le
  sien avant la mission suivante. **Destination suivante** : « Je suis prêt » (`prets` dans l'état partagé, « 2/3
  prêts »), départ quand tous les présents sont prêts, forcé par le leader 30 s après le premier « prêt » ; pas de
  départ en pleine mission. **Vocaux** : `api.voix.pour(partie)` (« Parler », « Écouter »), cachés
  sans voix (seul, mode borne, désactivée par le musée). Reprise en pleine mission par l'état de la partie ; la mémoire
  ne garde pas la mission d'équipe. Tests : `tests/missions-equipe.test.js` et `JeuWorldTripVoyageAPlusieursTest`
  (Léa et Tom, vrai manifeste). Détails : `interactifs/worldtrip/README.md`.
- **Lot 5, partie 1/2 (#484)** : en voyage seul, un compagnon (`compagnon: { actif, nom }`, « Lou » par défaut,
  manifeste 0.10.0) le suit, lui montre où aller (bouton du HUD ou touche C, #709 : étape en cours, mission
  à confier, puis ce qui reste à découvrir) et parle dans une bulle (une parole spontanée toutes les 20 s au plus,
  chacune annoncée). Personnage du jeu, pas un bot Navinum : il ne joue pas, n'envoie rien, ne connaît aucune
  solution ; à plusieurs, chacun le sien (#691). Aucun changement du socle. Tests : `tests/compagnon.test.js`, `tests/repliques.test.js`.
- **Lou mène à l'objet demandé (#673, manifeste 0.84.0)** : champ public et facultatif `ouChercher` d'une collecte (un emplacement de
  la scène, à 15 m au plus de l'objet) : Lou et le repère de mission y mènent, puis au personnage une fois un objet ramassé là et pas
  encore refusé par le serveur ; la solution reste secrète. Sans ce champ, Lou dit que l'objet reste à trouver
  (rempli partout depuis #767). Cible dans
  le dos : flèche de la ligne « À faire » (#690). Le jeu de données `worldtrip` est à recharger après
  l'import du manifeste. Test des données : `JeuWorldTripMissionsTest::testLEndroitOuChercherEstPresDeLObjet`.
- **Lot 5, partie 2/2 (#484)** : Lou accompagne les missions : sa tête et sa bulle en haut des panneaux
  d'étape et de réussite, `replique` facultative et **publique** par étape (manifeste 0.11.0, dite à l'ouverture tant que l'objet ou le lieu reste à trouver, #708),
  « Demander un indice à Lou · −5 XP » (même appel `partie.indice`, même prix ; aussi dans la bulle de son bouton),
  réactions aux verdicts (bravo, encouragement, « Tu veux un indice ? » à la 2e erreur) et danse à la fin, aide
  proposée au joueur immobile 45 s ; menu « Le compagnon parle de lui-même » (mémoire version 4). XP identiques avec
  ou sans compagnon (`JeuWorldTripGamificationTest`), `replique` sans solution (`JeuWorldTripMissionsTest`).
- **Lot 7, partie 1/8 (#487) : Marseille vers 1880, chaîne IGN** : `outils/ign/extraire.py` (données ouvertes de
  l'IGN, extrait versionné) puis `blender -b -P outils/blender/marseille.py` produisent, pour trois quartiers
  (`outils/ign/quartiers.json`), un modèle détaillé, un modèle allégé (`KHR_mesh_quantization`, objets répétés en
  instances) et un terrain binaire (relief, obstacles polygonaux ; `lireTerrain()`), reproductibles à l'octet. Ces
  ressources lourdes sont **hors Git**, publiées par `bin/publier-ressources` (#485, manifeste 0.12.0) et chargées
  par `api.ressources.url()` ; Q1 détaillé : 8,3 Mo, 2,2 Mo transférés en gzip. Aucun changement du socle.
  Régénérer : `interactifs/worldtrip/outils/README.md`.
- **Lot 7, partie 2/8 (#488, partie 1/2) : Marseille jouable, scène et collisions** : la scène `marseille` entre au
  catalogue (10 emplacements autour du quai des Belges, sortie au bord du quai ; manifeste 0.13.0). Les obstacles (près
  de 5 000 avec les terrains) sont rangés dans une grille de cases de 8 m (`src/logique/grille.js`) : déplacement,
  trajets et caméra ne testent que les cases voisines. `chemin()` reste dans la boîte départ-cible élargie de 40 m (360 m si rien n'est trouvé, #724, #779), et le chemin de Lou est cherché en plusieurs images (#731) ;
  la liste des lieux proches se limite à 60 m. Le voyage accepte 16 PNJ et 24 objets par destination (une petite scène reste
  bornée par ses emplacements). Tests sur les vrais terrains, s'ils sont générés : du quai des Belges au fort
  Saint-Jean et jusqu'aux pentes du Panier sans traverser bâtiment ni mer, en suivant le sol. Aucun changement du
  socle.
- **Lot 7, partie 2/8 (#488, partie 2/2) : quartiers à la demande, quartiers fermés** : le quartier du joueur et ceux
  à moins de 150 m en détail, les autres allégés (au départ : Q1 détaillé, 10,6 Mo au lieu de 15,3) ; les autres
  versions se chargent en arrière-plan, matières compilées avant la bascule ; écran de chargement du quartier (Mo
  reçus) si le joueur y entre avant. `ouvreApres` du plan ferme un quartier jusqu'à la n-ième mission réussie de la
  destination (Q2 après la 1re, Q3 après la 2e) : décor visible, polygone infranchissable, barrière d'octroi sur
  chaque passage, bulle « s'ouvre après la mission … » et « Voir sur la carte » (la carte agrandie depuis #492).
  Logique dans `src/logique/quartiers.js`, testée ; manifeste 0.14.0. Aucun changement du socle.
- **Lot 7, partie 3/8 (#489, partie 1/2) : rive nord et quais de 1880** : `outils/ign/1880.json`, seule source des
  écarts à l'IGN, appliqué par `outils/ign/retouches.py` à chaque lecture de l'extrait (modèles et terrains) : rive
  nord d'avant 1943 redessinée (maisons de la vieille ville tirées à graine fixe, hôtel de ville et églises gardés,
  tracé provisoire), kiosques, clubs nautiques et pontons d'aujourd'hui retirés. Sources du domaine public citées dans
  `LICENCE-GRAPHISMES.md`. Marge des trajets portée à 0,35 m (ruelles étroites). Manifeste 0.15.0. Aucun changement du
  socle.
- **Lot 7, partie 3/8 (#489, partie 2/2) : reste de la zone et noms de rues de 1880** : Centre Bourse remplacé par le
  vieux quartier d'avant 1912 (palais de la Bourse gardé), Mucem, villa Méditerranée et tours de plus de 35 m retirés ;
  `outils/ign/voies.json` (rues nommées d'aujourd'hui, BD TOPO) et la section `rues` de `1880.json` donnent 66 rues sous
  leur nom de 1880 (provisoires), dans `rues` de l'extrait retouché, pour la mini-carte et les plaques de rue de #492.
  Manifeste 0.16.0. Aucun changement du socle.
- **Lot 7, partie 4/8 (#490, partie 1/2) : monuments faits à la main** : section `monuments` de `outils/ign/1880.json`
  (bâtiments IGN de l'emprise retirés, pièces et murs devenus obstacles des terrains), chaque monument dessiné par son
  script `outils/blender/monuments/<script>.py` (formes et textures partagées : `monuments/formes.py`) : **fort
  Saint-Jean** (remparts sur le bord du rocher, porte côté ville, tour du roi René, tour du Fanal et sa lanterne,
  caserne) et **hôtel de ville** (bossages, arcades, étage à pilastres, balcon, blason, balustrade, toit de tuiles).
  Q2 : 5,7 → 6,1 Mo (fort +0,23 Mo, hôtel de ville +0,14 Mo). Manifeste 0.17.0. Aucun changement du socle.
- **Lot 7, partie 4/8 (#490, partie 2/2)** : **Consigne sanitaire** (parloir en arcades, pavillon jaune) et **chantier
  de la Major** (murs à bandes blanches et vertes, coupoles, tours et tambour dans leurs échafaudages, grue de bois),
  à la place des bâtiments IGN de leur emprise ; **Notre-Dame-de-la-Garde en silhouette au loin** : monument
  « lointain » (hors de la zone) dessiné dans son propre modèle (`marseille-lointain.glb`, « lointain » du plan),
  montré au-delà de la distance d'affichage par une homothétie de centre la caméra (même taille apparente, sans
  brume, `src/logique/lointain.js`), statue dorée qui brille par éclats avec les effets. Q2 : 6,1 → 6,46 Mo (Consigne
  +35 ko, Major +0,32 Mo), modèle lointain 39 ko. Manifeste 0.18.0. Aucun changement du socle.
- **Lot 7, partie 5/8 (#491, partie 1/2) : le quai des Belges et le mobilier de rue**. `marche()` de
  `outils/blender/marseille.py` : bornes d'amarrage, candélabres, **criée** au retour des pêcheurs (caisses de poissons
  en relief au sol), deux rangées d'étals face à face (oranges, citrons, épices, café, huile, savon, coquillages ; toile
  rayée posée à part pour alléger), piles de marchandises débarquées (sacs, tonneaux, caisses d'oranges, coton),
  charrettes à roues à rayons ; pavés plus doux ; **poteaux des plaques de rue** à 94 des 97 carrefours de
  `plaques.json` (pas sur un lieu du voyage rapide). Choix provisoire (réponse du musée attendue) : poisson aux halles
  Delacroix, criée et marchandises du port sur le quai. Trois traverses libres et rien à moins de 1,5 m d'un point du
  plan (le script lit `plan.json`) ; tout ce mobilier est obstacle (`outils/ign/marche.json`). Q1 détaillé 8,80 → 8,87
  Mo. Tests : `tests/quai.test.js` (points du plan et trajets des passants libres ; sur les vrais terrains, aucune
  poche fermée sur le quai, allée et traverses parcourues à pied). Manifeste 0.24.0. **Socle : rien.**
- **Lot 7, partie 5/8 (#491, partie 2/2) : les halles de Noailles**. `halles()` de `outils/blender/marseille.py` :
  **halle des Capucins** (piliers de pierre, toit de tuiles ; légumes, fruits, épices) et **halles Delacroix**
  (colonnes de fonte, toit de zinc ; poissons et coquillages), ouvertes sur les côtés, lanterneau à claire-voie, une
  rangée d'étals de chaque côté de l'allée centrale. Le bâtiment bas d'aujourd'hui à la place des halles Delacroix est
  retiré (`1880.json`, règle `halles-delacroix`) ; les quatre emplacements des halles (#493) sont déplacés dans les
  allées. Piliers et étals sont obstacles (`marche.json` ; étals en polygones tournés). Q1 détaillé 8,87 → 9,29 Mo.
  Tests : `tests/halles.test.js` (emplacements libres dans les allées ; sur les vrais terrains, aucune poche fermée
  sous les halles, on y va à pied depuis le lieu « Noailles »). Manifeste 0.25.0. **Socle : rien.**
- **Halles sur la carte, nord du quai marchable (#512)** : `outils/ign/carte.py` dessine les halles des Capucins et
  Delacroix sur le plan de la mini-carte (données partagées avec le script Blender dans `outils/ign/halles.py`). Au
  nord du quai des Belges, deux creux du relief d'aujourd'hui sous le niveau de la mer arrêtaient le personnage :
  nouvelle retouche `relief` de `1880.json` (points d'une zone relevés au sol du quai, jamais dans le bassin). Tests :
  `quai.test.js` (zone marchable, bassin bloquant), `carte.test.js` (halles sur le plan). Manifeste 0.25.1.
  **Socle : rien.**
- **Creux du relief et jambes coupées au bord du quai (#522)** : les treize autres creux isolés du relief d'aujourd'hui
  (derrière la Bourse, ouest du Panier, abords du bassin de carénage, quatre petits creux) sont relevés par sept
  nouvelles règles `relief` de `1880.json`. Au bord des quais, le relief marché (interpolé sur des cases de 10 m entre
  la terre et la mer) passait sous le sol affiché (1,2 m) et enfonçait le personnage : l'en-tête du terrain binaire
  porte désormais le sol minimal de la terre, que `hauteurSol()` respecte au-dessus du niveau de la mer. Tests :
  `creux.test.js`, `bord-quai.test.js`, `terrain.test.js`. Manifeste 0.41.2. **Socle : rien.**

- **Bord des quais (#514)** : le relief au pas de 10 m ne suit pas le mur du quai, si bien que le joueur, Lou et les
  passants marchaient dans l'eau. `obstacles_quais()` de `outils/ign/terrain.py` ajoute aux terrains une bande fine le
  long de chaque mur du bassin (0,15 m sur le quai, 1 m sur l'eau) : on s'arrête au bord, Lou et les trajets
  (`chemin()`) aussi. Trajets des passants `quai-du-port` et `rive-neuve` redessinés à terre. Tests :
  `tests/bord-quai.test.js`. Manifeste 0.26.0. **Socle : rien.**
- **Lot 7, partie 6/8 (#492, partie 1/2) : mini-carte, voyage rapide, plaques de rue** : plan vu du dessus dessiné par
  `outils/ign/carte.py` (WebP de 0,66 Mo, ressource publiée hors Git) et `carte` du plan ; mini-carte (ronde en bas à
  gauche au doigt, en haut à droite à la souris) : joueur, lieux découverts, but de la mission, quartiers fermés
  hachurés ; carte agrandie (M) qu'on glisse et zoome, liste « Voyage rapide » vers les `lieux` nommés du plan déjà
  découverts (à moins de 30 m), jamais dans un quartier fermé ; lieux découverts dans la mémoire (version 5, masque de
  bits par destination) ; plaques de rue émaillées aux 97 carrefours des rues de 1880 (`plaques.json`). Logique dans
  `src/logique/carte.js`, testée (`tests/carte.test.js`). Manifeste 0.19.0. Aucun changement du socle.
- **Lot 7, partie 6/8 (#492, partie 2/2) : ferry-boat** : `ferry` du plan (deux embarcadères : passeur, bateau à
  quai, arrivée ; durée), de l'hôtel de ville à la place aux Huiles en 30 s ; passeur (PNJ) à chaque quai, « Monter à
  bord », traversée animée (départ et accostage en douceur) qu'on peut passer (bouton, E, Entrée), descente en face,
  retour par l'autre passeur ; pas de traversée si un quai est dans un quartier fermé ; mouvements réduits : descente
  directe en face, sans mouvement de caméra imposé. Logique dans `src/logique/ferry.js`, testée
  (`tests/ferry.test.js`, coque dans l'eau sur les vrais terrains). Manifeste 0.20.0. Aucun changement du socle.
  **Correctif #516** (0.25.3) : le ferry passait à travers un trois-mâts du décor et des barques à quai, tirés au
  sort par `outils/blender/marseille.py` sans connaître sa route ; le script laisse désormais vide le couloir du ferry
  (coque balayée d'un quai à l'autre, à quai compris, plus 2 m de chaque côté) et écrit les emprises des bateaux posés
  dans `outils/ign/bateaux.json`, que `tests/ferry.test.js` confronte à la traversée (avec les vapeurs de `vie`).
- **Lot 7, partie 7/8 (#493, partie 1/2) : missions de Marseille vers 1880**, dans le jeu de données (parcours
  `marseille-1880`, troisième placement de `data/jeux/worldtrip`) : 7 PNJ en costumes de 1880, 6 objets, **4 missions**
  faites des étapes existantes et jugées par l'épreuve du serveur : *Le passeur de 1880* (Marco, patron du ferry-boat :
  dialogue, traversée, quiz place aux Huiles), *Les courses du restaurateur* (dialogue, collectes aux halles Delacroix,
  à la halle des Capucins et sur le quai, dialogue), *La patente de santé* (officier de santé de la Consigne sanitaire :
  dialogue, quiz libre pratique ou quarantaine, collecte du registre), *Une adresse dans le Panier* (trouver une porte
  d'après les plaques de rue, quiz sur le nom de la Canebière). Le Panier et l'entrée du port s'ouvrent après la 1re
  mission réussie, la rive sud après la 2e (`ouvreApres` du plan). Réglages du jeu : 4 missions par destination (au
  lieu de 3), 10 emplacements de plus sur la scène, apparences de 1880 (accessoires du personnage : chapeau, casquette,
  foulard, tablier, montrés aux seuls PNJ qui les portent, sac à dos caché), formes `registre`, `poissons`, `cordage`.
  Correctif : sur une grande scène, PNJ, objets et repères sont posés sur le relief (ils étaient à y = 0, enterrés hors
  du quai). Textes historiques provisoires, à relire par le musée ; poisson aux halles Delacroix en attendant sa
  réponse. Tests : `JeuWorldTripMarseilleMissionsTest` (un scénario par mission, voyage cohérent avec la scène, aucun
  secret public). Manifeste 0.21.0. **Socle : rien.**
- **Lot 7, partie 7/8 (#493, partie 2/2) : carnet des monuments, Marseille voyage par défaut**. Les `monuments` du plan
  de la scène (huit à Marseille, chacun lié à un lieu nommé de #492) sont découverts avec leur lieu : leur page entre
  dans l'onglet « Monuments n/N » du carnet (texte, « Le savais-tu ? », « Voir sur la carte »). La dernière page du
  voyage envoie l'événement `monuments.decouverts` `{ scene, decouverts, total }`, déclaré au manifeste : médaille
  unique « Marseille 1880 » par une règle du manifeste (sans XP, non contrôlée par le serveur). Voyage par défaut
  (`configSchema`) : Marseille vers 1880, ses PNJ et ses objets, sans les missions (secrètes) ; jeu de données :
  Marseille premier parcours, le marché et le village restent. Textes provisoires, à relire par le musée. Tests :
  `tests/monuments.test.js`, `JeuWorldTripGamificationTest`. Manifeste 0.22.0. **Socle : rien.**
- **Niveaux de difficulté** (#573, partie 1/2) : `decouverte` (par défaut : fond du port, 4 monuments) et `explorateur` (toute la
  ville), nommés « 1 · Premiers pas » et « 2 · Toute la ville » depuis #697 (« Découverte » et « Explorateur » plus bas). `niveaux` sur les éléments du plan et de la configuration, monuments « vus de loin » (`vue`),
  `src/logique/niveaux.js` ; 8 missions par destination.
  Détail : `interactifs/worldtrip/README.md`, « Niveaux de difficulté ». Manifeste 0.49.0. **Socle : rien.**
- **Niveaux de difficulté** (#573, partie 2/2) : deux missions courtes en Découverte (`passeur-de-1880-decouverte`,
  `courses-decouverte`, 3 indices par étape) dans le jeu de données, et une médaille de monuments par niveau : « Premiers pas à
  Marseille » (Découverte), « Marseille 1880 » (Explorateur). `monuments.decouverts` porte le niveau joué (`difficulte`, borné par
  le serveur). ⚠️ Sur un site déjà installé, reporter à la main dans l'admin la condition `difficulte == 'explorateur'` de la règle
  « Marseille 1880 » : l'import la signale sans la réécrire. Manifeste 0.50.0. **Socle : rien.**
- **Choix du niveau** (#574, partie 1/2) : sur l'écran de chargement, sous la barre. Seul, une carte par niveau proposé, le dernier joué
  (mémoire version 6) ou celui du musée déjà coché ; à plusieurs, l'hôte choisit (`partie.regler({ difficulte })`), ses coéquipiers
  voient son choix en direct, et son « Entrer » fige le niveau (`figer: true`). Un seul niveau proposé, destination suivante ou page
  rechargée : une ligne. Voyage que le niveau ne change pas (marché, village) : rien. Les modèles se chargent pendant le choix, les
  personnages et les objets sont posés ensuite. Détail : `interactifs/worldtrip/README.md`, « Choix du niveau ». Tests :
  `tests/choix-niveau.test.js`, partie à deux de `tests/parties`. Manifeste 0.51.0. **Socle : rien.**
- **Le niveau pendant le jeu** (#574, partie 2/2) : compteurs, carnet, carte et voyage rapide ne comptent que le contenu du niveau ; les
  quartiers absents sont barrés, avec la bulle « Au niveau 2 · Toute la ville, le voyage continue par ici. » (« Le voyage s'arrête ici. » si le
  musée ne propose pas ce niveau) ; le menu rappelle le niveau ; la médaille citée dans le carnet vient du plan (`medailles`). Une
  mission jouée seul règle sa partie au niveau joué avant de démarrer : `mission.terminee` porte ce niveau. Détail :
  `interactifs/worldtrip/README.md`, « Le niveau pendant le jeu ». Manifeste 0.52.0. **Socle : rien.**
- **Recette des niveaux** (#575) : Marseille jouée en entier aux deux niveaux, seul et à deux. Durées annoncées : Découverte environ
  20 min, Explorateur environ 50 min, calculées d'après les distances et les textes relevés en jouant (vitesses supposées : à confirmer
  avec des visiteurs). Une étape jouée devant un objet propose « Lire la fiche » ; les boutons des consignes d'équipe (« Lancer »…)
  répondent de nouveau au doigt et à la souris. Détail : `interactifs/worldtrip/README.md`, « Recette des niveaux et durées ».
  Manifeste 0.53.0. **Socle : rien.**
- **Lot 7, partie 8/8 (#494) : vie de la ville**. Section `vie` du plan de la scène (`trajets` des passants, `vapeurs`,
  cercles des `mouettes`), logique dans `src/logique/vie.js` (testée), affichage dans `src/scene/vie.js`. Marseille :
  passants en costumes de 1880 sur cinq trajets (quais, Canebière ; instances d'une silhouette animée par costume),
  barques et voiliers du décor qui tanguent à moins de 110 m de la caméra, flammes au vent, deux vapeurs et leur
  fumée, mouettes. Nombre selon le cran de qualité : passants 32 / 20 / 12 / 6, mouettes 10 / 6 / 4 / 0.
  Mouvements réduits : foule immobile, bateaux et pavillons arrêtés, pas de mouettes, fumée figée. Mesures
  (`?sansvie` pour comparer) : ordinateur 60 i/s (1,5 → 2,5 ms de processeur par image), téléphone émulé 30 i/s, le
  plafond (6,1 → 8,2 ms). Tests : `tests/vie.test.js` (nombre selon le cran, arrêt en mouvements réduits, trajets
  libres d'obstacles et vapeurs dans l'eau sur les vrais terrains). Manifeste 0.23.0. **Socle : rien.**
- **Jouabilité, zoom (#517)** : recul de 2 à 30 m, la caméra montant vers une vue d'ensemble (depuis #810, près du recul maximal seulement) ; recul
  lissé à l'affichage (aucun lissage en mouvements réduits) ; pincement au pavé tactile (`wheel` + `ctrlKey`), molette
  plus progressive, pincement au toucher même joystick tenu (`gestesScene()`), boutons + / − (44 px, à la souris seulement depuis #765) et touches + et −.
  Aides à jour. Tests : `tests/commandes.test.js`, `tests/camera.test.js`. Manifeste 0.27.0. **Socle : rien.**
- **Murs et caméra (#518)** : la caméra teste la forme exacte des obstacles (prismes des bâtiments, cylindres,
  boîtes) sur cinq rayons, au lieu de la boîte englobante qu'elle ignorait quand le point visé y était (on voyait
  derrière les façades de biais) ; recul avec hystérésis (retour après 0,5 s), montée contre un mur ; le personnage
  longe les murs de biais et une arrivée dans un obstacle est dégagée. Tests : `tests/murs.test.js`. Manifeste 0.28.0.
  **Socle : rien.**
- **Affichage façon arcade, partie 1/2 (#513)** : le bloc d'en-tête devient des éléments séparés (variante B de la
  maquette) : titre en grand à l'arrivée seulement (4 s, puis dans le Menu), capsule des compteurs (objets, XP,
  monuments), mission sur une ligne dépliable, pastilles de l'équipe, boutons en icônes seules sur téléphone ;
  mini-carte en bas à gauche sur ordinateur. Tests : `objetsDe()`,
  `xpDuVoyage()`. Manifeste 0.29.0. **Socle : rien.**
- **Affichage façon arcade, partie 2/2 (#513)** : barre de progression du voyage au bord bas (un segment par mission,
  étiquette « 1/4 », pourcentage sur ordinateur), « +1 » doré sur un compteur qui augmente (contour seul en mouvements
  réduits) et gain lu dans une zone polie à part, rappel des touches replié dans un bouton « Touches » (déplié au
  premier lancement, `options.touchesVues` en mémoire). Tests : `progressionDuVoyage()`, `gainsDuScore()`. Manifeste
  0.30.0. **Socle : rien.**
- **Caméra en rue étroite, lever les yeux, dézoom (#810)** : `src/logique/cadre.js`. Entre deux hauts murs, la caméra reste basse au lieu de monter
  au-dessus du joueur ; glisser vers le haut lève les yeux jusqu'au sommet d'un monument, repartir les baisse ; dézoomer garde l'angle choisi, la vue
  de dessus ne vient que près du recul maximal. Mesures avant / après : README du jeu. Tests : `tests/cadre.test.js`. Manifeste 0.142.0. **Socle : rien.**
- **Les pieds dans le sol (#814)** : le jeu reprend la diagonale que les modèles dessinent vraiment dans chaque case du relief, relevée par
  `outils/relief.mjs` dans `src/scenes/relief.json` (à refaire quand un terrain est reconstruit). Tests : `tests/relief.test.js`. Manifeste 0.143.0. **Socle : rien.**
- **La mission propose le tramway (#811)** : `proposerVehicule` d'une mission ; quand le ferry-boat ou la ligne de la ville épargne au moins 200 m de marche,
  « À faire », la flèche et Lou mènent à l'arrêt (`src/logique/vehicule-conseille.js`). S'en éloigner de 35 m, c'est choisir de marcher : tout mène alors au
  but. Réglé pour la mission de Jules, à Bordeaux, dont le billet se rapporte.
  `signalerObjet` : avant de parler du véhicule, Lou fait remarquer une fois l'objet de la première étape, s'il est tout près (`src/logique/objet-signale.js`).
  Tests : `tests/vehicule-conseille.test.js`, `tests/objet-signale.test.js`. Manifeste 0.144.0. **Socle : rien.**
- **Finitions de la caméra (#521)** : rotation au doigt deux fois plus douce qu'à la souris (`FACTEUR_TOUCHER`),
  tendelet du ferry-boat qui arrête la caméra (obstacle mobile `toitDuBateau()`), recul maximal borné par cran de
  qualité (`reculMaximal()` : 20 m en « basse », 14 m en « minimale »). Manifeste 0.31.0. **Socle : rien.**
- **Rendu plus réaliste, partie 1/3 (#520)** : outil de mesure `?perf=1` (images par seconde, 1 % le plus lent, temps
  processeur et carte graphique, appels de dessin, triangles, textures) et parcours de mesure fixe
  (`outils/mesure/parcours.mjs`, sur la carte graphique intégrée, jamais en rendu logiciel) ; occlusion ambiante cuite
  dans Blender (couleurs des sommets, aucun coût au rendu) ; ciel peint au chargement accordé à la brume et carte
  d'environnement des matières PBR, dans tous les crans ; budgets des crans « basse » et « minimale » vérifiés par un
  test. Réglages pour une autre ville : kit, « Rendu plus réaliste d'une grande scène ». Manifeste 0.32.0. **Socle :
  rien.**
- **Rendu plus réaliste, partie 2/3 (#520)** : ombres portées en temps réel (joueur, compagnon, PNJ, autres joueurs,
  objets, ferry-boat ; carte d'ombre qui suit le joueur, par pas d'un texel) et post-traitement (ACES, anticrénelage,
  occlusion ambiante à l'écran, halo du soleil sur l'eau), en « haute » et « moyenne » seulement
  (`src/scene/rendu.js`, `reglagesRendu()`) ; la baisse automatique coupe d'abord le post-traitement ; pas de halo en
  mouvements réduits. Les crans « basse » et « minimale » ne changent pas. Manifeste 0.33.0. **Socle : rien.**
- **Rendu plus réaliste, partie 3/3 (#520)** : matières de 1880 dans les modèles (pierre de taille des quais, tuiles
  des toits, textures deux fois plus fines avec grain, tous crans) ; eau riche en « haute » (reflets du ciel et des
  façades, vagues, écume au pied des quais, `src/scene/eau.js`) ; quatre ambiances de lumière (« Matin rasant », #680, par défaut dans les villes de 1880) déclarées par le plan de
  la scène (`ambiances`, `src/logique/ambiance.js`), choisies pour la recette par `?ambiance=`. Pas de KTX2 (gain trop
  faible pour le poids du décodeur). Manifeste 0.34.0. **Socle : rien.**

- **Personnages réalistes, partie 1/3 (#519)** : le personnage low poly devient un humain **MakeHuman / MPFB**
  (`outils/blender/humains.py`, réglages versionnés ; ressources CC0 du pack MakeHuman, captures de mouvement CMU pour
  la marche et la course, reciblées par `outils/blender/mocap.py`), même noms de matières et d'animations (apparences,
  accessoires de 1880 et couleur du joueur inchangés), matières PBR neutres sans éclairage cuit. Ressource hors du
  build (`modeles/personnage.glb`, 1 Mo, `api.ressources.url()`), décrite par `src/personnages.json` ; marche et course
  jouées à la vitesse du personnage (`cadence()`, pieds sans glissement). Licences : `LICENCE-GRAPHISMES.md` du jeu.
  Tests : `tests/personnages.test.js`. Manifeste 0.29.0. **Socle : rien.**
- **Personnages réalistes, partie 2/3 (#519)** : cinq humains générés par la même chaîne (`personnage` pour les
  joueurs, `homme`, `femme`, `ancien` pour les PNJ et passants selon leur apparence, `compagnon` pour Lou, enfant de
  1,2 m avec ses gestes) ; seuls les modèles utiles à la scène se chargent. **Niveaux de détail** : version de loin
  (un quart des triangles) au-delà d'une distance par cran (30, 22, 14, 10 m), avec hystérésis ; passants de loin en
  une matière unie (couleurs par sommet). Mesures sur l'Intel UHD intégré au niveau de la partie 1 ou mieux, téléphone
  approché à 30 i/s. Tests : `tests/personnages.test.js`. Manifeste 0.30.0. **Socle : rien.**
- **Robes de 1880 (#728)** : habitantes et passantes ont leur modèle, `femme1880` (jupe à ses propres os, que les jambes ne traversent pas).
  Manifeste 0.124.0. **Socle : rien.**
- **Ferry-boat de Marseille (#729)** : petit vapeur dessiné d'après des photographies anciennes (sources dans le README du jeu), formes et bois calculés
  (`src/scene/bateau.js`), places et traversée inchangées. Manifeste 0.125.0. **Socle : rien.**
- **Chevaux, calèches, charrettes et tramways (#730)** : formes lisses calculées (`src/scene/attelage.js`), jambes articulées au trot et au pas sans pied
  qui glisse, roues à rayons, version simple au loin ; mêmes tailles et mêmes trajets, toutes les villes. Manifeste 0.126.0. **Socle : rien.**
- **Ralentissements de la promenade (#731)** : le chemin de Lou figeait l'image ; il est cherché en plusieurs images (`chercherChemin()`, `poursuivre()`) et n'est plus
  refait à chaque image quand il n'existe pas. Mesures des quatre villes dans le README du jeu. Manifeste 0.127.0. **Socle : rien.**
- **Personnages réalistes, partie 3/3 (#519)** : la tête de l'avatar du joueur (#404) sur son personnage 3D
  (`src/logique/avatar3d.js`) : couleurs de peau et de cheveux, coupe (huit coiffures MakeHuman CC0), accessoire
  (lunettes, lunettes de soleil, chapeau, foulard, casquette), tenue (seul ; à plusieurs, la couleur du rang) ; chaque
  coéquipier avec son avatar (état partagé `avatars`), apparence par défaut sans réglages. Yeux et bouche non repris
  (invisibles à la distance de la caméra). Essais : `?avatar=<modèle>`. Réglages de toute la chaîne :
  `docs/projet/kit-developpeur.md`, « WorldTrip : décliner une ville ». Manifeste 0.31.0. **Socle et librairie : rien.**
- **Recette du Sprint 17** : sur ordinateur, le rappel des touches déplié se replie le temps d'une traversée du
  ferry-boat (il recouvrait le panneau « Passer la traversée »), puis se rouvre (`rappelPendantTraversee()`,
  `tests/ferry.test.js`). Ressources de Marseille régénérées une fois après les fusions (terrains, modèles, carte,
  humains), à publier au déploiement. Manifeste 0.35.0. **Socle : rien.**
  Mesure `?perf=1` : une texture partagée par des copies (PNJ) ne compte qu'une fois ; budgets de textures des crans
  basse / minimale relevés à 56 / 52 Mo avec les humains de #519 (à confirmer), fluidité tenue (60 i/s ordinateur,
  30 i/s téléphone approché).
- **Ferry-boat à plusieurs (#527)** : un seul bateau pour l'équipe dans l'état partagé (`ferry`) : le premier qui monte
  le lance (départ dans 8 s), les joueurs proches du passeur sont invités, « Partir » et « Passer » au
  lanceur seul (pour tout le bateau, en accéléré depuis #676) ; chacun anime le même bateau à l'horloge commune, passagers à bord, arrivée
  ensemble (`tests/ferry-equipe.test.js`). Manifeste 0.36.0. **Socle : rien.**
- **Invitation au ferry-boat sur téléphone (#535)** : pas d'invitation dans la bulle tant qu'un panneau modal est
  ouvert (il rend la page inerte), elle revient à la fermeture ; le panneau du passeur dit si le bateau de l'équipe
  attend à ce quai (attente mise à jour). Au toucher : « Embarquement… » (bouton désactivé), puis « Départ
  dans N s », ou la raison du refus (parti, complet) dans la bulle, ou « Réessayer » après un échec d'écriture
  (`bulleFerry()`, `tests/ferry-invitation.test.js`). Manifeste 0.41.1. **Socle : rien.**
- **Caméra et obstacles posés (#523)** : les étals, piliers, réverbères… (hauteurs comptées depuis le sol) sont mis à
  l'altitude du relief pour la caméra (`obstaclesPourCamera()`), qui ne les traverse plus ; étals des halles écrits avec
  un haut absolu dans le terrain Q1 (`outils/ign/terrain.py`, à publier au déploiement). Manifeste 0.41.2. **Socle :
  rien.**
- **Lot 8, partie 1/8 (#551) : Bordeaux vers 1880, chaîne IGN** : la chaîne de Marseille devient commune aux villes
  (`outils/ign/villes.py`, `outils/blender/ville.py`, un lanceur par ville) ; cinq quartiers, quais hauts sur la Garonne,
  pont de pierre praticable, ressources hors Git du même ordre de poids que Marseille. Scène **en préparation**
  (`enPreparation` du plan) jusqu'à #557 : ouverte par `?scene=bordeaux`, absente du schéma, donc de l'admin. Rien dans le moteur du
  jeu, le socle ni la librairie. Détail et mesures : `interactifs/worldtrip/README.md`, « Lot 8 ».
- **Lot 8, partie 2/8 (#552) : Bordeaux, reconstitution de 1880** : quai vertical de 906 m entre deux cales, berges en
  pente, rive des Queyries d'alors, navires à quai, grues et marchandises, rails du tramway, passerelle de 1860, fontaine
  des Trois Grâces ; bâtiments postérieurs ôtés ou ramenés à la hauteur de leurs voisins. Chaque écart à l'IGN porte sa
  source, ou `provisoire`, dans `outils/ign/bordeaux/1880.json`. Dans le jeu, une seule option : `couleurs.eauPropre` du plan
  (la scène garde la couleur de son eau malgré le thème). **Socle : rien.**
- **Lot 8, partie 3/8 (#553) : monuments de Bordeaux faits à la main (1)** : place de la Bourse, Grand-Théâtre, colonnes
  rostrales, porte Cailhau (on passe dessous) et pont de pierre avec ses pavillons d'octroi. Section `monuments` de
  `outils/ign/bordeaux/1880.json`, un script par monument dans `outils/blender/monuments/`, architecture classique partagée
  dans `ordonnance.py`. Rien dans le moteur du jeu. Manifeste 0.44.0. **Socle : rien.**
- **Porte de Bourgogne (#829)** : au pied du pont de pierre, l'arc de 1750-1755 remplace l'immeuble que la chaîne dessinait à sa place ; on passe dessous,
  la caméra aussi (`voutes`). Script `porte_de_bourgogne.py`, mêmes données et mêmes règles. Manifeste 0.154.0. **Socle : rien.**
- **Porte Saint-Pierre de Nantes (#832)** : le logis d'évêque posé sur la porte de ville, encore pris dans l'évêché en 1880 (on ne passe pas dessous), remplace
  l'immeuble dessiné à sa place ; la tour LU (1909) et la ruine de la porte Sauvetout sont retirées. Script `porte_saint_pierre.py`. Manifeste 0.160.0. **Socle : rien.**
- **Tour des Trinitaires et ouvrage du fort Saint-Nicolas (#833)** : à Marseille, deux « Tour, donjon » de l'IGN dessinés comme des maisons, refaits en pierre à la
  main. Scripts `tour_des_trinitaires.py` et `ouvrage_du_fort_saint_nicolas.py`. Manifeste 0.162.0. **Socle : rien.**
- **Lot 8, partie 4/8 (#554) : monuments de Bordeaux faits à la main (2)** : porte de la Grosse Cloche (on passe dessous),
  flèche Saint-Michel (114 m), gare d'Orléans, tour Pey-Berland et cathédrale Saint-André ; architecture gothique partagée
  dans `outils/blender/monuments/gothique.py`. **Silhouettes** : un monument marqué `silhouette` dans `1880.json` a sa
  version allégée dans le modèle lointain de la ville (`bordeaux-lointain.glb`) ; le jeu la montre quand le vrai se
  perd dans la brume, aussi voilée que lui et derrière les maisons (`silhouette()` de `src/logique/lointain.js`), et
  l'éteint dès qu'on le revoit. Manifeste 0.47.0. **Socle : rien.**
- **Lot 8, partie 5/8 (#555) : tramway à chevaux, une ligne à plusieurs arrêts** : la traversée du ferry-boat devient le
  véhicule de la scène, `ferry` (deux quais) ou `vehicule` (tracé, arrêts, vitesse, `desserte` par niveau) du plan, relus
  sous une même forme (`lireVehicule()` de `src/logique/ferry.js`, `src/logique/ligne.js`). Panneau du cocher (arrêt au
  choix, durée, arrêt fermé et sa mission) ; seul, « Descendre à « … » » au prochain arrêt ; à plusieurs, une voiture pour
  l'équipe, jusqu'à l'arrêt du lanceur (`ferry.vers` de l'état partagé). Bordeaux : Quinconces, Bourse, pont de pierre,
  Saint-Michel ; les deux premiers seulement en Découverte. Tests :
  `tests/ligne.test.js`, `tests/bordeaux.test.js`, partie à deux de `tests/parties`. Ferry de Marseille : inchangé.
  Manifeste 0.45.0. **Socle : rien.**
- **Lot 8, partie 6/8 (#556) : carte, plaques, voyage rapide et quartiers à ouvrir de Bordeaux** : `outils/ign/carte.py
  <ville>` dessine la carte de toute grande scène (échelle par ville, contour, ponts, voies ferrées) ; la ligne d'un
  `vehicule` et ses arrêts se voient sur la mini-carte et la carte agrandie, selon le niveau. Bordeaux : 13 lieux, les
  Chartrons ouverts dès l'arrivée depuis #745, Saint-Michel, La Bastide et Saint-André après deux missions ; noms de rues de 1880 avec leur source
  (`rues` de `outils/ign/bordeaux/1880.json`), à valider. Manifeste 0.46.0. **Socle : rien.**
- **Lot 8, partie 7/8, 1/2 (#557) : Bordeaux, la ville et le carnet** : marché des Capucins en plein air (halle de 1881 pas encore
  bâtie), neuf pages de monuments dont trois en Découverte (quatre avant #745), une médaille par niveau dans le plan, douze emplacements de plus,
  cinq formes d'objets (`billet`, `baril`, `plan`, `fagot`, `barrique`). En Découverte, le cœur du port et, depuis #745, les Chartrons. Manifeste
  0.54.0. **Socle : rien.**
- **Lot 8, partie 7/8, 2/2 (#557) : Bordeaux, les missions** : parcours `bordeaux-1880` du jeu de données (8 personnages, 6 objets,
  6 missions depuis #852), scène proposée dans l'admin. **Un événement de monuments par ville**, nommé par
  `evenementMonuments` du plan : `monuments.decouverts` (Marseille, inchangé) et `monuments.decouverts.bordeaux`, envoyé quand la
  ville est complète, sans attendre le reste du voyage ; médailles « Premiers pas à Bordeaux » et « Bordeaux 1880 ». Tests :
  `JeuWorldTripBordeauxMissionsTest`, `JeuWorldTripGamificationTest`, `tests/monuments.test.js`. Manifeste 0.55.0. **Socle : rien.**
- **Bordeaux en deux moitiés (#745)** : le nord au niveau 1 (Quinconces, Chartrons, place de la Comédie : trois missions, dont la nouvelle « Lever de
  rideau » de Madeleine), le sud puis la rive droite au niveau 2 (Pierrot, porte Cailhau, Baptiste). On ne repasse plus devant les Quinconces au niveau 2.
  Données seulement : jeu de données, plan de la ville, fiche du jeu. Mise à jour d'un site installé et mesures : README du jeu, « Bordeaux, les missions ».
  Tests : `JeuWorldTripBordeauxMissionsTest` (missions de chaque niveau), `tests/a-faire.test.js` (trajet), `tests/progression-bordeaux.test.js` (progression d'avant). Manifeste 0.140.0. **Socle : rien.**
- **Lot 8, partie 8/8 (#558) : vie de la ville de Bordeaux** : passants en costume de 1880, fiacres, charrettes, gabares et
  voiliers en circuit, navires à quai qui tanguent, et le tramway qui circule avec ses voyageurs quand aucun joueur n'est à
  bord (il attend celui qui est à l'arrêt). Section `vie` du plan (`ecart`, `circuits`, `amarres`), `voyageurs` et `pause` de
  `vehicule` ; `src/logique/vie.js` et `ronde.js`, `src/scene/circulation.js` et `figurants.js`. Seuls les plus proches de la
  caméra se voient, dans la limite du cran de qualité. Marseille inchangée. Manifeste 0.48.0. **Socle : rien.**
- **Lot 9, partie 1/9 (#659) : Nantes vers 1880, terrain et bras de la Loire** : troisième ville de la chaîne. Les bras de la Loire et le
  bas de l'Erdre, comblés depuis, sont relevés sur la carte de l'état-major (écart médian 12 m) ; île Feydeau entourée d'eau, cinq ponts
  provisoires praticables, quatre quartiers de 2,7 à 4,3 Mo. La chaîne sait maintenant faire une île (`iles`) et des bras étroits. Scène
  **en préparation** jusqu'à #667, ouverte par `?scene=nantes`. Détail : `interactifs/worldtrip/README.md`, « Lot 9 ». **Socle : rien.**
- **Lot 9, partie 2/9 (#660) : Nantes vers 1880, reconstitution, quais et chemin de fer** : immeubles d'après 1880 ramenés à la hauteur
  d'alors, même sans date dans l'IGN (`sans_annee`), Salorges et butte Sainte-Anne refaites, huit ponts dont deux fermés par une barrière
  (`ferme`), rails du chemin de fer et du tramway, deux petites gares, navires, marchandises, réverbères, rive sud au loin. Formes de port
  partagées avec Bordeaux (`outils/blender/port.py`). Détail : `interactifs/worldtrip/README.md`, « Lot 9 ». **Socle : rien.**
- **Lot 9, partie 3/9 (#661) : Nantes vers 1880, monuments (1)** : palais de la Bourse sans son aile de 1891, 46 maisons de l'île Feydeau
  (balcons, visages sculptés sobres, quelques-unes un peu penchées), marché et quai en hémicycle de la Petite-Hollande, Sainte-Croix et son
  beffroi, visible de loin. Manifeste 0.74.0. Détail : `interactifs/worldtrip/README.md`, « Lot 9 ». **Socle : rien.**
- **Lot 9, partie 4/9 (#662) : tramway de Nantes, sans chevaux** : `traction` de `vehicule` dans le plan, `chevaux` par défaut ou
  `automotrice` (réservoir cylindrique sur la plate-forme avant, ni cheminée ni fumée). Cinq arrêts de Sainte-Anne au château, deux en
  Découverte. Bordeaux et le ferry de Marseille inchangés. Manifeste 0.75.0. **Socle : rien.**
- **Lot 9, partie 5/9 (#663) : carte, plaques, voyage rapide et quartiers à ouvrir de Nantes** : mini-carte avec les bras de la Loire et
  l'Erdre, 15 lieux, la Fosse après une mission, Graslin et le château après deux, Découverte au cœur du port ; noms de rues de 1880 avec leur
  source (`rues` de `outils/ign/nantes/1880.json`), à valider. Dans toutes les villes, le nom d'un quartier fermé reste dans son quartier. Manifeste 0.76.0. **Socle : rien.**
- **Lot 9, partie 6/9 (#664) : Nantes vers 1880, monuments (2)** : château des ducs (cour fermée, sans la tour des Espagnols, sans les
  restaurations d'après 1880, douves à sec) et cathédrale, son chœur en chantier (échafaudages, grue, atelier des tailleurs de pierre) et sa
  silhouette au loin. Manifeste 0.77.0. Détail : `interactifs/worldtrip/README.md`, « Lot 9 ». **Socle : rien.**
- **Lot 9, partie 7/9 (#665) : Nantes vers 1880, monuments (3)** : théâtre Graslin, place Royale et sa fontaine, passage Pommeraye que l'on
  traverse, escalier Sainte-Anne que l'on monte. `rampes` du plan : escaliers et galeries dont le sol suit un profil exact. Manifeste 0.78.0.
  Détail : `interactifs/worldtrip/README.md`, « Lot 9 ». **Socle : rien.**
- **Lot 9, partie 8/9 (#666) : Nantes, la vie de la ville** : passants, fiacres, charrettes, gabares, bateaux plats, voyageurs du tramway, comme à
  Bordeaux. Deux nouveautés dans la section `vie` du plan : `postes` (groupes immobiles d'un marché ou d'un chantier, avec étals et paniers, qui
  arrêtent le joueur) et le circuit `bateau-plat`. Les matières de cette vie sont figées, dans toutes les villes. Manifeste 0.79.0. **Socle : rien.**
- **Lot 9, partie 9/9 (#667) : Nantes, les missions** : parcours `nantes-1880` du jeu de données (7 personnages, 6 objets, 4 missions en
  Explorateur, 2 en Découverte), dix pages de carnet, scène proposée dans l'admin. Événement `monuments.decouverts.nantes`, médailles « Premiers pas
  à Nantes » et « Nantes 1880 », formes d'objets `feuilles` et `maillet`. Tests : `JeuWorldTripNantesMissionsTest`. Manifeste 0.80.0. **Socle : rien.**
- **Bordeaux, finitions 1/2 (#584)** : deux tentes, une baraque et un abri ouvert sur les quais, d'après deux vues anciennes (section
  `abris` de `1880.json`) ; 28 voies au nom sans doute postérieur à 1880 restent tracées, sans nom ni plaque (`nom` nul dans `rues`).
  Manifeste 0.56.0. **Socle : rien.**
- **Finitions 2/2, les vagues (#584)** : en « haute », les vagues et l'écume (#520) se répètent enfin sur toute l'eau, à Bordeaux
  comme à Marseille ; avant, l'eau était lisse avec des traits blancs, et l'écume une ligne continue. Les autres crans, dont
  celui des téléphones par défaut, ne changent pas. Manifeste 0.57.0. **Socle : rien.**
- **Relecture du lot (#552, #557)** : textes des niveaux valables pour les deux villes ; îlot récent derrière le quai des Chartrons
  ramené à une hauteur d'époque (règle `ilot-recent-des-chartrons`, quartier q2 reconstruit). Manifeste 0.58.0. **Socle : rien.**
- **Tutoriel, partie 1/2 (#581)** : quatre écrans courts à lire pendant le chargement, réglés dans l'admin : « Ta mission » dans chaque
  destination (`accueilTutoriel`), les commandes dans l'onglet « Tutoriel » (`tutoriel.ecrans`, par appareil, seul ou à plusieurs).
  Premier jeu à employer `navinum-texte` et `api.texte`. Tests : `tests/tutoriel.test.js`, `JeuWorldTripMissionsTest`. Manifeste
  0.59.0. **Socle : rien.**
- **Tutoriel, partie 2/2 (#581)** : tutoriel, puis niveau, puis « Entrer ». Chaque écran se montre une fois par joueur
  (`api.dejaVu`, premier jeu à l'employer) : « Ta mission » par scène, les commandes pour tout le jeu, « À plusieurs » à la première
  partie à plusieurs. « Revoir le tutoriel » sur l'écran de chargement. À plusieurs, personne n'attend : une ligne dit qui lit et qui
  est déjà sur place (signal éphémère `lecture`). Mémoire du jeu bornée à 31 000 octets (#700, #868) : il reste de la place aux écrans vus. Captures et
  portraits livrés avec le jeu (`outils/portraits/`). Tests : `tests/tutoriel.test.js`, `tests/lecture.test.js`. Manifeste 0.60.0.
  **Socle : rien.**
- **Conseils dans le jeu (#582)** : des bulles, la première fois seulement (boussole, premier habitant à portée, première mission, premier objet, premier monument),
  réglées dans l'onglet « Tutoriel » (`tutoriel.bulles`, un texte par appareil). Jamais bloquantes ; « Plus de conseils » les coupe. Menu,
  Aide : « Revoir le tutoriel » (`api.dejaVu.effacer()`) et « Conseils dans le jeu ». Placement pur et testé
  (`src/logique/conseils.js`). Tests : `tests/conseils.test.js`. Manifeste 0.61.0. **Socle : rien.**
- **Indice de l'équipe repliable (#592)** : à plusieurs, la ligne « Un indice pour l'équipe : −5 XP chacun » se replie par une croix en
  un bouton « Aide », chez ce joueur seulement ; un nouvel indice d'un coéquipier la déplie une fois. Croix « Fermer » commune à
  tous les panneaux du jeu, sauf le tutoriel (« Passer »). Tests : `tests/aide-equipe.test.js`. Manifeste 0.62.0. **Socle : rien.**
  Depuis #765, seulement dans une ville sans compagnon.
- **Sur un vrai téléphone (#765)** : écran de jeu fixe, comme l'en-tête (sur iPhone, une page restée défilée cachait le haut du HUD) ; plus de boutons
  + et − au doigt, « Distance de la caméra » dans le menu pour qui ne pince pas ; avec un compagnon, plus de ligne d'indice ni de bouton
  « Aide » : l'indice d'un coéquipier arrive par une carte, avec son coût, et reste dans la bulle de Lou. Tests :
  `tests/telephone.test.js`. Manifeste 0.128.1. **Socle : rien.**
- **Boussole du bloc « À faire » (#766)** : grand cadran dont l'aiguille montre la cible, action, lieu et distance en grand. Le bloc s'ouvre au début
  d'une mission (#828), se replie dès que le joueur marche (`src/logique/repli.js`), un toucher le rouvre ; bulle « Suis la flèche ! » la première fois
  (`tutoriel.bulles.boussole`). Joueurs à leur couleur (`--nv-joueur-N`) sur les cartes, le mien compris ; une seule bordure de 3 px
  (`--wt-bordure`). Tests : `tests/repli.test.js`. Manifeste 0.129.0. **Socle : rien.**
- **D'une mission à l'autre (#769)** : écran « Mission réussie ! » commun (équipe, XP, médailles, phrase de Lou, prochaine mission), carte de la mission
  proposée (« Lancer pour l'équipe », « Plus tard » chez le leader ; les autres voient qui ils attendent), bandeau « Nouvelle mission » chez tous. Joueur
  occupé ou page en veille : dans l'ordre, une fois l'écran libre. Mission `sobre` : sans fête. Ce que fait un coéquipier est une notification à
  sa couleur, qu'un toucher ferme. Bouton « Couper les voix » supprimé. Tests : `tests/annonces.test.js`. Manifeste 0.130.0. **Socle : rien.**
- **Se répartir la recherche (#767)** : à plusieurs, Lou propose une fois par mission de se partager le travail (un cherche l'objet, un autre va voir les
  monuments). Dans toutes les villes et à tous les niveaux, une étape de recherche a `aChercher` et `ouChercher` (la flèche y mène), et son premier
  indice dit où aller. Jeu de données à recharger ; README du jeu, « Recette d'une ville ». Tests : `tests/a-faire.test.js`,
  `JeuWorldTripMissionsTest`. Manifeste 0.131.0. **Socle : rien.**
- **Guidage par le vrai chemin (#779)** : la boussole, ses mètres, les chevrons au bord de l'écran et ce que Lou dit de la distance suivent le chemin qu'on
  marche, pas la ligne droite à travers l'eau (`src/logique/guidage.js`, `direction.js`). Tests : `tests/guidage*.test.js`, `tests/direction.test.js`.
  Manifeste 0.133.0. **Socle : rien.**
- **Bouton d'action rond, « Nouvelle mission » en deux blocs, compteurs dans le carnet (#780)** : un symbole et un verbe au-dessus du joystick, le nom
  au-dessus du point ; le personnage parle dans une bulle avec son visage, les étapes sont dans un cadre à part ; objets, monuments et missions dans le bouton du
  carnet, la capsule et l'étoile des XP disparaissent (l'en-tête commun les montre). Tests : `tests/bouton-action.test.js`, `tests/score.test.js`.
  Manifeste 0.134.0. **Socle : rien.**
- **Suivre un lead, essai (#781, étape 1)** : éteint par défaut ; avec `?suivre` dans l'adresse du leader, les autres joueurs marchent dans ses pas (`suivre` dans
  l'état partagé, `src/logique/suite.js`), tournent leur vue librement, écoutent et lisent, sans mission ni objet. Lead parti ou silencieux 10 s : ils
  sont libres. Marche à suivre sur trois appareils : README du jeu. Tests : `tests/suite.test.js`. Manifeste 0.135.0. **Socle : rien.**
- **Retours de La Rochelle (#783)** : « Mission réussie » sur deux colonnes dès que l'écran est couché, seule la suite défile ; la bulle de Lou se ferme quand le
  joueur marche ; un but en vue devant lui est « devant nous » ; à une collecte, la consigne renvoie au carnet si l'objet y est peut-être déjà ; dans une
  étape, le personnage parle dans une bulle claire avec son visage. Tests : `tests/bulle-claire.test.js`. Manifeste 0.136.0. **Socle : rien.**
- **« Nouvelle partie », seul ou à plusieurs (#786)** : à l'entrée d'une ville commencée, « Jouer à plusieurs » ouvre les écrans communs sans rien effacer.
  Une mission en cours attend tant qu'aucune partie n'est créée ou rejointe. Pas de choix sans joueur, sur une borne ou un appareil partagé. Tests :
  `tests/nouvelle-partie.test.js`. Manifeste 0.138.0. **Librairie 0.117.0** : `partie.mettreEnReserve()` (kit, « Quitter une partie en cours pour une autre »).
- **Lou montre le même point que la flèche (#792)** : à côté du joueur, elle ne suit plus un ancien chemin ; elle repart devant sur celui de la flèche
  (`montrerLeCote()`). Tests : `tests/lou-fleche.test.js`, trajets témoins `tests/temoins-*.test.js` (terrains nécessaires). Manifeste 0.139.0. **Socle : rien.**
  En découverte, si la flèche passe à un autre monument en route, Lou qui guide y va aussi, sans un mot (`autreMonument()`, `rediriger()`). Tests :
  `tests/lou-monument.test.js`. Manifeste 0.145.0.
- **Contourner les passants et les attelages (#784)** : le joueur, Lou et la marche automatique glissent autour des passants, fiacres et charrettes affichés ; un
  mobile qui arrive sur le joueur l'écarte de côté, et sans place il est traversé (`src/logique/mobiles.js` du jeu). Tests de toutes les villes, « Recette d'une
  ville » dans le README du jeu. Manifeste 0.137.0. **Socle : rien.**
  Depuis #837, un passant qui va de travers n'emmène plus le joueur avec lui, et la marche automatique (Lou comprise) poussée derrière un coin de mur revient
  sur son chemin ; chaque marche des missions est testée à 30 instants de la foule (`tests/foule-instants*.test.js`). Manifeste 0.161.0. **Socle : rien.**
- **Carnet de l'équipe (#770)** : un objet de mission trouvé par un joueur entre dans le carnet de tous, avec « Trouvé par Léa » à sa couleur, pour toute la
  partie (`trouves` dans l'état partagé ; après elle, « Trouvé par ton équipe », sans nom gardé). Il reste à ramasser dans la scène des autres, sans
  doublon. +5 XP au premier qui le trouve (`objet.trouve`), jugé par le serveur. Tests : `tests/carnet-equipe.test.js`,
  `JeuWorldTripVoyageAPlusieursTest`. Manifeste 0.132.0, à importer. **Socle : option `premier` des découvertes** (`gamification.md`).
- **Un décor plus clair (#593)** : à Marseille et à Bordeaux, la vue porte à 1 120 m en « haute » (480 avant) et à 700 m en « basse »
  (240 avant), et la brume ne commence qu'à la moitié. Fluidité gardée en bornant le reflet de l'eau (400 m) et l'occlusion à l'écran
  (300 m) ; pied de la colline de Notre-Dame-de-la-Garde fondu dans l'horizon. Mesures : README du jeu. Manifeste 0.63.0. **Socle : rien.**
- **Ciel ensoleillé (#616)** : le ciel est un décor, sa couleur vient de la scène (`couleurs.ciel` du plan), le thème n'est plus qu'un
  repli (`couleursCiel()` de `src/logique/ambiance.js`). Bleu franc, horizon clair, soleil plus bas et visible, façades plus chaudes ;
  « Matin brumeux » reste gris. Garonne ocre malgré le reflet du ciel (`refletEau`). Manifeste 0.67.0. **Socle : rien.**
- **Aperçu du tutoriel dans l'admin (#580)** : dans les onglets « Tutoriel » et « Destinations », les vrais écrans du jeu
  (`apercu.html`) suivent la saisie ; les repères d'un écran « zoom » se posent en cliquant sur l'image. README du jeu, « Aperçu dans
  l'admin ».
- **Fin d'un niveau (#684)** : la photo de 1880 ne se prend plus qu'une fois, à la dernière mission de la ville au niveau joué. Puis un
  panneau propose le niveau suivant du manifeste, dans la même page (carnet, XP et joueur gardés) ; à plusieurs, le leader décide et l'état
  partagé porte le nouveau `niveau`. Tests : `tests/fin-niveau.test.js`. Manifeste 0.93.0. **Socle : rien.**
- **Monument découvert et objectif (#685)** : carte d'avis à l'écran (elle ouvre la page du carnet), pastille du carnet jusqu'à la lecture,
  ligne d'objectif et repère vers le monument le plus proche quand aucune mission n'est en cours, bulle `tutoriel.bulles.monument`. Les
  messages qui n'étaient lus que par les lecteurs d'écran (médaille, objet…) se montrent aussi. Tests : `tests/objectif.test.js`.
  Manifeste 0.94.0. **Socle : rien.**
- **Ligne « À faire » (#690)** : toujours visible, elle dit quoi faire et où (distance, flèche), seul ou à plusieurs, à la place du bandeau de
  mission et de la ligne des monuments. Un seul objectif courant (`src/logique/objectif.js`) pour la ligne, le repère principal, les cartes et
  Lou, qui l'annonce et propose son aide. Champs d'étape facultatifs et publics `aChercher`, `aVoir`, et `ouChercher` pour les quiz et
  dialogues ; jeu de données à recharger. README du jeu, « Recette d'une ville ». Tests : `tests/a-faire.test.js`. Manifeste 0.95.0.
  **Socle : rien.**
- **Lou sait ce qui est fait (#708)** : la `replique` d'une étape n'est dite que tant que l'objet reste à trouver ou le lieu à voir ; ensuite
  Lou dit ce qui est fait, puis la suite, d'après le même objectif que la ligne « À faire ». Une bulle dont l'objectif change disparaît ; une
  mission proposée montre ce qui en est « déjà trouvé » ou « déjà vu ». Jeu de données à recharger. Tests : `tests/lou-sait.test.js`.
  Manifeste 0.108.0. **Socle : rien.**
- **Mémoire ville par ville (#694)** : toutes les villes sont le même interactif, donc une seule `api.memoire` ; sa version 7 y range une
  progression par ville (désignée par ses scènes), réglages communs, et réécrit telles quelles les villes non ouvertes. Aucun
  changement du socle. Tests : `tests/memoire-villes.test.js` ; détail dans le README du jeu.
- **Niveau précédent fini (#695)** : dans la même ville, il ouvre tous les quartiers du niveau joué (`ouvreApres` ne ferme plus rien) ; à
  plusieurs, d'après les missions de l'équipe dans la partie. Une phrase le dit à l'arrivée, et le carnet montre une ligne par niveau
  (« 1 · Premiers pas 2/2 », « 2 · Toute la ville 0/2 »). Tests : `tests/fin-niveau.test.js`. Manifeste 0.99.0. **Socle : rien.**
- **Deux niveaux en progression (#697)** : « 1 · Premiers pas », puis « 2 · Toute la ville », ouvert ville par ville quand les missions du niveau
  d'avant (ordre du manifeste) sont réussies ; carte grisée avec sa raison, sinon. À plusieurs, plus de la moitié des présents doivent l'avoir
  fini, ou l'équipe avoir réussi toutes ses missions dans la partie en cours (#702, joueur absent puis revenu compris, manifeste 0.106.0).
  Après le premier niveau, tous les quartiers sont ouverts dès l'arrivée (remplace la règle de #695). Cinq missions du niveau 2 qui répétaient le niveau 1 sont retirées du jeu de données (à recharger). `?niveau=` passe outre, pour les essais. Tests :
  `tests/fin-niveau.test.js`, `tests/choix-niveau.test.js`. Manifeste 0.103.0. **Socle : rien.**
- **Recommencer cette ville (#696)** : bouton du menu, confirmé dans un panneau. Efface la progression de la ville ouverte (tous niveaux) dans
  `api.memoire`, ou dans l'attente de l'onglet sans joueur ; autres villes, réglages, XP et médailles gardés. Absent à plusieurs et sur un
  appareil partagé. Une mission refaite rapporte à nouveau ses XP (nouvelle partie). Tests : `tests/recommencer.test.js`. Manifeste 0.100.0.
  **Socle : rien.**
- **Retrouver sa position (#687)** : seul, le joueur revient là où il était (connexion, portail, page rechargée), avec « Continuer » et
  « Nouvelle partie » (efface la ville, après confirmation ; 0.116.0) à l'entrée ; reprise directe au retour d'une connexion. Position gardée par ville et par niveau, toujours à
  pied, revérifiée à la lecture ; rien à plusieurs ni sur un appareil partagé. Tests : `tests/position.test.js`. Manifeste 0.101.0.
  **Librairie 0.110.0** : `api.memoire.ecrire(etat, { keepalive: true })`.
- **« Entrer » répond tout de suite (#689)** : « On y va… » affiché avant tout travail ; ce qui ne dépend pas du niveau est préparé pendant que
  le joueur le choisit, par morceaux ; la ville se dessine derrière l'écran de chargement, qui s'efface une fois qu'elle répond. Même chose
  à la ville et au niveau suivants. Tests : `tests/entree-visible.test.js`. Manifeste 0.102.0. **Librairie 0.111.0** : `api.boutons`
  (kit, « Boutons « en cours » »), posé aussi sur le portail, l'entrée en partie et la saisie du nom en borne des autres jeux.
- **Vue nette au loin (#683)** : dans les trois villes, la brume commence à 900 m (`brume` du plan, par cran) et les quartiers éloignés passent en
  détail sur ordinateur, un par un, après l'entrée ; premier effet retiré si l'image ralentit. Sur téléphone aussi
  depuis #715 (manifeste 0.115.0), dans un budget réparti par carreaux ; rien de plus sur un petit téléphone ou une connexion lente. Modèles des trois villes refaits (normales justes) : 27 ressources à publier au déploiement. Tests :
  `tests/qualite.test.js`, `tests/quartiers.test.js`, `tests/quantifier.test.js`. Manifeste 0.105.0. **Socle : rien** (limite de JavaScript hors
  moteur relevée à 1 000 000 d'octets).
- **La Rochelle vers 1880, partie 1/8 (#717) : terrain, deux hauteurs d'eau, horizon sur la mer** : quatrième ville de la chaîne, port vide à marée basse
  à côté de deux bassins pleins (`nappes`, `vases`, `terres` des retouches), un seul miroir posé sur l'eau proche. Scène **en préparation** jusqu'à #724, ouverte par
  `?scene=la-rochelle`. Manifeste 0.116.0. Détail : `interactifs/worldtrip/README.md`, « La Rochelle vers 1880 ». **Socle : rien.**
- **La Rochelle vers 1880, partie 2/8 (#718) : la ville de 1880** : Gabut à moitié démoli (dessin plausible), canal Maubec ouvert, église
  Saint-Jean-du-Pérot, rails, bâti récent ôté ou abaissé ; remparts, fossé, gares et reste de la ville au loin. Manifeste 0.117.0. **Socle : rien.**
- **La Rochelle vers 1880, partie 3/8 (#719) : la tour Saint-Nicolas**, premier monument au nouveau niveau de détail : état de 1880, sans créneaux.
  Budget par monument (12 000 triangles, 0,8 Mo, 2 matières) et méthode dans `interactifs/worldtrip/outils/README.md`. Manifeste 0.118.0. **Socle : rien.**
- **La Rochelle vers 1880, partie 4/8 (#720) : tours de la Chaîne et de la Lanterne, Grosse Horloge** où l'on passe du port à la ville. Terrains : nouvelle
  sorte d'obstacle « voûte », suspendue, qui arrête la caméra et pas les personnages (`voutes` d'un monument). Manifeste 0.119.0. **Socle : rien.**
- **La Rochelle vers 1880, partie 5/8 (#721) : hôtel de ville** (on entre dans la cour), **hôtel Fleuriau, Bourse** (on marche sous les arcades), temple
  et cathédrale sans tours. Module de façades `outils/blender/monuments/facades.py`. Manifeste 0.120.0. **Socle : rien.**
- **La Rochelle vers 1880, partie 6/8 (#722) : arcades de la rue du Palais** où l'on marche jusqu'à la Bourse (règle `galerie`, `outils/ign/galeries.py`),
  autres rues en creux, mini-carte (vase, chenal, bassins pleins), plaques aux noms de 1880, voyage rapide ; « La ville » au niveau 2 seulement.
  Manifeste 0.121.0. **Socle : rien.**
- **La Rochelle vers 1880, partie 8/8 (#724) : missions, deux niveaux, médailles et fiche** : 4 missions, 8 monuments, « La Rochelle 1880 » et sa médaille de
  niveau 1 ; proposée dans l'admin. Dans une exposition à part (cinq parcours au plus par exposition). Nouveautés pour toutes les villes : mission au ton
  sobre (`ton`), fond voulu de la photo (`photo.fonds` ; depuis #809 pour chaque fin de niveau des quatre villes, l'appareil un peu plus loin), Lou qui contourne un grand bassin, prise des images de la fiche (`outils/vues`). Tests :
  `JeuWorldTripLaRochelleMissionsTest`. Manifeste 0.123.0. **Socle : rien.**
- **Paris, juillet 1880, partie 1/10 (#750) : terrain, Seine, quais et quatre quartiers** : cinquième ville de la chaîne, l'île de la Cité entre deux bras, quais
  hauts et quais bas des pontons, Tuileries et Champ-de-Mars à 4 km. Nouveau dans la chaîne : `ports`, `decor`, îles, terrain en version 2, calcul des trajets
  d'une ville (`outils/ign/trajets.mjs`). Trois niveaux prévus (`outils/ign/paris/niveaux.json`), pas encore joués (#760). Scène **en préparation**, ouverte par
  `?scene=paris`. Manifeste 0.146.0. Détail : `interactifs/worldtrip/README.md`, « Paris, juillet 1880 ». **Socle : rien.**
- **Paris, juillet 1880, partie 2/10 (#751) : la ville, ses ponts, ses toits et ses façades** : immeubles à toit de zinc, ponts de 1880 (pont des Arts à neuf
  arches, pont Notre-Dame à cinq), bâtiments récents ôtés ou abaissés, ville au loin jusque dans la brume. Nouveau dans la chaîne : `immeubles`, `style` des
  ponts, `horizon`. Poids avant les monuments : 104 appels et 165 k triangles au pire en « basse ». Manifeste 0.146.0. **Socle : rien.**
- **Paris, juillet 1880, partie 3/10 (#752) : Notre-Dame et le parvis** : façade aux 28 rois, chimères, flèche de 1859, arcs-boutants, chevet, sacristie ; parvis
  vide au sud, promenade plantée. Version proche, allégée et silhouette au loin (`paris-lointain.glb`). Pire vue en « basse » : 107 appels et 180 k triangles.
  Manifeste 0.146.0. **Socle : rien.**
- **Paris, juillet 1880, partie 4/10 (#753) : palais de Justice, Sainte-Chapelle, tour de l'Horloge et Pont Neuf** : palais redessiné aile par aile (cours, trois tours rondes,
  restes de l'incendie de 1871), chapelle et flèche, horloge lisible, demi-lunes où l'on entre, statue d'Henri IV, marché aux fleurs. Nouveau dans la chaîne :
  `refuges` et `consoles` des ponts. Pire vue en « basse » : 120 appels et 228 k triangles. Manifeste 0.148.0. **Socle : rien.**
- **Paris, juillet 1880, partie 5/10 (#754) : Hôtel de Ville en chantier, tour Saint-Jacques, place du Châtelet et Hôtel-Dieu** : chantier d'après le tableau de Dargaud (1880), blocs
  de pierre qu'on contourne, square ouvert, deux théâtres et fontaine du Palmier. Nouveau dans la chaîne : `monuments/repere.py`, horizon coupé en secteurs. Pire vue en
  « basse » : 155 appels et 251 k triangles. Manifeste 0.149.0. **Socle : rien.**
- **Paris, juillet 1880, partie 6/10 (#755) : ruines des Tuileries, jardin, pavillons de Flore et de Marsan, arc du Carrousel, palais d'Orsay en ruine** : murs percés à jour
  d'après les photographies de 1871 et le plan de 1878, palissade qui ferme les ruines, pont des Arts à huit arches. Nouveau dans la chaîne : `monuments/brule.py`, `net`
  des `sols`, `portees` des ponts. Pire vue en « basse » : 125 appels et 231 k triangles. Manifeste 0.150.0. **Socle : rien.**
- **Paris, juillet 1880, partie 7/10 (#756) : bateau à quatre arrêts, carte, plaques, voyage rapide** : `traction: "vapeur"` d'une ligne, `dureeMax` et `lou` (phrases du
  compagnon à bord) ; `dessous` d'un pont, sous lequel la caméra passe avec le bateau ; véhicule à quai au départ du niveau. Noms de rues de 1880 sourcés, cinq laissés vides.
  Manifeste 0.151.0. **Socle : rien.**
- **Paris, juillet 1880, partie 8/10 (#757) : veille de la fête, passants et omnibus** : drapeaux et lanternes sur l'île surtout, aucun aux ruines ; forme générique `omnibus` de
  `vie.circuits` ; bateaux-lavoirs, fontaines Wallace, caisses de livres. Réglages génériques du plan pour tenir le budget d'un téléphone : `dalles` et `vie.porteeVehicules`. Pire vue en
  « basse » : 239 k triangles, foule comprise (268 k avant). Manifeste 0.155.0. **Socle : rien.**
- **Trois niveaux possibles, départ et nom de niveau propres à une ville (#760)** : troisième niveau optionnel (`troisieme`), proposé par les seules étapes
  qui le cochent ; départ et phrase d'arrivée par niveau (`niveaux` du plan) ; conclusion dite par le personnage de la dernière étape, même si un autre a donné la mission. Quatre premières villes
  inchangées. Manifeste 0.158.0, librairie 0.124.0. **Socle : niveau `optionnel`, `nom` et `duree` par contenu** (voir « Niveaux de difficulté au choix »).
- **Paris, juillet 1880, partie 10/10 (#759) : missions, trois niveaux, médailles et fiche** : six missions (deux par niveau, une au ton sobre), 6 personnages, 5 objets, 10 monuments,
  événement `monuments.decouverts.paris` et trois médailles ; la scène n'est plus en préparation. Réglages génériques : `enChemin` d'une mission (monuments à découvrir en allant voir le
  personnage), véhicule proposé pour tout objectif sans chemin à pied, `lieu` d'un fond de photo (légende). Tests : `tests/en-chemin.test.js`, `temoins-paris`, `guidage-villes-3`,
  `JeuWorldTripParisMissionsTest`. Manifeste 0.159.0 (mis en ligne avec les parties 8 et 9 en 0.163.0), puis jeu de données à recharger. **Socle : rien.**
- **Lyon, décembre 1880, premier ticket (#859) : terrain, Saône, quais et trois quartiers** : sixième ville de la chaîne, de la place Saint-Jean à la place Sathonay, murs de quai d'avant les
  voies sur berge, deux bas-ports, trajets des trois niveaux. Les scripts savent dessiner le vrai relief autour d'une ville (`paysage`) : Fourvière, la Croix-Rousse, le Rhône. Cachée des
  visiteurs (`enPreparation`, `?scene=lyon`). Manifeste 0.169.0. Détail : `interactifs/worldtrip/README.md`, « Lyon, décembre 1880 ». **Socle : rien.**
- **Lyon, deuxième ticket (#860) : la ville** : immeubles hauts et étroits à façades colorées, ponts et passerelles de 1880 en dessin simple, rues sous leurs noms d'alors, portes fermées des
  passages, monuments en volume simple. Toujours cachée. Manifeste 0.170.0. **Socle : rien.**
- **Lyon, troisième ticket (#861) : monuments du niveau 1** : cathédrale Saint-Jean, palais de justice (24 colonnes, comptées par un test), temple du Change, fontaine de la place. Passerelle du
  palais ouverte jusqu'à 124 m, pour voir les 24 colonnes ensemble, téléphone debout. Toujours cachée. Manifeste 0.171.0. **Socle : rien.**
- **Lyon, quatrième ticket (#862) : monuments du niveau 2** : Saint-Nizier et ses deux flèches différentes, Saint-Paul, gare de 1876, galerie de Philibert Delorme dans sa cour (on y
  entre depuis #864). Fourvière en décor lointain, avec sa statue dorée et la grande église en chantier, vue du pont La Feuillée. Toujours cachée. Manifeste 0.172.0. **Socle : rien.**
- **Lyon, cinquième ticket (#863) : monuments du niveau 3** : hôtel de ville avec Henri IV à cheval (un test vérifie qu'on le voit de la place, téléphone debout), fontaine de Tourny
  (1857-1892), palais Saint-Pierre, statue de Jacquard sur sa place aux arbres nus, gare basse de la ficelle à son vrai emplacement. Toujours cachée. Manifeste 0.173.0. **Socle : rien.**
- **Lyon, sixième ticket (#864) : les passages couverts** : la longue allée, l'allée de la rue Juiverie et le passage des Terreaux se traversent à pied, sous les maisons, avec des lanternes.
  Caméra basse derrière l'épaule, qui montre le couloir en coupe quand un mur la gêne ; Lou marche à côté ou dans les pas du joueur. Génériques : `couloirs` de `1880.json`, `passages.json` et
  `modelePassages` du plan ; une ville qui n'en a pas ne change pas. Tests : `tests/passage.test.js`. Toujours cachée. Manifeste 0.176.0. **Socle : rien.**
- **Lyon, septième ticket (#865) : le 8 décembre** : lumignons aux fenêtres, allumés près des lieux de fin et pendant les photos, étals, petits vapeurs sur la Saône, fumées, brume basse,
  passants en habits d'hiver. Réglages génériques de `vie` et `lueurs.json` : une ville qui ne les écrit pas ne change pas. Toujours cachée. Manifeste 0.174.0. **Socle : rien.**
- **Lyon (#868) : missions, trois niveaux et médailles** : six missions (deux par niveau, une au ton sobre, une avec le mini-jeu « Cartons percés »), 12 personnages, 9 objets, 12 monuments,
  événement `monuments.decouverts.lyon` et trois médailles. Réglage générique `passerPar` d'une étape : un monument à découvrir sur le chemin du personnage. Mémoire du jeu bornée à 31 000 octets.
  Scène proposée dans l'admin, parcours dans une exposition en préparation jusqu'à #869. Manifeste 0.178.0, puis jeu de données à recharger. **Socle : `enPreparation` d'une exposition dans un jeu de données.**
- **Lyon, dernier ticket (#869) : photos, fiche et scène du portail** : trois photos de fin aux lumignons allumés, fiche et noms des niveaux, scène du portail. Réglages génériques : `photo.fonds.<emplacement>.depuis`
  (photo prise ailleurs qu'à la fin de la mission) et `avant` d'une fiche. Corrigé : fenêtres éteintes sur la photo. Images de la fiche choisies par le porteur. Lyon reste cachée, dans son exposition en préparation : où la
  montrer reste à décider. Manifeste 0.180.0, puis jeu de données à recharger. **Socle : rien.**
- **Strasbourg, mai 1880 (#885 à #887) : terrain, canaux et quais, ville, monuments du niveau 1** : septième ville de la chaîne, trois quartiers, deux hauteurs d'eau (écluse, déversoir, sorties des moulins :
  `chutes`, option des scripts de toute ville), trajets des trois niveaux. Cachée (`enPreparation`, `?scene=strasbourg`). Puis la ville (#886, manifeste 0.182.0) : retraits et ajouts
  datés, hauts toits à lucarnes et façades à bois (`immeubles: 'combles'`), pont-levis, bains flottants. Puis les monuments du
  niveau 1 (#887, manifeste 0.184.0) : tours, grande écluse, tanneurs, moulins, sas, et une roue à eau (`vie.roues`, option de toute ville). Détail :
  `interactifs/worldtrip/README.md`, « Strasbourg, mai 1880 ». **Socle : rien.**
- **Félix à côté de sa caisse (#848)** : à Paris, le personnage du départ est à 6 m de l'affiche à trouver, sans la grille d'Henri IV entre les deux ; consigne plus précise. Règle pour toutes les
  villes : un objet dit « tout près » d'un personnage est à moins de 15 m, sans obstacle (`tests/indices-pres.test.js`) ; Ernest, place du Châtelet, en est rapproché. Le départ regarde Félix. Manifeste 0.163.1, puis jeu de données à recharger. **Socle : rien.**
- **Étape « mini-jeu » (#850)** : un personnage propose un mini-jeu du paquet `interactifs/mini-jeux`, ouvert par-dessus la ville arrêtée, sans son accueil ni partie
  à part. Quel jeu et quels réglages : configuration de l'étape (`miniJeu`). « Passer et continuer » après deux essais perdus (gardés après un rechargement) ; à plusieurs,
  chacun joue sur son écran, une réussite suffit. XP : 50 réussi (provisoire), 0 passé. Premier usage : « Lever de rideau » à Bordeaux, niveau 1. Une mission commencée avant la
  mise à jour garde sa question (#821). Socle : activité dans une épreuve, librairie 0.125.0. Tests : `tests/mini-jeu.test.js`, `PartieActiviteTest`,
  `JeuWorldTripBordeauxMissionsTest`, `JeuWorldTripGamificationTest`. Manifeste 0.164.0, puis jeu de données à recharger.
- **« Rayon de soleil » à Paris (#851)** : deuxième étape de la mission d'Augustine (niveau 1), jouée devant elle, sans un pas de plus. Nouveau réglage d'une étape mini-jeu,
  `miniJeu.apres` : ce que dit le personnage une fois le jeu réussi, jamais après un passage. Manifeste 0.165.0, puis jeux de données `worldtrip` et `mini-jeux` à recharger. **Socle : rien.**
- **« La tour du sonneur » à Bordeaux (#852)** : mission de Barnabé (niveau 2, tour Pey-Berland), entre Pierrot et Baptiste ; troisième mini-jeu proposé par WorldTrip. Réglage `court` d'un
  monument du plan : son nom dans la ligne « À faire » quand il est trop long. Une mission en cours pendant la mise à jour continue (#821). Manifeste 0.168.0, puis jeu de données à recharger. **Socle : rien.**
- **Mini-jeu passé (#854)** : réglage `conclusionSiPasse` d'une mission, dit à la place de `conclusion` si une étape a été passée, par le joueur ou son équipe (d'après la partie, donc
  aussi après un rechargement) ; absent : la conclusion habituelle. Premier usage : Madeleine, à Bordeaux. Test : `tests/mini-jeu.test.js`. Manifeste 0.166.0, puis jeu de données à recharger. **Socle : rien.**
- **Images des fiches de Marseille, Bordeaux, Nantes et Paris (#707)** : vues choisies par le porteur (le Vieux-Port, l’Hôtel de Ville et le Trocadéro gardent la leur), et une image d'arrivée pour chacune, décrite pour les
  lecteurs d'écran. Où placer le sujet pour que la fiche ne le coupe pas, debout comme couché : README du jeu, « Images des fiches ». Test : `tests/fiche-ville.test.js`. Manifeste 0.167.0. **Socle : rien.**
- **Photo souvenir prête à l'ouverture (#848)**, toutes les villes : le tirage se fait pendant la séquence du photographe, par petits morceaux ; « Continuer » n'arrive qu'avec la photo, ou après 4 s.
  Tests : `tests/photo-ecran.test.js`, `tests/photo.test.js`. **Socle : rien.**
- **Trajets de toutes les scènes (#785)** : chaque lieu et emplacement s'atteint à pied, depuis le départ ou un arrêt de véhicule, missions écrites ou non
  (`tests/lieux-a-pied.test.js`, aussi en CI) ; les zones qui attendent un véhicule y sont listées avec leur ticket. README du jeu : « Recette d'une ville : par
  où commencer ». Manifeste 0.147.0. **Socle : rien.**
- **Retours de Bordeaux du 31/12 (#828)** : chevrons en course seulement, toujours d'accord avec la boussole, jamais si le but se rejoint tout droit ; la bulle de Lou s'efface
  quand le côté qu'elle dit n'est plus le bon ; blocs de l'écran cachés pendant le tour d'arrivée puis en fondu ; « À faire » ne s'ouvre seul qu'au début d'une mission ;
  compteurs dans l'ordre des onglets du carnet ; `saviez` facultatif d'un personnage. Tests : `tests/aide-imparfait.js` (joueur imparfait). Manifeste 0.153.0, puis jeu de
  données à recharger. **Socle : rien.**
- **Lou propose le tramway pour un long trajet (#830)** : pour toute mission, dès 500 m de marche épargnés (200 m avec `proposerVehicule`), même si l'arrêt est à plus de 120 m. Lou dit la
  direction, où descendre et les mètres en moins (vrais chemins) ; l'arrêt utile est signalé dans le choix du conducteur. Tests : `tests/tramway-propose.test.js`. Manifeste 0.154.1. **Socle : rien.**
- **Objets par partie (#840)** : à plusieurs, les objets repartent de zéro, comme les missions ; compteurs, étapes, Lou et guidage ne connaissent que ceux de la partie, et une étape « Va voir… »
  demande d'y passer pendant la partie. Le carnet personnel ne perd rien et reçoit ce que la partie apporte. Le carnet de la partie est dans la mémoire du joueur, sous l'identifiant de la partie :
  un rechargement le retrouve, une autre partie repart de zéro. Une seule source, `carnetDuJeu()`. Tests : `tests/objets-par-partie.test.js`. Manifeste 0.154.2. **Socle : rien.**
- **Lou en équipe (#691)** : à plusieurs, chaque joueur a sa Lou, sur son écran seulement. L'objet trouvé, le lieu vu ou l'objet refusé pour
  l'étape en cours est dans l'état partagé (`trouve`) : l'objectif avance chez tous, et Lou dit grâce à qui. Elle se tait pendant un message
  vocal ou un vote, donne les indices de l'équipe au même prix, et il n'y en a qu'une sur la photo. Coéquipiers allégés dans les crans
  « basse » et « minimale ». Tests : `tests/lou-equipe.test.js`. Manifeste 0.96.0. **Socle : rien.**

### Poids et premier écran sur téléphone (#450)

Mesuré le 22/12 (`bin/mesurer-chargement`, guide : kit du développeur, « Poids et performances »). Poids des builds
commités (`public/interactifs/<id>/`, Ko non compressés) :

| Interactif | Build | JavaScript hors moteur | Moteur | Images du jeu | Logo (catalogue) | Modèles 3D |
|---|---|---|---|---|---|---|
| Quiz multi-joueurs | 482 | 162 | — | — | 280 | — |
| 7 différences | 1 371 | 174 | — | 999 (scènes, médailles) | 174 | — |
| Les Archives oubliées | 1 907 | 77 | 1 446 (Phaser) | 101 | 224 | — |
| WorldTrip | 4 307 | 229 | 3 235 (Babylon.js) | 6 | 184 | 542 |
| Dévoilement | 3 056 | 84 | — | 2 596 (photos des niveaux) | 340 | — |
| La malle à ranger | 258 | 92 | — | — | 133 | — |
| Énigmes (modèle) | 131 | 11 | — | — | 110 | — |

Aucun son dans les builds. **WorldTrip** télécharge en plus, à la demande, ses ressources lourdes (#485, hors build,
36 Mo publiés pour Marseille) : quartiers en version complète ou allégée selon le cran de qualité (q1 11,7 Mo / 3,8 Mo
allégé, q2 8,2 / 2,4, q3 3,0 / 0,8), personnages (5,5 Mo pour cinq modèles), carte (0,6 Mo), reliefs (0,25 Mo). Le
logo ne sert qu'au catalogue (importé dans la médiathèque), jamais au jeu.

Premier écran utile (premier titre ou bouton dessiné par le jeu), lancé par `?nv=`, première visite (aucun cache),
profils mobiles de Lighthouse (4G : 150 ms, 8 Mbit/s ; 4G lente : 562 ms, 1,4 Mbit/s ; processeur ralenti 4 fois) :

| Interactif | Transféré au premier écran | 4G, avant → après | 4G lente, avant → après | Transféré ensuite |
|---|---|---|---|---|
| Quiz multi-joueurs | 115 Ko | 0,5 s | 1,8 s | 8 Ko |
| 7 différences | 113 Ko | 0,5 s | 1,8 s | 6 Ko |
| Les Archives oubliées | 90 Ko | 0,8 → 0,6 s | 2,8 → 2,3 s | 3 Ko (Phaser à l'entrée dans la partie) |
| WorldTrip | 141 Ko | 0,8 → 0,7 s | 3,1 → 2,5 s | 629 Ko (Babylon.js, chargé derrière l'accueil ; quartiers en plus) |
| Dévoilement | 99 Ko | 0,8 → 0,6 s | 2,9 → 2,3 s | 3 Ko (une photo par niveau) |
| La malle à ranger | 99 Ko | 0,8 → 0,6 s | 2,9 → 2,3 s | 2 Ko |
| Énigmes (modèle) | 68 Ko | 0,7 → 0,6 s | 2,7 → 2,2 s | 2 Ko |

Ce qui compte au premier écran : la page, `/config.js`, le thème (10 Ko compressés), la librairie (49 Ko compressés),
le code du jeu (20 à 61 Ko compressés), puis le manifeste et le lancement. Le quiz et les 7 différences dessinent leur
titre avant d'avoir lu le lancement (d'où l'absence de gain). Constats :

- **Déjà en place** : moteurs (Phaser, Babylon.js) chargés après l'accueil (`import()` et `manualChunks`) ; photos et
  scènes chargées au niveau qui les montre ; compression zstd/brotli et cache d'un an des fichiers à empreinte (#451) ;
  ressources lourdes de WorldTrip à la demande (#485).
- **Gagné ici** : la librairie 0.76.0 demande le manifeste et le lancement en même temps (un aller-retour de moins,
  0,1 à 0,2 s en 4G, 0,5 à 0,6 s en 4G lente).
- **Images** : déjà compressées (JPEG de qualité 75 à 85, aux tailles d'affichage) ; réencodées en WebP ou en JPEG
  optimisé, elles ne gagnent que 0 à 15 % (la tour Eiffel du Dévoilement grossit même), sans effet sur le premier
  écran : laissées telles quelles, ce qui évite aussi de renommer des fichiers cités par les configurations.
- **Limites** : celles de `bin/check-poids-interactifs.sh` (CI, échec au-delà) restent le budget de chaque jeu ; le
  plus proche est WorldTrip (moteur 3,2 Mo pour 3,5 Mo).

### Emplacement des interactifs (#116)

- **Hébergé par Navinum** : `public/interactifs/<id>/`, où `<id>` est l'**UUID de l'entité Interactif**, le même
  dans tous les environnements : il est porté par le manifeste (`navinum.json` → `"id"`, généré une fois). L'import
  crée l'interactif avec cet identifiant, ou retrouve celui qui l'a déjà (un libellé existant avec un autre identifiant
  est refusé). Page d'entrée : `"pointEntree"` (défaut `index.html`, chemin relatif au dossier).
- **Externe** : le manifeste donne `"url"` (ou l'admin, champ « Adresse externe »).
- Admin › Listes › Interactifs : champ **« Emplacement »** ; le lien de lancement `?nv=` en découle
  (`Interactif::getAdresseLancement()`). Un interactif externe sans adresse n'est pas lançable.
- **Sous-domaine des interactifs (#118)** : les interactifs hébergés sont servis sur `INTERACTIFS_URL` (prod :
  `interactif.<domaine>`, local : `http://interactif.localhost:8002`, sans réglage), **jamais sur le site principal**
  (`/interactifs/*` y répond 404). Le Caddyfile y sert seulement `/interactifs/*`, `/build/*`, `/theme/*` et un
  `/config.js` statique (`APP_CONFIG.API_URL` = `NAVINUM_URL`) : ni PHP, ni API, ni cookie de session de l'admin.
  Politique de sécurité : `connect-src` limité à Navinum (tout passe par la librairie), `frame-ancestors` Navinum,
  `Referrer-Policy: no-referrer` (le jeton `?nv=` ne fuit pas) ; plus de script tiers ni de `'unsafe-eval'` depuis
  que le quiz est construit (#18). CORS de l'API (`CORS_ALLOW_ORIGIN`) et du hub Mercure (`NAVINUM_URL`,
  `INTERACTIFS_URL`) ouverts au sous-domaine ; adresses de retour (`App\Portail\Retour`, OAuth) acceptées vers lui
  seul. Joueur : remis par le lancement (voir `visiteurs.md`). Prod : routeur Traefik `navinum-interactifs`.
- Dans l'interactif, toujours des chemins **relatifs à la page** (`new URL('navinum.json', document.baseURI)`) : il
  pourra être servi depuis le sous-domaine des interactifs (#118).
- CI : chaque dossier de `public/interactifs/` doit porter un UUID égal à l'`id` de son manifeste, avec sa page
  d'entrée ; ses `.jsx` sont analysés.

### Développement frontend (nouvel interactif)

Deux façons : un dossier statique dans `public/interactifs/<uuid>/` (comme le quiz), ou un projet construit dans
`interactifs/<nom>/` (Vite, comme les 7 différences : `outDir` vers `public/interactifs/<uuid>/`, `base: './'`,
`modulePreload.polyfill: false`, manifeste et images dans son `public/`). Dans les deux cas :

1. Générer un UUID (`php -r 'require "vendor/autoload.php"; echo Symfony\Component\Uid\Uuid::v7();'`), créer
   `public/interactifs/<uuid>/` avec `navinum.json` (`"id": "<uuid>"`) et `index.html`
2. Inclure `<script src="/build/navinum-api.js"></script>`
3. Utiliser la librairie pour appels API
4. Importer le manifeste (`app:interactif:import`) et tester depuis l'admin (bouton ▶)

### Interactifs intelligents (IA)

- Interactifs dialoguant avec une IA : **jeux de rôle, jeux éducatifs**, personnages de musée, tuteur…
- Deux voies possibles : workflows **n8n** exposés en API (prototypage rapide, sans code) ou **Symfony AI**
  (`symfony/ai`) dans Navinum (contrôle fin, quotas, journalisation). Dans les deux cas, l'interactif passe par l'API
  Navinum (jamais de clé d'IA côté navigateur) et reçoit sa personnalité/ses consignes via sa config JSON Schema.
