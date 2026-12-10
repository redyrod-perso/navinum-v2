# WorldTrip (#373)

Voyages éducatifs en 3D pour les 12-18 ans : le joueur explore une destination dans le navigateur, sur ordinateur et
sur téléphone. **Lot 1** : une seule destination, « Le marché » (place méditerranéenne d'environ 30 × 30 m au bord de
la mer), une marchande à qui parler, deux objets à ramasser et un carnet de voyage, pour mesurer poids, chargement et
images par seconde avant la suite (multijoueur, bot, missions, enseignants : tickets ultérieurs).

- Identifiant : `321b5d33-b5da-446b-9b93-089f113df25a` (build dans `public/interactifs/<id>/`).
- Moteur 3D : **Babylon.js 9.39.0** (`@babylonjs/core` et `@babylonjs/loaders`, versions exactes), règles du kit
  (`docs/projet/kit-developpeur.md`, « Babylon.js pour la 3D »).
- Navinum n'est joint que par la librairie `@navinum/api` : configuration, bandeau, joueur (`api.auth.reprendre()`)
  et mémoire du joueur (`api.memoire` : carnet et réglages). Aucun événement ni gamification au lot 1.

```bash
npm ci && npm test && npm run build                 # logique testée, puis build commité
blender -b -P outils/blender/marche.py              # modèle du marché     → public/modeles/marche.glb
blender -b -P outils/blender/village.py             # village côtier       → public/modeles/village.glb
blender -b -P outils/blender/personnage.py          # personnage et animations → public/modeles/personnage.glb
blender -b -P outils/blender/objets.py              # formes des objets    → public/modeles/objets.glb
```

## Lot 1, partie 1/2

- **Scène** : place dallée, façades blanchies à la chaux (fenêtres, volets, portes, toits de tuiles, bougainvillier),
  arcade au nord, fontaine au centre, quatre étals sous des parasols rayés (poissons, citrons, olives, épices), caisses
  et jarres, quai et mer au sud, voiliers au large. Style low poly coloré, matières unies, **aucune ombre calculée**
  (ombres peintes : dalles plus sombres sous l'arcade, les étals, la fontaine et le personnage).
- **Personnage** low poly (1,7 m) aux animations glTF `repos`, `marche`, `course`, `interaction` ; son t-shirt prend la
  couleur `--nv-joueur-n` du thème choisie au menu (3 par défaut).
- **Caméra à la 3e personne**, orientable librement, zoom borné (2 à 9 m), **jamais derrière un mur** : son recul est
  raccourci au premier obstacle sur la ligne de vue, puis revient en douceur.
- **Commandes** :
  - ordinateur : ZQSD/WASD ou flèches (touches physiques, `KeyboardEvent.code`), Maj gauche ou droite pour courir
    (suivie par `keydown` et `keyup`), souris bouton enfoncé pour la caméra, molette pour le zoom ; touches rappelées en
    bas à gauche (masquées sous 900 px de large) ;
  - tactile : joystick qui apparaît sous le pouce dans la moitié gauche (poussé à fond : courir), glisser dans la moitié
    droite pour la caméra, pincer pour le zoom.
- **Collisions** : le personnage (cercle de 0,35 m) ne traverse ni façades, ni colonnes, ni étals, ni fontaine, et
  glisse le long d'un mur ; il reste sur la place (parapet au sud).
- **Qualité automatique** : « haute » sur ordinateur, « basse » sur téléphone, puis un cran de moins quand l'image
  tombe sous 30 i/s pendant 3 s (jamais de remontée). Crans : densité de rendu (2 ; 1,5 ; 1 ; 0,75 pixel par pixel
  CSS, au plus celle de l'écran), distance d'affichage (160 à 55 m, brume au-delà), effets (eau qui scintille).
  30 i/s au plus sur téléphone ; rendu suspendu quand l'onglet est caché.
- **Chargement** : titre et texte d'accueil de la destination (configuration), barre de progression (moteur 3D, puis
  octets reçus des modèles ; un pas par modèle quand le serveur les compresse sans en donner la taille, #385), rappel des commandes, « Entrer » une fois prêt. Le moteur (3 Mo) est chargé à la demande
  (`import()`) : l'écran de chargement s'affiche aussitôt.
- Paramètres d'essai : `?ips` (images par seconde et cran affichés), `?qualite=basse|haute` (l'emporte sur le réglage
  du menu), `?debug` (`window.worldtrip` : état du personnage, de la caméra et du jeu).

## Lot 1, partie 2/2

- **Rosa, marchande de poissons** : une copie du personnage (`instantiateModelsToScene`, t-shirt bleu comme la toile
  de son étal), derrière l'étal aux poissons, en animation de repos. **Dialogue** : sa réplique, deux réponses au
  choix, puis sa réplique à la réponse choisie et « Au revoir ». Bulle en bas en portrait, panneau à droite en paysage.
- **Deux objets** (`objets.glb`, une forme par nœud, copiée sur l'emplacement de l'objet depuis #387) : une cagette de citrons devant l'étal aux citrons, une amphore
  d'huile près de la fontaine. **Fiche** : nom, dessin (`public/images/objet1.svg`, `objet2.svg`), texte ; « Mettre
  dans le carnet » (l'objet quitte la place, modèle et obstacle) ou « Laisser ».
- **Repères** : un losange jaune (`--nv-or`) au-dessus de chaque point d'intérêt, qui grossit à l'approche et flotte
  doucement (immobile avec les mouvements réduits) ; à portée (3 m), l'étiquette « Rosa, marchande de poissons · 3 m ».
  En HTML par-dessus le canvas, placés à chaque image (`monde.projeter()`), cachés aux lecteurs d'écran.
- **Bouton d'action** en bas à droite quand un point est à portée (« Parler · Rosa… », « Examiner · … ») ; au
  clavier, **E** ou **Entrée**.
- **Carnet de voyage** (**J** ou bouton « Carnet ») : lieux visités (le marché, noté à l'entrée), objets trouvés avec
  leur dessin, cases « À trouver » pour les autres ; compteur « Objets : 1/2 » dans le HUD.
- **« Autour de moi »** (**Tab** ou bouton) : les points d'intérêt et leur distance, du plus proche au plus loin ; en
  choisir un fait marcher le personnage jusqu'à lui en contournant les obstacles (chemin A* sur une grille de 50 cm,
  `src/logique/trajet.js`) ; toute commande du joueur reprend la main. Au clavier seul, les 3 points sont atteints
  ainsi.
- **Menu** (**Échap** ou bouton) : qualité (Auto, Basse, Haute), vitesse de la caméra (1 à 5), inverser l'axe vertical,
  réduire les mouvements (coché d'office si l'appareil le demande), couleur du personnage (les 6 `--nv-joueur-*`),
  aide (commandes au clavier et au doigt), « Reprendre ». Chaque réglage s'applique aussitôt.
- **Mémoire du joueur** (`api.memoire`, 4 Ko au plus) : `{ version: 1, carnet: { lieux, objets }, options: { qualite,
  sensibilite, inverser, reduit, couleur } }`, relue et vérifiée au chargement (`src/logique/carnet.js`), écrite à
  chaque objet ramassé et à la fermeture du menu. **Sans joueur connecté**, rien n'est gardé : le carnet vit le temps
  de la visite (dit dans le carnet).
- **Raccourcis** : E, J et Échap partout hors des panneaux ; Tab et Entrée seulement quand le focus est sur la scène
  (il y va à l'entrée), pour garder leur rôle sur les boutons ; Maj+Tab parcourt les boutons du HUD.
- **Panneaux** : `<dialog>` modal (focus gardé dedans, Échap pour fermer, focus rendu à la scène) ; commandes du jeu
  coupées pendant ce temps, le personnage se tourne vers le point et joue son animation `interaction`.
- **Accessibilité** : tout le texte en HTML par-dessus le canvas ; canvas `role="img"` décrit ; description de la scène
  annoncée à l'entrée, puis chaque point qui arrive à portée, l'arrivée d'un trajet, chaque objet mis dans le carnet
  (zone `#annonce`) ; le dialogue porte le nom du PNJ et sa réplique (`aria-describedby`), sa réponse est lue dans une
  zone `aria-live` du panneau (le reste de la page est inerte pendant un `<dialog>` modal) ; mouvements réduits : recul
  de caméra sans transition, eau immobile, repères sans flottement ; cibles d'au moins 44 px.
- **Configuration** : titre et texte d'accueil de la destination, `pnj` (nom, métier, réplique, 2 choix, 2 réponses),
  `objet1` et `objet2` (nom, texte de la fiche), bandeau. Textes insérés par `textContent`.

### Couleurs de la scène

Lues dans le thème quand une variable `--nv-*` convient (`src/affichage/theme.js`), sinon valeurs du jeu
(`src/scene/monde.js`) :

| Élément | Thème | Défaut |
|---|---|---|
| Ciel et brume (même couleur : le décor lointain s'y fond) | `--nv-brume` éclaircie de 35 % | bleu ciel |
| Reflet de l'eau qui scintille (fontaine, mer) | `--nv-turquoise-clair` | turquoise |
| T-shirt du joueur | `--nv-joueur-n` (menu) | celui du modèle |
| Repères des points d'intérêt | `--nv-or` (CSS) | — |

Les autres couleurs (dallage, façades, étals, t-shirt de Rosa…) sont celles des modèles `.glb`, comme les graphismes
d'un jeu 2D.

## Lot 2, partie 1/2 : catalogue de scènes (#387)

- **Catalogue** : `src/scenes/<id>/plan.json`, déclaré dans `src/scenes/index.js`. Une scène est choisie par son
  identifiant, jamais par un chemin. Son plan donne : `titre`, `texte` (description de la scène, nom accessible du
  canvas et annonce d'arrivée), `modele` (`.glb` construit par `outils/blender/<id>.py` à partir du même plan),
  `couleurs` par défaut (ciel et eau, quand le thème n'en donne pas), `limites`, `depart`, `obstacles` et
  **`emplacements`**.
- **Emplacements nommés** : 6 à 10 par scène, `{ id, libelle, x, z, angle, pour }`. `libelle` est le texte de l'admin,
  `angle` la direction regardée, `pour` liste `pnj`, `objet` ou les deux. Un PNJ ou un objet de la destination est
  posé sur un emplacement (`src/logique/voyage.js`) : il en prend la position et l'angle, devient un point d'intérêt
  et un obstacle (cercle de 30 cm pour un PNJ, emprise de sa forme pour un objet). Un élément sur un emplacement
  inconnu, réservé à l'autre type ou déjà pris, ou d'une forme inconnue, est ignoré (message dans la console avec
  `?debug`).
- **Test par scène** (`tests/scenes.test.js`, chaque dossier de `src/scenes/` est testé) : départ libre ; aucun
  emplacement dans un obstacle, hors des limites ou trop près d'un autre ; **tous les emplacements occupés**, un chemin
  mène depuis le départ à portée de chacun, parcouru avec la vraie logique de déplacement et ses collisions.
- **Formes des objets** (`FORMES` de `voyage.js`, nœuds de `objets.glb`) : `cagette`, `amphore`.
- Le voyage reste celui du lot 1 (`CONTENU_LOT1` : Rosa et les deux objets sur les emplacements du marché, aux mêmes
  places) ; la configuration du voyage arrive en partie 2. Essai : **`?scene=village`** ouvre le village, vide.

| Scène | Emplacements (`id` : libellé ; P = PNJ seul, O = objet seul, sinon les deux) |
|---|---|
| `marche` (Le marché) | `etal-poissons` (P) : derrière l'étal aux poissons · `devant-citrons` : devant l'étal aux citrons · `pres-fontaine` : au bord de la fontaine, côté nord-est · `devant-olives` : devant l'étal aux olives · `devant-epices` : devant l'étal aux épices · `sous-arcade` : sous l'arcade · `bord-de-mer` : au bord de l'eau, près du parapet · `pres-jarres` : près des jarres · `pres-caisses` : à côté des caisses |
| `village` (Le village côtier) | `bout-ponton` : au bout du ponton · `quai-barques` : sur le quai, près des barques · `sous-olivier` : à l'ombre de l'olivier · `porte-bleue` (P) : devant la maison aux volets bleus · `pres-filets` : près des filets qui sèchent · `barque-a-terre` : à côté de la barque tirée sur la grève · `debut-chemin` (P) : au début du chemin, entre les maisons · `banc-place` : près du banc de la place · `pres-caisses` (O) : à côté des caisses de poissons |

**Le village côtier** : place de terre battue entre cinq maisons aux murs chaulés, ocre ou roses et aux volets
colorés, un olivier, une barque tirée sur la grève, des filets qui sèchent, des caisses, un banc ; au sud, le quai, ses
bittes d'amarrage, trois barques et un ponton en bois qui s'avance dans la mer ; au nord, un chemin qui monte entre les
maisons vers les collines.

**Ajouter une scène** : un dossier `src/scenes/<id>/` avec son `plan.json` (mêmes clés), un script
`outils/blender/<id>.py` qui lit ce plan, son `.glb` dans `public/modeles/`, une ligne dans `src/scenes/index.js` ;
`npm test` vérifie aussitôt son départ, ses emplacements et leurs chemins.

## Organisation

```text
src/logique/      sans DOM ni Babylon.js, testé (npm test) :
  voyage.js       contenu d'une destination : PNJ et objets posés sur les emplacements, leurs obstacles
  deplacement.js  commande → direction selon la caméra, collisions et glissement, vitesse, allure (animation)
  proximite.js    points d'intérêt présents, distances, point à portée, « Autour de moi », taille des repères
  trajet.js       chemin jusqu'à un point (A* sur une grille), commande qui suit le chemin
  carnet.js       carnet et réglages : lecture sûre de api.memoire, ajout, écriture
  camera.js       orbite, zoom, recul sans traverser un mur (rayon contre boîtes), lissage
  qualite.js      crans, départ selon l'appareil, baisse après 3 s sous 30 i/s
  chargement.js   progression du chargement des modèles (octets, ou un pas par fichier compressé)
  commandes.js    clavier (Maj, raccourcis), joystick, pincement, molette
src/scenes/        catalogue : <id>/plan.json par scène (limites, départ, obstacles, emplacements, texte, couleurs),
                  lu aussi par outils/blender/<id>.py (modèle et collisions ne peuvent pas diverger) ; index.js
src/scene/monde.js        Babylon.js : moteur, lumières, modèles, personnage, marchande, objets, caméra, trajets,
                          projection des repères, boucle de rendu, qualité
src/interface/commandes.js  écoute du clavier, de la souris et du toucher
src/ecrans/       chargement, exploration (HUD, repères, bouton d'action, joystick), panneau (<dialog>),
                  interactions (dialogue, fiche, carnet, autour de moi), menu
src/affichage/    dom (el), annonce (aria-live), theme (couleurs --nv-* pour la scène)
outils/blender/   scripts des modèles (commun.py, marche.py, village.py, personnage.py, objets.py)
```

Repère : mètres, x vers l'est, y vers le haut, z vers le sud (la mer). Babylon.js travaille en repère droit
(`scene.useRightHandedSystem`), comme glTF : les coordonnées des plans (`src/scenes/`), de Blender (converties par `bl()` dans
`commun.py`) et du jeu sont les mêmes. Un angle `a` désigne la direction (sin a, cos a) au sol.

## Graphismes

Modèles construits par les scripts de `outils/blender/` (Blender 5.2, en ligne de commande), sans modèle ni texture
tiers : licence dans `LICENCE-GRAPHISMES.md`. Les `.blend` éventuels restent hors du dépôt (`blender/`, ignoré par
git). `.glb` sans compression (ni Draco, ni meshopt, ni KTX2 : la CSP l'interdit).

| Fichier | Poids | Contenu |
|---|---|---|
| `public/modeles/marche.glb` | 261 288 octets (35 Ko en gzip) | 4 156 triangles, 31 matières, un seul maillage (un appel de dessin par matière) |
| `public/modeles/village.glb` | 130 088 octets (18 Ko transférés en zstd) | 2 056 triangles, 27 matières, un seul maillage |
| `public/modeles/personnage.glb` | 58 512 octets (8 Ko en gzip) | 284 triangles, 8 matières, squelette de 8 os, 4 animations (aussi pour Rosa) |
| `public/modeles/objets.glb` | 58 300 octets (10 Ko en gzip) | 832 triangles, 8 matières, une forme par nœud (`cagette`, `amphore`), autour de l'origine |
| `public/images/objet1.svg`, `objet2.svg` | moins de 1 Ko chacun | dessins des fiches |

## Mesures (10/12, partie 2)

Serveur d'essai local (Caddyfile du dépôt), Chrome sans écran avec le processeur graphique du poste (Intel intégré) :

- build : 3,25 Mo, dont le moteur `vendor-babylon` 2 814 696 octets (653 Ko compressé), JavaScript du jeu 35 Ko
  (`index` 28 Ko, `monde` 5,5 Ko, `chargement` 1,4 Ko), CSS 9,5 Ko, modèles 378 Ko (52 Ko transférés
  en zstd depuis #385) ;
- chargement à 20 Mbit/s : écran de chargement aussitôt, « Entrer » actif en **1,6 s** (ordinateur et téléphone) ;
- ordinateur (1280 × 800) : **60 i/s** en qualité « haute » ;
- téléphone émulé (812 × 375, processeur ralenti 4 fois) : **30 i/s** (le plafond) en qualité « basse ».

Non mesuré : un vrai téléphone (premier affichage sur le wifi, i/s en qualité Auto).
