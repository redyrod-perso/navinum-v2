# WorldTrip (#373)

Voyages éducatifs en 3D pour les 12-18 ans : le joueur explore une destination dans le navigateur, sur ordinateur et
sur téléphone. **Lot 1** : une seule destination, « Le marché » (place méditerranéenne d'environ 30 × 30 m au bord de
la mer), pour mesurer poids, chargement et images par seconde avant la suite (multijoueur, bot, missions, enseignants :
tickets ultérieurs).

- Identifiant : `321b5d33-b5da-446b-9b93-089f113df25a` (build dans `public/interactifs/<id>/`).
- Moteur 3D : **Babylon.js 9.39.0** (`@babylonjs/core` et `@babylonjs/loaders`, versions exactes), règles du kit
  (`docs/projet/kit-developpeur.md`, « Babylon.js pour la 3D »).
- Navinum n'est joint que par la librairie `@navinum/api` (configuration, bandeau).

```bash
npm ci && npm test && npm run build                 # logique testée, puis build commité
blender -b -P outils/blender/marche.py              # modèle du marché     → public/modeles/marche.glb
blender -b -P outils/blender/personnage.py          # personnage et animations → public/modeles/personnage.glb
```

## Lot 1, partie 1/2 (cette version)

- **Scène** : place dallée, façades blanchies à la chaux (fenêtres, volets, portes, toits de tuiles, bougainvillier),
  arcade au nord, fontaine au centre, quatre étals sous des parasols rayés (poissons, citrons, olives, épices), caisses
  et jarres, quai et mer au sud, voiliers au large. Style low poly coloré, matières unies, **aucune ombre calculée**
  (ombres peintes : dalles plus sombres sous l'arcade, les étals, la fontaine et le personnage).
- **Personnage** low poly (1,7 m) aux animations glTF `repos`, `marche`, `course`, `interaction` ; son t-shirt prend la
  couleur `--nv-joueur-3` du thème (choix parmi les 6 couleurs du thème : partie 2).
- **Caméra à la 3e personne**, orientable librement, zoom borné (2 à 9 m), **jamais derrière un mur** : son recul est
  raccourci au premier obstacle sur la ligne de vue, puis revient en douceur.
- **Commandes** :
  - ordinateur : ZQSD/WASD ou flèches (touches physiques, `KeyboardEvent.code`), Maj pour courir, souris bouton enfoncé
    pour la caméra, molette pour le zoom ; touches rappelées en bas à droite ;
  - tactile : joystick qui apparaît sous le pouce dans la moitié gauche (poussé à fond : courir), glisser dans la moitié
    droite pour la caméra, pincer pour le zoom.
- **Collisions** : le personnage (cercle de 0,35 m) ne traverse ni façades, ni colonnes, ni étals, ni fontaine, et
  glisse le long d'un mur ; il reste sur la place (parapet au sud).
- **Qualité automatique** : « haute » sur ordinateur, « basse » sur téléphone, puis un cran de moins quand l'image
  tombe sous 30 i/s pendant 3 s (jamais de remontée). Crans : densité de rendu (2 ; 1,5 ; 1 ; 0,75 pixel par pixel
  CSS, au plus celle de l'écran), distance d'affichage (160 à 55 m, brume au-delà), effets (eau qui scintille).
  30 i/s au plus sur téléphone ; rendu suspendu quand l'onglet est caché.
- **Chargement** : titre et texte d'accueil de la destination (configuration), barre de progression (moteur 3D, puis
  octets réels des modèles), rappel des commandes, « Entrer » une fois prêt. Le moteur (3 Mo) est chargé à la demande
  (`import()`) : l'écran de chargement s'affiche aussitôt.
- **Accessibilité** (début) : tout le texte en HTML par-dessus le canvas ; canvas `role="img"` décrit ; description de
  la scène annoncée à l'entrée ; `prefers-reduced-motion` : recul de caméra sans transition, eau immobile.
- Paramètres d'essai : `?ips` (images par seconde et cran affichés), `?qualite=basse|haute` (réglage du menu en
  partie 2), `?debug` (`window.worldtrip` : état du personnage et de la caméra).

**Partie 2/2** : PNJ (Rosa) et dialogue, deux objets à examiner et ramasser, fiche, carnet de voyage (`api.memoire`),
« Autour de moi », repères des points d'intérêt, menu (qualité, caméra, mouvements réduits, aide), configuration
complète, accessibilité, mesures.

## Organisation

```text
src/logique/      sans DOM ni Babylon.js, testé (npm test) :
  marche.json     plan du marché : limites, départ, obstacles (boîtes, base ronde de la fontaine), étals, points
                  d'intérêt ; lu aussi par outils/blender/marche.py (modèle et collisions ne peuvent pas diverger)
  deplacement.js  commande → direction selon la caméra, collisions et glissement, vitesse, allure (animation)
  camera.js       orbite, zoom, recul sans traverser un mur (rayon contre boîtes), lissage
  qualite.js      crans, départ selon l'appareil, baisse après 3 s sous 30 i/s
  commandes.js    clavier, joystick, pincement, molette
src/scene/monde.js        Babylon.js : moteur, lumières, modèles, personnage, caméra, boucle de rendu, qualité
src/interface/commandes.js  écoute du clavier, de la souris et du toucher
src/ecrans/       chargement, exploration (HUD, joystick)
outils/blender/   scripts des modèles (commun.py, marche.py, personnage.py)
```

Repère : mètres, x vers l'est, y vers le haut, z vers le sud (la mer). Babylon.js travaille en repère droit
(`scene.useRightHandedSystem`), comme glTF : les coordonnées de `marche.json`, de Blender (converties par `bl()` dans
`commun.py`) et du jeu sont les mêmes. Un angle `a` désigne la direction (sin a, cos a) au sol.

## Graphismes

Modèles construits par les scripts de `outils/blender/` (Blender 5.2, en ligne de commande), sans modèle ni texture
tiers : licence dans `LICENCE-GRAPHISMES.md`. Les `.blend` éventuels restent hors du dépôt (`blender/`, ignoré par
git). `.glb` sans compression (ni Draco, ni meshopt, ni KTX2 : la CSP l'interdit).

| Fichier | Poids | Contenu |
|---|---|---|
| `public/modeles/marche.glb` | 261 288 octets (35 Ko en gzip) | 4 156 triangles, 31 matières, un seul maillage (un appel de dessin par matière) |
| `public/modeles/personnage.glb` | 58 512 octets (8 Ko en gzip) | 284 triangles, 8 matières, squelette de 8 os, 4 animations |

## Mesures (10/12, partie 1)

Serveur d'essai local (Caddyfile du dépôt), Chrome sans écran avec le processeur graphique du poste (Intel intégré) :

- build : moteur `vendor-babylon` 2 814 690 octets (653 Ko compressé), JavaScript du jeu 16 Ko, modèles 320 Ko ;
- chargement à 20 Mbit/s : écran de chargement aussitôt, « Entrer » actif en **1,6 s** ;
- ordinateur (1280 × 800) : **60 i/s** en qualité « haute » ;
- téléphone émulé (812 × 375, processeur ralenti 4 fois) : **30 i/s** (le plafond) en qualité « basse ».

Non mesuré : un vrai téléphone (à faire à la recette de la partie 2).
