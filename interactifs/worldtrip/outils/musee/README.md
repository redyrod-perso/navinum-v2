# Essai de rendu « musée » (#672, partie 1)

Ce que Babylon.js peut donner au mieux sur une borne équipée d'un bon PC, avec **les modèles et les textures actuels** : deux tours de
drone à 360° de Bordeaux 1880, place de la Bourse et esplanade des Quinconces. Le jeu, son build, son manifeste et ses crans de qualité
ne changent pas ; aucun de ces fichiers n'y est importé.

- `page.js` : page d'essai. Elle crée le monde du jeu (`src/scene/monde.js`) et y met sa caméra ; « Actuel » (cran « haute ») et
  « Musée » ont chacun leur monde, un seul est calculé à la fois.
- `rendu-musee.js` : le rendu de l'essai et la liste de ses effets (panneau « Effets »).
- `vues.js` : centre, cercle et images de chaque vue, lumière « Matin rasant » (`tests/musee.test.js` : ni saut, ni bâtiment traversé).
- `bilan.html` : bilan affiché en tête de la page d'accueil.

## Refaire le dossier à juger

Tout est écrit dans `var/worldtrip-musee/` (hors Git). Il faut `ressources/` (Bordeaux), Chrome, `ffmpeg` et Playwright
(`tests/parties/node_modules`). Un seul rendu à la fois. Depuis `interactifs/worldtrip` :

```sh
npx vite --config outils/musee/vite.config.mjs &           # page servie sur le port 8013, à arrêter à la fin
node outils/musee/rendre.mjs images                        # 40 s
outils/musee/videos.sh                                     # six vidéos : actuel, musee, rasant
outils/musee/mesures.sh                                    # vérifier la carte graphique citée à chaque ligne
outils/musee/publier.sh                                    # page construite, ressources, index.html
```

Puis `var/worldtrip-musee/ouvrir.sh` : serveur local (Python) et page d'accueil. Images et vidéos sont calculées en 3840 × 2160, puis
réduites en 1080p ; la page en direct est en 1080p.
