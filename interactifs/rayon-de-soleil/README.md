# Rayon de soleil (#851)

Mini-jeu solo d'environ une minute : renvoyer un rayon de soleil avec un miroir pour allumer tous les vitraux d'une chapelle. On ne casse
rien : chaque vitre touchée s'allume et colore le sol.

Le jeu et sa page Navinum sont dans [`interactifs/mini-jeux`](../mini-jeux/README.md). Ici : `src/main.js`, `src/reglages.js` (adresse de
l'image), le manifeste.

```bash
npm ci && npm test && npm run build   # build commité ; à refaire aussi quand interactifs/mini-jeux change
node outils/images.mjs                # logo, fiche et scène du portail, dessinés par le jeu
```

- **Commandes** : un doigt qui glisse n'importe où, ou les flèches (Q et D aussi) ; Échap met en pause et reprend. Son coupé au départ.
- **Réglages** : image à révéler, forme des fenêtres, nombre de rayons, vitesse, part de vitres à allumer, consigne, anecdote, titre de fin.
  Pour une autre image que des vitraux, choisir `rectangle` et réécrire les trois textes.
- **XP** : 50 à la réussite (valeur provisoire, réglable dans Admin › Interactifs › 🏆), une fois par jour (`parJour`), sans classement ni
  médaille. Événement `vitraux.allumes`, déclaré comme découverte (`x-navinum.decouvertes`).
- **Fin de partie** (#855) : `vitraux.allumes`, ou `partie.terminee` si elle est perdue ; le portail montre alors le jeu « Exploré ».
- **Essais** : `?debug` expose `window.miniJeu` (`etat`, `scene.partie`).
- **Licence** : dessins et sons faits en code pour Navinum, aucune ressource tierce.
- **Tests** : `interactifs/mini-jeux/tests/rayon-de-soleil.test.js`, `tests/Functional/JeuRayonDeSoleilTest.php`. Jeu de données : `mini-jeux`.
- **Dans une mission** : étape `mini-jeu` de WorldTrip, à Paris (`interactifs/worldtrip/README.md`).
