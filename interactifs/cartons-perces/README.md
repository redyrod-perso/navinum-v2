# La tour du sonneur (#644)

Mini-jeu solo d'une à deux minutes : grimper une tour carrée qui pivote, avant la nuit, pour sonner la cloche. Un étage, une époque : le chantier
vers 1440, puis la fabrique de plombs.

Le jeu et sa page Navinum sont dans [`interactifs/mini-jeux`](../mini-jeux/README.md). Ici : `src/main.js`, le manifeste.

```bash
npm ci && npm test && npm run build   # build commité ; à refaire aussi quand interactifs/mini-jeux change
node outils/images.mjs                # logo, fiche et scène du portail, dessinés par le jeu
```

- **Commandes** : trois boutons à l'écran (téléphone, tablette, borne) ; au clavier, flèches pour marcher, flèche du haut ou espace pour sauter. Devant
  une porte, sauter pour entrer. Échap met en pause et reprend. Son coupé au départ.
- **Réglages** : étages (décor, nom, message, pigeons, gouttes, planches qui cèdent), jour par étage, consigne, fin, anecdote.
- **XP** : 50 à la réussite (valeur provisoire, réglable dans Admin › Interactifs › 🏆), une fois par jour (`parJour`), sans classement ni
  médaille. Événement `cloche.sonnee`, déclaré comme découverte (`x-navinum.decouvertes`, champ `tour`).
- **Fin de partie** (#855) : `cloche.sonnee`, ou `partie.terminee` si elle est perdue ; le portail montre alors le jeu « Exploré ».
- **Essais** : `?debug` expose `window.miniJeu` (`etat`, `scene.partie`, `scene.camera`).
- **Licence** : dessins et sons faits en code pour Navinum, aucune ressource tierce.
- **Tests** : `interactifs/mini-jeux/tests/tour-du-sonneur.test.js`, `tests/Functional/JeuTourDuSonneurTest.php`. Jeu de données : `mini-jeux`.
- **Dans une mission** : pas encore (#852).
