# Rouages (#892)

Mini-jeu solo d'une à deux minutes : poser les roues à dents qui manquent, pour que le mouvement aille du moteur jusqu'au coq, dans le bon sens. Trois
mécanismes, de plus en plus grands. On ne perd jamais, et il n'y a pas de chronomètre.

Le jeu et sa page Navinum sont dans [`interactifs/mini-jeux`](../mini-jeux/README.md). Ici : `src/main.js`, le manifeste.

```bash
npm ci && npm test && npm run build   # build commité ; à refaire aussi quand interactifs/mini-jeux change
node outils/images.mjs                # logo, fiche et scène du portail, dessinés par le jeu
```

- **Commandes** : toucher une roue puis un axe (ou l'axe puis la roue) ; toucher une roue posée la fait revenir en bas ; faire glisser marche aussi. « En marche »
  lance le mouvement. Au clavier : Tab ou flèches, Entrée pour prendre, poser et reprendre, Espace pour démarrer. Échap met en pause. Son coupé au départ, jamais nécessaire.
- **« Passer »** : proposé en haut après deux départs ratés. Il finit la partie sans la réussir et fait ce que ferait le bouton de fin (retour, joueur suivant).
- **Réglages** : ce qui s'anime à l'arrivée (coq ou cloche), nombre de mécanismes, leurs noms, couleurs des trois tailles, textes.
- **XP** : 50 à la réussite (valeur provisoire, réglable dans Admin › Interactifs › 🏆), une fois par jour (`parJour`), sans classement ni
  médaille. Événement `mecanisme.repare`, déclaré comme découverte (`x-navinum.decouvertes`, champ `mecanique`).
- **Fin de partie** (#855) : `mecanisme.repare`, ou `partie.terminee` après « Passer » ; le portail montre alors le jeu « Exploré ».
- **Essais** : `?debug` expose `window.miniJeu` (`etat`, `scene.partie`, `scene.plan`).
- **Licence** : dessins et sons faits en code pour Navinum, aucune ressource tierce.
- **Tests** : `interactifs/mini-jeux/tests/rouages.test.js`, `tests/Functional/JeuRouagesTest.php`. Jeu de données : `mini-jeux`.
- **Dans une mission** : WorldTrip sait l'ouvrir (`jeu: rouages`) ; aucune étape ne l'emploie encore.
