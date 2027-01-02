# Lever de rideau (#746)

Mini-jeu solo d'environ une minute : rattraper les costumes qui tombent des cintres, éviter les sacs de sable. Au final, le rideau
s'ouvre sur ce qui a été sauvé ; un artiste à qui il manque des objets entre avec un accessoire ridicule.

Le jeu et sa page Navinum (joueur, en-tête, écran du musée, borne, XP) sont dans [`interactifs/mini-jeux`](../mini-jeux/README.md). Ici :
`src/main.js`, `src/reglages.js` (adresses des images), le manifeste.

```bash
npm ci && npm test && npm run build   # build commité ; à refaire aussi quand interactifs/mini-jeux change
node outils/images.mjs                # logo, fiche et scène du portail, dessinés par le jeu
```

- **Commandes** : un doigt qui glisse n'importe où, ou les flèches (Q et D aussi) ; Échap met en pause et reprend. Son coupé au départ.
- **Réglages** : durée, vitesse, objets par artiste, artistes à habiller pour réussir, artistes (personnage, objet, image, message),
  pièges et leur fréquence, toile peinte, consigne, anecdote. Une durée trop courte réduit d'elle-même les objets attendus.
- **XP** : 50 à la réussite (valeur provisoire, réglable dans Admin › Interactifs › 🏆), une fois par jour (`parJour`), sans classement ni
  médaille. Événement `spectacle.reussi`, déclaré comme découverte (`x-navinum.decouvertes`) ; la réussite est constatée par le
  navigateur, donc aucune valeur du jeu (score, temps) n'entre dans le calcul.
- **Fin de partie** (#855) : `spectacle.reussi`, ou `partie.terminee` si elle est perdue ; le portail montre alors le jeu « Exploré ».
- **Essais** : `?debug` expose `window.miniJeu` (`etat`, `scene.partie`).
- **Licence** : dessins et sons faits en code pour Navinum, aucune ressource tierce.
- **Tests** : règles dans `interactifs/mini-jeux/tests`, scénario PHP `tests/Functional/JeuLeverDeRideauTest.php`. Jeu de données :
  `mini-jeux`.
