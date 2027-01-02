# WorldTrip (#373)

Voyages éducatifs en 3D pour les 12-18 ans : le joueur explore une destination dans le navigateur, sur ordinateur et
sur téléphone. **Lot 1** : une seule destination, « Le marché » (place méditerranéenne d'environ 30 × 30 m au bord de
la mer), une marchande à qui parler, deux objets à ramasser et un carnet de voyage, pour mesurer poids, chargement et
images par seconde avant la suite (multijoueur, bot, missions, enseignants : tickets ultérieurs).

- Identifiant : `321b5d33-b5da-446b-9b93-089f113df25a` (build dans `public/interactifs/<id>/`).
- Moteur 3D : **Babylon.js 9.39.0** (`@babylonjs/core` et `@babylonjs/loaders`, versions exactes), règles du kit
  (`docs/projet/kit-developpeur.md`, « Babylon.js pour la 3D »).
- Navinum n'est joint que par la librairie `@navinum/api` : configuration, en-tête commun (`api.bandeau`), commandes communes (`api.commandes`), joueur (`api.auth.reprendre()`)
  et mémoire du joueur (`api.memoire` : carnet et réglages). Aucun événement ni gamification au lot 1. Depuis le lot 3
  (#392), une partie solo par mission (`api.multijoueur.partie`), jugée par l'épreuve du serveur, et l'événement
  `mission.terminee` (`api.gamification.evenement`) : XP et médailles par les règles du manifeste.

```bash
npm ci && npm test && npm run build                 # logique testée, puis build commité
blender -b -P outils/blender/marche.py              # modèle du marché     → public/modeles/marche.glb
blender -b -P outils/blender/village.py             # village côtier       → public/modeles/village.glb
blender -b -P outils/blender/humains.py             # humains réalistes (MPFB) → ressources/modeles/ (hors Git, #519)
blender -b -P outils/blender/costumes1880.py        # costumes de la photo (MPFB) → ressources/modeles/ (hors Git, #653)
blender -b -P outils/blender/photographe.py         # photographe et chambre en bois (MPFB) → ressources/modeles/ (hors Git, #654)
blender -b -P outils/blender/objets.py              # formes des objets    → public/modeles/objets.glb
```

## Recette d'une ville : par où commencer

**À lire en entier avant de commencer une ville** : les défauts déjà corrigés dans les autres villes y sont écrits en règles. Dans l'ordre où l'on en a besoin :

1. [La lumière](#recette-dune-ville--la-lumière) : azimut et hauteur du soleil, façades à l'ombre.
2. [La vue au loin](#recette-dune-ville--la-vue-au-loin) : brume, budgets de mesure, arrivée des quartiers.
3. [Les passants et les attelages](#recette-dune-ville--les-passants-et-les-attelages) : place libre à côté d'eux.
4. [La ligne « À faire »](#recette-dune-ville--la-ligne--à-faire-) : ordre des missions, consignes, `aChercher` et `ouChercher`, indices.
5. [La fin d’un niveau, du recul et une belle photo](#recette-dune-ville--la-fin-dun-niveau-du-recul-et-une-belle-photo) : place du personnage, monument derrière le groupe.
6. [La fiche et le choix du niveau](#recette-dune-ville--la-fiche-et-le-choix-du-niveau) : textes et images.

Et pour toutes :

- **Terrains dans Git** (#794) : `python3 outils/ign/terrain.py <ville>` écrit `ressources/terrains/<ville>-q*.bin`, que `git status` montre : les commiter avec le
  plan et les manifestes publiés. Un terrain oublié, ou différent de celui du manifeste, fait échouer `tests/terrains.test.js` en CI. Les modèles restent hors Git.
- **Trajets dès le terrain, sans attendre les missions** : `tests/lieux-a-pied.test.js` (#785) lit toutes les scènes et vérifie que chaque lieu et chaque emplacement
  s'atteint à pied, depuis le départ ou un arrêt de véhicule, sans détour de plus de `GRAND_DETOUR` (360 m). Une zone reliée plus tard par un véhicule
  s'écrit dans `EN_ATTENTE`, avec le numéro de son ticket et son futur arrêt : ses lieux sont vérifiés depuis cet arrêt, et le test demande de la retirer une fois reliée.
- **Missions écrites** : `tests/guidage-villes.test.js` les marche toutes ; [trajets témoins](#trajets-témoins--changer-lou-ou-le-guidage-sans-régression-792) à écrire pour la ville.
- **À plusieurs** : l'essai [« Suivre un lead »](#suivre-un-lead-à-plusieurs--essai-781-étape-1) (#781, `?suivre`, éteint par défaut) marche dans toute ville, sans réglage.
  L'essayer une fois, véhicule compris.
- **Objets et lieux, avec un joueur qui connaît déjà la ville** : [objets par partie](#objets-par-partie-à-plusieurs-840) (#840) ne demande aucun réglage. L'essayer une fois avec un joueur qui a
  déjà trouvé seul l'objet de la première collecte et vu le monument d'une étape `aVoir` : l'objet est dans la scène, l'étape demande d'aller au monument.

## Lot 1, partie 1/2

- **Scène** : place dallée, façades blanchies à la chaux (fenêtres, volets, portes, toits de tuiles, bougainvillier),
  arcade au nord, fontaine au centre, quatre étals sous des parasols rayés (poissons, citrons, olives, épices), caisses
  et jarres, quai et mer au sud, voiliers au large. Style low poly coloré, matières unies, **aucune ombre calculée**
  (ombres peintes : dalles plus sombres sous l'arcade, les étals, la fontaine et le personnage).
- **Personnage** low poly (1,7 m) aux animations glTF `repos`, `marche`, `course`, `interaction` ; son t-shirt prend la
  couleur `--nv-joueur-n` du thème choisie au menu (3 par défaut).
- **Caméra à la 3e personne**, orientable librement, zoom borné (2 à 9 m ; 2 à 30 m depuis #517), **jamais derrière un mur** : son recul est
  raccourci au premier obstacle (forme exacte : boîte, cercle ou polygone) sur un faisceau de cinq rayons, revient
  après un court délai et en douceur, et la caméra monte plutôt que de se coller au dos du personnage (#518). Les
  obstacles posés (étals, piliers, réverbères…) l'arrêtent aussi sur le relief d'une grande scène (#523).
- **Commandes** :
  - ordinateur : ZQSD/WASD ou flèches (touches physiques, `KeyboardEvent.code`), Maj gauche ou droite pour courir
    (suivie par `keydown` et `keyup`), souris bouton enfoncé pour la caméra, molette pour le zoom ; touches rappelées en
    bas à gauche (masquées sous 900 px de large) ;
  - tactile : joystick commun de Navinum (`api.commandes`, #427), fixe en bas à droite, translucide (bouton poussé
    jusqu'à son arrêt : courir, #515) ; glisser sur la scène pour la caméra, pincer pour le zoom.
- **Collisions** : le personnage (cercle de 0,35 m) ne traverse ni façades, ni colonnes, ni étals, ni fontaine, et
  glisse le long d'un mur ; il reste sur la place (parapet au sud).
- **Qualité automatique** : « haute » sur ordinateur, « basse » sur téléphone, puis un cran de moins quand l'image
  tombe sous 30 i/s pendant 3 s (jamais de remontée). Crans : densité de rendu (2 ; 1,5 ; 1 ; 0,75 pixel par pixel
  CSS, au plus celle de l'écran), distance d'affichage (160 à 55 m, multipliée par `vue` dans une grande scène ; brume à partir de la moitié, #593 ; une grande ville écrit la sienne, `brume` du plan, #683), effets (eau qui scintille).
  30 i/s au plus sur téléphone ; rendu suspendu quand l'onglet est caché.
- **Chargement** : titre et texte d'accueil de la destination (configuration), barre de progression (moteur 3D, puis
  octets reçus des modèles ; un pas par modèle quand le serveur les compresse sans en donner la taille, #385), niveau de difficulté (#574, plus bas), rappel des commandes, « Entrer » une fois prêt. Le moteur (3 Mo) est chargé à la demande
  (`import()`) : l'écran de chargement s'affiche aussitôt.
- Paramètres d'essai : `?ips` (images par seconde et cran affichés), `?perf=1` (outil de mesure, #520),
  `?ambiance=<nom>` (ambiance de lumière déclarée par le plan de la scène, #520),
  `?qualite=haute|moyenne|basse|minimale` (l'emporte sur le réglage du menu), `?lointain=1|0` (quartiers éloignés en détail ou non, quels
  que soient le cran et l'appareil, #683), `?debug` (`window.worldtrip` : état du
  personnage, de la caméra et du jeu), `?sansvie` (sans la vie de la ville, #494 : mesure de son coût),
  `?tutoriel`, `?tutoriel=plusieurs` ou `?tutoriel=non` (tous les écrans du tutoriel et ses bulles, même déjà vus, ou aucun, #581, #582),
  `?niveau=<id>` (niveau de difficulté du voyage joué seul, sans écran de choix, #555, #574 ; à plusieurs, sans effet,
  `?suivre` (essai, #781 : à plusieurs, les autres suivent le leader ; dans l'adresse du leader seul).

## Lot 1, partie 2/2

- **Rosa, marchande de poissons** : une copie du personnage (`instantiateModelsToScene`, t-shirt bleu comme la toile
  de son étal), derrière l'étal aux poissons, en animation de repos. **Dialogue** : sa réplique, deux réponses au
  choix, puis sa réplique à la réponse choisie et « Au revoir ».
- **Deux objets** (`objets.glb`, une forme par nœud, copiée sur l'emplacement de l'objet depuis #387) : une cagette de citrons devant l'étal aux citrons, une amphore
  d'huile près de la fontaine. **Fiche** : nom, dessin (`public/images/<forme>.svg`, depuis #387), texte ; « Mettre
  dans le carnet » (l'objet quitte la place, modèle et obstacle), ou la croix pour le laisser.
- **Repères** : un losange jaune (`--nv-or`) au-dessus de chaque point d'intérêt, qui grossit à l'approche et flotte
  doucement (immobile avec les mouvements réduits) ; à portée (3 m), l'étiquette « Rosa, marchande de poissons · 3 m ».
  En HTML par-dessus le canvas, placés à chaque image (`monde.projeter()`), cachés aux lecteurs d'écran.
- **Bouton d'action** rond (#780), en bas à droite (au-dessus du joystick sur un écran tactile, à sa gauche en paysage), quand un point est à portée ; au
  clavier, **E** ou **Entrée**.
- **Carnet de voyage** (**J** ou bouton « Carnet ») : lieux visités (le marché, noté à l'entrée), objets trouvés avec
  leur dessin, cases « À trouver » pour les autres ; les compteurs sont dans son bouton (#780).
- **Lieux proches** (dans la bulle du bouton de Lou, **C** ou **Tab**, #709) : les points d'intérêt et leur distance, du plus proche au plus loin ; en
  choisir un fait marcher le personnage jusqu'à lui en contournant les obstacles (chemin A* sur une grille de 50 cm,
  `src/logique/trajet.js`) ; toute commande du joueur reprend la main. Au clavier seul, les 3 points sont atteints
  ainsi.
- **Menu** (**Échap** ou bouton) : qualité (Auto, Basse, Haute), vitesse de la caméra (1 à 5), inverser l'axe vertical,
  réduire les mouvements (coché d'office si l'appareil le demande), couleur du personnage (les 6 `--nv-joueur-*`),
  aide (commandes au clavier et au doigt), « Recommencer cette ville » (#696). Chaque réglage s'applique aussitôt.
- **Mémoire du joueur** (`api.memoire`, 32 Ko au plus) : **version 7** depuis #694 (progression ville par ville, voir « Mémoire ville par
  ville ») ; version 6 depuis #574 (dernier niveau joué) ; version 5 depuis #492 (lieux découverts de la carte ; version 4
  depuis #484, version 3 depuis #392, voir « Lot 3, partie 1/2 »), `options: { qualite, sensibilite, inverser, reduit, couleur, parleSeul, touchesVues }` (`touchesVues`, #513 : rappel des touches déjà montré déplié), relue et vérifiée au chargement (`src/logique/carnet.js`), écrite à
  chaque objet ramassé et à la fermeture du menu. **Sans joueur**, elle
  attend dans l'onglet (voir « Jouer sans compte », #677) ; en mode borne ou sur un écran du musée, rien n'est gardé.
- **Raccourcis** : E, J et Échap partout hors des panneaux ; Tab et Entrée seulement quand le focus est sur la scène
  (il y va à l'entrée), pour garder leur rôle sur les boutons ; Maj+Tab parcourt les boutons du HUD.
- **Panneaux** : `<dialog>` modal (focus gardé dedans, Échap pour fermer, focus rendu à la scène) ; commandes du jeu
  coupées pendant ce temps, le personnage se tourne vers le point et joue son animation `interaction`.
- **Accessibilité** : tout le texte en HTML par-dessus le canvas ; canvas `role="img"` décrit ; description de la scène
  annoncée à l'entrée, puis chaque point qui arrive à portée, l'arrivée d'un trajet, chaque objet mis dans le carnet
  (zone `#annonce`) ; le dialogue porte le nom du PNJ et sa réplique (`aria-describedby`), sa réponse est lue dans une
  zone `aria-live` du panneau (le reste de la page est inerte pendant un `<dialog>` modal) ; mouvements réduits : recul
  de caméra sans transition, eau immobile, repères sans flottement ; cibles d'au moins 44 px.
- **Configuration** : depuis #387, `destinations` (voir « Lot 2, partie 2/2 ») et bandeau. Textes insérés par
  `textContent`.

### Couleurs de la scène

Lues dans le thème quand une variable `--nv-*` convient (`src/affichage/theme.js`), sinon valeurs du jeu
(`src/scene/monde.js`) :

| Élément | Thème | Défaut |
|---|---|---|
| Ciel et brume d'une scène qui ne déclare pas `couleurs.ciel` (#616 : le ciel est un décor, toutes les scènes livrées ont le leur) | `--nv-brume` éclaircie de 35 % | blanc |
| Reflet de l'eau qui scintille (fontaine, mer) | `--nv-turquoise-clair` | turquoise |
| T-shirt du joueur | `--nv-joueur-n` (menu) | celui du modèle |
| Veste et chapeau du compagnon (#484), sa bulle, son bouton | `--nv-turquoise` (variable `--wt-compagnon` de `styles.css`), hors des `--nv-joueur-*` | celle du modèle |
| Repères des points d'intérêt | `--nv-or` (CSS) | — |

Les autres couleurs (dallage, façades, étals, t-shirt de Rosa…) sont celles des modèles `.glb`, comme les graphismes
d'un jeu 2D.

## Lot 2, partie 1/2 : catalogue de scènes (#387)

- **Catalogue** : `src/scenes/<id>/plan.json`, déclaré dans `src/scenes/index.js`. Une scène est choisie par son
  identifiant, jamais par un chemin. Son plan donne : `titre`, `texte` (description de la scène, nom accessible du
  canvas et annonce d'arrivée), `modele` (`.glb` construit par `outils/blender/<id>.py` à partir du même plan),
  `couleurs` (`ciel` : celui de la scène, le thème n'étant qu'un repli, #616 ; `eau` : quand le thème n'en donne pas ;
  `eauPropre: true` : l'eau garde celle du plan malgré le thème, #552 ; `refletEau` : teinte du reflet de l'eau, #616), `limites`, `depart`, `obstacles` et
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
- **Formes des objets** (`FORMES` de `voyage.js`, nœuds de `objets.glb`) : voir la partie 2.
- Essai : **`?scene=village`** ouvre seule cette scène, vide (sans la configuration).

| Scène | Emplacements (`id` : libellé ; P = PNJ seul, O = objet seul, sinon les deux) |
|---|---|
| `marche` (Le marché) | `etal-poissons` (P) : derrière l'étal aux poissons · `devant-citrons` : devant l'étal aux citrons · `pres-fontaine` : au bord de la fontaine, côté nord-est · `devant-olives` : devant l'étal aux olives · `devant-epices` : devant l'étal aux épices · `sous-arcade` : sous l'arcade · `bord-de-mer` : au bord de l'eau, près du parapet · `pres-jarres` : près des jarres · `pres-caisses` : à côté des caisses |
| `village` (Le village côtier) | `bout-ponton` : au bout du ponton · `quai-barques` : sur le quai, près des barques · `sous-olivier` : à l'ombre de l'olivier · `porte-bleue` (P) : devant la maison aux volets bleus · `pres-filets` : près des filets qui sèchent · `barque-a-terre` : à côté de la barque tirée sur la grève · `debut-chemin` (P) : au début du chemin, entre les maisons · `banc-place` : près du banc de la place · `pres-caisses` (O) : à côté des caisses de poissons |

**Le village côtier** : place de terre battue entre cinq maisons aux murs chaulés, ocre ou roses et aux volets
colorés, un olivier, une barque tirée sur la grève, des filets qui sèchent, des caisses, un banc ; au sud, le quai, ses
bittes d'amarrage, trois barques et un ponton en bois qui s'avance dans la mer ; au nord, un chemin qui monte entre les
maisons vers les collines.

**Ajouter une scène** : un dossier `src/scenes/<id>/` avec son `plan.json` (mêmes clés, `sortie` comprise), un script
`outils/blender/<id>.py` qui lit ce plan, son `.glb` dans `public/modeles/`, une ligne dans `src/scenes/index.js`, puis
`node outils/schema.js` (le schéma de la configuration propose ses emplacements) ; `npm test` vérifie aussitôt son
départ, ses emplacements, sa sortie et leurs chemins, et que le manifeste est à jour.

## Lot 2, partie 2/2 : le voyage réglé dans l'admin (#387)

- **Configuration** (`configSchema` de `public/navinum.json`, **construit par `node outils/schema.js`** à partir du
  catalogue, des formes et des apparences ; un test refuse un manifeste pas à jour) : `destinations`, 1 à 3, jouées
  dans l'ordre. Chacune : `scene` (liste du catalogue), `titre` (vide : le nom de la scène), `accueil` (écran de
  chargement), `pnj` (0 à 4 : `emplacement`, `nom`, `metier`, `apparence`, `replique`, `choix` et `reponses`, 2
  chacun), `objets` (0 à 6 : `emplacement`, `nom`, `texte`, `forme`, `image` de la médiathèque, facultative : sinon le
  dessin de la forme). Par défaut, le voyage du lot 1 (le marché, Rosa, les citrons et l'amphore, aux mêmes places) ;
  **Marseille vers 1880 depuis #493** (voir « Lot 7, partie 7/8 (2/2) »).
- **Emplacements** : une seule liste pour toutes les scènes, valeur `scène/emplacement`, libellé « Le marché · derrière
  l'étal aux poissons ». Pas de `oneOf` par scène : Navinum refuse une image `navinum-media` placée
  dans un `oneOf` (voir le kit, #594). Un emplacement d'une autre scène que celle de la destination
  passe le formulaire ; le jeu l'ignore.
- **Le jeu revérifie** (`lireVoyage()` de `src/logique/voyage.js`) : scène connue, emplacement de cette scène et réservé
  au bon type, un seul élément par emplacement, forme et apparence connues, textes bornés, au plus 3 destinations,
  16 PNJ et 24 objets (#488 ; une petite scène en accueille moins : un élément par emplacement). Un élément invalide est ignoré (message dans la console avec `?debug`) ; sans destination
  valable, le marché vide.
- **Sortie** : chaque scène a un point de sortie (`sortie` du plan : « Prendre le bateau » au marché, « Suivre le
  chemin » au village), point d'intérêt de toute destination suivie d'une autre (repère, lieu proche, action
  « Partir »). Il est toujours actif (conditions : lot 3). Panneau « Prochaine destination : … » et
  « Partir » ; puis l'écran de chargement de la destination suivante (titre, accueil, barre), et « Entrer ».
- **Carnet** : par destination, le lieu (visité ou non) et ses objets (trouvés, avec leur image ou leur dessin, ou « À
  trouver ») ; compteur du HUD pour la destination en cours.
- **Mémoire** (version 2, version 3 depuis #392 avec les missions) : `{ version: 2, destination: 1, carnet: { lieux: ['0/marche'], objets:
  ['0/marche/devant-citrons'] }, options }`. Un lieu est `rang/scène`, un objet `rang/scène/emplacement` : ce qui n'est
  plus dans la configuration est ignoré. `destination` : on reprend là où l'on s'était arrêté. La version 1 du lot 1
  est relue (le marché et ses deux objets, si le marché est la première destination). 268 octets pour 2 destinations
  et 4 objets ; moins de 4 Ko avec 3 destinations pleines (test).
- **Trajets vers un lieu proche** : la règle d'abandon (pas de progrès pendant 1,5 s) est dans `suivreTrajet()` de
  `src/logique/trajet.js` ; elle repart à chaque étape atteinte (avant #387, un trajet de plusieurs étapes était
  abandonné 1,5 s après la première). Test : dans chaque scène pleine, d'un emplacement à n'importe quel autre et à la
  sortie, le personnage arrive.

| Forme (`forme`) | Objet 3D (`objets.glb`) et dessin (`public/images/<forme>.svg`) |
|---|---|
| `cagette` | cagette de citrons |
| `amphore` | amphore d'huile |
| `panier` | panier en osier, fruits et anse |
| `filet` | filet de pêche roulé et ses flotteurs |
| `jarre` | jarre en terre cuite |
| `coquillage` | grand coquillage |
| `registre` | registre relié posé sur une caisse (#493) |
| `poissons` | caisse de poissons (#493) |
| `cordage` | rouleau de cordage de chanvre (#493) |
| `billet` | billet de tramway contre un pavé, bien plus grand que nature (#557) |
| `baril` | baril de pruneaux ouvert (#557) |
| `plan` | plan d'un fleuve et d'un bassin, déroulé sur une caisse (#557) |
| `fagot` | fagot de merrain, lié par deux cordes (#557) |
| `barrique` | barrique cerclée, debout (#557) |
| `feuilles` | feuilles de fer-blanc empilées, une boîte ronde dessus (#667) |
| `maillet` | maillet et ciseau du tailleur, sur un bloc de pierre (#667) |

| Apparence (`apparence`) | Personnage teint (`APPARENCES` de `voyage.js`) |
|---|---|
| `marchande` | t-shirt bleu, cheveux bruns (Rosa) |
| `pecheur` | ciré jaune, cheveux gris |
| `ancien` | gilet brun, cheveux blancs |
| `jeune` | t-shirt rouge, peau foncée, cheveux noirs |
| `jardiniere` | t-shirt vert, cheveux roux |
| `poissonniere` | 1880 : robe, foulard, tablier blanc (#493, #728) |
| `marchande1880` | 1880 : robe, foulard, tablier bleu (#493, #728) |
| `ouvriere1880` | 1880 : robe grise, coiffe blanche, tablier (#728) |
| `dame1880` | 1880 : robe prune, châle, chapeau (#728) |
| `passeur` | 1880 : vareuse bleue, casquette (aussi le passeur du ferry-boat) (#493) |
| `officier` | 1880 : redingote noire, chapeau (#493) |
| `restaurateur` | 1880 : veste blanche, tablier (#493) |
| `cordier` | 1880 : chemise écrue, tablier de cuir (#493) |
| `portefaix` | 1880 : tricot rouge, chapeau de feutre (#493) |

Les apparences changent les couleurs du personnage (t-shirt, pantalon, peau, cheveux) : un seul modèle de personnage.
Costumes de 1880 (#493) : le personnage a des accessoires (chapeau, casquette, foulard, tablier : une matière chacun,
`outils/blender/personnage.py`, depuis #519 `outils/blender/humains.py`), cachés sauf sur les PNJ dont l'apparence les demande (`accessoires`, teinte possible
comme les autres matières) ; `sans` cache une pièce (le sac à dos des PNJ de 1880). Le joueur et les autres joueurs
n'ont jamais d'accessoire (`pieceVisible()` de `voyage.js`, testé).

## Lot 3, partie 1/2 : missions, quiz et dialogue (#392)

- **Configuration** (`destinations[].missions`, 0 à 3 par destination, 4 depuis #493, schéma de `outils/schema.js`) : `id` (court,
  unique dans le voyage : il garde la progression), `pnj` (emplacement du PNJ qui la confie), `titre`, `introduction`,
  `conclusion`, `etapes` (1 à 5, jouées dans l'ordre). Une étape : `type` (`quiz` ou `dialogue`), `consigne` (courte :
  liste des étapes et bandeau), `emplacement` (où elle se joue : un PNJ, ou un objet pour un quiz ; vide : le PNJ de la
  mission), `texte` (la question, ou la réplique du PNJ), `choix` (2 à 4 : `texte` et `reaction`, montrée si le choix
  est faux), puis les **secrets** : `solution` (le numéro du bon choix), `indices` (0 à 3) et `explication`.
- **Jugée par le serveur** (`src/partie.js`) : « Accepter » crée un groupe privé (`partie.creer()`) et démarre une
  partie solo dont l'épreuve est la liste des étapes de la mission : `demarrer(id, { epreuve:
  '/destinations/<d>/missions/<m>/etapes' })`, rangs de la **configuration** (`cleEpreuve()`). Déclaration du secret :
  `egalite`, essais illimités ; depuis le lot 4 (#406) `partage: true` avec indices d'équipe et
  `revele: ["solution", "explication"]` (seul : une équipe d'un, rien ne change ; avant : `partage: false`,
  `revele: ["explication"]`). Chaque réponse vise l'étape en cours
  (`verifier('2', { element })`) ; l'étape en cours est le score de la partie (une étape réussie = +1). Une réponse fausse
  est grisée (« déjà essayé ») et le PNJ réagit ; « Indice » demande le suivant (`partie.indice(etape)`, `Indice
  (2/3)` ensuite, « Plus d'indice » à la fin). Réussie, l'étape montre « Le savais-tu ? » (l'explication révélée) et
  le bouton de la suite (#712 : « Question suivante », « J'y vais »…) ; la dernière, « Terminer la mission », puis l'écran **Mission réussie** (#769, tout en bas ;
  bilan « 2 étapes, 1 indice », conclusion du PNJ et explications repliés). La partie est alors quittée.
- **Où se joue l'étape** : au point de son `emplacement`. Un objet déjà mis dans le carnet a quitté la scène : l'étape
  se joue alors avec le PNJ de la mission. Devant un objet, le panneau a « Lire la fiche », repliée (#575) : la fiche elle-même ne
  s'ouvre pas tant que l'étape est en cours. Un PNJ qui a une mission à confier ouvre « Nouvelle mission » (titre,
  introduction, étapes, « Accepter la mission », #780) au lieu de son dialogue ; une fois la mission
  réussie, son dialogue revient. Une seule mission à la fois ; sans joueur, « Accepter » demande d'abord un pseudo (#677).
- **Mission en cours** dans le HUD : une ligne « ! L'étal de Rosa 1/2 · consigne… » (#513), qui déplie au toucher ou
  au clic le détail : titre, « Étape 2/3 », barre par étape (faites, en cours), consigne entière (`aria-expanded`).
- **Panneaux** : en paysage court, l'étape passe sur deux colonnes (textes à gauche, qui défilent seuls ; choix et
  commandes à droite) ; « Nouvelle mission » et « Mission réussie » font défiler leurs textes, les boutons restent
  visibles. Verdicts, réactions et indices lus dans une zone `role="status"` du panneau.
- **Le jeu revérifie** (`lireMissions()` de `src/logique/missions.js`) : identifiant valable et unique, PNJ de la
  destination, 1 à 5 étapes, type connu, consigne et texte, lieu dans la destination (un dialogue avec un PNJ), 2 à 4
  choix tous nommés. Les rangs des étapes sont ceux du serveur : une étape invalide fait ignorer **toute la mission**
  (message avec `?debug`), jamais seulement l'étape.
- **Mémoire** (version 3) : `missions: { reussies: [{ id, i, e, x }], enCours: { id, etape, essais, indices, e, n } }` (`x` : XP gagnés, partie 2 ; un essai de collecte : l'emplacement de l'objet donné) :
  missions réussies (indices demandés, explications découvertes), mission en cours (choix déjà essayés et indices
  révélés de l'étape en cours, explications déjà vues, indices demandés). Mesurée comme Navinum (JSON de PHP, accents
  échappés : `tailleJson()`) et gardée sous 31 000 octets (#700, 24 000 avant #868 ; le reste est à la librairie, dont les écrans déjà vus) : les plus vieilles explications cèdent la place, les
  réussites restent (test avec 3 destinations pleines, 9 missions de 5 étapes).
- **Reprise** : une page rechargée revient dans la partie (`partie.reprendre()`, `x-navinum.retour.delai` : 900 s ; `retour.inactivite` : 900 s ; `retour.equipe` : 7200 s depuis #842, à plusieurs ; `retour.seul` : 47 h depuis #809, retour toujours silencieux, la mission reprend sans passer par l’écran « Reprendre / Nouvelle partie » de #540),
  à l'étape donnée par le score. Partie finie entre-temps : la mission est réussie ; délai passé : elle reprend au
  début (annoncé à l'entrée). Partir vers la destination suivante abandonne la mission en cours (dit dans le panneau de
  la sortie).
- **Exemple** : le manifeste est public, ses valeurs par défaut aussi ; la mission de Rosa (« L'étal de Rosa » : un
  quiz devant les citrons, un dialogue avec elle) est donc dans le jeu de données `data/jeux/worldtrip`, pas dans
  `default`. Chaque choix y a sa réaction, le bon compris (un seul choix sans réaction trahirait la réponse).
- **Tests** : `tests/missions.test.js` (lecture et éléments invalides, ce que propose un point, enchaînement, reprise,
  mémoire et sa taille, schéma) ; côté Symfony, `JeuWorldTripMissionsTest` (mission jugée de bout en bout, indices un
  par un, explication après la réussite seulement, rien de secret dans la configuration publique ni le manifeste).

## Lot 3, partie 2/2 : collecte, repères, carnet et gamification (#392)

- **Étape collecte** (`type: collecte`) : « Rapporte à Rosa ce qui sert à conserver l'huile ». Elle se joue chez un
  PNJ (`emplacement`, vide : celui de la mission) : `texte` est ce qu'il dit quand le joueur revient, « Donner… »
  propose les objets **de la destination déjà dans le carnet** (dessin et nom ; aucun : « explore, ramasse, puis
  reviens »). La réponse envoyée est l'emplacement de l'objet, `scène/emplacement` (`reponsesDeLEtape()`) ; la
  `solution` secrète en accepte un ou plusieurs. Dans l'admin, la bonne réponse se choisit dans une liste : « Choix 1 »
  à « Choix 4 » (quiz, dialogue), puis les emplacements d'objets. Un mauvais objet est rendu (il reste dans le carnet,
  grisé « déjà essayé ») avec la réaction du PNJ : `reaction` (par défaut, sinon un texte du jeu) ou `reactions:
  [{ objet, reaction }]` par objet, publiques : à tous les objets de la destination ou à aucun. Revérifié : une
  collecte se joue avec un PNJ, et sa destination a au moins un objet.
- **Où chercher** (`ouChercher` d'une collecte, et depuis #690 d'un quiz ou d'un dialogue, facultatif, 0.84.0, #673) : un emplacement de la scène vers lequel Lou et le repère
  de mission mènent tant que l'objet n'est pas trouvé (« Mission : cherche par ici · 60 m », sans nommer l'objet). Le jeu **ne
  connaît pas le bon objet** (secret du serveur) : `rechercheDeLEtape()` compte les objets du carnet pas encore refusés à cette
  étape et ramassés à moins de `RAYON_RECHERCHE` (15 m) de l'endroit ; dès qu'il y en a un, le repère revient au personnage. Un
  objet pris ailleurs, ou refusé, n'y ramène pas. Sans ce champ : pas de repère, et Lou dit que l'objet reste à trouver, jusqu'à ce
  que le joueur ramasse un objet pendant l'étape (0.116.0, `objetsAvantLEtape()` : ceux qu'il avait déjà ne comptent pas, sinon Lou l'enverrait au
  personnage les mains vides ; elle lui dit de regarder aussi dans son carnet). Champ **public**. Depuis #767, rempli dans toutes les étapes de
  recherche du jeu de données, à tous les niveaux ; de préférence un emplacement voisin (le vendeur) quand il y en a un, sinon celui de l'objet.
- **Repères de mission** (`marquesDeMission()`) : « ! » corail au-dessus des PNJ qui ont une mission à confier (sans
  mission en cours : une à la fois) ; la cible de l'étape en cours (objet ou PNJ, celui de la mission si l'objet a été
  ramassé) en corail (les objets restent en or). La liste des lieux proches
  le dit aussi : « mission à confier », « étape de mission ». Son nom ne s'affiche que tout près, sans distance (#709, `texteRepere()`,
  `src/logique/vue.js`) ; point caché par un bâtiment : losange en contour ; cible dans le dos de la caméra : la flèche de la ligne
  « À faire » (#690, à la place de « demi-tour »). L'étiquette reste entière dans l'écran, sous les éléments du haut
  (`decalageEtiquette()`, `descenteEtiquette()`).
- **Carnet** : onglets « Objets » et « Missions n/N » (motif ARIA des onglets : flèches, Début, Fin ; seule la liste
  défile), par destination qui a des missions (`missionsDuCarnet()`) : réussies (« +40 XP · 1 indice », « Choses
  apprises » repliées ; sans explication gardée en mémoire, la réussite seule), en cours (étape et consigne), « Mission
  à découvrir ».
- **Gamification** (`gamification` du manifeste, `scoreSession: ["mission.terminee"]`) : à la fin de chaque mission,
  `mission.terminee` `{ groupe, joueur, mission, epreuveRang? }` (`signalerFin()` de `src/partie.js`), **avant** de quitter la
  partie : le serveur y reprend `total` (étapes), `indicesEquipe` (#530 ; seul = `indices`) et `termine`. XP :
  `max(10, total * 15 - indicesEquipe * 5)`,
  plus 20 sans indice ; médailles uniques « Première mission » et « Mission sans indice » (pas « Sans un indice » :
  ce libellé est celui des Archives oubliées, les médailles sont partagées entre jeux) ; à plusieurs, 20 XP de plus par mission et la
  médaille « En équipe » (#502). « Mission réussie » affiche
  « +40 XP » et les médailles gagnées (`role="status"`) ; les XP restent dans la mémoire (`reussies[].x`) pour le
  carnet. La réussite n'est écrite en mémoire qu'après l'événement : une page fermée avant le retrouve au
  rechargement (partie finie : XP comptés à ce moment-là, une seule fois).
- **Exemple** (jeu de données) : la mission de Rosa en 3 étapes, une de chaque type (quiz devant les citrons, dialogue,
  l'amphore à rapporter), et un second parcours, « Le village côtier », avec Marco et sa mission (un dialogue, son
  filet à rapporter) : deux placements, deux voyages aux missions différentes, sans changement de code.
- **Tests** : `tests/missions.test.js` (collecte, réponses proposées, repères, carnet, XP, mémoire, manifeste) ; côté
  Symfony, `JeuWorldTripMissionsTest` (3 étapes dont la collecte, second voyage jugé avec ses solutions) et
  `JeuWorldTripGamificationTest` (35 XP et « Première mission » avec 2 indices, 30 + 20 XP et « Mission sans indice »
  sans indice ; rien pour une mission pas finie, quoi que dise le navigateur).

## Lot 4, partie 1/2 : voyage à plusieurs (#406)

- **Entrée** : avec un joueur connecté (pas en mode borne, appareil partagé), les écrans communs de la librairie
  (`api.multijoueur.entree`, #426) en pleine page : « Créer une partie », « Rejoindre une partie » (code à 4
  caractères ou lien partagé `?nvgroupe=`, qui demande la connexion par le portail s'il n'y a pas de joueur), « Jouer
  seul » ; la présentation du voyage dessous, au premier choix. Manifeste : `x-navinum.joueurs` `{ min: 1, max: 8,
  seul: true }`. « Jouer seul » garde le voyage solo du lot 3 (une partie par mission). Sans joueur connecté, ou avec
  une mission solo en cours (page rechargée), le voyage commence seul, comme avant.
- **Partie de voyage** : le créateur la lance (« Lancer la partie ») sans épreuve, variante `@voyage` (`VOYAGE` de
  `src/logique/equipe.js` ; une mission solo a pour variante son identifiant, qui ne commence jamais par `@`). Elle
  dure tout le voyage et commence à la **destination du groupe** (la première).
- **Autres joueurs en 3D** : chacun est une copie du personnage (`instantiateModelsToScene`, matières clonées), t-shirt
  à la couleur `--nv-joueur-n` de son rang dans la partie (n = rang modulo 6, distinct jusqu'à 6 joueurs ; à plusieurs,
  le choix de couleur du menu est masqué) ; au-dessus, son initiale et son nom (HTML projeté comme les repères, caché
  aux lecteurs d'écran). Chacun part à côté du départ selon son rang (`departDuRang()` : 0,9 m de part et d'autre,
  sans traverser d'obstacle ; testé à 8 joueurs dans chaque scène). On se traverse (pas de collision entre joueurs).
- **Positions** : `partie.positions({ type: 'pos', battement: 3000 })` à chaque image (seul ce qui change part, 4 par
  seconde au plus) : `{ x, z }` en centimètres, `a` (angle, milliradians), `m` (0 repos, 1 marche, 2 course), `d`
  (destination), `s` (id de la scène). Relues sans confiance (`lirePosition()` : bornées à la scène, invalides ignorées), interpolées
  (`creerSuivi()` : 350 ms de retard, angle par le plus court chemin, saut au-delà de 4 m, extrapolation 200 ms). Un
  joueur d'une autre destination ou d'une autre scène n'est pas montré (`memeLieu()`, #591).
- **Équipe** (HUD, pastilles, #513) : avatar (#404) ou initiale dans un rond à sa couleur ; nom (« toi ») et statut
  « · parti » (page fermée, ou absent de la présence) et « · de retour » dans l'infobulle et pour les lecteurs
  d'écran. Départs et retours annoncés (zone `#annonce`).
- **État partagé** (`lireVoyageCommun()`) : `destination` (rang du groupe), `tenues` (nom → tenue de la photo, #653), `photo` (départ et flous de la photo de l'équipe, #656), `niveau` (celui où le leader a fait passer l'équipe, #684), `avatars` (nom → réglages #404 : la liste
  des joueurs d'une partie ne porte pas ceux des autres ; chacun écrit le sien à l'entrée), `vie` (battement).
  - **Partir ensemble** : un joueur qui prend la sortie (« Toute l'équipe partira avec toi ») écrit la destination
    suivante (`partirEnsemble()`, une seule fois même si deux partent ensemble) ; chacun la voit, referme son panneau
    et part (annoncé). Reçue pendant un chargement : on y va dès « Entrer ». Depuis la partie 2 : quand tous sont
    prêts (voir ci-dessous).
  - **Battement** : le serveur abandonne une partie après 15 min **sans écriture** (les signaux n'en sont pas) ; l'arbitre
    (`partie.arbitre()`) écrit `vie` toutes les 5 min au plus.
- **Reprise** : une page rechargée revient dans la partie (`partie.reprendre()`, délai de 900 s) : écran de chargement
  de la destination du groupe, puis « Entrer » ; les autres la voient « parti » puis « de retour ». Une mission solo en
  cours avant d'entrer dans le groupe est interrompue (elle reprendra au début). Partie finie, abandonnée ou joueur
  exclu : message « tu continues le voyage seul ».
- **Quitter le groupe** (#532, manifeste 0.38.0) : bouton du menu, à plusieurs seulement ; départ voulu de la partie
  (plus de reprise), le joueur continue le voyage seul (`quitterGroupe()` de `src/groupe.js`, `tests/quitter-groupe.test.js`).
- **Mémoire** : à plusieurs, la destination gardée reste celle du voyage seul (le carnet se remplit comme seul).
- **Missions à plusieurs**, « prêts », vocaux : partie 2 ci-dessous.
- **Tests** : `tests/equipe.test.js` (variante, positions, interpolation, état partagé, départs, liste de l'équipe,
  statuts et annonces).

## Lot 4, partie 2/2 : missions partagées, « prêts », vocaux (#406)

- **Manifeste** (0.9.0) : `x-navinum.partie.enchainement: true` (#467 : la fin d'une épreuve ne termine pas la
  partie) ; la `solution` d'une étape devient `epreuve: { partage: true, indices: { equipe: true } }` et
  `revele: ['solution', 'explication']`. Seul, rien ne change pour le joueur : sa partie de mission est une équipe d'un.
- **Mission proposée** : à plusieurs, « Accepter » d'un PNJ devient « Proposer à l'équipe » (le leader, lui, lance
  aussitôt). La proposition est écrite dans l'état partagé (`proposition: { mission, par }`, `avecProposition()`) ;
  le leader a une carte, « Lancer pour l'équipe » et « Plus tard » (`propositionALEquipe()`, #769). Une seule mission d'équipe à la fois.
- **Mission de l'équipe** : le leader lance une **épreuve** de la partie de voyage (`partie.epreuveSuivante(cle,
  { variante: '@voyage' })`, clé de la mission comme en solo). Chacun la lit dans l'état de la partie
  (`missionDuGroupe()` : étape = première pas encore réglée, indices de l'étape, explications des étapes réglées).
  N'importe qui fait la collecte ou répond au quiz et au dialogue ; le premier qui répond juste règle l'étape pour
  l'équipe. Un panneau d'étape ouvert chez un coéquipier montre « Léa a répondu : … » et l'explication
  (`texteDeLaReponse()`, d'après la solution révélée). Indices communs : un indice demandé par l'un s'affiche chez tous.
  Les choix déjà essayés restent ceux de chaque joueur.
- **Fin de mission** : l'épreuve close (`epreuve.fin`, `epreuveFinie()` de `src/partie.js`), chacun la voit réussie
  dans son carnet et envoie **aussitôt** son `mission.terminee` (XP pour chacun, avec SES indices) **sans quitter** la
  partie de voyage. L'envoi nomme son épreuve (`epreuveRang`, rang de l'épreuve de la mission, #481) : celui d'un
  coéquipier hors ligne qui arrive après le lancement de la mission suivante est jugé sur la bonne mission (dans les
  10 min qui suivent sa fin). Le leader attend quand même le sien avant `epreuveSuivante()`. Panneau d'étape ouvert : la réussite prend sa suite, ou s'affiche à sa fermeture.
- **Destination suivante** : la sortie propose « Je suis prêt » (`marquerPret()` : `prets: { depuis, noms, a }` dans
  l'état partagé, `a` = premier « prêt », horloge commune). HUD : « Destination suivante : 2/3 prêts » et « Je suis
  prêt ». Le dernier présent prêt fait partir l'équipe (même écriture) ; un joueur parti ne retient personne
  (l'arbitre écrit le départ, `departSiTousPrets()`). Le leader peut forcer (« Partir maintenant ») 30 s après le
  premier « prêt » (`DELAI_FORCER`). Pas de départ en pleine mission d'équipe (la sortie le dit).
- **Messages vocaux** (`api.voix.pour(partie)`) : « Parler » (maintenir), « Écouter » (lecture
  bloquée par le navigateur), « Léa parle… ». Cachés quand la voix n'est pas disponible (seul, mode borne, désactivée
  par le musée). Rangés avec les boutons du HUD, avant « Menu » (icône 44 px sur téléphone ; libellé = nom accessible), « Léa parle… » sous la mission (#528).
- **Reprise** en pleine mission : l'étape, les indices et les explications reviennent avec l'état de la partie.
- **Mémoire** : à plusieurs, la mission en cours n'y est pas gardée (elle est dans la partie).
- **Tests** : `tests/missions-equipe.test.js` (mission de l'équipe, réponse révélée, « prêts », compteur, proposition,
  consignes du HUD) ; PHP : `tests/Functional/JeuWorldTripVoyageAPlusieursTest.php` (Léa et Tom, vrai manifeste :
  collecte par l'un, quiz par l'autre, indices communs, mission suivante, XP pour chacun).

## Lot 5, partie 1/2 : le compagnon Lou (#484)

Seul, le joueur n'est plus seul : **Lou** (nom réglable) le suit, lui montre où aller et lui parle. Il **guide sans
jamais jouer** : il ne ramasse rien, ne répond jamais et ne connaît pas les solutions (elles restent sur le serveur).
Ce n'est pas un bot Navinum : un personnage du jeu animé par la page, sans aucun changement du socle.

- **Configuration** (manifeste 0.10.0) : `compagnon: { actif, nom }` à la racine (`true`, « Lou » par défaut ; nom
  de 1 à 20 caractères), revérifiée par `lireCompagnon()`. `actif: false` : pas de compagnon. **À plusieurs, chacun a
  le sien** depuis #691 (plus bas, « Lou en équipe »).
- **Modèle** : enfant réaliste depuis #519 (`outils/blender/humains.py` → `ressources/modeles/compagnon.glb`, hors Git ;
  jusqu'à 0.29.0 : `outils/blender/compagnon.py`, low poly) : environ 1,2 m, chapeau de voyage, sac à dos, chargé avec les autres modèles (barre de progression) seulement quand il est là. Animations `repos`,
  `marche`, `course`, `saut`, `non`, `oui`, `signe`, `danse` ; sa veste prend la couleur du thème.
- **Suivre** (`src/logique/compagnon.js`) : depuis #713, il marche **à côté** du joueur (`placeACote()`, « Cadrage » plus bas). Sans place à côté
  (ruelle, mur, coéquipiers), il suit derrière : il repart quand le joueur est à plus de 3 m, s'arrête à 1,5 m, marche ou
  court comme lui (un peu plus vite, pour le rattraper), contourne les obstacles (ligne droite si elle est libre,
  sinon la recherche de `trajet.js`, étalée sur plusieurs images depuis #731). À plus de 15 m, ou coincé 3 s, il réapparaît derrière le joueur, de préférence
  hors du champ de la caméra. Il n'est **jamais un obstacle** pour le joueur : c'est lui qui s'en écarte (#784).
- **Lou reste à l'écran quand elle guide** (0.116.0, `montrerLeCote()`) : si le chemin n'est pas du côté que regarde la caméra, elle se tient à côté
  du joueur, tournée vers le chemin, et dit « C'est à gauche ! » ; il se tourne, elle passe devant. À un coin de rue, elle attend avant de
  sortir de l'écran. Une parole toutes les 45 s au plus (`CADENCE_GUIDE`), une seule par attente.
- **Derrière le joueur dans une rue étroite** (0.116.0) : elle règle son pas sur le sien ; avant, elle courait, s'arrêtait et repartait (saccades).
- **« Où aller ? »** (`choisirCible()`) : depuis #690, la cible de l'objectif courant, la même que la ligne « À faire » ; dans l'ordre, l'endroit où chercher l'objet demandé (`ouChercher`, #673 : « Cherchons par ici » ; s'il
  n'est pas dit : « l'objet reste à trouver »), sinon le lieu de l'étape en cours (repère de mission), sinon le PNJ de
  la prochaine mission conseillée, sinon le plus proche des objets pas encore trouvés et des points d'intérêt pas encore
  vus (venus à portée, le temps de la visite de la destination). Lou marche devant, attend le joueur resté à plus de
  6 m (« Par ici ! », signe), ne repart que quand il est revenu à 4 m et ne redit pas une parole d'attente avant 45 s (`CADENCE_GUIDE`, #673 : son geste suffit), fait signe à l'arrivée ; le guide finit quand le joueur arrive à portée. Le joueur garde
  toujours la main (il n'est jamais déplacé). Plus rien : « On a tout vu ici ! ». La distance est dans
  la ligne « À faire ». Sans joueur connecté (pas de mission), il guide l'exploration.
- **Commandes** : bouton « Lou » (sa tête et son nom) en tête des boutons du HUD ; au clavier, **C**. Un
  appui fait partir Lou et ouvre sa bulle (#709, voir « Un seul bouton pour Lou »).
- **Bulle** au-dessus de sa tête (HTML projeté, comme les noms du lot 4), une à la fois, affichée 4 s + 50 ms par
  caractère ; hors champ, collée au bord de l'écran, flèche de son côté. Au plus **une parole spontanée toutes les
  20 s** (`cadenceParoles()`) ; une réponse à une demande passe toujours.
- **Phrases** (`src/logique/repliques.js`) : 3 à 5 par situation (arrivée dans une destination, objet trouvé, départ
  du guide selon la cible, attente, arrivée, rien à montrer, pas de chemin, « Rien, merci »), tirées sans répéter la
  dernière, avec `{nom}` (le compagnon), `{lieu}` et `{pnj}` (le point montré). Aucune ne dépend d'une solution.
- **Accessibilité** : chaque parole est lue dans `#annonce` (« Lou : … ») ; à l'arrivée, sa présentation est dans
  l'annonce d'arrivée, avec « C : demander à Lou ». Mouvements réduits : pas de saut ni de danse (un signe de tête,
  `oui`), bulles sans animation d'entrée. Cibles de 44 px au moins.
- **Tests** : `tests/compagnon.test.js` (configuration, présence, réapparition, suivre et contourner, coincé,
  choix de la cible, guide complet, gestes et mouvements réduits, cadence des paroles, placement de la bulle),
  `tests/repliques.test.js`, schéma (`configuration.test.js`), touche C (`commandes.test.js`).

## Lot 5, partie 2/2 : Lou et les missions (#484)

- **Configuration** (manifeste 0.11.0) : `replique` facultative sur chaque étape de mission (200 caractères au plus,
  **publique** : aide « Visible par le joueur : n'y mettez jamais la réponse. »), lue par `lireEtape()`. Le jeu de
  données en donne une à chaque étape de la mission de Rosa (aucune à celles de Marco).
- **Panneau d'étape** (`ouvrirEtape(…, { compagnon })`) : la tête de Lou et sa bulle en haut du panneau (zone
  `role="status"`, « Lou : … » pour les lecteurs d'écran). Sa `replique` d'étape y est dite à l'ouverture, tant que ce qu'elle suppose
  reste à faire (#708, « Lou sait ce qui est fait »). « Indice »
  devient « Demander un indice à Lou · −5 XP », puis « (2/3) » quand le serveur a dit combien il en reste ; l'indice
  révélé (`partie.indice`, inchangé) s'affiche dans sa bulle et reste dans l'encart « Indices ». Après un verdict, le
  personnage réagit comme avant, puis Lou parle (1,5 s plus tard) : encouragement après une erreur, « Tu veux un
  indice ? » à la 2e erreur de l'étape (s'il en reste peut-être), bravo quand c'est juste (`reactionAuVerdict()`).
- **Gestes dans la scène** : saut (étape juste), hochement `non` (erreur), danse (mission réussie) ; avec les
  mouvements réduits, saut et danse deviennent un signe de tête.
- **Mission réussie** : sa tête et sa phrase dans l'écran de réussite, seul ou à plusieurs (#769), aussi dans l'annonce « Mission réussie ».
- **« Un indice · −5 XP »** dans la bulle du bouton de Lou, seulement pendant une étape (mission en cours), avec
  « indice n » (« sur N » quand le serveur l'a dit) : le même appel que le bouton du panneau, au même prix ; l'indice
  est dit dans sa bulle, annoncé et gardé dans la mission (le panneau d'étape le montre ensuite). Plus d'indice : il le
  dit, et le bouton disparaît.
- **Joueur immobile** 45 s hors d'un panneau et sans guide en cours (`veilleImmobile()`) : « Je te montre le chemin
  ? », une fois, jusqu'à ce qu'il bouge ou ouvre un panneau.
- **Menu** : « Le compagnon parle de lui-même » (coché par défaut, montré seulement quand il est là) ; décoché, il ne
  parle que quand on le lui demande (réponses, indices, répliques d'étape). Gardé dans `options.parleSeul` (mémoire
  version 4 ; la version 3 est relue, réglage par défaut).
- **Cadence** : les réactions dans les panneaux de mission répondent à une action du joueur : elles ne comptent pas
  la limite d'une parole spontanée toutes les 20 s (elles respectent le réglage du menu).
- **Rien côté serveur** : les XP d'une mission sont les mêmes avec ou sans compagnon (`JeuWorldTripGamificationTest`),
  la `replique` est dans la configuration publique sans aucune solution ni indice (`JeuWorldTripMissionsTest`).
- **Tests** : `compagnon.test.js` (verdicts, joueur immobile), `repliques.test.js`, `missions.test.js` (schéma et
  lecture de `replique`), `configuration.test.js` (mémoire version 4, version 3 relue).

## Lot 7, partie 1/8 : Marseille, chaîne IGN et ressources par quartier (#487)

Grande scène « Marseille vers 1880 » (#486) : le Vieux-Port d'après les données ouvertes de l'IGN, à l'échelle réelle.
Cette partie rend la chaîne de l'essai reproductible et produit ses ressources ; la scène devient jouable avec #488.

- **Chaîne** (détail : `outils/README.md`) : `outils/ign/extraire.py` (Géoplateforme → `outils/ign/vieux-port.json`,
  extrait versionné de 1,2 Mo), puis `blender -b -P outils/blender/marseille.py` (22 s) écrit, pour chacun des trois
  quartiers de `outils/ign/quartiers.json` (q1 fond du port et Noailles, q2 Panier et entrée du port, q3 rive sud), un
  modèle détaillé, un modèle allégé et un terrain binaire dans `ressources/` (modèles hors Git ; terrains dans Git depuis #794). Deux lancements donnent les
  mêmes octets (tirages au sort à graine fixe, export glTF déterministe).
- **Modèles** : détaillé = façades texturées, toits à débord, quais, barques, voiliers, marché du quai des Belges ;
  allégé = murs unis, toits sans débord, voiliers seuls, relief à 10 m (silhouettes au loin, #488). Un objet par case
  de 250 m, par quartier et par matière ; barques, voiliers, étals et leurs toiles, caisses de la criée, piles,
  réverbères, bornes, tonneaux, charrettes, poteaux des plaques de rue et halles de Noailles (#491) posés en
  **instances** d'un même maillage ; textures (pavés, rez-de-chaussée, étages) partagées.
- **Compression** `KHR_mesh_quantization` (`outils/blender/quantifier.py`) : positions en 16 bits par maillage
  (4 mm pour 250 m), normales et couleurs en 8 bits, sans wasm (la CSP interdit Draco). Le jeu importe l'extension
  de Babylon (`monde.js`).
- **Terrain binaire** par quartier (`outils/ign/terrain.py`, format en tête du fichier) : relief au décimètre (terre
  au moins à 1,2 m, mer ≤ 0,1 m) et obstacles (polygone par bâtiment et par étal des halles, boîtes des étals du quai,
  cercles des réverbères et des piliers), lu par
  `lireTerrain()` de `src/logique/terrain.js` ; `fusionnerReliefs()` assemble les reliefs des quartiers chargés.
- **Publication** : `bin/publier-ressources interactifs/worldtrip` (#485) déclare les 9 fichiers dans
  `x-navinum.ressources` (manifeste 0.12.0) ; `outils/schema.js` garde cette déclaration en réécrivant le schéma. Le
  jeu demande leurs adresses à `api.ressources.url()` (`ressource` de `creerMonde()`, `main.js`) et charge les
  terrains par le moteur (`Tools.LoadFileAsync`, pas de `fetch`).
- **Scène** : `src/scenes/marseille/plan.json` (`quartiers`, `vue` ; au catalogue depuis #488). Une scène à `quartiers` charge les
  terrains de tous ses quartiers, et leurs modèles selon la place du joueur (détaillé ou allégé, #488 partie 2) ; le personnage, Lou et les autres joueurs suivent le relief, la mer
  et les bâtiments l'arrêtent (retouches de l'essai : `deplacement.js`, `camera.js`, `monde.js`).
- **Tests** (`tests/terrain.test.js`) : relief, polygones, mer ; terrain binaire identique à la version JSON de
  l'essai (`tests/fixtures/terrain-essai.{bin,json}`, `python3 outils/ign/terrain.py --fixture`), fichier fait à la
  main, erreurs (signature, version, tronqué, sorte inconnue, octets en trop), assemblage des reliefs ; terrains réels
  s'ils ont été générés ; plan, quartiers et déclaration du manifeste cohérents.

| Ressource (hors Git) | Poids | En gzip (transfert, Caddyfile #385) |
|---|---|---|
| `modeles/marseille-q1.glb` (détaillé) | 8 267 208 octets | 2,2 Mo |
| `modeles/marseille-q2.glb` | 4 648 888 octets | |
| `modeles/marseille-q3.glb` | 2 410 240 octets | |
| `modeles/marseille-q1-allege.glb` / `q2` / `q3` | 3 005 576 / 1 574 088 / 736 960 octets | |
| `terrains/marseille-q1.bin` / `q2` / `q3` | 130 064 / 60 463 / 26 693 octets (3 084 / 1 323 / 485 obstacles) | |

## Lot 7, partie 2/8 (1/2) : Marseille jouable, scène et collisions (#488)

- **Au catalogue** : `src/scenes/marseille/` (« Le Vieux-Port », `?scene=marseille`), avec 10 emplacements autour du
  quai des Belges et du début du quai du Port, et sa sortie « Prendre le bateau » au bord du quai. Les obstacles sont
  ceux des terrains des quartiers ; le plan n'en ajoute pas. Manifeste **0.13.0** (schéma : la scène, ses
  emplacements, les nouvelles bornes).
- **Collisions en grille** (`src/logique/grille.js`) : `indexer()` range les obstacles (plus de 4 900 sur Marseille)
  dans des cases de 8 m ; à chaque pas, `libre()` (`deplacement.js`), `chemin()` (`trajet.js`) et la caméra
  (`reculLibre()`) ne testent que les obstacles des cases voisines, plus la mer (sans emprise, toujours testée). Une
  liste sans grille donne le même résultat, plus lentement (petites scènes, listes filtrées).
- **Trajets** : `chemin()` cherche dans la boîte qui englobe le départ et la cible, élargie de `DETOUR` (40 m), avec
  une file de priorité en tas ; rien trouvé, il recommence jusqu'à `GRAND_DETOUR` (360 m, #724 et #779 : un bassin ou un port à contourner), sauf si des murs l'ont arrêté de tous côtés (#731) ; sur une petite scène, la boîte couvre toute la place (comportement inchangé).
- **Lieux proches** limités à `RAYON_AUTOUR` (60 m, `proximite.js`), avec un message quand rien n'est à portée ;
  le trajet est calculé par le monde (`cheminVers()`), donc avec les bâtiments et la mer des terrains.
- **Bornes** : `LIMITES` de `voyage.js` passent à 16 PNJ et 24 objets (grande scène) ; mémoire du pire cas (3
  destinations pleines) : 3,3 Ko sur 4.
- **Tests** : `grille.test.js` (grille identique au parcours de toute la liste : obstacles, pas, caméra ; fenêtre de
  `chemin()`) ; `marseille.test.js` sur les terrains générés (sautés sinon) : du quai des Belges au fort Saint-Jean
  (1,1 km, 1,2 m → 17,8 m d'altitude) et du quai du Port aux pentes du Panier (+15 m), sans bâtiment ni mer
  traversés (revérifié sans la grille), sans saut d'altitude d'une image à l'autre ; la mer arrête au bord du quai ;
  `scenes.test.js` charge les terrains d'une grande scène (emplacements, sortie, trajets entre tous les emplacements).

## Lot 7, partie 2/8 (2/2) : quartiers chargés à la demande, quartiers fermés (#488)

- **Quartiers** (`src/logique/quartiers.js`, sans moteur) : chaque quartier du plan a son `polygone` (celui de
  `outils/ign/quartiers.json`). Le quartier du joueur et ceux à moins de `DISTANCE_DETAIL` (150 m) sont montrés en
  détail, les autres en version allégée ; un quartier déjà en détail le reste jusqu'à 200 m (`MARGE_DETAIL`), sans
  va-et-vient au bord. Au départ (quai des Belges), seuls Q1 détaillé et Q2, Q3 allégés sont chargés : 10,6 Mo au
  lieu de 15,3.
- **À la demande** (`src/scene/monde.js`, 4 fois par seconde) : `planAffichage()` dit quelle version montrer et
  laquelle charger. Une version manquante se charge en arrière-plan ; ses matières sont compilées avant d'être montrées
  et l'ancienne version reste à l'écran jusque-là (bascule sans trou ni image figée). Une version chargée reste en
  mémoire (cachée) : le passage suivant est immédiat. Un échec est réessayé au bout de 10 s.
- **Écran de chargement d'un quartier** : entré dans un quartier dont le détail n'est pas encore là (premier passage,
  téléphone lent), le personnage attend ; panneau « Chargement du quartier… » au milieu, barre et « Rive sud : 1,2 Mo
  sur 2,4 Mo » (« 1,2 Mo reçus » si le serveur ne donne pas la taille), annoncé au début et à la fin.
- **Quartiers fermés** : `ouvreApres` (plan) = nombre de missions de la destination à réussir avant d'y entrer ; sur
  Marseille, Q2 après la 1re, Q3 après la 2e. Un quartier fermé reste visible ; tout son polygone arrête le personnage
  (pas la caméra) ; une barrière d'octroi (poteaux et deux lisses, couleur `--nv-corail` du thème, à défaut
  `couleurs.barriere` du plan) barre chaque passage libre de son bord vers un endroit ouvert (`passagesVers()` :
  15 passages au départ sur Marseille). À moins de 6 m, bulle « Le Panier et l'entrée du port : s'ouvre après la
  mission « … » » avec **« Voir sur la carte »** (ouvre la carte agrandie depuis #492 : le quartier fermé et la mission
  qui l'ouvre y sont listés ; le carnet sur une scène sans carte). Une mission réussie ouvre le quartier aussitôt (obstacles et barrières recalculés). Jamais fermés : le
  quartier du départ, et tous si la destination a moins de missions que `ouvreApres` (le joueur ne reste pas bloqué ;
  ainsi `?scene=marseille`, sans mission, est entièrement ouverte), et tous si un niveau précédent est fini dans la ville (#695). À
  plusieurs, ce sont les missions de l'équipe qui comptent (#695). Un quartier absent du niveau de difficulté joué est barré lui
  aussi, avec une autre bulle (#574, « Le niveau pendant le jeu »).
- **Qualité** : crans existants (`src/logique/qualite.js`), distance d'affichage multipliée par `vue` du plan (7 sur
  Marseille et Bordeaux : 1 120 m en « haute », 385 m en « minimale » ; 3 avant #593).
- **Tests** : `tests/quartiers.test.js` (quartier du joueur, détail et marge, ouverture mission après mission, départ
  jamais fermé, personnage arrêté puis libre, bulle, passages sur une scène d'essai et sur les vrais terrains de
  Marseille, choix de la version à montrer pendant les chargements, textes en Mo).
- **Mesures** (Chrome sans GPU, rendu logiciel, ressources servies en local) : écran « Entrer » 0,44 s après
  l'ouverture de la page ; 21 à 40 i/s en téléphone (plafond 30), 5 à 9 i/s en 1440 × 900. Ces chiffres ne disent rien
  d'un vrai téléphone : le premier chargement de Q1 en 4G et les i/s sur un téléphone milieu de gamme restent à
  mesurer.

## Lot 7, partie 3/8 (1/2) : rive nord et quais de 1880 (#489)

- **Retouches de 1880** : `outils/ign/1880.json`, seule source des écarts à l'IGN d'aujourd'hui, appliqué par
  `outils/ign/retouches.py` à chaque lecture de l'extrait (`terrain.charger()`) : modèles et terrains en tiennent compte
  tous deux, jamais de retouche à la main dans Blender (format et commandes : `outils/README.md`).
- **Rive nord** (quartier du quai du Port détruit en 1943, reconstruit après la guerre) : 150 bâtiments d'aujourd'hui
  retirés ; à leur place, 905 maisons de la vieille ville tirées à graine fixe (îlots profonds de maisons dos à dos,
  quatre à six niveaux, rangs du quai un peu plus hauts, ruelles montant vers le Panier, parvis de l'hôtel de ville
  laissé vide). Gardés : l'hôtel de ville et les églises ; la Maison Diamantée et l'hôtel de Cabre seront refaits à la
  main (#490). Tracé **provisoire**, à valider par le musée.
- **Quais** : kiosques, capitaineries et ombrière d'aujourd'hui retirés (3), clubs nautiques posés sur le bassin (7),
  pontons de la plaisance (98) : en 1880 les navires s'amarrent à quai.
- **Trajets** : la marge du personnage qui marche seul et du compagnon passe de 0,1 à 0,35 m (`src/logique/trajet.js`) ; avec
  les ruelles étroites de 1880, le personnage restait coincé contre un angle de maison (marches de
  `tests/marseille.test.js`).
- **Sources** (domaine public ou licence ouverte) : « Remonter le temps » (IGN) et plans du XIXe siècle de Gallica,
  citées dans `LICENCE-GRAPHISMES.md`. Tests : `tests/retouches-1880.test.js` (règles et sources ; par Python : aucune
  maison dans l'eau, sur un bâtiment gardé ou hors de la zone, hôtel de ville et églises gardés, résultat stable).
  Ressources republiées, manifeste **0.15.0**. **Poids** : Q2 4,6 → 5,8 Mo (allégé 1,6 → 2,1 Mo), Q1 8,3 Mo
  (inchangé à 0,05 Mo près) ; au départ (Q1 détaillé, Q2 et Q3 allégés), 11,1 Mo au lieu de 10,6. Partie 2 : reste
  de la zone et noms de rues de 1880.

## Lot 7, partie 3/8 (2/2) : reste de la zone et noms de rues de 1880 (#489)

- **Derrière la Bourse** : le Centre Bourse (années 1970), sa tour et les immeubles autour du jardin des Vestiges
  sont retirés (33 bâtiments) ; à leur place, 369 maisons du vieux quartier rasé à partir de 1912, tirées à graine
  fixe entre la rue qui longe le palais de la Bourse et le cours Belsunce. Le palais de la Bourse (1860) reste. Tracé
  **provisoire**.
- **J4** : Mucem, villa Méditerranée et kiosques de l'esplanade retirés (9) ; fort Saint-Jean et église Saint-Laurent
  gardés. **Tours** : plus aucune maison de 35 m ou plus (6 tours retirées vers le Pharo et la Bourse) ; clochers et
  monuments gardés (nouvelle condition `hauteur_min` des règles `retirer`).
- **Noms de rues de 1880** : `outils/ign/voies.json` (rues nommées d'aujourd'hui, BD TOPO, `extraire.py --voies`)
  et la section `rues` de `1880.json` donnent 66 rues et quais sous leur nom de 1880 : quai de la Fraternité (quai des
  Belges en 1914), Canebière arrêtée au cours Belsunce et rue Noailles au-delà, rue de la République, Grand-Rue, rues
  du Panier… Une rue percée ou rebaptisée après 1880 d'un nom inconnu n'a pas de nom ; un morceau de rue qui passe
  sous une maison ajoutée (rive nord, derrière la Bourse) disparaît. Tous les noms sont **provisoires** (pas de réponse
  du musée). Résultat : `rues` de l'extrait retouché (`terrain.charger()`), prêt pour la mini-carte et les plaques de
  rue (#492) ; rien n'est encore affiché dans le jeu. `retouches.py --plan` dessine les rues et leurs noms.
- **Tests** : `tests/retouches-1880.test.js` (Centre Bourse et Mucem retirés, palais de la Bourse gardé, plus de tour,
  maisons dans leur zone ; noms posés sur des rues qui existent, sans doublon, aucun morceau sous une maison,
  Canebière et rue Noailles de part et d'autre du cours Belsunce).
- Ressources republiées, manifeste **0.16.0**. **Poids** : Q1 8,3 → 8,8 Mo (allégé 3,0 → 3,3 Mo), Q2 et Q3 un peu
  plus légers ; au départ (Q1 détaillé, Q2 et Q3 allégés), 11,6 Mo au lieu de 11,1.

## Lot 7, partie 4/8 (1/2) : monuments faits à la main, fort Saint-Jean et hôtel de ville (#490)

- **Monuments** : section `monuments` de `outils/ign/1880.json` (format en tête de `outils/ign/retouches.py`). Chacun
  retire les bâtiments IGN de son emprise (`retirer` : zone, `garder`), déclare ses `pieces` (emprise, hauteur) et
  ses `murs` (ligne brisée, épaisseur ; un rectangle par segment) : ils deviennent des bâtiments de l'extrait retouché,
  donc des **obstacles des terrains**, coupent les rues dessous et écartent les parcelles des tissus. `ville.py` ne
  les dessine pas en bâtiment ordinaire : il appelle le script du monument, `outils/blender/monuments/<script>.py`
  (`TEXTURES` et `construire(atelier)`, voir `monuments/formes.py`), en détaillé et en allégé (volumes seuls).
- **Fort Saint-Jean** (Q2) : remparts crénelés sur le bord du rocher, descendus jusqu'au pied de la pente, meurtrières
  ; **porte côté ville**, au-dessus du fossé (seul passage vers la cour) ; **tour du roi René** (carrée, mâchicoulis,
  créneaux, tourelle d'angle) au-dessus de la passe ; **tour du Fanal** à la pointe ouest avec sa **lanterne** (cage
  vitrée, coupole de plomb) ; une caserne à toit de tuiles. La commanderie de Saint-Jean (IGN) est gardée ; les
  bâtiments d'aujourd'hui du rocher et les piles de la passerelle du Mucem sont retirés (17).
- **Hôtel de ville** (Q2, sur le quai du Port) : rez-de-chaussée à **bossages** percé de sept arcades (porte de bois au
  milieu), étage noble en pierre de taille à pilastres, fenêtres à frontons, balcon, **blason** de Marseille (d'argent
  à la croix d'azur, cartouche et couronne dorés) au-dessus de la fenêtre du milieu, corniche, balustrade, toit de
  tuiles à quatre pans. Emprise de l'IGN, façade vers le port.
- **Textures** dessinées par les scripts (128 px pour 2 m, multipliées par la couleur des sommets) : pierre de taille,
  bossages, tuiles canal. Tracés **provisoires** (à valider par le musée).
- **Tests** : `tests/retouches-1880.test.js` (chaque monument a son script, sa zone, ses pièces ; bâtiments IGN du
  rocher retirés sauf la commanderie, hôtel de ville IGN remplacé, une pièce par emprise et un rectangle par segment de
  mur, aucun chevauchement avec un bâtiment gardé) ; `tests/marseille.test.js` (on entre dans le fort par la porte, le
  rempart arrête le personnage ; la marche du quai des Belges au fort passe toujours).
- Ressources republiées, manifeste **0.17.0**. **Poids ajouté** : fort Saint-Jean et hôtel de ville sont tous deux dans
  Q2 : 5 735 148 → 6 101 888 octets (+0,37 Mo : fort +227 756 octets avec les textures de pierre et de tuiles,
  hôtel de ville +138 984 octets avec celle des bossages, mesurés en générant le fort seul), allégé 2,09 → 2,11 Mo ;
  Q1 et Q3 inchangés. Terrain Q2 : 2 036 obstacles (72,7 ko).
- **Vu du quai des Belges** : l'hôtel de ville est masqué par les maisons du quai du Port (il est en retrait, sur son
  parvis) ; le fort, à 900 m, est voilé par la brume en « haute » (vue de 1 120 m depuis #593) et hors de vue sur téléphone (700 m).

## Lot 7, partie 4/8 (2/2) : Consigne sanitaire, chantier de la Major, Notre-Dame-de-la-Garde (#490)

- **Consigne sanitaire** (Q2, au pied du fort Saint-Jean et de l'église Saint-Laurent, face à l'entrée du port) :
  corps tourné vers le port, rez-de-chaussée en **arcades** (le parloir où les capitaines présentaient leur patente de
  santé, porte de bois au milieu), étage à fenêtres encadrées et volets, cordon, corniche, toit de tuiles ; aile
  enduite en arrière, adossée au rocher (le rez-de-chaussée est au niveau du côté du port) ; **pavillon jaune** de la
  santé sur le toit. Emprise d'après celle de l'IGN (déjà retirée avec la rive nord de 1943).
- **Chantier de la Major** (Q2, au-dessus de la Joliette) : à la place de la cathédrale d'aujourd'hui (4 bâtiments
  IGN ; la Vieille Major et le bâtiment voisin sont gardés), murs à **bandes de pierre blanche et verte** (texture
  `rayures`), fenêtres cintrées ; nef couverte de ses trois coupoles à lanternon ; façade (portail, rosace) et ses deux
  tours arrêtées à mi-hauteur, dans leurs **échafaudages** ; **tambour** de la grande coupole monté, coupole commencée
  (premières assises, cintres de bois, tour d'échafaudage) ; chœur et abside couverts ; **chantier** des tailleurs de
  pierre clos d'une palissade (hangar, piles de blocs) avec une **grue de bois** haubanée, flèche vers la coupole, bloc
  suspendu et roue à écureuil. Plan posé dans le repère de la nef (`chantier_de_la_major.py`). État du chantier en
  1880 **provisoire**.
- **Notre-Dame-de-la-Garde**, **silhouette au loin** : hors de la zone (1,2 km au sud), monument « lointain » de
  `1880.json` (`lointain` : position et sol, ni `retirer` ni `pieces`). Haut de la colline, murs de l'ancien fort,
  basilique à coupoles, clocher, socle et **Vierge dorée** (matière « or », émissive), à l'échelle réelle, couleurs
  déjà voilées par la distance. Dessinée dans son propre modèle, `ressources/modeles/marseille-lointain.glb`
  (« lointain » du plan), chargé en arrière-plan. Le jeu la **rapproche de la caméra par une homothétie de centre la
  caméra** (`src/logique/lointain.js`) : même direction, même taille apparente, mais posée à 90 % de la distance
  d'affichage, sans brume. Un décor plus proche la cache normalement. La statue **brille par éclats** (un reflet bref
  toutes les 4 s environ), seulement avec les effets (pas en qualité basse ni avec les mouvements réduits).
- **Formes partagées** ajoutées à `monuments/formes.py` : `poutre` (pièce de section carrée entre deux points : mâts,
  flèche, câbles, cintres), `calotte` (coupole, entière ou commencée), `echafaudage` (perches, lisses, planchers,
  écharpes devant un mur), texture `dessin_rayures`.
- **Tests** : `tests/retouches-1880.test.js` (cinq monuments ; un monument lointain ne touche pas l'extrait ; la
  cathédrale IGN devient le chantier, la Vieille Major reste ; la Consigne IGN n'est plus là ; aucun chevauchement) ;
  `tests/lointain.test.js` (homothétie : même direction, même taille apparente, sous la distance d'affichage ; éclat
  borné, jamais sans effets ; modèle lointain déclaré par le plan et publié).
- Ressources republiées, manifeste **0.18.0**. **Poids ajouté** (Q2 détaillé, mesuré en générant les monuments un à
  un) : Consigne sanitaire +35 364 octets ; chantier de la Major +322 972 octets (avec la texture à bandes, moins la
  cathédrale IGN retirée) ; Q2 : 6 101 888 → 6 460 224 octets. Q2 allégé : 2 114 388 → 2 101 940 octets.
  Notre-Dame-de-la-Garde : modèle à part de 39 144 octets. Q1 et Q3 : même taille, octets un peu différents (la palette
  des toits, calculée sur tous les bâtiments, perd ceux de la cathédrale retirée).

## Lot 7, partie 6/8 (1/2) : mini-carte, voyage rapide, plaques de rue (#492)

- **Plan vu du dessus** : `outils/ign/carte.py` le dessine d'après l'extrait retouché pour 1880 (sol, rues de 1880,
  bassin, bâtiments à la couleur de leur toit, monuments en pierre), 2 px par mètre, sur les `limites` de la scène :
  `ressources/images/marseille-carte.webp` (3 398 × 2 218 px, 657 648 octets, WebP), publiée avec les modèles et les
  terrains (`bin/publier-ressources`), déclarée dans `carte` du plan (`image`, rectangle couvert, `source` affichée
  sous la carte agrandie). Le même script écrit `src/scenes/marseille/plaques.json` (versionné).
- **Lieux nommés** (`lieux` du plan, 13 sur Marseille : quai de la Fraternité, bas de la Canebière, Noailles, place
  aux Huiles, hôtel de ville, montée des Accoules, le Panier, chantier de la Major, Consigne sanitaire, fort
  Saint-Jean, quai de Rive-Neuve, abbaye Saint-Victor, fort Saint-Nicolas ; positions provisoires) : un lieu est
  **découvert** quand le joueur passe à moins de 30 m (annoncé ; ceux du départ sans annonce), gardé dans le carnet
  (mémoire **version 5** : un masque de bits par destination, 13 lieux en 2 octets ; on ajoute un lieu à la fin, sans
  réordonner, 30 au plus).
- **Mini-carte** (`src/ecrans/carte.js`) : nord en haut, centrée sur le joueur (flèche corail tournée selon sa
  direction), 180 m de large ; lieux découverts (carrés or), but de l'étape de mission en cours (cercle corail),
  quartiers fermés hachurés avec un cadenas. **Écran tactile** : ronde (140 px, 112 en paysage) en bas à gauche, le
  bulle d'un quartier fermé au-dessus (à sa droite en paysage). **Souris** : en bas à gauche
  aussi (#513 ; en haut à droite avant), avec « Carte (touche M) » et « Voyage rapide ». Toucher ou cliquer la mini-carte ouvre la carte
  agrandie ; **M** aussi (lu par `key` : le M d'un clavier AZERTY compris).
- **Carte agrandie** (`<dialog>`) : le plan (glisser au doigt ou à la souris, pincer, molette, boutons + et −, flèches
  du clavier quand il a le focus ; de 120 m de large au plan entier), nom et cadenas des quartiers fermés au milieu de
  leur partie visible ; liste **« Voyage rapide »** : « tu es ici » (lieu le plus proche à moins de 30 m), lieux
  **découverts** dans un quartier ouvert avec leur distance à vol d'oiseau (un bouton chacun), lieux à découvrir « à
  pied d'abord » (sans bouton), puis une ligne par quartier fermé et la mission qui l'ouvre : **jamais de voyage vers un
  quartier fermé**. Plan à gauche et liste à droite en paysage, l'un sous l'autre en portrait. Le plan est caché aux
  lecteurs d'écran : la liste en tient lieu.
- **Voyage rapide** : le personnage est posé sur le lieu (`monde.teleporter()`, à côté selon son rang à plusieurs), Lou
  à côté de lui ; trajet vers un lieu proche et guide de Lou abandonnés ; annonce « Voyage rapide : te voici à … ». Un
  quartier dont le détail n'est pas chargé montre son écran de chargement (#488).
- **Plaques de rue** : `plaques.json` (97 carrefours où se croisent au moins deux rues de 1880 de noms différents,
  regroupés à 12 m) ; à moins de 14 m, plaques émaillées empilées au coin, à 2,4 m du sol (HTML par-dessus la scène, aux
  couleurs du thème) ; le carrefour le plus proche est annoncé (« Plaques : La Canebière, Quai de la Fraternité. »).
  Noms provisoires (ceux de #489).
- **Tests** (`tests/carte.test.js`) : conversion position ↔ plan (aller-retour exact, hors du plan), flèche, lieux
  relus et découverts, **destinations du voyage rapide** (découvertes seulement, quartiers fermés exclus même
  découverts, ouverts par la mission, « ici »), cadres de la mini-carte et de la carte agrandie (bornes, zoom autour du
  doigt, glisser), plaques proches, mémoire (masques, valeurs abîmées, version 4, autre voyage) ; Marseille : carte sur
  les limites, lieux uniques dans chaque quartier, plaques de rues de 1880, **lieux libres sur les vrais terrains**,
  image déclarée dans le manifeste. `tests/configuration.test.js` : mémoire du pire cas avec tous les lieux découverts
  (3 376 octets) ; `tests/commandes.test.js` : touche M.
- Manifeste **0.19.0**. Partie 2 : le ferry-boat.

## Lot 7, partie 6/8 (2/2) : ferry-boat (#492)

- **Plan** : `ferry` de `plan.json` = `{ nom, passeur, histoire, duree (s, 5 à 120, 30 par défaut), embarcaderes }`,
  deux embarcadères `{ id, nom, passeur: { x, z, angle }, bateau: { x, z }, arrivee: { x, z, angle } }` : le passeur
  sur le quai, le bateau à quai dans l'eau, l'endroit où l'on pose le pied en descendant. `couleurs.ferry` et
  `couleurs.tendelet` : coque et toile du bateau. Plan abîmé (un embarcadère incomplet, deux ids égaux) : pas de ferry.
- **Marseille** : de l'**hôtel de ville** (quai du Port, x = -240) à la **place aux Huiles** (x = -212), environ 240 m en ligne
  droite, **30 s**. Le quai nord est posé à l'est de l'hôtel de ville (x ≈ -356) : les deux quais restent dans le
  quartier du départ (Q1), la traversée ne demande aucune mission. Si l'un des deux quais tombe dans un quartier fermé,
  le passeur ne fait pas traverser : il donne la mission qui l'ouvre et « Voir sur la carte ».
- **Passeur** : un PNJ à chaque quai (en gilet brun, marin de 1880 depuis #493) (point d'intérêt « ferry », obstacle comme un PNJ, repère, « Autour de
  moi »), bouton **« Monter à bord · Le passeur du ferry-boat »**. Son panneau dit où va le bateau, combien de temps, son
  histoire, puis « Monter à bord ». **Retour** : le passeur d'en face ramène.
- **Traversée** (`src/logique/ferry.js`, `monde.traverser()`) : le bateau (redessiné depuis #729, tendelet à l'avant) vient au quai de départ, part et accoste **en douceur** (vitesse nulle aux deux bouts, constante
  entre deux), le personnage à l'arrière et Lou à côté ; la caméra reste celle du joueur (il peut la tourner). Bandeau
  « Vers … · 26 s » et bouton **« Passer »** (44 px, focus dessus au départ ; accéléré depuis #676) ; **E ou Entrée**
  passent aussi. Pendant la traversée : pas de marche, ni carte agrandie ni voyage rapide. À l'arrivée, le personnage
  est posé sur le quai d'en face, annonce « Tu descends du ferry-boat : Place aux Huiles. ».
- **Mouvements réduits** (`prefers-reduced-motion` ou le menu) : pas de traversée animée, on descend tout de suite en
  face (aucun mouvement de caméra imposé).
- **Tests** (`tests/ferry.test.js`) : plan relu (défauts, bornes, plan abîmé), passeurs (points, verbe, obstacles,
  portée), passeurs ajoutés aux seules destinations avec ferry, **traversée refusée si un quai est dans un quartier
  fermé** (mission donnée), mouvement du bateau (continu, croissant, départ et accostage en douceur, arrivée au bout de
  la durée, retour), places à bord ; Marseille : quais dans le quartier du départ, **passeurs et arrivées libres et coque
  dans l'eau tout le long de la traversée, sur les vrais terrains**.
- Manifeste **0.20.0**. Le bateau n'est pas montré aux autres joueurs : ils voient le personnage glisser sur l'eau.

## Lot 7, partie 7/8 (1/2) : missions de Marseille vers 1880 (#493)

- **Jeu de données** (`data/jeux/worldtrip`, parcours `marseille-1880`) : la destination `marseille`, 7 PNJ en
  costumes de 1880, 6 objets et 2 missions au niveau 2 (les deux du niveau 1 : #573), uniquement avec les étapes existantes jugées par le serveur (socle : rien).

| Mission | PNJ (emplacement) | Étapes |
|---|---|---|
| La patente de santé | Monsieur Lazare, officier de santé (`consigne-sanitaire`) | dialogue (peste de 1720) ; quiz : libre pratique ou quarantaine ; collecte du registre |
| Une adresse dans le Panier | Titin, portefaix (`montee-des-accoules`) | dialogue ; collecte du cordage au coin de la rue du Panier et de la rue des Muettes (plaques de rue) ; quiz (Canebière et chanvre) |

- Autres PNJ : **Rosa**, poissonnière des halles Delacroix ; **Fanny**, marchande de la halle des Capucins ;
  **Baptistin**, cordier en bas de la Canebière (ses répliques donnent les réponses des quiz). Chaque collecte a une
  seule réaction (`reaction`) pour tous les mauvais objets.
- **Quartiers** : tous ouverts dès l'arrivée au niveau 2 (#697) ; `ouvreApres` (#488) ne sert qu'au premier niveau d'une ville.
- **Réglages du jeu** : 4 missions par destination (`BORNES_MISSIONS` ; 8 depuis #573, tous niveaux compris) ; 10 emplacements de plus sur la scène
  (embarcadères, halles de Noailles, Consigne, Panier), chacun à moins de 2 min à pied d'un lieu de la mini-carte ou
  d'une arrivée du ferry-boat, jamais sur l'un d'eux (`tests/scenes.test.js`) ; costumes de 1880 et formes `registre`,
  `poissons`, `cordage` (tableaux plus haut).
- **Correctif** : sur une grande scène, PNJ, objets et repères sont posés sur le relief (`altitudeRepere()`) ; ils
  étaient à y = 0, enterrés partout où le sol est plus haut que le quai (Noailles, Panier).
- **Provisoire** : textes historiques (anecdotes de #486) à relire par le musée ; le poisson se vend aux halles
  Delacroix en attendant sa réponse (question 1 de #486), le quai a les marchandises du port.
- **Tests** : `tests/Functional/JeuWorldTripMarseilleMissionsTest.php` (un scénario par mission joué contre le serveur,
  voyage cohérent avec la scène, aucun secret public, jeu de données valide) ; `tests/marseille.test.js` (relief) ;
  `tests/scenes.test.js` (costumes, emplacements). Manifeste **0.21.0**.

## Lot 7, partie 7/8 (2/2) : carnet des monuments, Marseille voyage par défaut (#493)

- **Pages de monuments** : `monuments` du plan de la scène, `[{ id, lieu, nom, court?, texte, saviez }]` (`court`, #852 : nom pour la ligne « À faire »), chacun lié à un lieu
  nommé (`lieux`, #492). Un monument est **découvert avec son lieu** (à moins de 30 m) : rien de plus n'est gardé en
  mémoire (version 5 inchangée). Un monument sans nom, sans texte, en double ou sur un lieu inconnu est ignoré
  (`src/logique/monuments.js`).
- **Marseille** : huit pages : fort Saint-Jean et tour du Fanal, fort Saint-Nicolas, Consigne sanitaire, hôtel de
  ville, chantier de la Major, halles de Noailles, abbaye Saint-Victor et Four des navettes, et Notre-Dame-de-la-Garde,
  silhouette au loin, découverte **du quai de Rive-Neuve**. Textes **provisoires** (anecdotes de #486), à relire par le
  musée.
- **Carnet** : onglet **« Monuments n/N »** (après « Objets » et « Missions »), une page à la fois (maquette, écran 5) :
  « ‹ » et « › » (44 px, en haut, toujours visibles) et le compteur « 3/8 », puis le lieu et « découvert », le nom, le
  texte, l'encart **« Le savais-tu ? »**, « Encore 5 monuments pour la médaille « Marseille 1880 » » et **« Voir sur
  la carte »** (ferme le carnet, ouvre la carte agrandie centrée sur le monument ; seulement dans la destination jouée).
  Page à découvrir : son nom, quoi faire et où aller (avec la carte, #685), sans le texte. L'onglet s'ouvre sur la première page
  pas encore lue, sinon découverte. Un encart absent (pas de « Le savais-tu ? », pas de
  « Voir sur la carte ») n'est simplement pas affiché (#543 : `tests/carnet-null.test.js`).
  Pas d'image « Vue du jeu » pour l'instant (la maquette en montre une).
- **Annonce** : « Lieu découvert : Consigne sanitaire. … Nouvelle page dans le carnet : La Consigne sanitaire
  (monuments : 3 sur 8). » À l'écran : la carte d'avis de #685.
- **Médaille** : quand la dernière page de la ville entre dans le carnet (du voyage, avant #557), le jeu envoie **`monuments.decouverts`**,
  nommé par `evenementMonuments` du plan (un par ville, voir « Bordeaux, les missions »),
  `{ scene, decouverts, total }` (une fois, au moment où le compte est complet ; avec `difficulte` depuis #573, une médaille
  par niveau : voir « Niveaux de difficulté, partie 2/2 ») ; la règle du manifeste donne la médaille
  unique **« Marseille 1880 »**, sans XP, annoncée si Navinum la rend. Événement déclaré par le jeu, non contrôlé par
  le serveur : depuis #477 les règles ne lisent que les valeurs contrôlées, donc la règle est **fixe**, sans condition
  sur `scene`, `decouverts` ni `total` (décision du porteur, 18/12, manifeste 0.23.1) ; c'est le jeu qui n'envoie
  l'événement qu'au compte complet.
- **Voyage par défaut** (`VOYAGE_PAR_DEFAUT` de `outils/schema.js`, d'où vient le `configSchema`) :
  Marseille vers 1880, ses 7 PNJ et 6 objets comme dans le jeu de données, **sans les missions** (leurs solutions sont
  secrètes et le manifeste est public) : tous les quartiers sont donc ouverts. Une nouvelle destination propose
  Marseille d'abord. Le voyage du lot 1 reste `VOYAGE_DU_MARCHE` (tests). Une configuration sans destination valable
  ouvre toujours le marché, vide (`SCENE_PAR_DEFAUT`) : un secours léger, dont le modèle est dans Git. Jeu de données : « Marseille vers 1880 » est
  le premier parcours (`ordre: 1`), le marché et le village côtier restent au catalogue.
- **Tests** : `tests/monuments.test.js` (monuments relus, pages du voyage, événement envoyé une seule fois, texte de la
  médaille, huit pages de Marseille sur des lieux distincts, règle du manifeste, voyage par défaut) ;
  `JeuWorldTripGamificationTest` (la médaille avec tous les monuments, une seule fois, rien pour un compte incomplet
  ou une autre scène). Manifeste **0.22.0**.

## Lot 7, partie 8/8 : vie de la ville (#494)

- **Section `vie` du plan** (`src/logique/vie.js`, sans Babylon.js, testé ; affichage dans `src/scene/vie.js`) :
  `trajets` des passants (polylignes `[[x, z], …]`), `vapeurs` amarrés `{ x, z, angle, hauteur?, echoue? }` (#723 : posé sur la vase), cercles des `mouettes`
  `{ x, z, rayon, hauteur }` ; teintes dans `couleurs` (`vapeur`, `superstructure`, `cheminee`, `fumee`, `mouette`,
  `pavillon`). Une scène sans `vie` (marché, village) n'a rien de tout cela. Tout est fonction du temps : rien n'est
  mémorisé d'une image à l'autre, ni envoyé aux autres joueurs (chacun voit sa propre foule).
- **Marseille** : 5 trajets sur les quais (quai des Belges, quai du Port jusqu'à l'embarcadère du ferry-boat, Rive-Neuve,
  place aux Huiles) et la Canebière, **libres d'obstacles** (vérifié sur les vrais terrains) ; deux vapeurs de 1880 dans
  le bassin (coque noire, rouf, cheminée rouge à bande noire, deux mâts, pavillon) ; trois cercles de mouettes.
- **Passants** : aller-retour sur leur trajet, plus lents que le joueur (1 à 1,4 m/s), en costumes de 1880 (portefaix,
  poissonnière, officier, cordier, marchande). Une **silhouette** par costume : copie du personnage dont les pièces
  sont fusionnées en un maillage caché, son squelette joue la marche à la vitesse de ses passants (pas de pied qui
  glisse) ; chaque passant en est une **instance** (un maillage par passant). Ils ne parlent pas ; le joueur les contourne
  depuis #784 (plus bas, « Contourner les passants et les attelages »).
- **Nombre selon le cran de qualité** (`FOULE`) : passants 32 / 20 / 12 / 6 et mouettes 10 / 6 / 4 / 0 en « haute »,
  « moyenne », « basse », « minimale ». Une baisse de cran retire des passants sans déplacer les autres.
- **Décor vivant** : barques et voiliers des modèles des quartiers (nœuds `q<n>-barque-…`, `q<n>-voilier-…` de
  `outils/blender/ville.py`, y compris ceux d'un quartier chargé plus tard) **tanguent** (roulis, tangage,
  pilonnement, déphasés par bateau ; les grands voiliers moins) à moins de 110 m de la caméra, figés droits au-delà ;
  une flamme claque au vent en haut du grand mât de chaque voilier et à l'arrière des vapeurs ; les **mouettes**
  planent en rond ; la **fumée** des vapeurs (7 bouffées cubiques par cheminée) monte, grossit, dérive sous le vent et se
  dissout ; l'**eau qui scintille** reste l'effet des crans « haute » et « moyenne » (#373).
- **Mouvements réduits** (`prefers-reduced-motion` ou réglage du menu) : passants **immobiles** à leur place, au
  repos ; bateaux droits et pavillons arrêtés ; pas de mouettes ; panache de fumée figé.
- **Mesures** (Chrome sans écran, processeur graphique du poste, ressources servies en local, `?scene=marseille`
  au départ ; `?sansvie` coupe la vie de la ville pour comparer) :

  | | Sans la vie de la ville | Avec |
  |---|---|---|
  | Ordinateur 1280 × 800, « haute » | 60 i/s (≈ 405 sans synchronisation verticale), 1,5 ms de processeur par image | 60 i/s (≈ 290), 2,5 ms |
  | Téléphone émulé 812 × 375, processeur ralenti 4 fois, « basse » | 30 i/s (le plafond), 6,1 ms | 30 i/s (le plafond), 8,2 ms |

  Le surcoût vient surtout des cinq squelettes animés et des instances (une par passant après fusion des pièces : avec
  une instance par pièce, 3 ms sur ordinateur). Le moteur `vendor-babylon` du build ne change pas (`src/scene/vie.js` reçoit
  ses classes de `monde.js`). Non mesuré : un vrai téléphone.
- **Tests** : `tests/vie.test.js` (nombre de passants et de mouettes selon le cran, mouvements réduits : foule
  immobile, bateaux et pavillons arrêtés, fumée figée ; aller-retour sur un trajet et cap ; houle bornée ; vol en rond ;
  bouffée ; lecture sûre de `vie` ; Marseille : trajets libres d'obstacles et vapeurs dans l'eau sur les vrais
  terrains). Manifeste **0.23.0**. Socle : rien.

## Lot 7, partie 5/8 (1/2) : le quai des Belges et le mobilier de rue (#491)

- **Choix provisoire** (en attendant la réponse du musée, #486, question 1 ; le même que le jeu de données) : le
  poisson se vend aux halles Delacroix (partie 2/2) ; le quai a la **criée** au retour des pêcheurs (caisses posées au
  sol près de l'eau) et les **marchandises du port**.
- **Le quai** (`marche()` de `outils/blender/marseille.py`), du bord de l'eau vers les façades : bornes d'amarrage
  (1 m), réverbères (2,2 m), criée (4,6 m : caisses de poissons et paniers de coquillages par petits groupes), deux
  rangées d'étals face à face (8 et 13 m, allée de 3 m au milieu, la rangée côté terre tournée vers l'eau), piles de
  marchandises débarquées (18 m : sacs de blé ou de café, tonneaux couchés, caisses d'oranges, balles de coton),
  tonneaux debout dans l'allée, trois charrettes à bras chargées. Étals : oranges, citrons, épices, café, huile
  (jarres), savon (pains verts et blancs), coquillages ; une toile rayée (cinq teintes) posée à part, pour qu'une
  marchandise ne soit qu'un seul maillage quelle que soit sa toile. **Trois traverses** restent libres d'un bord à
  l'autre (dont la sortie « Prendre le bateau ») et rien n'est posé à moins de 1,5 m d'un point du plan (emplacements,
  lieux du voyage rapide, départ, sortie, quais du ferry-boat : le script lit `plan.json`).
- **Poissons en relief** (`Pieces.poisson`) : couchés sur le flanc, deux sections en losange, queue en V, dos sombre,
  ventre clair, œil ; rangés en travers des caisses, sur deux couches. **Pavés plus doux** : teintes voisines, joints
  fins et clairs, arêtes adoucies.
- **Mobilier de rue** : candélabres de fonte (socle mouluré, lanterne à quatre vitres), bornes d'amarrage en
  champignon, tonneaux cerclés, charrettes à roues à rayons ; **poteaux des plaques de rue** : un poteau de fonte à
  chaque carrefour de `plaques.json` (#492 : les plaques et leurs noms restent affichées par le jeu, à 2,4 m), sauf
  dans l'eau et au carrefour d'un lieu du voyage rapide (94 poteaux sur 97 carrefours).
- **Obstacles** : étals, groupes de caisses de la criée, piles, tonneaux, charrettes (emprise tournée, brancards
  compris), réverbères, bornes et poteaux sont écrits par le script dans `outils/ign/marche.json` (versionné), lu par
  `outils/ign/terrain.py` pour les terrains. Le trajet des passants de la Canebière contourne le poteau du carrefour de
  la rue Paradis (un point de plus dans `vie` du plan).
- **Poids** : Q1 détaillé 8,80 → 8,87 Mo, Q2 6,46 → 6,47 Mo (poteaux) ; allégés inchangés.
- **Tests** : `tests/quai.test.js` (obstacles notés, poteaux sous les plaques, points du plan et trajets des passants
  libres ; sur les vrais terrains : aucune poche fermée sur le quai, tout rejoint la sortie, et l'allée des étals, les
  traverses et les emplacements du marché se parcourent à pied). Manifeste **0.24.0**. Socle : rien.

## Lot 7, partie 5/8 (2/2) : les halles de Noailles (#491)

- **Halle des Capucins** (1837 : fruits, légumes, épices) sur la place au bout de la rue du Marché-des-Capucins
  (20 × 12 m) et **halles Delacroix** (marché aux poissons couvert) entre le cours Saint-Louis et la rue des Récolettes
  (17 × 13 m, de biais comme l'îlot), dessinées par `halles()` de `outils/blender/marseille.py` (`HALLES` : centre,
  angle, taille, sorte de piliers, étals). Halles **ouvertes sur les côtés** : on y entre entre les piliers.
  Capucins : piliers de pierre à base et chapiteau, arcs, entablement et corniche, toit de tuiles ; Delacroix :
  colonnes de fonte à chapiteau évasé, poutres et fermes de fer, toit de zinc ; les deux avec un **lanterneau** à
  claire-voie le long du faîtage. Allégé : piliers et toit seulement.
- **Étals** : une rangée de chaque côté de l'allée centrale (3 m), tournée vers elle ; Capucins : légumes (choux,
  tomates, oignons, aubergines, artichauts, carottes), fruits (pommes, poires, raisin, figues, oranges), épices,
  oranges, citrons ; Delacroix : poissons sur lit de glace et coquillages. Réverbères et tonneaux autour.
- **Retouche de 1880** : le bâtiment bas d'aujourd'hui à l'emplacement des halles Delacroix est retiré (règle
  `halles-delacroix` de `outils/ign/1880.json`) ; la mini-carte est redessinée (`outils/ign/carte.py`).
- **Emplacements du plan déplacés sous les halles** (#493 les avait mis au coin des rues voisines) :
  `halle-des-capucins` et `halles-delacroix` dans l'allée centrale, `etal-des-capucins` et `etal-delacroix` face à un
  étal.
- **Obstacles** (`outils/ign/marche.json`, noms `halle-<id>-…`) : piliers (cercles), étals (**polygones** tournés :
  l'enveloppe d'une boîte boucherait les allées de la halle de biais), réverbères, tonneaux.
- **Poids** : Q1 détaillé 8,87 → 9,29 Mo (étal de poissons, légumes, fruits, deux halles), allégé 3,26 → 3,30 Mo.
- **Tests** : `tests/halles.test.js` (piliers et étals notés, étals dans la halle, emplacements dans les allées et
  libres, devant un étal ; sur les vrais terrains : aucun bâtiment sous les piliers, aucune poche fermée sous la
  halle, et l'on va à pied du lieu « Noailles » à chaque halle, devant un étal et d'une halle à l'autre).
  Manifeste **0.25.0**. Socle : rien.

## Lot 7 : halles sur la carte, nord du quai des Belges marchable (#512)

- **Halles sur la mini-carte et la carte agrandie** : `outils/ign/carte.py` dessine la halle des Capucins et les halles
  Delacroix (rectangle du toit, à sa couleur : tuiles, zinc). Leurs données (`HALLES`, repère de la halle) quittent
  `outils/blender/marseille.py` pour `outils/ign/halles.py` (Python seul), lu par le script Blender et par la carte :
  modèles des halles et `marche.json` inchangés à l'octet.
- **Nord du quai des Belges** : deux points de la grille du relief d'aujourd'hui (x -10, z -41 et z -71) sont sous le
  niveau de la mer, loin du bassin ; la terre y était prise pour de l'eau (mur invisible d'environ 44 m² au milieu
  du quai, et un creux d'eau dans le modèle). Nouvelle sorte de retouche de 1880, `relief` (`outils/ign/1880.json`,
  règle `quai-des-belges-a-niveau`) : les points du relief d'une zone, **hors du bassin**, sont relevés à `sol_min`
  (1,2 m, le sol du quai) ; modèle et terrain en tiennent compte tous deux. Seul le quartier Q1 change.
- **Tests** : `tests/quai.test.js` (sur les vrais terrains : le nord du quai est marchable, le bassin voisin reste de
  l'eau), `tests/carte.test.js` (plan dessiné par `carte.py` : pixel du centre de chaque halle à la couleur de son
  toit ; Python et Pillow), `tests/retouches-1880.test.js` (règles `relief` déclarées comme les autres).
  Manifeste **0.25.1**. Socle : rien.

## Lot 7 : on ne marche plus dans l'eau au bord des quais (#514)

- **Constat** : au bord du Vieux-Port, le joueur, Lou et les passants entraient dans l'eau. Le relief du terrain est
  une grille au pas de 10 m : entre un point de la terre (≥ 1,2 m) et un point de la mer (≤ 0,1 m), l'interpolation
  ne passe sous `NIVEAU_MER` (0,4 m) que plusieurs mètres au large du mur du quai dessiné par le modèle.
- **Bord des quais** : `obstacles_quais()` de `outils/ign/terrain.py` écrit, pour chaque côté du bassin portuaire
  bordé d'un mur (mêmes côtés que `quais()` du script Blender : pas à l'entrée du port), une bande fine (polygone de
  0,15 m sur le quai à 1 m sur l'eau, noms `quai-<n>`). Le personnage (cercle de 0,35 m) s'arrête à un demi-mètre
  environ du bord ; Lou (`compagnon.js`) et les trajets calculés (`chemin()` de `trajet.js`) ont les mêmes obstacles.
  La mer du relief reste un obstacle au large (entrée du port). Le ferry-boat ne change pas : on monte et on descend
  par le point d'action du passeur.
- **Plan** (`src/scenes/marseille/plan.json`) : trajets des passants `quai-du-port` et `rive-neuve` redessinés à
  terre (un point de Rive-Neuve était dans le bassin, un segment du quai du Port rasait l'eau) ; passeur de l'hôtel
  de ville reculé de 0,5 m.
- **Tests** : `tests/bord-quai.test.js` (sur l'extrait versionné : un pas vers l'eau depuis le bord du quai est
  refusé ; sur les vrais terrains : on fonce vers l'eau depuis chaque côté du quai et l'on s'arrête au bord, un trajet
  de PNJ entre deux points du quai ne passe jamais par l'eau, Lou réapparaît à terre ; trajets des passants et points
  du plan hors du bassin). `tests/quai.test.js` : les cases du bassin ne comptent plus comme des poches du quai.
  Terrains et extrait de l'essai régénérés (`python3 outils/ign/terrain.py`, `--fixture`), terrains republiés.
  Manifeste **0.26.0**. Socle : rien.

## Correctif : courir au clavier et au doigt (#515)

Retour de recette du 18/12 : « impossible de courir », ni à l'ordinateur ni au téléphone. Mesuré dans Chrome sans tête
(`?debug`, `window.worldtrip.personnage`) :

- **Ordinateur : le personnage courait toujours**, Maj ne changeait rien. `course()` valait « Maj enfoncée **ou**
  intensité ≥ `SEUIL_COURSE_JOYSTICK` (0,95) », or les commandes communes rendent une intensité de 1 au clavier : la
  simple flèche dépassait le seuil du joystick (4,6 m/s et animation `course` sans Maj).
- **Téléphone : on ne courait qu'en sortant le doigt du joystick**. La librairie arrête le bouton à 0,6 du rayon
  (intensité 0,69) et ne donne l'intensité 0,95 qu'à 0,77 du rayon : bouton bloqué au bord, le joueur se croyait à fond
  et marchait à 1,5 m/s.

Correctif (jeu seul, socle : rien) : `allureDemandee()` (`src/logique/commandes.js`) décide de la course. Au clavier,
seulement avec Maj ; au joystick (doigt posé suivi par `pointerdown` sur l'élément du joystick, passé à
`ecouterCommandes`), course à pleine vitesse au-delà de `SEUIL_COURSE_JOYSTICK` = **0,6** (bouton presque à son arrêt),
et en deçà marche dont l'intensité est ramenée sur 0 à 1 (pleine marche juste avant de courir). Marche 2,2 m/s,
course 4,6 m/s avec l'animation `course` : l'écart se voit. Pas de bouton « Courir » au toucher (le joystick suffit).
Tests : `tests/commandes.test.js` (`allureDemandee`) et `tests/commandes-page.test.js` (`ecouterCommandes` avec de
faux événements : flèche seule = marche, Maj = course, bouton à son arrêt = course, perte du focus). Manifeste
**0.25.2**.

## Correctif : le ferry-boat traverse un autre bateau (#516)

Retour de recette du 18/12 : à bord du ferry-boat, on passe à travers un autre bateau. Cause : les bateaux du décor sont
tirés au sort par `bateaux()` de `outils/blender/ville.py` (barques à 5 m des quais, neuf trois-mâts au milieu du
bassin), sans connaître la route du ferry (#492, posée après coup dans `plan.json`). Relevé dans les modèles publiés :
un trois-mâts de 34 m en travers de la route au milieu du bassin (vers x = -236, z = 46), deux barques sous le ferry à
quai côté hôtel de ville et deux autres contre lui place aux Huiles. Les deux vapeurs de la vie de la ville (#494) et
les passants (sur les quais) ne la croisent pas.

Correctif (jeu seul, socle : rien) : le script laisse vide toute place de bateau dont la coque touche le **couloir du
ferry** (coque de 13,4 × 4 m de `construireBateau()` balayée d'un embarcadère à l'autre, à quai aux deux bouts compris,
élargie de 2 m de chaque côté). Les tirages au sort sont inchangés : seuls ces cinq bateaux disparaissent (1 239 → 1 235
barques, 9 → 8 voiliers). Option retenue, la plus simple : route et embarcadères inchangés (pas de détour ni d'attente),
rien ne bouge sur l'eau ; `prefers-reduced-motion` n'est pas concerné. Le script écrit aussi les emprises des bateaux
posés dans `outils/ign/bateaux.json` (versionné, `[x, z, cap, longueur, largeur]`).
Tests (`tests/ferry.test.js`, sans les ressources générées) : la coque du ferry, élargie, ne touche à aucun instant de
la traversée, dans les deux sens et à quai, ni une barque ni un voilier du relevé ni un vapeur de `vie` (échoue sans le
correctif sur les cinq bateaux ci-dessus) ; la géométrie voit bien un bateau en travers ou sous le ferry à quai.
Modèles régénérés et republiés (Q1, et Q2 et Q3 dont seuls les noms des instances suivantes changent ; terrains
inchangés). Manifeste **0.25.3**.

## Jouabilité : zoom facile à la souris, au pavé tactile et au toucher (#517)

- **Amplitude** : recul de 2 à **30 m** (avant : 9 m). Depuis #810, l'angle du joueur est gardé jusqu'à 55 % du
  recul maximal (`PART_DESSUS`) ; la caméra **monte** ensuite vers la vue de dessus (0,9 rad, `TANGAGE_ENSEMBLE`, si ce maximum est de 30 m) (`tangageVue()`, `src/logique/camera.js`). Un joueur qui regarde déjà de
  plus haut n'est pas rabaissé. Le recul reste raccourci par les obstacles (`reculLibre()`).
- **Lissage** : le recul voulu par le joueur (`distance` de la caméra) est rejoint en douceur à l'affichage
  (`lisserZoom()`, ~0,3 s, sans dépasser), si bien que les crans d'une molette ou les à-coups d'un pincement donnent
  un zoom fluide. **Mouvements réduits** : aucun lissage, le recul change aussitôt.
- **Souris** : un cran de molette (100 px) recule ou avance d'environ 22 % ; lignes (Firefox) et pages converties ; un
  événement ne fait jamais plus de 50 %.
- **Pavé tactile** : le pincement arrive en `wheel` avec `ctrlKey` et de petits `deltaY` : gain cinq fois plus fort,
  et la page ne zoome plus. Le défilement à deux doigts (sans `ctrlKey`) zoome aussi, à petits pas.
- **Toucher** : gestes sur la scène suivis par `gestesScene()` (`src/logique/commandes.js`, sans DOM) : un doigt
  tourne, deux pincent, un troisième est ignoré ; quand un doigt se lève, l'autre reprend la rotation sans saut. Le
  joystick est hors de la scène : **on pince en tenant le joystick**. `lostpointercapture` libère aussi un doigt.
- **Boutons + / −** (à la souris seulement depuis #765 ; 44 px, à droite à mi-hauteur, style des boutons du HUD, `aria-keyshortcuts`) et **touches + et −**
  (`=` et `_` en QWERTY, pavé numérique ; tenues, elles répètent) : un pas de 30 % (`PAS_TOUCHE`). Ctrl/Cmd + et −
  restent le zoom du navigateur.
- Aides à jour : écran de chargement, menu et rappel des touches.
- **Tests** : `tests/commandes.test.js` (molette, `ctrlKey` + `wheel`, touches selon la disposition, gestes avec le
  joystick tenu, second doigt reposé sans saut), `tests/camera.test.js` (bornes, montée progressive, lissage convergent
  et monotone, mouvements réduits, pas réversibles, recul raccourci en vue d'ensemble). Manifeste **0.27.0**.
  Socle : rien.

## Murs et caméra : on ne passe plus derrière un mur, plus de sauts de zoom (#518)

- **Cause** : la caméra ne connaissait des bâtiments (polygones des terrains) que leur **boîte englobante**, et une
  boîte qui contient déjà le point visé était ignorée. Dans une rue de biais, le point visé est souvent dans la boîte
  d'un immeuble sans être dans l'immeuble : la caméra traversait alors sa façade (on voyait « derrière le mur »), et le
  recul sautait chaque fois que le personnage entrait dans une de ces boîtes ou en sortait.
- **Caméra** (`src/logique/camera.js`) : `distanceObstacle()` teste la **forme exacte** (prisme d'un polygone
  `distancePrisme()`, cylindre d'un cercle `distanceCylindre()`, boîte ; rejet rapide par la boîte englobante) ;
  `reculLibre()` lance **cinq rayons** (le central et quatre vers les bords d'un carré de 0,3 m autour de la caméra,
  `RAYON_FAISCEAU`) : le bord de l'image ne traverse plus un mur que le rayon central évite, et le plan proche
  (0,1 m) reste dans la marge.
- **Recul sans aller-retour** (`suivreRecul()`, remplace `lisserRecul()`) : un mur raccourcit le recul d'un coup (jamais
  de mur entre la caméra et le personnage), mais il ne revient qu'après **0,5 s** sans nouveau raccourcissement
  (`DELAI_RETOUR`), puis en douceur (aussitôt en mouvements réduits) : le long d'une façade irrégulière ou à un coin, le
  recul reste stable. Sans mur, il suit le zoom du joueur sans délai.
- **Montée contre un mur** (`monteeVoulue()`, `lisserMontee()`) : si un mur laisse trop peu de recul
  (`reculSuffisant()`), la caméra monte par pas (jusqu'à `TANGAGE_MONTEE`) au premier tangage qui dégage la vue, en ~0,4 s ;
  le recul est toujours recalculé pour le tangage affiché.
- **Montée dans une pente** (`monteePente()`, #665) : en descendant un escalier, le sol remonte derrière le personnage ; la
  caméra monte de ce qu'il faut pour rester à 1 m au-dessus de lui (`GARDE_SOL`), même rapprochée par un mur (#678), avec le même lissage.
- **Personnage** (`src/logique/deplacement.js`) : à chaque petit pas bloqué, `avancer()` garde, parmi le pas tourné de
  22,5°, 45° ou 67,5° (raccourci d'autant) et ses parts en x et en z, le pas libre qui avance le plus : on **longe un
  mur de biais** au lieu de s'y arrêter (avant, pousser à 30° contre une façade de biais bloquait net), et l'on
  s'arrête dans un coin rentrant. `degager()` pose une arrivée **dans un obstacle** (voyage rapide, ferry-boat, départ,
  rang à plusieurs : `departDuRang()`) sur le point libre le plus proche (jusqu'à 12 m) : on n'y reste plus coincé.
- **Coût** : sur Marseille, 0,001 à 0,12 ms par image (recul maximal de 30 m, quartier dense) pour la caméra.
- **Emprises** : les bâtiments sont déjà des polygones fidèles aux modèles (même emprise IGN, `outils/ign/terrain.py`),
  les étals des halles des polygones tournés (#491) ; aucun obstacle n'a été ajouté.
- **Tests** : `tests/murs.test.js` (point visé dans la boîte d'un immeuble de biais, prisme exact, faisceau contre un
  mur que le rayon central évite, recul stable le long d'une façade irrégulière puis retour après le délai, montée
  contre un muret, glissement le long d'un mur de biais, coin rentrant, pas de temps long contre un mur mince, arrivée
  dans un obstacle ; sur les vrais terrains : parcours à pied et en courant depuis le quai, la Canebière, Noailles et
  les halles, jamais dans un obstacle et jamais de bâtiment entre la caméra et le personnage). Manifeste **0.28.0**.
  Socle : rien.

## Affichage en jeu façon arcade, partie 1/2 : disposition (#513)

Maquette validée par le porteur, variante B. Le bloc d'en-tête (titre, compteur, mission, équipe) devient des éléments
indépendants, placés par la grille `.wt-hud` de `styles.css` selon le format :

- **Titre de la destination** : en grand au milieu à l'arrivée seulement (`arrivee()`, 4 s, `DUREE_TITRE`), puis caché
  à l'œil (il reste le `h1` lu par les lecteurs d'écran) ; rappelé en tête du **Menu** (« Tu es à : … »). Un nom
  long tient sur deux lignes au plus, puis « … » ; la carte laisse libres la colonne des boutons et les boutons de zoom.
  Fondu coupé en mouvements réduits.
- **Compteurs** : dans le bouton du carnet (#780) ; ils étaient dans une capsule à part, avec les XP.
- **Mission en cours** sur une ligne dépliable (voir « Missions »).
- **Pastilles de l'équipe** (voyage à plusieurs), sous les boutons (sous la mission en portrait).
- **Boutons du jeu** (« Lou », « Carnet », « Sons du jeu », « Menu ») : icône + libellé sur ordinateur, **icône
  seule sur téléphone** (44 px ; le libellé reste le nom accessible et l'infobulle). Icônes : `src/affichage/icones.js`.
- **Formats** (#704, voir « En-tête commun ») : téléphone en portrait, ligne « À faire » sous l'en-tête, boutons en colonne à
  droite ; téléphone en paysage, « À faire » à gauche, à droite les boutons, puis l'équipe (#766) ; les
  boutons de zoom au bord droit, au-dessus du joystick ; ordinateur,
  mission et boutons libellés en haut, **mini-carte en bas à gauche** comme sur téléphone (le
  rappel des touches passe à sa droite).
- Rien de propre à Marseille : le titre vient de la configuration du voyage, les compteurs du voyage joué.
- Tests : `tests/interactions.test.js` (`objetsDe()`), `tests/missions.test.js` (`xpDuVoyage()`). Manifeste 0.29.0.
  **Socle : rien.**

## Affichage en jeu façon arcade, partie 2/2 : finitions (#513)

- **Progression du voyage** au bord bas de l'écran : un segment par mission du voyage, dans l'ordre des destinations
  (réussie : turquoise ; en cours : or, rempli selon les étapes réussies ; à faire : sombre), et une étiquette au milieu,
  au-dessus : « 1/4 » sur téléphone, « 1/4 missions · voyage 41 % » sur ordinateur. Le pourcentage compte les missions
  réussies et les étapes réussies de la mission en cours (`progressionDuVoyage()`, `src/logique/missions.js`). Cachée
  pour un voyage sans mission. Lue comme une image (« Progression du voyage : 1 mission réussie sur 4, 41 % »). Étiquette
  absente sous 380 px de large (#780 : le carnet compte les missions).
- **Compteur qui augmente** : il grandit pendant 0,6 s (`--wt-duree-gain`, #780) ; en mouvements réduits, il est seulement doré. Le gain est lu par
  les lecteurs d'écran dans une zone polie à part (« +1 objet : 3 sur 6 »), qui ne coupe pas les annonces du jeu. Rien au premier
  affichage d'une destination, ni pour une baisse (`gainsDuScore()`, `src/logique/score.js`).
- **Bouton « Touches »** (ordinateur), à droite de la mini-carte : le rappel des touches se replie dedans
  (`aria-expanded`) et se déplie au-dessus. Déplié au **premier lancement** seulement : `options.touchesVues` est gardé
  dans la mémoire du joueur (sans changer de version ; absent : faux). Caché sur écran tactile, comme avant.
- **Titre long** : vérifié avec 87 caractères dans les quatre formats (deux lignes au plus, puis « … »).
- Tests : `tests/missions.test.js` (`progressionDuVoyage()`), `tests/score.test.js` (`gainsDuScore()`).
  Manifeste 0.30.0. **Socle : rien.**

## Finitions de la caméra (#521)

- **Rotation au toucher** : la sensibilité réglée au menu s'applique telle quelle à la souris ; au doigt, elle est
  multipliée par **0,5** (`FACTEUR_TOUCHER`, option `toucher` de `orbiter()`, `src/logique/camera.js`) : sur un petit
  écran, un glissement couvre une grande part de l'écran et tournait trop vite. `commandes.js` la choisit selon le
  `pointerType` du glissement.
- **Ferry-boat** : le tendelet (toit en toile) arrête la caméra pendant la traversée (`toitDuBateau()`,
  `src/logique/ferry.js`, prisme du rectangle tourné avec le bateau, passé à `reculLibre()` et `monteeVoulue()` comme
  obstacle **mobile**, hors de la grille) : elle ne passe plus dessous en traversant la toile. Les cotes du tendelet
  (`TENDELET`) servent aussi à construire le maillage. Le bateau se tourne dans le sens de la traversée au départ : au
  retour, le passager reste à l'arrière, hors du tendelet (avant, il se trouvait dessous).
- **Recul maximal par cran** (`reculMaximal()`, `src/logique/qualite.js`) : 30 m en « haute » et « moyenne », **20 m
  en « basse », 14 m en « minimale »**, et jamais au-delà de 60 % du début de la brume (petites scènes) : le personnage
  reste net. Le zoom des commandes et la montée de la vue d'ensemble (`tangageVue()`, atteinte au recul maximal du
  cran) suivent ; si le cran baisse en cours de partie, le recul y est ramené.
- **Tests** : `tests/camera.test.js` (toucher plus doux que la souris, zoom borné et ramené, tendelet suivant le cap,
  caméra arrêtée par le tendelet), `tests/qualite.test.js` (recul maximal par cran, avant la brume avec `vue` 1 et 3).
  Manifeste **0.31.0**. Socle : rien.

## Rendu plus réaliste, partie 1/3 : mesure, éclairage précalculé et ciel (#520)

- **Outil de mesure `?perf=1`** (`src/scene/perf.js`, chargé par `import()` seulement avec ce paramètre ; statistiques
  dans `src/logique/mesure.js`) : images par seconde moyennes et 1 % le plus lent (sur 10 s), temps d'une image côté
  processeur et carte graphique, appels de dessin, triangles, mémoire des textures, et dépassement du budget du cran.
  `?qualite=` force désormais n'importe lequel des quatre crans (`haute`, `moyenne`, `basse`, `minimale`).
- **Parcours de mesure fixe** (`outils/mesure/parcours.mjs`, mode d'emploi en tête du fichier et dans
  `outils/README.md`) : quai des Belges en marchant, Canebière en courant, halles de Noailles en marchant, traversée
  du ferry, recul maximal ; préchauffage (tout le décor chargé), 8 s de mesure et deux captures par lieu. Mesures de
  référence : `outils/mesure/reference.json`.
- **Occlusion ambiante cuite** dans les couleurs des sommets des modèles de Marseille (`cuire_occlusion()` de
  `outils/blender/ville.py`, Cycles, distance 7 m) : pied des murs, rues étroites, cours et dessous des avancées
  assombris, sans aucun coût au rendu, dans tous les crans. Ni l'eau, ni les pièces répétées, ni les personnages.
- **Ciel** (`src/logique/ciel.js`, `src/scene/ciel.js`) : dôme peint au chargement (dégradé de la brume de l'horizon
  au zénith, halo du soleil, nuages légers), et carte d'environnement (cube 32 px) qui éclaire les matières PBR ; la
  lumière hémisphérique passe de 0,75 à 0,5. Un appel de dessin et 0,5 Mo de textures, dans tous les crans (`ciel`
  des `CRANS`). Les couleurs viennent du plan de la scène (#616 ; du thème à l'origine) : aucune couleur en dur.
- **Budgets des crans « basse » et « minimale »** (`BUDGETS`, `depassements()` de `src/logique/qualite.js`) :
  250 / 200 appels de dessin, 250 k / 200 k triangles, 24 / 16 Mo de textures (56 / 52 Mo depuis la recette du Sprint 17,
  avec les humains de #519).
- Réglages réutilisables pour une autre ville : `docs/projet/kit-developpeur.md`, « Rendu plus réaliste d'une grande
  scène ».
- **Tests** : `tests/mesure.test.js` (statistiques, mémoire des textures, outil absent sans `?perf=1`),
  `tests/ciel.test.js` (horizon = brume, zénith, soleil, nuages sans couture, carte d'environnement),
  `tests/qualite.test.js` (ciel dans tous les crans, eau animée en haute et moyenne, quatre crans forcés, budgets
  tenus par les mesures de référence). Manifeste **0.32.0**. Socle : rien.

## Rendu plus réaliste, partie 2/3 : ombres et post-traitement (#520)

- **Ombres portées en temps réel** (`src/scene/rendu.js`), en « haute » et « moyenne » seulement (`ombres` des
  `CRANS`) : une carte d'ombre du soleil qui suit le joueur (« cascade courte » : 44 m de côté en 2048 px en haute,
  32 m en 1024 px en moyenne, bord adouci par PCF), qui avance par pas d'un texel (`pasOmbre()`) pour que le bord des
  ombres ne scintille pas. Portent une ombre : le joueur, le compagnon, les PNJ, les autres joueurs, les objets à
  ramasser et le ferry-boat ; le décor la reçoit (son ombre à lui reste l'occlusion cuite de la partie 1). Le disque
  d'ombre peint des modèles (`estDisqueOmbre()`) est toujours caché ; une ombre douce le remplace (#714, « Ombre douce sous les
  personnages »). Les passants (instances) n'en portent pas : leurs ombres coûtaient une quarantaine
  d'appels de dessin.
- **Post-traitement par cran** (`post` des `CRANS`, `reglagesRendu()` de `src/logique/qualite.js`) : correction
  tonale ACES (exposition 1,15, contraste 1,1, saturation +20, `TONS`) dans les deux crans ; anticrénelage MSAA × 4
  en haute, FXAA en moyenne ; occlusion ambiante à l'écran légère (SSAO2 à demi-résolution, `SSAO`) et halo discret
  des reflets du soleil sur l'eau (lueur à seuil élevé, `HALO`) en haute. Avec le post-traitement, le ciel passe en
  couleurs linéaires (le post-traitement fait la conversion gamma) : horizon et brume restent accordés.
- **La baisse automatique coupe d'abord le post-traitement** (`surveillerDebit()`, `sansPostTraitement()`) : même
  cran, sans post-traitement ; il ne revient pas dans les crans suivants. Les ombres partent avec le passage en
  « basse ».
- **Mouvements réduits** : pas de halo (il suit le scintillement de l'eau) ; le reste demeure.
- Les matières du décor sont figées : chaque changement de réglage les dégèle le temps d'une image pour qu'elles se
  recompilent (ombres reçues, correction tonale faite par le post-traitement ou par elles).
- **Tests** : `tests/qualite.test.js` (ombres et post-traitement en haute et moyenne seulement, pas de halo en
  mouvements réduits, post-traitement coupé à la première baisse et jamais rendu, pas de la carte d'ombre).
  Manifeste **0.33.0**. Socle : rien.

## Rendu plus réaliste, partie 3/3 : matières, eau et ambiances (#520)

- **Matières de 1880** (`outils/blender/ville.py`, détaillé seulement) : quais en pierre de taille et toits en
  pente en tuiles canal (textures `pierre` et `tuiles` des monuments, `outils/blender/monuments/formes.py`, partagées :
  pas de mémoire en plus), façades (enduits, volets, portes en bois) et pavés comme avant. Toutes les textures sont
  rendues **deux fois plus fines** (`FIN`, 256 px) avec un grain déterministe par-dessus (taches douces d'un enduit
  patiné `GRAIN_TACHES`, grain fin `GRAIN_FIN`). Niveaux de détail : mipmaps des textures, et le modèle allégé (au
  loin) reste sans texture. Valent pour tous les crans, téléphone compris (2 Mo de textures environ).
- **Pas de KTX2/Basis** : toutes les textures du décor tiennent en quelques Mo de mémoire ; le décodeur Basis
  (transcodeur wasm de plusieurs centaines de Ko, à embarquer dans le build) coûterait plus qu'il ne ferait gagner.
- **Eau riche en cran « haute »** (`src/scene/eau.js`, `src/logique/eau.js`, `eau` des `CRANS`) : reflets du ciel et
  des façades (miroir à mi-résolution, flouté ; gros maillages seulement, ni instances ni sol pavé ; Fresnel : surtout de biais), vagues (carte de normales
  périodique calculée au chargement, qui avance avec le temps ; copie de la matière d'eau du modèle, plus lisse), écume au pied des quais (bande `ecume` des modèles
  détaillés, texture à transparence calculée au chargement). Autres crans : l'eau du modèle, écume cachée. Mouvements
  réduits : vagues figées.
- **Ambiances de lumière** (`src/logique/ambiance.js`) déclarées par le plan de la scène (`ambiances`, `ambiance` par
  défaut) : `apres-midi` (fin d'après-midi chaude, défaut jusqu'à #680), `midi` (réglages des parties 1 et 2), `matin` (matin
  brumeux), et `matin-rasant` depuis #680, défaut des villes de 1880 (« Lumière du matin » plus bas). Chacune règle le soleil (direction, couleur, intensité), les lumières hémisphérique et d'environnement, le
  ciel (couleur ou teinte, clarté de l'horizon, nuages, #616), la brume (début), l'obscurité des ombres et la
  correction tonale. Recette : `?ambiance=matin` (absent en temps normal ; nom inconnu → défaut). Une scène sans
  ambiance garde les réglages neutres d'avant. Valeurs bornées à la lecture.
- **Tests** : `tests/ambiance.test.js` (choix, valeurs bornées, couleurs du ciel, recul de caméra avec la brume),
  `tests/eau.test.js` (eau riche en haute seulement, cartes périodiques et reproductibles, écume), budgets des crans.
  Manifeste **0.34.0**. Socle : rien.

## Personnages réalistes, partie 1/3 : chaîne MakeHuman / MPFB et joueur (#519)

Le personnage low poly (`outils/blender/personnage.py`, 284 triangles) est remplacé par un **humain réaliste** généré
par **MakeHuman / MPFB** dans Blender, depuis des réglages versionnés. Joueur, autres joueurs, PNJ et passants (#494)
en sont des copies, comme avant ; Lou et les niveaux de détail de la foule viennent à la partie 2, la tête de l'avatar à
la partie 3.

- **Chaîne** (`outils/blender/humains.py`, réglages `outils/blender/humains.json`) : corps MakeHuman (phénotype : genre,
  âge, corpulence, origines), maillage simplifié `male1591`, squelette « game_engine » de MPFB (53 os), costume (t-shirt
  et jean `male_casualsuit06`), chaussures, cheveux, sourcils et yeux ajustés par MPFB, puis **allégés** à un budget de
  triangles par pièce ; le costume est coupé en `vetement` et `pantalon` d'après la couleur de sa texture (vote des
  faces voisines : un logo imprimé ne change pas une face de pièce). Accessoires de 1880 tirés du corps et du costume
  (foulard et casquette sur le crâne, tablier sur le devant) et chapeau `fedora01` de MakeHuman ; sac à dos et ombre
  peinte dessinés par le script. Un seul maillage, une primitive par matière : **mêmes noms de matières** que
  l'ancien personnage, si bien que les apparences (`APPARENCES`), les accessoires (`pieceVisible()`) et la couleur du
  joueur marchent sans changement.
- **Matières neutres**, sans éclairage cuit (ni carte d'occlusion, ni émission, ni métal) : c'est la lumière du jeu qui
  les éclaire (#520). Peau, cheveux, sourcils et jean ont une **texture « détail »** (la texture MakeHuman divisée par
  sa couleur moyenne, moyenne à 80 % de gris) multipliée par la couleur de la matière : teindre la peau, les cheveux ou
  le jean garde le grain. T-shirt : couleur unie et carte de normales. Cheveux et sourcils : transparence coupée
  (`alphaMode: MASK`). Textures JPEG (PNG pour la transparence) de 256 à 1 024 px.
- **Animations** : `repos` (souffle, 2 s) et `interaction` (main tendue, 1 s) posées par le script ; `marche` et
  `course` **reciblées depuis la base de captures de mouvement de CMU** (`outils/blender/mocap.py` : lecture des
  fichiers ASF/AMC d'origine, cycle entre deux passages de la cuisse gauche le plus en avant, boucle refermée sans
  saut, sans avancer ; pieds posés au sol). Marche : CMU 07_12 (« brisk walk ») ; course : CMU 16_46 (« run/jog »,
  buste peu penché ; 16_55 penchait de 27°). Les mains suivent l'avant-bras.
- **Pieds sans glissement** : `src/personnages.json` (écrit par le script) donne la foulée et la durée de chaque
  cycle ; le jeu joue `marche` et `course` à la vitesse du personnage (`cadence()` de `src/logique/personnages.js` :
  vitesse / (foulée / durée), bornée de 0,3 à 2,5), joystick à moitié poussé compris. Marche : 1,60 m en 0,87 s
  (lue × 1,19 à 2,2 m/s) ; course : 2,54 m en 0,67 s (× 1,21 à 4,6 m/s). Les autres joueurs et les passants prennent
  la cadence de leur vitesse.
- **Ressource hors du build** : `ressources/modeles/personnage.glb` (1 043 188 octets, 760 Ko en gzip), publiée par
  `bin/publier-ressources` et chargée par `api.ressources.url()` dans toutes les scènes ; `public/modeles/personnage.glb`
  quitte le build (−58 Ko). 8 828 triangles dont 7 164 vus sur le joueur, 1,59 m (les accessoires cachés comptent le reste),
  13 matières, 53 os, 4 animations.
- **Licences** (voir `LICENCE-GRAPHISMES.md`) : modèles exportés par MakeHuman/MPFB sous **CC0** ; ressources du pack
  « makehuman_system_assets » toutes **CC0** (corps simplifié `male1591`, peau `young_caucasian_male`, cheveux
  `short02`, sourcils `eyebrow001`, yeux `low-poly` et `brown_eye`, costume `male_casualsuit06`, chaussures `shoes06`,
  chapeau `fedora01`) ; captures de mouvement **CMU** (« may be copied, modified, or redistributed without
  permission », fichiers d'origine dans `outils/mocap/cmu/`). MPFB lui-même (GPL-3.0) n'est qu'un outil de la chaîne,
  jamais livré. Pas de Mixamo.
- **Installer la chaîne** (une fois par machine) : extension **MPFB 2.0.18** pour Blender 5.2 (`blender
  --online-mode --command extension install mpfb --enable`), puis le pack CC0
  (https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html, 267 Mo) décompressé dans le
  dossier de données de MPFB (`~/.config/blender/5.2/extensions/.user/blender_org/mpfb/data/`). Rien de cela n'est dans
  le dépôt ; Blender 5.2.6, génération en 7 s.
- **Régénérer** (depuis `interactifs/worldtrip`) : `blender -b --factory-startup -P outils/blender/humains.py`, puis
  `bin/publier-ressources interactifs/worldtrip` depuis la racine du dépôt ; commiter
  `src/personnages.json` et les deux manifestes, monter la version.
- **Mesures** (Intel UHD ADL GT2 intégré, Chrome sur ce processeur graphique, jamais SwiftShader ; parcours fixe :
  quai des Belges immobile, en marchant, en courant, bas de la Canebière, halles Delacroix, embarcadère du ferry-boat,
  caméra reculée au maximum). Ordinateur 1920 × 1080, cran « haute », images non plafonnées : 141 à 254 i/s avant,
  128 à 195 i/s après (−10 à −23 %) ; triangles des personnages 13 120 → 325 112 (la foule : ~37 personnages). Téléphone
  approché (812 × 375, densité 3, cran « basse ») : 30 i/s tenus avant comme après, 1 % le plus lent 32 à 34 ms
  (objectif 50 ms), temps de calcul d'une image +0,2 à +0,3 ms, mémoire des textures 0,5 → 14,5 Mo. Les niveaux de
  détail de la partie 2 réduisent la foule.
- **Tests** : `tests/personnages.test.js` (animations attendues, foulées, pieds sans glissement à toute vitesse,
  matières teintes ou cachées toutes présentes, budget de 9 000 triangles vus ; sur le modèle généré, s'il est là :
  durées des animations, matières neutres, squelette, aucune extension interdite par la CSP). Manifeste **0.29.0**.
  Socle : rien.

## Personnages réalistes, partie 2/3 : PNJ, passants, Lou et niveaux de détail (#519)

- **Cinq humains** générés par la même chaîne (`outils/blender/humains.json` → `ressources/modeles/<clé>.glb`, hors Git,
  décrits par `src/personnages.json`) : `personnage` (le joueur et les autres joueurs), `homme` (1,79 m, costume
  `male_casualsuit03`, cheveux `short04`), `femme` (1,59 m, corps `female1605`, tailleur `female_elegantsuit01`, tresse
  `braid01`), `ancien` (1,67 m, peau `old_caucasian_male`, cheveux blancs `short01`) et `compagnon` (Lou, enfant de
  1,22 m, cheveux `short03`, chapeau de voyage `fedora01` gonflé pour que les cheveux ne le percent pas, sac à dos).
  Mêmes noms de matières et même squelette (53 os) pour tous.
- **Costumes de 1880** : chaque apparence de `APPARENCES` (`src/logique/voyage.js`) choisit son modèle (`modele` :
  poissonnière et marchandes → `femme` (depuis #728 : `femme1880`), marin, officier, restaurateur, cordier, portefaix → `homme`, ancien →
  `ancien`), teint comme avant ; foulard, casquette et tablier sont tirés du corps et du costume de chaque modèle, à
  des hauteurs relatives à sa taille. Le joueur n'a plus d'accessoires de 1880 (inutiles : il ne les montre pas).
  Le costume est coupé en `vetement` et `pantalon` par **îlot UV** (une pièce du patron entière par pièce, vote à la
  surface ; repère d'une couleur ou d'une liste de couleurs).
- **Lou** : mêmes animations qu'avant (`repos`, `marche`, `course` des captures CMU, `saut`, `non`, `oui`, `signe`,
  `danse` posées par le script, mêmes durées que `GESTES`), marche et course jouées à sa vitesse (`cadence()`, pieds
  sans glisser), sa veste à la couleur du thème. `outils/blender/compagnon.py` et `public/modeles/compagnon.glb`
  disparaissent (−83 Ko dans le build).
- **Chargement** : seuls les modèles utiles à la scène (`modelesNecessaires()` : le joueur, le modèle de chaque PNJ et
  passant, Lou s'il est là). Les modèles des PNJ et des passants restent **hors de la scène** (`estEnScene()`) : seules
  leurs copies se voient.
- **Niveaux de détail** : chaque humain sauf Lou a une **version de loin** (un quart des triangles, sans yeux ni
  sourcils ; `loin` dans `humains.json`), montrée au-delà de `distanceDetail(cran)` : 30 m en « haute », 22 m en
  « moyenne », 14 m en « basse », 10 m en « minimale », avec 10 % de marge pour ne pas clignoter (`niveauDetail()`).
  PNJ et autres joueurs basculent leurs maillages ; les passants passent par les niveaux de détail de Babylon.js, et
  leur version de loin est **unie** : couleurs des matières par sommet, une seule matière (plus les cheveux à
  transparence coupée), soit deux appels de dessin par silhouette au lieu d'un par matière.
- **Textures** plafonnées à 512 px pour les PNJ et Lou (`textures`), 1 024 px pour le joueur, vu de près.
- **Licences** : toutes les nouvelles ressources du pack « makehuman_system_assets » portent la mention « This asset
  was explicitly released as CC0 in september 2020 » (vérifié fichier par fichier, liste dans `LICENCE-GRAPHISMES.md`).
- **Mesures** (même machine et même parcours que la partie 1, machine au repos ; avant #519 → partie 1 → partie 2).
  Ordinateur 1920 × 1080, cran « haute », i/s moyen : 141-260 → 128-195 → 141-186 ; 1 % le plus lent ≤ 12 ms hors
  halles (65 ms aux halles, pic de chargement d'un quartier, 107 ms avant) ; appels de dessin 92 à 194 (avant : 96 à
  218) ; triangles affichés 119 k à 304 k (partie 1 : 130 k à 451 k). Téléphone approché (812 × 375, densité 3, cran
  « basse ») : 30 i/s tenus partout, 1 % le plus lent 32,7-33,8 ms (objectif 50), calcul d'une image 1,9-2,9 ms.
  Mémoire des textures : 0,5 → 14,5 → 31 Mo (cinq modèles).
- **Tests** : `tests/personnages.test.js` (les cinq humains, leurs animations et leur squelette, Lou d'environ 1,2 m
  avec ses gestes et pieds sans glisser, modèle de chaque apparence, modèles à charger, distances et hystérésis des
  niveaux de détail par cran, modèles hors de la scène), `tests/scenes.test.js` (accessoires présents sur le modèle de
  chaque apparence). Manifeste **0.30.0**. Socle : rien.

## Personnages réalistes, partie 3/3 : la tête de l'avatar (#519)

- **Réglages de l'avatar → personnage 3D** (`src/logique/avatar3d.js`, réglages ramenés au catalogue par le module
  `avatar` de la librairie, `reglagesDepuis()` et `couleurs()` : rien à ajouter à la librairie) : couleur de peau,
  couleur des cheveux (et des sourcils), **coupe** (une des huit coiffures MakeHuman du modèle du joueur : rasés
  `short01`, courts `short02` par défaut, hérissés `short04`, frange `bob01`, mi-longs `bob02`, longs `long01`,
  bouclés `afro01`, chignon `ponytail01`), **accessoire** (lunettes, lunettes de soleil, chapeau, foulard, casquette)
  et **tenue**. Les yeux, la bouche (expression) et la forme du visage ne sont pas repris : à la distance de la caméra
  (3 à 12 m), ils ne se voient pas, et le squelette « game_engine » n'a pas d'os du visage.
- **T-shirt** (`couleurTenue()`) : seul, la tenue de l'avatar, sinon la couleur du menu (qui l'emporte si le joueur
  la change en cours de partie) ; **à plusieurs, la couleur du rang** du joueur, qui le distingue sur la carte et dans
  la liste de l'équipe.
- **Coéquipiers** : chacun avec son avatar (`avatars` de l'état partagé, `apparence` de `autresJoueurs()`), relu à
  chaque image : un avatar arrivé après la première position s'applique aussitôt. Leurs copies du personnage
  reprennent les couleurs du modèle quand ils n'ont pas d'avatar (pas celles du joueur). Un invité ou un joueur sans
  réglages garde l'apparence par défaut (cheveux courts châtains, sans accessoire).
- **Modèle du joueur** (`humains.json`, `personnage`) : `coiffures` (sept coupes de plus, ajustées au corps par MPFB,
  une matière `cheveux_<coupe>` chacune), `accessoires` (foulard, casquette, tablier jamais montré), chapeau
  `fedora01`, **lunettes** dessinées par le script (monture ronde, verres teintés pour le soleil, attachées à la tête).
  Textures des cheveux en niveaux de gris (la texture de `long01` a des pointes rouges : des cheveux blonds
  ne le restaient pas), transparence tout ou rien et couleurs sur 16 niveaux : 2 268 856 octets (4,1 Mo sans cela) ; les
  autres humains, régénérés avec la même règle, s'allègent de 10 à 24 %.
- **Essais** : `?avatar=<modèle>` (`boussole`, `vague`, `etoile`, `soleil`, `feuille`, `couronne`) donne un avatar du
  catalogue au joueur qui n'en a pas ; avec `?debug`, `window.worldtrip.apparenceDe(reglages)` et
  `jeu.monde.suivreAutres()` montrent un coéquipier simulé.
- **Licences** : coupes `bob01`, `bob02`, `long01`, `afro01`, `ponytail01` du pack CC0 (mention vérifiée dans chaque
  fichier) ; lunettes écrites par le script (CC0).
- **Mesures** (même méthode ; joueur avec l'avatar « étoile », machine un peu chargée par une génération voisine) :
  ordinateur 132 à 178 i/s (partie 2 : 141 à 186), 1 % le plus lent ≤ 10 ms hors pic de chargement des halles,
  appels de dessin +1 (le foulard) ; téléphone approché 30 i/s tenus, 1 % le plus lent 32,6 à 34,3 ms ; mémoire des
  textures 31 → 41 Mo (les huit coupes).
- **Tests** : `tests/avatar3d.test.js` (chaque coupe et accessoire du vrai catalogue de l'avatar a ses pièces dans le
  modèle, apparence par défaut sans réglages, correspondance réglages → apparence, une seule coupe montrée, lunettes
  avec ou sans verres teintés, deux coéquipiers différents, réglages abîmés, couleur du t-shirt seul et à plusieurs) ;
  `tests/personnages.test.js` (budget : une seule coupe vue). Manifeste **0.31.0**. Socle et librairie : rien.

## Photo souvenir de 1880, partie 1/2 : costumes et visages (#653)

Trois costumes pour la photo de fin de niveau, avec la tête de l'avatar ; la photo elle-même est la partie 2, plus bas.

- **Modèles** (`outils/blender/costumes1880.py`, réglages `costumes1880.json`, même chaîne que `humains.py`) :
  `ressources/modeles/costume1880-costume.glb` (costume et canotier), `-jupe.glb` (corsage à col montant, jupe longue à
  tournure, canotier) et `-casquette.glb` (Lou : chemise, gilet, casquette). Les deux premiers portent toutes les coupes et
  les lunettes de l'avatar : tout avatar va dans l'un comme dans l'autre.
- **Visage de l'avatar** : une forme glTF par visage, yeux et bouche du catalogue, faite des cibles de MakeHuman (`formes`
  des réglages) ; `formesVisage(reglages)` de `src/logique/avatar3d.js` donne celles à mettre à 1. `pieceDuCostume()` et
  `teinteCostume()` : pièces montrées (coupe, chignon, lunettes) et couleurs (peau, cheveux, ruban à la couleur de la
  tenue). La coiffe du costume remplace le chapeau, la casquette ou le foulard de l'avatar. Sans avatar : visage de base, souriant.
- **Coupes sous la coiffe** : ce qui dépasse du bord est coupé et une doublure ferme le dessous. La mèche des carrés
  `bob01` et `bob02` cachait un œil : frange droite pour l'un, raie au milieu pour l'autre ; la queue de cheval devient un chignon.
- **Pose** : une seule animation, `pose` (immobile), bras ballants ou mains croisées.
- **Captures** : `node outils/costumes/costumes.mjs [dossier] [vues…]` (10 s, moteur du jeu, Google Chrome).
- **Retouches du porteur** (26/12/2026) : grand sourire adouci (bouche moins ouverte, dents ivoire : `dents.couleur` des
  réglages) ; peau la plus sombre éclaircie sur la photo seulement, dans la même teinte (`peauDePhoto()`).
- **Tests** : `tests/costumes1880.test.js`. `src/costumes1880.json` est écrit par le script. Socle et librairie : rien.

## Photo souvenir de 1880, partie 2/2 : la photo (#653)

À la fin du niveau (#684, plus bas : la dernière mission de la ville au niveau joué), après « Mission réussie », les joueurs présents et Lou (une seule pour toute l'équipe, #691) sont photographiés en
costume, près de l'endroit où finit la mission : tirage sépia sur un carton, « Télécharger la photo » et « Continuer ».

- **Réglage** : `destinations[].photo` { `active`, `ville`, `annee`, et la séquence (#656, plus bas) } (`lirePhoto()` de `src/logique/photo.js`) ; un champ vide
  prend la valeur de la scène (`photo` de `plan.json`). **Une nouvelle ville a sa photo dès que son plan a `"photo": { "ville":
  …, "annee": … }`** ; sans ville ni année (marché, village), pas de photo. Le carton porte le lieu nommé le plus proche
  (`lieux` du plan), la ville et l'année.
- **Tenue** : `femme` dans le profil (`api.auth.genre()`, #669) → jupe longue ; sinon, sans genre, invité ou profil illisible
  → costume, sans question ni message. À plusieurs, l'état partagé ne reçoit que la **tenue** (`tenues`, écrite seulement si ce
  n'est pas celle par défaut), jamais le genre.
- **Place** (`choisirPlace()`) : jusqu'à 24 m autour du lieu de la dernière étape, un couloir libre et presque plat jusqu'à
  l'appareil, une façade au fond, le soleil de face, aucun poteau derrière une tête. De 1 à 8 personnes, sur deux rangs
  à partir de cinq (`placesDuGroupe()`, `cadreDuGroupe()`).
- **Rendu** (`src/scene/photo.js`) : le canvas du jeu sert à la prise ; costumes montrés, caméra déplacée, image copiée, vue
  du joueur rendue de nouveau, dans une même tâche du navigateur : rien ne se voit à l'écran. Les passants entre l'appareil et
  le groupe, les personnages du jeu et le véhicule trop près sont retirés le temps de la prise.
- **Tirage** (`src/affichage/tirage.js`) : sépia, grain, bords assombris, carton ; tout sur l'appareil, sans réseau.
- **Modèles** : téléchargés à la dernière étape de la dernière mission du niveau (`api.ressources`), un par joueur, textures partagées entre
  tenues identiques. Ils restent, éteints, jusqu'au tirage (la séquence les montre), puis `ranger()` supprime tout.
- **Ne bloque jamais** : « Continuer » arrive avec la photo, ou au bout de 4 s sans elle (#848) ; modèle absent, aucune place ou rendu en échec → « La plaque est
  voilée », ou pas de panneau si l'échec est déjà connu. À plusieurs, la photo attend qu'un panneau ouvert se ferme.
- **Tests** : `tests/photo.test.js`. Manifeste **0.81.0**. Socle et librairie : rien de plus que #669.

## Photo de 1880 : le photographe et sa chambre en bois (#654)

Les modèles de la séquence de la photo (#655, plus bas).

- **Modèles** (`outils/blender/photographe.py`, réglages `photographe.json`, même chaîne que les costumes ; 25 s) :
  `photographe1880.glb` (redingote, pantalon gris, cravate noire, melon, moustache) et `chambre1880.glb` (acajou, laiton,
  soufflet, trépied). `src/photographe1880.json`, écrit par le script : gestes, places, pièces, triangles, poids.
- **Repère de la chambre** : origine au sol sous le plateau, l'objectif regarde vers +z ; `chambre.objectif` et
  `chambre.depoli` en donnent les points utiles.
- **Pièces mobiles**, un nœud chacune : `molette` (tourne sur x), `bouchon`, `chassis`, `tirette` (son enfant, sort de
  `chambre.course` m), `loupe`, `voile`. `depoli` : un rectangle aux coordonnées de texture 0 à 1, vu de derrière, où montrer
  l'image renversée.
- **Gestes** : `voile`, `mise_au_point`, `bouchon`, `chassis`, `pose`. Une animation de **même nom dans les deux modèles** :
  jouées ensemble, les mains tombent sur les pièces. `gestes.<nom>` : `duree` (s), `place` du photographe dans le repère de la
  chambre, `coiffe` (melon caché sous le voile), `pieces` (à montrer ; les autres, à cacher). Dans `mise_au_point`, le voile est
  caché : la caméra est dessous.
- **Mains** (#686) : le bouchon se tient de la **main gauche**, passée devant lui, pouce en haut (de la droite, l'avant-bras serait
  vrillé de 150°) ; le corps est tourné vers la chambre, la main droite levée demande de ne plus bouger. `gestes.<nom>.poignets` donne
  par main les angles extrêmes (degrés) : `vrille` de l'avant-bras, `pli` et `cote` du poignet. Le script s'arrête si une seule
  image sort des limites humaines (`LIMITES`). Manifeste **0.97.0**.
- **Voile** : quatre formes d'un même maillage (`rabattu`, `leve`, `couvert`, `serre`). Le tissu n'est simulé qu'une fois, dans
  Blender. L'export de Blender 5.2 fige le poids des formes : `ecrire_formes()` les écrit dans le `.glb`.
- **Place** : `choisirPlace()` rend aussi `chambre` { x, y, z, angle }, face au groupe, l'objectif là d'où la photo est prise
  (environ 4 m du groupe, un peu plus à partir de quatre). Le trépied et chaque place du photographe sont dégagés et de niveau ; une telle
  place est préférée, sinon `chambre` est `null` et la photo reste possible sans lui.
- **Sources** : `LICENCE-GRAPHISMES.md`. La loupe, le drap noir et la molette tournée de la main droite sont décrits en 1880.
- **Captures** : `node outils/photographe/photographe.mjs [dossier] [vues…]` (5 s, moteur du jeu, Google Chrome).
- **Tests** : `tests/photographe1880.test.js`, `tests/photo.test.js`. Manifeste **0.89.0**. Socle et librairie : rien.

## Photo de 1880 : la séquence du photographe (#655)

Après « Mission réussie », quatre plans (16 s) montrent le photographe au travail, puis la photo s'ouvre. Le plan de la mise au point (image à l'envers sur le
verre) est retiré depuis la 0.116.0 : seul le photographe la voyait, sous son voile. Son geste reste dans les modèles, sans être joué.

- **Plans** (`PLANS` de `src/logique/sequence.js`) : des données, un geste de #654 chacun, avec son texte, ses sons et deux
  cadres (`large`, et `portrait` pour un écran plus haut que large) en repère de la chambre. `sequenceA(t, gestes)` donne le plan,
  l'instant, la consigne et le compte. Changer un plan se fait là ; les durées sont celles des gestes.
- **Caméra** (`prendreLePlan()`) : un mur entre elle et le geste → l'autre côté (`deuxCotes`), sinon elle se rapproche et le champ
  s'élargit. Elle remplace celle du joueur dans la boucle de rendu (`photo.image(dt)`), qui la retrouve à l'image suivante.
- **Scène** (`src/scene/photographe.js`) : les deux modèles, sur l'instant du plan . Les joueurs du jeu, et ce qui passe à moins de 5 m, sont cachés pendant ce temps.
- **Écran** (`src/ecrans/sequence.js`) : un `<dialog>` transparent, le HUD caché par `styles.css`. « Passer » a le focus dès la
  première image ; lui ou Échap mènent droit à la photo.
- **Celui qui bouge est flou** : touche, doigt posé ou glissé pendant que l'objectif est ouvert (`ouvert`, 3,3 s ;
  `estUnMouvement()`). La photo est alors refaite, moyenne de cinq positions (`TREMBLES`) : flou léger, aucun point perdu.
- **Sans séquence, droit à la photo** : séquence désactivée (#656), photographe sans place (`chambre` nulle), modèles
  absents, ou pas prêts 6 s après la fermeture de « Mission réussie ».
- **Sons** `bouchon.mp3` et `tirette.mp3` : fabriqués par `node outils/sons/photographe.mjs` (calcul, CC0), coupés par « Sons du
  jeu ». La tirette se referme hors champ : on l'entend, le geste n'est pas montré.
- **Tests** : `tests/sequence.test.js`. Manifeste **0.90.0**. Socle et librairie : rien.

## Photo de 1880 : à plusieurs, borne, accessibilité, réglages (#656)

- **Départ ensemble** (`src/logique/photo-equipe.js`) : dans l'état partagé, `photo` { `rang` de l'épreuve, `depuis`, `prets`,
  `depart`, `bouges` }. Chacun s'y dit prêt après « Mission réussie » ; le dernier écrit l'heure du départ. En attendant, le premier
  plan est figé : « Le photographe attend Bruno… », avec « Passer ». Au plus 15 s après le premier prêt ; un joueur parti n'est plus
  attendu. Le temps des plans vient de l'horloge de la partie (`creerTemps()`), pas des images rendues.
- **En retard ou reconnecté** : on rejoint la séquence là où elle en est ; presque finie (1,5 s), droit à la photo. Un joueur revenu
  après une coupure pose avec les autres (`quiPose()`). Page rechargée après la fin de la mission : pas de photo chez lui.
- **« Passer »** ne vaut que pour soi ; depuis #809, il passe aussi la photo. **Le flou se voit chez tous** : si un coéquipier bouge ensuite, la photo déjà ouverte est
  remplacée. Une photo déjà téléchargée ou refermée ne change pas.
- **Mouvements réduits** : une image fixe par plan (`fixe` de `PLANS`), mêmes textes, même pose, même durée ; puis la photo.
- **Lecteur d'écran** : le premier texte décrit la fenêtre, chaque plan est ensuite annoncé une fois ; la photo a un texte de
  remplacement qui dit qui y est, où, et qui est flou (`texteDeLaPhoto()`), lu à son arrivée et quand elle change.
- **Appareil partagé** (mode borne, écran du musée : `appareilPartage()`) : pas de « Télécharger », la photo se referme seule après
  60 s (`EFFACER_APRES`), et s'efface quand la page s'en va ou que la session expire. Pas de « Toujours là ? » pendant la séquence.
- **Réglages** de `destinations[].photo` : `sequence` (oui par défaut), `textes` (un par plan, et `consigne` ; vide : celui du jeu),
  `telechargerSurPoste` (non par défaut).
- **Tests** : `tests/photo-equipe.test.js`, `tests/photo-ecran.test.js`. Manifeste **0.91.0**. Socle et librairie : rien.

## Jouer sans compte, avec un pseudo (#677)

- **Quand** : on entre et on se promène sans rien donner. À la première mission acceptée ou au premier objet mis dans le carnet,
  « Choisis un pseudo » s'ouvre dans le jeu (`src/ecrans/pseudo.js`) : pseudo déjà proposé et modifiable, « Jouer », « J'ai déjà un
  compte ». L'action demandée se fait aussitôt après « Jouer » (`avecJoueur()` de `src/main.js`).
- **Refermé sans pseudo** : rien n'est fait, la promenade continue, et l'action suivante le redemande.
- **Voyage en attente** (`src/joueur.js`) : sans joueur, la même mémoire est gardée dans l'onglet (`api.memoire.mettreEnAttente()`) :
  ville, carnet et réglages survivent à un rechargement et à l'aller-retour vers la connexion du portail, même annulé.
- **Un joueur arrive** : sans mémoire, il reprend ce voyage tel quel. S'il en avait déjà un, `reunir()`
  (`src/logique/carnet.js`) additionne les carnets et les missions réussies, ville par ville (#694, #698), et garde sa mission en cours et ses réglages ; la destination est celle qu'il vient de quitter
  pour se connecter, sauf mission en cours, qui se joue dans la sienne.
- **Mémoire illisible au chargement** (réseau) : promenade sans joueur, sans écrire par-dessus son voyage ; retrouvé à la première
  action.
- **Mode borne, écran du musée** : rien de tout cela (`pseudoPossible()`), le joueur vient du portail.
- **Panneau du profil** (0.83.0) : « Choisir un pseudo » ouvre le même panneau pendant la promenade (`api.bandeau.proposerPseudo()`) ; « Se
  connecter » et « Créer un compte » gardent d'abord le voyage (`avantConnexion`). Un invité qui crée un compte garde ville, carnet et
  mission.
- **Tests** : `tests/joueur.test.js`, et « visiteur sans compte » de `tests/parties/specs/worldtrip.spec.js`. Manifeste **0.83.0**, librairie
  0.105.0.

## Recette du Sprint 17 : fusion des tickets #512 à #521

- **Rappel des touches pendant la traversée** (ordinateur) : déplié, il recouvrait en partie le panneau « Passer la
  traversée » (vu en #521, depuis #513). Il se replie au départ du ferry-boat et se rouvre à l'arrivée s'il était
  déplié (`rappelPendantTraversee()` de `src/logique/ferry.js`, appelée par l'écran à chaque image, qui ne réagit
  qu'au départ et à l'arrivée) ; rouvert par le joueur en cours de route, il passe sous le panneau (`z-index`).
  Test : `tests/ferry.test.js`. Téléphone : inchangé (pas de rappel des touches).
- **Ressources régénérées une fois** après la fusion des tickets (le relief de #512 et les bords des quais de #514
  changent tous deux le terrain Q1 ; bateaux retirés de #516, matières de #520, humains de #519) : modèles et terrains
  (`blender -b -P outils/blender/marseille.py`, `python3 outils/ign/terrain.py` et `--fixture`), plan de la carte
  (`carte.py`), humains (`humains.py`), puis `bin/publier-ressources interactifs/worldtrip`. **À publier en prod au
  déploiement**. Manifeste **0.35.0**.
- **Mesures avec les humains** (parcours `outils/mesure/parcours.mjs`, Intel UHD, `outils/mesure/reference.json` à
  jour) : ordinateur 1920×1080 en haute 59,9 à 60 i/s, 1 % lent ≤ 18 ms ; téléphone approché 812×375 ×3 en basse et
  minimale 30 i/s, 1 % lent ≤ 34,3 ms. L'outil `?perf=1` comptait une texture autant de fois que de copies d'un
  modèle (PNJ) : une texture de la carte graphique ne compte plus qu'une fois (`memoireTextures()`, test dans
  `tests/mesure.test.js`). Textures réelles en basse et minimale : 46,8 Mo au pire, dont environ 37 Mo d'humains
  (#519) ; budgets de textures relevés de 24 / 16 Mo à 56 / 52 Mo (`BUDGETS`, `qualite.js`), **à confirmer par le
  porteur** (autre voie : textures des humains à 256 px dans les crans légers).

## Organisation

```text
src/logique/      sans DOM ni Babylon.js, testé (npm test) :
  voyage.js       configuration du voyage revérifiée : destinations, PNJ et objets sur les emplacements, sortie, obstacles ;
                  formes et apparences
  deplacement.js  commande → direction selon la caméra, collisions et glissement, vitesse, allure (animation)
  mobiles.js      passants et attelages (#784) : glisser autour, être écarté, étape d'un trajet recouverte
  proximite.js    points d'intérêt présents, distances, point à portée, lieux proches, taille des repères
  trajet.js       chemin jusqu'à un point (A* sur une grille), suivi du trajet (arrivée, abandon), commande
  couloirs.js     passages couverts d'une ville (#864) : lecture de passages.json, être dans un couloir, distance
  passage.js      dans un passage (#864) : caméra basse puis en coupe, compagnon à côté ou dans les pas, clarté, coéquipier effacé
  guidage.js      le guide (#779) : chemin jusqu'à l'objectif, mètres à marcher, virages, ce que Lou dit de la distance
  direction.js    chevrons au bord de l'écran, en course, 2 secondes avant un virage ou pour se retourner (#779, #828)
  bulle-cote.js   la bulle de Lou s'efface quand le côté qu'elle dit n'est plus le bon (#828)
  tour-ecran.js   blocs de l'écran cachés pendant le tour d'arrivée, puis en fondu (#828)
  carnet.js       carnet de tout le voyage et réglages : lecture sûre de api.memoire (toutes versions), par ville (#694), ajout, écriture
  missions.js     missions (#392) : lecture sûre, pointeur de l'épreuve, ce que propose un point, réponses (choix, objets
                  à donner), repères, enchaînement, onglet du carnet, XP, progression du voyage (#513), mémoire bornée
  equipe.js       voyage à plusieurs (#406) : variante de la partie, positions (encodage, lecture, interpolation),
                  départ selon le rang, état partagé (destination, avatars, battement, proposition, « prêts »), statuts et
                  liste de l'équipe, mission de l'équipe, consignes du HUD
  camera.js       orbite, zoom (montée en vue d'ensemble, lissage), recul sans traverser un mur (faisceau de rayons
                  contre boîtes, cylindres et prismes exacts, hystérésis, montée contre un mur, #518), obstacles
                  posés mis à l'altitude du relief (obstaclesPourCamera(), #523)
  qualite.js      crans, départ selon l'appareil, baisse après 3 s sous 30 i/s
  chargement.js   progression du chargement des modèles (octets, ou un pas par fichier compressé)
  commandes.js    clavier (Maj, raccourcis), course (Maj ou joystick, #515), pincement, molette (déplacement : api.commandes)
  compagnon.js    compagnon de voyage (#484) : configuration, présence, suivre, réapparaître, « Où aller ? » (cible,
                  guide), gestes, cadence des paroles, placement de la bulle
  repliques.js    phrases du compagnon par situation, sans répétition immédiate
  lointain.js     monuments lointains (#490) : homothétie de centre la caméra (sous la distance d'affichage, même
                  taille apparente), éclat de la statue dorée ; silhouettes des monuments de la ville, qui relaient
                  le vrai dans la brume (#554)
  dalles.js       carreaux d'une ville en détail ou en allégé, dans le budget du cran « basse » (#715)
  score.js        compteurs du carnet (#513, #780) : ce qui augmente, et le nom lu du bouton
  tutoriel.js     tutoriel (#581) : configuration relue, écrans à montrer selon l'appareil, la partie et les écrans déjà vus, touches
  apercu.js       aperçu du tutoriel dans l'admin (#580) : écran à montrer pour le champ en cours, repères
  conseils.js     bulles de la première fois (#582) : laquelle montrer, jusqu'à quand, et sa place à l'écran
  lecture.js      où en sont les coéquipiers sur l'écran de chargement (#581)
  avis.js         cartes d'avis à l'écran, une à la fois (#685)
  annonces.js     textes de la mission gagnée, proposée, nouvelle, et des notifications d'équipe (#769)
  repli.js        repli du bloc « À faire » quand le joueur marche (#766)
  objectif.js     objectif courant (#690) : ligne « À faire », prochaine mission conseillée ; monument le plus proche, textes du carnet (#685)
  monuments.js    pages de monuments du carnet (#493) : lecture sûre, pages du voyage, événement de la médaille de chaque ville
  ferry.js        ferry-boat (#492) : plan relu, passeurs, traversée permise (quartiers fermés), mouvement du bateau,
                  places à bord ; aussi ce qui est commun à tout véhicule (lireVehicule(), gabarits, état de l'équipe)
  aller-retour.js  véhicule à un seul arrêt (#866) : plan relu, voyage dans le noir, mission qui l'ouvre
  ligne.js        ligne à plusieurs arrêts (#555) : plan relu (tracé, arrêts, niveau), voiture sur son tracé, trajet entre
                  deux arrêts, descente au prochain arrêt
  vie.js          vie de la ville (#494) : passants et mouettes selon le cran, trajets des passants, houle, pavillons,
                  vol des mouettes, fumée ; arrêt en mouvements réduits ; grande ville (#558) : passants les plus proches,
                  circuits des fiacres, charrettes et bateaux
  ronde.js        voiture d'une ligne sans joueur à bord (#558) : d'arrêt en arrêt, attente d'un joueur, demi-tour hors de vue
  personnages.js  personnages réalistes (#519) : animations attendues, cadence des cycles (pieds sans glissement),
                  modèle de chaque apparence, modèles à charger, niveaux de détail par cran
  avatar3d.js     tête de l'avatar sur le personnage 3D (#519) : couleurs, coupe, accessoire, tenue ; visage, yeux et
                  bouche des costumes de la photo (#653)
  photo.js        photo souvenir (#653) : réglage, tenue, places du groupe, choix du lieu et du cadre, textes du carton
  sequence.js     séquence du photographe (#655) : plans, cadres, pose, sons, mouvement du joueur
  photo-equipe.js photo de l'équipe (#656) : départ commun, qui a bougé, temps partagé
  trouvailles.js  ce que l’équipe a trouvé, vu ou s’est vu refuser à l’étape en cours (#691), et les objets de mission de toute la partie avec qui les a trouvés (#770), dans l’état partagé
  fin-niveau.js   fin du niveau (#684) : dernière mission, niveau suivant, bilan, passage de l'équipe ; niveau précédent fini (#695)
src/personnages.json  écrit par outils/blender/humains.py : fichier, animations (durée, foulée), triangles par matière
src/photographe1880.json  écrit par outils/blender/photographe.py (#654) : gestes, places, pièces du photographe et de sa chambre
src/scenes/        catalogue : <id>/plan.json par scène (limites, départ, obstacles, emplacements, texte, couleurs),
                  lu aussi par outils/blender/<id>.py (modèle et collisions ne peuvent pas diverger) ; index.js
src/scene/monde.js        Babylon.js : moteur, lumières, modèles, personnage, PNJ (apparences), autres joueurs, objets, caméra, trajets,
                          projection des repères, boucle de rendu, qualité
src/scene/vie.js          Babylon.js : vie de la ville (#494) : passants (instances de silhouettes animées), bateaux du décor
                          qui tanguent, pavillons, vapeurs et fumée, mouettes
src/scene/bateau.js       formes du ferry-boat et carte du bois, calculées sans moteur 3D (#729)
src/scene/attelage.js     formes des chevaux, calèches, charrettes, roues et voitures de ligne, allures, calculées sans moteur 3D (#730)
src/scene/tracer.js       outils de tracé communs à bateau.js et attelage.js : pièces, tubes, volumes et surfaces lissés
src/scene/vehicule.js     Babylon.js : ferry-boat (#492), voiture à chevaux (#555) et automotrice (#662)
src/scene/circulation.js  Babylon.js : fiacres, charrettes, gabares et voiliers en circuit (#558), des instances
src/scene/postes.js       Babylon.js : groupes immobiles d'un marché ou d'un chantier, étals, paniers, sacs (#666)
src/scene/photographe.js  Babylon.js : photographe et chambre en bois (#655), gestes, verre dépoli
src/scene/figurants.js    Babylon.js : humains figés dans une pose (#558) : voyageurs assis, cochers, matelots
src/interface/commandes.js  écoute du clavier, de la souris et du toucher
src/ecrans/       chargement, tutoriel (#581), conseil (bulles, #582), a-faire (bloc « À faire » et sa boussole, #690, #766), annonces (mission proposée, « Nouvelle mission », #769), pastille (d'un joueur), exploration (HUD en éléments séparés, repères, bouton d'action, joystick), panneau (<dialog>),
                  interactions (dialogue, fiche, carnet et ses onglets), missions (mission confiée, étape,
                  réussite et gains), photo et séquence du photographe, menu, compagnon (tête, bouton, bulle), bulle-lou (bulle du bouton de Lou, #709)
src/apercu/       page d'aperçu du tutoriel dans l'admin (#580, apercu.html) : affichage, repères réglables
src/partie.js     partie solo d'une mission (api.multijoueur.partie) : démarrer, vérifier, indice, reprendre, fin
                  (mission.terminee), quitter
src/groupe.js     voyage à plusieurs (#406) : écrans communs d'entrée, partie de voyage, positions des autres joueurs,
                  état partagé, statuts de l'équipe, missions de l'équipe, « prêts », vocaux (branché sur main.js)
src/affichage/    dom (el), annonce (aria-live), theme (couleurs --nv-* pour la scène), images (chargées d'avance, #622)
outils/blender/   scripts des modèles (commun.py, marche.py, village.py, objets.py ; humains.py et mocap.py pour les
                  humains réalistes, #519 : joueur, PNJ, passants et Lou)
outils/mocap/cmu/ captures de mouvement CMU d'origine (ASF/AMC) de la marche et de la course
outils/schema.js  construit le configSchema du manifeste (catalogue, formes, apparences) : node outils/schema.js
tests/fixtures/   deux configurations d'exemple (marché puis village ; village seul)
```

Repère : mètres, x vers l'est, y vers le haut, z vers le sud (la mer). Babylon.js travaille en repère droit
(`scene.useRightHandedSystem`), comme glTF : les coordonnées des plans (`src/scenes/`), de Blender (converties par `bl()` dans
`commun.py`) et du jeu sont les mêmes. Un angle `a` désigne la direction (sin a, cos a) au sol.

## Graphismes

Modèles construits par les scripts de `outils/blender/` (Blender 5.2, en ligne de commande), sans modèle ni texture
tiers, sauf les humains réalistes (#519 : ressources MakeHuman CC0 et captures CMU, ci-dessus) : licence dans `LICENCE-GRAPHISMES.md` (Marseille : d'après les données de l'IGN, voir le lot 7). Les `.blend` éventuels restent hors du dépôt (`blender/`, ignoré par
git). `.glb` sans compression (ni Draco, ni meshopt, ni KTX2 : la CSP l'interdit).

| Fichier | Poids | Contenu |
|---|---|---|
| `public/modeles/marche.glb` | 261 288 octets (35 Ko en gzip) | 4 156 triangles, 31 matières, un seul maillage (un appel de dessin par matière) |
| `public/modeles/village.glb` | 130 088 octets (18 Ko transférés en zstd) | 2 056 triangles, 27 matières, un seul maillage |
| `ressources/modeles/personnage.glb` (hors Git, #519) | 2 268 856 octets | le joueur et les autres joueurs : huit coupes, accessoires et lunettes de l'avatar (18 067 triangles en tout, 9 000 vus au plus ; 3 613 dans la version de loin), squelette de 53 os, 4 animations ; jusqu'à 0.28.0 : `public/modeles/personnage.glb`, 284 triangles |
| `ressources/modeles/homme.glb`, `femme.glb`, `ancien.glb` (hors Git, #519) | 831 208, 827 224 et 889 920 octets | PNJ et passants : environ 8 000 triangles et une version de loin de 2 000 à 2 200, accessoires de 1880, textures à 512 px |
| `ressources/modeles/femme1880.glb` (hors Git, #728) | 807 348 octets | habitantes et passantes de 1880, en robe |
| `ressources/modeles/compagnon.glb` (hors Git, #519) | 725 968 octets | Lou, enfant de 1,22 m : 7 866 triangles, 9 animations ; jusqu'à 0.29.0 : `public/modeles/compagnon.glb`, 340 triangles |
| `ressources/modeles/costume1880-costume.glb`, `-jupe.glb`, `-casquette.glb` (hors Git, #653) | 4,1, 4,4 et 2,1 Mo environ | costumes de la photo souvenir : 18 000 à 33 000 triangles toutes coupes comprises, formes de visage, une pose |
| `ressources/modeles/photographe1880.glb` (hors Git, #654) | 1 438 860 octets | photographe de 1880 : 22 620 triangles, 5 gestes |
| `ressources/modeles/chambre1880.glb` (hors Git, #654) | 685 108 octets | chambre en bois : 9 766 triangles (dont 3 872 pour le voile et ses 4 formes), 8 pièces, 5 gestes |
| `public/modeles/objets.glb` | 125 600 octets | 1 820 triangles, 15 matières, une forme par nœud (les 6 `FORMES`), autour de l'origine |
| `public/images/<forme>.svg` | moins de 1 Ko chacun | dessins des fiches et du carnet, un par forme |

## Mesures (10/12, partie 2)

Serveur d'essai local (Caddyfile du dépôt), Chrome sans écran avec le processeur graphique du poste (Intel intégré) :

- build : 3,25 Mo, dont le moteur `vendor-babylon` 2 814 696 octets (653 Ko compressé), JavaScript du jeu 35 Ko
  (`index` 28 Ko, `monde` 5,5 Ko, `chargement` 1,4 Ko), CSS 9,5 Ko, modèles 378 Ko (52 Ko transférés
  en zstd depuis #385) ;
- chargement à 20 Mbit/s : écran de chargement aussitôt, « Entrer » actif en **1,6 s** (ordinateur et téléphone) ;
- ordinateur (1280 × 800) : **60 i/s** en qualité « haute » ;
- téléphone émulé (812 × 375, processeur ralenti 4 fois) : **30 i/s** (le plafond) en qualité « basse ».

Lot 2, partie 2 (10/12, voyage « marché puis village », même méthode, cache du navigateur désactivé) :

- build : JavaScript du jeu `index` 40 Ko (lecture de la configuration, carnet du voyage, catalogue des deux scènes),
  `objets.glb` 126 Ko (6 formes) ;
- à 20 Mbit/s : « Entrer » actif en **0,7 s** ; passage au village (de « Partir » à « Entrer » actif) en **0,1 s** sur
  ordinateur, **0,2 s** sur téléphone (moteur et formes déjà chargés : seul `village.glb` se télécharge) ;
- village : **60 i/s** sur ordinateur (« haute »), **30 i/s** (le plafond) sur téléphone émulé en « basse ».

Non mesuré : un vrai téléphone (premier affichage sur le wifi, i/s en qualité Auto).

## Ferry-boat : « Passer la traversée » et embarquer à plusieurs (#527)

Recette du porteur en prod (0.35.0) : seul, « Passer la traversée » le ramenait au départ ; à deux, un seul traversait,
sur un bateau vide, puis revenait au départ.

- **Cause à plusieurs** : chaque appareil avait son propre bateau, animé seulement pour son joueur. Les autres le
  voyaient marcher sur l'eau (position reçue, posée au niveau du sol) pendant que leur bateau restait à quai, et
  chacun accostait à sa propre heure.
- **Seul** : non reproduit dans le bac à sable ni dans une vraie session (« Jouer seul », lancement `?nv=`, au clic,
  à la touche E, au toucher, aller et retour, dev et build) : « Passer » dépose bien sur le quai d'en face. La fin
  d'une traversée passe désormais par `finDeTraversee()` (testée). **À revérifier en prod sur le téléphone du porteur.**
- **Un bateau pour l'équipe** (`src/logique/ferry.js`, état partagé `ferry` : `{ depuis, par, passagers, lance, depart,
  fin, destination }`, relu sans confiance par `lireFerryCommun()`) : le premier qui monte lance le bateau, qui part
  dans **8 s** (`ATTENTE_DEPART`) ; les joueurs restés à quai à moins de **10 m** du passeur (`PORTEE_INVITATION`) sont
  invités (panneau « Léa part en ferry-boat vers… dans N s · Monter à bord », annonce), et peuvent aussi monter par le
  passeur. Le lanceur seul a **« Partir »** (départ tout de suite) puis **« Passer »**, qui accélère le trajet de
  **tout le bateau** (#676). Bateau en route ou qui attend en face : « déjà parti, attends son retour » ; 8 places
  (`PLACES`, deux par rang derrière le tendelet), au-delà : « complet ».
- **Même bateau partout** : chacun anime son bateau à l'horloge commune (`api.horloge`) d'après `depart` et `fin` ;
  à bord, chacun à sa place (`placeABord()`), les autres passagers montrés sur le pont (`monde.placeABord()`, plus sur
  l'eau) ; un joueur resté à quai voit le bateau partir avec eux (`monde.traverser(…, { passager: false })`). À
  l'accostage ou au « Passer » du lanceur, tous descendent en face, côte à côte selon leur rang (`departDuRang()`).
  Mouvements réduits à plusieurs : on attend le départ à bord, puis on descend tout de suite en face.
- **Seul** : inchangé (départ immédiat, « Passer » au bouton, E ou Entrée).
- **Tests** (`tests/ferry-equipe.test.js`) : lancer, rejoindre (deux passagers dans l'état partagé, places
  distinctes sur le même bateau), refus (parti, en face, complet, déjà à bord), « Partir » et « Passer » du lanceur seul,
  arrivée de chacun en face, « Passer » seul posé en face, état abîmé ignoré, textes et boutons du panneau.
- Essais : `?debug` → `worldtrip.ferry()` (bateau de l'équipe, mon nom, horloge). Manifeste **0.36.0**. Socle et
  librairie : rien.

## Boutons de la voix rangés dans le HUD (#528)

Recette du porteur en prod (0.35.0) : à plusieurs, « Parler » et « Couper le son » flottaient au milieu de l'écran.

- **Cause** : depuis la disposition arcade de #513, ils restaient dans une zone à part (`.wt-voix`) placée en absolu
  au-dessus du joystick (tactile) ou du bouton d'action : au milieu de l'écran en paysage, sur la scène en portrait.
- **Correctif** : « Écouter », « Parler » et « Couper les voix » (« Couper le son » avant #676) sont des boutons du HUD (`.wt-hud__boutons`, avant
  « Menu ») : icône + libellé sur ordinateur, icône seule de 44 px sur téléphone (libellé = nom accessible et
  infobulle) ; bulle de paroles, barrée quand les voix sont coupées (`aria-pressed`, CSS). « Léa parle… » passe avec les infos
  du HUD, sous la mission. En portrait, ils prolongent la colonne des boutons sous l'avatar ; en paysage, la ligne.
  Le compte à rebours « Parler · 5 s » reste dans le libellé (lu, et visible sur ordinateur ; sur téléphone, le bouton
  passe à la couleur d'accent pendant l'enregistrement).
- **Tests** (`tests/voix-hud.test.js`, faux DOM) : boutons dans `.wt-hud__boutons` et hors d'une zone flottante, icône
  et libellé, cachés seul et visibles à plusieurs, libellés selon l'état, plus de `.wt-voix` en absolu, bouton caché
  du HUD vraiment caché. Manifeste **0.37.0**. Socle et librairie : rien.

## Petits réglages : dézoom jusqu'à la vue de dessus, barre de progression, durée du gain (#525)

Recette du porteur en prod (19/12) : la vue d'ensemble de #521 ne suffit pas pour se repérer, il faut dézoomer plus.

- **Dézoom jusqu'à une vue de dessus** (`src/logique/camera.js`, `src/logique/qualite.js`) : recul maximal porté à
  **90 m en « haute », 75 m en « moyenne », 55 m en « basse », 40 m en « minimale »** (avant : 30, 30, 20, 14 m).
  La caméra monte comme avant jusqu'à la vue d'ensemble (0,9 rad à 30 m, `DISTANCE_ENSEMBLE`), puis jusqu'à
  `TANGAGE_DESSUS` (1,25 rad, environ 72° sous l'horizontale) au recul maximal (`tangageVue()`, deux montées douces).
  Petites scènes (marché, village) : le recul maximal est borné par le plus grand côté de `plan.limites`, jamais sous
  30 m (`reculMaximal(cran, etendue)`) : pas de vide autour.
- **Brume** : elle ne borne plus le recul. Au-delà du recul « net » (`reculNet()`, 60 % du début de la brume, la
  règle de #521), la brume et la distance d'affichage reculent d'autant (`decalageBrume()`, appliqué à chaque image
  par `monde.js`, seulement quand il change) : le personnage reste net, et le décor dessiné autour de lui garde à peu
  près la même étendue. Sur les grandes villes (`plan.vue` 7 depuis #593), le décalage est nul dans tous les crans. Jeu ordinaire : rien ne change (fluidité de #520). Vue plongeante : le cadre couvre moins de sol au loin
  qu'une vue à hauteur d'homme.
- **Barre de progression** (#513) : les segments « à faire » gardent leur fond sombre et prennent un liseré clair
  (`--nv-sable-100` mêlé de transparence) : visibles sur un décor clair comme sombre.
- **Durée du gain** (#513) : une seule source, `--wt-duree-gain` (styles.css), lue par l'animation CSS et par
  `exploration.js` (`dureeCss()`, `src/logique/score.js`, 600 ms si la variable manque). `DUREE_GAIN` disparaît.
- **Rotation au doigt** (`FACTEUR_TOUCHER` 0,5, #521) : gardée telle quelle, à confirmer sur un vrai téléphone
  (réglage de sensibilité du menu en appoint).
- **Tests** : `tests/camera.test.js` (montée douce jusqu'à la vue de dessus, avec un recul maximal de 90 et de 40 m),
  `tests/qualite.test.js` (reculs par cran, petites scènes, brume décalée et personnage net en `vue` 1 et 3),
  `tests/ambiance.test.js` (matin brumeux), `tests/score.test.js` (durée lue depuis la feuille de style, liseré sans
  couleur en dur). Manifeste **0.38.0**. Socle et librairie : rien.

## Missions à plusieurs : indices pour toute l'équipe (#530)

Recette du porteur en prod (19/12) : seul, on demande un indice pendant une mission ; à plusieurs, rien ne le proposait
dans le HUD (Lou n'accompagnait que le voyage seul, jusqu'à #691) et le coût ne valait que pour celui qui l'avait demandé.

- **Socle : rien.** Les indices d'équipe existaient (#259, `x-navinum.epreuve.indices.equipe` déjà posé sur les étapes) :
  le serveur compte l'indice une fois, au joueur qui le demande, et le publie dans `etat.epreuve.indices`
  (rang de l'étape → `[{ texte, joueur, a }]`).
- **Consignes d'équipe du HUD** (`consignesDeLEquipe()`, `src/logique/equipe.js`) : pendant une mission de l'équipe,
  une ligne « Besoin d'aide ? Un indice pour l'équipe : −5 XP chacun. » et un bouton **« Indice · −5 XP »** pour
  chaque joueur, où qu'il soit. Le dernier indice révélé de l'étape remplace l'offre : « Indice de Tom : … »
  (« Ton indice : … » pour celui qui l'a demandé). Plus d'indice : « Pas d'indice pour cette étape. », sans
  bouton. Le bouton « Indice » du panneau d'étape reste et marche pareil. La ligne se replie depuis #592.
- **Montré à toute l'équipe** : `missionDuGroupe()` rend aussi `indicesPar` (`[{ texte, joueur }]`) ; un indice
  nouveau est annoncé à chacun (« Indice de Tom : … ») et s'ajoute au panneau d'étape ouvert, avec qui l'a demandé.
- **Coût compté une fois pour l'équipe** : les règles de `mission.terminee` lisent `indicesEquipe` (indices de tout le
  groupe pour l'épreuve en cours, contrôlé par le serveur) au lieu de `indices` (ceux du joueur) :
  `max(10, total × 15 − indicesEquipe × 5)`, bonus de 20 XP et « Mission sans indice » si `indicesEquipe == 0`.
  Chaque joueur perd 5 XP par indice de l'équipe, comme s'il l'avait demandé seul ; seul, `indicesEquipe` =
  `indices` (rien ne change). Avant, celui qui n'avait rien demandé gardait bonus et médaille.
- **Tests** : `tests/missions-equipe.test.js` (auteurs des indices, ligne et bouton d'indice des consignes),
  `tests/Functional/JeuWorldTripVoyageAPlusieursTest.php` (l'indice de Tom coûte aussi à Léa : 40 XP chacun, pas de
  bonus ni de médaille « sans indice »). Manifeste **0.39.0**.

## Carte : lieux nommés, coéquipiers, « Aller près de » (#529)

Recette du porteur en prod après le Sprint 17 : on ne situait pas les halles sur la carte, et à plusieurs on ne voyait
pas où étaient les autres.

- **Lieux nommés**, lus dans le plan de la scène (`lieuxDeLaCarte()`, `src/logique/carte.js` ; arrêts d'une ligne depuis #556) : `lieux` du voyage
  rapide (découverts en plein, à découvrir en pointillé et en italique), embarcadères du ferry (`ferry.embarcaderes[].passeur`,
  rond turquoise, nom du bateau) et `reperes` facultatifs (`[{ id, nom, x, z }]`, losange ; Marseille n'en déclare
  pas). Sur la carte agrandie, les noms s'écrivent à 12 px sous leur repère ; un nom qui en chevaucherait un autre est
  sauté (`nomsLisibles()` : découverts d'abord, puis embarcadères et repères, puis à découvrir) et revient quand on
  rapproche. Mini-carte : repères sans noms. Survol : le nom en infobulle (`<title>`). Le plan reste caché aux
  lecteurs d'écran : la liste « Voyage rapide » en tient lieu.
- **Coéquipiers** : une pastille à la couleur de leur rang (`--nv-joueur-<n>`) avec leur initiale
  (`pastillesCoequipiers()`), sur la mini-carte (ramenée au bord, en pointillé, s'il est hors du cadre :
  `pastilleDansCadre()`) et sur la carte agrandie, qui suit leurs déplacements chaque seconde. La mienne reste la flèche en jouant seul ; à plusieurs, une
  pastille à ma couleur, avec un bec du côté où je regarde (#766). Noms écrits dessous sur la carte agrandie (« Toi » pour moi).
- **« Aller près de <joueur> »** : section « Équipe » de la carte agrandie, un bouton par coéquipier de la destination.
  Arrivée (`pointPres()`, `src/logique/equipe.js`) : derrière lui, sinon à sa droite, à sa gauche, devant, à 1,5 m,
  atteinte **en marchant depuis lui** (`avancer()` ne traverse aucun obstacle) : jamais dans l'eau (obstacle de mer),
  un mur, un quartier fermé, ni de l'autre côté d'un quai ; tourné vers lui. Aucun point libre (il est sur l'eau) :
  « Pas de place près de Tom pour l'instant. ». Fondu au noir de 200 ms (`.wt-fondu`), **aucun avec les mouvements
  réduits**. Refusé (bouton grisé avec la raison) pendant ma traversée du ferry (la carte ne s'ouvre pas), quand il est
  à bord d'une traversée en route, et moins de 5 s après la précédente (`rejoindrePermis()`, `DELAI_REJOINDRE`) ;
  revérifié à la fin du fondu. Un coéquipier parti (estompé) n'a pas de bouton.
- **Décisions** (porteur absent) : bouton seulement depuis la carte agrandie (pas depuis la liste de l'équipe du HUD,
  qui n'a pas de boutons ; les petites scènes, sans carte, n'en ont pas besoin) ; délai de 5 s ; pas
  de repère ajouté à Marseille (« Noailles et ses halles » est déjà un lieu).
- **Tests** : `tests/rejoindre.test.js` (lieux lus depuis le plan, halles et embarcadères de Marseille, noms sans
  chevauchement, pastilles et bord du cadre, point d'arrivée marchable : quai et eau, ruelle, quartier fermé, sur
  l'eau ; règles du bouton). Manifeste **0.40.0**. Socle et librairie : rien.

## Sprint 18 : fusion des tickets #527, #528, #525, #530, #529 et #532

Les tickets du Sprint 18 sont fusionnés dans une seule branche. Chaque section ci-dessus garde la version du manifeste
de son ticket ; après la fusion, le manifeste passe en **0.41.0**, une version mineure au-dessus de la plus haute
(0.40.0, #529). Le build commité est régénéré une seule fois, après toutes les fusions.

### Dernier indice pris par un coéquipier (relecture du Sprint 18)

Avant, quand un coéquipier prenait le dernier indice de l'étape, le bouton « Indice · −5 XP » restait affiché chez
les autres jusqu'à leur clic, qui répondait « Pas d'autre indice ». Désormais, chaque indice publié dans l'état de la
partie porte `reste` (librairie 0.74.0) : quand le dernier indice révélé a `reste` à 0 (`plusDIndice` de
`missionDuGroupe()`), le bouton disparaît chez tous les joueurs. La ligne garde le texte de l'indice, suivi de
« (plus d'autre indice) ». Un serveur qui ne donne pas `reste` laisse le bouton comme avant. Test :
`tests/missions-equipe.test.js`.

## Ferry-boat : l'invitation répond sur téléphone (#535)

Remontée de partie : la bulle « Léa part en ferry-boat vers… · Monter à bord » s'affichait chez un coéquipier sur
téléphone, mais le bouton ne réagissait pas.

- **Panneau ouvert** : un panneau (passeur, carte, carnet, dialogue) est un `<dialog>` modal, qui rend le reste de la
  page inerte : la bulle restait visible mais ne recevait pas le toucher. Désormais, pas d'invitation ni de retour
  d'embarquement dans la bulle tant qu'un panneau est ouvert (`bulleFerry()`, `src/logique/ferry.js`) : ils
  reviennent à la fermeture si le bateau attend encore. La bulle du passager (à bord) reste.
- **Panneau du passeur** (choix : le garder ouvert plutôt que le refermer sous les doigts du joueur, qui le lit) : à
  plusieurs, une ligne y dit, mise à jour à chaque image, si le bateau de l'équipe attend à ce quai (« Le bateau de
  Léa attend à quai : départ dans N s. « Monter à bord » t’y fait monter. »), s'il est complet ou parti
  (`attenteAuPasseur()`). « Monter à bord » y rejoint ce bateau.
- **Retour au toucher** : bouton désactivé et libellé **« Embarquement… »** jusqu'à la réponse de l'état partagé (au
  plus 15 s, puis la bulle redevient active), même pour un bateau lancé depuis le passeur. Réussite : **« Tu es à
  bord · départ dans N s vers… »** (texte du passager à quai, lanceur compris). Refus (déjà parti, complet, relu
  après coup si l'état a changé pendant l'écriture) : la raison est affichée dans la bulle (bordure corail) pendant
  6 s, et annoncée. Échec d'écriture (réseau, serveur) : « Embarquement non enregistré » et **« Réessayer »** pendant
  15 s, puis l'invitation revient. `monterAuFerry()` (`src/groupe.js`) rend l'issue (`'ecrit'`, `'rien'`, `'echec'`),
  traduite par `issueEmbarquement()`.
- **Tests** (`tests/ferry-invitation.test.js`) : pas d'invitation sous un panneau, « Embarquement… » désactivé,
  « Départ dans N s », refus affichés et effacés, « Réessayer » après un échec, ligne du passeur mise à jour.
  Manifeste **0.41.1**. Socle et librairie : rien.

## Téléphone en paysage : coins Navinum en haut à gauche pendant le jeu (#538)

> Remplacé par l'en-tête commun (#704) : il n'y a plus de colonne des coins.

Recette du porteur : sur téléphone couché, le portail et le plein écran restent **en haut à gauche, l'un sous
l'autre**, comme dans tous les jeux (règle commune du thème), au lieu de passer à droite sous l'avatar pendant
l'exploration (#513). Le HUD tient sur une ligne entre cette colonne et l'avatar ; les **boutons de zoom + et −**
reviennent au bord droit, à mi-hauteur, au-dessus du joystick (vérifié en 812 × 375 et 640 × 360). La mini-carte, en
bas à gauche, reste sous la colonne des coins. Manifeste **0.41.2**. Socle et librairie : rien.

## Ferry-boat sur téléphone : bulle en bas (#539)

À bord, sur téléphone, le joystick est caché et la bulle descend en bas de l'écran (classe `wt-jeu--a-bord`). Le bouton « Continuer » et
son rappel (« 18 s ») ont été retirés en #676 : la barre du trajet les remplace.

## Creux du relief et jambes coupées au bord du quai (#522)

Suite de #512 (recette du porteur, 20/12).

- **Creux isolés** : hors du bassin portuaire, 13 creux du relief d'aujourd'hui (99 points de la grille de 10 m,
  jusqu'à 5 m sous le niveau de la mer) faisaient des trous d'eau dans le modèle et des murs invisibles (la « mer »
  arrête le personnage). Les plus grands : derrière la Bourse (fouilles du port antique, 34 points, entre les maisons
  du quartier de 1880), autour du bassin de carénage (43 points en quatre creux), à l'ouest du Panier (17 points) ;
  puis quatre petits creux (Panier, bas de la Canebière, derrière le quai du Port, Rive-Neuve). Sept nouvelles
  règles `relief` d'`outils/ign/1880.json` les relèvent à 1,2 m (zones déclarées, jamais dans le bassin). Restent
  sous le niveau de la mer, hors du polygone du bassin, onze points au ras de l'eau (voisins du bassin) : c'est le
  bord de l'eau, laissé tel quel (le mur du quai et sa bande de #514 y passent).
- **Jambes coupées au bord du quai** : le modèle dessine la terre à 1,2 m au moins jusqu'au mur du quai, mais le
  relief marché, interpolé sur des cases de 10 m entre un point de terre et un point de mer, descendait jusqu'à
  0,4 m : le personnage (et Lou, les PNJ, les autres joueurs) paraissait enfoncé jusqu'aux genoux. Le terrain binaire
  porte désormais dans son en-tête le **sol minimal de la terre** (`SOL_MIN`, en dm, à la place du mot réservé : un
  ancien fichier vaut 0, sans effet) ; `hauteurSol()` ne descend jamais sous ce sol au-dessus du niveau de la mer
  (`NIVEAU_MER`, 0,4 m) : la mer reste la mer, et l'arrêt au bord ne change pas.
- **Tests** : `tests/creux.test.js` (aucun point du relief sous le niveau de la mer hors du bassin, sauf voisin du
  bassin ; 92 creux sans le correctif), `tests/bord-quai.test.js` (près du bord des quais, sur 6 distances, le
  personnage libre a les pieds à 1,2 m au moins ; 658 points enfoncés sans le correctif), `tests/terrain.test.js`
  (sol minimal lu dans l'en-tête, gardé par l'assemblage des quartiers, la mer intacte).
  Ressources régénérées et republiées (modèles et terrains des trois quartiers). Manifeste **0.41.2**. Socle et
  librairie : rien.

## Caméra et obstacles posés sur le relief (#523)

La caméra traversait les étals du quai des Belges et les piliers et étals des halles de Noailles : ces obstacles
(étals, piles, charrettes, réverbères, bornes, tonneaux, piliers, objets des emplacements) ont des hauteurs **comptées
depuis le sol**, comme pour le personnage (`obstaclesAuSol()`), alors que la caméra calcule en altitude du monde. Sur
le relief, ils restaient en partie ou tout entiers « sous terre » pour elle (un réverbère de 4,3 m posé à 18 m).

- **Règle** (générique, toute scène) : un obstacle dont le bas est à 0 ou plus est posé sur le sol ; pour la caméra,
  `obstaclesPourCamera(obstacles, sol)` (`src/logique/camera.js`) le relève de l'altitude du sol à son centre, une fois
  par liste (pas à chaque image : aucun coût par image). Un obstacle au bas négatif (polygone d'un terrain : bâtiment,
  bord de quai, de -1000 m à son haut absolu) et la mer restent tels quels. Le personnage garde la liste d'origine.
  Petite scène (sol plat à 0) : rien ne change.
- **Terrains** : le format ne garde d'un polygone que son haut, absolu. Les étals des halles (polygones de
  `outils/ign/marche.json`, haut de 1,4 m depuis le sol) sont donc écrits avec le sol à leur centre ajouté
  (`obstacles_marche()`, `outils/ign/terrain.py`). Terrain Q1 régénéré (`python3 outils/ign/terrain.py`, sans Blender)
  et publié en local, à publier au déploiement ; Q2, Q3 et l'extrait de l'essai sont identiques.
- **Bords des quais** (#514) : polygones au haut absolu, déjà pris en compte par la caméra depuis #518. Comme le point
  visé est à 1,5 m au-dessus du personnage et que la caméra est toujours au-dessus de lui, elle ne passe pas sous le
  niveau du quai : vérifié par les tests, rien à changer.
- **Tests** (`tests/obstacles-poses.test.js`) : obstacles relevés (boîte, cercle, polygone posé ; terrain, mer et petite
  scène intacts), étal sur un relief à 18 m et étal du quai des Belges (extrait versionné) qui arrêtent une caméra
  basse et la laissent passer en vue plongeante, balayage du quai des Belges (jamais dans un étal, un réverbère ni un
  bord de quai, jamais sous le quai), bande du quai, et sur les vrais terrains (sautés s'ils sont absents) : étals des
  halles à 1,4 m au-dessus du sol, piliers posés, caméra jamais dans un pilier ni un étal depuis les allées.
  Manifeste **0.41.2**. Socle et librairie : rien.

## Lot 8, partie 1/8 : Bordeaux, chaîne IGN, quartiers et terrain (#551)

Deuxième grand voyage, « Bordeaux vers 1880 » (#548), par la chaîne de Marseille rendue commune aux villes. C'est encore
la ville **d'aujourd'hui** : la reconstitution (#552), les monuments (#553, #554), le tramway (#555), la carte (#556) et
les missions (#557) viennent ensuite.

- **Chaîne** : `outils/blender/ville.py` construit toutes les grandes scènes ; `marseille.py` (avec son marché et ses
  halles) et `bordeaux.py` sont ses lanceurs, `outils/ign/villes.py` décrit ce qui change. Marseille reconstruite par
  la nouvelle chaîne donne les mêmes octets. Détail et mode d'emploi : `outils/README.md`.
- **Scène** `src/scenes/bordeaux/plan.json` : origine sur le quai devant la place de la Bourse, altitudes comptées
  depuis la Garonne. `enPreparation` jusqu'à #557 : ouverte par `?scene=bordeaux` seulement, sans être proposée dans l'admin. Mêmes ambiances, même portée de vue et mêmes crans de qualité que Marseille.
- **Cinq quartiers**, dont Saint-André (cathédrale et tour Pey-Berland) à part : son poids, ajouté à Saint-Michel, en
  ferait un quartier plus lourd que tous ceux de Marseille.
- **Garonne** : quais 3 à 4 m au-dessus de l'eau, seize grands voiliers au mouillage en aval du pont (couleur de l'eau :
  partie 2/8).
- **Pont de pierre** praticable d'une rive à l'autre (17 arches, 14,6 m de large), redessiné par la partie 3/8 (#553).
- **Moteur du jeu : rien** (`src/logique/`, `src/scene/` : commentaires seulement) ; `tests/bordeaux.test.js` vérifie
  qu'aucun nom de Bordeaux n'y entre.
- **Tests** (`tests/bordeaux.test.js`, terrains écrits par Python depuis l'extrait versionné, donc joués aussi en CI) :
  poids au plus ceux de Marseille, scène absente du schéma, quartier de chaque monument, quai plat jusqu'au bord et
  bord infranchissable tout le long des deux rives, traversée du pont à pied image par image, parapets, bord du
  contour, fonctions de la chaîne. Manifeste **0.42.0**. Socle et librairie : rien.

| Quartier | Détaillé | Allégé | Terrain |
|---|---|---|---|
| `q1` Le cœur du port | 6,1 Mo | 2,0 Mo | 76 Ko (1 448 obstacles) |
| `q2` Les Chartrons | 3,5 Mo | 1,0 Mo | 48 Ko (803 obstacles) |
| `q3` Saint-Michel et le pont | 9,9 Mo | 3,2 Mo | 121 Ko (2 737 obstacles) |
| `q4` La Bastide | 4,4 Mo | 1,3 Mo | 92 Ko (905 obstacles) |
| `q5` Saint-André | 2,5 Mo | 0,7 Mo | 29 Ko (588 obstacles) |

En tout 35,0 Mo publiés (Marseille : 30,8 Mo pour ses trois quartiers).

Mesures du 22/12 (`outils/mesure/parcours.mjs --angle gl`, carte intégrée Intel ADL GT2, 5 s par étape, 3 s en portrait, plafonds de 60
et 30 i/s ; un vrai téléphone reste à essayer) :

| Série | i/s | Carte graphique | Processeur | Appels | Triangles | Textures |
|---|---|---|---|---|---|---|
| Bordeaux, ordinateur 1920 × 1080, haute | 60 | 7,9 à 12,0 ms | 4,5 à 7,4 ms | 198 à 385 | 270 à 446 k | 79 Mo |
| Marseille, idem | 60 | 10,7 à 12,6 ms | 11,3 à 14,5 ms | 315 à 636 | 346 à 469 k | 87 Mo |
| Bordeaux, téléphone approché 812 × 375, basse | 30 | 2,0 à 4,5 ms | 1,1 à 1,4 ms | 44 à 71 | 27 à 121 k | 38 Mo |
| Marseille, idem | 30 | 3,2 à 4,8 ms | 2,0 à 3,6 ms | 40 à 150 | 70 à 160 k | 47 Mo |
| Bordeaux, portrait 375 × 812, basse | 30 | 1,8 à 4,1 ms | 1,2 à 1,5 ms | 40 à 61 | 32 à 102 k | 38 Mo |

## Lot 8, partie 2/8 : Bordeaux, reconstitution de 1880 et quais de la Garonne (#552)

La ville de la partie 1 est ramenée à 1880. **Chaque écart à l'IGN est une règle de `outils/ign/bordeaux/1880.json`**, avec
sa raison et ses sources (liens dans `LICENCE-GRAPHISMES.md`) ; ce qui n'a pas été trouvé y est marqué `provisoire` : c'est
un dessin plausible, à ne jamais présenter comme un fait dans un texte du jeu.

- **Quais** : quai vertical de 906 m (1846-1854) entre deux cales de 100 m, devant la Douane et devant l'Entrepôt, puis
  207 m aux Chartrons ; ailleurs des berges pavées en pente, envasées au pied. Le personnage descend jusqu'au bord de
  l'eau et s'y arrête. Haut du quai régulier, à 3 ou 4 m au-dessus de l'eau. Aucun hangar (aucun n'est daté
  d'avant 1880) ; les tentes et baraques légères des vues anciennes sont venues avec #584 (plus bas).
- **Rive droite** : la rive des Queyries est ramenée de 70 à 110 m vers l'est (vasières comblées depuis), bordée d'un rang
  de maisons et de prés ; gare d'Orléans et ses voies ; **passerelle** de 1860, dessinée au loin (on n'y marche pas).
- **Ôtés** : monument aux Girondins, pavillons des quais et des Quinconces, hangars, îlots récents de La Bastide et de La
  Benauge (140 bâtiments). 471 immeubles récents gardent leur parcelle, à la hauteur de leurs voisins d'avant 1880.
- **Sur les quais** (`outils/blender/bordeaux.py`) : cinq trois-mâts et cinq grues le long des quais verticaux, gabares,
  pontons et appontements, barriques, sacs, charrettes, bornes ; grande chèvre de levage et réverbères, d'après une
  eau-forte de Maxime Lalanne (1873) et une peinture d'Alfred Smith (liens dans `LICENCE-GRAPHISMES.md`) ; fontaine des
  Trois Grâces (1869) place de la Bourse ; aux Quinconces, en terre battue, promenades plantées et statues de Montaigne et
  de Montesquieu.
- **Pour la suite** : `rails` d'id `tramway` porte le tracé des Quinconces à Saint-Michel par le pont (#555) ; les navires à
  quai sont dans `bateaux.json`, clé `amarres` (#558).
- **Eau limoneuse** : `couleurs.eauPropre: true` dans le plan ; le thème du musée ne la rend plus turquoise. C'est le seul
  changement du moteur du jeu (`src/scene/monde.js`). Marseille : mêmes octets.
- **Tests** (`tests/bordeaux.test.js`) : sources et `provisoire` de chaque règle, 906 m, 100 m et 207 m, bâtiments ôtés et
  gardés, hauteurs, pente et bord des cales, haut de quai régulier et aucun trou dans le sol, rails hors des murs et de
  l'eau, navires dans l'eau et qui ne se touchent pas, fonctions de la chaîne. Manifeste **0.43.0**. Socle et librairie :
  rien.

| Quartier | Détaillé | Allégé | Terrain |
|---|---|---|---|
| `q1` Le cœur du port | 6,5 Mo | 2,1 Mo | 98 Ko (1 753 obstacles) |
| `q2` Les Chartrons | 3,6 Mo | 1,1 Mo | 50 Ko (834 obstacles) |
| `q3` Saint-Michel et le pont | 10,1 Mo | 3,4 Mo | 121 Ko (2 763 obstacles) |
| `q4` La Bastide | 4,2 Mo | 1,3 Mo | 88 Ko (814 obstacles) |
| `q5` Saint-André | 2,5 Mo | 0,7 Mo | 29 Ko (588 obstacles) |

En tout 35,9 Mo publiés, **2,6 % de plus** que la partie 1 (35,0 Mo).

Mesures du 22/12 (`outils/mesure/parcours.mjs --scene bordeaux --angle gl --mesure 5`, carte intégrée Intel ADL GT2, plafonds de
60 et 30 i/s, séries l'une après l'autre ; un vrai téléphone reste à essayer) : la fluidité ne bouge pas.

| Série | i/s | Carte graphique | Processeur | Appels | Triangles | Textures |
|---|---|---|---|---|---|---|
| Ordinateur 1920 × 1080, haute, partie 1 | 60 | 8,1 à 11,9 ms | 4,1 à 7,4 ms | 198 à 385 | 270 à 447 k | 79 Mo |
| Idem, partie 2 | 60 | 8,2 à 12,5 ms | 5,5 à 8,2 ms | 215 à 407 | 280 à 476 k | 79 Mo |
| Téléphone approché 812 × 375, basse, partie 1 | 30 | 2,0 à 4,5 ms | 1,2 à 1,5 ms | 44 à 71 | 27 à 122 k | 38 Mo |
| Idem, partie 2 | 30 | 2,1 à 4,6 ms | 1,6 à 1,9 ms | 43 à 74 | 28 à 127 k | 38 Mo |
| Portrait 375 × 812, basse, partie 1 | 30 | 1,8 à 3,9 ms | 1,1 à 1,4 ms | 40 à 62 | 33 à 103 k | 38 Mo |
| Idem, partie 2 | 30 | 1,7 à 3,9 ms | 1,6 à 1,8 ms | 41 à 60 | 37 à 103 k | 38 Mo |

## Lot 8, partie 3/8 : Bordeaux, monuments faits à la main (1) (#553)

Cinq monuments dessinés à la main, dans leur état de 1880, à la place des volumes de l'IGN : **un script chacun** dans
`outils/blender/monuments/`, nommé par la section `monuments` de `outils/ign/bordeaux/1880.json` (sources, emprises, ce qui
est `provisoire`). Le vocabulaire classique qu'ils partagent (colonnes, frontons, balustrades, croisées, combles brisés,
statues) est dans `ordonnance.py`.

- **Place de la Bourse** : hôtel de la Bourse, hôtel des Fermes et pavillon central ; arcades, deux étages sous pilastres,
  corniche, balustrade, combles d'ardoise ; pavillons à fronton et lanternon.
- **Grand-Théâtre** : douze colonnes corinthiennes, douze statues de 2,3 m, degrés de 1848, galeries latérales.
- **Colonnes rostrales** : 21 m, quatre proues chacune, la Navigation au nord et le Commerce au sud.
- **Porte Cailhau** : 35 m, montrée restaurée ; **on passe dessous à pied**.
- **Pont de pierre** : dix-sept arches de brique à bandeaux de pierre, médaillons, corniche à modillons, candélabres, et les
  deux pavillons de l'octroi, démolis en 1954.
- **Dessin plausible** (`provisoire`, à ne jamais présenter comme un fait) : sujets des frontons et façades arrière de la
  Bourse, combles et arrière du théâtre, sens des proues et matière des statues des colonnes, bout du pont où se trouvait
  l'octroi (placé côté Bastide).
- **Chaîne** : `reparti` range un monument étendu case par case ; `pont` lui confie un pont de `ponts`. Marseille : mêmes
  octets. Moteur du jeu, socle et librairie : rien.
- **Tests** (`tests/bordeaux.test.js`, sans Blender) : sources, aucun bâtiment gardé sous un monument, pièces infranchissables,
  passage sous la porte Cailhau, accès aux monuments depuis le quai, faces valides, textures déclarées, hauteurs, douze
  colonnes et douze statues, dix-sept arches, budget de triangles. Manifeste **0.44.0**.

| Monument | Triangles, détaillé | Triangles, allégé |
|---|---|---|
| Place de la Bourse | 24 568 | 400 |
| Grand-Théâtre | 11 352 | 174 |
| Colonnes rostrales | 4 064 | 84 |
| Porte Cailhau | 2 891 | 132 |
| Pont de pierre et octroi | 10 826 | 2 638 |

| Quartier | Détaillé | Allégé | Terrain |
|---|---|---|---|
| `q1` Le cœur du port | 9,3 Mo | 2,2 Mo | 97 Ko (1 758 obstacles) |
| `q2` Les Chartrons | 3,6 Mo | 1,1 Mo | 50 Ko (834 obstacles) |
| `q3` Saint-Michel et le pont | 10,5 Mo | 3,3 Mo | 121 Ko (2 763 obstacles) |
| `q4` La Bastide | 4,8 Mo | 1,3 Mo | 88 Ko (816 obstacles) |
| `q5` Saint-André | 2,5 Mo | 0,7 Mo | 29 Ko (588 obstacles) |

En tout 39,8 Mo publiés (partie 2 : 35,9 Mo). Quartier le plus lourd : 10,5 Mo, contre 11,7 Mo à Marseille.

Mesures du 22/12, mêmes conditions que la partie 2 (un vrai téléphone reste à essayer) : la fluidité ne bouge pas.

| Série | i/s | Carte graphique | Processeur | Appels | Triangles | Textures |
|---|---|---|---|---|---|---|
| Ordinateur 1920 × 1080, haute | 60 | 8,2 à 12,1 ms | 5,3 à 9,5 ms | 215 à 445 | 279 à 522 k | 83 Mo |
| Téléphone approché 812 × 375, basse | 30 | 2,3 à 5,0 ms | 1,4 à 1,9 ms | 45 à 95 | 31 à 162 k | 42 Mo |
| Portrait 375 × 812, basse | 30 | 1,9 à 4,0 ms | 1,5 à 1,9 ms | 44 à 72 | 42 à 130 k | 42 Mo |

## Lot 8, partie 4/8 : Bordeaux, monuments faits à la main (2) et silhouettes au loin (#554)

Cinq autres monuments, même chaîne que la partie 3/8 : un script chacun dans `outils/blender/monuments/`, une entrée de
`monuments` dans `outils/ign/bordeaux/1880.json`. Le vocabulaire gothique (baies à remplage, roses, contreforts, pinacles,
gâbles, flèches à crochets, arcs-boutants) est dans `gothique.py`.

- **Porte de la Grosse Cloche** : 40 m, deux tours rondes, cloche de 1775 à jour dans son arche, horloge de 1759 au sud et cadran
  solaire au nord ; **on passe dessous à pied**.
- **Flèche Saint-Michel** : 114,6 m, isolée devant l'église ; flèche refaite par Abadie (1860-1869), six prélats aux contreforts.
- **Gare d'Orléans**, rive droite : façade de 1852 à deux pavillons et demi-rosace, halle de fer et de verre, ailes à arcades.
  Les rails de 1880 partent maintenant du bout de la halle.
- **Tour Pey-Berland** : clocher isolé de la cathédrale, Notre-Dame d'Aquitaine dorée (1863), 66 m.
- **Cathédrale Saint-André** : nef unique, deux flèches de 81 m au nord, deux tours au sud, chœur à arcs-boutants et chapelles.
- **Dessin plausible** (`provisoire`, à ne jamais présenter comme un fait) : fond des arches basses de la flèche ; charpente de la
  halle et bout de la gare côté voies ; façade ouest, flanc sud de la nef et sacristies de la cathédrale. La grille de la cour de
  la gare n'est pas dessinée. Les églises Saint-Michel et Saint-Éloi gardent le volume de l'IGN.
- **Silhouettes au loin** : la brume cachait tout au-delà de 480 m (240 m en qualité basse ; 1 120 et 700 m depuis #593) ; or la flèche se voyait de tout le
  port. `silhouette: true` range la version allégée du monument dans `ressources/modeles/bordeaux-lointain.glb` (« lointain » du
  plan). Le jeu la montre à partir du quart de la brume, la rapproche à cette distance (`silhouette()` de
  `src/logique/lointain.js`) : la brume la voile donc comme le vrai monument au moment de l'échange. Elle est dessinée au fond de
  la profondeur (`gl.depthRange`), derrière les maisons ; ses murs descendent sous le sol, l'horizon coupe leur pied. Trois
  monuments : flèche, tour Pey-Berland, cathédrale. Marseille : mêmes octets, Notre-Dame-de-la-Garde inchangée.
- **Tests** : `tests/bordeaux.test.js` (hauteurs, six prélats, passage sous la Grosse Cloche dans les deux sens, accès à pied
  aux cinq monuments, budget des dix monuments, silhouettes publiées) et `tests/lointain.test.js` (relais, direction, profondeur).
  Manifeste **0.47.0**. Socle et librairie : rien.

| Monument | Triangles, détaillé | Triangles, allégé |
|---|---|---|
| Porte de la Grosse Cloche | 3 228 | 192 |
| Flèche Saint-Michel | 9 362 | 274 |
| Gare d'Orléans | 5 154 | 66 |
| Tour Pey-Berland | 6 107 | 154 |
| Cathédrale Saint-André | 23 950 | 1 102 |

| Quartier | Détaillé | Allégé | Terrain |
|---|---|---|---|
| `q1` Le cœur du port | 9,4 Mo | 2,2 Mo | 107 Ko (1 897 obstacles) |
| `q2` Les Chartrons | 3,6 Mo | 1,1 Mo | 53 Ko (877 obstacles) |
| `q3` Saint-Michel et le pont | 11,6 Mo | 3,4 Mo | 133 Ko (2 931 obstacles) |
| `q4` La Bastide | 5,5 Mo | 1,3 Mo | 91 Ko (856 obstacles) |
| `q5` Saint-André | 4,7 Mo | 0,8 Mo | 30 Ko (634 obstacles) |

En tout 44,4 Mo publiés, silhouettes (69 Ko) et carte comprises. Le quartier le plus lourd, `q3`, touche au plafond de
Marseille (11,7 Mo) : **il n'y reste presque plus de place** pour un décor de plus.

Mesures du 23/12, mêmes conditions que la partie 3, cinq étapes de 5 s (un vrai téléphone reste à essayer). La fluidité tient ;
seule baisse, 57 i/s place Saint-Michel sur ordinateur en qualité haute.

| Série | i/s | Carte graphique | Processeur | Appels | Triangles | Textures |
|---|---|---|---|---|---|---|
| Ordinateur 1920 × 1080, haute | 57 à 60 | 10,9 à 13,1 ms | 7,0 à 13,2 ms | 243 à 490 | 319 à 559 k | 93 Mo |
| Téléphone approché 812 × 375, basse | 30 | 2,2 à 5,2 ms | 2,3 à 3,0 ms | 50 à 105 | 31 à 168 k | 53 Mo |
| Portrait 375 × 812, basse | 30 | 2,4 à 4,1 ms | 2,1 à 2,5 ms | 56 à 73 | 46 à 130 k | 53 Mo |

## Lot 8, partie 5/8 : tramway à chevaux, une ligne à plusieurs arrêts (#555)

La traversée du ferry-boat (#492, #527, #535, #539) devient le **véhicule de la scène** : un bateau entre deux quais
(`ferry` du plan) ou une voiture sur rails qui dessert plusieurs arrêts (`vehicule`). `lireVehicule()` rend les deux sous la
même forme ; embarquement, état partagé, bulles et panneaux sont communs et ne changent que de mots (`MOTS_FERRY`,
`MOTS_LIGNE`). Aucun nom de Bordeaux dans le moteur. **Le ferry de Marseille ne change pas** : ses tests sont intacts.

- **Plan** : `vehicule` = `{ nom, passeur, apparence, histoire, vitesse (m/s, 2 à 15, 9 par défaut), trace: [[x, z], …],
  arrets, desserte }` ; un arrêt = `{ id, nom, passeur: { x, z, angle }, arrivee: { x, z, angle } }`. Facultatifs (#811) : `court` (« Le tramway »)
  et `jusqua` d'un arrêt (« jusqu’aux Quinconces »). La voiture s'arrête sur
  le tracé, à la hauteur du cocher ; un arrêt incomplet, en double ou à plus de 12 m du tracé est ignoré, et il en faut deux.
  `desserte` = `{ <niveau>: [ids] }` : arrêts desservis à un niveau de difficulté, tous si le niveau n'y est pas. Couleurs
  facultatives : `couleurs.voiture`, `voitureBois`, `voitureToit`, `voitureFer`, `cheval`, `crin` (et `voitureReservoir`, #662).
  `traction` (#662) : `chevaux` par défaut, `automotrice`, ou `vapeur` (un bateau, #756, avec `dureeMax` et `lou`). Une scène avec un `ferry`
  garde son ferry.
- **Bordeaux** : Quinconces, Place de la Bourse, Pont de pierre, Saint-Michel, sur les rails de `1880.json` (un test compare
  les deux tracés), 138 s d'un bout à l'autre. En **Découverte**, les deux arrêts du cœur du port.
- **Cocher** : un par arrêt, bouton « Monter ». Son panneau propose les arrêts et leur durée ; un arrêt d'un quartier fermé
  est grisé avec la mission qui l'ouvre.
- **Seul** : « Passer » (#676) et **« Descendre à … »**, au prochain arrêt où la voiture peut encore freiner. Elle roule
  à vitesse constante entre deux manœuvres de 5 s : le trajet raccourci se confond avec le premier, sans saut. Mouvements
  réduits : on descend tout de suite à l'arrêt choisi.
- **À plusieurs** : une seule voiture, 8 places, l'arrêt est celui du lanceur (`vers` dans l'état partagé `ferry`, jamais de
  confiance). Le panneau d'un coéquipier annonce cette voiture et cache le choix de l'arrêt.
- **Voiture** (`src/scene/vehicule.js`) : caisse vitrée, plate-forme arrière découverte pour les joueurs, deux chevaux au trot,
  un cocher à son poste en route. Posée sur le relief par ses deux essieux ; à l'arrêt, un obstacle pour le personnage et la
  caméra ; en route, elle traverse les piétons, comme le bateau.
- **Plausible, jamais présenté comme un fait** (#549) : arrêts intermédiaires, forme et couleurs de la voiture, absence
  d'impériale, nombre de chevaux. Le texte du cocher dit seulement « tirée par des chevaux ».
- **Tests** : `tests/ligne.test.js` (plan, niveau, trajet sans saut de position ni de cap, descente en route, quartier fermé,
  équipe, textes, places, relief) et `tests/bordeaux.test.js` (sur les vrais terrains : la voiture ne touche rien d'un bout à
  l'autre dans les deux sens, cochers et descentes libres). Partie à deux : `tests/parties/specs/worldtrip.spec.js`.
  Manifeste **0.45.0**. Socle et librairie : rien.
- **Ombres** : un porteur d'ombre est redessiné à chaque image où qu'il soit. PNJ, passeurs et véhicule sont donc éteints quand
  ils sont tout entiers dans la brume (`horsDeVue()`, `src/logique/personnages.js`) ; rien ne change à l'écran.

Mesures du 23/12, mêmes conditions que la partie 3 (un vrai téléphone reste à essayer). Le processeur monte de 2 à 3 ms sur
ordinateur près de la ligne (cochers, voiture) ; la fluidité tient.

| Série | i/s | Carte graphique | Processeur | Appels | Triangles |
|---|---|---|---|---|---|
| Ordinateur 1920 × 1080, haute (Bourse, Quinconces, Chartrons, Saint-Michel) | 60 | 10,3 à 11,7 ms | 7,7 à 11,5 ms | 314 à 433 | 297 à 469 k |
| Téléphone approché 812 × 375, basse (Bourse, Quinconces, Chartrons ; avant l'extinction au loin) | 30 | 3,1 à 5,1 ms | 2,1 à 2,7 ms | 60 à 105 | 58 à 167 k |

## Lot 8, partie 6/8 : Bordeaux, carte, plaques de rue, voyage rapide et quartiers à ouvrir (#556)

Comme Marseille (#492), par les mêmes écrans : tout tient dans le plan de la scène, `plaques.json` et `1880.json`.

- **Carte** : `python3 outils/ign/carte.py bordeaux` dessine `images/bordeaux-carte.webp` (0,48 Mo, 1,25 px par mètre : la
  scène est quatre fois plus étendue que Marseille ; `carte.echelle` de `villes.py`). En plus des rues, du fleuve et des
  bâtiments : sols sans pavés, pont de pierre, passerelle et voies ferrées ; plus sombre hors du contour, où l'on ne va pas.
  Celle de Marseille garde les mêmes octets.
- **Ligne du véhicule** sur la mini-carte et la carte agrandie : trait et arrêts nommés (`traitDeLigne()`, type `arret` de
  `lieuxDeLaCarte()`), lus dans `vehicule` du plan et limités aux arrêts du niveau (`?niveau=decouverte` : deux). Un ferry n'a
  pas de trait. Un lieu d'un quartier fermé garde son repère mais pas son nom, qui se mêlait à celui du quartier (vaut aussi
  pour Marseille).
- **Voyage rapide** : 13 lieux, au moins un par quartier, tous libres sur les vrais terrains ; trois repères seulement nommés
  (Saint-Pierre, Saint-Louis, passerelle).
- **Quartiers** (`ouvreApres`) : les Chartrons ouverts dès l'arrivée (#745 ; avant, après une mission) ; Saint-Michel et le pont, La Bastide (décision du porteur,
  21/12) et Saint-André (proposition) après deux. Sans mission dans la destination, tout est ouvert (#557 les apporte).
- **Noms de 1880** : section `rues` de `outils/ign/bordeaux/1880.json`. Chaque rue renommée depuis a sa source et sa raison
  (cours Victor-Hugo : cours des Fossés ; quai Richelieu : quai de Bourgogne…). Sans source, le nom d'aujourd'hui est gardé,
  sans `sources` ; sans doute postérieur à 1880, il est retiré (`nom` nul, #584). `absentes` : voies ouvertes depuis, sans
  plaque. **Tout reste à valider** (`provisoire`).
- **Plaques** : 418 carrefours (375 depuis #584, qui retire 28 noms trop récents). Pas de plaque hors du contour ni dans l'eau ; un poteau qui tomberait sur les rails est posé
  à côté, et le mobilier laisse libres les arrêts du tramway.
- **Tests** : `tests/bordeaux.test.js` (carte, lieux sur les vrais terrains, ouverture des quartiers, tramway et voyage rapide
  refusés vers un quartier fermé, ligne par niveau, sources des rues, plaques à jour) et `tests/carte.test.js` (plan à contour,
  pont, poteaux hors des rails). Manifeste **0.46.0**. Socle et librairie : rien.

## Lot 8, partie 7/8 (1/2) : Bordeaux, la ville et le carnet (#557)

Ce que le voyage demande à la scène ; les personnages, les objets et les missions sont dans la partie 2/2, ci-dessous.

- **Marché des Capucins** : la halle métallique ne date que de 1881 (service du patrimoine de Bordeaux Métropole, source `capucins` de
  `1880.json`). Les deux halles d'aujourd'hui et leur annexe sont ôtées ; la place est ouverte, avec huit étals de légumes de
  part et d'autre d'une allée. Nombre et place des étals : **dessin plausible**. Ils sont faits de boîtes seulement
  (`etal_leger()` de `outils/blender/bordeaux.py`) : ceux de Marseille auraient fait passer `q3` au-dessus de son plafond.
- **Carnet** : neuf pages de monuments (textes validés par le porteur, #557), trois en Découverte (la porte Cailhau est au niveau 2 depuis #745) ; `medailles` : « Premiers pas à
  Bordeaux » et « Bordeaux 1880 ». Le nom vient du plan depuis #574, rien n'est en dur dans `monuments.js`.
- **Niveaux** : les quartiers `q3` à `q5` portent `niveaux: ["explorateur"]`. Au niveau 1, on va du cœur du port aux Chartrons (`q2`, ouvert depuis #745).
- **Emplacements** : douze de plus, pour les deux niveaux. Deux ont été déplacés : `quai-amont` était à moins d'un mètre des rails
  du tramway ; `quai-de-la-douane` était devant la Bourse, il est maintenant sur le quai de ce nom.
- **Formes d'objets** : `billet`, `baril`, `plan`, `fagot`, `barrique` (tableau des formes plus haut), dans `objets.glb`, commun à toutes
  les scènes : elles ne pèsent sur aucun quartier.
- **Tests** : `tests/bordeaux.test.js` (place ouverte, étals et allée, chaque emplacement dans son quartier et hors des rails, niveaux) et
  `tests/monuments.test.js` (neuf pages, quatre en Découverte, médaille par niveau). Manifeste **0.54.0**. Socle et librairie : rien.

## Lot 8, partie 7/8 (2/2) : Bordeaux, les missions (#557)

Le parcours **« Bordeaux vers 1880 »** (`bordeaux-1880`) du jeu de données : 8 personnages, 6 objets et 6 missions, textes validés par
le porteur le 23/12, le 28/12 (#745) et le 31/12 (#852), repris mot pour mot. La scène n'est plus `enPreparation` : elle est proposée dans l'admin.

| Mission (`id`) | Niveau | Personnage | Étapes | Quartier |
|---|---|---|---|---|
| Le premier tramway (`premier-tramway-decouverte`) | 1 | Jules | collecte (billet, #811), quiz (colonnes) | q1 |
| Le chai du négociant (`chai-du-negociant`) | 1 | Monsieur Delmas | dialogue, collecte (barrique), quiz | q2 |
| Lever de rideau (`lever-de-rideau`) | 1 | Madeleine | quiz (Grand-Théâtre), mini-jeu (rattraper les costumes, #850) | q1 |
| Le gabarrier et la marée (`gabarrier-decouverte`) | 2 | Pierrot | collecte (baril), quiz devant le plan du bassin | q1 |
| Les jambes du sonneur (`jambes-du-sonneur`) | 2 | Barnabé | quiz (tour Pey-Berland), quiz, mini-jeu (grimper sonner la cloche, #852) | q5 |
| La cloche de la ville (`cloche-de-la-ville`) | 2 | Baptiste | dialogue, collecte (panier), quiz (flèche) | q3 |

- **Deux moitiés de ville (#745)** : le nord au niveau 1 (Quinconces, Chartrons, place de la Comédie), le sud puis la rive droite au niveau 2 (quai de
  la Douane, porte Cailhau, tour Pey-Berland, Grosse Cloche, Saint-Michel). Avant, le niveau 2 repassait devant les Quinconces pour aller aux Chartrons.
  L'ordre de la liste est celui du trajet : c'est celui que le jeu conseille. Un identifiant garde la progression du joueur : `gabarrier-decouverte`
  n'a donc pas changé de nom en passant au niveau 2.
- **Pierrot** n'est plus déclaré qu'une fois, sur `quai-amont`, au niveau 2. L'emplacement `pres-du-pont` reste libre. Le fagot de merrain ne sert
  plus à une mission : il se découvre pour le carnet.
- ⚠️ **Mise à jour d'un site installé** : importer le manifeste, puis recharger le jeu de données. Le rang des missions change : une mission de Bordeaux
  commencée avant #821 est à recommencer ; depuis, elle garde ses réglages et continue, vérifié avec #852 (y mettre à jour le site hors des heures de visite, une équipe en pleine partie serait gênée). Les missions réussies
  restent, mais un joueur qui avait fini l'ancien niveau 1 doit y faire les deux missions ajoutées pour ouvrir le niveau 2. Le texte de la médaille
  « Premiers pas à Bordeaux » (3 monuments au lieu de 4) se reporte à la main s'il est déjà en base.
- **Fluidité au niveau 1** (28/12, téléphone simulé 812 × 375, cran « basse », processeur ralenti 4 fois) : 29 à 30 i/s aux Quinconces, aux Chartrons, devant la
  tonnellerie et place de la Comédie (plafond : 30), 50 Mo de textures ; mêmes valeurs qu'au niveau 2, la 3D affichait déjà ce quartier. Vrai téléphone à essayer.
- **Un événement par ville** : `evenementMonuments` du plan, `monuments.decouverts` pour Marseille (inchangé : rien à reporter dans
  l'admin d'un site installé) et `monuments.decouverts.bordeaux`. Les règles ne lisent pas `scene`, que le serveur ne contrôle pas
  (#477) : avec un seul événement, Bordeaux donnerait la médaille de Marseille. Une scène sans `evenementMonuments` n'envoie rien.
  **Nouvelle ville à monuments** : son événement dans le plan, dans `events` du manifeste, et une règle par niveau.
- **Ville par ville** : l'événement part quand les monuments de **cette** ville sont complets, sans attendre le reste du voyage, et le
  carnet compte de même ce qui manque pour la médaille. Ville finie, d'autres non : « Tous les monuments de « … » sont dans
  ton carnet. »
- **Médailles** : « Premiers pas à Bordeaux » (3 monuments, niveau 1) et « Bordeaux 1880 » (9, niveau 2).
- **Reste à faire** : la description et le détail des niveaux (`DIFFICULTES`, écran de chargement) ne parlent que de Marseille, durée
  comprise ; des textes valables pour les deux villes sont proposés dans #557.
- **Tests** : `JeuWorldTripBordeauxMissionsTest` (chaque mission jouée contre le serveur, faisable quand vient son tour ; code commun avec
  Marseille dans `tests/Traits/MissionsWorldTripTrait.php`), `JeuWorldTripGamificationTest` (médailles de chaque ville),
  `tests/monuments.test.js` (une ville après l'autre dans un même voyage). Manifeste **0.55.0**. Socle et librairie : rien.

Mesures du 23/12, sans puis avec les personnages, les objets et les missions (même séance, carte intégrée Intel, `parcours.mjs --angle gl
--mesure 5`, plafonds de 60 et 30 i/s ; pour « avec », une copie du script ouvrait le lancement du parcours). Étapes : Bourse,
Quinconces, Chartrons, Saint-Michel.

| Série | i/s | Processeur | Carte graphique | Appels |
|---|---|---|---|---|
| Ordinateur 1920 × 1080, haute, sans | 55 à 60 | 13,9 à 16,6 ms | 10,7 à 13,5 ms | 311 à 477 |
| Idem, avec | 53 à 60 | 14,1 à 16,7 ms | 10,2 à 13,1 ms | 390 à 552 |
| Téléphone approché 812 × 375, basse, sans | 30 | 3,2 à 3,7 ms | 3,5 à 5,3 ms | 77 à 109 |
| Idem, avec | 30 | 3,7 à 4,0 ms | 3,5 à 5,3 ms | 81 à 109 |

Les personnages coûtent peu (0,3 ms au plus sur ordinateur, 0,6 ms sur téléphone approché). Mais **sur ordinateur, Bordeaux dépasse déjà
sans eux les 16,7 ms** d'une image à 60 i/s devant la Bourse (15,0 ms au plus mesurés pour #558) ; le même jour, Marseille est à 11,6 ms au quai des
Belges, comme sa référence. Cause non cherchée. Quartier `q3` : 11,62 Mo pour un plafond de 11,67 (aucun modèle ne change).

## Lot 8, partie 8/8 : Bordeaux, vie de la ville (#558)

La vie de Marseille (#494), adaptée à une ville quatre fois plus étendue, et le tramway qui circule. Tout est dans le plan de la
scène ; aucun nom de Bordeaux dans le moteur. **Marseille ne change pas** : sans `ecart`, sa foule est répartie comme avant.

- **Passants** : `vie.ecart` (m) met un passant tous les `ecart` m de chaque trajet, et **seuls les plus proches de la caméra** se
  voient, dans la limite du cran (32 / 20 / 12 / 6). La rue où l'on est vit, les autres ne coûtent rien. Bordeaux : 25 trajets
  dans les cinq quartiers, environ 370 habitants. Costumes : les silhouettes de Marseille (#493), décision du porteur du 22/12
  (#549), à remplacer dès qu'une source bordelaise datée est trouvée.
- **Circuits** (`vie.circuits`) : `{ id, forme, points, largeur, vitesse, nombre }`, `forme` parmi `fiacre`, `charrette`, `omnibus` (#757), `gabare`
  et `voilier` (`FORMES_CIRCUIT`). Le véhicule suit la ligne à droite, fait demi-tour au bout et revient de l'autre côté, à
  `largeur` m. Au plus 10 / 7 / 4 / 2 à la fois selon le cran, les plus proches. Bordeaux : 9 circuits à terre (fiacres sur les
  quais, le pont, l'esplanade, La Bastide et Saint-André ; charrettes de barriques aux Chartrons, aux Salinières et à la Monnaie),
  3 sur le fleuve. Comme les passants, ils ne parlent pas au joueur, qui les contourne depuis #784.
- **Navires à quai** : `vie.amarres` (`{ nom, ampleur, mat }`) fait tanguer ceux que pose le lanceur de la ville (gabares,
  trois-mâts), comme les barques et voiliers ; `mat` met une flamme en haut du grand mât. Un vapeur est au mouillage.
- **Tramway sans joueur** (`src/logique/ronde.js`) : il va d'arrêt en arrêt et marque une pause à chacun (`vehicule.pause`, 14 s par
  défaut). Un joueur à moins de 12 m du cocher le retient. Au terminus, l'attelage change de bout **sans être vu** : si la
  caméra le montre, il attend. Après un trajet, il repart de l'arrêt où l'on est descendu. À plusieurs, chacun a sa ronde, comme
  sa foule ; la voiture d'un trajet de l'équipe reste la même pour tous.
- **Voyageurs** (`vehicule.voyageurs`, apparences de `voyage.js`) : six habitants assis dans la caisse, sur dix places
  (`BANQUETTES`). Les huit places des joueurs, sur la plate-forme, restent libres.
- **Figurants** (`src/scene/figurants.js`) : voyageurs, cochers et matelots sont posés une fois (os tournés dans le jeu, aucun modèle
  à republier), puis figés en géométrie : ni squelette ni animation. De loin, tous les voyageurs tiennent en trois maillages.
- **Mouvements réduits** : passants, véhicules et bateaux immobiles, le tramway reste à son arrêt.
- **Plausible, jamais présenté comme un fait** (#549) : formes du fiacre, de la charrette, de la gabare et du voilier, trajets,
  costumes.
- **Obstacle qui va et vient** : `avecObstacle()` (`src/logique/grille.js`) ajoute la voiture arrêtée sans refaire la grille des
  milliers d'obstacles de la ville.
- **Tests** : `tests/ronde.test.js` (ronde, attente, demi-tour hors de vue, reprise, banquettes), `tests/vie.test.js` (boucles sans
  saut, bornes, plus proches), `tests/grille.test.js` et `tests/bordeaux.test.js` (sur les vrais terrains : trajets et tours complets
  libres, hors des rails, des arrêts et des lieux ; bateaux dans l'eau, au large des autres). Manifeste **0.48.0**. Socle et
  librairie : rien.

Mesures du 23/12 (`outils/mesure/parcours.mjs --scene bordeaux --angle gl --mesure 5`, carte intégrée Intel, plafonds de 60 et
30 i/s, sans et avec la vie de la ville : `?sansvie` ; un vrai téléphone reste à essayer). Étapes : Bourse, Quinconces, Chartrons,
Saint-Michel.

| Série | i/s | Carte graphique | Processeur | Appels | Triangles | Textures |
|---|---|---|---|---|---|---|
| Ordinateur 1920 × 1080, haute, sans | 60 | 10,1 à 11,8 ms | 8,0 à 11,5 ms | 319 à 442 | 301 à 486 k | 87 Mo |
| Idem, avec | 60 | 10,8 à 12,2 ms | 10,8 à 15,0 ms | 311 à 477 | 340 à 525 k | 91 Mo |
| Téléphone approché 812 × 375, basse, sans | 30 | 3,1 à 5,1 ms | 2,1 à 2,5 ms | 61 à 105 | 59 à 168 k | 46 Mo |
| Idem, avec | 30 | 3,6 à 5,4 ms | 3,0 à 3,7 ms | 77 à 109 | 75 à 172 k | 51 Mo |

Sur ordinateur, la vie de la ville ajoute environ 3 ms de processeur, qui approche des 16,7 ms d'une image à 60 i/s : la suite
(#557) devra le surveiller. La cause de ces 3 ms n'est pas isolée : masquer passants, véhicules et mouettes pendant la mesure ne les
rend pas.

## Niveaux de difficulté, partie 1/2 : contenu de Marseille par niveau (#573)

> Depuis #697, `decouverte` s'appelle « 1 · Premiers pas » et `explorateur` « 2 · Toute la ville » : seuls les noms montrés ont changé.
> Dans les sections plus anciennes, « Découverte » et « Explorateur » désignent ces deux identifiants. Comment ils se suivent :
> « Deux niveaux en progression (#697) ».

Deux niveaux déclarés dans `x-navinum.difficultes` (`DIFFICULTES` de `outils/schema.js`) : `decouverte` (par défaut) et
`explorateur`. **Chaque élément dit à quels niveaux il appartient**, là où il est déclaré : `niveaux: ["explorateur"]` ; absent
ou vide, il est de tous les niveaux.

- **Dans le plan de la scène** : `quartiers`, `lieux`, `reperes`, `monuments`, `emplacements`, `ferry.embarcaderes`,
  `vehicule.arrets` (une ligne garde aussi sa `desserte`, #555). Un ferry-boat privé d'un de ses quais disparaît.
- **Dans la configuration** : `pnj`, `objets`, `missions` (cases à cocher dans l'admin, rien de coché : tous). Le formulaire
  masque un champ facultatif absent d'une valeur enregistrée : écrire `niveaux: []` pour que les cases s'affichent. Une version courte
  d'une mission est **une autre mission**, avec son `id` : les progrès restent séparés. 8 missions par destination, tous niveaux
  compris. Deux personnages de niveaux différents peuvent partager un emplacement.
- **Un quartier absent emporte ce qui s'y trouve** (lieux, repères, arrêts, personnages et objets), même sans `niveaux`.
- **Monument vu de loin** : `vue: { lieu, niveaux, depuis }`. À ces niveaux il est découvert au lieu `vue.lieu`, et sa page dit « Vu
  depuis le quai des Belges ». `vue.lieu` est un lieu **réservé à ces niveaux** : ailleurs, la découverte se fait sur place. Une page
  gagnée à un niveau reste acquise aux autres, et ne renvoie pas l'événement de la médaille.
- **Code** : `contenuDuNiveau(destination, plan, niveau)` et `planDuNiveau(plan, niveau)` (`src/logique/niveaux.js`). `lireVoyage()`
  donne à chaque destination `scene` (plan complet : 3D, et mémoire, qui garde le **rang** des lieux) et `plan` (réduit au niveau :
  carte, lieux, monuments, véhicule). Un nouveau lieu s'ajoute donc **à la fin** de `lieux`, quel que soit son niveau. `ouvreApres`
  ne compte que les missions du niveau, et ne ferme rien après le premier (#697) ; l'épreuve d'une mission garde son rang dans la configuration.
- **Marseille, Découverte** : quartier q1 seul, 5 personnages, 4 objets, le ferry-boat, 4 monuments (halles de Noailles ; hôtel de
  ville, au lieu « Devant l'hôtel de ville » ; fort Saint-Jean et Notre-Dame-de-la-Garde vus de loin). **Explorateur** : le
  contenu d'avant, à l'identique.
- **Points de vue à revoir** (captures du 23/12) : le fort Saint-Jean, à 900 m, était caché par la brume (décor affiché jusqu'à 480 m
  au mieux ; depuis #593, à peine visible sur ordinateur, toujours hors de vue sur téléphone) ; Notre-Dame-de-la-Garde est masquée par les immeubles de la place aux Huiles, mais se voit du quai des Belges et du
  quai du Port. Décision attendue dans #573.
- **Bord de la zone Découverte** : barrières et bulle, voir « Le niveau pendant le jeu » (#574, 2/2).
- **Tests** : `tests/niveaux.test.js`, `tests/carnet-null.test.js`. Manifeste **0.49.0**. Socle et librairie : rien.

## Niveaux de difficulté, partie 2/2 : missions et médaille de Découverte (#573)

Deux missions courtes dans le jeu de données (parcours `marseille-1880`), au niveau Découverte seulement, **3 indices par étape**, tout
au fond du port. Le niveau 2 n'a que des missions nouvelles (#697).

| Mission (`id`) | PNJ | Étapes |
|---|---|---|
| Le passeur de 1880 (`passeur-de-1880-decouverte`) | Marco | dialogue, puis traversée et quiz devant les jarres |
| Les courses du restaurateur (`courses-decouverte`) | Honoré | collecte de la caisse de poissons de roche ; dialogue (où vend-on le poisson à l'abri du soleil ?) |

- **Ajouter une mission : toujours à la fin de `missions`**, quel que soit son niveau. L'épreuve suit son rang : en insérer une avant
  les autres changerait celle des parties en cours. `id` : 30 caractères au plus.
- Une mission d'un niveau ne cite que des personnages et des lieux de ce niveau (Marco envoie chez Honoré, pas à la Consigne).
- **Une médaille par niveau**, sur `monuments.decouverts` : « Premiers pas à Marseille » (`si: difficulte == 'decouverte'`) et
  « Marseille 1880 » (`si: difficulte == 'explorateur'`). Le jeu envoie le niveau joué (`difficulte`), le serveur le borne aux
  niveaux proposés. « Première mission » et « Mission sans indice » : à tous les niveaux. Tout découvrir en Explorateur puis jouer
  Découverte n'ouvre aucune page nouvelle : pas d'événement, donc pas de « Premiers pas à Marseille ».
- ⚠️ **Mise à jour d'un site déjà installé** : l'import ajoute la médaille et sa règle, mais ne réécrit jamais une règle existante
  (#185) ; il la signale. Reporter à la main dans l'admin la condition `difficulte == 'explorateur'` sur la règle « Marseille
  1880 », sinon Découverte donne aussi cette médaille.
- Médaille citée dans le carnet : celle du niveau joué depuis #574 (`medailles` du plan).
- **Tests** : `tests/monuments.test.js` (une médaille par niveau, nombre de monuments de sa condition), `tests/missions.test.js` ;
  `JeuWorldTripMarseilleMissionsTest` (les deux missions jouées contre le serveur, chaque niveau jouable seul) et
  `JeuWorldTripGamificationTest` (médaille du niveau, Explorateur puis Découverte, mise à jour du manifeste). Manifeste
  **0.50.0**. Socle et librairie : rien.

## Choix du niveau, partie 1/2 : écran de chargement et mémoire (#574)

Le niveau se choisit sur l'écran de chargement, sous la barre, pendant que le décor se télécharge.

| Qui | Ce qu'il voit | « Entrer » |
|---|---|---|
| Seul | une carte par niveau proposé (image et phrase de la ville, nom, durée, « Au programme », #706 ; fermé ou « Terminé », #697) ; coché : le premier niveau ouvert pas encore fini à partir du dernier joué, sinon celui du musée | décor chargé : joue le niveau coché |
| Hôte | les mêmes cartes ; chaque choix part à l'équipe | fige le niveau pour toute la partie, puis entre |
| Coéquipier | les cartes en lecture seule, le choix de l'hôte en direct (annoncé aux lecteurs d'écran) | une fois le niveau figé : « Niveau choisi par l'hôte : … » |
| Un seul niveau proposé, destination suivante, page rechargée à plusieurs | une ligne : « Niveau : … » | comme avant |
| Voyage que le niveau ne change pas (marché, village) | rien | comme avant |

- **Code** : `src/logique/choix-niveau.js` décide de ce qu'il faut montrer (`vueDuNiveau()`, pur et testé), `src/ecrans/niveaux.js`
  l'affiche, `main.js` (`majNiveau()`, `choisirNiveau()`, `entrerAuNiveau()`) et `groupe.js` (`niveauDuGroupe()`, `reglerNiveau()`) le
  branchent. Si l'hôte part avant d'avoir figé, son remplaçant reçoit les cartes actives.
- **Un voyage par niveau** : `lireVoyage()` est appelé une fois par niveau déclaré ; changer de niveau change de voyage, sans rien
  recharger. `creerMonde()` charge les modèles de tous les niveaux, puis attend `contenu()` pour poser personnages, objets, véhicule
  et quartiers fermés. Une nouvelle donnée du monde qui dépend du niveau passe par `contenu()`.
- **Mémoire, version 6** (par ville depuis la version 7, #694) : `niveau`, le dernier joué **seul** (à plusieurs, la mémoire garde le voyage seul, comme avant). Elle est relue
  et écrite avec `jeu.complet`, le voyage de tous les niveaux réunis : jouer un niveau n'efface rien d'un autre. Une mémoire plus ancienne
  coche le niveau le plus complet dès qu'un lieu est visité, puisque tout le monde y jouait.
- **Mission en cours d'un autre niveau** : une note sous les cartes prévient qu'elle reprendra au début ; elle s'arrête à « Entrer ». Les
  missions réussies sont gardées.
- **Téléphone en paysage** : « Entrer » passe à droite de la barre de chargement, au-dessus des cartes. Ailleurs, il reste collé en bas quand
  un détail déplié dépasse l'écran. Avec les cartes, « Commandes » est replié.
- **Tests** : `tests/choix-niveau.test.js` ; partie à deux « #574 » de `tests/parties`. Manifeste **0.51.0**. Socle et librairie : rien.

## Le niveau pendant le jeu, partie 2/2 (#574)

- **Bord de la zone** : un quartier absent du niveau (`niveaux` du plan) reste visible, mais il est barré comme un quartier fermé, et
  aucune mission ne l'ouvre. Bulle : « Au niveau 2 · Toute la ville, le voyage continue par ici. », sans « Voir sur la carte ». Si le musée ne
  propose pas ce niveau : « Le voyage s'arrête ici. » `quartiersHorsNiveau()` (`src/logique/niveaux.js`) donne ces quartiers ;
  `quartiersIci()` (`main.js`) distingue `fermes` (une mission les ouvre : carte, véhicule) et `barres` (ceux-là et les absents :
  obstacles, barrières, bulle).
- **Carte, mini-carte, voyage rapide** : les lieux du niveau seulement. Un quartier absent n'y est ni hachuré ni cité : il n'est pas
  « fermé », il ne s'ouvrira pas.
- **Capsule et carnet** : objets, missions et monuments du niveau ; une page gagnée à un autre niveau y reste découverte. Les XP sont
  ceux de tout le voyage, tous niveaux réunis.
- **Médaille du carnet** : `medailles: [{ nom, niveaux }]` du plan, le même nom que dans la règle du manifeste (vérifié par les tests).
  Une scène à monuments sans `medailles` : « Encore 2 monuments à découvrir. » Carnet complet : « Tous les monuments sont dans ton
  carnet. », sans dire la médaille gagnée, puisque des pages venues d'un autre niveau ne la donnent pas (#573). Elle est annoncée
  quand Navinum la rend.
- **Menu** : « Niveau : 1 · Premiers pas », sans bouton pour en changer ; rien si le niveau ne change rien au voyage (marché, village).
- **Mission jouée seul** : sa partie est réglée au niveau joué entre `creer()` et `demarrer()` (`commencerMission()`), pour que
  `mission.terminee` soit jugé à ce niveau. Un niveau que le musée ne propose pas (`?niveau=`) n'empêche pas de jouer : la mission
  compte alors au niveau par défaut.
- **Tests** : `tests/niveaux.test.js` (bord), `tests/monuments.test.js` (médaille), `tests/partie-niveau.test.js` (mission seul) ; la
  partie à deux « #574 » vérifie le rappel du menu. Manifeste **0.52.0**. Socle et librairie : rien.

## Bordeaux, finitions 1/2 : tentes et baraques des quais, noms de rues retirés (#584)

- **Tentes et baraques** : section `abris` de `outils/ign/bordeaux/1880.json` (forme, place, taille, sources), dessinées par
  `outils/blender/bordeaux.py`. D'après la photographie de la place de la Bourse (fonds Bertrand, 1865-1881) : deux grandes tentes de
  toile alignées sur le quai et une baraque de planches en amont. D'après l'eau-forte de Lalanne (1873) : un long abri ouvert près de
  la chèvre de levage. Tailles, places exactes, matière du toit et marchandises de l'abri : **dessin plausible** (`provisoire`).
- **Légères** : fondues dans le lot de leur case, donc aucun appel de dessin de plus. Volumes à **une seule face**, tournée vers le
  dehors (classe `Volume`) : recto verso, l'envers assombri par l'occlusion cuite se voyait à travers la toile, en taches.
- **28 voies sans nom** : nom d'aujourd'hui sans doute donné après 1880, ancien nom non trouvé. `"nom": null` dans `rues` : la voie
  reste tracée sur la carte (mêmes octets), sans nom ni plaque. Une plaque demande deux noms : 43 carrefours de moins (375 au lieu de
  418) ; le cours de Gourgue, qui ne croisait que l’une d’elles, n’a plus de plaque.
- **Poids** : `q1` passe de 9,37 à 9,39 Mo ; `q3` ne grossit pas (11,62 Mo pour un plafond de 11,67). Marseille : rien ne change.
- **Tests** (`tests/bordeaux.test.js`) : abris à leur place, solides, hors des rails et de l'eau, à 5 m au moins de tout ce qui se
  visite, sans autre objet dedans, et dont on fait le tour ; voies sans nom sans plaque, mais tracées. Manifeste **0.56.0**. Socle et
  librairie : rien.

Mesures du 23/12, avant puis après, dans la même séance (`parcours.mjs --angle gl --mesure 5`, carte intégrée Intel, plafonds de 60 et
30 i/s ; deux séries alternées sur ordinateur, une sur téléphone approché ; « Tentes » : étape d'essai, debout au départ, face à elles).

| Étape | Appels avant → après | Processeur avant | Processeur après |
|---|---|---|---|
| Bourse, ordinateur 1920 × 1080, haute | 470 → 470 | 14,9 et 15,0 ms | 13,6 et 13,9 ms |
| Tentes, idem | 498 → 498 | 14,6 et 14,6 ms | 13,2 et 15,8 ms |
| Quinconces, idem | 477 → 477 | 13,8 et 14,1 ms | 11,3 et 13,5 ms |
| Bourse, téléphone approché 812 × 375, basse | 109 → 109 | 3,4 ms | 3,4 ms |
| Tentes, idem | 96 → 96 | 3,2 ms | 3,1 ms |
| Quinconces, idem | 98 → 99 | 2,9 ms | 3,1 ms |

Aucun surcoût visible : les écarts, dans les deux sens, sont ceux d'une série à l'autre (jusqu'à 2,6 ms sur ordinateur).

## Bordeaux, finitions 2/2 : vagues (#584)

- **Défaut** (depuis #520) : les cartes de vagues et d'écume sont des `RawTexture`, bornées par défaut. Hors de leur premier motif, elles
  étiraient les pixels de leur bord : eau lisse, traits blancs vers x ou z = 0 à 6 m, écume en ligne blanche continue.
- **Correction** (`repeter()` de `src/scene/eau.js`) : vagues répétées dans les deux sens, écume le long du quai seulement. Forme, relief
  et vitesse des vagues : réglages de #520, inchangés.
- **Ce qui change** : l'eau de Bordeaux et de Marseille en cran « haute » (ordinateur par défaut, téléphone si le joueur le choisit). Les
  autres crans gardent l'eau du modèle ; la mer du village et du marché, d'une autre matière, ne change pas.
- **Tests** : `tests/eau-scene.test.js` monte l'eau sans affichage (`NullEngine`) et échoue sans la correction. Manifeste **0.57.0**. Socle
  et librairie : rien.

Mesures du 23/12, deux séries alternées avant et après (`parcours.mjs --angle gl --mesure 5 --qualite haute`, 1920 × 1080, carte intégrée
Intel ; « Bord de l'eau » : étape d'essai, debout sur le quai, face au fleuve). Appels de dessin et triangles identiques.

| Étape | Processeur avant | Processeur après | Carte graphique avant | Carte graphique après |
|---|---|---|---|---|
| Bordeaux, Bourse | 13,6 et 15,5 ms | 15,2 et 15,4 ms | 12,3 et 13,0 ms | 13,1 et 13,1 ms |
| Bordeaux, bord de l'eau | 11,0 et 11,5 ms | 11,2 et 10,6 ms | 10,1 et 9,9 ms | 10,2 et 10,1 ms |
| Marseille, quai des Belges | 11,6 et 13,2 ms | 11,5 et 13,2 ms | 11,6 et 12,5 ms | 11,7 et 12,5 ms |
| Marseille, ferry | 16,0 et 16,4 ms | 16,2 et 16,7 ms | 12,6 et 12,4 ms | 13,2 et 12,5 ms |

Aucun surcoût visible : les écarts sont ceux d'une série à l'autre.

## Branche de sprint du 23/12 : corrigé après relecture (#552, #557)

- **Textes des niveaux** (`DIFFICULTES`, `outils/schema.js`) : ils ne nommaient que Marseille, et l'écran de choix les montre aussi
  à Bordeaux. Ils valent maintenant pour les deux villes. Durées inchangées, calculées pour Marseille seulement.
- **Chartrons** : règle `ilot-recent-des-chartrons` de `outils/ign/bordeaux/1880.json`. Huit volumes d'un îlot des années 1990, que
  l'IGN ne date pas, gardaient 22 à 25 m derrière le quai ; ils prennent la hauteur de leurs voisins d'avant 1880 (clé `avant` de
  `retouches.py`). Seul le quartier `q2` est reconstruit.
- Manifeste **0.58.0**.

## Coéquipier d'une autre scène (#591)

- **Règle** : la position d'un coéquipier qui n'est pas dans la même scène n'est jamais dessinée. Le signal `pos` ne donnait que le
  rang de la destination, et un même rang désigne des villes différentes d'un voyage à l'autre ; il donne aussi l'id de la scène.
- L'entrée d'un joueur venu d'une autre ville est corrigée dans le socle (`docs/projet/interactifs.md`, #591), sans rien ici.
- Tests : `tests/equipe.test.js` ; à deux navigateurs, `tests/parties/specs/worldtrip.spec.js`. Manifeste **0.58.1**.

## Recette des niveaux et durées (#575)

Marseille jouée de bout en bout aux deux niveaux, seul puis à deux, par l'interface réelle (Chrome sans tête, 375 × 812, tactile),
contre un Navinum d'essai : toutes les missions, tous les monuments, les médailles de chaque niveau.

| Seul, tout le contenu du niveau | Découverte | Explorateur |
|---|---|---|
| Distance à pied | 1 490 m | 5 000 m |
| Texte affiché, hors pages de monuments | 1 170 mots | 2 170 mots |
| Pages de monuments | 300 mots | 600 mots |
| Traversées en ferry-boat | 1 | 3 |
| Étapes de mission | 4 | 13 |
| **Durée calculée** : moyenne (pressé à flâneur) | **18 min** (12 à 28) | **48 min** (32 à 76) |
| Durée annoncée alors (`DIFFICULTES`) | environ 20 min | environ 50 min |

Depuis #697, le niveau 2 a deux missions de moins : 15 à 20 min, puis 30 à 45 min annoncées. À remesurer avec des visiteurs.

- **Mesuré** : les distances (chemins du jeu, avec ses obstacles) et les mots, relevés pendant la partie. **Calculé** : la durée, d'après
  des vitesses supposées. Ce n'est pas la durée d'un visiteur : à confirmer par une vraie recette.
- **Hypothèses**, dans l'ordre pressé, moyen, flâneur : marche 4,6 (course), 3,4 et 2,2 m/s (pas) ; détours 0, 10 et 25 % ; lecture 230, 190
  et 150 mots/min ; pages de monuments aucune, la moitié, toutes ; 3, 4 et 5 s par panneau, plus 8, 12 et 20 s par question ;
  traversée passée ou entière (30 s). Trajet sans voyage rapide. À deux, les durées n'ont pas été calculées.
- **Défauts corrigés** : la fiche d'un objet était inaccessible pendant l'étape jouée devant lui, alors que la consigne et les
  indices demandent de la lire (« Lire la fiche ») ; à plusieurs, les boutons des consignes d'équipe (« Lancer », « Pas
  maintenant », « Je suis prêt »…) ne répondaient ni au doigt ni à la souris.
- **Tests** : `tests/etape-fiche.test.js`, `tests/consignes-equipe.test.js`. Manifeste **0.53.0**. Socle et librairie : rien.

## Tutoriel : les écrans et leur enchaînement (#581)

Des écrans courts, lus pendant que la destination charge (maquette de #531) : tutoriel, puis choix du niveau, puis « Entrer ».

- **Une seule fois par joueur** (`api.dejaVu`), lu ou passé : « Ta mission » à la première visite de chaque scène
  (`tuto:lieu:<scène>`), les commandes une fois pour tout le jeu, clavier et toucher ensemble (`tuto:commandes`), les écrans à
  plusieurs à la première partie à plusieurs (`tuto:plusieurs`). Sans joueur (borne) : à chaque ouverture de la page. Fermé par
  un chargement en échec, il revient à la fois suivante.
- **Place gardée** : le jeu borne sa mémoire à 31 000 octets (`TAILLE_MEMOIRE`, src/logique/carnet.js), sur 32 768 : 1 Ko au moins reste à ces clés. Un
  carnet au-delà perd d'abord les plus anciennes explications de missions, dans les villes non ouvertes en premier (#694).
- **Écran de chargement** : coche « Tutoriel lu » (pas après « Passer »), lien « Revoir le tutoriel » (tous les écrans).
- **À plusieurs**, chacun entre dès qu'il a fini ; l'hôte peut choisir le niveau et entrer pendant que les autres lisent. Une
  ligne dit où en est l'équipe (« Tom lit l'écran 2 sur 4 · Déjà sur place : Léa ») : signal `lecture` de la partie, répété toutes
  les 4 s tant que l'écran de chargement est là ; une position reçue vaut « sur place » (`src/logique/lecture.js`).
- **Images livrées** : captures du jeu sans ville reconnaissable ni nom d'habitant (brume, « Un habitant », #706 ; `public/images/tutoriel/`, 880 px au plus, WebP ; les repères sont en % dans
  `outils/schema.js` : à replacer si une capture est refaite) et un portrait par apparence de personnage
  (`public/images/portraits/<apparence>.webp`), rendu depuis son modèle 3D par `node outils/portraits/portraits.mjs`, à relancer quand
  une apparence ou un modèle change. Le musée peut remplacer chaque image.
- **Essais** : `?tutoriel` montre tous les écrans, même déjà vus ; `?tutoriel=plusieurs` ajoute ceux d'une partie à plusieurs ;
  `?tutoriel=non` n'en montre aucun (mesures).

| Modèle (`modele`) | Ce qu'il montre | Écran par défaut |
|---|---|---|
| `portrait` | portrait rond, nom et métier, texte en bulle, éléments du jeu (`zooms`) | « Ta mission » |
| `illustration` | image et texte côte à côte (image au-dessus en portrait) | « Se déplacer » |
| `zoom` | image et 4 repères numérotés au plus, placés en % | « Parler, carte et carnet » |
| `grande-image` | grande image, texte dessous | « À plusieurs » |

- **Configuration** : `destinations[].accueilTutoriel` (titre, personnage, portrait, texte, zooms) pour « Ta mission » ; onglet
  « Tutoriel » (`tutoriel.actif`, `tutoriel.ecrans`) pour les autres. Un écran peut être réservé au clavier ou au toucher
  (`appareil`), ou aux parties à plusieurs (`aPlusieurs`). `texteVoix` s'ajoute au texte à plusieurs, si le musée permet les
  messages vocaux. Textes au format `navinum-texte`, mots variables `{personnage}` et `{destination}`.
- **Personnage qui accueille** : celui de l'emplacement choisi, sinon le premier de la destination, **tous niveaux confondus** : le
  niveau n'est pas encore choisi. Un écran `portrait` de l'onglet « Tutoriel » est dit par ce même personnage.
- **Voyage par défaut du manifeste** : il n'a pas de mission (leurs solutions sont secrètes), son texte n'en promet donc pas. Celui du
  jeu de données reprend la maquette.
- **Navigation** : « Passer », « Précédent », « Suivant », « Terminer ». Flèches, Entrée ; Échap passe. Une touche gardée enfoncée ne
  fait pas défiler les écrans, et la flèche droite s'arrête au dernier. « Commandes au clavier » / « au doigt » ouvre l'écran de
  même rang de l'autre appareil : écrire les deux séries dans le même ordre.
- **Pendant la lecture**, le chargement continue ; son avancement est montré en bas du dialogue (`lecture()` de
  `src/ecrans/chargement.js`), et « Entrer » ne prend le focus qu'à la fermeture. Un chargement en échec ferme le tutoriel et
  montre l'erreur.
- **Accessibilité** : `<dialog>` modal, « Écran 2 sur 4 : Se déplacer » annoncé, images décoratives (le texte dit tout), halos et
  repères fixes en mouvements réduits. Sans image, le texte prend la place ; sans portrait choisi, celui de l'apparence du personnage, sinon une silhouette.
- **Téléphone** : un seul zoom, le premier. En paysage, le titre passe à gauche de la barre des étapes.
- **Code** : `src/logique/tutoriel.js` (quels écrans, dans quel ordre, pour qui ; pur), `src/ecrans/tutoriel.js` (affichage),
  `proposerTutoriel()` et `montrerTutoriel()` dans `main.js`. **Tests** : `tests/tutoriel.test.js`, `tests/lecture.test.js`. Manifeste **0.60.0**. Socle et
  librairie : rien.

### Aperçu dans l'admin (#580)

`apercu.html` (`x-navinum.apercu` du manifeste, `src/apercu/`) : les écrans du tutoriel, par le même code que le jeu, à côté du
formulaire des onglets « Tutoriel » et « Destinations », avec les changements non enregistrés (`api.apercu`, kit).

- **Écran montré** : celui du champ en cours ; dans une destination, son écran « Ta mission ». Réservé à un appareil ou aux parties à
  plusieurs, il se montre quand même. « Précédent » et « Suivant » passent aux autres, « Terminer » y revient.
- **Appareil** : clavier en format ordinateur, toucher en portrait et en paysage.
- **Repères** (modèle « zoom ») : un clic sur l'image en pose un (4 au plus) ; glisser ou les flèches (Maj : 5 %) le déplacent,
  Suppr le retire. Positions en % entiers.
- **Écran que le jeu ne montrerait pas** (titre ou texte vide, tutoriel décoché) : l'aperçu dit pourquoi.
- **Limites** : les bulles ne sont pas montrées (elles se placent sur la scène 3D) ; pas d'autre destination que celle du dernier
  champ touché ; couleurs du thème par défaut.
- **Code** : `src/logique/apercu.js` (pur), `src/apercu/main.js`, `src/apercu/reperes.js` ; `ouvrirTutoriel({ apercu })` ouvre le panneau
  sans prendre le focus. **Tests** : `tests/apercu.test.js`. Manifeste **0.64.0**, librairie 0.86.0.

## Conseils dans le jeu : les bulles, et l'aide du menu (#582)

Suite du tutoriel (maquette de #531) : un conseil court, la première fois seulement, à côté de l'élément dont il parle.

| Moment (`tutoriel.bulles`) | Quand | Halo | Part aussi quand |
|---|---|---|---|
| `boussole` (#766) | à l'arrivée, après le bonjour de Lou, un objectif a un endroit où aller | bloc « À faire » | on arrive à l'endroit |
| `personnage` | un habitant est à portée | bouton d'action | on parle à un habitant |
| `mission` | une mission est en cours, à sa première étape | mission et barre de progression | la première étape est réussie |
| `objet` | un objet vient d'entrer dans le carnet | bouton « Carnet » | on ouvre le carnet |
| `monument` (#685) | un monument reste à découvrir, plus aucune mission à faire (#690), rien d'autre à dire | ligne « À faire » | on en découvre un |

- **Jamais bloquante** : ni focus ni commandes pris, le jeu continue. Une seule à la fois. Elle part avec « Compris », quand le geste est
  fait, ou seule après 30 s à l'écran (`DUREE_CONSEIL`) ; elle est alors vue (`api.dejaVu`, clés `tuto:bulle:<moment>`). Si le joueur
  s'éloigne de l'habitant sans lui parler, elle revient au suivant. Cachée pendant un panneau, une traversée ou la bulle d'un quartier fermé.
- **Indépendante des écrans** : passer le tutoriel ne la coupe pas. « Plus de conseils » coupe les suivantes (`options.conseils` de la
  mémoire du jeu), la case « Conseils dans le jeu » du menu les remet : celles pas encore vues reviennent.
- **Menu, Aide** : « Revoir le tutoriel » efface tout ce qui était déjà vu (`api.dejaVu.effacer()` : bulles et écrans de toutes les
  destinations ; ni le carnet ni les réglages), montre tous les écrans par-dessus le jeu, puis revient au menu. La liste des commandes est
  dans « Toutes les commandes ».
- **Place** (`placerConseil()`) : contre l'élément visé, flèche vers lui, sans recouvrir les boutons du jeu ; à défaut, la place libre la plus
  proche, sans flèche. La bulle de la mission est sous la mission, pas au-dessus de la barre : entre la mini-carte et le joystick d'un
  téléphone, elle n'y tient pas.
- **Configuration** : onglet « Tutoriel », « Bulles dans le jeu ». Par bulle : la montrer ou non, un texte tactile, un texte clavier
  (`navinum-texte`, 160 caractères). Mots variables `{personnage}`, `{mission}`, `{objet}`, `{monument}`, un par bulle (aucun pour `boussole`). Tutoriel décoché : pas de bulle.
- **Accessibilité** : texte annoncé sans couper les autres annonces ; Maj + Tab y mène depuis la scène ; halo fixe en mouvements réduits.
- **Durée de lecture** du tutoriel (nombre de mots, 200 par minute) : environ 30 s seul, 45 s à plusieurs.
- **Code** : `src/logique/conseils.js` (pur), `src/ecrans/conseil.js`, `majConseil()` et `revoirTutoriel()` dans `main.js`. **Tests** :
  `tests/conseils.test.js`. Manifeste **0.61.0**. Socle et librairie : rien.

## À plusieurs : replier l'indice de l'équipe, et une croix sur tous les panneaux (#592)

Retour d'essai du porteur (23/12, un iPhone et un Android) : « Besoin d'aide ? Un indice pour l'équipe : −5 XP chacun. », puis
l'indice révélé (#530), restaient sur la scène pendant toute l'étape, sans moyen de les fermer.

> Depuis #765, seulement dans une ville sans compagnon : avec Lou, l'indice se demande et se retrouve auprès d'elle.

- **Croix « Masquer l'aide »** (44 px) sur la ligne de l'indice : elle laisse un bouton « Aide », qui la rouvre avec le dernier
  indice. Chez ce joueur seulement : rien n'est envoyé à l'équipe.
- **Repliée, elle le reste** pendant l'étape, aux étapes, missions et destinations suivantes. Un nouvel indice d'un coéquipier la
  déplie une fois (`suivreAide()`) ; un indice que le joueur demande lui-même dans le panneau de l'étape, non. Après un
  rechargement de la page ou un départ du groupe, elle est de nouveau dépliée.
- **Les autres consignes restent** (mission proposée, « 2/3 prêts ») : elles attendent une action.
- **Téléphone en paysage** : le bloc est plus large que la mission (256 px au lieu de 137 en 640 × 360), donc moins haut.
- **Croix « Fermer » commune** (`ouvrirPanneau()`), en haut à droite de tous les panneaux, à l'écran même quand le contenu défile.
  Elle ne prend pas le focus à l'ouverture. Depuis #710, elle est la seule façon de fermer à l'écran (Échap aussi). Seul le tutoriel n'en a
  pas (`croix: false`) : « Passer » est déjà à cette place. Un appui hors du panneau ne le ferme pas : un pouce resté
  sur le joystick le fermerait par erreur.
- **Code** : `suivreAide()` dans `src/logique/equipe.js`, `src/ecrans/consignes.js`, `src/ecrans/panneau.js`. **Tests** :
  `tests/aide-equipe.test.js`. Manifeste **0.62.0**. Socle et librairie : rien.

## Un décor plus clair : la brume recule (#593)

Retour d'essai du porteur (23/12) : trop de brume. À Marseille, l'autre rive du port (300 m) était à demi voilée sur ordinateur et
invisible sur téléphone, où la colline de Notre-Dame-de-la-Garde semblait flotter sur l'eau.

| Cran | Début de la brume, avant → après | Distance d'affichage, avant → après |
|---|---|---|
| haute | 216 → 560 m | 480 → 1 120 m |
| moyenne | 149 → 438 m | 330 → 875 m |
| basse (téléphone) | 108 → 350 m | 240 → 700 m |
| minimale | 74 → 193 m | 165 → 385 m |

- **Réglages** : `vue` 7 (au lieu de 3) dans le plan de Marseille et de Bordeaux, `DEBUT_BRUME` 0,5 (au lieu de 0,45), `distance` des
  crans moyenne et basse (`src/logique/qualite.js`). « Matin brumeux » garde son facteur de 0,7 : la brume y commence à 392 m en haute.
- **Reflet borné** (`REFLET.portee`, 400 m, `dansLeReflet()`) : le miroir de l'eau redessinait toute la ville. C'est ce qui paie la
  vue plus longue : 10 à 40 % d'appels de dessin en moins qu'avant en haute.
- **Occlusion à l'écran bornée** (`SSAO.portee`, 300 m) : au-delà, la profondeur manque de précision et faisait des taches sur la colline.
- **Pied de la colline fondu** (`opacitePied()`, `src/logique/lointain.js`) : le modèle s'arrête à 35 m d'altitude ; ses 30 premiers mètres
  s'effacent dans la couleur de l'horizon. Vaut pour tout monument lointain hors de la ville.
- **Silhouettes de Bordeaux** : le relais suit la brume (700 m en haute, 438 m en basse), toujours sans saut visible.
- **Limites** : depuis le quai des Belges, le fort Saint-Jean (900 m) se devine à peine sur ordinateur,
  en partie derrière le vapeur à quai, et reste hors de vue sur téléphone. Depuis la
  place aux Huiles, Notre-Dame-de-la-Garde est cachée par les immeubles, pas par la brume. Un quartier à plus de 150 m reste en version
  allégée (façades unies) : on le voit mieux maintenant (en détail depuis #683, sauf sur téléphone). En minimale, la traversée du ferry atteint le budget (200 appels), sans marge.
- **Tests** : `tests/qualite.test.js`, `tests/eau.test.js`, `tests/lointain.test.js`. Manifeste **0.63.0**. Socle et librairie : rien.

Mesures du 24/12, ancienne et nouvelle version en alternance (`parcours.mjs --angle gl --mesure 5`, carte intégrée Intel, 1920 × 1080,
haute, deux séries chacune) :

| Étape | Images par seconde, avant | Après | Appels, avant → après |
|---|---|---|---|
| Marseille, quai des Belges | 57,1 et 57,3 | 58,4 et 58,1 | 410 → 362 |
| Marseille, ferry | 52,6 et 53,3 | 54,4 et 53,1 | 636 → 486 |
| Bordeaux, quai de la Bourse | 52,9 et 53,3 | 54,2 et 55,0 | 470 → 359 |
| Bordeaux, pont de pierre | 53,6 et 54,2 | 57,5 et 57,6 | 469 → 292 |

Téléphone approché (812 × 375, basse) : 30 i/s partout, le plafond du jeu, dans les deux villes ; 3 à 6 ms de processeur par image.

## Textes du tutoriel après relecture (#581)

- **Commandes au doigt** (écran de chargement et menu) : « Bouton « Parler », en bas », au lieu de « Bouton en bas à
  gauche » : sa place dépend de l'orientation (au-dessus de la mini-carte en portrait, à sa droite en paysage) et son
  libellé de l'endroit (« Examiner », « Monter à bord »).
- **Marseille sans mission** : « Trouve toutes les pages pour gagner une médaille. » ; **Bordeaux** (jeu de données) : « Je
  suis {personnage}, cocher du tramway. » Manifeste **0.65.0**.
- **Crédits (#447)** : la clé `credits` du manifeste (données IGN, personnages, mouvements) est montrée sur la page `/credits` du
  portail. Manifeste **0.65.1**. Depuis **0.69.0** (#614), la date des données IGN y figure, comme le demande leur licence
  (d'où elle vient : `outils/README.md`, « Crédits »).

## Images prêtes à temps (#622)

- **Tutoriel** : l'image de l'écran montré, puis celles des écrans suivants, sont chargées une par une pendant la lecture
  (`src/affichage/images.js`), en priorité haute : elles passaient après les modèles 3D. Plus rien n'est demandé une fois
  le tutoriel fermé. Une image en retard a sa place réservée (à ses proportions si elles sont connues, sinon 4/3) : le
  texte ne bouge pas, et les repères restent cachés jusqu'à son arrivée. Une image en erreur laisse le texte seul.
- **Carte** : le plan (480 Ko pour Bordeaux) n'était demandé qu'une fois le moteur 3D chargé, en priorité basse, et rien ne
  l'attendait : sur un réseau lent, la mini-carte était vide à l'entrée. Il est maintenant demandé avant les modèles, en
  priorité haute, et décodé d'avance. S'il manque encore à l'entrée (elle ne l'attend pas), la mini-carte et la carte
  agrandie écrivent « Chargement… » dessus.

## Rejouer avec d'autres après un voyage fait seul (#503)

- **« Voyage terminé »** (`src/ecrans/fin.js`) : à la dernière destination, une fois toutes ses missions réussies et le panneau
  « Mission réussie » refermé (`voyageFini()`). Bilan (missions, XP), puis le panneau commun de la librairie
  (`api.multijoueur.rejouerAvecDautres`) : parties ouvertes, créer la sienne, « Rejoindre avec un code ». « Continuer la visite » le
  ferme ; le menu (« Rejouer avec d'autres ») y ramène. Voyage seul, joueur connecté et hors mode borne seulement. Pas de « Rejouer
  seul » : le carnet garde un voyage fini. Depuis #684, le niveau suivant est proposé avant, s'il y en a un ; « Rejouer avec d'autres » est alors dans le
  menu, et ce panneau s'ouvre au dernier niveau (aussi en mode borne, sans « Rejouer »). Une dernière destination sans mission n'a pas de fin, donc pas de panneau.
- **Missions refaites à plusieurs** : une mission déjà réussie seul se rejoue avec l'équipe (`suiviDesOffres()`), et rapporte des XP
  comme toute nouvelle partie. Le carnet garde la première réussite. Les missions déjà faites par l'équipe dans la partie ne sont plus
  proposées : la dernière se lit dans l'état de la partie, les précédentes dans l'état partagé (`faites`, écrit au lancement de la
  suivante, `missionLancee()`).
- **Plusieurs parties dans la même page** : à la fin d'un groupe, tout ce qui venait de lui est oublié (`finirGroupe()`). Sans cela, les
  rangs d'épreuves déjà finies resteraient : la première mission du groupe suivant ne se terminerait jamais.
- **`?nvouverte=<id>`** sans joueur connecté : connexion par le portail, comme avec un lien d'invitation, puis entrée dans la partie.
- **Tests** : `tests/rejouer.test.js` ; à deux navigateurs, `tests/parties/specs/worldtrip.spec.js` (« #503 »). Manifeste **0.66.0**.
  Librairie 0.88.0.

## Ciel ensoleillé (#616)

Retour d'essai du porteur (24/12) : « je préfère le soleil ». Le ciel prenait toujours la couleur `--nv-brume` du thème, un gris fait
pour les textes, au lieu du bleu déclaré par chaque scène.

- **Couleur de la scène** (`couleursCiel()`, `src/logique/ambiance.js`) : `ciel.couleur` de l'ambiance, sinon `couleurs.ciel` du plan,
  sinon le thème. Le reste du jeu garde les variables `--nv-*`.
- **Ambiances** : `ciel.clarte` (0 à 1) éclaircit l'horizon, et donc la brume, vers un blanc un peu teinté par le soleil ; le zénith reste
  tiré du bleu. `ciel.couleur` remplace le bleu : « Matin brumeux » garde un ciel gris. Après-midi et midi : soleil plus fort,
  exposition plus haute ; l'après-midi, soleil à 27° de hauteur (37° avant), qu'on voit en levant un peu la caméra.
- **Ciel** (`src/logique/ciel.js`, `src/scene/ciel.js`) : le bleu s'installe plus bas, nuages plus blancs, disque du soleil net dessiné
  par le shader. Seuil de la lueur (`HALO`) de 0,82 à 0,95 : elle débordait sur le ciel clair avec un bord visible.
- **Garonne ocre** : `couleurs.refletEau` du plan de Bordeaux teinte le reflet de l'eau, à tous les crans. Marseille n'en a pas.
- **Tests** : `tests/ambiance.test.js`, `tests/ciel.test.js`. Manifeste **0.67.0**. Socle et librairie : rien.

Mesures du 24/12, ancienne et nouvelle version en alternance (`parcours.mjs --angle gl --mesure 5`, carte intégrée Intel, 1920 × 1080, haute,
deux séries ; celles de Bordeaux ont été refaites, un autre programme chargeait la machine pendant les premières) :

| Étape | Images par seconde, avant | Après |
|---|---|---|
| Marseille, quai des Belges | 59,2 et 55,4 | 55,9 et 57,4 |
| Marseille, ferry | 51,8 et 51,0 | 54,2 et 52,8 |
| Bordeaux, quai de la Bourse | 52,0 et 50,2 | 51,6 et 56,3 |
| Bordeaux, pont de pierre | 54,0 et 53,5 | 54,6 et 58,5 |

Mêmes appels de dessin. Téléphone approché (812 × 375, basse) : 30 i/s, le plafond du jeu, avant comme après.

## Écran du musée : pas de « Toujours là ? » pendant un trajet (#638)

Sur un écran du musée, « Toujours là ? » s'affiche après 45 s sans action (de 20 à 600 s, réglage de l'écran). Le tramway de Bordeaux
roule de 25 à 138 s : le message coupait 10 trajets sur 12, et la session se fermait 15 s plus tard.

- **Le jeu signale le joueur** (`src/logique/activite.js`, `api.poste.signalerActivite()`) toutes les 10 s quand il avance seul : à bord
  (ferry, tramway), en marche vers un lieu proche, pendant le chargement du décor tant qu'il progresse.
- **Il s'arrête** à l'arrivée, avec un panneau ouvert ou un chargement bloqué : un écran abandonné se libère.
- **Rien pour les textes** (dialogues, fiches, tutoriel) : le jeu ne sait pas si quelqu'un lit.
- **Tests** : `tests/activite.test.js`. Manifeste **0.69.4**. Socle et librairie : rien.

## Repères cachés par un bâtiment

Un losange jaune posé sur une façade semblait la désigner, alors que le point était dans une rue derrière.

- **Losange en contour** quand un bâtiment coupe la ligne de vue de la caméra au point, plein dès qu'on le voit.
- **« Derrière · 35 m »** sur le plus proche des points cachés à l'écran (un seul à la fois, à toute distance) ; la cible d'une mission
  garde son étiquette, avec « derrière ». Le nom du point n'est pas donné : au joueur de le découvrir.
- **Calcul** (`src/logique/vue.js`) sur les emprises et hauteurs qui arrêtent déjà la caméra ; les étals (moins de 3 m) et les
  cercles (réverbères, arbres) ne cachent rien. Quatre points au plus par image, chacun revu tous les quarts de seconde.
- **Tests** : `tests/vue.test.js`. Manifeste **0.69.5**. Socle et librairie : rien.

## Super course

Traverser une grande ville en courant était long. Au bout de **5 s de course sans s'arrêter**, si la voie est libre sur 15 m, le
personnage court à 12 m/s (au lieu de 4,6) pendant 3,9 s, avec le son bionique ; il peut recommencer 5 s plus tard.

- **Il ralentit** à 5 m d'un obstacle, et aussitôt que le joueur s'arrête (le son est alors coupé en fondu).
- **Le champ de la caméra s'élargit** un peu, sauf en mouvements réduits. Le compagnon suit au même rythme.
- **À plusieurs**, les autres le voient passer sans saut (`INTERPOLATION.teleport` de 4 à 6 m) ; le son n'est joué que chez lui.
- **Menu** : « Sons du jeu » (gardé dans les réglages ; bouton dans l'écran depuis #676). Son CC0 de LaSonotheque.org, crédité dans le manifeste.
- **Code** : `src/logique/elan.js`, `src/affichage/sons.js`. **Tests** : `tests/elan.test.js`. Manifeste **0.70.0**. Socle et librairie : rien.

## Caméra près d'un mur : plus de zoom brusque

- **Cause** : un mur raccourcissait le recul en une seule image (jusqu'à 5 m d'un coup) et la caméra ne montait qu'une fois à moins de
  1,6 m du personnage : on perdait les lieux de vue.
- **Elle monte d'abord** (`monteeVoulue()`) pour garder 3 m de recul (`RECUL_COURT`), ou 60 % du recul choisi (`PART_RECUL`), sans
  dépasser 54° (`TANGAGE_MONTEE`) ; son regard se relève d'autant (`regardReleve()`, 20° au plus) : on voit les lieux, pas le sol.
- **Puis elle se rapproche en ~0,2 s** (`VITESSE_APPROCHE`). Pendant ce temps elle peut être dans le mur, dont les faces se dessinent des
  deux côtés : `planProche()` repousse le plan proche jusqu'à la sortie du mur, qui n'est donc pas dessiné.
- **Petits objets** (réverbères, piles, étals : `estPetit()`) : ils ne rapprochent plus la caméra, qui passe au-dessus si elle
  devait finir dedans. Frôler une pile de barriques, 10 cm plus haute que le point visé, la ramenait de 5 m à 0,6 m.
- **Tentes et baraques** (`toits` du plan de Bordeaux, tirés de `abris` de `1880.json`) : la caméra suit leur toit en pente, et non le
  bloc droit de l'obstacle, qui dressait un mur invisible au bord des tentes.
- **Mouvements réduits** : aussitôt en place, comme avant.
- **Tests** : `tests/murs.test.js`, `tests/obstacles-poses.test.js`. Manifeste **0.70.2**. Socle et librairie : rien.

## Super course : plan de drone

- **La caméra vient derrière le personnage**, dans la direction où il court (`src/logique/drone.js`).
- **Vue dégagée** (`vueDegagee()` : 14 m libres derrière, aucun bâtiment sur 60 m devant) : elle recule à 14 m, monte un peu et regarde
  l'horizon en 1 s, puis revient au zoom du joueur. Dans une rue étroite ou sinueuse, elle se place seulement derrière lui.
- **Le cap est gardé** pendant qu'elle tourne : « droite » tenue continue tout droit, au lieu de faire courir en rond, jusqu'à ce que
  le joueur change de direction.
- **Le joueur garde la main** : s'il tourne la caméra, elle ne bouge plus seule jusqu'à la course suivante (#675). Mouvements
  réduits : pas de plan de drone.
- **Tests** : `tests/drone.test.js`. Manifeste **0.71.0**. Socle et librairie : rien.

## Tour de drone à l'arrivée et vue de drone à bord (#670)

- **À l'arrivée dans une ville**, la caméra fait un tour complet autour du joueur en vue de drone (environ 14 s, 35° par seconde au plus, #713), puis revient derrière
  lui (`creerTour()`, `src/logique/drone.js`). Elle attend que la ville soit affichée et qu'aucun écran ne soit ouvert.
- **Un appui, une touche ou un déplacement le passe** : la caméra revient en 0,7 s par le plus court, et le joueur marche déjà. Le tour
  s'ajoute au réglage de la caméra sans le changer : les directions restent justes.
- **Une fois par arrivée** (`tourAFaire()`, #713, plus bas) : pas au retour d'une épreuve, ni quand on rouvre le jeu dans les 10 min (`DUREE_REPRISE`, page rechargée ou
  réseau coupé ; la mémoire garde l'heure de la dernière écriture, `quand`, en minutes). Pour le revoir en recette : un nouveau joueur.
- **Un même cercle sur les 360°** (`cercleDuTour()`) : le plus bas qui ne touche ni mur, ni toit, ni sol ; sinon il monte, puis se resserre.
- **À bord de tout véhicule**, même plan de drone du départ à l'arrivée, derrière le joueur, virages compris. Dans une rue étroite, la
  caméra monte. Si le joueur la tourne, elle lui obéit jusqu'au trajet suivant ; son zoom et son inclinaison s'appliquent au plan.
- **Monter et descendre** : la caméra rejoint le joueur en 1,2 s (`creerRaccord()`). Une arrivée directe loin de là coupe.
- **Mouvements réduits** : ni tour, ni plan de drone.
- **Tests** : `tests/drone.test.js`, et `tests/drone-villes.test.js`, qui parcourt toutes les scènes et tous les trajets. Manifeste
  **0.85.0**. Socle et librairie : rien.

## Caméra derrière le joueur en course, et bulle de direction (#675)

- **Dès la course normale**, la caméra vient derrière le personnage, dans la direction où il va, en 2 s au plus (demi-tour compris) et sans
  à-coup (`src/logique/drone.js`) : ni recul ni montée, le plan de drone reste réservé à la super course. En marche, elle ne tourne pas.
- **Le cap est gardé** tant que le joystick ou la touche ne changent pas, même en repassant à la marche sans lâcher.
- **Si le joueur tourne la caméra**, elle lui obéit jusqu'à la course ou à la super course suivante. Un arrêt de moins de 0,5 s
  (`FIN_COURSE` : coin de mur frôlé) ne compte pas comme une nouvelle course.
- **Bulle de direction** : remplacée par les chevrons au bord de l'écran, à toutes les vitesses (#779, « Le vrai chemin »).
- **Mouvements réduits** : la caméra ne tourne pas seule.
- **Code** : `src/logique/direction.js` (pur), `src/ecrans/direction.js`, `majDirection()` dans `main.js`. **Tests** : `tests/direction.test.js`,
  `tests/drone.test.js`. Manifeste **0.86.0**. Socle et librairie : rien.

## Trajet en véhicule : barre fine, « Passer » accéléré, bouton des sons (#676)

- **Une seule barre en bas**, du départ à l'arrivée, dans tous les véhicules : « Vers Saint-Michel · 18 s », « Descendre à … » quand un
  arrêt est encore possible, « Passer ». Rien à replier. En portrait, la mini-carte monte au-dessus ; en paysage, la barre est à sa droite.
  Invitation, « Embarquement… », refus et échec gardent leur bulle (`barreTraversee()`).
- **« Passer »** (bouton, E ou Entrée) : le reste du trajet est parcouru en 2,5 s (`DUREE_PASSAGE`) sur le vrai tracé, avec le son de la
  super course. Le véhicule part de sa vitesse du moment et s'arrête en douceur (`accelerer()`, `positionBateau()`).
- **Arrivée directe** : second appui, moins de 2,5 s à faire, ou mouvements réduits.
- **À plusieurs**, seul le lanceur passe. Une seule écriture dans l'état partagé (`passe`, et `fin` avancée) : chacun rejoue la même
  accélération à l'horloge commune (`trajetCommun()`). Réseau coupé après : on arrive avec les autres ; avant de l'avoir reçue : on finit
  le trajet normal, au même arrêt. Si l'écriture échoue chez le lanceur, il est prévenu et le trajet continue.
- **Bouton « Sons du jeu »** (haut-parleur, avant « Menu ») : le même réglage que la case du menu, gardé d'une visite à l'autre. Il coupe et
  remet aussi un son en cours : un son coupé est joué muet (`regler()`, `src/affichage/sons.js`). Le bouton des voix devient une bulle de
  paroles, « Couper les voix », pour ne pas les confondre (bouton supprimé par #769).
- **Tests** : `tests/trajet.test.js` (tous les véhicules de toutes les villes), `tests/voix-hud.test.js`, `tests/elan.test.js`. Manifeste
  **0.87.0**. Socle et librairie : rien.

## Session expirée pendant le voyage (#671)

- **Jeu resté ouvert** : la librairie reprend la session en silence (0.106.0). Accepter une mission, répondre, demander un indice ou
  ramasser un objet marche comme si de rien n'était, seul et à plusieurs. Position, carnet et mission ne bougent pas.
- **Reprise impossible** : « Ta session a expiré ». `sessionPerdue()` met le voyage en attente dans l'onglet. « Me reconnecter » ramène dans
  la même ville, mission en cours comprise. « Continuer la visite » (`continuerSansJoueur()`) arrête la mission, ou fait quitter l'équipe,
  et la promenade continue ; la prochaine action à garder redemande un pseudo ou un compte.
- Manifeste **0.88.0**, librairie 0.106.0.

## Lot 9, partie 1/9 : Nantes, chaîne IGN, terrain et bras de la Loire (#659)

Troisième grand voyage, « Nantes vers 1880 » (#658), par la chaîne de Bordeaux. Les maisons sont encore celles **d'aujourd'hui** ;
l'eau est celle d'avant les comblements. La reconstitution (#660), les monuments (#661, #664, #665), le tramway (#662), la carte
(#663), la vie (#666) et les missions (#667) viennent ensuite.

- **Eau de 1880** : bras de la Bourse, bras de l'Hôpital et bas de l'Erdre relevés sur la carte de l'état-major, calée sur 47 angles de
  façades encore debout (écart médian 12 m, 20 m pour neuf points sur dix). Six bâtiments posés dessus sont ôtés. Méthode et
  règles nouvelles de la chaîne (`iles`, `touche_bassin`, `bras_etroits`) : `outils/README.md`.
- **Niveau de l'eau** : 3 m NGF, une **hypothèse de dessin** (la Loire d'aujourd'hui, à -0,6 m, a beaucoup baissé). Quais 3 à 5 m au-dessus.
- **Île Feydeau** entourée d'eau, atteinte à pied par deux ponts ; trois autres passent l'Erdre (la suite : #660).
- **Scène** `src/scenes/nantes/plan.json`, `enPreparation` jusqu'à #667 : ouverte par `?scene=nantes` seulement. Origine place du
  Commerce. La zone d'extraction descend jusqu'à 47,2009 : l'escalier Sainte-Anne était hors de celle de #658.
- **Moteur du jeu : rien.** Marseille et Bordeaux reconstruites donnent les mêmes octets que les ressources publiées.
- **Tests** (`tests/nantes.test.js`, terrains écrits par Python, donc joués aussi en CI) : île entourée d'eau, aucun bâtiment sur les
  bras, cinq ponts passés à pied dans les deux sens, aucun creux à terre, quai qui arrête à moins de 1,5 m du bord tous les 10 m,
  emplacements libres, poids. Manifeste **0.72.0**. Socle et librairie : rien.

| Quartier | Détaillé | Allégé | Terrain |
|---|---|---|---|
| `q1` Le cœur du port | 4,3 Mo | 1,0 Mo | 58 Ko (723 obstacles) |
| `q2` Le quai de la Fosse | 3,4 Mo | 0,9 Mo | 88 Ko (626 obstacles) |
| `q3` Graslin et la place Royale | 2,8 Mo | 0,8 Mo | 36 Ko (500 obstacles) |
| `q4` Le château et la cathédrale | 2,7 Mo | 0,7 Mo | 29 Ko (438 obstacles) |

En tout 16,9 Mo publiés. Fluidité (`outils/mesure/parcours.mjs --scene nantes --angle gl`, Chrome sans tête, carte intégrée) : 60 i/s sur
ordinateur en cran « haute » (carte graphique 8 à 12 ms, 133 à 238 k triangles), 30 i/s en téléphone approché, cran « basse » (3 à 4 ms).

## Lot 9, partie 2/9 : Nantes, reconstitution, quais, ponts, port et chemin de fer (#660)

Tout est dans `outils/ign/nantes/1880.json` (règles, raisons, sources) et `outils/blender/nantes.py` (ce qui se dessine).

- **Bâti** : hangars et kiosques des quais ôtés ; Salorges et pied de la butte Sainte-Anne (reconstruits après 1943) refaits en rangs de
  maisons basses, d'après la carte de l'état-major. Ailleurs la parcelle reste, et l'immeuble d'après 1880 rend la hauteur de ses voisins
  d'alors. Près de la moitié des bâtiments n'ont pas d'`annee` : la condition `sans_annee` les soumet à la même règle (églises, château,
  Bourse et théâtre Graslin épargnés).
- **Ponts** : quatre sur l'Erdre (un quatrième se lit sur la carte ; celui de l'embouchure suit maintenant la voie ferrée), deux vers l'île
  Feydeau, deux vers l'île Gloriette, **fermés par une barrière** (`ferme`) : on n'y va pas (#658, décision 6).
- **Chemin de fer et tramway** (`rails`) : une voie chacun, le long des quais. Le quai n'a que 11 m au plus étroit : les deux gabarits y
  passent, à 3,3 m d'axe en axe au moins. Le tracé du tramway est supposé ; #662 y fera rouler la voiture.
- **Gares** (`abris`, forme `gare`, toits recopiés dans `toits` du plan) : la Bourse et les Salorges, à leur place sur la carte.
- **Port** : trois-mâts au quai de la Fosse, gabares dans les bras, marchandises, bornes, réverbères à gaz ; cale de la Petite-Hollande.
  Aucune grue : leur présence en 1880 n'est pas établie.
- **Rive sud** : berge, prés, maisons et arbres, un décor sans obstacle, hors du contour (`rive_sud()`).
- **`outils/blender/port.py`** : formes communes aux ports (rive, navires, toits de toile ou d'ardoise, `abris`), sorties de
  `bordeaux.py`. Marseille et Bordeaux reconstruites : mêmes octets.
- **Tests** (`tests/nantes.test.js`) : sources, hauteurs, voies libres, gares dont on fait le tour, barrières, cale, navires. Manifeste
  **0.73.0**. Moteur du jeu, socle et librairie : rien.

| Quartier | Détaillé | Allégé | Terrain |
|---|---|---|---|
| `q1` Le cœur du port | 4,6 Mo | 1,2 Mo | 62 Ko (800 obstacles) |
| `q2` Le quai de la Fosse | 4,0 Mo | 1,1 Mo | 100 Ko (922 obstacles) |
| `q3` Graslin et la place Royale | 2,8 Mo | 0,8 Mo | 37 Ko (506 obstacles) |
| `q4` Le château et la cathédrale | 2,8 Mo | 0,7 Mo | 30 Ko (449 obstacles) |

En tout 18,1 Mo publiés. Fluidité (mêmes conditions qu'à la partie 1, vues fixes d'environ une seconde) : 60 i/s sur ordinateur en cran « haute »
(carte graphique 5 à 12 ms, 77 à 255 k triangles), 30 i/s en téléphone approché, cran « basse » (3 à 7 ms, 44 à 100 k triangles).

## Lot 9, partie 3/9 : Nantes, monuments (1) (#661)

Quatre ensembles faits à la main, sur le modèle de Bordeaux (#553) : section `monuments` de `outils/ign/nantes/1880.json` (raisons, sources,
emprises) et un script chacun dans `outils/blender/monuments/`.

- **Palais de la Bourse** (`palais_de_la_bourse.py`) : l'emprise s'arrête au décrochement des murs latéraux de l'IGN, limite de la partie
  ouest de 1889-1891. Quatre colonnes doriques et quatre marins sur la place, dix colonnes et dix statues à l'ouest, horloge de 1857.
- **Maisons de l'île Feydeau** (`ile_feydeau.py`) : quatre îlots, 46 maisons, une pièce par maison. Un côté sans voisin devient une façade.
  Arcades de granit, tuffeau, balcons de fer, visages sculptés tous du même dessin calme (des aplats : un relief à facettes les
  déformait). `PENTES` : cinq maisons s'inclinent, de moins de 2 %.
- **Marché de la Petite-Hollande** (`marche_petite_hollande.py`) : la forme de la halle se lit sur trois vues de 1890 à 1905 (haute nef, deux
  bas-côtés, baies cintrées). Le grand mur du quai en hémicycle est réduit à son parapet (`murs`), en haut d'une cale qui fait maintenant
  le tour de la pointe : le relief, au pas de 10 m, ne sait pas faire deux quais l'un au-dessus de l'autre.
- **Sainte-Croix** (`eglise_sainte_croix.py`) : hauteurs relevées sur une lithographie, 45 m jusqu'à la croix ; quatre cadrans, huit anges à
  trompette. `silhouette` : on la voit de loin (`lointain` du plan, `modeles/nantes-lointain.glb`).
- **Tests** (`tests/nantes.test.js`) : aucun bâtiment de l'IGN sous un monument, accès à pied, colonnes, statues et visages comptés, budget de
  triangles et de poids. Manifeste **0.74.0**. Moteur du jeu, socle et librairie : rien.

| Quartier | Détaillé | Allégé | Terrain |
|---|---|---|---|
| `q1` Le cœur du port | 9,5 Mo | 1,2 Mo | 61 Ko |
| `q2` Le quai de la Fosse | 4,0 Mo | 1,1 Mo | 99 Ko |
| `q3` Graslin et la place Royale | 2,8 Mo | 0,8 Mo | 36 Ko |
| `q4` Le château et la cathédrale | 2,8 Mo | 0,7 Mo | 29 Ko |

Silhouette de Sainte-Croix : 39 Ko. En tout 23,1 Mo publiés. Le `q1` reste sous la limite de 11,67 Mo, mais il ne lui reste que 2,2 Mo pour
les parties suivantes ; l'île Feydeau en fait l'essentiel (62 000 triangles). Fluidité (mêmes conditions) : 60 i/s sur ordinateur en cran « haute »
(carte graphique 11 à 13 ms, 364 à 421 k triangles), 30 i/s en téléphone approché, cran « basse » (4 à 6 ms, 162 à 223 k triangles).

## Lot 9, partie 4/9 : Nantes, tramway à air comprimé (#662)

La voiture d'une ligne (#555) peut rouler **sans chevaux** : une option du plan, `vehicule.traction`, sans nom de ville dans le moteur.

- **`traction`** : `chevaux` par défaut (une valeur inconnue aussi) ou `automotrice`. `lireLigne()` en tire la `forme` de la voiture, donc
  son gabarit (`GABARITS.automotrice` de `src/logique/ferry.js`). Embarquement, arrêts, trajets, places et ronde ne changent pas.
- **Automotrice** (`construireVoiture()`) : la même caisse, sans attelage. La plate-forme avant est plus longue et porte un réservoir
  cylindrique debout devant le conducteur, sous le toit : ni cheminée, ni fumée. 9 m au lieu de 11. Couleur : `couleurs.voitureReservoir`.
  `fuseau()` et `facettes()` ont une option `endroit` : sans elle, un maillage se voit de l'intérieur (voitures et chevaux n'en dépendent plus depuis #730).
- **Ligne de Nantes** : Sainte-Anne, Quai de la Fosse, Place du Commerce, Bouffay, Château, sur les rails de #660 (un test compare les deux
  tracés). 2,4 km en 205 s, à 12 m/s : c'est le temps du jeu, pas une vitesse d'époque. En **Découverte** : Place du Commerce et Bouffay.
- **Texte du conducteur** : seulement les faits de #658 (ouverture en février 1879, air comprimé, eau très chaude de la « bouillotte »).
  **Plausible, jamais présenté comme un fait** : forme et couleur de la voiture, noms et places des arrêts, tracé.
- **Bordeaux et Marseille : rien ne change**, la voiture attelée et le ferry-boat ont exactement les mêmes sommets qu'avant. Les voyageurs
  assis à bord viennent avec la vie de la ville (#666), les arrêts sur la carte avec #663.
- **Tests** : `tests/ligne.test.js` (réglage, gabarits), `tests/vehicule-scene.test.js` (la voiture en 3D, sans affichage), `tests/nantes.test.js`
  (elle ne touche rien d'un bout à l'autre dans les deux sens, arrêts accessibles à pied) ; partie à deux :
  `tests/parties/specs/worldtrip.spec.js`. Manifeste **0.75.0**. Socle et librairie : rien.

## Lot 9, partie 5/9 : Nantes, carte, plaques de rue, voyage rapide et quartiers à ouvrir (#663)

Comme Bordeaux (#556), par les mêmes écrans et les mêmes scripts ; une seule correction du moteur, l'étiquette des quartiers fermés.

- **Carte** : `python3 outils/ign/carte.py nantes` dessine `images/nantes-carte.webp` (0,29 Mo, 1,25 px par mètre) : les bras de la Loire,
  l'Erdre, l'île Feydeau, les ponts et la voie ferrée. La ligne du tramway et ses arrêts viennent de `vehicule`, selon le niveau.
- **Voyage rapide** : 15 lieux, au moins deux par quartier, libres sur les vrais terrains et tous atteints à pied depuis le départ. Trois repères
  seulement nommés : gare de la Bourse, basilique Saint-Nicolas, cours de la République.
- **Quartiers** (`ouvreApres`) : le quai de la Fosse après une mission ; Graslin et le château après deux, au premier niveau d'une ville seulement (#697). Au niveau 1, on reste au
  cœur du port (`niveaux`). Sans mission dans la destination, tout est ouvert (#667 les apporte).
- **Étiquette d'un quartier fermé** (cadenas et nom, toutes les villes) : posée dans la partie visible **du quartier** (`placeEtiquette()`), et non
  au milieu de sa boîte englobante. À Nantes, dont les quartiers sont en biais, « Le quai de la Fosse » s'écrivait sur la place du Commerce.
- **Noms de 1880** : section `rues` de `outils/ign/nantes/1880.json`. Source principale : les *Notices sur les rues de Nantes* d'Édouard Pied
  (1906), qui datent les changements de noms ; le *Guide à Nantes* de 1886 et Wikipédia les recoupent. Chaque rue renommée a sa source et
  sa raison (rue de Verdun : Haute-Grande-Rue ; quai Ernest-Renaud : quai des Constructions ; allée Brancas : quai Brancas…). Un nom
  qu'aucune source ne donne, ou dont le changement n'est pas daté, reste vide (`nom` nul). **Tout reste à valider** (`provisoire`).
- **Ronds-points d'aujourd'hui** : au bout du quai de la Fosse, une `zone` dans la règle de la rue ne garde qu'un côté de l'anneau.
- **Tests** : `tests/nantes.test.js` (carte, lieux libres et atteints à pied, ouverture des quartiers, tramway et voyage rapide refusés vers un
  quartier fermé, ligne par niveau, sources des rues, plaques à jour) et `tests/carte.test.js` (étiquette). Manifeste **0.76.0**. Socle et librairie : rien.

## Lot 9, partie 6/9 : Nantes, monuments (2) : château des ducs et cathédrale en chantier (#664)

Même méthode qu'en partie 3 : section `monuments` de `outils/ign/nantes/1880.json` et un script par monument dans `outils/blender/monuments/`.
On ne visite ni l'un ni l'autre.

- **Château des ducs** (`chateau_des_ducs.py`) : tours et courtines de schiste sombre, logis de tuffeau dans la cour. État de 1880 : pas
  de tour des Espagnols (explosion de 1800, il reste un mur simple), ni toits de chemin de ronde, ni campanile, ni loggias rouvertes, qui
  sont des restaurations postérieures. Les douves étaient comblées : c'est de l'herbe (`relief` et `sols`), et une chaussée mène à la porte, fermée.
- **Cathédrale** (`cathedrale_saint_pierre.py`, avec les pièces de `gothique.py`) : façade et nef gothiques, 63 m, sans flèche. Le chœur est
  **en chantier** : murs montés à des hauteurs différentes, échafaudages, et au sud un atelier avec loge, grue de bois et blocs taillés.
  L'avancement exact en 1880 **n'est pas sourcé** (`LICENCE-GRAPHISMES.md`). `silhouette` : on voit les tours de loin.
- **`sols`** de `1880.json` : cour, chaussée, herbe des douves et sol du chantier, chacun avec sa raison et ses sources.
- **Tests** (`tests/nantes.test.js`) : cour fermée, accès à pied jusqu'à la porte et au parvis, échafaudages comptés, aucune flèche, budget de
  triangles par quartier. Manifeste **0.77.0**. Moteur du jeu, scripts communs, socle et librairie : rien.

Poids : seul le `q4` change, de 2,8 à **4,6 Mo** en détaillé (0,8 Mo allégé) ; silhouettes de Nantes : 105 Ko. Fluidité (mêmes conditions) :
60 i/s sur ordinateur en cran « haute » (carte graphique 10 à 11 ms, 214 à 354 k triangles), 30 i/s en téléphone approché, cran « basse »
(3 à 7 ms, 49 à 110 k triangles).

## Lot 9, partie 7/9 : Nantes, monuments (3) : Graslin, place Royale, passage Pommeraye, escalier Sainte-Anne (#665)

Même méthode qu'en parties 3 et 6. Deux de ces lieux se parcourent à pied.

- **Théâtre Graslin** (`theatre_graslin.py`) : perron de treize marches, huit colonnes corinthiennes, huit Muses. On n'y entre pas.
- **Place Royale** (`place_royale.py`) : sept blocs à façades régulières (`immeubles.py` : boutiques et entresol, balcon, étages, lucarnes) et la
  fontaine de 1865 : Nantes en marbre, la Loire, quatre affluents et huit génies sur des dauphins en bronze.
- **Passage Pommeraye** (`passage_pommeraye.py`) : **on le traverse**, de la rue Santeuil à la rue de la Fosse, 8,4 m plus bas : galerie à arcs
  doubleaux, escalier de bois entre ses statues porte-lumière, galerie de 44 m. Verrières réduites à leurs fers (pas de matière transparente).
- **Escalier Sainte-Anne** (`escalier_sainte_anne.py`) : 122 marches du quai à la butte, palier à mi-hauteur, statue de sainte Anne en haut. La
  voie ferrée du jeu s'arrête avant l'escalier : aucun train ne passe sous le palier.
- **`rampes`**, nouveauté du moteur, en donnée du plan : bandes droites dont le sol suit un `profil` exact au lieu de la grille de
  10 m (`lireRampes()`, `hauteurSol()` de `src/logique/terrain.js`). Une scène sans `rampes` ne change pas. Format : `outils/ign/retouches.py`.
- **Caméra en descente**, dans toutes les scènes : elle monte pour rester au-dessus des marches (`monteePente()`) ; elle passait dessous.
- **Lieux** de la carte : le passage et l'escalier sont à leur pied, tournés vers eux.
- **Tests** : `tests/terrain.test.js` (profil, biais, bouts), `tests/camera.test.js` (descente) et `tests/nantes.test.js` (montée et descente à pied, côtés fermés, le relief ne perce
  pas, colonnes et statues comptées, budget). Manifeste **0.78.0**. Socle et librairie : rien.

## Lot 9, partie 8/9 : Nantes, vie de la ville (#666)

La vie de Bordeaux (#558), en données du plan (`vie`, `vehicule.voyageurs`), avec deux nouveautés génériques du moteur.

- **Passants** : 46 trajets dans les quatre quartiers, un habitant tous les 26 m ; seuls les plus proches se voient (32 / 20 / 12 / 6 selon le cran).
- **Circuits** : 17, dont 11 à terre (fiacres et charrettes, hors des rails du tramway et des arrêts) et 6 sur l'eau : un voilier et des
  gabares sur la Loire et ses deux bras, deux bateaux plats sur l'Erdre, au nord du premier pont.
- **`bateau-plat`**, nouvelle forme de circuit : 12 m, ni mât ni voile, sacs et barriques, un homme à la rame de l'arrière.
- **`vie.postes`**, nouveau : `[{ id, gens: [{ x, z, angle, apparence, pose }], objets: [{ x, z, angle, forme, contenu }] }]`, petits groupes
  **immobiles**. `pose` : `debout` ou `ouvrage` (mains devant soi) ; `forme` : `etal`, `paniers` ou `sacs` ; `contenu` : `legume`, `fruit` ou
  `poisson`. 8 personnes et 4 objets au plus par groupe ; 4 / 3 / 2 / 1 groupes à la fois selon le cran, les plus proches. Ils **arrêtent le joueur**
  (`obstaclesDesPostes()`), et n'en bougent pas. Affichage : `src/scene/postes.js`. Nantes : trois étals et la cale à la
  Petite-Hollande, tailleurs et manœuvres dans le chantier de la cathédrale, portefaix au quai de la Fosse, place du Commerce.
- **Voyageurs** : six habitants assis dans le tramway ; les places des joueurs restent libres. Il circule d'arrêt en arrêt, sans joueur.
- **Matières figées** : celles de la vie de la ville et des voyageurs rejoignent les matières figées du décor. Le moteur les revérifiait à
  chaque image : c'était une bonne part des 3 ms non expliquées de Bordeaux (#558). Vaut pour toutes les scènes.
- **Aucun train** ne roule (#666). **Mouvements réduits** : tout est immobile, tramway compris ; pas de mouettes.
- **Plausible, jamais présenté comme un fait** : trajets, véhicules, bateaux, étals et marchandises, gestes du chantier, costumes.
- **Tests** : `tests/vie.test.js` (groupes) et `tests/nantes.test.js` (trajets, tours complets, groupes et bateaux sur les vrais terrains).
  Manifeste **0.79.0**. Aucun modèle ne change. Socle et librairie : rien.

Fluidité, sans (`?sansvie`) puis avec la vie (`parcours.mjs`, cinq points, un seul Chrome, carte intégrée, vues fixes ; un vrai téléphone reste à essayer) :

| Série | i/s | Processeur | Carte graphique | Appels | Triangles | Textures |
|---|---|---|---|---|---|---|
| Ordinateur 1920 × 1080, haute, sans | 60 | 6,8 à 10,3 ms | 8,9 à 11,3 ms | 209 à 414 | 165 à 447 k | 91 Mo |
| Idem, avec | 60 | 9,9 à 14,9 ms | 9,9 à 12,1 ms | 264 à 461 | 234 à 514 k | 96 Mo |
| Téléphone approché 812 × 375, basse, sans | 30 | 1,8 à 2,6 ms | 2,9 à 5,1 ms | 72 à 153 | 63 à 195 k | 51 Mo |
| Idem, avec (avant les matières figées) | 30 | 2,8 à 3,8 ms | 3,5 à 6,1 ms | 93 à 170 | 85 à 208 k | 55,5 Mo |

Point faible : de la Petite-Hollande vers la ville, en paysage, le **décor seul** fait déjà 265 k triangles pour un budget de 250 k au cran
« basse » ; la vie en ajoute 24 k. Le jeu y tient 30 i/s.

## Lot 9, partie 9/9 : Nantes, missions, personnages, objets et carnet (#667)

Le parcours **« Nantes vers 1880 »** (`nantes-1880`) du jeu de données : 7 personnages, 6 objets, 5 missions (deux au niveau 1, trois au niveau 2 depuis #697), 10 pages de carnet. Textes validés
dans le ticket, repris mot pour mot ; faits et sources dans #658. La scène n'est plus `enPreparation` : elle est proposée dans l'admin.

| Mission (`id`) | Niveau | Personnage | Étapes | Quartiers |
|---|---|---|---|---|
| La boîte de sardines (`boite-de-sardines`) | 2 | Perrine | dialogue, collectes (fer-blanc, sardines), quiz (escalier) | q2 |
| Les visages de pierre (`visages-de-pierre`) | 2 | Anselme | dialogue, collecte (registre), quiz | q1 |
| Le plus long chantier de Nantes (`chantier-de-la-cathedrale`) | 2 | Mathurin | dialogue, collecte (maillet), quiz (château), quiz (fontaine) | q4, q3 |
| Le tramway sans chevaux (`tramway-decouverte`) | 1 | Auguste | dialogue, quiz (Bourse) | q1 |
| L'île au milieu de la ville (`ile-au-milieu-de-la-ville`) | 1 | Jeanne | dialogue, collecte (plan) | q1 |

- **Ton** : aucune plaisanterie autour du registre et des « Visages de pierre ». Les phrases de Lou y sont celles de toutes les missions.
- **Emplacements** : onze de plus, libres, atteints à pied, hors des rails, des passants et des fiacres. Le plan est au bas de la cale de la
  Petite-Hollande, l'atelier du ferblantier à 80 m des Salorges : **places plausibles**, pas des faits.
- **Carnet** : dix pages, quatre en Découverte. Événement `monuments.decouverts.nantes` ; médailles « Premiers pas à Nantes » et « Nantes 1880 ».
- **Formes d'objets** : `feuilles` et `maillet`, dans `objets.glb`, commun à toutes les scènes (250 → 276 Ko). Aucune ressource à publier.
- **Image du parcours** : aquarelle de Turner, vers 1830, prise de l'île Feydeau (domaine public, créditée dans le jeu de données).
- **Tests** : `JeuWorldTripNantesMissionsTest` (chaque mission jouée contre le serveur, faisable quand vient son tour),
  `JeuWorldTripGamificationTest` (médailles), `tests/monuments.test.js`, `tests/nantes.test.js`. Manifeste **0.80.0**. Socle et librairie : rien.

## Réunion du lot du 26 décembre (#678)

- **Photo de 1880 à Nantes** : `"photo": { "ville": "Nantes", "annee": "1880" }` dans le plan. Le photographe tient à chacun des 17
  emplacements, seul comme à huit. Les tests (`tests/photo.test.js`, `tests/sequence.test.js`) parcourent toute scène qui a une `photo`, avec
  ses rampes, ses groupes à leur poste et le soleil de son ambiance (`lieuDePhoto()` de `tests/aide-terrains.js`).
- **Caméra dans une pente** : `monteePente()` (#665) vérifie le sol sur toute la longueur du recul, et non plus au bout seulement. Un mur
  qui rapprochait la caméra dans un escalier la faisait encore passer sous le sol, à Nantes et à Marseille.
  `tests/drone-villes.test.js` le contrôle dans toutes les pentes de toutes les villes.
- Manifeste **0.92.0**. Socle et librairie : rien.

## Fin d'un niveau : une seule photo, puis le niveau suivant (#684)

Retour du porteur (26/12) : la photo de 1880 revenait après chaque mission, et rien ne proposait de continuer après Découverte.

- **Niveau fini** (`niveauFini()`, `src/logique/fin-niveau.js`) : toutes les missions de la ville au niveau joué sont réussies ; les
  monuments ne comptent pas. Seul, d'après le carnet ; à plusieurs, d'après les missions faites par l'équipe dans la partie (`faites`).
- **Photo** : séquence et photo à la dernière mission seulement (`derniereDuNiveau()`), une fois par niveau ; les modèles ne se
  téléchargent qu'à sa dernière étape. À plusieurs, chacun lit le même état : même mission, même moment (#656).
- **Panneau « Niveau … terminé »** (`src/ecrans/fin.js`) : missions, XP de ce niveau, monuments restants, « Passer au niveau … » et
  « Continuer la visite ». Tant que le niveau est fini, le bouton reste dans le menu. Page rechargée dans les 10 min : le panneau revient,
  sans la photo.
- **Niveau suivant** (`niveauSuivant()`) : le premier d'après, dans l'ordre du manifeste, que le musée propose et qui change quelque
  chose dans cette ville. Aucun nom dans le code. S'il n'y en a pas : « Voyage terminé » (#503).
- **Passage** (`changerDeNiveau()`) : même page, même ville, même joueur ; carnet et XP gardés, pas de second tour de drone.
- **À plusieurs** : seul le leader a le bouton. Il écrit `niveau` dans l'état partagé (`passerEquipeAuNiveau()`) et chacun suit, après
  avoir refermé sa photo. Le niveau de la partie au serveur reste celui du départ (il est figé) : `difficulte` d'un `mission.terminee`
  envoyé ensuite à plusieurs vaut donc encore l'ancien niveau. Aucune règle du manifeste ne s'en sert pour cet événement ; les monuments
  envoient le niveau joué.
- **Appareil partagé** : le panneau se referme seul après 60 s (sauf s'il propose « Rejouer avec d'autres »), ou quand la session du joueur finit.
- **Tests** : `tests/fin-niveau.test.js` (toutes les villes du jeu de données). Manifeste **0.93.0**. Socle et librairie : rien.

## Niveau précédent fini : la ville est ouverte (#695)

> La règle a été simplifiée par #697 : après le premier niveau, toute la ville est ouverte, seul ou à plusieurs, sans condition.
> Restent de #695 la carte d'avis à l'arrivée et les lignes du carnet.

Retour du porteur (27/12, Marseille) : Découverte finie, l'arrivée en Explorateur montrait des quartiers fermés et « Missions 0/4 »,
comme si tout était perdu.

- **Un seul calcul** : `quartiersIci()` (`src/main.js`), que lisent barrières, bulle, carte, voyage rapide et véhicule.
- **Rien ne se referme** pendant une visite (`sansRefermer()`), au premier niveau : une mission de l'équipe peut manquer un instant de
  l'état partagé, et le joueur se trouver dans le quartier.
- **Arrivée** : carte d'avis « Tous les quartiers sont ouverts · Il reste 2 missions au niveau 2 · Toute la ville » (la toucher ouvre le carnet), aussi
  annoncée. Seulement si des quartiers seraient fermés sans cela, et s'il reste des missions.
- **Carnet, « Missions »** : une ligne par niveau proposé qui a des missions dans la ville, « 1 · Premiers pas 2/2 · terminé » (à déplier pour relire ses
  missions) et « 2 · Toute la ville 0/2 · ton niveau », suivie du détail. Un niveau que le musée ne propose plus garde sa ligne s'il a des
  missions à relire. Mêmes missions à tous les niveaux : pas de ligne.
- **Tests** : `tests/fin-niveau.test.js` (toutes les villes à plusieurs niveaux du jeu de données). Manifeste **0.99.0**. Socle et librairie : rien.

## Deux niveaux en progression (#697)

Décision du porteur (27/12) : les niveaux ne sont plus deux difficultés au choix, mais deux étapes d'une visite. « 1 · Premiers pas », puis
« 2 · Toute la ville », ouvert quand les missions du premier sont réussies.

- **Règle** (`verrouDuNiveau()`, `src/logique/fin-niveau.js`, sans DOM) : un niveau est ouvert si toutes les missions du niveau **d'avant**, dans
  l'ordre du manifeste, sont réussies **dans cette ville**. Les monuments ne comptent pas. Premier niveau, niveau d'avant que le musée ne
  propose pas, ou sans mission ici : ouvert. Ni nom ni nombre de niveaux dans le code (essayé avec trois niveaux fictifs).
- **Écran de chargement** : la carte fermée reste montrée, avec un cadenas et sa raison (« Termine d'abord Premiers pas (0/2 missions) ») ; ni le
  doigt ni le clavier ne la cochent, et la raison est la description du groupe pour les lecteurs d'écran. Un niveau fini porte « Terminé » et
  se rejoue.
- **Au retour** (`niveauALArrivee()`) : le niveau suivant est coché quand le dernier joué est fini. Niveau gardé en mémoire mais fermé
  (ville recommencée) : le premier niveau ouvert.
- **À plusieurs** : ouvert si **plus de la moitié** des joueurs présents ont fini le niveau d'avant (deux sur deux, deux sur trois, trois sur
  quatre). Chacun écrit ses niveaux finis dans l'état partagé (`finis`, `src/logique/equipe.js`) ; le compte est refait quand quelqu'un arrive
  ou part avant le départ, et la carte dit ce qui manque (« 1 joueur sur 3 a fini Premiers pas : il en faut 2 »). Même règle pour « Passer
  au niveau … » en fin de niveau et dans le menu. **Niveau fini ensemble (#702)** : quand l'équipe a réussi dans cette partie toutes les missions
  du niveau d'avant (`faites` de l'état partagé), le suivant s'ouvre pour tous les présents, même pour un joueur absent pendant une mission
  puis revenu ; vrai aussi après un rechargement. Sa mémoire ne reçoit pas la mission manquée. (Un nouveau venu, lui, n'entre pas dans une
  partie lancée : `PARTIE_EN_COURS`.) Un niveau lancé ne se referme pas : qui rejoint en cours de route joue avec les autres. Une
  mission réussie en équipe compte pour chacun ; qui n'a pas fini le niveau 1 devra le finir pour jouer le 2 seul.
- **Quartiers** : au premier niveau, `ouvreApres` comme avant ; ensuite toute la ville est ouverte dès l'arrivée, équipe neuve comprise.
- **Missions** : le niveau 2 ne reprend plus celles du niveau 1 en plus long. Cinq missions retirées du jeu de données : `passeur-de-1880`,
  `courses-du-restaurateur`, `premier-tramway`, `gabarrier-et-mascaret`, `tramway-sans-chevaux`. Reste au niveau 2 : deux à Marseille,
  deux à Bordeaux (redécoupé en #745), trois à Nantes. Leurs personnages et leurs objets sont gardés : ils parlent, ils remplissent le carnet.
- **Durées annoncées** : 15 à 20 min, puis 30 à 45 min.
- **Essais** : `?niveau=<id>` passe outre les verrous (bac à sable, recette, parties automatiques).
- ⚠️ **Mise à jour d'un site installé** : recharger le jeu de données. Le rang des missions change : une mission en cours est à recommencer,
  les missions réussies restent (reconnues par leur `id`). L'import du manifeste ne réécrit pas une médaille déjà en base : son texte se
  reporte à la main.
- **Poids** : le JavaScript du jeu était à 600 octets de sa limite. Les noms de rues répétés dans les plans ne sont plus écrits qu'une fois au
  build (`plaquesCourtes()` de `vite.config.js`, relu par `lirePlaques()`) : 27 Ko de moins.
- **Tests** : `tests/fin-niveau.test.js` (toutes les villes du jeu de données ; majorité de deux à six joueurs, arrivée et départ ; équipe
  qui finit avec un joueur arrivé en route, #702),
  `tests/choix-niveau.test.js`, `tests/equipe.test.js`, `tests/carte.test.js`, partie à deux « #574 ». Manifeste **0.103.0**, puis **0.106.0**
  (#702). Socle et librairie : rien.

## Monument découvert, et ce qu'il reste à faire (#685)

Retour du porteur (26/12, Bordeaux, téléphone) : une page de monument arrivait dans le carnet sans rien à l'écran (le message n'était que
pour les lecteurs d'écran), et rien ne disait quoi faire autour d'un monument.

- **Carte d'avis** (`src/logique/avis.js`, `src/ecrans/avis.js`) : « Monument découvert : La porte Cailhau », « Page ajoutée à ton carnet ·
  3 sur 4 », 6 s, sous la mission. Elle ne prend ni focus ni commandes ; la toucher ouvre le carnet à cette page. Une à la fois, dans l'ordre.
  Elle attend la fin d'un panneau, d'une bulle (Lou, conseil, direction) et du tour de drone. L'annonce reste faite une seule fois, à part.
- **Carnet** : pastille dorée et petit mouvement du bouton à l'arrivée d'une page, jusqu'à son ouverture. Gardé en mémoire
  (`carnet.nouveaux`, même masque que `decouverts`, absent s'il est vide ; version inchangée). Le bouton ouvre alors cette page.
  Une page à découvrir dit quoi faire, où aller et à quelle distance ; une page obtenue dit où elle l'a été.
- **Objectif** (`src/logique/objectif.js`, dans la ligne « À faire » depuis #690) : une fois les missions faites et s'il reste des monuments,
  « Découvre la porte Cailhau » ; dépliée, la ligne ouvre la page. Repère turquoise avec nom et distance vers le plus proche (il
  ne change que pour un autre nettement plus proche), et but sur la carte. Jamais un monument d'un quartier fermé. Vu de
  loin (#573), le repère montre l'endroit d'où le voir. Lou y mène aussi, au lieu de « On a tout vu ici ! ».
- **Règle** : bulle de conseil `monument`, la première fois, réglable dans l'admin.
- **Étiquettes des repères** : décalées pour ne plus passer sous les boutons des bords (`placeLibre()`) ; cachées quand le repère sort par le côté.

Messages de `annoncer()` relus. Ils n'avaient pas d'équivalent visible et ont maintenant une carte :

| Message | Carte |
|---|---|
| lieu découvert sans monument | « Lieu découvert : … », ouvre la carte |
| médaille des monuments | « Médaille gagnée : … », ouvre le carnet |
| objet ramassé | « Objet trouvé : … », ouvre le carnet (le premier a sa bulle de conseil) |
| mission réussie, ou message d'équipe, pendant qu'un panneau est ouvert | après la fermeture du panneau |
| « Aller près de » refusé ou impossible, trajet impossible, indice non reçu, réseau coupé en véhicule, conseils coupés, message vocal non envoyé | message court, abandonné après 4 s s'il n'a pas pu se montrer |

Les autres se voient déjà (ligne « À faire », consignes d'équipe, bulles, panneaux). Nouveau message important : `avertir(texte)` dans
`main.js`, pas `annoncer()` seul.

- **Tests** : `tests/objectif.test.js` (toutes les villes, tous les niveaux), `tests/carnet-null.test.js`. Manifeste **0.94.0**. Socle et librairie : rien.

## Ligne « À faire », et Lou qui guide davantage (#690)

Le joueur sait à tout moment quoi faire et où, seul ou à plusieurs, avec ou sans Lou.

- **Objectif courant** (`objectifCourant()`, `src/logique/objectif.js`, sans DOM) : seule source de la ligne, du repère principal, du but des
  cartes, de ce que dit Lou et de « Où aller ? ». Dans l'ordre : l'étape en cours (trouver l'objet, le rapporter, voir un lieu, répondre), la
  prochaine mission conseillée (ordre de la configuration, quartiers fermés en dernier), les monuments restants, le niveau suivant, la
  destination suivante. Il conseille : parler à un autre personnage le change. Il ne donne ni une réponse, ni un objet que la consigne tait.
- **Ligne** (`src/ecrans/a-faire.js`) : remplace le bandeau de mission, la ligne des monuments et « demi-tour ». Verbe, qui ou quoi, lieu de la
  carte le plus proche (150 m au plus), distance et flèche (`LIGNE_MAX`, 50 caractères). Présentation : une boussole depuis #766.
  Dépliée : la mission en liste, « Lou, montre-moi », « Voir sur la carte ». Autre objectif : courte animation et une seule annonce.
- **Repères** : un seul principal, sur la scène et sur les cartes ; les autres « ! » restent, plus discrets.
- **Lou** dit l'objectif à l'arrivée, après chaque étape et entre deux missions, tourné vers le chemin (« c'est à gauche », vu de la caméra). Il
  propose son aide au joueur immobile, ou qui s'éloigne (#779) : une fois par minute au
  plus, puis deux, quatre et huit minutes après chaque refus (`suiviAide()`). « Le compagnon parle de lui-même » décoché : il se tait, la
  ligne reste. Sa bulle s'écarte des boutons et de la ligne (`ecarterBulle()`).
- **À plusieurs** : la ligne suit la mission de l'équipe (Lou : #691, ci-dessous) ; le niveau suivant se lance chez le leader seulement.
- **Tests** : `tests/a-faire.test.js` (chaque étape de chaque mission du jeu de données, toutes les villes, tous les niveaux),
  `tests/objectif.test.js`, `tests/compagnon.test.js`. Manifeste **0.95.0** : recharger le jeu de données après l'import. Dépendance de
  développement `yaml` (lire le jeu de données dans les tests). Socle et librairie : rien.

### Lou en équipe (#691)

À plusieurs, **chaque joueur a sa Lou, sur son écran seulement** : rien n'en est envoyé, elle n'est pas dans l'état partagé. Elle est là dès
le départ, après un rechargement, et reste quand le groupe s'arrête.

- **L'objectif est celui de l'équipe** (`src/logique/trouvailles.js`). L'objet ramassé à l'endroit demandé (`ouChercher`), le lieu vu
  (`aVoir`) ou l'objet refusé par le personnage est partagé : `trouve: { rang, etape, objets: [{ id, par }], lieu, refuses }` dans l'état de la
  partie, pour l'étape en cours seulement. Ligne, repère et Lou de chacun passent à la suite ; n'importe qui peut donner l'objet, qui
  entre dans le carnet de tous (#770, voir tout en bas). Sans `ouChercher`, rien n'est partagé : le jeu ne sait pas si l'objet est le bon.
- **Se répartir** (#767) : Lou propose de se partager la recherche, voir tout en bas.
- **Ce qui a changé** : une notification à la couleur du joueur (« Léa a trouvé le billet ! », #769), puis Lou dit où aller, vu de ce joueur.
- **Plus discrète** (`compagnonSeTait()`) : l'objectif, ce qu'un coéquipier fait avancer, l'aide au joueur qui se perd. Ni présentation de
  la ville, ni bravo, ni `replique`, ni joueur immobile. Elle se tait pendant un message vocal (joué ou enregistré), un départ à confirmer ou
  une mission proposée au leader ; l'objectif attend. Elle répond toujours quand on lui demande.
- **Indices** : ceux de l'équipe, au même prix (−5 XP chacun), dans la bulle du bouton de Lou et le panneau d'étape. Si un coéquipier vient d'en
  obtenir un, c'est celui-là qu'elle donne, sans en payer un autre (`indiceDeLEquipe()`).
- **À bord** : `compagnonEquipe` du gabarit, entre les huit places des joueurs. Arrêtée sur un coéquipier, elle se pousse (`pointEcarte()`) ; sa
  bulle s'écarte des noms.
- **Photo** : une seule Lou, au bout du premier rang chez tous (`avecCompagnon()`), jamais floue.
- **Fluidité** : cinq coéquipiers à 3 ou 4 m et la caméra qui tourne dépassaient déjà les budgets. Dans les crans légers, seul le coéquipier le
  plus proche est en détail en « basse », aucun en « minimale » (où eux et Lou perdent yeux, sourcils et sac). Mesures ci-dessous, 812 × 375,
  processeur divisé par 4, pire image d'un tour complet ; 30 i/s (le plafond) dans tous les cas.

| Six joueurs | Avant #691 | Lou, sans allégement | Avec #691 | Budget |
|---|---|---|---|---|
| Bordeaux, « basse » | 216 appels, 263 k triangles | 227, 271 k | 218, 248 k | 250, 250 k |
| Marseille, « minimale » | 207 appels, 222 k triangles | 217, 230 k | 199, 198 k | 200, 200 k |

- **HUD** : en portrait, à plusieurs ou sous 700 px de haut, le zoom passe en ligne au-dessus du joystick ; il couvrait « Menu ».
- **Tests** : `tests/lou-equipe.test.js`, `tests/voix-hud.test.js`. Manifeste **0.96.0** (textes d'aide). Socle et librairie : rien.

### Recette d'une ville : la ligne « À faire »

Trois champs d'étape, facultatifs et **publics** (jamais plus précis que la consigne, jamais la réponse) :

| Champ | Étape | Effet |
|---|---|---|
| `aChercher` (40 caractères) | collecte, ou objet à ramasser avant de répondre | « le billet de tramway » donne « Trouve le billet de tramway » ; vide : « Cherche ce que Jules demande » (« ce qu'Armand ») |
| `ouChercher` | les mêmes | repère, flèche et Lou y mènent ; vide : l'objet reste à trouver, sans lieu, et rien n'est partagé avec l'équipe |
| `aVoir` (lieu de la carte) | quiz, dialogue | « Va voir les colonnes », puis « Réponds à Jules » une fois le lieu découvert |
| `passerPar` (lieu de la carte qui a sa page, #868) | quiz, dialogue, mini-jeu | la ligne, la flèche et Lou mènent d'abord à ce monument, sur le chemin du personnage, tant que sa page n'est pas au carnet. Jamais obligatoire, rien n'est demandé au serveur. Entre deux missions : `enChemin` |

1. Ranger les missions dans l'ordre conseillé : la ligne le suit.
2. Écrire des consignes de 50 caractères au plus, qui commencent par un verbe ; plus longue, une phrase courte la remplace.
3. Étape de recherche (collecte, ou objet à ramasser avant de répondre) : **toujours `aChercher` et `ouChercher`**, à tous les niveaux (décision du
   porteur, #767, vérifiée par `npm test` et PHPUnit). **Le premier indice dit où aller** (« Va rue du Palais, vers l'hôtel de la Bourse. ») : il
   coûte 5 XP à chacun. Les suivants précisent l'endroit, puis à quoi ressemble l'objet. `aChercher` se lit après « Qui cherche… ».
4. Consigne « Va voir…, puis réponds » : `aVoir`. « Trouve…, puis réponds » : `ouChercher` et `aChercher`.
5. Donner un nom aux lieux de la carte (`lieux` du plan) près des personnages : la ligne les cite.
6. Chaque endroit d'une mission et chaque monument s'atteint **à pied** depuis le précédent, à moins de `GRAND_DETOUR` (360 m) de la ligne droite :
   boussole, chevrons et Lou suivent ce chemin (#779). `tests/guidage-villes.test.js` marche tous les trajets de la ville, à tous les niveaux, et nomme
   celui qui n'a pas de chemin. Avant les missions : `tests/lieux-a-pied.test.js` (#785).
7. Réplique du compagnon (`replique`) : pour une étape « trouver » ou « aller voir », elle n'est dite que tant que cela reste à faire ; elle
   peut donc dire « Cherchons… ». Pour une étape sur un objet (`emplacement`), elle est dite devant lui : ne pas y dire d'y aller. Une étape sans
   objet ni lieu : ne rien y supposer « à faire », le jeu ne peut pas le vérifier.
8. Un personnage ne dit pas « mon », « ma » ou « mes » pour un lieu qui n'est pas à lui : « Regarde le port », pas « mon port » (#783).
9. Étape de collecte : la réplique et la question du personnage conviennent aussi quand l'objet est déjà dans le carnet (« Tu as trouvé le récit ? »).
   La consigne, elle, change toute seule (`consigneDeLEtape()`).
10. Deux étapes au même endroit, ou « Accepter » puis une question du même personnage : rien à régler, la conversation continue dans le volet
   (#712). Ne pas écrire « reviens me voir » si la suite se passe ici. `npm test` vérifie qu'aucune mission ne fait toucher deux fois de suite
   le même personnage ou objet sans avoir à bouger.
11. Rien à régler pour « Prochaine mission » et « Nouvelle mission » (#769) : titres de mission courts (une ligne en 360 px), `nom` et `metier` du
   personnage lisibles à la suite (« Va voir Armand, pilote du port »), et `sobre` pour une mission grave.
12. Étape `mini-jeu` (#850) : le personnage la propose dans `texte`, le geste s'affiche seul ; `explication` est lue même si le joueur passe. `conclusion`
   de la mission : elle se lit aussi après un passage, sauf si `conclusionSiPasse` est écrite (#854).
13. `npm test` relit toutes les étapes ; puis jouer la ville en suivant seulement la boussole, en 360 × 740 et 640 × 360, une fois en prenant
   l'objet **avant** d'accepter la mission.

### Lou sait ce qui est fait (#708)

À Bordeaux, le billet déjà dans le carnet, la question de Jules s'ouvrait sur « Cherchons d'abord ce billet » : la `replique` était dite sans
regarder l'objectif. Désormais, tout ce que dit Lou se déduit de l'objectif courant (`logique/objectif.js`), comme la ligne « À faire ».

- **À l'ouverture d'une étape** (`paroleDeLEtape()`) : la `replique` tant que l'objet reste à trouver ou le lieu à voir ; sinon ce qui est fait,
  puis la suite (« Tu as trouvé le billet de tramway ! On peut répondre à Jules. »). Endroit de l'objet inconnu : « un objet peut aider… ».
- **En chemin** (`paroleDuFait()`) : la même chose avant l'annonce de l'objectif, dans n'importe quel ordre : objet pris avant la mission,
  rechargement, autre niveau. À plusieurs, « On a trouvé… », et la notification d'un coéquipier passe avant ; le panneau reste sans réplique (#691).
- **Mission proposée** (`dejaFaitPour()`) : « déjà trouvé » ou « déjà vu » à côté des étapes, et Lou le dit (seul). L'introduction du
  personnage, écrite dans la configuration, ne change pas.
- **Bulle** (`parleDeLObjectif()`, `sujetDeLObjectif()`) : celle qui parle d'un objectif disparaît dès qu'il est rempli ou change.
- **Objet à examiner déjà dans le carnet** : la ligne disait encore « Examine les citrons » en menant à Rosa ; elle dit « Réponds à Rosa ».
- **Tests** : `tests/lou-sait.test.js` (toutes les étapes de toutes les villes, puis une ville fictive). Manifeste **0.108.0**, jeu de données à
  recharger (trois répliques). Socle et librairie : rien.

## Mémoire ville par ville (#694)

`api.memoire` garde **un** état par joueur et par interactif, or toutes les villes sont ce même interactif. Jusqu'à la version 6,
ouvrir une autre ville effaçait les missions et les objets de la précédente, et ses lieux découverts, gardés par rang, étaient relus
comme ceux de la nouvelle.

- **Version 7** : `{ version: 7, options, villes: { bordeaux: { destination, carnet, missions, niveau, quand } } }`. Seuls les réglages sont
  communs ; carnet, missions réussies et en cours, destination, dernier niveau et date de reprise sont à chaque ville.
- **Une ville** est désignée par les scènes de son voyage, dans l'ordre (`cleVille()`), jamais par un rang ni un titre : une ville nouvelle
  n'a rien à déclarer. Un voyage de plusieurs destinations est un seul voyage (`marche+village`), distinct de celui de chacune ;
  changer la liste de ses destinations dans l'admin en fait donc un nouveau voyage.
- **Les autres villes** passent de `lireMemoire()` à `memoireAEcrire()` sans être lues (`autresVilles`) : même absentes de la configuration, elles
  sont réécrites telles quelles. Tout code qui écrit la mémoire doit les redonner.
- **Taille** (`borner()`) : au-delà de 31 000 octets (`TAILLE_MEMOIRE`, 3 000 avant #700, 24 000 avant #868), les explications des missions cèdent la place, les
  plus anciennes d'abord, dans les villes non ouvertes puis dans la ville ouverte ; jamais une réussite. Mesuré le 27/12/2026, tout fini aux
  deux niveaux, **avec toutes les explications** : Marseille, Bordeaux et Nantes 9 165 octets ; les cinq villes du jeu de données 10 652 ;
  avec une ville de plus de la taille de Nantes 14 449 (`tests/memoire-villes.test.js`). Une grande ville prend environ 3 800 octets.
- **Mémoire d'avant** : attribuée à la ville que ses lieux visités désignent, même si une autre est ouverte ; ignorée si aucune n'est connue.
  Ce que l'ancienne version avait déjà effacé ne revient pas.
- **Mission en cours** : tant que sa partie existe, ouvrir une autre ville ramène le joueur dans celle de la mission (`AUTRE_ETAPE`, librairie).
  Parti rejoindre un groupe d'une autre ville et refusé à l'arrivée : il lit pourquoi et choisit « Revenir à ta partie » (écrans communs,
  librairie 0.118.0, #790), dans les 15 minutes (`x-navinum.retour`) ; la mission y reprend à son étape.
  Une fois la partie perdue (délai de retour passé), l'autre ville s'ouvre ; au retour, le jeu dit que la mission est à reprendre au début.
- **Tests** : `tests/memoire-villes.test.js` (aller-retour entre toutes les villes du jeu de données, taille, versions 1 à 6, réunion).
  Manifeste **0.98.0**.

## Recommencer cette ville (#696)

Dans le menu, « Recommencer cette ville » ouvre une confirmation (`src/ecrans/recommencer.js`) qui nomme la ville, la mission en cours, ce qui
part et ce qui reste. « Annuler » a le focus ; Échap et la croix annulent aussi, et ramènent au menu, sur le bouton.

- **Effacé** : toute la progression de la ville, à tous les niveaux. `memoireSansLaVille()` retire son entrée de la mémoire : ce qui y sera ajouté
  plus tard partira avec. **Gardé** : autres villes, réglages, écrans déjà vus (tutoriel, conseils), et ce que Navinum tient (XP, médailles, pseudo).
- **Voyage de plusieurs destinations** : une seule progression, donc « Recommencer ce voyage », en entier.
- **Ordre** (`remplacerVoyage()`, `src/joueur.js`) : lire la mémoire (Navinum répond-il ?), quitter la partie solo, écrire. Le jeu ne change qu'une
  fois l'écriture faite. Réseau coupé : rien n'est touché, mission comprise. Écriture seule en échec : la ville reste entière, mais la mission en cours
  est à reprendre au début, et le message le dit. `sauver()` attend pendant ce temps, jusqu'à ce que le jeu soit reparti de zéro (`jeu.remise`).
- **Ensuite** : écran de chargement et choix du niveau, comme à la première visite ; tour de drone compris.
- **Sans joueur** : même chose pour le voyage en attente dans l'onglet. Un compte retrouvé ensuite garde sa propre progression, réunie comme avant (#677).
- **Bouton absent** à plusieurs, en mode borne, sur un écran du musée, et pendant la fin d'un niveau (photo).
- **XP** : une mission refaite est une nouvelle partie, elle rapporte donc à nouveau ses XP (règles inchangées) ; les médailles, uniques, ne
  reviennent pas. Le compteur d'XP du jeu, propre à la ville, repart de zéro ; le total du profil ne baisse jamais.
- **Poids** : le jeu atteignait la limite de JavaScript hors moteur (500 000 octets à l'époque, 1 000 000 depuis #683). La notice `description` des plans et des plaques, que le jeu
  ne lit pas, est retirée au build (`vite.config.js`).
- **Tests** : `tests/recommencer.test.js`. Manifeste **0.100.0**. Socle et librairie : rien.

## Retrouver sa position (#687)

Seul, le joueur qui revient dans une ville est replacé là où il était, mission en cours comprise : après une connexion, un passage par le
portail ou une page rechargée. `src/logique/position.js` (sans DOM), branché dans `src/main.js`.

- **Gardé** : `position: [x, z, angle, rang de la destination, niveau]` dans la progression de la ville (environ 45 octets, mémoire toujours en
  version 7). Elle ne vaut que dans cette destination et à ce niveau. « Recommencer cette ville » l'efface. Mémoire trop pleine : les
  positions des villes non ouvertes cèdent la place, après les explications.
- **Toujours à pied** : à bord d'un véhicule ou pendant la photo, la position n'est plus relevée ; on revient à l'arrêt où l'on est monté.
- **Écrite** avec chaque sauvegarde, toutes les 15 s au plus si le joueur a bougé d'un mètre, et quand la page est cachée ou quittée
  (`api.memoire.ecrire(etat, { keepalive: true })`, librairie 0.110.0). Sans joueur : dans l'attente de l'onglet.
- **À l'entrée** (0.116.0) : « Continuer », puis « Nouvelle partie », dès qu'il reste quelque chose de la ville (`villeCommencee()` : visite, objet,
  monument, mission ou position) ; sinon « Entrer ». « Nouvelle partie » propose seul ou à plusieurs (#786, plus bas) ; seul, elle demande confirmation, efface la ville comme « Recommencer cette ville »
  (XP et médailles gardées), puis y entre. L'ancien « Repartir du début » ne remettait que la position : les objets restaient au carnet. Au retour d'une connexion demandée par le jeu, rien n'est demandé
  (`connexion: true` dans l'attente de l'onglet, ou dans la mémoire d'un invité).
- **Replacé** : ni tour de drone, ni titre, ni présentation ; « Te revoilà : Porte Cailhau » (lieu nommé le plus proche), puis Lou redit l'objectif.
- **Revérifiée** (`placeLibre()`) : dans un obstacle, un quartier fermé ou hors des limites, le point libre le plus proche (12 m au plus) ; sinon, le
  départ, avec l'arrivée habituelle.
- **À plusieurs**, rien n'est relevé ni relu : la position de l'équipe décide. **Appareil partagé** (borne, écran du musée) : rien n'est gardé.
- **Voyages réunis** (`reunir()`) : la position que le visiteur vient de quitter l'emporte, si elle vaut là où le voyage reprend. Un compte dont la
  mission en cours est à un autre niveau reprend donc à la position du compte, ou au départ.
- **Tests** : `tests/position.test.js`. Manifeste **0.101.0**.

## « Entrer » répond tout de suite (#689)

- **Appui** : « On y va… » sur le bouton touché, affiché avant tout travail (`api.boutons`, librairie 0.111.0) ; second appui ignoré.
- **Avant l'appui** (`src/scene/monde.js`) : pendant que le joueur choisit son niveau, tout ce qui n'en dépend pas est préparé par morceaux
  (`souffler()`) : relief, vie de la ville, avatar, compagnon, reflets, post-traitement. Puis `dessinerParLots()` dessine le décor quelques
  maillages à la fois, sans rien montrer : la carte graphique reçoit programmes et textures. Le joueur entre avant la fin : on s'arrête là.
- **Après l'appui** : objets, personnages et véhicule du niveau, eux aussi par morceaux ; `chauffer()` dessine la ville derrière l'écran de
  chargement jusqu'à une image rapide (1,5 s au plus), puis l'écran s'efface en 250 ms, d'un coup en mouvements réduits.
- **Ville suivante, niveau suivant** : l'écran de chargement se montre d'abord, l'ancienne ville est libérée ensuite (`monde.liberer()`).
- **Poids** : les ambiances de lumière, les mêmes dans les trois villes, ne sont plus qu'une fois dans le build (`vite.config.js`).
- **Tests** : `tests/entree-visible.test.js`. Manifeste **0.102.0**.

## Vue nette au loin (#683)

Décidé par le porteur (26/12) : le vrai décor se voit au loin, sans ralentir. De la place de la Bourse, on voit le pont de pierre et les
fenêtres de l'autre rive.

- **Brume par ville et par cran** : `brume` du plan, `{ "haute": [900, 1800], … }` (début et fin, en mètres ; `brumeDe()`, `src/logique/qualite.js`).
  Un cran absent garde l'ancienne règle (`distance` × `vue`) : c'est le cas de « minimale ». Le bord du décor reste voilé : rien n'apparaît d'un coup.
- **Personnes, véhicules et repères** gardent leur ancienne portée (1 120 m en haute, 700 m en basse ; `proche` de `brumeDe()`) : plus loin, ils
  ne feraient qu'un pixel, et les repères de toute la ville encombreraient l'écran.
- **Quartiers éloignés en détail** (`lointain` du cran : « haute » et « moyenne ») : le jeu commence avec les modèles allégés, comme avant. Trois
  secondes après l'entrée, les modèles détaillés arrivent un par un, du plus proche au plus lointain (`ajouterLointain()`,
  `src/logique/quartiers.js`), et seulement quand rien d'autre ne se charge. Leurs matières se compilent quelques maillages par image. Un quartier
  que la brume voile reste allégé.
  Un fichier absent ne bloque pas les suivants : il est redemandé dix secondes plus tard (0.107.1).
- **Si l'image ralentit** (moins de 28 i/s pendant 3 s), ce détail part le premier, avant le post-traitement et les crans, même en réglage manuel ;
  sa mémoire est rendue et il ne revient plus (`surveillerDebit()`, `libererDetail()`).
- **Téléphone** (« basse ») : brume repoussée ; détail au loin activé par #715, dans un budget (section « Quartiers éloignés sur téléphone »).
- **Ce qui paie le détail** : les matières des personnages et des véhicules sont figées comme celles du décor (1 à 3 ms par image) ; la liste
  des maillages reflétés par l'eau est refaite quatre fois par seconde, et non à chaque image ; un petit objet (tonneau, réverbère) ne se dessine
  plus quand il fait moins de quelques pixels, plus tôt dans un quartier éloigné (`tropPetit()`, `PART_VISIBLE`).
- **Arche sombre du pont de pierre** : `quantifier.py` donnait une échelle différente à chaque axe, ce qui faussait les normales d'un maillage étroit,
  donc sa lumière. La moitié des maillages de Bordeaux et de Nantes étaient un peu touchés. Une seule échelle pour les trois axes : la lumière est
  juste partout. Les modèles des trois villes ont été refaits : **27 fichiers à publier au déploiement**.

Mesures du 27/12 (`parcours.mjs --angle gl --mesure 5 --libre`, carte intégrée Intel, 1920 × 1080, haute), avant → après, tout en détail :

| Étape | Images par seconde | Appels de dessin | Triangles |
|---|---|---|---|
| Bordeaux, quai de la Bourse | 62,6 → 63,6 | 359 → 395 | 397 k → 438 k |
| Bordeaux, Quinconces (course) | 74,9 → 93,5 | 231 → 215 | 195 k → 185 k |
| Bordeaux, Chartrons | 72,4 → 73,8 | 240 → 232 | 193 k → 189 k |
| Bordeaux, pont de pierre (course) | 55,2 → 55,9 | 321 → 317 | 441 k → 436 k |
| Bordeaux, La Bastide | 57,2 → 62,3 | 364 → 526 | 326 k → 484 k |
| Marseille, quai des Belges | 54,5 → 68,0 | 360 → 375 | 368 k → 345 k |
| Marseille, Canebière (course) | 58,2 → 68,3 | 303 → 294 | 346 k → 339 k |
| Marseille, halles de Noailles | 58,6 → 60,9 | 243 → 226 | 341 k → 326 k |
| Marseille, ferry | 67,8 → 86,0 | 423 → 351 | 362 k → 295 k |
| Nantes, place du Commerce | 58,6 → 69,5 | 455 → 454 | 499 k → 507 k |
| Nantes, quai de la Fosse (course) | 61,5 → 59,6 | 311 → 531 | 260 k → 516 k |
| Nantes, Salorges | 57,6 → 80,3 | 302 → 268 | 232 k → 179 k |
| Nantes, Graslin | 56,8 → 58,9 | 426 → 569 | 392 k → 609 k |
| Nantes, château | 64,6 → 80,6 | 353 → 336 | 290 k → 280 k |

Le pont, la Fosse et Graslin restent un peu sous 60 i/s sur cette carte ; deux d'entre eux y étaient déjà. À la cadence de l'écran, dans ces trois lieux et aux
halles de Noailles : 51 à 54 i/s, comme avant (50 à 57), 1 % le plus lent à 23 ms au plus. L'occlusion à l'écran y coûte le plus. Au cran « basse » (812 × 375, densité 3) : 187 appels et
207 k triangles au plus, pour un budget de 250 et 250 k. Entrée aussi rapide qu'avant, et aucun à-coup nouveau à l'arrivée des quartiers.

- **Tests** : `tests/qualite.test.js`, `tests/quartiers.test.js`, `tests/quantifier.test.js`. Manifeste **0.105.0**. Socle et librairie : rien.

### Recette d'une ville : la vue au loin

1. Écrire `brume` dans le plan, cran par cran ; partir de `[900, 1800]`. La fin vaut au moins 1,5 fois le début, pour un voile progressif.
2. Regarder depuis les bords de la ville et les lieux dégagés (quais, ponts, places) : si le bout du décor se voit, rapprocher la fin.
3. Mesurer (`outils/mesure/parcours.mjs`) en « haute » (60 i/s au moins) et en « basse » (budgets de `BUDGETS`) ; trop lourd : rapprocher la brume.
   En « basse », regarder dans toutes les directions (caméra par défaut : `--tangage 0.24 --distance 6`), une fois tous les quartiers arrivés,
   et garder la cadence d'écran : avec `--libre`, le débit limité à 30 i/s descend un peu dessous et le jeu baisse de cran à tort.
   Dépassé : baisser `dalles` du cran (`CRANS`), jamais relever `BUDGETS`. Les deux modèles d'un quartier gardent la même grille de carreaux.
4. Vérifier l'arrivée des quartiers en marchant et en super course : aucun à-coup de plus qu'avec `?lointain=0`.

## Lumière du matin (#680)

Suite de l'essai « musée » (#672). Une ambiance de plus, `matin-rasant` (« Matin rasant »), dans les trois villes de 1880. **C'est la lumière
par défaut des trois** (choix du porteur, 27/12, manifeste 0.107.2). Pas de choix dans le menu. La fin d'après-midi reste dans les plans : `?ambiance=apres-midi`.

- **Soleil bas et chaud, propre à chaque ville** : sa place dans le ciel est réelle à cette latitude (vérifié par un test).

| Ville | Azimut, hauteur | Moment (heure solaire) | Ce qu'il éclaire | À l'ombre |
|---|---|---|---|---|
| Bordeaux | 148°, 21° | fin janvier, vers 10 h | place de la Bourse et quais de biais, porte Cailhau, colonnes rostrales | Grand-Théâtre (tourné vers l'ouest) |
| Marseille | 124°, 20° | fin février, vers 8 h 30 | hôtel de ville et quai du Port, fort Saint-Jean | halles de Noailles vues de la Canebière |
| Nantes | 163°, 28° | mi-février, vers 11 h | colonnes de la Bourse de biais, théâtre Graslin, quai de la Fosse | cathédrale, château vu de l'entrée |

- **Façades à l'ombre lisibles** : l'essai les laissait presque noires dans le jeu. Plus de lumière diffuse (`hemisphere` 0,65 et `environnement` 1,3 ;
  0,32 et 0,95 dans l'essai) et un contraste de 1,12. Les ombres portées restent nettes (`obscurite` 0,12).
- **Pour changer la lumière d'une ville** : `ambiance` de son plan, la valeur attendue dans `tests/ambiance.test.js`, puis version et build. La photo
  souvenir trouve sa place près de chaque emplacement avec les deux lumières (testé). Les mesures plus anciennes de ce fichier ont été faites l'après-midi.
- **Build** : seules les ambiances propres à une ville y sont en plus ; les communes ne sont gardées qu'une fois (`vite.config.js`).
- **Tests** : `tests/ambiance.test.js`, `tests/photo.test.js`, `tests/sequence.test.js`. Manifeste **0.107.0**, puis **0.107.2** (par défaut). Socle et librairie : rien.

Mesures du 27/12 (`parcours.mjs --angle gl --mesure 4 --libre --ambiance …`, carte intégrée Intel, 1920 × 1080, « haute »), deux passages de chaque
lumière en alternance, fin d'après-midi → matin rasant : aucun écart au-delà de celui de deux passages identiques.

| Étape | Images par seconde | Carte graphique |
|---|---|---|
| Bordeaux, quai de la Bourse | 63,5 → 64,0 | 15,1 → 15,4 ms |
| Bordeaux, pont de pierre (course) | 59,2 → 59,3 | 15,7 → 15,8 ms |
| Marseille, quai des Belges | 67,8 → 68,0 | 14,4 → 14,6 ms |
| Marseille, Canebière (course) | 69,9 → 70,2 | 14,8 → 14,7 ms |
| Nantes, place du Commerce | 69,3 → 69,3 | 13,8 → 14,0 ms |
| Nantes, Graslin | 59,1 → 58,9 | 16,3 → 16,4 ms |

Au cran « basse » (812 × 375, densité 3, plafonné par le jeu à 30 images par seconde) : même débit, mêmes appels de dessin, mêmes triangles.

### Recette d'une ville : la lumière

1. Relever vers où regardent les façades importantes (`angle` des `lieux` : la façade regarde à l'opposé).
2. Choisir un azimut et une hauteur du soleil réels pour la latitude, l'heure et la saison. La direction de la lumière s'en déduit, x vers l'est et z
   vers le sud : `[-sin(azimut) × cos(hauteur), -sin(hauteur), cos(azimut) × cos(hauteur)]`. Entre 30 et 80° de la façade, la lumière est rasante et
   les reliefs ressortent ; une façade tournée vers l'ouest reste à l'ombre le matin.
3. Regarder les façades à l'ombre d'abord : trop noires, monter `hemisphere` et `environnement`, pas l'exposition.
4. Comparer en « haute » et en « basse » (sans ombres portées ni correction tonale), à hauteur d'homme, de haut et vers le lointain.
5. Ajouter la ville à `VILLES` de `tests/ambiance.test.js` (sa latitude).

## En-tête commun (#704)

L'en-tête du portail (accueil, retour, nom de l'étape, XP, profil) reste affiché dans le jeu (`api.bandeau.afficher({ entete: true })`).

- **Retour**, en se promenant seul : l'écran de **choix du niveau** de la ville, où « Reprendre » ramène au même endroit (`revenirAuChoix()` de
  `src/main.js` : voyage enregistré, scène quittée). Appui maintenu. À plusieurs, le niveau est celui de l'équipe : le retour ouvre la page du jeu.
- **Choix du niveau** : un appui ramène à la page du jeu. **Écrans d'entrée** (code, salle) : la librairie revient au choix de départ.
- **HUD** (`.wt-hud`) : tout commence sous l'en-tête (`--nv-entete-place`), sur toute la largeur. Pendant la séquence du photographe, l'en-tête est
  caché avec le reste.
- Manifeste **0.109.0**. Librairie 0.114.0.

## Cadrage : les toits et le ciel, un seul tour, Lou à côté (#713)

- **Vue par défaut** (`cameraDepart()`, `src/logique/camera.js`) : recul de 6 m, tangage de 0,24, **regard relevé** de 0,15 radian
  (`REGARD_JOUEUR`). La caméra reste derrière le joueur mais vise plus haut que lui : le haut de l'image est à 20° au-dessus de l'horizon
  (6° avant), et le joueur descend dans l'image, pieds compris.
- **Le regard s'ajoute au réglage du joueur** : il garde le recul et la hauteur qu'il choisit. Au-delà de 8 m de recul, il s'efface peu à peu
  (`regardJoueur()`, nul à 20 m) : la vue d'ensemble et la vue de dessus ne changent pas.
- **Contre un mur, dans une pente** : la caméra monte comme avant. Son regard relevé et celui de la vue sont réunis par `regardTotal()`, borné
  à 0,35 et par les pieds du joueur, qui restent dans l'image : jamais le ciel seul. Au pied d'un immeuble, le toit peut rester hors de l'image.
- **Plan de drone** (`src/logique/drone.js`) : 14 m, tangage 0,35, regard 0,32 pour le tour et la super course ; regard 0,2 à bord, pour que le
  véhicule reste au-dessus du panneau du trajet. On passe d'une vue à l'autre sans replonger vers le sol.
- **Tour d'arrivée** : 13 s de rotation (`DUREE_TOUR`), un geste le passe toujours. **Un seul par arrivée** : `tourAFaire()` compare la ville à la
  dernière où l'on est entré (`jeu.tourVu`). Il ne recommence ni au niveau suivant, ni au retour du choix du niveau, ni après une salle
  d'attente. Deux cas corrigés : la salle d'attente qui ramène dans la même ville, et, en équipe, la page rechargée après plus de 10 min
  sans rien enregistrer (l'heure est maintenant gardée en quittant la page). Niveau de l'équipe changé pendant le chargement : le tour, qui
  n'avait pas lieu, se fait. Ville recommencée, ou quittée puis retrouvée : c'est une nouvelle arrivée.
- **Pendant le tour** : la ligne « À faire », la phrase d'accueil de Lou et les cartes d'avis sont là tout de suite. Attendent la fin : la phrase
  de Lou qui dit « à gauche » ou « à droite » (faux tant que la caméra tourne) et le conseil sur les monuments, à fermer d'un appui.
- **Lou marche à côté** (`placeACote()`, `src/logique/compagnon.js`) : à 1 m à droite et 0,5 m devant, vu de la caméra ; à gauche si un mur ou un
  coéquipier prend la place, sinon plus près (`PLACES`). Derrière le joueur, l'écran le coupait. Il règle son pas sur celui du joueur, et revient à sa place si celui-ci,
  arrêté, tourne la caméra. Quand la caméra tourne autour du joueur arrêté, tour d'arrivée compris, et qu'il la cache, elle s'écarte presque
  aussitôt (`A_COTE.cache`, 0.115.1). Séparé d'elle par un angle de mur, il y réapparaît au bout de 1,5 s.
- **Tests** : `tests/cadrage.test.js` (15° au-dessus de l'horizon au départ de chaque ville pendant tout le tour et derrière le joueur ; joueur et Lou
  entiers, debout et couché ; un seul tour), `tests/drone.test.js` (360°, vitesse). Manifeste **0.110.0**. Socle et librairie : rien.

### Mesures (avant → après)

`outils/mesure/parcours.mjs`, vue par défaut de chaque version (`--tangage 0.35 --distance 5`, puis `--tangage 0.24 --distance 6`), 4 s par lieu.
Cran « haute », 1920 × 1080, sans plafond d'écran :

| Lieu | Images par seconde | Appels | Triangles |
|---|---|---|---|
| Bordeaux, quai de la Bourse | 63,1 → 69,6 | 388 → 389 | 434 k → 439 k |
| Bordeaux, Saint-André | 67,8 → 66,1 | 228 → 231 | 307 k → 308 k |
| Marseille, quai des Belges | 67,4 → 71,4 | 354 → 365 | 335 k → 343 k |
| Marseille, Canebière (course) | 68,8 → 71,0 | 284 → 287 | 337 k → 338 k |
| Nantes, place du Commerce | 68,7 → 70,7 | 456 → 457 | 523 k → 524 k |
| Nantes, Graslin | 59,2 → 59,5 | 571 → 559 | 610 k → 605 k |

Cran « basse », 812 × 375, densité 3 (30 images par seconde au plus) : 29,4 à 30 avant comme après, 4 appels de plus au pire, 4 k triangles au plus.

## Un seul bouton pour Lou (#709)

« Lou » et « Autour de moi » faisaient doublon. Il reste le bouton de Lou (**C**, ou **Tab** pour choisir au clavier).

- **Un appui** (`boutonDeLou()`, `main.js`) : Lou part aussitôt vers l'objectif courant, et une bulle s'ouvre près du bouton **sans couper le
  jeu** (`src/ecrans/bulle-lou.js`). Elle contient ce que dit Lou, « Ne me guide plus » tant qu'elle guide, les lieux à moins de 60 m, et l'indice
  pendant une étape (−5 XP ; « chacun » en équipe).
- **Choisir un lieu** : le personnage y marche seul, toute commande l'arrête ; Lou cesse de guider ailleurs et l'accompagne.
- **Endroit inconnu** (objet à trouver sans `ouChercher`), ou tout vu : Lou le dit, ne part pas, et la bulle propose les lieux proches.
- **Elle se ferme** en touchant ailleurs, avec Échap (qui n'ouvre alors pas le menu), en rappuyant, quand un panneau s'ouvre ou quand
  l'objectif change. Le guide continue : seul « Ne me guide plus » l'arrête. À bord d'un véhicule, le bouton ne fait rien.
- **Liste vivante** : l'ordre de l'ouverture est gardé (rien ne bouge sous le doigt), les distances suivent, un objet ramassé disparaît.
- **Une seule bulle** : ouverte, elle porte aussi les paroles de Lou ; conseils, cartes d'avis et les chevrons de direction, sans texte, restent.
- **Clavier et lecteurs d'écran** : bouton avec `aria-expanded`, liste nommée « Lieux proches » ; Tab, ou Entrée sur le bouton, y mène le focus ; il
  revient à la scène à la fermeture. Tab, bulle déjà ouverte par C, y entre.
- **Compagnon désactivé** : le même bouton montre une boussole (« Lieux proches ») et n'ouvre que la liste.
- **Distance** : seulement dans la ligne « À faire ». Les repères n'ont que leur losange, et leur nom tout près : à portée (3 m), ou à 10 m pour
  celui de l'objectif (`PRES`, `texteRepere()`). « Derrière le bâtiment » a disparu : le losange en contour le dit. La pastille « Lou te
  montre… » aussi.
- **Tutoriel** : texte « Perdu ? » et cinq captures refaites. Une configuration déjà enregistrée garde ses anciens textes.
- **Tests** : `tests/bulle-lou.test.js`, `tests/vue.test.js`. Manifeste **0.111.0**. Socle et librairie : rien.

## Des fenêtres en volet, à trait doré (#710)

Les fenêtres étaient noires, à coins carrés : `.wt-panneau` n'avait pas de fond, le navigateur mettait le sien.

- **Une seule fenêtre commune** : `ouvrirPanneau()` (`src/ecrans/panneau.js`) et `.wt-panneau` (`src/styles.css`). Fond `--nv-fond`, trait
  `--nv-or`, coins ronds, en-tête plus clair (`--nv-surface`) avec le titre et la croix. L'en-tête ne défile pas, le corps défile.
- **Volet** : écran debout, il monte du bas (72 % de la hauteur au plus) ; écran couché et ordinateur, il vient de la droite (416 px, 56 % de
  la largeur au plus). La ville reste visible à côté. Sans glissement avec les mouvements réduits (appareil ou réglage du jeu).
- **Question sur un téléphone couché** : volet plus large (76 % au plus), textes à gauche, réponses à droite, visibles sans défiler. Étape
  réussie : l'explication prend la place des réponses.
- **En grand** (`wt-panneau--grand`) : carte, photo de 1880, tutoriel, avec le même trait. La séquence du photographe reste plein écran, sans trait.
- **Une seule façon de fermer** : la croix (Échap aussi). « Fermer », « Reprendre », « Plus tard », « Laisser », « Rester ici » et « Rester à quai » ont
  disparu. Restent les boutons qui font avancer, et « Annuler » avant d'effacer une ville. Sans autre bouton, la croix prend le focus.
- **Textes** : 15 px pour le courant, 14 px au moins ailleurs.
- **Menu** : une ligne par réglage ou par action ; interrupteurs (`role="switch"`), liste pour la qualité, pastilles pour la couleur.
- **Pseudo** : écran debout, le volet monte au-dessus du clavier du téléphone (`--wt-clavier`, `visualViewport`).
- **Tests** : `tests/fenetres.test.js` (aucune fenêtre sans fond ni bordure, croix seule). Manifeste **0.112.0**. Socle et librairie : rien.

## La conversation continue dans la même fenêtre (#712)

Chaque bouton fermait la fenêtre : il fallait retoucher le personnage après « Accepter » et après chaque bonne réponse.

- **Règle** : tant que la suite se passe au même endroit, elle glisse dans le volet déjà ouvert. Rien à régler par ville ni par mission :
  `src/logique/conversation.js` la déduit de `marquesDeMission()`, la source de la ligne « À faire » et de Lou (#708). Objet déjà trouvé, lieu
  déjà vu : le personnage passe directement à la suite.
- **« Accepter »** : le volet reste ouvert pendant l'appel au serveur, puis montre la première étape ; le pseudo, s'il le faut, y est demandé.
  Mission non commencée (réseau) : l'erreur est dite dans le volet, « Accepter » reste.
- **Bouton après une bonne réponse** (`texteDeLaSuite()`) : « Question suivante » (« Continuer » vers un objet à donner), « Voir l'objet »,
  « Terminer la mission », ou « J'y vais » s'il faut bouger : le volet se ferme et Lou part devant ; sans Lou, il se ferme seulement.
- **Question devant un objet** : sa fiche suit, avec « Mettre dans le carnet », puis la suite ou la réussite.
- **Mission réussie** : dans le même volet. « Une autre mission » s'ajoute, une fois les XP comptés, si le personnage à qui l'on parle en a une ;
  jamais ouverte d'office, jamais à la dernière mission du niveau (la photo et le bilan suivent).
- **La croix** ferme à tout moment ; retoucher le personnage reprend à l'étape en cours.
- **À plusieurs** : seuls ceux qui ont le volet ouvert voient la suite, chacun à son rythme. « Proposer à l'équipe » : le volet attend le leader
  et peut se fermer ; lancée, la mission y continue ; refusée, il le dit et redonne le bouton. Le bouton de la suite se met à jour si un
  coéquipier trouve l'objet entre-temps.
- **Accessibilité** : au changement de contenu, le focus va au titre et l'étape est annoncée. Les touchers du contenu ne comptent pas pendant
  0,5 s (`GARDE`), pour qu'un double toucher ne réponde pas sans lire. Pas de glissement avec les mouvements réduits.
- **Dans le code** : `ouvrirPanneau({ dans })` remplace le contenu du volet `dans` sans le fermer ; `panneau.fermer(apres)`.
- **Tests** : `tests/conversation.test.js` (toutes les missions de toutes les villes, avec et sans tout trouvé, et une ville fictive).
  Manifeste **0.113.0**. Socle et librairie : rien.

## Chaque ville ne montre qu'elle-même (#706)

La fiche, le choix du niveau et le tutoriel parlaient des trois villes à la fois, et les images du tutoriel montraient Marseille.

- **Textes de chaque ville** : `outils/fiches.js` (`TEXTES`), validés par le porteur, à ne pas changer sans lui. `node outils/schema.js` en fait
  `x-navinum.fiche` du manifeste, une version par scène (`champ` : `destinations.scene`). Le nombre de monuments et la médaille de l'arrivée
  sont pris dans le plan. Le marché et le village n'ont que l'affiche.
- **Choix du niveau** : image et phrase de la ville (`fiche.niveaux`, transmises au lancement ; le musée peut changer la phrase de chaque étape),
  sinon la description du manifeste, qui ne cite aucune ville. « Au programme » (`src/logique/programme.js`) est calculé sur la configuration :
  missions et personnages, monuments (ceux du niveau d'avant sont comptés, pas répétés), indices, médaille. Le nombre d'indices est un secret du
  serveur : on dit seulement qu'il y en a.
- **« S'ouvre quand le niveau 1 est fini »** sur la fiche : le portail le retire d'après `niveauxFinis` { ville: [niveaux] } de la mémoire du
  joueur, répété depuis `villes[ville].finis` (`src/logique/carnet.js`). Un joueur d'avant #706 le voit disparaître à sa prochaine visite du jeu.
- **Images** : `public/fiche/<scène>-<sujet>.webp` (1 600 × 1 000), vues prises dans le jeu ; celles de Marseille, Bordeaux et Nantes
  sont définitives depuis #707 (voir « Images des fiches »).
- **Tests** : `tests/fiche-ville.test.js`, chaque ville du jeu de données et une ville fictive. Manifeste **0.114.0**, librairie **0.116.0**.

### Recette d'une ville : la fiche et le choix du niveau

1. Ajouter la scène à `TEXTES` : affiche, une étape et une phrase par niveau, d'où à où vont les monuments (`du`), textes alternatifs et sujets
   des images : l'affiche, une par niveau, l'arrivée. Ne pas y écrire de nombre de monuments ni de nom de médaille.
2. Prendre les images dans le jeu (`outils/vues/prendre.mjs`, `outils/README.md`). Poser les images dans `public/fiche/` : `<scène>-<sujet>.webp`, 600 Ko au plus (viser 200 Ko). Le titre d'une étape correspond à son image.
   Deux propositions par image, prises d'avance dans le même fichier : le porteur choisit. Regarder ensuite la vraie fiche, debout et couchée (« Images des fiches »).
3. `node outils/schema.js`, puis `npm test` : la ville est vérifiée d'office (noms des autres villes, nombres, médailles, personnages présents
   au niveau dit, images livrées). Sans texte, elle garde la fiche commune, qui ne cite aucune ville.

## Ombre douce sous les personnages (#714)

Dans les crans sans ombres portées (« basse » et « minimale », le téléphone), le disque sous les personnages était **plus clair** que
les pavés.

- **Cause** : ce disque, dans les modèles (`outils/blender/humains.py`), est une surface opaque couleur sable `[180, 157, 120]`,
  choisie pour le sol clair des premières scènes et éclairée comme lui. Sur des pavés foncés, c'est une tache de lumière. En pente, il
  restait à plat et passait sous les pavés (Bordeaux, Accoules, Panier).
- **Ombre mélangée au sol** (`src/logique/ombres.js`, `OMBRE_DOUCE`) : noire, sans lumière propre, 50 % au centre et fondue au bord
  (opacité dans les sommets, aucune texture). Elle ne peut qu'assombrir ce qu'il y a dessous, la même dans toutes les ambiances.
- **Un seul maillage pour tous** (`src/scene/ombres.js`) : joueur, Lou, coéquipiers, habitants, conducteur et passants en sont chacun une
  instance (`thinInstance`), posée juste avant chaque image. Un appel de dessin au lieu d'un disque par personnage.
- **Couchée sur le sol dessiné** (`hauteurAffichee()`, `src/logique/terrain.js`) : le modèle coupe chaque case de 10 m du relief en deux
  triangles, le plus souvent par sa diagonale la plus courte (#814, « Les pieds dans le sol ») ; `hauteurSol()`, lissée, s'en écarte jusqu'à 30 cm dans une rue en pente. Les personnages,
  les objets, les véhicules et la caméra s'y posent aussi, à tous les crans (0.115.1) : les pieds ne s'y enfoncent plus. `hauteurSol()` dit
  seulement où commence la mer. À bord, l'ombre suit le plancher.
- **Crans « haute » et « moyenne »** (0.115.1) : les passants, qui ne portent pas de vraie ombre (trop d'appels de dessin), ont cette ombre
  douce ; un appel en plus pour tous. Leur disque n'entre plus dans la silhouette (`src/scene/vie.js`).
- **Objets à ramasser** (0.115.1) : la même ombre dans les crans légers, de la taille de leur ancien disque (`rayonDisque()`). Les disques
  couleur sable des modèles ne se montrent plus jamais. Les groupes à leur poste ont leur propre ombre peinte, déjà sombre.
- **Tests** : `tests/ombres.test.js`, `tests/terrain.test.js`. Manifeste **0.114.1**, puis **0.115.1**.

## Quartiers éloignés sur téléphone (#715)

Le détail des quartiers éloignés (#683) est activé au cran « basse », dans les trois villes. « Minimale » ne change pas. `?lointain=0` pour comparer.

- **Budget tenu, carreau par carreau** : avec le cadrage de #713, une vue dépassait déjà le budget sans ce détail (333 k triangles pour 250 k), et
  allait à 513 k avec. Les modèles détaillé et allégé d'un quartier ont la même grille (carreaux de 250 m environ) : chaque carreau est montré dans
  l'une ou l'autre version (`src/logique/dalles.js`, `src/scene/dalles.js`). En détail : tout ce qui est à moins de 150 m, puis les carreaux
  suivants, du plus proche au plus lointain, tant que la vue tient dans `dalles` du cran (170 appels, 190 k triangles pour la ville ; le reste
  du budget va aux personnes, véhicules et objets).
- **Rien ne change quand on tourne la tête** : le choix vaut pour toutes les directions. Il est refait tous les 15 m, avec une marge pour ne pas
  aller et venir. Le quartier du joueur est partagé lui aussi : ses carreaux du fond peuvent passer en allégé.
- **Mémoire** : au plus trois quartiers en détail à la fois (`quartiersMax`), à moins de 600 m (`porteeLointain`) ; un quartier laissé derrière est
  libéré.
- **Chargement** : trois secondes après l'entrée, un modèle à la fois ; d'abord l'allégé du quartier du joueur, puis le détail des autres.
- **Petits téléphones** (`lointainPermis()`, `src/logique/qualite.js`) : rien de plus n'est chargé si la mémoire annoncée est sous 4 Go, si
  l'économie de données est active ou si la connexion est lente (3G ou moins). Un iPhone n'annonce rien : il y a droit.
- **Si l'image ralentit** : ce détail part le premier, sa mémoire est rendue, il ne revient pas.

Pire vue de chaque lieu (12 directions, 812 × 375, « basse », cadence d'écran, 27/12), avant → après :

| Ville | Appels de dessin | Triangles | Textures | Téléchargé en plus (compressé) |
|---|---|---|---|---|
| Bordeaux | 258 → 209 | 329 k → 246 k | 57 → 53 Mo | 5,4 Mo |
| Marseille | 226 → 185 | 298 k → 222 k | 43 → 47 Mo | 3,7 Mo |
| Nantes | 274 → 214 | 304 k → 229 k | 55 → 53 Mo | 1,6 Mo |

30 images par seconde partout (plafond du téléphone), mesurées sur un ordinateur : l'essai sur un vrai téléphone reste à faire. Le poids est celui du
lieu de départ ; il augmente en visitant les autres quartiers.

- **Tests** : `tests/dalles.test.js`, `tests/qualite.test.js`, `tests/quartiers.test.js`. Manifeste **0.115.0**. Socle et librairie : rien.

## La Rochelle vers 1880 : un port vide, un bassin plein (#717)

Quatrième ville de la chaîne (lot #716), partie 1/8. Scène `src/scenes/la-rochelle/plan.json`, `enPreparation` jusqu'à #724 : ouverte par `?scene=la-rochelle` seulement.
Origine : la Grosse Horloge. Deux quartiers. Tours et monuments sont encore de simples volumes de l'IGN.

- **Deux hauteurs d'eau** : la mer est basse (0 m du jeu, -2,8 m NGF, basse mer de vive-eau), les deux bassins à flot sont pleins, 4,8 m plus haut.
  Ces `nappes` { contour, hauteur } sont une donnée de `outils/ign/la-rochelle/1880.json`, dessinées dans le modèle ; **rien à déclarer dans le plan**.
- **On ne marche ni sur la vase, ni sur l'eau** : la chaîne met le relief à 0 sous les nappes comme sous la mer, et pose le même bord de quai. Le jeu
  n'a pas de règle nouvelle et les `murs` n'ont pas servi : aucun mur invisible (test tous les 5 m).
- **Vase** (`vases`) : du quai vers le chenal, en pente douce. Dessin plausible : le relief de l'IGN, relevé sur l'eau, n'en dit rien.
- **Un seul miroir** (cran « haute », `niveauDuMiroir()`, `src/logique/eau.js`) : un miroir ne vaut que pour une hauteur et redessine la ville. Il se
  pose sur le bassin à moins de 120 m de la caméra, sinon sur la mer. L'autre eau garde ses vagues et le reflet du ciel, sans les
  façades. Une seule hauteur d'eau (les trois autres villes) : rien ne change.
- **Horizon** : eau jusqu'à 3 km, baie, autre rive, restes de la digue de Richelieu, terres (`terres`) tout autour. Test : aucun trou jusqu'au bout
  de la brume (1 800 m), dans toutes les directions, depuis cinq endroits.
- **Marseille, Bordeaux et Nantes** reconstruites : 42 fichiers identiques à l'octet près.

| Quartier | Détaillé | Allégé | Terrain |
|---|---|---|---|
| `q1` Le port | 3,9 Mo | 1,1 Mo | 33 Ko |
| `q2` La ville | 4,3 Mo | 1,4 Mo | 47 Ko |

Mesures du 27/12, sur un ordinateur : « haute » 1920 × 1080, 58 à 60 images par seconde, 200 appels et 233 k triangles au pire ; « basse » 812 × 375, pire
vue de chaque lieu dans 12 directions : 118 appels, 141 k triangles, 33 Mo de textures, 30 images par seconde (plafond). Essai sur un vrai téléphone à faire.

- **Tests** : `tests/la-rochelle.test.js`, `tests/eau.test.js`, `tests/eau-scene.test.js`, et les tests communs aux scènes. Manifeste **0.116.0**. Socle et
  librairie : rien.

### La ville de 1880 : Gabut, canal Maubec, remparts, gares (#718)

Partie 2/8. Tout est dans `outils/ign/la-rochelle/1880.json` (raison et sources à chaque règle), sauf le décor au loin, dans `outils/blender/la-rochelle.py`.

- **Gabut** (`rempart_du_gabut.py`) : rempart et bastion n° 1 du plan de 1873, à moitié démolis. **Dessin plausible : l'état du rempart en 1880 est
  inconnu.** Mur, échauguette et pierres au sol d'après la gravure de 1868. On passe par les brèches.
- **Canal Maubec** : ouvert, plein jusqu'à ses vannes (`nappes`), avec sa retenue hors de la zone de marche. Largeur : IGN ; hauteur de l'eau et vannes : plausibles.
- **Canal de la Verdière : pas dessiné.** L'avenue Jean-Guiton est à 1,8 km à l'ouest, hors de la carte, et ni le plan de 1873 ni la carte de
  l'état-major ne montrent ce canal ouvert dans la ville.
- **Saint-Jean-du-Pérot** (`eglise_saint_jean_du_perot.py`) : trois vaisseaux, toit d'ardoise, clocher octogonal de 1754, toujours debout. Façade et dôme : plausibles.
- **Maisons accolées à Saint-Sauveur** : cinq, le long du canal. Leur nombre et leur côté ne sont pas connus.
- **Rails et plaque tournante** des bassins, mur de mer, hangars du chantier de construction, arbres du cours Richard et jardin du quai Valin : plan de 1873.
- **Bâti d'aujourd'hui** : Gabut, esplanade et kiosques ôtés ; immeubles d'après 1880, ou sans année à l'IGN (`sans_annee`), ramenés à la hauteur de
  leurs voisins d'avant 1880.
- **Au loin**, sans y aller : remparts et fossé (`terres`), gare d'Orléans et gare des Charentes, et le reste de la ville close, en maisons sans détail.
- **Caméra** : quinze sortes d'objets essayées (buter, longer, tourner), aucun bond.

| Quartier | Détaillé | Allégé | Terrain |
|---|---|---|---|
| `q1` Le port | 4,2 Mo | 1,3 Mo | 34 Ko |
| `q2` La ville | 4,8 Mo | 1,8 Mo | 47 Ko |

Mesures du 27/12, sur un ordinateur : « haute » 1920 × 1080, 60 images par seconde sur six lieux, 231 appels et 281 k triangles au pire ; « basse »
812 × 375, pire vue de chaque lieu dans 12 directions : 124 appels, 158 k triangles, 34 Mo de textures, 30 images par seconde (plafond). Essai sur un
vrai téléphone à faire.

- **Tests** : `tests/la-rochelle.test.js` (brèches et mur du Gabut, tour du canal, hauteur du bâti récent, voies libres, remparts hors de la ville, sources).
  Manifeste **0.117.0**. Socle et librairie : rien. Scripts communs (`ville.py`, `retouches.py`, `terrain.py`) inchangés.


### La tour Saint-Nicolas, premier monument détaillé de près (#719)

Partie 3/8. `outils/blender/monuments/tour_saint_nicolas.py`, sur les outils communs de `pierre_usee.py`. Règle de détail et budget :
`outils/README.md`, « La Rochelle vers 1880 ».

- **État de 1880** : parapet arasé, **sans créneaux** (refaits par Lisch de 1884 à 1888) ; corbeaux en partie tombés, petits toits, tourelle d'escalier
  et mât. Pas d'échafaudage : il n'est vu qu'en 1884. D'après les photographies 34FI 3513 et 34FI 3514 et la gravure de 1868.
- **Forme** : quatre tourelles rondes engagées et une tour carrée plus haute au sud-ouest, 37 m, 24 cm de dévers **vers l'est**.
- **Rampe et courtine de 1695**, à l'est : la porte du bas est fermée, on n'y monte pas.
- **Dessin plausible** : meurtrières et corbeaux un à un, toits de la terrasse, pente et bas de la rampe.
- **Tests** : `tests/la-rochelle.test.js` (budget de chaque monument, version allégée de même étendue, hauteur, corbeaux, dévers, sources).
  Manifeste **0.118.0**. Socle et librairie : rien. `ville.py` accepte une couleur par sommet ; les fichiers des trois autres villes ne changent pas.

| `q1` Le port | Avant (#718) | Avec la tour |
|---|---|---|
| Détaillé | 4,2 Mo | 4,9 Mo |
| Allégé | 1,25 Mo | 1,30 Mo |
| « Basse », 812 × 375, pire vue | 124 appels, 158 k triangles | 125 appels, 166 k triangles |
| « Haute », 1920 × 1080, pire étape | 231 appels, 281 k triangles | 232 appels, 290 k triangles |

Images par seconde, sur un ordinateur : 60 en « haute », 30 (plafond) en « basse ». Essai sur un vrai téléphone à faire.

### Les tours de la Chaîne et de la Lanterne, la Grosse Horloge où l'on passe (#720)

Partie 4/8, au niveau de détail de la tour Saint-Nicolas. Un script par monument dans `outils/blender/monuments/`, tous sur `pierre_usee.py`.

- **Tour de la Chaîne** (`tour_de_la_chaine.py`) : 21 m, **ni toit ni créneaux**, ouverte sur le ciel depuis l'explosion de 1651, un grand mât vers
  l'ouest. L'ouvrage bas à embrasures, à l'est, vient du plan de 1873 : le bord du quai a été ramené à sa vraie place (7 m plus à l'est).
- **Tour de la Lanterne** (`tour_de_la_lanterne.py`) : 55 m, **flèche haute et pointue** (1868, 1873, 1884). Ni créneaux, ni balustrade, ni pinacle sur la
  tourelle d'escalier : l'« état actuel » de Lisch et la photographie de 1884 ne les montrent pas.
- **Grosse Horloge** (`grosse_horloge.py`) : une seule arcade, 5,9 m de large, 6,6 m sous la clé. On y passe du port à la ville.
- **Pas de grande arche** entre les deux tours du port : simple hypothèse de Lisch.
- **Voûte et caméra** : les personnages passent entre les deux `pieces` ; la donnée `voutes` (obstacle de sorte 4 des terrains) arrête la caméra sous la pierre
  quand on relève la vue. Une ville sans `voutes` garde ses terrains à l'octet près.
- **Dessin plausible** : petites baies une à une, hauteurs exactes de la Grosse Horloge, sculptures simplifiées, hauteurs de l'ouvrage de la Chaîne.
- **Tests** : `tests/la-rochelle.test.js` (budget, étendue de l'allégé, hauteurs, passage libre, voûte), `tests/terrain.test.js` (sorte 4).
  Manifeste **0.119.0**. Socle et librairie : rien.

| Triangles | Détaillé (12 000 au plus) | Allégé (1 500 au plus) |
|---|---|---|
| Tour de la Chaîne | 2 700 | 449 |
| Tour de la Lanterne | 5 732 | 872 |
| Grosse Horloge | 6 802 | 1 294 |

| `q1` Le port | Avant (#719) | Avec les trois monuments |
|---|---|---|
| Détaillé | 4,9 Mo | 5,8 Mo |
| Allégé | 1,30 Mo | 1,42 Mo |
| « Basse », 812 × 375, pire vue | 125 appels, 166 k triangles | 126 appels, 177 k triangles |

### L'hôtel de ville, l'hôtel Fleuriau, la Bourse, le temple et la cathédrale (#721)

Partie 5/8. Les trois monuments du carnet au niveau de détail de la tour Saint-Nicolas, le temple et la cathédrale en décor plus simple. Un script par
monument dans `outils/blender/monuments/`, tous sur `facades.py`, nouveau module des façades classiques (`outils/README.md`).

- **Hôtel de ville** (`hotel_de_ville_renaissance.py`) : mur crénelé, tour et son **petit clocher de 1878**, grande galerie Renaissance sur la cour,
  perron, aile du sud refaite à partir de 1874. **On entre dans la cour** par la grande porte et on marche sous la galerie. Ni horloge ni drapeaux.
- **Hôtel Fleuriau** (`hotel_fleuriau.py`) : maison **habitée**, porte close, sans plaque ni enseigne (le musée date de 1982).
- **Bourse** (`hotel_de_la_bourse.py`) : années 1760, sept arcades sous lesquelles on marche. La cour à colonnade n'est pas faite : aucun plan sûr.
- **Temple** (`temple_saint_michel.py`), rue Saint-Michel. **Cathédrale** (`cathedrale_classique.py`) : **sans ses deux tours**, jamais bâties ; le
  clocher de Saint-Barthélemy, à côté, en volume simple.
- **Dessin plausible** : hauteurs, sculptures simplifiées, couleur du petit clocher, bois brun des portes, nombre de travées de la Bourse, volume du
  clocher de Saint-Barthélemy ; façade de l'hôtel de ville sur la rue dessinée finie, alors que le chantier dure jusqu'en 1885.
- **Tests** : `tests/la-rochelle.test.js` (budget, étendue de l'allégé, porte, cour, galerie et arcades libres, voûtes, porte close de Fleuriau).
  Manifeste **0.120.0**. Socle, librairie et moteur du jeu : rien.

| Triangles | Détaillé (12 000 au plus) | Allégé (1 500 au plus) |
|---|---|---|
| Hôtel de ville | 11 973 | 1 492 |
| Hôtel Fleuriau | 4 231 | 574 |
| Bourse | 3 421 | 464 |
| Temple | 2 542 | 202 |
| Cathédrale | 8 526 | 1 330 |

| `q2` La ville | Avant (#720) | Avec les cinq monuments |
|---|---|---|
| Détaillé | 4,8 Mo | 6,7 Mo |
| Allégé | 1,76 Mo | 1,93 Mo |
| « Basse », 812 × 375, pire vue de la ville | 126 appels, 177 k triangles | 137 appels, 209 k triangles |

### Les arcades de la rue du Palais, la carte, les plaques et le voyage rapide (#722)

Partie 6/8.

- **Rue du Palais, côté ouest : on marche sous les arcades**, du carrefour de la rue Chef-de-Ville à la Bourse, sous elle, puis jusqu'à la rue Dupaty.
  Le rez-de-chaussée des maisons de l'IGN recule de 3,3 m sous l'étage ; un pilier arrête, l'étage est une voûte qui n'arrête que la caméra. La règle
  `galerie` et son dessin (`outils/ign/galeries.py`, `outils/blender/monuments/galerie_arcades.py`) ne nomment aucune ville (`outils/README.md`).
- **Décor en creux** (70 cm, on n'y entre pas) : côté est de la rue du Palais, côté nord de la rue Chef-de-Ville, rue des Merciers.
- **Mini-carte** : vase brune, chenal et bassins pleins bleus (`vases` lues par `carte.py`).
- **Plaques** : 51 noms, chacun avec l'ouvrage où il se lit (plan de 1873, Jourdan 1861, Delayant 1870, Musset 1890, Couneau 1904). Le cours des Dames
  porte « Cours Richard ». 41 voies sans nom ni plaque, faute de source : Rue Admyrauld, Rue Eugène Fromentin, Rue Thiers, Rue Léonce Vieljeux, Rue Saint Jean du Pérot (noms changés à une date inconnue), et
  36 dont aucun ouvrage consulté ne parle (`rues` de `1880.json`).
- **Voyage rapide** : six lieux au port, cinq en ville. **« La ville »** n'existe qu'au niveau `explorateur`, ouverte dès l'arrivée.
- **Dessin plausible** : nombre et forme des arcades (une par travée régulière), maisons de la rue des Merciers et de la rue Chef-de-Ville qui en avaient.
- **Tests** : `tests/la-rochelle.test.js`. Manifeste **0.121.0**. Socle, librairie et moteur du jeu : rien.

| `q2` La ville | Avant (#721) | Avec les arcades |
|---|---|---|
| Détaillé | 6,7 Mo | 8,0 Mo |
| Allégé | 1,93 Mo | 1,95 Mo |
| « Basse », 812 × 375, pire vue de la rue du Palais et des rues à arcades | non mesuré | 121 appels, 215 k triangles |

### Le port vivant : bateaux couchés, vie des quais, soleil du matin (#723)

Partie 7/8.

- **Bateaux de pêche couchés sur la vase** : 73 voiliers, tous différents (longueur, teintes, voile serrée ou qui sèche), serrés aux trois quais puis épars au
  milieu, hors du chenal. Ils sont fondus dans le décor : aucun appel de rendu de plus.
- **Cinq trois-mâts à flot** dans les deux bassins, 4,8 m plus haut que la mer. **Vapeur de l'île de Ré** au quai Duperré : celui de Nantes, posé
  sur la vase. Nouvelles clés facultatives d'un vapeur de `vie` : `hauteur` (m) et `echoue` (ni tangage ni fumée).
- **Deux feux d'alignement** (`feu_d_alignement.py`), à leur place du plan de 1873 : tour blanche à huit pans du quai Valin, tour ronde du Gabut.
- **Quais** : piles de bois du Nord au bassin extérieur, filets qui sèchent, charrettes, marchandises, bornes d'amarrage ; passants dans les deux
  quartiers, charrettes attelées, cinq groupes au travail, mouettes. Costumes du jeu ; la coiffe de 16FI 234 n'est pas faite (il faudrait un modèle).
- **Matin rasant propre à la ville** : soleil à l'est, un peu au nord (24° de haut, un matin de juin). Il éclaire les façades du cours Richard, l'est et le nord
  des tours. Les façades du quai Duperré, tournées vers le sud, sont à l'ombre : on ne peut pas avoir les deux.
- **Vase mouillée** : matière `vase` à elle, un peu plus lisse, qui luit face au soleil.
- **Portée** (`portee`, clé facultative de `vie`) : passants et groupes à plus de 130 m sont éteints ; sans elle, ils étaient dessinés derrière les maisons.
- **Mouvements réduits** : bateaux, passants, charrettes, pavillons arrêtés ; pas de mouettes.
- **Dessin plausible** : place, nombre et couleurs des bateaux et des marchandises, hauteur des feux, marée basse à cette heure-là.
- **Tests** : `tests/la-rochelle.test.js` (bateaux sur la vase, hors du chenal et sans se toucher, trajets libres, soleil possible à cette latitude), `tests/vie.test.js`.
  Manifeste **0.122.0**. Socle et librairie : rien.

| Pire vue | Avant (#722) | Avec le port vivant |
|---|---|---|
| `q1` Le port, détaillé / allégé | 5,8 Mo / 1,42 Mo | 6,4 Mo / 1,68 Mo |
| « Basse », 812 × 375, douze directions | 137 appels, 215 k triangles | 160 appels, 239 k triangles, 30 images par seconde (plafond) |
| « Haute », 1920 × 1080, en marchant et en courant | non remesuré | 347 appels, 513 k triangles, 60 images par seconde |
| « Haute », super course sur les quais | 60 images par seconde | 56 images par seconde (60 le long des bassins) |

Carte graphique intégrée (Intel) d'un ordinateur portable. En super course, la foule fait perdre 4 images par seconde ; Nantes est à 51 à 56 dans la même mesure.
Essai sur un vrai téléphone à faire.

### Missions, deux niveaux, médailles et fiche (#724)

Partie 8/8. La scène n'est plus `enPreparation` : elle est proposée dans l'admin. Textes validés par le porteur, repris mot pour mot.

| Niveau | Missions | Monuments | Durée calculée (rapide à lent) |
|---|---|---|---|
| 1 · Premiers pas | « Le port qui se vide » (Mathurin), « Un port pour demain » (Armand) | 3 | 21 min (14 à 34) |
| 2 · Toute la ville | « Derrière la façade » (Adèle), puis « La ville assiégée » (Samuel) : ordre conseillé, pas imposé | 8 | 27 min (18 à 46) |

Durées calculées sur les vrais terrains, mêmes hypothèses que « Recette des niveaux et durées ». Tout le niveau 1 est côté port.

- **Exposition** : « Villes de 1880 » (`villes-de-1880`), avec Marseille, Bordeaux et Nantes ; il reste une place (cinq parcours au plus, #598).
- **Récompenses** : événement `monuments.decouverts.la-rochelle`, une règle et une médaille par niveau (« Premiers pas à La Rochelle », « La Rochelle 1880 »).
- **Mission sobre** : `ton: sobre` sur une mission (champ « Ton » de l'admin). Lou n'y plaisante pas et ne crie pas de joie (situations `…Sobre` de
  `src/logique/repliques.js`), hoche la tête au lieu de sauter ou de danser. Sans `ton`, rien ne change. Mission d'Adèle seulement pour l'instant.
- **Lou contourne les bassins** : du quai Duperré à l'écluse, le chemin s'écarte de 70 m de la ligne directe ; Lou disait « je ne trouve pas le
  chemin ». Seconde recherche plus large (`GRAND_DETOUR`), seulement quand la première échoue.
- **Fond de la photo** : `photo.fonds` du plan, `{ "<emplacement>": { "x", "z" } }`, dit ce qu'on doit voir derrière le groupe quand la dernière mission
  finit là. Au bout du cours Richard : les deux tours, comme Armand l'annonce. Facultatif ; une autre ville garde sa place habituelle.
- **Lieux** : Mathurin est au bord du quai, devant les bateaux ; la Grosse Horloge est un lieu ; trois arbres du cours Richard, qui cachaient la tour
  Saint-Nicolas au départ, sont ôtés.
- **Fiche** : quatre images prises dans le jeu (affiche, un niveau chacun, arrivée), au choix du porteur avant la mise en ligne.
- **Tests** : `JeuWorldTripLaRochelleMissionsTest`, `JeuWorldTripGamificationTest`, `JeuWorldTripVoyageAPlusieursTest`, et côté jeu `missions`, `monuments`,
  `lou-sait`, `repliques`, `compagnon`, `photo`, `bord-quai`, `fiche-ville`. Manifeste **0.123.0**. Socle et librairie : rien.

## Robes d'époque des habitantes et des passantes (#728)

Dans les villes de 1880, les femmes portaient le tailleur court du modèle `femme`. Elles ont maintenant leur modèle, `femme1880` : corsage, jupe
froncée jusqu'aux chevilles, col montant. Le marché et le village, d'aujourd'hui, gardent `femme` ; les joueuses ne changent pas.

| Apparence | Robe | Qui |
|---|---|---|
| `poissonniere` | corsage violet, jupe bleu nuit, fichu rouge, tablier blanc | Rosa, Louise, passantes |
| `marchande1880` | corsage ocre, jupe brique, fichu jaune, tablier bleu | Fanny, Madeleine, Hortense, passantes |
| `ouvriere1880` | robe gris-bleu, coiffe blanche, tablier écru | Perrine, Jeanne, étals de Nantes |
| `dame1880` | robe prune, châle, chapeau, chignon | Adèle, passantes, voyageuses des tramways |

- **Fabrication** : `outils/blender/robe.py`, appelé par `humains.py` quand un humain a un réglage `robe`. Il reprend les outils des costumes de la
  photo (`costumes1880.py`), mais pas `costume1880-jupe` lui-même : 4,4 Mo, une seule pose, jupe attachée au bassin, que les jambes traverseraient.
- **Marche** : la jupe a seize os (huit panneaux, articulés au genou). À chaque image, chaque panneau s'écarte juste assez pour les jambes. Pas plus
  courts (`pas`), avec leur propre foulée : les pieds ne glissent pas. La part des points des jambes qui traversent l'étoffe est mesurée à la
  fabrication (`traverse` de `src/personnages.json`, 1 % au plus dans les tests) : 0,1 % en marchant, 0,8 % en courant.
- **Doigts** : ils ne bougeaient jamais ; leurs os sont ôtés. Le squelette compte moins d'os que les autres, jupe comprise.
- **Assise** : le modèle a sa pose `assis`, que `src/scene/figurants.js` préfère à celle de `POSES` quand elle existe.
- **Passantes** : une silhouette de plus (`dame1880`), trois robes sur six ; version de loin d'un quart des triangles, comme les autres.
- **Tests** : `tests/personnages.test.js`, `tests/scenes.test.js`. Manifeste **0.124.0**. Socle et librairie : rien.

| | Avant (`femme`) | Avec les robes (`femme1880`) |
|---|---|---|
| Modèle | 827 Ko, 8 849 triangles (2 211 de loin) | 807 Ko, 9 260 triangles (2 314 de loin) |
| « Haute », super course à La Rochelle (trois quais) | 55, 56 et 60 images par seconde | 55, 56 et 60 images par seconde |
| « Basse », 812 × 375, étal de Nantes | 171 appels, 215 k triangles | 172 appels, 215 k triangles |

Carte graphique intégrée d'un ordinateur portable. Essai sur un vrai téléphone à faire. Formes et couleurs plausibles, sans source.

## Ferry-boat d'après les photographies (#729)

Le bateau de Marseille était fait de quelques boîtes. C'est maintenant un petit vapeur de traversée, avec ce que montrent les photographies anciennes.

| Élément | Source |
|---|---|
| Ligne ouverte en 1880 (le 3 juin selon [3]), deux vapeurs, *Mouche IV* et *Mouche VII* | [1], [2], [3] concordent ; aucun document de 1880 n'a été vu |
| Coque sombre à liston clair, bouts relevés, garde-corps à balustres clairs, mince cheminée noire qui traverse la toile, grands bancs au milieu du pont, roue à un bout | photographie du bateau de profil, sans date ni légende [2] |
| Toile à deux pans sur des montants fins, bouts larges et ouverts où l'on monte, défenses en cordage | carte postale « La Traversée du Bâteau Mouche » [3], après 1880, sans date |
| 13 m sur 4,70 m environ, 45 passagers | bateau **actuel** [1] ; les cotes de 1880 ne sont pas connues. Le nôtre garde 13,4 × 4 m |

Sources : [1] https://fr.wikipedia.org/wiki/Ferry_Boat_(Marseille) ; [2] page « Bref historique » de l'ancien exploitant,
https://web.archive.org/web/20160215062723/http://ferryboat-marseille-info.com/page-d-exemple/ ; [3]
https://provenceetmoi.canalblog.com/pages/notre-ferry-boat/39899612.html (cite aussi l'*Indicateur marseillais* : « Compagnie des Bateaux-mouches
de Marseille »). Aucune de ces images n'est dans le dépôt. Les archives municipales n'ont pas été consultées : rien trouvé en ligne.

**Supposé** : les couleurs (photographies en noir et blanc), la forme de la barre et de la chaufferie. **Écart voulu** : sur les photographies la toile
couvre tout le pont ; ici sa partie arrière est roulée, sinon elle cacherait les joueurs à la caméra. Aucun texte du jeu ne décrit ces détails.

- **Formes** (`src/scene/bateau.js`, calculées, aucune ressource à publier) : coque bordée de virures, pont de seize planches, bancs, toile creusée
  entre ses arceaux. Deux maillages (bois et toile, fer) au lieu de trois ; couleurs par sommet, tirées de `couleurs` du plan (`ferry`, `tendelet`,
  `voitureBois`, `voitureFer`).
- **Matières** : une carte du bois de 64 × 64 calculée au chargement (veines, joints entre les planches) et son relief.
- **Inchangés** : places des joueurs et de Lou, obstacle de la caméra, route, embarquement, traversée à plusieurs (`tests/ferry*.test.js` tels quels).
- **Tests** (`tests/vehicule-scene.test.js`) : coque dans la route dégagée, aucune pièce dans la place d'un joueur ou de Lou, pont sous chacun, faces
  du bon côté, 5 500 triangles au plus. Manifeste **0.125.0**. Socle et librairie : rien.

| Pendant la traversée | Avant | Après |
|---|---|---|
| « Haute », 1920 × 1080, sans plafond d'écran (deux passages) | 78 et 78 images par seconde, 431 appels, 323 k triangles | 77 et 76, 427 et 428 appels, 337 k |
| « Basse », 812 × 375 | 31,8 images par seconde (plafond), 135 appels, 116 k triangles | 31,8, 134 appels, 121 k |

`outils/mesure/parcours.mjs --etapes ferry`, carte graphique intégrée d'un ordinateur portable. Essai sur un vrai téléphone à faire.

## Chevaux, calèches et charrettes (#730)

Chevaux et voitures étaient faits de boîtes et de facettes. Toutes les villes ont maintenant les mêmes formes lisses, calculées au chargement :
aucune ressource à publier, aucun nom de ville dans le code.

- **Cheval** : corps, encolure et tête d'un trait, crinière en mèches, queue, sabots ; collier, sellette, avaloire, traits, bride à œillères et rênes.
- **Allures** (`poseCheval()`) : chaque jambe a deux os. Le genou plie vers l'avant, le jarret vers l'arrière. Au trot, les pieds se posent en diagonale ;
  au pas, l'un après l'autre. Un pied posé recule exactement d'autant que le cheval avance : il ne glisse pas. À l'arrêt et en mouvements réduits, le cheval se tient debout.
- **Voiture de place** (`fiacre`) : une calèche à capote relevée (cerceaux, banquette, lanternes, garde-boue, ressorts) remplace la caisse fermée.
- **Charrette** : plateau de planches, ridelles, barriques cerclées de fer et tenues par une corde.
- **Roues** : rondes, à douze rayons, huit de loin. Celles du tramway tournent aussi.
- **Tramway** (`construireVoiture()`) : flancs rentrés vers les roues, baies arrondies, toit bombé, tablier galbé, garde-corps à barreaux. Celui de Nantes,
  sans chevaux, en profite. Places, arrêts, obstacles et trajets inchangés.
- **Version simple au loin** : moins de la moitié des triangles, au-delà de `distanceDetail(cran)` (30 m en « Haute », 14 m en « Basse »), comme les humains.
- **Couleurs** du plan (`couleurs`) : celles d'avant, et `cuir` (harnais), `banquette`. Pour les circuits, `fiacreCapote` est la toile de la capote.
- **Inchangés** : emprises, trajets, vitesses. Seule la foulée change (`FORMES_CIRCUIT`) : 2,4 m au trot, 1,5 m au pas.
- **Plausible, jamais présenté comme un fait** (#549) : modèle de voiture, harnais, couleurs. Aucun texte du jeu n'en parle.
- **Tests** : `tests/attelage.test.js` (pieds, os, emprises, sens des faces, versions simples) et `tests/vehicule-scene.test.js` (tramway, places libres).
  Manifeste **0.126.0**. Socle et librairie : rien.

| Bordeaux, deux passages | Avant | Après |
|---|---|---|
| « Haute », 1920 × 1080, sans plafond d'écran, quai de la Bourse | 74 et 66 images par seconde, 374 à 382 appels, 377 à 398 k triangles | 81 et 76, 382 appels, 381 k |
| « Haute », quai des Salinières | 77 et 69 images par seconde, 336 appels, 398 k triangles | 79 et 76, 355 appels, 418 k |
| « Basse », 812 × 375, quai de la Bourse | 30 et 32 images par seconde (plafond), 193 appels, 184 k triangles | 30 et 30, 201 appels, 188 k |
| « Basse », 812 × 375, quai des Salinières | 31 et 31 images par seconde (plafond), 145 appels, 153 k triangles | 31 et 31, 156 appels, 166 k |

Carte graphique intégrée d'un ordinateur portable : l'écart d'un passage à l'autre dépasse celui entre les deux versions. Essai sur un vrai téléphone à faire.

## Ralentissements passagers de la promenade (#731)

**Mesure** : promenade de 3 minutes par ville (marche et course par tranches de 10 s, « Où aller ? » demandé à Lou à chaque lieu atteint), « Basse »,
812 × 375, processeur ralenti 4 fois, profil des fonctions pendant chaque image de plus de 50 ms. Ordinateur portable, les quatre villes en même temps.

| | Images de plus de 50 ms | de plus de 100 ms | de plus de 250 ms | La plus longue | Temps cumulé |
|---|---|---|---|---|---|
| Marseille | 94 → 21 | 7 → 2 | 1 → 0 | 297 → 206 ms | 5,9 → 1,5 s |
| Bordeaux | 72 → 34 | 20 → 5 | 12 → 2 | 815 → 320 ms | 10,1 → 2,7 s |
| Nantes | 391 → 21 | 9 → 3 | 3 → 1 | 467 → 334 ms | 23,3 → 1,7 s |
| La Rochelle | 35 → 7 | 16 → 1 | 8 → 1 | 609 → 379 ms | 6,0 → 0,7 s |

**Cause principale : le chemin de Lou**, 529 des 592 images lentes et 88 % de leur temps cumulé. Deux défauts :

- **Recherche refaite à chaque image** : collée à un mur (sa marge n'y tient pas), Lou ne trouvait aucun chemin et recommençait à l'image suivante,
  en explorant à chaque fois jusqu'à 240 m autour d'elle pour rien. Elle se décolle maintenant du mur (`decoller()`), la recherche s'arrête quand elle est enfermée,
  et un échec n'est réessayé qu'après `REESSAI` (500 ms).
- **Longs trajets calculés dans une seule image** : jusqu'à 18 s d'image figée pour un lieu à 1,4 km (Nantes, processeur ralenti). `chercherChemin()` et `poursuivre()`
  (`trajet.js`) étalent la recherche, `CALCUL` (6 ms) par image. Pendant ce temps, Lou attend sur place. La recherche est aussi plus rapide : estimation adaptée aux
  8 directions, file sans objet par case, murs trouvés en quelques essais (`premierObstacle()`), obstacles voisins sans liste créée (`unObstaclePres()`).

| « Où aller ? », processeur ralenti 4 fois | Image la plus longue | Lou part après |
|---|---|---|
| Marseille, 257 m | 345 → 51 ms | 0,7 s |
| Marseille, 639 m | 4 072 → 101 ms | 5,0 s |
| Bordeaux, 894 m | 4 755 → 59 ms | 0,3 s |
| Bordeaux, 1 206 m (de l'autre côté du fleuve) | 11 150 → 102 ms | plus de 9 s |
| Nantes, 200 m | 563 → 39 ms | 0,8 s |
| Nantes, 1 380 m | 18 326 → 129 ms | 6,6 s |
| La Rochelle, 251 m | 1 397 → 46 ms | 1,6 s |

- **Trajets** : mêmes départs et arrivées dans 96 essais au hasard, aucun chemin perdu, aucune ligne dans un mur, longueur à 1 % près.
- **Endroit inaccessible** : si on ne l'apprend qu'après plusieurs images, `guider()` a déjà répondu vrai ; l'événement `perdu` le dit alors.
- **Ce qui reste**, non corrigé : première compilation d'une matière quand elle apparaît à l'écran (une à quatre images de 100 à 380 ms par promenade), arrivée d'un quartier
  (une ou deux images de 90 à 180 ms), ramasse-miettes (moins de 70 ms). La sauvegarde n'apparaît dans aucune image lente, mais l'essai tourne sans serveur Navinum.
- **`cheminVers()`** (lieu proche choisi dans la bulle, 60 m au plus) reste calculé d'un coup.
- **Image** : inchangée. **Tests** : `tests/chemin-lou.test.js`. Manifeste **0.127.0**. Ressources, socle et librairie : rien. Essai sur un vrai téléphone à faire.
- **Avec le guidage à l'écran** (0.128.0, `montrerLeCote()`) : tant que son chemin se calcule, Lou ne montre aucun côté (vers la cible à vol d'oiseau, ce serait
  parfois le mauvais), et la recherche avance même si la cible est hors de l'écran. Deux tests dans `tests/chemin-lou.test.js`.

## Sur un vrai téléphone : haut du jeu, zoom et indice de l'équipe (#765)

Retour d'un essai à deux (28/12, un iPhone et un Android).

- **Haut du jeu caché à l'entrée (iPhone)** : le HUD était placé dans la page, l'en-tête sur l'écran. Une page restée défilée (écran de chargement plus
  haut que l'écran, clavier) glissait donc Lou et « À faire » sous l'en-tête. Chrome remet la page en haut tout seul ; Safari peut garder le
  défilement, surtout que les `100vh` du thème y dépassent la partie visible. Cause probable, **pas reproduite sur un iPhone** : le même effet est
  obtenu dans Chrome en défilant la page de force. Désormais `.wt-jeu` est fixe comme l'en-tête, la page n'est plus haute que l'écran, et
  `ouvrirLaVille()` la remet en haut.
- **Zoom** : plus de boutons + et − sur un écran tactile, on pince. Sans pincer : curseur « Distance de la caméra » du menu (`commandes.recul`,
  proportions égales comme le pincement). Ordinateur : inchangé.
- **Indice de l'équipe** : avec un compagnon, plus de ligne ni de bouton « Aide » sur la scène. L'indice d'un coéquipier arrive par une carte
  (« Indice de Léa · −5 XP chacun », et son texte), retirée à l'étape suivante ; il reste en tête de la bulle de Lou, aussi après un rechargement. Sans
  compagnon, la ligne repliable (#592) reste.
- **Tutoriel** : texte « Pincer : zoomer » et trois captures refaites sans les boutons. Une exposition dont la configuration est enregistrée garde son texte.
- **Tests** : `tests/telephone.test.js`, `tests/voix-hud.test.js`, `tests/bulle-lou.test.js`, `tests/lou-equipe.test.js`, `tests/camera.test.js`. Manifeste
  **0.128.1**. Ressources, socle et librairie : rien.

## La boussole du bloc « À faire », une couleur par joueur, une seule bordure (#766)

Essai réel à deux (28/12) : le bloc « À faire » donne la mission, la direction et la distance, et le porteur l'a compris trop tard. Maquette
validée le 28/12.

- **Boussole** (`src/ecrans/a-faire.js`) : cadran de 72 px (64 en 360 px de large, 60 en paysage) dont l'aiguille montre la cible, vue de la
  caméra ; l'action et le lieu au milieu ; la distance en grand à droite. Sans direction à donner (« ici », objectif sans endroit), le signe
  de l'objectif (« 2/3 », « ! », icône) prend la place de l'aiguille. Aucun texte n'est coupé : les 126 lignes possibles du jeu de données tiennent (74 px
  de haut en paysage, 108 au plus en 360 × 640).
- **Ouvert, puis replié** (`src/logique/repli.js`) : le bloc s'ouvre seul au début d'une mission (#828 ; avant : à l'arrivée et à chaque nouvel objectif), une fois l'écran libre
  et le nom de la ville parti. Il se replie dès que le joueur marche. L'étape change pendant qu'il marche (un coéquipier l'a fait avancer) : 4 s pour la
  voir. Un toucher l'ouvre ou le replie ; ouvert ainsi en marchant, il reste jusqu'au départ suivant. Un voyage rapide n'est pas de la marche.
- **« Suis la flèche ! »** : bulle de la première fois, `tutoriel.bulles.boussole`, dite par Lou s'il y en a une (sa tête, son trait). À plusieurs, la
  phrase « Ce que l'un trouve compte pour toute l'équipe. » s'y ajoute. Sur un petit écran, le bloc attend qu'elle parte pour se déplier. Une exposition
  dont la configuration est enregistrée sans cette bulle ne la montre pas : la cocher dans l'onglet « Tutoriel ».
- **Une couleur par joueur** : pastilles des deux cartes à `--nv-joueur-N`, plus grandes, avec l'initiale ; la mienne aussi, à plusieurs.
- **Une seule bordure** : `--wt-bordure` (3 px, `styles.css`) pour le bloc, les cartes d'avis, les fenêtres et le trait sous leur titre, les bulles et les
  conseils. Un nouveau bloc du jeu la reprend ; les filets intérieurs restent à 1 px.
- **Accessibilité** : `aria-expanded` suit l'ouverture, une seule annonce par objectif, le focus revient à la scène s'il était dans le bloc qui se
  replie ; mouvements réduits : ni animation du bloc, ni rotation du chevron.
- **Tutoriel** : les cinq captures refaites. **Tests** : `tests/repli.test.js`, `tests/a-faire.test.js`, `tests/conseils.test.js`. Manifeste **0.129.0**.
  Ressources, socle et librairie : rien.

## Mission gagnée, mission proposée, nouvelle mission (#769)

Même essai à deux (28/12) : le passage d'une mission à l'autre ne se voyait pas, et la proposition ressemblait à une « invitation » sans
explication. Maquette et textes validés le 28/12. Vaut pour toutes les villes, sans réglage : tout vient de la configuration des missions.

| Moment | Le leader | Les autres |
|---|---|---|
| Gagné | « Mission réussie ! », jusqu'au bouton « En route » | la même chose |
| Proposition | carte : qui propose, le titre, avec qui, « Lancer pour l'équipe », « Plus tard » | sous « À faire » : « Tom la lance pour vous deux », rien à toucher |
| « Plus tard » | la carte part | notification « Tom préfère attendre » |
| Lancée | bandeau « Nouvelle mission pour l'équipe », titre, premier objectif, 4 s ou un toucher | la même chose |

- **Mission réussie** (`ouvrirReussite()`) : plein écran par-dessus la scène, pastilles des joueurs présents, « Bravo à l'équipe ! », XP, médailles,
  phrase de Lou, confettis, et la suite (`suiteDeLaMission()`) : prochaine mission et personnage à voir, mission déjà commencée par l'équipe, photo ou bilan du
  niveau. Le mot du personnage, « Le savais-tu ? » et le bilan se déplient. La carte « Nouvelle médaille » de l'en-tête est cachée derrière : la médaille y est déjà.
- **Mission `sobre`** : « Mission terminée », sans bravo, ni confettis, ni couleur de fête.
- **Seul** : le même écran sans l'équipe, et le même bandeau, sans proposition.
- **Joueur occupé** : fête et bandeau attendent l'écran libre, dans l'ordre (`jeu.annonces`, file de `src/logique/avis.js`). Une mission dont la première
  étape s'ouvre aussitôt dans le volet n'a pas de bandeau. Page en veille pendant qu'une mission finit et que la suivante est lancée : la
  première est quand même comptée et fêtée (`finManquee()`).
- **Notifications d'équipe** : étape réussie, objet trouvé, lieu vu, indice, proposition repoussée. Pastille et bordure à la couleur du joueur
  (`joueur` d'un avis) ; un toucher les ferme sans rien ouvrir, sinon elles partent seules (6 s). Rien si le volet ouvert le montre déjà. Lou ne le répète
  plus : elle dit seulement la suite.
- **Bouton « Couper les voix » supprimé** : rien ne disait ce qu'il faisait. Le réglage n'était gardé que le temps de la page, personne ne reste donc sans
  voix. `couperSon()` reste dans la librairie.
- **Accessibilité** : une annonce par moment ; la carte du leader est atteignable au clavier et ignore un toucher dans la première demi-seconde ; mouvements
  réduits : ni confettis, ni entrée animée.
- **La Rochelle** : textes de Mathurin (« pêcheur breton », venu de l'île de Groix). Une exposition déjà enregistrée garde les siens.
- **Tutoriel** : capture `equipe.webp` refaite. **Tests** : `tests/annonces.test.js`, `tests/missions-equipe.test.js`, `tests/voix-hud.test.js`. Manifeste
  **0.130.0**. Ressources, socle et librairie : rien.

## Se répartir la recherche, et des indices qui disent où aller (#767)

Même essai à deux (28/12) : les deux joueurs cherchaient le même objet côte à côte, et un indice payé ne disait pas où aller. Vaut pour toutes les
villes ; textes validés par le porteur le 28/12.

- **Lou propose** (`paroleDuPartage()`), une fois par mission, à la première étape où il faut trouver un objet, s'il y a au moins deux joueurs présents.
  Rien d'imposé, rien d'envoyé : chacun l'entend de sa Lou.

| Quand | Phrase (`src/logique/repliques.js`) |
|---|---|
| Il lui reste des monuments à voir | « On se partage le travail ? Qui cherche la carte des fonds ? Qui va voir les monuments ? » |
| Plus de monument, ou seulement dans un quartier fermé | « Partez chacun de votre côté : le premier qui trouve la carte des fonds aide toute l'équipe ! » |
| Mission `sobre` | « Vous pouvez vous partager les recherches. Ce que l'un trouve compte pour tous. » |

- **Elle attend que le bloc « À faire » se replie** (le joueur marche, ou le ferme) : déplié sur un téléphone, il couvrirait la bulle. La phrase est aussi
  annoncée aux lecteurs d'écran. Coupée par un message vocal, elle est redite. Page rechargée pendant la recherche : redite une fois.
- **Trouvaille d'un coéquipier** : la notification à sa couleur (#769), « Léa a trouvé le registre des marées ! Ça compte pour vous deux. »
- **Indices** : le premier dit où aller, dans douze étapes de Bordeaux, Nantes et La Rochelle. **Flèche** sur toutes les étapes de recherche, aussi au niveau 2.
- **La Rochelle** : la ligne nomme l'objet. Sans `aChercher`, elle dit « ce qu'Armand demande ».
- **Tutoriel « À plusieurs »** : « partagez-vous le travail. Ce que l'un trouve compte pour tous. »
- **Une exposition déjà enregistrée garde ses textes et ses étapes sans flèche** : recharger le jeu de données.
- **Tests** : `tests/a-faire.test.js`, `tests/lou-sait.test.js`, `JeuWorldTripMissionsTest`. Manifeste **0.131.0**. Ressources, socle et librairie : rien.

## Le carnet de l'équipe, et un bonus au premier qui trouve (#770)

Vaut pour toutes les villes, à plusieurs seulement ; seul, rien ne change.

> Depuis #840 (fin de ce fichier), les objets repartent de zéro à chaque partie : « le carnet » veut dire ici celui de la partie, recopié dans le carnet personnel.

- **Objet de mission** : celui que l'étape en cours fait chercher (`ouChercher`). Trouvé par un joueur, il entre dans le carnet de toute l'équipe avec
  « Trouvé par Léa », sa pastille et sa couleur (« Trouvé par toi » pour elle). Un objet ramassé en se promenant reste personnel ; si une mission le
  demande plus tard, il est partagé à ce moment-là, sans bonus.
- **Il reste dans la scène des autres**. Sa fiche dit « C'est déjà dans ton carnet : Léa l'a trouvé. », bouton « Ramasser ». Le ramasser : ni doublon, ni
  second compte, ni annonce à l'équipe, ni bonus.
- **Où c'est gardé** : `trouves: { "0/la-rochelle/registre-des-marees": "Léa" }` dans l'état partagé, pour toute la partie (60 objets au plus ; le premier
  écrit l'emporte). Chacun le recopie dans son carnet (`recevoir()`), donc aussi après un rechargement ou une absence. Dans la mémoire du joueur,
  `carnet.recus` ne garde que l'objet, **jamais le nom du coéquipier** : après la partie, le carnet dit « Trouvé par ton équipe ».
- **Couleur** : celle du joueur dans l'équipe au moment où l'on regarde. S'il n'est plus dans la partie, son nom reste, sans pastille.
- **Objet refusé** par le personnage à l'étape où il a été trouvé (deux objets proches) : il ressort des carnets de ceux qui l'avaient reçu.
- **Bonus** : +5 XP (typologie « En équipe ») au premier, une fois par objet et par partie, dans sa notification ; les XP de mission sont les mêmes pour
  tous. Événement `objet.trouve` `{ groupe, objet }`, `objet` étant l'`ouChercher` de l'étape ; le serveur décide qui est le premier
  (`x-navinum.decouvertes`, `premier`). Compté dans les XP du voyage (`missions.bonus` dans la mémoire). Points : règle du manifeste, réglable dans l'admin.
- **Limite** : comme toute découverte, le serveur croit le jeu quand il dit « trouvé » ; il contrôle l'endroit, la partie, l'ordre et le nombre de fois.
- **Tests** : `tests/carnet-equipe.test.js`, `JeuWorldTripVoyageAPlusieursTest`, `DecouvertesTest`. Manifeste **0.132.0**, **à importer** (règle d'XP et
  déclaration) ; jeu de données : rien à recharger. Socle : option `premier`. Librairie : rien à changer dans le code.

## Le vrai chemin : boussole, chevrons et Lou (#779)

Retours du porteur (29/12, La Rochelle, seul) : tout le guidage mesurait à vol d'oiseau, à travers l'eau et les murs. Textes et maquette validés. Vaut
pour toutes les villes, sans réglage.

- **Un seul guide** (`suiviChemin()`, `src/logique/guidage.js`) : le chemin de `trajet.js` jusqu'à l'objectif, lu par la boussole, les chevrons et Lou. La
  flèche vise le prochain point du chemin, les mètres sont ceux qui restent à marcher (du bassin à flot au cours Richard : 510 m, et non 202).
- **Quand il est refait** : autre but, objet ramassé ou quartier ouvert, voyage rapide, joueur à plus de 3 m du chemin sans voir l'étape, ou 10 m de plus à
  marcher ; une fois par seconde au plus. Une étape est passée dès que la suivante est en vue : couper par une place ne change rien.
- **Calcul en plusieurs images** : 4 ms par image. L'ancien chemin reste affiché en attendant ; vers un nouveau but, la boussole patiente 1,5 s, puis
  montre la ligne droite. La recherche ne remplit plus ses tableaux d'avance : c'était l'image la plus longue (jusqu'à 43 ms sur l'ordinateur).
- **Aucun chemin**, ou en véhicule : la flèche vise le but à vol d'oiseau, et Lou ne dit rien de la distance.
- **Chevrons** (`src/logique/direction.js`, `src/ecrans/direction.js`) : trois, sans texte, au bord de l'écran du côté où tourner, 2 secondes avant un vrai
  virage à la vitesse du moment (35° au moins, mesurés sur 12 m avant et après). Ils partent quand le joueur a tourné ou passé le virage. Virages rapprochés :
  l'un après l'autre. Dans le mauvais sens : du côté le plus court pour se retourner. Jamais sur un bouton. Rien à moins de 8 m du but ou avec une fenêtre.
  Depuis #828 : **en course seulement**, jamais de l'autre côté que la boussole, et aucun virage quand le but se rejoint tout droit (« Retours de Bordeaux », plus bas).
  Lecteurs d'écran : « C'est à gauche. », « Fais demi-tour. ». Mouvements réduits : fixes.
- **Lou montre le même point que la flèche** quand elle se tient à côté du joueur (#792, plus bas).
- **Lou** (`suiviParoles()`), chaque phrase une fois par but, à sa cadence habituelle (20 s entre deux paroles : arrivé vite, on n'entend pas tout) :

| Situation | Phrase |
|---|---|
| 30 m de plus à marcher | « On s'éloigne. Appuie sur mon bouton, je te montre le chemin. » |
| 15 m plus loin à vol d'oiseau, 10 m de moins à marcher | « Il faut faire le tour : c'est le bon chemin ! » |
| Moins de 60 m à marcher | « On approche ! » |
| Moins de 25 m | « On y est presque ! » ou « C'est tout près, regarde autour de toi. » |
| Devant le personnage ou l'objet | « C'est ici ! » |

- **Bloc « À faire »** : le chevron est un vrai bouton de 44 px (`.wt-mission__bascule`), qui ouvre et ferme, au doigt et au clavier.
- **Tests** : `tests/guidage.test.js`, `tests/direction.test.js`, `tests/guidage-villes.test.js` et `-2` (tous les trajets de toutes les villes). Manifeste
  **0.133.0**. Jeu de données, ressources, socle et librairie : rien.

## Bouton d'action rond, « Nouvelle mission » en deux blocs, compteurs dans le carnet (#780)

Retours du porteur (29/12, seul, téléphone en portrait), maquette validée. Vaut pour toutes les villes, sans réglage.

- **Bouton d'action** (`.wt-action`) : un rond de 72 px avec le symbole de l'action, le verbe dessous. Sur un écran tactile : au-dessus du joystick, à sa
  gauche en paysage ; décalé vers la gauche sur un petit écran debout, où la colonne des boutons descend jusque-là. À la souris : en bas à droite. Mêmes touches.
- **Symboles** : `symbole()` (`src/ecrans/interactions.js`), un par verbe : « Parler », « Examiner », « Partir », « Monter à bord », « Monter »,
  « Entrer ». Un verbe inconnu a une main. Nouveau verbe : une ligne dans `SYMBOLES` et son dessin dans `src/affichage/icones.js`.
- **Le nom** est au-dessus du point à portée, sans le métier (`nomCourt()`). Il reste entier à l'écran et s'écarte des autres blocs (`versLEcran()`,
  `ecarterBulle()`), même si le point sort par le côté ; la bulle de Lou l'évite. Point derrière la caméra : pas de nom à l'écran. Le nom complet est dans
  l'étiquette lue du bouton (« Parler · Rosa, marchande de poissons »).
- **« Nouvelle mission »** : le titre de la mission est dans l'en-tête de la fenêtre (`surtitre` de `ouvrirPanneau()`). Le personnage parle dans une bulle
  claire, avec son visage, son nom et son métier ; dessous, un cadre « Ta mission en 4 étapes » avec des ronds, cochés pour ce qui est déjà fait. Lou parle
  après la liste. Le bouton, sur toute la largeur, reste visible ; seuls les textes défilent. En paysage : fenêtre plus large, étapes sur deux colonnes.
- **Visage** : le portrait déjà livré pour l'apparence du personnage (`portraitLivre()`, `outils/portraits/`). Nouvelle apparence : relancer l'outil, un test
  le vérifie. Sans portrait : un rond avec un symbole.
- **Compteurs** : dans le bouton du carnet, qui s'ouvre où qu'on le touche : objets de la destination, monuments et missions du voyage. En colonne debout, en
  ligne couché ; en paysage étroit (720 px au plus), le carnet passe sous les autres boutons. Un compteur sur 0 est caché. Depuis #809, chaque compteur
  est un bouton qui ouvre son onglet.
- **XP** : l'étoile est partie. L'en-tête commun montre le total du joueur, tous jeux confondus, et chaque gain (« +40 XP ») au moment où il arrive.
- **Tutoriel** : ses images sont refaites avec le nouvel affichage, et les repères replacés (`ECRANS_PAR_DEFAUT`, `outils/schema.js`).
- **Tests** : `tests/bouton-action.test.js`, `tests/score.test.js`. Manifeste **0.134.0**. Jeu de données, ressources, socle et librairie : rien.

## Suivre un lead à plusieurs : essai (#781, étape 1)

**Éteint par défaut** : le jeu ne change que si le **leader** (celui qui crée la partie) a `?suivre` dans son adresse. Il l'écrit une fois dans l'état
partagé (`suivre: true`) ; les autres n'ont rien à régler. Ni choix des groupes, ni second lead, ni limite à 6 joueurs : étape 2, après l'avis du porteur.

- **Essai sur trois appareils** : sur le premier, ouvrir le jeu depuis le portail, ajouter `&suivre=1` à la fin de l'adresse et recharger la page ; « Créer une
  partie ». Sur les deux autres, ouvrir le jeu normalement, « Rejoindre une partie » et le code. Le premier lance. Pour arrêter : une nouvelle partie sans
  le paramètre.
- **Le personnage** (`src/logique/suite.js`) marche dans les pas du lead, à sa place dans la file (1,5 m derrière lui, puis 1,1 m entre deux joueurs). Il passe où le
  lead est passé, avec les mêmes collisions, et règle sa vitesse sur son retard (super course comprise). Voyage rapide, plus de 25 m, ou 1,5 s sans avancer :
  il est posé près du lead, avec un fondu court (sans fondu en mouvements réduits).
- **La vue** reste au joueur : rien ne la tourne, même à bord d'un véhicule. Le joystick laisse la place à « Tu suis Léa » ; les touches de marche ne font rien.
- **Véhicule** : quand le lead monte, les autres montent avec lui. **Destination suivante** : quand le lead est prêt, ils le sont aussi.
- **Il garde** : « Parler » et « Examiner » (aussi pour ce que le lead a devant lui), la voix, le carnet, la carte, le menu. **Il n'a pas** : accepter ou
  proposer une mission, répondre à une étape, prendre un objet, le véhicule, le départ, le voyage rapide, « Aller près de », les lieux de la bulle de Lou.
- **Jamais bloqué** : lead parti, ou sans position reçue depuis 10 s (téléphone en veille), le joueur retrouve le joystick et tout le jeu normal. Le nouveau
  leader de la partie prend la suite ; le lead revenu, on le suit de nouveau. Lead à bord sans lui, ou pas encore dans la ville : il marche librement.
- **Tests** : `tests/suite.test.js`. Manifeste **0.135.1**. Jeu de données, ressources, socle et librairie : rien.

## Retours de La Rochelle (#783)

Retours du porteur (29/12, seul, ordinateur). Vaut pour toutes les villes, sans réglage.

- **« Mission réussie »** (`ouvrirReussite()`) : titre, bravo, XP, médailles, Lou (`.wt-fete__gagne`) et le bouton restent à l'écran ; seuls la prochaine mission et
  « Le mot de… » défilent (`.wt-defile`), quand ils sont dépliés. Écran couché : deux colonnes, ordinateur compris. Petit téléphone couché : textes serrés.
- **Bulle du bouton de Lou** : « Ne me guide plus » (avant : « Arrête-toi », pris pour une phrase de Lou). Elle se ferme quand le joueur se remet à marcher, comme le
  bloc « À faire » (`marcher()`, `src/logique/repli.js`) ; ouverte en marchant, elle reste jusqu'au départ suivant. Le guide continue.
- **De quel côté** (`coteDuBut()`, `src/logique/compagnon.js`) : le long d'un mur, un chemin commence souvent par un pas de côté ou en arrière, et Lou disait
  « derrière nous » d'un personnage devant le joueur. But à moins de 40 m (`EN_VUE`), devant la caméra et non caché par un bâtiment : « devant nous ».
  Sinon, le vrai chemin (#779). Un but en vue de l'autre côté d'un bassin est aussi « devant nous » ; la boussole, elle, montre le chemin.
- **Objet peut-être déjà au carnet** (`consigneDeLEtape()`) : à une collecte, la consigne devient « Regarde dans ton carnet : tu l'as peut-être déjà. » si le joueur
  avait un objet possible avant l'étape, ou si un coéquipier l'a trouvé. Elle ne dit pas lequel. Dans la fenêtre de l'étape, le détail de « À faire » et le
  carnet. Objet refusé, ou ramassé pour cette étape : la consigne de la configuration.
- **Bulle claire** (`parole()`) : chez un personnage, sa question et sa réaction à une réponse fausse, avec son visage et son nom, comme « Nouvelle mission »
  (#780). Devant un objet : le texte simple.
- **Tests** : `tests/bulle-claire.test.js`, `tests/bulle-lou.test.js`, `tests/compagnon.test.js`. Manifeste **0.136.0**. Jeu de données : une réplique (à recharger).
  Ressources, socle et librairie : rien.

## Contourner les passants et les attelages (#784)

Le joueur traversait les passants, les fiacres et les charrettes. Il les contourne maintenant, comme un lampadaire. Vaut pour toutes les villes, sans réglage.

- **Ce qui compte** (`src/logique/mobiles.js`) : les passants (un cercle de 30 cm) et les attelages à terre (`emprise` de `FORMES_CIRCUIT`, tournée avec eux)
  **affichés**, à moins de 9 m (`autour()` de `src/scene/vie.js`). Ils ne dévient pas et ne s'arrêtent pas. Le tramway en route n'en fait pas partie.
- **Joueur qui marche** (`avancerParmi()`) : il glisse autour, par le côté libre le plus court, et passe derrière quelqu'un qui traverse. Autour d'un mobile arrêté,
  il garde le côté choisi.
- **Mobile qui arrive sur lui** (`ecarter()`) : il est écarté de côté, à 2,6 m/s au plus, un peu avant le choc ; jamais devant, un cheval le pousserait tout le long
  de la rue. Les murs, l'eau, les quartiers fermés et les limites l'arrêtent toujours.
- **Jamais coincé** : sans place d'aucun côté (entre une calèche et un mur), il traverse. Gêné 4 s sans sortir d'un cercle de 3 m, il traverse aussi.
- **Jamais emmené** (#837) : un passant qui va de travers pouvait garder le joueur contre lui et l'emporter, loin de là où il allait. Gêné plus d'une seconde
  en avançant de moins de 0,5 m/s dans la direction voulue, le joueur passe derrière lui ; sinon il finit par le traverser, même déplacé de plus de 3 m.
  Une fois dégagé, il contourne de nouveau les suivants, sans avoir à lâcher le joystick.
- **Lou** contourne passants, attelages et joueur, sans recalculer son chemin. Entre elle et lui, c'est elle qui s'écarte.
- **Marche automatique** (`suivreTrajet()`) : une étape sous un passant arrêté est remplacée par une place à côté ; gênée, elle patiente jusqu'à 8 s au lieu de 1,5 s.
  Poussée hors de son chemin puis arrêtée par un coin de mur, elle revient sur le chemin (`retourAuChemin()`, 3 fois par étape au plus) avant d'abandonner (#837).
- **Rien ne change** à bord, pendant le tour d'arrivée, un dialogue ou la photo : le joueur y reste où il est, et un passant peut encore le traverser.
  À plusieurs, chacun a sa propre foule : un coéquipier peut sembler traverser un passant qu'il ne voit pas.
- Ces mobiles ne sont ni dans la grille des obstacles, ni dans le calcul des chemins (#779), ni dans le recul de la caméra.
- **Bordeaux** : le trajet `place-de-la-bourse` passait sur l'emplacement du même nom ; il le contourne à 3 m.

Coût (Bordeaux, place de la Bourse, joueur qui marche dans la foule, Chrome, carte intégrée, deux passages chacun) :

| Réglage | Processeur par image, avant | après | Images par seconde |
|---|---|---|---|
| « haute », 1920 × 1080 | 9,9 et 11,3 ms | 9,8 et 9,7 ms | 67 à 78, sans différence |
| « minimale », 812 × 375 | 4,2 et 4,4 ms | 4,4 et 4,3 ms | 32 (le plafond) |

Le calcul seul, avec 42 mobiles serrés autour du joueur : 0,02 ms par image, 0,1 ms dans le pire centième. Aucun dessin de plus. **Aucun vrai téléphone n'a été essayé.**

- **Tests** : `tests/mobiles.test.js` (cas un par un, puis des foules tirées au hasard), `tests/foule-villes.test.js` et `foule-villes-2.test.js` (toutes les villes : trajets, puis
  toutes les missions à pied dans la foule). Manifeste **0.137.0**. Ressources, socle et librairie : rien.

### Recette d'une ville : les passants et les attelages

1. Aucun trajet (`vie.trajets`, `vie.circuits`) ne bouche un passage étroit : à côté de chaque passant ou attelage, il reste 70 cm libres, d'un côté au moins.
2. Aucun ne passe sur le départ, la sortie, un emplacement, un personnage, un objet ou un arrêt.
3. `npm test` le vérifie pour toute ville nouvelle, sans rien régler, avec ses missions jouées à pied dans la foule, en mouvement et immobile.
4. La foule dépend de l'heure : un seul instant ne montre pas tous les blocages. `tests/foule-instants*.test.js` (#837) rejoue chaque marche à 30 instants (10 ms
   par marche) et donne l'instant fautif. Une grande ville nouvelle : lui faire son fichier, comme Nantes et Bordeaux, pour que la suite reste rapide.
5. Une calèche qui fait demi-tour sur le joueur peut encore le traverser une seconde environ (1 marche sur 1 000) ; il n'est pas bloqué.

## « Nouvelle partie », seul ou à plusieurs (#786)

Sur l'écran d'entrée d'une ville commencée, « Nouvelle partie » ouvre un choix (`src/ecrans/nouvelle-partie.js`), dans toutes les villes :

| Choix | Effet |
|---|---|
| **Jouer seul** | Comme avant : confirmation, ville effacée, on recommence |
| **Jouer à plusieurs** | Écrans communs (créer, rejoindre avec un code, salle d'attente) ; rien n'est effacé |
| **Annuler**, croix, Échap | Retour à l'écran d'entrée |

- **Sans joueur, sur une borne ou un appareil partagé** (`plusieursPossible()`) : pas de choix, directement la confirmation.
- **Mission en cours** : son titre est dans le choix. Sa partie attend, en réserve (`partie.mettreEnReserve()`, librairie 0.117.0), tant que le joueur n'est
  pas entré dans une autre. « Jouer seul », page rechargée, code faux, partie complète ou réseau coupé : il retrouve la même étape.
- **Une fois la partie créée ou rejointe**, celle de la mission est quittée : ressorti de la salle d'attente, le joueur reprend la mission au début. Missions
  réussies, objets et monuments restent.
- **Niveau** : l'hôte le choisit de nouveau, comme dans toute partie à plusieurs.
- **Décor préparé derrière l'écran de chargement** (`quitterLeChargement()`) : arrêté et libéré, qu'il soit prêt ou non ; la ville suivante attend que ce soit fait.
- Un lien d'invitation (`?nvgroupe=`) qui avait ouvert la page n'est pas relu depuis ce choix.

Tests : `tests/nouvelle-partie.test.js`, et `tests/ouvertes.test.cjs` de la librairie. Manifeste **0.138.0**. Jeu de données et ressources : rien.

## Trajets témoins : changer Lou ou le guidage sans régression (#792)

`tests/temoins-<ville>.test.js` rejoue les trajets de chaque ville, aux deux niveaux, seul et à plusieurs (40 s par trajet), avec Lou qui guide et des
écarts volontaires du joueur : mauvais sens, par le travers, arrêt, caméra tournée, demi-tour, but qui change, marche. Chaque seconde : prochain point, mètres,
angle de la flèche, côté, chevron, mode et place de Lou, phrases. Le relevé doit rester identique à `tests/fixtures/temoins-<ville>.json`.

- **Un test échoue** : le chemin, un côté ou une phrase a changé. Changement non voulu : le corriger. Voulu : `TEMOINS=ecrire node --test tests/temoins*.test.js`,
  puis relire la différence du fichier et la montrer dans la PR.
- **Une ville nouvelle** : ajouter son fichier `tests/temoins-<ville>.test.js` (trois lignes, comme les autres) et écrire son relevé. Un terrain régénéré : l'écrire de nouveau.
- **Joués en CI** depuis que les terrains sont dans Git (#794). `tests/cotes-limites.test.js` (45°, 110°, 135°, tout près du but, sans
  chemin, en véhicule) tourne partout.
- **Limites** : ce qui relie les décisions dans `src/main.js` et la caméra sont refaits en plus simple dans `tests/aide-temoins.js`, sans passants ni panneaux.
- **Relire une différence voulue** : comparer image par image, pas seulement les fixtures. La flèche, ses mètres, les chevrons et les phrases de distance ne
  dépendent pas de Lou : ils restent identiques quand on ne change qu'elle.

## Lou montre le même point que la flèche (#792)

À côté du joueur, Lou gardait son ancien chemin : s'il s'en écartait, elle montrait une étape dépassée et disait « à gauche » quand la flèche montrait la droite.
Vaut pour toutes les villes, sans réglage.

- **À côté du joueur** (`montrerLeCote()`, `src/logique/compagnon.js`) : elle montre `prochain` du guide (`suiviChemin()`), et dit le côté de ce point. Le jeu le lui
  donne à chaque image (`fleche` de `pasCompagnon()`).
- **Elle repart devant** sur le chemin de la flèche, sans nouveau calcul ; si un mur l'en sépare, elle en cherche un depuis où elle est.
- **Sortie de l'écran un instant**, en avance sur le même chemin : elle continue le sien, sans revenir sur ses pas.
- **La flèche vise autre chose** que ce vers quoi Lou guide, n'a pas encore de chemin, ou se tait (véhicule) : Lou garde son propre chemin, comme avant.
- **Recette, dans toute ville** : Lou guide, partir par le travers ou à l'opposé pendant quelques secondes, s'arrêter. Le côté dit et le regard de Lou suivent la flèche.
- **Tests** : `tests/lou-fleche.test.js` et les trajets témoins (56 changés sur 246, tous après un moment où Lou est à côté). Manifeste **0.139.0**. Jeu de données,
  ressources, socle et librairie : rien.

### En découverte, elle suit la flèche vers un autre monument

Sans mission, la flèche montre le monument le plus proche ; il peut changer en route (`choisirMonument()`). Lou, qui guidait, continuait vers l'ancien.

- **Maintenant** : elle repart vers le nouveau, sans cesser de guider ni rien dire de plus (`autreMonument()`, `src/logique/objectif.js` ; `rediriger()`,
  `src/logique/compagnon.js` ; `redirigerLeGuide()`, `src/main.js`). La cadence de ses paroles continue.
- **Aucun chemin vers le nouveau** : elle le dit et ne guide plus, jamais vers l'ancien. Tous dans un quartier fermé : elle revient près du joueur.
- **La `cle` de l'objectif ne dépend pas du monument**, exprès : une clé qui change relance l'annonce et arrête le guide. Monument découvert, mission : c'est ce cas, comme avant.
- **Menée ailleurs** (un objet, un lieu) : rien ne change.
- **Tests** : `tests/lou-monument.test.js` ; trajets témoins identiques. Manifeste **0.145.0**. Jeu de données, ressources, socle et librairie : rien.

## Retours de Bordeaux (#809)

Retours du porteur (30/12, seul, téléphone). Vaut pour toutes les villes.

### Une mission survit à une longue pause

- **Avant** : 15 minutes sans rien faire (téléphone en veille, page fermée), et la mission était à refaire depuis le début, questions comprises.
- **Maintenant** : seul, la mission attend **47 heures** (`x-navinum.retour.seul`, option du socle) et reprend à son étape, avec les objets, les
  essais et les indices. C'est la même partie sur le serveur : le jeu ne déclare aucune étape réussie.
- **Page tuée par le téléphone, puis rouverte** (`reprendrePartie()`, `src/partie.js`) : mission en cours dans la mémoire du joueur et partie lancée
  seul → on y revient sans question. À plusieurs, rien ne change.
- **Au-delà de 47 heures**, ou sur un autre appareil : comme avant, « Mission arrêtée », à reprendre auprès du même personnage.
- **Tests** : `tests/partie-seule.test.js`, `tests/Functional/PartieSeulTest.php`, librairie (#809).

### « Passer » le photographe passe aussi la photo

« Passer » ou Échap pendant la séquence (`src/ecrans/sequence.js`, `surFermer(passee)`) : pas de photo, le bilan du niveau s'ouvre tout de suite. À
plusieurs, seulement pour celui qui passe : les autres finissent la pose et gardent leur photo, où il figure toujours. Tests : `tests/photo-ecran.test.js`.

### Carnet : chaque compteur ouvre son onglet

Objets, monuments et missions sont trois boutons à côté du livre (44 px de haut, clavier, nom lu « Carnet, 2 monuments sur 5 ») ; chacun ouvre son
onglet. Le livre et la touche J ouvrent le carnet comme avant. Tests : `tests/compteurs-carnet.test.js`, `tests/score.test.js`.

### Joystick : trois réglages

« Joystick », dans le menu, sur un écran tactile ; gardé dans la mémoire du joueur (`options.joystick`). Seuils : `JOYSTICKS`, `src/logique/commandes.js`.

| Réglage | Tout petit appui | Marche | Course |
|---|---|---|---|
| **Doux** | se tourne sans avancer (jusqu'à 25 px du centre) | ensuite | tout au bord (47 px) |
| **Moyen** (par défaut) | se tourne sans avancer (jusqu'à 20 px) | ensuite | bouton au bout de sa course (38 px) |
| **Vif** | avance tout de suite (10 px) | ensuite | dès 35 px, comme avant #809 |

Distances sur le joystick de 128 px (64 px de rayon) : on ne sort jamais du joystick pour courir (#515), et son bord devient doré quand on court.
Clavier inchangé. Tests : `tests/commandes.test.js`, `tests/deplacement.test.js`.

### Plaques de rue : une flèche vers la rue

- Chaque nom porte une **flèche vers sa rue**, tournée avec la caméra (en haut : tout droit) ; une rue qui traverse le carrefour a une flèche double,
  une rue qui fait un coude en a deux (`flechesDeRue()`, `src/logique/carte.js`).
- Une **place** où l'on se trouve n'en a pas ; vue du bout d'une rue qui y mène, si.
- `outils/ign/carte.py` écrit les directions dans `plaques.json` (`vers`, degrés, 0 au sud, 90 à l'est), d'après les tracés qui dessinent la carte.
  **Ville nouvelle** : rien à régler ; plaques d'avant #809 : `python3 outils/ign/carte.py <ville> --plaques`. Un test refuse une ville sans directions.

### Recette d'une ville : la fin d'un niveau, du recul et une belle photo

- **Du recul** : le personnage qui envoie voir un monument n'est pas au pied de celui-ci. Il est entre le joueur et le monument, assez loin pour que
  toute la façade tienne sur un téléphone debout (champ de 25° en largeur : 47 m de façade de biais demandent environ 70 m), sans mur ni arbre devant.
- **Photo** : pour la dernière mission de chaque niveau, `photo.fonds` du plan donne le monument à montrer derrière le groupe. L'appareil recule alors
  à 7 m (`cadreAvecFond()`, `src/logique/photo.js`) au lieu de 4 : le haut de la façade entre dans l'image. Pas la place : le cadre habituel.
  **Regarder la photo** avant de livrer : un mur sans porte ou un angle de rue se corrige en décalant `x`, `z`.

| Ville | Fin du niveau 1 | Fin du niveau 2 |
|---|---|---|
| Marseille | Honoré, quai des Belges : le Vieux-Port | Titin, montée des Accoules : ruelle trop étroite, place habituelle |
| Bordeaux | Madeleine, place de la Comédie : le Grand-Théâtre | Baptiste : la Grosse Cloche |
| Nantes | Jeanne, Petite-Hollande : les maisons de l'île Feydeau | Mathurin : la cathédrale |
| La Rochelle | Armand, cours Richard : les deux tours | Samuel : l'hôtel de ville |

- **Bordeaux** : Madeleine était à 32 m de la façade, on n'en voyait qu'un morceau. Elle est maintenant à l'entrée de la place, à 70 m ; l'emplacement
  `place-de-la-comedie` garde son nom, le jeu de données ne change pas, le repère, Lou et la flèche suivent.
- **Tests** : `tests/bordeaux.test.js` (la façade entière dans l'écran), `tests/photo.test.js` (le monument dans le cadre), `PhotoDeFinDeNiveauTest` (chaque
  fin de niveau a son fond). Trajets témoins de Bordeaux réécrits.
- **Regarder la photo d'une vraie fin de niveau**, sur téléphone, et pas seulement une photo lancée à la main : c'est là que les fenêtres de Lyon étaient éteintes (#869). Le fond est trop loin de la
  dernière mission (plus de 70 m) : `depuis` dit d'où prendre la photo, et `lieu` ce que dit la légende.

## Caméra : rues étroites, lever les yeux, dézoomer (#810)

Retour du porteur (30/12, téléphone, Grosse Cloche de Bordeaux). Vaut pour toutes les villes, rien à régler. Code : `src/logique/cadre.js` (où est la
caméra et ce qu'elle regarde, d'une image à l'autre ; `src/scene/monde.js` ne fait que l'appeler) et `src/logique/camera.js`.

- **Rue étroite** (moins de 7 m entre deux murs de plus de 4,5 m, `rueEtroite()` ; mélange jusqu'à 10 m) : la caméra reste basse (20°, 34° au plus
  collée à un mur) et les murs la rapprochent. Avant, elle montait à 48° au-dessus du joueur, puis redescendait à chaque porte ou rue de côté. Le
  recul revient aussi plus tard (1,2 s). La largeur ne dépend pas du regard : tourner sur soi-même ne change pas de réglage.
- **Lever les yeux** : glisser vers le haut (doigt ou souris) continue sous l'horizontale (`TANGAGE_YEUX`). La caméra reste où elle est, le regard monte
  jusqu'au sommet d'une tour dont on est au pied. Aucun mur ne la fait alors monter ; une pente, si, sans baisser le regard.
- **Repartir** baisse les yeux en douceur vers la vue normale, après 0,6 s de marche sans toucher à la caméra (`creerYeux()`) ; d'un coup en mouvements
  réduits. Un réglage bas choisi sans lever les yeux n'est pas touché.
- **Dézoomer garde l'angle choisi**, yeux levés compris. La vue de dessus vient si le joueur glisse vers le bas, ou près du recul maximal (à partir de
  55 %). Et 6 m de recul libre suffisent toujours : un mur plus loin n'impose plus une vue plongeante.
- **Contre un mur**, ce qui est à moins de 40 cm de la caméra n'est pas dessiné : la pierre dépasse parfois de l'obstacle (voûte de la Grosse Cloche).
- **Trajets témoins** (`tests/aide-camera.js`, 32 s de marche, demi-tour et tour sur soi-même, recul de 6 m), chemin de l'angle de la caméra :

| Trajet | Avant | Après | Angle le plus haut |
|---|---|---|---|
| Bordeaux, rue Saint-James | 4,3 °/s | 0,9 °/s | 48° → 28° |
| Marseille, rue du Panier | 10,7 °/s | 1,5 °/s | 48° → 30° |
| Nantes, passage vers Sainte-Croix | 3,7 °/s | 1,8 °/s | 48° → 36° |
| La Rochelle, rue de la Grosse Horloge | 2,2 °/s | 2,0 °/s | 48° → 46° (elle débouche sur le port) |
| Tour de la Grosse Cloche | 9,0 °/s | 7,2 °/s | 48° (dos aux façades, #518) |
| Tour de Saint-Michel | 2,2 °/s | 1,0 °/s | 48° → 29° |

- **Tests** : `tests/cadre.test.js`, `tests/camera.test.js`. Manifeste **0.142.0**. Jeu de données, ressources, socle et librairie : rien.

## Les pieds dans le sol : la diagonale réellement dessinée (#814)

À quelques endroits de chaque ville, le personnage était enfoncé dans le sol, ou au-dessus. Le modèle et le jeu coupent chaque case de 10 m du relief en
deux triangles, chacun de son côté : quand les deux diagonales se valent, Blender choisit au gré de ses arrondis, et le jeu n'en savait rien. Le modèle
détaillé affine aussi certaines cases (bord d'un sol sans pavés à 5 m, bord de l'eau à 2 m), que le jeu coupait encore en deux.

- **Relevé** : `outils/relief.mjs` lit les modèles livrés et écrit dans `src/scenes/relief.json` les seules cases qui s'écartent de la règle
  (`parDiagonaleAD()`, `src/logique/terrain.js`), ville par ville. Aucun modèle n'est reconstruit. Les modèles détaillés et allégés coupent toujours une case
  entière de la même façon.
- **Dans le jeu** : `casesDuRelief()` prépare un octet par case, une fois au chargement ; `hauteurAffichee()` y lit une valeur. Sans relevé, ou si la grille
  a changé, la règle seule s'applique.
- **Mesures**, cases où l'on marche (hors de la mer), écart entre le sol du jeu et celui des modèles :

| Ville | Cases | Plus de 10 cm, avant | après | Écart le plus grand, avant | après |
|---|---|---|---|---|---|
| Marseille | 15 171 | 313 | 11 | 1,60 m | 16 cm |
| Bordeaux | 22 386 | 285 | 0 | 1,97 m | 8 cm |
| Nantes | 10 562 | 410 | 12 | 1,40 m | 19 cm |
| La Rochelle | 4 549 | 163 | 5 | 43 cm | 16 cm |
| Paris (branche de #750) | 12 681 | 505 | 40 | 60 cm | 13 cm |

  Ce qui reste est dans des cases affinées et très pentues, suivies par le sol lissé.
- **Terrain reconstruit** : `node outils/relief.mjs <ville>`, puis commiter `relief.json`. `tests/relief.test.js` compare le relevé aux modèles et le dit
  s'il est à refaire. Il vérifie aussi que personne n'a les pieds dans le sol (emplacements, lieux, départs), pour toute ville de `src/scenes/`. Les modèles étant
  hors Git, la CI ne vérifie que la règle et la présence du relevé.
- **Tests** : `tests/relief.test.js`. Manifeste **0.143.0**. Jeu de données, ressources, socle et librairie : rien.

## La mission propose le tramway (#811)

À Bordeaux, les deux étapes de Jules étaient deux questions au même endroit, et rien n'invitait à prendre le tramway. Le billet est maintenant à
l'arrêt de la place de la Bourse, à côté du départ ; la première étape est une collecte (le rapporter à Jules), et la mission propose le tramway.

> Depuis #830 (fin de ce fichier), le véhicule est aussi proposé **sans réglage**, dès 500 m épargnés ; phrases de Lou, ligne et distance de l'arrêt : voir là-bas.

- **Réglage** : `proposerVehicule: true` sur une mission (schéma : « Proposer le véhicule de la ville ») : dès 200 m. Vaut pour toute ville qui a un `ferry` ou un
  `vehicule`, de l'offre à la dernière étape. Sans lui, 500 m (#830).
- **Quand** (`src/logique/vehicule-conseille.js`, `CONSEIL`) : un arrêt à moins de 120 m, et au moins 200 m de marche épargnés, à vol d'oiseau, jusqu'au but
  de l'objectif, dans un sens ou dans l'autre. Jamais vers un arrêt fermé, à bord, ni pour un joueur mené par un lead.
- **Effet** : `avecVehicule()` remplace la cible de l'objectif par le passeur de l'arrêt (`but` : la vraie). Ligne « À faire », flèche, mètres, repère, carte et
  Lou la lisent tous : ils montrent le même point. « Prends le tramway jusqu’aux Quinconces » ; déplié : « Tu peux aussi y aller à pied. »
- **Marcher reste possible** : s'éloigner de 35 m de l'arrêt (depuis le plus près qu'on en a été) suffit ; tout mène alors au but, et le véhicule n'est
  plus proposé avant l'objectif suivant.
- **Phrases de Lou** : `objectifVehicule` (`{quoi}` : « le tramway jusqu’aux Quinconces »). Sans `court` ni `jusqua` dans le plan, « jusqu’à l’arrêt
  <nom> » ; trop long pour la ligne (50 caractères) : « Prends <véhicule> ».
- **L'objet signalé d'abord** : `signalerObjet: true` sur la mission (schéma : « Signaler l'objet de la première étape »), pour éviter l'aller-retour à qui partirait
  sans le billet. Mission pas encore acceptée, véhicule proposé, objet de la première étape (posé à son `ouChercher`) encore à prendre et à moins de 40 m : Lou dit
  `objectifSignale` **à la place** de sa phrase sur le véhicule, une seule fois par page ouverte (et de nouveau après « Nouvelle partie »), et se tourne vers l'objet. Celle du véhicule vient une fois l'objet
  pris (par le joueur ou un coéquipier), ou si le joueur s'en éloigne de 20 m (depuis le plus près qu'il en a été) et au moins 15 s après la première. Ligne,
  flèche, mètres et guidage n'y changent rien. `src/logique/objet-signale.js`, `SIGNAL`.
- **L'objet reste visible** : la bulle de Lou s'en écarte (`autourDuPoint()`) ; si le bloc « À faire » déplié le couvre, sur un téléphone, elle attend qu'il se
  replie, donc que le joueur marche.
- **À plusieurs, avant la mission** : un objet signalé, pris par l'un, entre aussitôt dans le carnet de l'équipe (`avecTrouvesDAvance()`), sans bonus ni notification ;
  avant, l'équipe ne le savait qu'à la mission acceptée.
- **Ordre libre** : billet pris avant de voir Jules, il est « déjà trouvé » ; mission acceptée sans billet, le tramway est proposé vers la Bourse. À plusieurs, le billet
  est partagé (#770).
- **Mise à jour d'un site** : importer le manifeste, recharger le jeu de données. Missions réussies et XP gardées ; l'ancien billet (`billet-quinconces`, emplacement
  gardé dans le plan) ne compte plus au carnet : le nouveau est à ramasser.
- **Tests** : `tests/vehicule-conseille.test.js`, `tests/objet-signale.test.js` ; les trajets témoins comptent à part (`v0`, `v1`…) ceux qui vont à un arrêt. Manifeste **0.144.0** : recharger le jeu de
  données. Socle et librairie : rien.

## Paris, juillet 1880 : la Seine, l'île et trois niveaux (#750)

Cinquième ville de la chaîne (lot #749), partie 1/10. Scène `src/scenes/paris/plan.json`, `enPreparation` jusqu'à #759 : ouverte par `?scene=paris` seulement.
Origine : le parvis de Notre-Dame. Ville et ponts de 1880 depuis la partie 2 (#751, plus bas) ; monuments, rues, bateau, vie et missions viennent ensuite.

- **Quatre quartiers** : `q1` L'île de la Cité, `q2` La rive droite, `q3` Les Tuileries, `q4` Le Champ-de-Mars, à 4 km. La brume (900 à 1 800 m) le cache
  entièrement depuis l'île. On passera des uns aux autres en bateau : aucun chemin à pied n'est prévu.
- **La Seine et ses deux bras** : rives et île de l'IGN, les mêmes que sur le plan de 1880. Eau à 26,7 m NGF, quais hauts 7 à 11 m au-dessus.
- **Quais bas** (`ports`) : quatre pontons (Cité, Hôtel de Ville, Tuileries, Champ-de-Mars), 1,80 m au-dessus de l'eau, au bout d'une rampe. **Leur place
  exacte et leur hauteur n'ont pas été trouvées : dessin plausible.** Partout ailleurs, le mur tombe à l'eau.
- **On ne marche jamais sur l'eau**, et aucun mur invisible : test de proche en proche depuis l'île, les Tuileries et le Champ-de-Mars.
- **Rive gauche, quais du Louvre, île Saint-Louis** : décor léger, sans y aller.
- **Lumière** : fin d'après-midi, soleil plein ouest à 30° de haut (vers 16 h 45 au soleil, possible un 13 juillet). Elle éclaire la façade de Notre-Dame, vue en
  arrivant du parvis. Trois autres ambiances dans le plan.
- **Marseille, Bordeaux, Nantes et La Rochelle** reconstruites : fichiers identiques à l'octet près.

**Trois niveaux prévus**, calculés sur le vrai terrain (`node outils/ign/trajets.mjs paris`, emplacements et ordre dans `outils/ign/paris/niveaux.json`). Le
plan donne le départ de chacun (#760, voir « Trois niveaux, un départ par niveau »).

| Niveau | Départ | À pied | Durée estimée | Déjà parcouru dans le niveau | Aux niveaux d'avant | Plus long retour |
|---|---|---|---|---|---|---|
| 1. L'île de la Cité | Pont Neuf | 1 088 m | 15 min | 4 % | 0 % | 28 m |
| 2. La ville qui se refait | place de l'Hôtel-de-Ville | 528 m | 12 min | 13 % | 0 % | 38 m |
| 3. Au fil de la Seine | ponton de l'Hôtel de Ville | 354 m | 13 min | 31 % | 0 % | 100 m |

La durée compte la marche, la lecture, les étapes et le bateau (70 et 90 s, hypothèse).

| Quartier | Détaillé | Allégé | Terrain |
|---|---|---|---|
| `q1` L'île de la Cité | 4,55 Mo | 2,16 Mo | 38 Ko |
| `q2` La rive droite | 2,29 Mo | 1,10 Mo | 58 Ko |
| `q3` Les Tuileries | 2,99 Mo | 1,59 Mo | 74 Ko |
| `q4` Le Champ-de-Mars | 2,97 Mo | 1,76 Mo | 73 Ko |

Mesures du 28/12 (avant la ville de #751), sur un ordinateur (carte graphique intégrée) : « haute » 1920 × 1080, 60 images par seconde sur huit étapes, 199 appels et 144 k triangles au
pire ; « basse » 812 × 375, pire vue de chaque lieu dans 12 directions : 108 appels, 86 k triangles, 35 Mo de textures, 30 images par seconde (plafond).
Essai sur un vrai téléphone à faire.

- **Tests** : `tests/paris.test.js`, et les tests communs aux scènes. Manifeste **0.146.0**. Socle et librairie : rien.

### La ville, ses ponts, ses toits et ses façades (#751)

- **Façades et toits** : boutiques, étages à persiennes grises, balcons de fer au deuxième et au cinquième, comble à lucarnes, terrasson de zinc, cheminées.
  Une seule texture pour toute la façade (`outils/blender/immeubles_zinc.py`). **Dessin plausible**, pas le relevé d'immeubles réels. Les emprises et les
  hauteurs viennent de l'IGN.
- **Retiré** : édicules et abris d'aujourd'hui (métro compris), petits bâtiments d'après 1914, constructions de 1993 dans les cours du Louvre. 45 immeubles d'après
  1880 sont ramenés à la hauteur de leurs voisins d'alors. Statue de Charlemagne, voies sur berge et square du Vert-Galant : absents.
- **Ponts** : pont Notre-Dame à cinq arches de pierre, pont au Double à une arche de pierre, pont d'Arcole en fer, pont des Arts à huit arches de fonte (#755 : neuf en 1804, les deux de la rive gauche réunies en 1852), pont du
  Carrousel à trois. Six autres ponts sont en décor. Le **nombre d'arches** des ponts de Solférino, de la Concorde, des Invalides, de l'Alma, Louis-Philippe et de
  la Tournelle, et la matière du pont Saint-Louis, sont **à confirmer** (dit dans `1880.json`).
- **Horizon** : environ 2 300 îlots sans détail jusque dans la brume. Restent vides la Concorde et les Champs-Élysées ; la colline du Trocadéro (#758), les Invalides et le Panthéon (#836) sont des monuments.
- **Poids mesuré avant les monuments**, cran « basse », pire de 12 directions par lieu : **104 appels et 165 k triangles** en 812 × 375, 77 et 156 k en
  375 × 812, 30 images par seconde (plafond). Ordinateur, 1920 × 1080, « haute » : 60 images par seconde aux huit étapes, 195 appels et 269 k triangles au
  pire. En « basse », il reste environ 145 appels et 85 k triangles pour les monuments, le bateau et la vie de la ville.
- **Alors encore de simples volumes**, habillés de façades ordinaires : Notre-Dame, Palais de Justice, Hôtel de Ville, Louvre, tour Saint-Jacques, ruines des
  Tuileries (#752 à #755). Manifeste **0.146.0**.

### Notre-Dame et le parvis (#752)

`outils/blender/monuments/notre_dame.py`, au-dessus de `gothique.py`. Emprise de l'IGN ; étages, travées, arcs-boutants et pinacles mesurés sur les photographies
d'Édouard Baldus.

- **Façade ouest** : trois portails creusés à voussures et statues, **28 rois** (une statue par roi, une colonne entre deux), rose de 9,70 m, Adam, Ève et la
  Vierge, grande galerie vraiment à jour entre les tours, tours de 69 m à abat-sons. Les rois se comptent depuis la place d'Augustine (`parvis-marche`).
- **Chimères** de Viollet-le-Duc sur la galerie, au pied des tours, à 47 m. Nombre et place plausibles.
- **Flèche de 1859** : 96 m, deux étages à jour, coq, et seize statues de cuivre le long des noues.
- **Nef, transept, chevet** : arcs-boutants d'une seule volée, roses de 13 m au nord et au sud, culées à pinacles, sacristie.
- **Parvis** : vide au sud, sans statue de Charlemagne (1882). La **maison de pierre** au sud-ouest est celle d'une photographie des années 1880. Au chevet et au
  sud, promenade plantée ; une construction d'aujourd'hui est ôtée du quai. L'Hôtel-Dieu et la préfecture gardent des façades ordinaires (#754).
- **Dessin plausible** : détail des statues, des remplages et des tympans, sacristie, nombre d'arbres.

| | Notre-Dame | Règle d'une tour (#719) | Cathédrale de Bordeaux |
|---|---|---|---|
| Triangles, détaillé | 18 640 | 12 000 | 23 950 |
| Triangles, allégé (et silhouette au loin) | 1 490 | 1 500 | 1 102 |
| Matières | 2 | 2 | 9 |

Le détaillé dépasse la règle, écrite pour une tour de 37 m : l'église fait 128 m de long, et les 28 rois en prennent 2 600 à eux seuls. Elle est rangée case
par case (`reparti`), donc on n'en dessine jamais plus que ce qu'on voit. **Pire vue** en « basse », 812 × 375, 12 directions par lieu : **107 appels et
180 k triangles** (104 et 165 k avant), 30 images par seconde (plafond). `q1` passe à 5,44 Mo détaillé et 2,20 Mo allégé. Manifeste **0.146.0**.

### Le palais de Justice, la Sainte-Chapelle, la tour de l'Horloge et le Pont Neuf (#753)

L'IGN fait du palais un seul bloc de 23 m, cours et chapelle comprises. Il est redessiné aile par aile sur la même emprise : les cours existent, et la
Sainte-Chapelle se voit par-dessus l'aile basse de la cour du Mai, comme sur les photographies.

- **Sainte-Chapelle** (`sainte_chapelle.py`) : quatre travées et sept pans de verrières, gâbles, pinacles, ange du chevet, flèche à 75,75 m. On la découvre depuis
  le boulevard, sans détour ; aucun objet dans la cour.
- **Tour de l'Horloge** (`tour_de_l_horloge.py`) : 47 m. Le cadran est sur la face du **boulevard**, pas sur le quai. Il mesure 1,50 m en vrai ; il est agrandi à
  2,20 m pour rester lisible au téléphone. Il marque 5 h 25 (la scène est en fin d'après-midi).
- **Palais de Justice** (`palais_de_justice.py`) : tours de César et d'Argent, tour Bonbec, cour du Mai où l'on entre par la grille ouverte, façade de la rue de Harlay. L'incendie du
  24 mai 1871 : l'aile de la Cour de cassation (finie en 1881) est en chantier sur le quai de l'Horloge, une aile du quai des Orfèvres est vide et noircie.
  **La place exacte de ces restes en juillet 1880 n'est pas sourcée.** Au sud-ouest, des maisons : elles n'ont été expropriées qu'en 1904.
- **Pont Neuf** : demi-lunes à banc sur chaque pile, on y entre ; consoles à têtes sculptées, candélabres. Henri IV (`statue_equestre.py`) sur le
  terre-plein, dans sa grille, et la caisse de livres de Félix à côté de l'emplacement de l'affiche.
- **Marché aux fleurs** (`paris.py`) : 38 étals en plein air, dont certains qu'on déballe encore, et trois au bout de la rue, près d'Augustine. **Hypothèse** : le guide de 1881
  donne les jours (mercredi et samedi), pas la disposition.
- **Emplacements** : `tour-de-l-horloge` et `sainte-chapelle` sont reculés (30 m du cadran, 85 m de la chapelle). De plus près, l'en-tête et le bloc « À faire » les cachent.

| | Palais | Sainte-Chapelle | Tour de l'Horloge | Henri IV |
|---|---|---|---|---|
| Triangles, détaillé | 16 100 | 6 900 | 2 200 | 2 750 |
| Triangles, allégé | 2 400 | 640 | 120 | 990 |

**Pire vue** en « basse », 12 directions par lieu, neuf lieux de l'île : **120 appels et 228 k triangles** en 812 × 375 (parvis), 97 et 211 k en 375 × 812,
27 à 30 images par seconde (plafond de 30). Il reste peu de marge sous 250 k pour l'Hôtel-Dieu, l'Hôtel de Ville et la foule (#754, #757). `q1` : 7,1 Mo détaillé, 2,4 Mo allégé. Manifeste **0.148.0**.

### L'Hôtel de Ville en chantier, la tour Saint-Jacques, le Châtelet et l'Hôtel-Dieu (#754)

- **Hôtel de Ville** (`chantier_hotel_de_ville.py`) : rebâti de 1874 à 1882, il est dessiné comme sur le tableau de Victor Dargaud daté de 1880 (P1238) : murs montés,
  échafaudages de bois sur toute la façade de la place, planchers, croix, fermes de fer rouge, maison de bois de l'horloge et tours de charpente plus hautes que les
  toits. **Le tableau montre quatre tours** (deux par pavillon), pas deux. On ne passe pas sous l'échafaudage.
- **Blocs de pierre** (`paris.py`, `BLOCS`) : des tas posés sur une grille, devant la façade. L'écart entre deux tas est d'au moins 1,40 m et deux allées restent vides : on
  circule partout, et le vrai chemin comme Lou les contournent. Tout est tiré à graine fixe.
- **Tour Saint-Jacques** (`tour_saint_jacques.py`) : 54 m, tourelle, statue du saint, animaux aux angles, Pascal sous la voûte ; seule dans son square, dont la grille est
  ouverte. Silhouette au loin.
- **Place du Châtelet** (`place_du_chatelet.py`) : deux théâtres face à face, fontaine du Palmier au milieu. L'emplacement `place-du-chatelet` est passé de (-108, -462)
  à **(-99, -470)** : l'ancien tombait dans le bassin. `place-du-chatelet-fontaine` n'a pas bougé.
- **Hôtel-Dieu** (`hotel_dieu.py`) : tout neuf, au nord du parvis, aile par aile, cours et galeries comprises. L'ancien, au sud, a disparu : la promenade de #752 est à sa place.
- **Dessin plausible, sans source précise** : hauteur des tours de charpente, faces cachées de l'Hôtel de Ville, combles des théâtres, hauteur et place de la fontaine à
  quelques mètres près, tracé du square, angle de la tourelle, niches.

| | Hôtel de Ville | Tour Saint-Jacques | Châtelet | Hôtel-Dieu |
|---|---|---|---|---|
| Triangles, détaillé | 10 100 | 6 800 | 10 200 | 9 000 |
| Triangles, allégé | 2 900 | 550 | 1 850 | 3 600 |

**L'horizon est coupé en secteurs** (`SECTEURS` de `ville.py`) : d'un seul tenant, ses 50 000 triangles étaient dessinés dans toutes les vues, même dans le dos du joueur.
**Pire vue** en « basse », 12 directions par lieu, onze lieux : **155 appels et 251 k triangles** en 812 × 375 (au milieu des blocs ; 268 k avant les secteurs), 101 et 195 k en
375 × 812, 29 à 30 images par seconde (plafond de 30). Le jeu remplit de lui-même l'enveloppe de la ville (190 k, `qualite.js`) avec des cases détaillées : alléger un
monument donne plus de détail autour, pas un total plus bas. La foule (#757) s'ajoutera à ce total. `q1` : 7,59 Mo détaillé, 2,52 Mo allégé ; `q2` : 3,96 et
1,34 Mo. Manifeste **0.149.0**.

### Les ruines des Tuileries, le jardin, l'arc du Carrousel et le palais d'Orsay (#755)

- **Ruines** (`ruines_des_tuileries.py`) : murs vides et noircis, sans toit ni décombres, percés de part en part : le ciel se voit au travers, de près comme de loin.
  Le plan de Hoffbauer (état de 1878) montre que le palais était **déjà séparé des pavillons de Flore et de Marsan** : 160 m de murs, et 50 m de vide à chaque
  bout. Façade du jardin d'après la photographie de Godefroy (musée Carnavalet, entre 1871 et 1883) : au sud du pavillon de l'Horloge, le petit étage est tombé.
- **On n'y entre pas** : la palissade de planches de la même photographie va d'un pavillon à l'autre. Le Carrousel et son arc ne s'atteignent pas non plus.
- **Pavillons de Flore et de Marsan** et leurs ailes (`pavillons_du_louvre.py`) : un corps par pièce de `1880.json`. **Arc du Carrousel** (`arc_du_carrousel.py`) aux
  dimensions publiées.
- **Jardin** (`jardin_des_tuileries.py`) : parterres, trois bassins, statues et vases du plan de 1878 ; 200 arbres environ. Le bord du sable est net (`net`).
- **Palais d'Orsay** (`palais_d_orsay.py`), en face : ruine de décor, d'après la photographie de Liébert (mai 1871). **Emprise estimée** entre la rue de Poitiers et la rue
  de Bellechasse, dont l'IGN donne le tracé : 122 m sur le quai, 66 m de profondeur.
- **Pont des Arts** : huit arches ; celle du quai de Conti est 1,16 fois plus large que les autres (`portees`).
- **Emplacements** : `ruines-des-tuileries` bouge d'un mètre, à 39 m d'Eugénie (`jardin-des-tuileries`). Plus loin, la vue est plus large, mais le retour au ponton
  dépasse les 100 m sur ses pas permis par la règle du parcours. Le lieu `jardin-des-tuileries` regarde maintenant les ruines.
- **Aucune photographie de juillet 1880 n'a été trouvée** : les modèles sont de 1871 à 1882.
- **Dessin plausible, sans source précise** : hauteurs des ruines (mesurées sur la photographie), murs intérieurs, bouts de la palissade, étages et travées des ailes du
  Louvre, fleurs, sujets des statues, hauteurs et façades sur rue du palais d'Orsay. Les deux terrasses du jardin, hautes en vrai, sont au niveau des allées. Les bâtiments
  provisoires du Carrousel (guide de 1881) ne sont pas dessinés : forme et place non trouvées.

| | Ruines | Flore | Marsan | Arc | Jardin |
|---|---|---|---|---|---|
| Triangles, détaillé | 31 700 | 7 300 | 6 700 | 4 800 | 6 700 |
| Triangles, allégé | 7 800 | 950 | 880 | 1 000 | 610 |

**Pire vue** aux Tuileries, « basse », 812 × 375, 12 directions, quatre lieux : **125 appels et 231 k triangles**, 30 images par seconde (plafond de 30). `q3` : 7,74 Mo
détaillé, 2,69 Mo allégé. Manifeste **0.150.0**.

### Le bateau à quatre arrêts, la carte, les plaques et le voyage rapide (#756)

**Un bateau est une ligne comme une autre** : `vehicule.traction: "vapeur"`, avec le tracé, les arrêts, le panneau, la ronde et le trajet en équipe du tramway (#555), et la coque du
ferry-boat (#729) en plus long. Options nouvelles, sans nom de ville dans le moteur :

- **`dureeMax`** (30 à 180 s) : un trajet qui serait plus long va plus vite, avec un démarrage plus progressif (3 m/s² au plus). La ronde sans joueur garde la `vitesse` de la ligne.
  Descendre plus tôt garde l'allure du trajet : un arrêt trop près du départ pour freiner n'est pas proposé.
- **`lou`** : ce que le compagnon dit à bord, `"texte"` ou `{ texte, metres }` (`metres` : trajet le plus court où la phrase est vraie). La première à la première montée, puis une autre,
  jamais deux fois la même de suite. Il se tait pendant une mission `sobre`, ou si le joueur l'a fait taire.
- **Véhicule au départ** : il attend à l'arrêt situé à moins de 12 m du départ du niveau (`premierArret()`), sinon au premier arrêt du plan.
- **`dessous: true`** d'un pont (`1880.json`) : la caméra passe sous ses arches avec le bateau (outils/README.md).

**À Paris** : Île de la Cité, Hôtel de Ville, Tuileries, Champ-de-Mars. 34 s entre les deux premiers, 90 s pour les autres (35 m/s des Tuileries au Champ-de-Mars, 67 m/s d'un bout à l'autre : le temps du jeu, pas une vitesse
d'époque). La coque reste dans l'eau et à plus de 1,5 m des piles sous dix ponts, vérifié tous les 5 centièmes de seconde. Le bateau n'est pas en Découverte.
**Plausible, jamais présenté comme un fait** : la forme du bateau (20 m, plus petit qu'un vrai bateau-mouche) et la place des pontons.

**Carte et plaques** : `images/paris-carte.webp` (163 Ko), 93 carrefours à plaques. Chaque voie d'aujourd'hui est classée dans `rues` de `1880.json` : 95 noms avec leur source, ou absente de
1880. Cinq noms n'ont pas été trouvés : ces voies n'ont ni nom ni plaque. Huit lieux de voyage rapide, au moins un par quartier.
Tests : `tests/ligne.test.js`, `tests/terrain.test.js`, `tests/vehicule-scene.test.js`, `tests/paris.test.js`. Manifeste **0.151.0**. Socle et librairie : rien.

### La veille de la fête : drapeaux, omnibus, passants (#757)

- **Drapeaux et lanternes** (`outils/blender/fete.py`, places dans `FETE` de `paris.py`) : 396 drapeaux aux façades, tirés maison par maison (80 % des maisons de
  l'île, 30 % de la rive droite : tout le monde ne pavoise pas) ; deux rangs de mâts sur le parvis ; guirlandes de lanternes en papier entre les mâts et entre les candélabres
  du Pont Neuf. **Aucun aux Tuileries, au Champ-de-Mars ni sur un monument**, vérifié par un test. Ils ne bougent pas.
- **Rue** : 16 caisses de livres aux parapets de l'île, 4 fontaines Wallace, 3 bateaux-lavoirs (deux contre l'île, un en face des Tuileries), à plus de 12 m de la route du bateau.
- **Omnibus à impériale** : forme générique `omnibus` de `vie.circuits`, à trois chevaux de front, cocher et deux voyageurs sur le toit. Trois lignes : boulevard du Palais, pont au
  Change, avenue Victoria. Fiacres et une charrette ailleurs. On les contourne comme les autres (`emprise`).
- **Passants** : 58 trajets dans les quatre quartiers, costumes de 1880 déjà dans le jeu ; aucun sur un départ, un emplacement, un lieu ou un arrêt du bateau.
- **Vue au loin** : ni tour Eiffel, ni Sacré-Cœur (test). Aucune silhouette nouvelle : la spécification n'en donne pas.
- **Mouvements réduits** : passants et attelages immobiles, pas de mouettes (règles de `src/logique/vie.js`).
- **Plausible, sans source** : place et nombre des drapeaux, mâts, lanternes, caisses, fontaines et bateaux-lavoirs ; forme et couleur de l'omnibus, tracé de ses lignes.

**Faire de la place à la foule.** Quatre réglages génériques ; une ville qui ne les écrit pas ne change pas :

| Réglage | Effet | Paris |
|---|---|---|
| `dalles.<cran>.triangles` du plan | enveloppe de la ville, au plus celle du cran (190 000) | 110 000 en « basse » |
| `dalles.<cran>.proche` du plan | distance où un carreau est toujours en détail (80 à 150 m) | 100 m |
| `vie.porteeVehicules` | au-delà, les attelages ne sont pas dessinés | 160 m |
| décor hors de la ville | un mur qui tourne le dos à toute la ville n'est pas construit (`cote_vu()` de `ville.py`) : aucune image ne change | - |

**Pire vue** en « basse », 812 × 375, 12 directions par lieu, foule comprise :

| Lieu | Avant #757 | Foule, sans ces réglages | Avec |
|---|---|---|---|
| Face à Notre-Dame | 156 appels, 268 k triangles | 184 et 299 k | 149 et 239 k |
| Place de l'Hôtel de Ville | 152 et 254 k | 188 et 290 k | 148 et 218 k |
| Départ du niveau 2 | 141 et 246 k | 189 et 286 k | 165 et 237 k |
| Au milieu des blocs | 151 et 247 k | 188 et 284 k | 155 et 215 k |
| Jardin des Tuileries | non remesuré | 123 et 233 k | 100 et 202 k |

28 à 30 images par seconde (plafond de 30). En 375 × 812, 202 k triangles et 117 appels au plus.
**Trajet en bateau** : de l'Hôtel de Ville aux Tuileries, 141 appels et 251 k triangles avant #757, 146 et 230 k après ; des Tuileries au Champ-de-Mars, 96 et 151 k. Poids : `q1` 7,83 Mo détaillé et 2,44 Mo allégé, `q2` 4,10 et 1,34, `q3` 7,75 et 2,66, `q4` 2,78 et 1,71.
Tests : `tests/paris.test.js`, `tests/attelage.test.js`, `tests/qualite.test.js`, `tests/vie.test.js`, et la foule de `tests/foule-villes.test.js`. Manifeste **0.155.0**. Socle et
librairie : rien.

### Le Champ-de-Mars et le Trocadéro (#758)

La place est **vide et sablée**, comme en 1880 : l'école militaire au fond, un jardin fermé côté Seine, le palais du Trocadéro sur l'autre rive. Léon attend à quelques pas du ponton.

- **Palais du Trocadéro** (`palais_du_trocadero.py`) : rotonde à deux rangs de baies sous son grand toit, deux tours de 82,50 m à dôme doré, ailes en arc à colonnade, pavillons de tête, cascade,
  bassin, jardins en pente et maisons de la crête. C'est un **décor** : aucun obstacle, on n'y va pas. Un seul objet (`q4-trocadero-loin`), le même dans les deux versions du modèle, sans texture. La colline
  est construite avec lui ; en amont, son pied recule de 14 m pour suivre la rive (test).
- **École militaire** (`ecole_militaire.py`) : pavillon central à huit colonnes et dôme carré, deux corps, galeries basses, ailes. Les bâtiments de l'IGN qu'elle remplace sont dans `retirer`.
- **Jardin** (`jardin_du_champ_de_mars.py`) : deux massifs fermés par une balustrade de pierre et une grille, chacun avec son lac de 1878. Entre eux, **100 m de sable** mènent du ponton à l'École.
  **La date d'ouverture est inconnue** (« après 1878 » pour Maindron) et le plan de Charles Smith (1880) montre la place **sans** jardin : décor seulement, `provisoire`, aucune mission ne doit en parler.
- **Arbres** : rangs des avenues de La Bourdonnaye et de Suffren, d'après le plan de 1880.
- **Arrivée du bateau** : le point d'arrivée n'a pas bougé ; à la descente, la caméra est dégagée derrière le joueur.
- **Plausible, sans source** : cotes de détail, essences et nombre des arbres, cascade en eau, poses des animaux dorés, maisons de la crête, dessin des massifs et de la grille.

**Pire vue** en « basse », 12 directions par lieu, foule comprise :

| Lieu | 812 × 375 | 375 × 812 |
|---|---|---|
| Léon | 88 appels, 148 k triangles | 72 et 125 k |
| Face au Trocadéro | 90 et 153 k | 73 et 122 k |
| Ponton | 94 et 151 k | 67 et 117 k |
| Milieu de la place | 84 et 126 k | - |
| École militaire | 76 et 131 k | - |

28 à 30 images par seconde (plafond de 30) ; « haute » en 1280 × 720 : 60, 161 appels et 244 k triangles au plus. Bateau des Tuileries au Champ-de-Mars : 99 appels, 149 k triangles, 27 images par seconde au
minimum. Poids : `q4` 5,11 Mo détaillé et 3,03 Mo allégé (2,78 et 1,71 avant). Tests : `tests/paris.test.js`. Manifeste **0.156.0**. Socle et librairie : rien.

### Trois niveaux, un départ par niveau (#760)

Rien ici n'est propre à Paris : une ville s'en sert en remplissant son plan, ses missions et sa fiche. Sans ces données, tout reste comme avant.

- **Troisième niveau** : `troisieme`, déclaré `optionnel: true` (`outils/schema.js`). Il n'apparaît que si l'étape le coche **et** qu'une ville du voyage a du contenu pour lui
  (`niveauxDuVoyage()`, `src/logique/choix-niveau.js`). Marseille, Bordeaux, Nantes et La Rochelle montrent toujours deux niveaux, étapes déjà en ligne comprises.
- **Départ d'un niveau** : `"niveaux": [{ "id": "explorateur", "depart": { x, z, angle }, "texte": "…" }]` à la racine du plan. Facultatif : sinon, `depart` de la ville.
  `texte` est la phrase d'arrivée dans ce niveau. Le véhicule à quai, le tour d'arrivée, Lou et les rangs d'une équipe partent de là.
- **Quartiers** : `niveaux` d'un quartier dit où il est ouvert ; ceux d'un niveau suivant restent fermés. À Paris, l'Hôtel de Ville s'ouvre au niveau 2, les Tuileries et le
  Champ-de-Mars au niveau 3, avec le bateau (`desserte`).
- **Verrou** : chaque niveau s'ouvre quand le précédent est fini, seul comme en équipe (majorité).
- **Nom, durée, phrase et image d'un niveau** : `niveaux` de la version de la ville dans `outils/fiches.js` (`noms`, `durees` facultatifs).
- **Finir chez quelqu'un d'autre** : rien à régler. Une étape dont l'`emplacement` est un autre personnage se joue avec lui ; si c'est la dernière, il dit la conclusion et le joueur
  ne revient pas voir celui qui a donné la mission (`personnageDeLEtape()`, `src/logique/missions.js`).
- **Tests** : `tests/niveaux.test.js`, `choix-niveau`, `fin-niveau`, `paris`. Manifeste **0.158.0**, librairie 0.124.0.

### Le Panthéon et les Invalides (#836)

Deux monuments de l'horizon, hors de ce qu'on visite : des décors, sans obstacle, sans page dans le carnet ni mission.

- **État de juillet 1880** : le Panthéon est alors l'église Sainte-Geneviève (de 1851 à 1885), mais on dit toujours « le Panthéon » (guide de 1881) ; croix de pierre de 4 m depuis juillet 1873. Le dôme
  des Invalides est **doré** (même guide, qui date la dorure de 1861). Aucun drapeau : aucune source n'en parle.
- **Panthéon** (`pantheon.py`), 83 m : trente-deux colonnes, attique à seize fenêtres, coupole de plomb à nervures, lanterne, croix ; portique et fronton. Le reste de l'église n'a que ses masses : les
  îlots de la montagne Sainte-Geneviève, dessinés avec lui, la cachent.
- **Invalides** (`hotel_des_invalides.py`), 107 m : façade de 200 m et son grand arc, toits des cours, église du Dôme, tambour à colonnes jumelées, douze trophées d'or, lanterne ouverte, flèche. Rangs
  d'arbres de l'esplanade (guide de 1881).
- **Un seul objet par monument** (`q1-pantheon-loin`, `q3-invalides-loin`), le même dans les deux versions du modèle, et une `silhouette` (#554) de 1 600 triangles qui prend le relais à 1 100 m.
- **Plausible, sans source** : nombre de fenêtres et de lucarnes, dessin des trophées, bâtiments des cours, nombre et place des arbres, îlots autour du Panthéon.

**D'où on les voit.** Lignes de vue calculées sur les toits d'aujourd'hui (IGN), sans les arbres, puis regardées dans le jeu :

| Depuis | Panthéon | Invalides |
|---|---|---|
| Parvis et chevet de Notre-Dame (830 m) | coupole et lanterne | - |
| Pont Saint-Louis (880 m) | colonnade et coupole | - |
| Pont Neuf (1 270 m) | coupole d'après l'IGN ; cachée dans le jeu à l'endroit essayé, par des îlots de l'horizon | - |
| Tuileries (2 050 m) | presque rien : caché | presque rien : caché |
| Bateau, dans l'axe de l'esplanade | - | **toute la façade**, à 720 m, et le dôme (950 m), en tournant la caméra vers la rive gauche |
| École militaire (820 m) | - | dôme entier |
| Milieu du Champ-de-Mars, Léon (1 050 et 1 480 m) | - | haut du dôme et lanterne |

**Pire vue** en « basse », 812 × 375, douze directions par lieu, foule comprise (elle change d'une mesure à l'autre) :

| Lieu | Avant | Après |
|---|---|---|
| Parvis | 136 appels, 228 k triangles | 142 et 243 k (seconde mesure : 136 et 239 k) |
| Chevet | 134 et 212 k | 135 et 222 k |
| Pont Saint-Louis | 129 et 207 k | 130 et 217 k |
| École militaire | 76 et 131 k | 77 et 142 k |
| Léon | 88 et 147 k | 91 et 160 k |
| Bateau, des Tuileries au Champ-de-Mars | 99 et 149 k | 100 et 161 k |

27 à 31 images par seconde (plafond de 30). Debout, 375 × 812 : 92 appels et 166 k au parvis. **Il reste 7 k triangles de marge au parvis** sur les 250 k. Poids : modèle lointain 292 Ko (157 avant), `q1` 7,97 Mo
et `q3` 8,24 Mo détaillés (7,83 et 7,75), 2,59 et 3,16 Mo allégés (2,44 et 2,66). Tests : `tests/paris.test.js`. Manifeste **0.157.0**. Socle et librairie : rien.

### Paris avec les corrections du 29 et du 30 décembre (relecture de #750 à #752)

Ces trois parties ont été écrites sur le jeu du 28/12 ; elles sont maintenant sur la dernière version (0.145.0 comprise). Manifeste **0.146.0**.

- **Guidage** (#779, #792) : tous les trajets prévus des trois niveaux se font en suivant la flèche, sans « on s'éloigne » ni demi-tour (`tests/paris.test.js`).
  Lou et la flèche visent le même point (essayé dans Chrome, du Pont Neuf vers le palais de Justice, avec des monuments d'essai).
- **Pieds dans le sol** : les emplacements `champ-de-mars` (9 m) et `place-du-chatelet-fontaine` (6 m) sont déplacés. Ils étaient dans une case du relief dont les deux diagonales se valent : le modèle
  et le jeu (`hauteurAffichee()`, #714) n'y prennent pas toujours la même, d'où 33 et 14 cm d'écart. **Toutes les villes ont de telles cases** (jusqu’à 4 %) ; un test vérifie
  qu'aucun emplacement, lieu ni départ de Paris n'y est.
- **Poids pour les autres villes** : 1,6 Ko de plus au chargement du jeu (compressé). Aucun modèle de Paris n'est téléchargé tant qu'on n'ouvre pas la scène.
- **Images par seconde**, « basse », 812 × 375 : 29 à 30 à Paris (75 à 110 appels, 119 à 180 k triangles) ; Bordeaux, même réglage : 184 à 256 appels, 218 à 316 k triangles.
- **Lieux et emplacements** (#785) : tous s'atteignent à pied depuis le Pont Neuf (`tests/lieux-a-pied.test.js`), ou par le bateau (#756) pour les Tuileries
  et le Champ-de-Mars. Manifeste **0.147.0** (tests et doc seulement).
- **Missions, trajets témoins, fiche et noms des niveaux** : « Missions, trois niveaux, médailles et fiche (#759) », plus bas.

### Missions, trois niveaux, médailles et fiche (#759)

Partie 10/10. La scène n'est plus `enPreparation` : elle est proposée dans l'admin. Textes validés par le porteur, repris mot pour mot ; noms de rues acceptés avec les textes (plus `provisoire`).

| Niveau | Missions | Monuments nouveaux | Marche conseillée | Durée annoncée |
|---|---|---|---|---|
| 1 · L'île de la Cité | « La première fête » (Félix), « Vrai ou faux Moyen Âge ? » (Augustine) | 5 | de l'ouest à l'est de l'île ; retours de 99 m au plus | environ 15 min |
| 2 · La ville qui se refait | « Où sont passées les vieilles rues ? » (Baptiste, finie chez Ernest), « Rien ne se perd » (Ernest) | 3 | 540 m ; retours de 59 m au plus | environ 15 min |
| 3 · Au fil de la Seine | « La ville brûlée » (Eugénie, `ton: sobre`), « La tour introuvable » (Léon) | 2 | 350 m et deux trajets en bateau ; retours de 96 m au plus | environ 15 à 20 min |

- **Récompenses** : événement `monuments.decouverts.paris`, une règle et une médaille par niveau (« Premiers pas à Paris », « Paris se refait », « Paris 1880 »).
- **Sans revenir sur ses pas : `enChemin`** d'une mission (champ de l'admin), quatre lieux au plus. Avant d'aller voir le personnage qui confie la mission, la ligne « À faire », la flèche et Lou
  passent par ces monuments, dans l'ordre, tant que leur page n'est pas au carnet. Au niveau 1, la flèche allait droit de Félix à Augustine et le joueur revenait de 270 m pour l'Horloge. Un
  lieu inconnu ou absent du niveau est signalé et ignoré. Sans `enChemin`, rien ne change : les autres villes n'en ont pas.
- **Aucun chemin à pied** (une autre rive) : le véhicule est proposé pour tout objectif, monument compris, et la note ne dit plus « Tu peux aussi y aller à pied ». Descendu, on n'est jamais
  renvoyé au véhicule : le conseil s'efface dès qu'on est loin de l'arrêt de départ, et ne revient que si le guide ne trouve toujours pas de chemin (`suiviVehicule()`).
- **Légende de la photo** : `photo.fonds.<emplacement>.lieu` donne le lieu que l'on voit derrière le groupe. Sans lui, c'est le lieu le plus proche (« Hôtel-Dieu » s'écrivait sous Notre-Dame).
- **Départ du niveau 3** : tourné vers le bateau et la Seine. L'angle d'avant mettait le mur du quai derrière la caméra, qui regardait le sol.
- **Fiche** : cinq images prises dans le jeu (`outils/vues/paris.json`), au choix du porteur avant la mise en ligne. `bord` d'une vue y arrête le bateau à un instant de sa traversée.
- **Tests** : `en-chemin`, `temoins-paris`, `guidage-villes-3`, `vehicule-conseille`, `photo`, `monuments`, `fiche-ville` ; `JeuWorldTripParisMissionsTest`, `JeuWorldTripGamificationTest`,
  `JeuWorldTripVoyageAPlusieursTest`. Manifeste **0.159.0** ; la foule de #837 et les parties 8 à 10 de Paris sont réunies en **0.163.0**. Socle et librairie : rien.

## Retours de Bordeaux du 31/12 (#828)

Essai du porteur, seul, sur un téléphone Android. Tout vaut pour toutes les villes, sans réglage. La caméra ne change pas.

- **Chevrons d'accord avec la boussole** : ils annoncent le virage d'après, 2 s avant (24 m en super course), pendant que la boussole montre l'étape d'avant. Le virage attend donc que la
  boussole ne montre plus l'autre côté (10°), et s'efface si elle y repasse. Aucun virage si le but se rejoint tout droit (`toutDroit()` du guide, calculé seulement quand un chevron
  allait se montrer). Rien à pied.
- **Joueur imparfait** (`tests/aide-imparfait.js`) : les autres tests suivent la flèche au degré près et ne voyaient rien. Celui-ci part d'un peu partout autour du but, va droit dessus dès qu'il
  peut, vise à 12° près, réagit en 0,3 s et regarde parfois de côté. Dans les quatre villes, aux deux allures : 246 courses trompeuses sur 1 778 avant, 0 après.
- **Trajets témoins** : réécrits, seule la colonne « chevron » change (42 trajets sur 254). La flèche, ses mètres, Lou et ses phrases sont identiques.
- **Lou disait « à droite » alors que c'était à gauche** : la phrase était juste, mais sa bulle reste 5 s. En course, le virage est pris en 1 à 2 s et le suivant part de l'autre côté
  (Grosse Cloche → pont de pierre : 2,5 s après, la flèche est à 67° à gauche). La bulle s'efface dès que son côté est contraire à la flèche (`src/logique/bulle-cote.js`).
- **Arrivée** : les blocs de l'écran sont cachés pendant le tour de drone, puis apparaissent en fondu (0,6 s, opacité seule). Un geste qui passe le tour les montre aussitôt, sans appuyer sur le bouton
  revenu sous le doigt. Pas de tour ou mouvements réduits : là tout de suite. Cachés (`visibility`), ils ne prennent ni le doigt ni le focus. Les cartes d'avis et les conseils
  attendent la fin du tour (`src/logique/tour-ecran.js`).
- **Bloc « À faire »** : il ne s'ouvre seul qu'au début d'une mission (`suiviOuverture()`, `src/logique/repli.js`). Ensuite la ligne s'anime, repliée ; l'annonce aux lecteurs d'écran reste.
- **Carnet** : compteurs et onglets dans le même ordre, objets, missions, monuments (`COMPTEURS`, `src/logique/score.js`, seule source).
- **« Le savais-tu ? » d'un personnage** : champ facultatif `saviez` (300 caractères), montré sous son dialogue. Pour une date ou un fait qu'il ne peut pas connaître à son époque. Premier usage :
  Louise, au marché des Capucins (halle en métal de 1881, source `capucins` de `outils/ign/bordeaux/1880.json`).

Tests : `tests/imparfait-villes.test.js` et `-2`, `tests/direction.test.js`, `tests/bulle-cote.test.js`, `tests/tour-ecran.test.js`, `tests/repli.test.js`, `tests/compteurs-carnet.test.js`,
`tests/fenetres.test.js`. Manifeste **0.153.0**. **Au déploiement : importer le manifeste, puis recharger le jeu de données.** Ressources, socle et librairie : rien.

## Bordeaux : la porte de Bourgogne (#829)

Au pied du pont de pierre, l'IGN donne bien la porte (nature « Arc de triomphe »), mais la chaîne la dessinait comme un immeuble. Elle est maintenant faite à la main
(`outils/blender/monuments/porte_de_bourgogne.py`, section `monuments` de `outils/ign/bordeaux/1880.json`).

- **Dessin** : arc de pierre de 19,3 m ; deux paires de colonnes doriques côté fleuve, pilastres côté ville, murs à refends, claveaux et clé en relief, frise à
  triglyphes, corniche à mutules, attique nu. Ni armoiries ni trophées : ils n'ont jamais été posés.
- **D'après** : emprise et hauteur de l'IGN, vue stéréoscopique de 1862-1876, carte postale d'avant 1909, photographies de 2022. **Plausible** : hauteur de chaque
  moulure, nombre de triglyphes, côté ville en 1880 (aucune vue d'époque trouvée).
- **On passe dessous** (5,8 m de large, 11,1 m sous la clé) : `pieces` ne compte que les deux piles, cinq `voutes` arrêtent la caméra. On passe aussi de chaque côté.
- **Abords** : les maisons de la place sont celles de l'IGN, aucune n'est collée à la porte.
- **Pas dans le carnet** : ce n'est pas un monument à découvrir.
- **Poids** : 3 124 triangles en détaillé, 302 en allégé ; 0,27 Mo de plus pour le quartier Saint-Michel, dont 0,09 Mo pour la texture `refends`. Il pèse 2 % de plus que le
  quartier le plus lourd de Marseille (test : 3 % au plus).
- **Trajets témoins** : aucun changement. Les autres villes : mêmes octets.
- **Tests** : `tests/bordeaux.test.js`. Manifeste **0.154.0**. Ressources de Bordeaux publiées de nouveau. Socle, librairie et jeu de données : rien.

## Lou propose le tramway pour un long trajet (#830)

Essai du porteur, à Nantes : fin du niveau 1, l'objectif suivant est à 1 447 m, et rien ne parlait du tramway, dont l'arrêt est au départ. Toutes les villes, sans réglage.

- **Quand** (`src/logique/vehicule-conseille.js`, `CONSEIL`) : pour toute mission, dès 500 m de marche épargnés ; dès 200 m si elle a `proposerVehicule`. Le trajet choisi laisse le moins de marche
  en tout. Un arrêt à plus de 120 m est accepté si l'on gagne au moins 500 m et deux fois la marche jusqu'à lui.
- **Vol d'oiseau et vrai chemin** : la décision est immédiate à vol d'oiseau. S'il ne suffit pas (un port à contourner), le chemin que le guide calcule de toute façon décide ; Lou attend de le
  savoir, 5 s au plus. Exemple : le ferry-boat de Marseille, 260 m à vol d'oiseau, 539 m en vrai.
- **Lou, en deux bulles** : « Les Salorges, c’est loin ! Prenons le tramway, direction Sainte-Anne. C’est devant nous. » (trois tournures ; arrêt à plus de 120 m : « L’arrêt est à 285 m, à gauche. »), puis « On
  descend au bout de la ligne, au 2e arrêt : 1 100 m de marche en moins ! » (`objectifDescente`). Deux arrêts seulement : ni direction ni nombre, « On marchera 500 m de moins ! » (`objectifGain`).
- **Direction et nombre d'arrêts** : `sensDuTrajet()`, sur les arrêts desservis au niveau joué, les mêmes que dans le choix de l'arrêt et le bouton « Descendre à… » du trajet.
- **Mètres** : `mesureDuGain()` cherche les vrais chemins pendant la première bulle, 4 ms par image, jamais en même temps que le guide. Pas fini (téléphone lent) : vol d'oiseau, « environ ».
  Arrondis vers le bas, aux 100 m (50 m sous 500 m).
- **« À faire »** : « Prends le tramway, direction Sainte-Anne » ; déplié : où descendre, et « Tu peux aussi y aller à pied. »
- **Au conducteur** : l'arrêt utile est choisi d'avance et signalé (« Pour Les Salorges »), même si l'on a refusé ou si l'on est à un autre arrêt (`arretConseille()`).
- **Marcher** : s'éloigner de 35 m de l'arrêt, compté sur le vrai chemin quand il est connu : les rues vers un arrêt lointain s'en écartent parfois d'abord.
- **Ce que ça change** : Nantes, niveau 2 : « La boîte de sardines » (Les Salorges) et « Les visages de pierre » (Île Feydeau) ; Marseille, niveau 1 : « Examine les jarres de la place aux Huiles ». Bordeaux : même
  mission qu'avant, nouvelles phrases. La Rochelle : pas de véhicule. Les autres trajets témoins sont identiques.
- **Plans** : `court` et `jusqua` des arrêts de Nantes, `jusqua` de ceux de Marseille.

Tests : `tests/tramway-propose.test.js`. Manifeste **0.154.1**. Jeu de données, ressources, socle et librairie : rien.

## Objets par partie, à plusieurs (#840)

Recette à deux, à Bordeaux : les objets trouvés en jouant seul étaient encore dans le carnet en équipe, alors que les missions y repartent de zéro (#503). On refaisait une mission l'objet en
poche, et il pouvait entrer d'office dans le carnet de l'équipe. Toutes les villes, sans réglage ; seul, rien ne change.

- **En équipe, les objets repartent de zéro** : dans la scène, à ramasser. Compteurs, onglet « Objets », « déjà trouvé », « À faire », Lou, guidage et état partagé ne connaissent que ceux de la partie.
- **Une seule source** : `carnetDuJeu()` (`src/main.js`), qui rend le carnet personnel, ou celui de la partie (`carnetQuiCompte()`, `src/logique/carnet-partie.js`). Tout ce qui parle d'objets ou
  d'étapes lit celui-là, jamais `jeu.carnet` (test). Les pages de monuments, la carte et le voyage rapide lisent `jeu.carnet`.
- **Carnet personnel** : jamais vidé. Ce que la partie apporte, ramassé ou reçu, s'y ajoute sans doublon. De retour seul, les objets qu'il contient quittent la scène.
- **Rechargement, absence** : le carnet de la partie est dans la mémoire du joueur, dans sa ville : `partie: { groupe, objets, decouverts, recus?, dejaRecus? }`, promenade comprise. `groupe` est
  l'identifiant de la partie : une autre repart de zéro et prend la place. Une seule partie gardée par ville ; si la mémoire déborde, celles des autres villes partent d'abord.
  « Recommencer cette ville » l'efface.
- **Monuments** : avant, une étape « Va voir… » (`aVoir`) était réglée d'office, pour toute l'équipe, si un joueur avait déjà la page. Maintenant, un joueur doit y passer pendant la partie (même
  avant que l'étape commence). La page reste au carnet : y repasser ne la redonne pas et n'annonce rien, l'objectif avance.
- **Objet refusé** par le personnage : il ressort des deux carnets, sauf du carnet personnel s'il y était avant la partie (`dejaRecus`).
- **Bonus du premier** (#770) : il vaut aussi pour un objet que le joueur avait déjà trouvé seul.
- **État partagé** : rien de plus.

Tests : `tests/objets-par-partie.test.js` ; à deux navigateurs, `tests/parties/specs/worldtrip.spec.js` (« #840 »). Manifeste **0.154.2**. Jeu de données, ressources, socle et librairie : rien.

## Revenir dans une partie à plusieurs (#842)

Recette à deux : l'onglet du téléphone fermé, le joueur ne savait pas comment revenir, et sa place n'était gardée que 15 minutes.

- **Place gardée 2 heures** tant qu'un coéquipier est là : `x-navinum.retour.equipe` à 7200 dans le manifeste (le serveur et la librairie font le reste). Une partie où il n'y a plus personne se
  ferme toujours au bout de 15 minutes, et sans activité aussi : c'est le battement du voyage (`VERIFIER_VIE`, `src/groupe.js`) qui la garde ouverte tant qu'une page est à l'écran.
- **Menu**, à plusieurs seulement (ni seul, ni sur un écran du musée) : le code et comment revenir (`texteRevenir()`, `src/ecrans/menu.js`). Les « 2 heures » du texte sont celles du manifeste (test) :
  changer les deux ensemble.
- **Au retour** : en silence pendant 15 minutes (`retour.inactivite`), puis par « Une partie t'attend ». Depuis un autre appareil : le code et le même compte.
- **« Nouvelle partie »** : les écrans communs préviennent d'abord si un coéquipier joue encore. Rien dans le jeu.
- **« Tu continues le voyage seul »** se perdait si un panneau était ouvert (menu, carnet) ou pendant un chargement : il arrive maintenant en avis, dès que l'écran est libre. Partie fermée alors que la
  page l'était aussi : dit sur l'écran d'entrée par la librairie (`etat.fermee`).

Tests : `tests/revenir.test.js` ; serveur, `tests/Functional/PartieRetourEquipeTest.php` ; à deux navigateurs, `tests/parties/specs/worldtrip.spec.js` (« #842 »). Manifeste **0.154.3**, librairie
0.123.0. Jeu de données et ressources : rien.

## Nantes : la porte Saint-Pierre, la tour LU et la porte Sauvetout (#832)

Trois bâtiments que l'IGN donne comme remarquables (« Tour, donjon », « Monument ») étaient dessinés comme des immeubles.

- **Porte Saint-Pierre** : faite à la main (`outils/blender/monuments/porte_saint_pierre.py`, section `monuments` de `outils/ign/nantes/1880.json`). Murs de schiste de 20,5 m, croisées et lucarnes de
  tuffeau, comble d'ardoise, tourelle d'escalier au sud. Texture nouvelle : `schiste`.
- **Son état en 1880** : elle appartient à l'évêché, dont elle n'est dégagée qu'en 1910. Le dessin de 1893 et la lithographie de 1833 montrent l'aile collée au sud ; celui de 1893, le bâtiment bas de la
  rue et le mur de terrasse devant l'arche. **On ne passe donc pas dessous**, et il n'y a pas de `voutes`.
- **Plausible** : hauteur et profondeur de l'aile, du bâtiment bas et de la terrasse, porte de bois dans l'arche, fenêtres du côté de la ville.
- **Tour LU** (1909) : retirée. La carte de l'état-major montre là la cour d'une fabrique au bord de l'eau ; on ne sait pas à quoi elle ressemblait, rien n'est dessiné.
- **« Monument » de la rue Cacault** : la base de la tour Haut-le-Pied, reste de la porte Sauvetout, au milieu d'un carrefour d'aujourd'hui. En 1880, des maisons couvraient l'endroit (carte de
  l'état-major) : une maison la remplace (`ajouter`, forme plausible). Une des deux tours de la porte aurait porté une tour à plomb de 1839 à la fin du siècle : ni laquelle ni son aspect n'ont été trouvés.
- **Passants** : le trajet `nord-de-la-cathedrale` traversait le terrain de l'évêché ; il suit maintenant la rue.
- **Pas dans le carnet** : ce n'est pas un monument à découvrir.
- **Poids** : 908 triangles en détaillé, 208 en allégé ; le quartier du château passe de 4,55 à 4,70 Mo (limite : 11,67). Les autres villes : mêmes octets.
- **Tests** : `tests/nantes.test.js` (« #832 »). Manifeste **0.160.0**. Ressources de Nantes publiées de nouveau. Socle, librairie et jeu de données : rien.

## Marseille : la tour des Trinitaires et l'ouvrage du fort Saint-Nicolas (#833)

Deux « Tour, donjon » de l'IGN étaient dessinés comme des maisons à volets.

- **Tour des Trinitaires** (`outils/blender/monuments/tour_des_trinitaires.py`), à côté de la Vieille Charité : base du clocher d'un couvent disparu, reconstruite vers 1700. Tour carrée de 9,5 m de
  côté et 17,4 m de haut, sans toit : moellons (texture nouvelle, `moellons`), chaînes d'angle roses, deux cordons, quatre baies étroites. L'IGN n'en donne pas la hauteur : elle vient de son
  relevé LiDAR HD.
- **Son état en 1880** : aucune image du XIXe siècle trouvée, elle est dessinée telle qu'aujourd'hui. Plausible : faces nord et est aveugles, état du sommet. Les maisons qui la touchaient sans doute
  ne sont pas dessinées. Elle est au bord nord de la zone : on la voit du sud, on n'en fait pas le tour.
- **« Tour, donjon » du bassin du carénage** (`ouvrage_du_fort_saint_nicolas.py`) : ce n'est pas une tour, mais un ouvrage avancé du fort, deux massifs de pierre sans fenêtre au bord de la falaise.
  Altitudes du LiDAR (30,6 et 24,6 m). Sa date n'a pas été trouvée ; sa présence en 1880 est plausible.
- **Palais de la Bourse** : dessiné une seule fois, rien à corriger. Mais c'est un bâtiment ordinaire : Marseille n'a pas de script pour lui (`palais_de_la_bourse.py` est celui de Nantes). Le reste du
  fort Saint-Nicolas est dans le même cas.
- **Pas dans le carnet** : ce ne sont pas des monuments à découvrir.
- **Poids** : Panier, 8,15 → 8,47 Mo ; rive sud, 3,03 → 3,23 Mo (limite : 11,67). Tour : 1 474 triangles, 26 en allégé ; ouvrage : 1 211 et 56. Les autres villes : mêmes octets.
- **Tests** : `tests/retouches-1880.test.js` (« #833 »). Manifeste **0.162.0**. Ressources de Marseille publiées de nouveau. Socle, librairie et jeu de données : rien.

## Paris : Félix à côté de sa caisse (#848)

Retour du porteur : après la première réponse à Félix, la flèche menait à l'affiche en frôlant la grille de la statue d'Henri IV.

- **Félix** (emplacement `pont-neuf`) passe de (-574, -428) à (-568, -409), tourné vers le joueur qui arrive du départ. L'affiche est à 6,4 m de lui au lieu de 24 m, en ligne droite, sans la grille.
  La caisse, l'affiche, le lieu et la page de carnet « Pont Neuf » ne bougent pas : aucun fichier 3D à publier.
- **Consigne** : « Trouve l'affiche de Félix, près de sa caisse de livres ».
- **Règle pour toutes les villes** : un indice « tout près de » un personnage est vrai (moins de 15 m, rien entre les deux). Voir « Recette d'une ville : « tout près » est vrai » dans `outils/README.md`.
- **Ernest** (emplacement `place-du-chatelet`) passe de (-99, -470) à (-112, -473) : le vieux plan de l'île, qui ne bouge pas, est à 11 m de lui au lieu de 24 m, sans obstacle. La photo de fin du
  niveau 2 montre toujours la tour Saint-Jacques derrière le groupe, et le photographe a sa place.
- **Départ du niveau 1** tourné vers Félix (angle seulement) : il est à l'écran dès la prise en main, en portrait et en paysage.
- **Tests** : `tests/indices-pres.test.js`, `tests/paris.test.js` (départ, photo d'Ernest), trajets témoins de Paris relevés de nouveau. Manifeste **0.163.1**, puis jeu de données à recharger.
  Socle et librairie : rien.

## Photo souvenir : prête à la fin de la scène, « Continuer » avec elle (#848)

Retour du porteur : la fenêtre s'ouvrait vide avec « Continuer » ; un joueur qui cliquait tout de suite ne voyait jamais sa photo. Code commun à toutes les villes.

- **Tirage pendant la séquence** (`tirageNet()`, `src/affichage/tirage.js`) : le négatif existe dès la réussite ; il est viré par morceaux de 4 ms (jusqu'à 25 ms, un dixième du temps, sur un appareil lent), séparés de pauses, pour que l'animation du
  photographe ne saccade pas. Il n'est fait qu'une fois. Un joueur a bougé : la photo floue est refaite après la séquence, comme avant.
- **« Continuer »** (`src/ecrans/photo.js`) n'est montré qu'une fois l'image décodée et affichée, ou ratée, ou après `ATTENTE_CONTINUER` (4 s). Un toucher parti avant son arrivée ne compte pas (`garder()`,
  0,5 s). La croix et Échap marchent tout de suite.
- **Clavier et lecteur d'écran** : le focus est d'abord sur le titre (`focus: 'titre'` de `ouvrirPanneau()`), pas sur la croix, qu'Entrée aurait fermée. Il passe à « Continuer » quand il arrive, sauf si le
  joueur l'a mis ailleurs. Le texte « Le photographe développe la plaque… » décrit la fenêtre.
- **Tests** : `tests/photo-ecran.test.js`, `tests/photo.test.js`.

## Étape « mini-jeu » : « Lever de rideau » à Bordeaux (#850)

Quatrième type d'étape, à côté de `quiz`, `dialogue` et `collecte` : un personnage propose un mini-jeu, ouvert par-dessus la ville.

```yaml
- type: mini-jeu
  consigne: Aide Émile en coulisses
  texte: "Vite, …"                     # ce que dit le personnage
  miniJeu: { jeu: lever-de-rideau, leverDeRideau: { duree: 50, vitesse: 1 } }   # réglages facultatifs : ceux du jeu par défaut
  solution: [mini-jeu]                 # « Mini-jeu réussi », obligatoire dans l'admin, ignorée par le serveur
  explication: "…"                     # montrée après, réussi ou passé
```

Sur la mission, à côté de `conclusion` : `conclusionSiPasse: "…"` (facultatif, #854), dite à sa place si une étape a été passée, par le joueur ou son équipe
(`motDeLaFin()`, d'après la partie du serveur). À écrire dès que `conclusion` félicite pour le mini-jeu ; Augustine, à Paris, n'en parle pas : rien à ajouter.

- **Code** : `src/logique/mini-jeux.js` (jeux connus, réglages repris), `src/ecrans/mini-jeu.js` (écran), `miniJeuDeLEtape()` dans `src/main.js`. Le cœur vient de
  `interactifs/mini-jeux` (`npm ci` l'installe), chargé quand l'étape s'ouvre, dans son propre fichier. **Ajouter un jeu** : une ligne dans `MINI_JEUX`, une dans `COEURS`, puis
  `node outils/schema.js` (réglages, bornes et valeurs par défaut viennent du manifeste de son interactif). Jeux connus : `lever-de-rideau`, `rayon-de-soleil`,
  `tour-du-sonneur`, `cartons-perces` (#867, manifeste 0.175.0 ; réglages `rythme` et `part` ; aucune étape ne l'emploie encore).
- **Déroulé** : le panneau dit le geste ; « Jouer » commence tout de suite, sans carte de départ. La 3D s'arrête (`monde.suspendre()`). Échap ou le geste « retour » : pause, avec
  « Quitter le jeu ». Quitter ramène au panneau, l'étape reste à faire.
- **Jamais bloquant** : « Passer et continuer » après `PASSER_APRES` (2) essais perdus, gardés dans `enCours.essais` (rechargement compris), ou si le jeu ne se charge pas. Réussite
  non envoyée (réseau) : « Renvoyer », sans rejouer.
- **À plusieurs** : chacun joue sur son écran ; la première réussite règle l'étape. Un passage aussi : il vaut pour toute l'équipe. Celui qui joue encore est prévenu dans son jeu et
  finit quand il veut ; ses essais perdus après coup ne sont plus notés (`miniJeuPerdu()`), sinon ils griseraient un choix de l'étape suivante.
- **Serveur** : règle générique `x-navinum.epreuve.activite` (kit, « Un élément qui se joue ») ; `dureeMin` 15 s (la plus courte partie gagnée simulée dure 24 s aux réglages par défaut, 9 s
  aux réglages les plus courts : la librairie attend alors le reste).
- **XP** : 50 réussi au lieu de 15, 0 passé ; mission de Madeleine : 85 XP (15 + 50 + 20 sans indice), 35 si le mini-jeu est passé.
- **Tests** : `tests/mini-jeu.test.js` ; côté Symfony, `PartieActiviteTest`, `JeuWorldTripBordeauxMissionsTest`, `JeuWorldTripGamificationTest`. Manifeste **0.164.0** (0.166.0 pour `conclusionSiPasse`), puis jeu de données à
  recharger. Une mission commencée avant garde sa deuxième question (#821).

## « Rayon de soleil » dans la mission d'Augustine (#851)

Paris, niveau 1, « Vrai ou faux Moyen Âge ? » : deuxième étape sur cinq, entre la question sur le Pont Neuf et celle sur Notre-Dame.

- **Pourquoi là** : la Sainte-Chapelle est à 240 m du marché aux fleurs, vers l'ouest ; y jouer l'étape ferait revenir sur ses pas. Le joueur vient de la longer (`enChemin`),
  et les étapes suivent sa route : Pont Neuf, chapelle, Notre-Dame. Il est déjà devant Augustine : aucun pas de plus. Le jeu montre l'intérieur.
- **`miniJeu.apres`** (facultatif, public) : ce que dit le personnage quand le mini-jeu est réussi, par le joueur ou un coéquipier ; jamais après un passage. L'`explication`, elle,
  se lit toujours.
- **Réglages** repris de son manifeste : `rayons`, `vitesse`, `part`, `forme`. Aux plus faciles, une partie peut finir avant `dureeMin` (15 s) : la librairie attend le reste.
- **XP** : mission à 130 (4 × 15 + 50 + 20 sans indice), 80 si le mini-jeu est passé.
- **Mission commencée avant** la mise à jour : elle garde ses quatre étapes (vérifié, #821).
- **Tests** : `tests/mini-jeu.test.js`, trajets témoins de Paris réécrits, `JeuWorldTripParisMissionsTest`. Manifeste **0.165.0**, puis jeu de données à recharger. Socle et librairie : rien.

## Images des fiches de Marseille, Bordeaux et Nantes (#707)

Affiche, image de chaque niveau et image d'arrivée, choisies par le porteur entre deux propositions. Le Vieux-Port garde son image du 27/12 ; les autres se
refont avec `outils/vues/{marseille,bordeaux,nantes,paris}.json`. Comme à La Rochelle, l'image d'arrivée n'a qu'une description, lue par les lecteurs d'écran.

- **Cadrer pour la fiche, pas pour l'image seule** : la fiche recadre et pose son texte dessus. En parts de l'image (1 600 × 1 000) :
  - affiche : sujet entre 50 et 73 % de la largeur (couché, le texte prend la moitié gauche ; debout, on ne voit que 26 à 74 %) et sous 15 % de la hauteur (en-tête) ;
  - étapes 1 et 3 : sujet entre 4 et 46 % de la largeur (texte à droite) ; étape 2 : dans la moitié droite ;
  - toute étape : sujet entre 28 et 66 % de la hauteur, sinon le téléphone couché coupe la tête ou les pieds.
- **Descriptions** (`images` de `TEXTES`) : elles disent ce que montre la vue ; à relire à chaque image changée.
- **Tests** : `tests/fiche-ville.test.js` (chaque grande ville a son image d'arrivée, décrite). Manifeste **0.167.0**. Socle et librairie : rien.

## « La tour du sonneur » dans la mission de Barnabé (#852)

Bordeaux, niveau 2, « Les jambes du sonneur » : entre Pierrot et Baptiste, deux questions puis la tour à grimper.

- **Barnabé** est au pied de la tour (`pied-de-la-tour`, quartier q5), au nord-est, du côté où l'on arrive du quai : sol plat, 6 m libres autour, loin des passants. Il est à plus de
  30 m du lieu `saint-andre`, qui fait découvrir la tour : d'aussi près, on n'en voit pas le sommet, et la première étape demande justement de le regarder.
- **`court` d'un monument** (facultatif, plan de la ville) : son nom dans la ligne « À faire » et les phrases de Lou, quand `nom` y dépasse 50 caractères. Le carnet garde `nom`.
- **Réglage** repris du manifeste du jeu : `duree`. Étages et textes restent ceux du jeu.
- **XP** : mission à 100 (2 × 15 + 50 + 20 sans indice), 50 si la tour est passée ; `conclusionSiPasse` remplace alors les félicitations.
- **Mise à jour d'un site installé** : niveau 2 déjà fini, les missions et les XP restent, la nouvelle mission se propose (2/3) ; aucun niveau ne se referme. Les médailles comptent les
  monuments, pas les missions : rien ne change. Mission de Baptiste en cours : elle reprend à son étape, seul ou à deux, page rechargée ou non ; Barnabé n'apparaît qu'une fois
  la page rechargée, et pour une équipe après la fin de sa partie (limite connue de #821).
- **Fluidité** (01/01/2027, téléphone simulé 812 × 375, cran « basse », processeur ralenti 4 fois, vue qui fait le tour) : 50 à 60 i/s au pied de la tour, 60 à la Grosse Cloche ;
  1 % lent 38 à 49 ms contre 38 ; 263 000 triangles au plus fort contre 238 000.
- **Tests** : `tests/mini-jeu.test.js`, `tests/progression-bordeaux.test.js`, trajets témoins de Bordeaux réécrits, `JeuWorldTripBordeauxMissionsTest`, `JeuWorldTripGamificationTest`.
  Manifeste **0.168.0**, puis jeu de données à recharger. Socle et librairie : rien.

## Terrains dans Git, tests des villes joués en CI (#794)

Les terrains (`ressources/terrains/*.bin`, 1,3 Mo pour cinq villes) sont dans Git ; les modèles et les images de `ressources/` restent dehors (#485). Avant, la CI
ignorait plus de 140 tests (guidage, trajets témoins, caméra dans les pentes, foule, photo) et pouvait laisser passer une régression de Lou.

- **`tests/terrains.test.js`** : chaque quartier de chaque grande ville a son terrain, identique à celui du manifeste (SHA-256). En CI, un terrain absent fait échouer ;
  sur un poste, le test est ignoré et dit quoi faire. Une ville nouvelle est vérifiée sans rien ajouter.
- **Restent ignorés dans un clone neuf** : les tests qui lisent les modèles 3D, avec leur raison. La CI n'a pas non plus Pillow ni numpy (4 tests d'outils Python).
- **Durée** : la CI répartit les fichiers de tests en quatre tâches (`docs/projet/environnements.md`). Un fichier de tests n'est pas coupé : en garder les plus longs
  sous une minute de calcul sur un ordinateur, en les partageant par ville (`foule-instants-2.test.js`, `-3`…).
- **Dossier qui avait déjà des terrains** : ils étaient ignorés par Git, donc `git pull` les **remplace sans prévenir** par ceux du dépôt (vérifié le 02/01/2027).
  Terrains retouchés et pas encore publiés : les mettre de côté avant de tirer, `mv interactifs/worldtrip/ressources/terrains /tmp/terrains-avant-794 && git pull`.
- **Revenir à une branche d'avant #794** retire les terrains du dossier (Git ne les y connaît pas). Les reprendre :
  `git restore --source=origin/main --worktree interactifs/worldtrip/ressources/terrains`, une fois #794 dans `main`.

Jeu, manifeste et build : inchangés. Socle et librairie : rien.

## Réglages de la vie d'une ville ajoutés avec le 8 décembre (#865)

Tous facultatifs : une ville qui ne les écrit pas ne change pas. Logique dans `src/logique/lueurs.js` et `src/logique/vie.js`, affichage dans `src/scene/`.

| Réglage | Effet |
|---|---|
| `lueurs` de la scène (`lueurs.json`) | `facades` et `cheminees`, en décimètres, écrits par `lumignons.ecrire(part, fument)` depuis le lanceur Blender de la ville |
| `vie.lumignons.allumes` | `[{ x, z, rayon }]` : où les lumignons sont allumés en plein jour ; partout pendant une photo |
| `vie.lumignons.poses` | `[{ x, z, angle, hauteur }]` : rangées ailleurs qu'à une fenêtre (devant un étal) |
| `vie.silhouettes` | `[{ apparence, teintes, accessoires }]` : habits des passants, au même rang que `SILHOUETTES` |
| `vie.roues` (#887) | `[{ x, y, z, angle, rayon, largeur, tour }]` : roue à eau autour de son arbre (`x, y, z`) ; `tour` en secondes, négatif dans l'autre sens. Arrêtée en mouvements réduits, cachée à plus de 130 m |
| `vie.brumes` | `[{ points, largeur, hauteur, opacite }]` : nappe immobile sur l'eau (opacité 0,4 au plus) |
| `vie.circuits[].forme: 'vapeur'` | petit vapeur à voyageurs de 22 m, dont la fumée suit la cheminée |
| `vie.postes[].objets[].contenu: 'lumignon'` | étal de petits verres |

Rangées de lumignons et cheminées fumantes affichées : 220 et 12 (`haute`), 180 et 8 (`moyenne`), 140 et 5 (`basse`), 40 et 0 (`minimale`), choisies **devant la caméra**. Les lumignons sont
des copies d'un même petit modèle : trois appels de dessin. En mouvements réduits, vapeurs et fumées s'arrêtent ; lumignons et brume ne bougent jamais.

## Lyon, décembre 1880 : la Saône, la ville, ses passages, ses missions, trois niveaux et sa fiche (#859 à #869)

Sixième ville de la chaîne (lot #798), terrain (#859), ville (#860), monuments des niveaux 1 (#861), 2 (#862) et 3 (#863), vie du 8 décembre (#865), passages (#864). Scène `src/scenes/lyon/plan.json`, proposée dans l'admin depuis #868. Les
visiteurs ne la voient pas : son parcours est dans une exposition « en préparation », jusqu'à la décision du porteur (#869).

- **Origine** : 45,7607 N, 4,8273 E. Sur la BD TOPO, le portail de la cathédrale est 30 m plus à l'ouest. La plupart des emplacements de la spécification, recalés,
  bougent de moins de 20 m. Plus loin : `place-saint-jean`, `quai-du-palais`, `place-saint-paul` et `bas-de-la-pente` (20 à 35 m, pour dégager la vue), et `passage-des-terreaux`
  (143 m : sur la BD TOPO, le passage s'ouvre rue Lanterne, bien plus à l'ouest que le point donné).
- **Limite** : 820 × 1 090 m, de la place Saint-Jean à la place Sathonay. Au nord, elle coupe la rue Terme juste après la gare de la ficelle ; à l'est, elle prend l'hôtel de
  ville en entier (40 m de plus que la spécification). La presqu'île au sud de la rue Dubois, les pentes et le quai Saint-Vincent sont un décor.
- **Trois quartiers** : `q1` Le Vieux-Lyon, `q2` Saint-Paul et Saint-Nizier (dès le niveau 2), `q3` Les Terreaux (niveau 3). Le bout de la
  passerelle du palais est dans `q1`, pour servir dès le niveau 1.
- **La Saône** : eau à 162,1 m NGF, quais hauts 5 à 7 m au-dessus. Aujourd'hui, parkings et voies basses avancent de 10 à 30 m sur l'eau ; les murs sont ramenés à leur
  place de la photographie de 1950. **Deux bas-ports**, à 1,80 m de l'eau, chacun au bout d'une rampe. **Places de 1880, niveau de l'eau et hauteurs : non trouvés, dessin plausible.**
- **Immeubles** (#860) : bâtiments de l'IGN, hauts et étroits, quatre à six étages, toits de tuiles. Deux sortes de façades : `ancien` rive droite (enduits colorés, arcs au
  rez-de-chaussée), `classique` ailleurs (hautes fenêtres, devantures). Teintes plausibles, sans source. 76 immeubles d'après 1880 ramenés à la hauteur de leurs voisins ;
  édicules et petits bâtiments récents retirés.
- **Ponts de 1880, tous `provisoire`** : **le Change** (pierre ; six arches plausibles, cinq visibles sur la photographie de 1870) et **La Feuillée** (suspendu : déduit de sa travée de
  67 m, aucune image d'avant 1910 trouvée) se traversent ; **passerelle du palais** ouverte sur 124 m, puis fermée par une barrière, pour voir le palais de loin (travées publiées : 88 m ; murs de quai : 157 m ; proportions gardées) ;
  **passerelle Saint-Vincent** vue de loin. Le pont au sud de la cathédrale, hors de la promenade, n'est pas dessiné.
- **Monuments du niveau 1** (#861, `outils/blender/monuments/`, tous `provisoire`) : **cathédrale Saint-Jean** (quatre tours sans flèche, rose, horloge, trois portails ; 9 400 triangles,
  1 150 en allégé), **palais de justice** (**24 colonnes exactement, comptées par un test** ; 6 700 et 900), **temple du Change** (cinq arcades ; 4 300 et 260) et **fontaine de la place
  Saint-Jean** (1844 ; 800 et 170). Non dessinés, faute d'image ou de source : les grilles posées devant la cathédrale en 1879, les deux horloges du temple.
- **Monuments du niveau 2** (#862, tous `provisoire`, hauteurs relevées dans le LiDAR HD de l'IGN) : **Saint-Nizier** (flèche de **brique rose au nord**, 54,6 m, de **pierre claire au
  sud**, 57 m ; 7 700 triangles, 1 050 en allégé), **Saint-Paul** (clocher-porche à flèche d'ardoise, lanterne octogonale ; 5 000 et 700), **gare Saint-Paul** (1876, sur son vrai plan en
  coin ; 3 400 et 660) et **galerie de Philibert Delorme** (1536 : trois arcades entre deux tourelles sur trompes ; 1 200 et 270). Cour de la galerie : dallée ; on y
  entre par l'allée de la rue Juiverie (#864). Il faut lever les yeux pour voir les arcades, à 9 m de haut. Cotes et orientation plausibles, aucun relevé trouvé. Un ressaut d'un mètre de la maison voisine (IGN), qui cachait
  la troisième arcade, est ôté (`angles` de `1880.json`).
- **Fourvière** (#862) : décor lointain (`lyon-lointain.glb`, 137 Ko, 2 800 triangles), à sa vraie place. Ancienne chapelle, son clocher et la **statue dorée** de 1852, grande église en
  chantier avec échafaudages et grue. **La hauteur des tours en décembre 1880 n'est pas établie** : elles s'arrêtent au niveau des murs, comme sur une photographie que Wikimedia Commons
  date de 1875. La statue se voit de la **moitié est du pont La Feuillée** (vers 180, -649) ; plus près de Saint-Paul, les maisons du quai la cachent.
- **Monuments du niveau 3** (#863, tous `provisoire`) :
  - **Hôtel de ville** (10 300 triangles, 1 500 en allégé) : façade de la place, dômes, tour de l'Horloge. **Henri IV à cheval** est clair sur une niche sombre, entier dans la version détaillée, en
    silhouette dans l'allégée ; un test vérifie que rien ne le cache depuis `place-des-terreaux`. Hauteurs du LiDAR HD. Cours, côtés et arrière : dessin plausible.
  - **Fontaine de Tourny** (2 900 et 320), en fonte, à sa place de 1857 à 1892 ; celle de Bartholdi n'existe pas encore. Distance à la façade déduite d'une photographie.
  - **Palais Saint-Pierre** (4 800 et 1 200) : longue façade à pilastres, belvédère, cour fermée que seul le drone voit.
  - **Statue de Jacquard** (1 200 et 330), place Sathonay, 28 arbres nus autour. **Aucune image trouvée** : statue, cartons percés, piédestal et grille sont un dessin plausible.
  - **Gare de la ficelle** (1 300 et 460) : halle de bois de 1862, d'après des cartes postales d'avant 1907. Elle était à l'angle des rues Terme et du Jardin-des-Plantes, **110 m plus au nord que le
    point de la spécification** : la limite de la ville a avancé de 28 m sur une trentaine de mètres de large, et `gare-de-la-ficelle` et `lanterne-de-la-gare` l'ont suivie. Teinte verte, profondeur, wagons : plausibles.
- **Voir les deux flèches de Saint-Nizier ensemble** : depuis le pont du Change (200, -456), vers l'est.
- **Voir les 24 colonnes ensemble** : couché, depuis le quai en face du palais ; debout, le quai est trop étroit, il faut aller au bout de la passerelle (239, -83). Ses deux pylônes y cachent
  presque deux colonnes : un pas de côté les découvre. Une question sur leur nombre doit donc laisser le joueur marcher.
- **Passages** (#864) : voir « Passages couverts » ci-dessous.
- **Rues** : noms vers 1880 d'après la table des voies anciennes des Archives municipales ; un nom sans `sources` dans `1880.json` n'est pas vérifié, une voie sans ancien nom trouvé
  n'a pas de plaque.
- **Collines** : Fourvière (120 m au-dessus du quai), la Croix-Rousse et le Rhône, en vrai relief (`outils/blender/paysage.py`). On ne monte pas à Fourvière : la promenade s'arrête au pied.
- **Lumière** : fin de matinée du 8 décembre (soleil au sud-sud-est, 19° de haut). La façade de la cathédrale est alors à l'ombre : le ciel l'éclaire davantage.
- **Lumignons** (#865) : 12 642 fenêtres en portent (1er et 2e étages, trois maisons sur quatre), dans `src/scenes/lyon/lueurs.json`, écrit par Blender (`outils/blender/lumignons.py`) ; les
  modèles ne changent pas. Il fait jour : ils sont éteints, sauf dans quatre cercles (`vie.lumignons.allumes` : lieux de fin des niveaux), et **tous allumés pendant la photo**. Une matière
  qui ne dépend pas du soleil, un halo, aucune lampe.
- **Vie du 8 décembre** (#865, `vie` du plan) : passants en habits d'hiver (manteaux sombres, châles), étals de verres, de fruits et de légumes, trois petits **vapeurs** sur la Saône,
  cheminées des maisons qui fument, brume basse sur l'eau (0,3 m, sous les jambes de qui passe un pont). **Plausible, sans source** : part des maisons illuminées, dessin des vapeurs et des étals,
  couleurs des verres, cheminées allumées. Aucun texte du jeu ne doit les présenter comme des faits. Pas faits : bateaux-lavoirs et vitrines décorées ; personne ne marche sur le pont La Feuillée.
- **Photo** : vérifiée place du Change, à Saint-Nizier, au bas de la pente, à la gare de la ficelle et aux Terreaux. Ces trois derniers lieux sont dans `q3`, fermé avant le niveau 3.
  Fonds des trois fins de niveau : voir « Photos, fiche et scène du portail (#869) ».

**Trois niveaux prévus**, sur le vrai terrain (`node outils/ign/trajets.mjs lyon`, ordre dans `outils/ign/lyon/niveaux.json`), par la longue allée :

| Niveau | Départ | À pied | Durée estimée | Déjà parcouru dans le niveau | Aux niveaux d'avant | Plus long retour |
|---|---|---|---|---|---|---|
| 1. Le Vieux-Lyon | place Saint-Jean | 884 m | 15 min | 14 % | 0 % | 72 m |
| 2. D'une rive à l'autre | place du Change | 1 060 m | 15 min | 17 % | 0 % | 84 m |
| 3. Jusqu'à la ficelle | Saint-Nizier | 1 192 m | 16 min | 10 % | 4 % | 88 m |

| Quartier | Détaillé | Allégé | Terrain |
|---|---|---|---|
| `q1` Le Vieux-Lyon (et tout le paysage) | 4,99 Mo | 2,06 Mo | 35 Ko |
| `q2` Saint-Paul et Saint-Nizier | 4,24 Mo | 1,16 Mo | 55 Ko |
| `q3` Les Terreaux | 4,17 Mo | 1,12 Mo | 32 Ko |
| Intérieur des passages (`lyon-passages.glb`) | 0,82 Mo | le même | |

Mesures du 02/01/2027 avec la vie du 8 décembre (#865), téléphone simulé 812 × 375 sur un ordinateur, cran « basse », pire vue de quatorze lieux dans 12 directions : 127 appels
(Terreaux) et 208 k triangles (quai du palais) ; visé : 180 et 180 k, limite : 250 et 250 k. 28 à 31 images par seconde (plafond : 30). Debout : 101 appels, 174 k triangles. Pour faire la place (240 k
avant #865), le sol et les façades lointaines sont allégés plus tôt sur téléphone (`dalles.basse` du plan : 110 k triangles). Le survol d'arrivée, vu de haut, monte à 136 appels et 229 k.
Mesure refaite à la fin du lot (#869), six lieux dans 12 directions : 131 appels et 205 k triangles au plus couché, 99 et 186 k debout, 29 à 31 images par seconde.
Il reste donc **environ 20 k triangles** avant la limite.
**`q1` est plein** (4 994 996 octets pour 5 Mo) : tout ajout y demande d'alléger ailleurs. Essai sur un vrai téléphone à faire. Soleil bas : au ras de l'eau, vers le sud, le reflet est d'un blanc très fort, un peu adouci par la brume (#865).

### Passages couverts (#864)

Trois passages où l'on marche vraiment, sous les maisons : la **longue allée** (rue Saint-Jean → rue du Bœuf, 82 m au lieu de 160 par les rues, trois cours à ciel ouvert, escalier à vis et coursives),
l'**allée de la rue Juiverie**, qui mène à la cour de la galerie, et le **passage des Terreaux** (rue Lanterne → place). **Les cours sont celles de l'IGN. Tout le reste est plausible, aucun relevé
trouvé** : tracé, largeur (2 m, 2,4 m aux Terreaux), hauteur (2,7 m et 3 m), lanternes, poutres, escalier, coursives. L'ouverture à tous en 1880 n'est pas établie.

**Données** : `couloirs` d'un passage dans `outils/ign/<ville>/1880.json` (format en tête de `outils/ign/passages.py`). Rien n'est propre à Lyon : une autre ville en reçoit avec ces seules données, et
`modelePassages` dans son plan. Dans l'ordre :

1. `python3 outils/ign/passages.py <ville>` écrit `src/scenes/<ville>/passages.json` (couloirs et clarté), lu par `src/logique/couloirs.js` ; une ville nouvelle y passe aussi dans `src/scenes/index.js` ;
2. Blender perce les façades et dessine l'intérieur dans `<ville>-passages.glb` (`outils/blender/passages_couverts.py`) : murs à une seule face, lumière **calculée d'avance** dans les couleurs, aucune lampe ;
3. `outils/ign/terrain.py <ville>` perce les obstacles ; un plafond arrête la caméra, pas les personnages.

**Dans le jeu** (`src/logique/passage.js`) :

- **Caméra** : basse, derrière l'épaule. Si un mur la colle au personnage (coude, demi-tour), elle recule dans l'épaisseur de la maison et montre le couloir en coupe. Elle ne tourne jamais seule : on
  ressort au joystick seul.
- **Lou** marche à côté du joueur, ou dans ses pas s'il n'y a pas la place. Un **coéquipier** trop près de la caméra s'efface.
- Les personnages s'assombrissent loin des portes et des lanternes, sans jamais devenir illisibles.
- **Chemins** : près d'un couloir, la marge autour du personnage passe de 35 à 3 cm, sinon aucun trajet ne franchirait une porte.
- L'intérieur n'est dessiné qu'à moins de 45 m. Hors d'un passage, et dans les villes qui n'en ont pas, caméra et suivi sont ceux d'avant.

**Mesures** (`node outils/mesure/passages.mjs lyon`, 5 s, sans navigateur ; aller et retour, vue tournée au doigt, joystick seul, en courant) : joueur caché moins de 1 % du temps, jamais dans un mur, Lou à moins de
1,7 m, coéquipier à moins de 3,5 m. Téléphone simulé 812 × 375 sur un ordinateur, cran « basse », 21 lieux dans 12 directions : au pire 130 appels et 209 k triangles (place Sathonay), 28 à 31 images par
seconde ; dans les passages et leurs cours, 125 appels et 201 k triangles. Essai sur un vrai téléphone à faire.

- **Tests** : `tests/lyon.test.js` (eau, murs invisibles, pentes sans saccade, trajets, départs et tour de drone, relief jusqu'à la brume, soleil, hauteurs d'après 1880, ponts, portes, noms de rues, monuments, statue de Fourvière vue du pont, Henri IV vu de la place, paysage qui ne perce pas le sol, longue allée, lumignons devant les murs, étals et trajets dégagés), `tests/passage.test.js` (traversées, caméra, Lou, clarté, autres villes), `tests/lueurs.test.js` et `tests/vie.test.js`. Manifeste **0.176.0**. Jeu de données, socle et
  librairie : rien.

### La ficelle, un voyage à un seul arrêt (#866)

Le funiculaire de la rue Terme n'a qu'une gare sur la carte, et son tunnel n'est pas construit (décision du porteur). On monte devant la gare, l'écran s'assombrit 14 s, on entend le câble, Lou parle, et l'on
est de retour au même endroit. Niveau 3 seulement, une fois la mission `drole-de-ficelle` réussie.

**Option générique du moteur** (`src/logique/aller-retour.js`), sans nom de ville : `vehicule` du plan avec un `bout` et sans `trace`.

| Réglage | Rôle |
|---|---|
| `bout` | où l'on va, avec son article (« la Croix-Rousse ») ; c'est lui qui fait du véhicule un aller-retour |
| `duree` | aller et retour, en secondes (6 à 40, 14 par défaut) |
| `arrets` | un seul desservi au niveau joué : `id`, `nom`, `passeur`, `arrivee`, comme sur une ligne ; `desserte` aussi |
| `apres` | id de la mission qui l'ouvre ; si le niveau n'a pas cette mission, le véhicule est ouvert |
| `son` | `cable`, le seul pour l'instant (`node outils/sons/cable.mjs`, fabriqué par calcul) |
| `lou` | paroles dans le noir ; `{ "texte", "retour": true }` : dite une seule fois, une fois revenu |

- **Rien en 3D** : ni voiture, ni tracé. Le véhicule est un point de la carte, et Lou ne le conseille jamais pour se rendre quelque part.
- **À plusieurs** : même départ commun que le ferry-boat (8 s, « Monter », « Partir »). Seul celui qui a lancé peut passer, et tout le monde revient aussitôt. Qui reste dehors voit les autres partir puis revenir.
- **Page rechargée** : seul, on se retrouve devant la gare ; à plusieurs, on rentre dans le noir avec les autres si le voyage dure encore.
- **Mouvements réduits** : le noir vient sans fondu, et le voyage a lieu (rien ne bouge).
- **Tests** : `tests/aller-retour.test.js`, `tests/lyon.test.js`. Manifeste **0.177.0**. Socle et librairie : rien.

### Missions, trois niveaux et médailles (#868)

Textes validés par le porteur (#798), repris mot pour mot : douze personnages, neuf objets, six missions de 21 étapes en tout, douze monuments.

| Niveau | Missions | Monuments nouveaux | Marche conseillée |
|---|---|---|---|
| 1 · Le Vieux-Lyon | « Un raccourci dans le noir » (Benoîte), « Guignol a disparu » (Philibert) | 4 | 920 m ; retours de 50 m au plus |
| 2 · D'une rive à l'autre | « Le prix du travail » (Claudius, `ton: sobre`), « Mille petites lumières » (Marguerite) | 4 | 1 070 m ; retours de 68 m au plus |
| 3 · Jusqu'à la ficelle | « Les trous qui dessinent » (Monsieur Vernay, mini-jeu « Cartons percés »), « Une drôle de ficelle » (Anthelme) | 4 | 1 210 m ; retours de 56 m au plus |

- **Durée** : 15 à 18 minutes visées par niveau. La marche est mesurée sur le vrai terrain ; le temps de lecture reste à confirmer par un essai avec des enfants.
- **Passer par un monument : `passerPar`** d'une étape (champ de l'admin, générique). Après Pierrette, la flèche prenait le pont du Change, et Fourvière demandait de revenir de 400 m en fin de niveau.
  Elle passe maintenant par le pont La Feuillée. Un test vérifie que les douze monuments se découvrent pendant les missions.
- **Récompenses** : événement `monuments.decouverts.lyon`, une règle et une médaille par niveau (« Premiers pas à Lyon », « D'une rive à l'autre », « Lyon 1880 »).
- **Formes d'objets** : `canette`, `marionnette`, `marionnette-tablier`, `carton`, `lanterne` (`outils/blender/objets.py`). Les deux marionnettes de la mission ne diffèrent que par leur forme et leur texte.
- **Emplacements** : ceux des monuments à voir portent le nom du lieu de la carte (`place-saint-jean` pour la cathédrale). `panier-de-marrons`, le mauvais endroit des deux dernières collectes, est posé rue Terme.
- **Place dans la mémoire** : `TAILLE_MEMOIRE` passe de 24 000 à 31 000 octets ; six villes finies à tous leurs niveaux gardent leurs explications.
- **Exposition cachée** : `enPreparation: true` d'une exposition du jeu de données (`data/jeux/README.md`) ; l'admin la montre quand il veut, un rechargement garde son choix.
- **Tests** : `en-chemin`, `temoins-lyon`, `monuments`, `memoire-villes`, `missions` ; `JeuWorldTripLyonMissionsTest`, `JeuWorldTripGamificationTest`, `JeuxDeDonneesRangementTest`. Manifeste **0.178.0**, puis
  jeu de données à recharger. Librairie : rien.

### Photos, fiche et scène du portail (#869)

- **Trois photos de fin, lumignons allumés** : le temple du Change et les façades de la place ; Saint-Nizier et l'étal allumé ; la gare de la ficelle et la maison voisine.
- **Photo prise ailleurs : `depuis`** (`photo.fonds.<emplacement>.depuis`, `{ "x", "z" }`, facultatif, générique). Le niveau 3 finit au bas de la pente, à 150 m de la gare : la photo se prend
  devant la gare, le joueur ne bouge pas.
- **Corrigé** : sur la photo, les fenêtres pouvaient être éteintes. Les lumignons affichés étaient choisis d'après ce que la caméra regardait à l'image d'avant (`tests/lueurs-scene.test.js`).
- **Fiche** : textes validés (#798), noms des trois niveaux compris. L'arrivée compte les monuments de **tous** les niveaux : à Lyon, un niveau n'a que les siens. `avant` (`outils/fiches.js`) ajoute
  ce qui vient avant ce nombre (« Trois balades, douze monuments… »). Pas de durée écrite par niveau : aucune n'est dans les textes validés, celles du manifeste restent.
- **Images de la fiche** : deux vues par image dans `outils/vues/lyon.json`. **Le porteur n'a pas encore choisi** ; en attendant, la fiche montre les premières : `fourviere`, `benoite`, `pont`, `jacquard`,
  `arrivee`. Les autres : `place-du-change`, `benoite-cathedrale`, `pont-de-loin`, `jacquard-etal`, `hotel-de-ville`. Pour en changer : la prendre, la convertir, changer `sujets` et `images` de
  `TEXTES.lyon`, puis `node outils/schema.js`.
- **Benoîte à l'entrée de la longue allée** : image voulue par les textes ; dans le jeu, elle attend place Saint-Jean. Elle n'a pas de rouleau de soie dans les mains : aucun modèle n'en a.
- **Scène du portail** (`data/jeux/worldtrip/images/scene/`) : plan de la Saône (`lyon-carte.webp` recadrée), Saint-Nizier (`lyon-q2.glb`, seule) et la marionnette de Philibert (`objets.glb`), rendues dans Blender.
- **Pour montrer Lyon** : mettre `expositions: ['@exposition:villes-de-1880']` au parcours `lyon-1880` et retirer l'exposition `lyon-en-preparation` du jeu de données. Attention : « Villes de 1880 » a déjà
  cinq parcours, le nombre que #598 donne comme maximum.
- **Tests** : `fiche-ville` (toutes les villes, sans exception), `photo`, `lueurs-scene`. Manifeste **0.179.0**, puis jeu de données à recharger. Librairie et socle : rien.

## Strasbourg, mai 1880 : l'eau à deux hauteurs (#885)

Septième ville de la chaîne (lot #800). Premier ticket : terrain, canaux, quais, trois quartiers. Scène `src/scenes/strasbourg/plan.json`, `enPreparation` : on la voit avec `?scene=strasbourg`,
elle n'est proposée nulle part. La ville de 1880 : § ci-dessous (#886). Les monuments du niveau 1 : § plus bas (#887). **Les autres restent en volume simple** (#888 à #890). Pas de carte ni de plaques de rue.

- **Origine** : la cathédrale. **Limite** : 1 160 × 560 m, des ponts couverts au quai des Bateliers.
- **Trois quartiers** : `q1` Les canaux, `q2` Saint-Thomas et Gutenberg (avec le pont du Corbeau et le quai des Bateliers, où finit le niveau 2), `q3` La cathédrale (niveau 3). Les limites passent
  dans l'épaisseur des murs de quai et du parapet du pont Saint-Thomas : aucune barrière au milieu de l'eau.
- **Deux hauteurs d'eau** : 137,55 m en amont (écrit sur les deux plans de 1880 et 1881), 136,1 m en aval (**valeur d'aujourd'hui, plausible** : celle des plans est illisible). La marche de 1,45 m
  tombe à l'écluse et aux moulins, par les `chutes` de `1880.json` : portes, déversoir, trois sorties de moulin. Dessin des portes et du seuil, place des sorties : plausibles.
- **Quatre bras** : canal de navigation, Spitz, Düntz, Zorn. Rives de l'IGN gardées : en quatorze points, l'écart médian avec le plan de 1880 est de 5 m, celui de la lecture du plan. Le fossé des
  tanneurs est une rue : comblé sur le plan de 1881.
- **Douze ponts** : onze se traversent, celui de l'Abattoir est un décor. **Non dessinée** : la passerelle des Moulins.
- **Alentours** : la plaine, en vrai relief (`paysage`, un point tous les 100 m).

**Trois niveaux prévus**, sur le vrai terrain (`node outils/ign/trajets.mjs strasbourg`, ordre dans `outils/ign/strasbourg/niveaux.json`) :

| Niveau | Départ | À pied | Prévu | Écart | Durée estimée | Plus long retour |
|---|---|---|---|---|---|---|
| 1. Au fil de l'eau | ponts couverts | 784 m | 951 m | **-18 %** | 13 min | 52 m |
| 2. Des lettres et des livres | place Saint-Thomas | 926 m | 1 239 m | **-25 %** | 14 min | 72 m |
| 3. Avant midi | quai des Bateliers | 944 m | 901 m | +5 % | 14 min | 74 m |

Les niveaux 1 et 2 sont plus courts que prévu de plus de 10 % : à savoir avant d'écrire les missions. Au niveau 1, Florent attend sur le quai **nord**, face à l'écluse, et la corde est à côté : de
l'autre côté du sas, le retour faisait 174 m.

| Quartier | Détaillé | Allégé | Terrain |
|---|---|---|---|
| `q1` Les canaux (et tout le paysage) | 4,81 Mo | 1,76 Mo | 39 Ko |
| `q2` Saint-Thomas et Gutenberg | 4,30 Mo | 1,54 Mo | 52 Ko |
| `q3` La cathédrale | 1,42 Mo | 0,44 Mo | 15 Ko |

Mesures du 02/01/2027 (#887), téléphone simulé sur un ordinateur, cran « basse », pire vue dans 12 directions et douze lieux : couché (812 × 375), 122 appels (parvis) et 170 k triangles (quai
du Corbeau) au plus ; debout (375 × 812), 107 appels et 164 k (place du Château). 29 à 31 images par seconde (plafond : 30). Visé : 180 et 180 k. Il reste 80 k triangles avant la limite (250 k) et, sous
les 5 Mo par quartier, 0,19 Mo dans `q1` et 0,7 Mo dans `q2`, pour les monuments et la vie des rues (#888 à #891). Essai sur un vrai téléphone à faire.

- **Tests** : `tests/strasbourg.test.js` (eau, chutes, murs invisibles, trajets, départs, données de 1880, toits, pont-levis, bains, monuments, roue). Manifeste **0.184.0**. Librairie et socle : rien.

### Strasbourg, la ville de 1880 (#886)

Les règles et leurs sources sont dans `outils/ign/strasbourg/1880.json` ; les modèles, dans `outils/blender/immeubles_combles.py` et `pont_levis.py`, utilisables par toute ville.

- **Retirés** : les églises de 1882 et de 1905, les constructions récentes des îles, les abris et édicules d'aujourd'hui. **Ramenés à une hauteur de 1880** : les immeubles plus récents (`remplacer`).
- **Ajoutés**, en volume simple : la maison de la Craie face à l'écluse (modèle : § suivant) et l'îlot bâti près du pont Saint-Martin.
- **Toits** : tuiles plates, très raides, avec des rangs de lucarnes. **Façades** : une sur deux à bois visibles, étages en saillie ; les autres enduites, à volets. Une seule texture pour les deux. Le
  détail n'est dessiné que **côté rue** ; à plus de 90 m de la limite de la ville, les maisons sont de simples rectangles.
- **Pont du Faisan** : pont-levis de bois, baissé, on le traverse. **Pont du Corbeau** : une seule arche très plate, garde-corps à jour. Pont Saint-Thomas en fer, les
  autres en pierre. Tous restent `provisoire` : tracé des plans de 1880 et 1881, dessin plausible.
- **Deux bains de bois** flottent sur l'eau, sans inscription. Leur place et leur dessin sont plausibles.
- **Plausible, sans source précise** : hauteurs exactes, part de façades à bois, couleurs. **Encore d'aujourd'hui** : les rues percées après 1880 et les immeubles qui les bordent.
- **Place** : `banc-du-cuir-epais` est passé rue du Fossé-des-Tanneurs (son ancien point tombait contre la maison de la Craie).

### Strasbourg, les monuments du niveau 1 (#887)

Huit entrées `monuments` de `1880.json`, avec leurs sources ; six scripts de `outils/blender/monuments/`, sans nom de ville, utilisables ailleurs.

| Monument | Script | Ce qui est sourcé | Ce qui est plausible |
|---|---|---|---|
| Quatre tours et leur corps de garde | `tours_de_brique.py` | plan et hauteurs (IGN, LiDAR), brique, ponts sans toit | ouvertures, chaînes d'angle, corps de garde |
| Grande écluse, au loin | `barrage_a_arches.py` | place, façade maçonnée et dessus de terre (1865) | treize arches, fenêtres, herbe |
| Maison des tanneurs, maison de la Craie | `maison_de_tanneurs.py` | galeries et greniers ouverts (1871), pignon et galerie à trois arcs | faces sans image, hauteurs de la Craie, encore debout en mai |
| Moulins Spitz, Düntz et Zorn | `moulins_a_eau.py` | enduit, étages, toits brisés (1865, 1897, 1899), arche sous la tour | côtés sans image, hauteur et arches du Zorn |
| Sas | `ecluse_a_sas.py` | place (plans de 1880 et 1881), têtes de pierre (1899) | portes, passerelles |

- **La roue** : dans l'arche du moulin Düntz, au ras de l'eau, jamais contre la façade. **Plausible** : aucune image ne la montre. Pour l'enlever, retirer `vie.roues` de `plan.json` ; l'arche reste.
- **Le trajet du niveau 1** n'a pas changé : Florent, la corde et les points à regarder sont restés à leur place. La roue se voit depuis le quai de l'écluse.
- **Sans enseigne, plaque, affiche ni drapeau.**
