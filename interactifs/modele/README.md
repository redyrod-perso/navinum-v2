# Modèle d'interactif Navinum (#101)

Jeu « Énigmes », en JavaScript sans framework + Vite : le point de départ d'un nouvel interactif. Il ne parle à Navinum
**que par `@navinum/api`** (servie par Navinum depuis `/build/navinum-api.js`, comme le thème et `/config.js`).

```bash
bin/nouvel-interactif <nom> "<Libellé>"   # depuis la racine du dépôt : copie ce modèle avec un nouvel identifiant
npm ci && npm run build                   # → public/interactifs/<identifiant>/ (à committer ; la CI le vérifie)
npm run dev                               # Vite ; /build, /theme et /config.js relayés vers le Navinum local
```

- `public/navinum.json` : manifeste (configuration, énigmes avec solution **secrète**, épreuve, gamification et
  médaille, places de la partie, onglets du formulaire de l'admin `x-navinum.ui.onglets` : « Partie » et « Énigmes »,
  #410 ; `joueursMax`, `modeBorne` et `bandeau` vont d'eux-mêmes dans l'onglet Général ; déclarer `modeBorne` dit que le jeu
  sait tourner sur une borne, l'exposition décide s'il y tourne, #313). Joueur déjà en place sur un écran du musée : `api.auth.joueurDeBorne()` (`src/main.js`), « Rejouer »
  et « Terminer » à la fin (`src/ecrans/fin.js`, #5).
  Sa `version` est aussi celle de `package.json` et de `package-lock.json` : les monter ensemble
  (`npm version <version> --no-git-tag-version`, #569).
- **Éditeur du jeu** (#411, `x-navinum.editeur`) : `editeur/index.html` et `src/editeur/main.js`, seconde page du
  build (`vite.config.js`), ouverte par l'admin dans l'onglet « Éditeur du jeu » : la liste des énigmes à ordonner et
  compléter, reportée dans l'admin par `api.editeur.proposer()`. À garder, adapter ou retirer (avec sa déclaration)
  dans un nouveau jeu.
- **Places de la partie** (`x-navinum.joueurs`, à la racine du `configSchema`) : le modèle déclare
  `{ "min": 1, "max": 8, "seul": true }`. À régler pour chaque jeu, par exemple :
  - `{ "min": 2, "max": 4 }` : jeu à deux joueurs au moins, quatre au plus, sans « Jouer seul » ;
  - `{ "min": 1, "max": 6, "seul": true }` : de un à six, avec « Jouer seul » (un bot éventuel s'ajoute par
    `x-navinum.bot`).

  `max` : places de la partie (le champ `joueursMax` de la configuration peut les réduire, jamais les augmenter) ;
  `min` : joueurs nécessaires pour lancer ; `seul` : troisième choix « Jouer seul » sur le premier écran.
- `src/logique/` : les règles du jeu en fonctions pures (sans DOM), testées par `npm test` (`tests/`). De la
  librairie, seulement ses **briques d'équipe** (`briques.js` : `ecranDe()` ici ; un jeu d'équipe y ajoute
  `arbitre()` et le vote), lues sur `NavinumAPI` ; `tests/navinum.js` les charge pour `npm test`.
  `attente.js` (#428) : **attente garantie** d'une annonce (`attendreAnnonce()` sur `partie.attendre()` de la
  librairie) ; le salon attend ainsi le départ lancé par le leader, relu si la publication est manquée (veille, flux
  muet). Un jeu à annonces (manche suivante dans l'état partagé) fait de même pour chacune.
  Qui arbitre : toujours `partie.arbitre()` (une page en veille cède l'arbitrage et ne le reprend qu'après relecture,
  #441), jamais le calcul pur `arbitre()` des briques.
- `src/affichage/dom.js` : rendu sans framework (jamais de HTML construit à partir de textes), qui garde la saisie et
  le focus d'un rendu à l'autre, et annonces aux lecteurs d'écran.
- `src/etat.js` : l'état de la page, à un seul endroit, et la librairie `api` créée une fois.
- `src/ecrans/` : un fichier par écran (`accueil.js`, `jeu.js`, `fin.js`), `commun.js` pour ce qu'ils
  partagent, `rendre.js` qui choisit l'écran d'après l'état de la partie (`ecranDe()`).
- `src/jeu/` : actions du joueur (`actions.js` : appel avec bouton désactivé et erreur affichée, mémoire, actions du
  bandeau), déroulement de la partie (`partie.js` : fin, événement de fin, record) et réponse à l'énigme (`reponse.js`).
- **Énigme à badge** (#619, `badge: true` dans la configuration, solution « badge ») : se règle en passant un badge
  (`api.rfid.surBadge`, `src/jeu/reponse.js`) ou par le bouton « Continuer sans badge ». Sans matériel : « Aperçu » dans
  l'admin, puis « Simuler un badge ».
- `src/main.js` : le démarrage et le branchement sur Navinum (configuration, joueur, bandeau, mémoire du joueur,
  partie de groupe).
- `src/styles.css` : styles propres au jeu, uniquement avec les variables `--nv-*` du thème, avec une version sans
  mouvement (`prefers-reduced-motion`).

```bash
npm test        # logique du jeu (node --test), lancé aussi par la CI avant le build
```

Guide complet : `docs/projet/kit-developpeur.md`.
