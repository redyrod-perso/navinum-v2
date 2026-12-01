# Les Archives oubliées (#254)

Escape game coopératif en vue isométrique, avec **Phaser 3** (licence MIT). Spécifications : ticket #254.
**Phase 1 (#260)** : une salle jouable en solo (rendu, profondeur, collisions, caméra, trois objets à examiner).

```bash
npm ci && npm test && npm run build      # build commité dans public/interactifs/<identifiant>/
npm run dev                              # Vite ; /build, /theme et /config.js relayés vers le Navinum local
python3 outils/generer-graphismes.py     # redessine public/graphismes/ (CC0, voir LICENCE-GRAPHISMES.md)
python3 outils/generer-carte.py          # recrée la carte Tiled de départ (à ne plus lancer une fois retouchée dans Tiled)
```

Ajouter `?fps` à l'adresse affiche les images par seconde dans le coin de la salle.

## Organisation

- `src/monde/` : la logique du monde, **sans DOM ni Phaser**, testée par `npm test` (`tests/monde.test.js`) :
  - `projection.js` : monde (grille Tiled, unités de tuile) ↔ écran (losange 64 × 32) ; direction demandée à
    l'écran → direction du monde ; orientation du personnage ;
  - `carte.js` : lecture de la carte Tiled (calques `sol`, `murs`, `obstacles`, `collisions`, objets) ;
  - `collisions.js` : le personnage est un disque au sol, glisse le long des murs, ne les traverse jamais ;
  - `profondeur.js` : tri de profondeur par x + y du monde (pieds du personnage, centre des tuiles) ;
  - `commandes.js` : clavier (flèches, ZQSD, WASD) et joystick virtuel ;
  - `interactions.js` : objet à portée, fiches de la configuration, objets examinés ;
  - `camera.js` : bornes de la salle et zoom selon la vue.
- `src/scenes/` : Phaser (chargé à l'entrée dans la salle). `salle.js` dessine et ne décide de rien.
- `src/interface/commandes.js` : écoute du clavier et du joystick (aucune entrée Phaser : Espace et Entrée restent
  aux boutons de la page).
- `src/main.js` : écrans HTML (accueil, panneau d'examen en `<dialog>`, indications) et lien avec Navinum.
- `public/cartes/salle-archives.json` : carte **Tiled** (isométrique, s'ouvre dans Tiled) ;
  `public/graphismes/` : tuiles et personnage (CC0).

## Projection

Le monde est la grille de la carte : la tuile (tx, ty) couvre [tx, tx + 1] × [ty, ty + 1]. Positions, vitesses,
collisions et portée des objets se calculent **dans le monde** ; l'écran ne sert qu'à dessiner :

    écran.x = (x − y) × 32        écran.y = (x + y) × 16

Une image de décor se pose par la pointe basse de son losange (`versEcran(tx + 1, ty + 1)`, origine (0,5 ; 1)), le
personnage par ses pieds. Profondeur : x + y. Le calque `sol` est dessiné par Phaser, placé en x = −32 (Phaser repère
une tuile par le coin de son rectangle, pas par la pointe du losange).

## Carte Tiled

Orientation isométrique, tuiles 64 × 32. Trois tilesets : `sol` (64 × 32), `blocs` (tuiles hautes 64 × 128 : murs,
meubles, objets), `collision` (pour peindre le calque `collisions`, non chargé par le jeu). Objets (calque `objets`) :
un point de type `depart`, et un point par objet interactif avec les propriétés `id` (relie la fiche de la
configuration) et `image` (illustration par défaut). Un objet interactif bloque sa tuile : la peindre aussi dans
`collisions`.

## Choix de la phase 1

- **Pas de pause** : le jeu final se joue en direct à plusieurs (décision du porteur, q31). Aucune action n'est
  déclarée au bandeau ; l'option générique « pas de pause » de #253 n'existe pas encore et n'est pas nécessaire ici.
- **Pas de son** (`audio: { noAudio: true }`).
- Fiches des objets dans la configuration (`objets`) ; la mission complète viendra en phase 3–4.
