# Cartons percés (#867)

Mini-jeu solo d'une minute : percer les cartons d'un métier à tisser, ligne après ligne, pour qu'un lion en soie apparaisse.

Le jeu et sa page Navinum sont dans [`interactifs/mini-jeux`](../mini-jeux/README.md). Ici : `src/main.js`, le manifeste.

```bash
npm ci && npm test && npm run build   # build commité ; à refaire aussi quand interactifs/mini-jeux change
node outils/images.mjs                # logo, fiche et scène du portail, dessinés par le jeu
```

- **Commandes** : toucher une case la perce, la toucher encore la rebouche ; « Tisser » lance la navette sans attendre. Au clavier : 1 à 5, ou flèches et
  espace ; Entrée lance la navette. Échap met en pause et reprend. Son coupé au départ, jamais nécessaire.
- **Réglages** : dessin (lignes de 0 et de 1), œil qui cligne, image de fin (un lion fin livré avec le jeu, ou une image de la médiathèque), couleurs de la soie et du fond, rythme, part de cases justes, textes.
- **XP** : 50 à la réussite (valeur provisoire, réglable dans Admin › Interactifs › 🏆), une fois par jour (`parJour`), sans classement ni
  médaille. Événement `etoffe.tissee`, déclaré comme découverte (`x-navinum.decouvertes`, champ `dessin`).
- **Fin de partie** (#855) : `etoffe.tissee`, ou `partie.terminee` si elle est perdue ; le portail montre alors le jeu « Exploré ».
- **Essais** : `?debug` expose `window.miniJeu` (`etat`, `scene.partie`, `scene.plan`).
- **Licence** : dessins et sons faits en code pour Navinum, aucune ressource tierce.
- **Tests** : `interactifs/mini-jeux/tests/cartons-perces.test.js`, `tests/Functional/JeuCartonsPercesTest.php`. Jeu de données : `mini-jeux`.
- **Dans une mission** : WorldTrip sait l'ouvrir (`jeu: cartons-perces`) ; c'est une étape du niveau 3 de Lyon (#868).
