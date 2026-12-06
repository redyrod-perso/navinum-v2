# Dévoilement (#177)

Jeu à plusieurs de capture de zones (1.7.2, #333), en JavaScript sans framework + Vite, créé à partir du modèle
(`bin/nouvel-interactif`). Chaque mineur trace des lignes dans le voile ; chaque zone fermée sans rôdeur dévoile un
morceau de l'image du niveau et compte pour sa surface. Toucher le tracé d'un autre y allume une mèche. La plus grande
surface gagne la manche ; jamais seul (le second mineur est un bot, #334 ; en attendant, un mineur immobile).
Il ne parle à Navinum **que par `@navinum/api`** (servie par Navinum, comme le thème et `/config.js`).

```bash
npm ci && npm test && npm run build   # tests de la logique, puis build dans public/interactifs/<id>/ (à committer)
npm run dev                           # Vite ; /build, /theme et /config.js relayés vers le Navinum local
npm run tournoi                       # bot (#334) : centaines de manches simulées, statistiques par niveau
```

- `public/navinum.json` : manifeste (8 niveaux par défaut, configuration, événements, règles et médailles). XP de
  fin de manche pour tous ; médailles de manche réservées au premier (`rang == 1`, ex aequo compris).
- Couleurs des joueurs : `COULEURS_JOUEURS` de `palette.js`, éloignées des autres rôles de chaque palette
  (`ecartCouleurs`, ΔE, vérifié par `tests/palette.test.js`).
- `public/images/` : les huit monuments par défaut (photos libres de Wikimedia Commons, crédits dans chaque niveau
  et dans `data/jeux/devoilement/jeu.yaml`), recadrées en 1600 × 1000.
- `src/logique/` : grille (propriétaire de chaque case), capture par diffusion, mineurs (départs, contacts, mèches,
  élimination, classement), ennemis, objets, score. **Sans DOM**, testée par `npm test`
  (`tests/logique.test.js`, grilles réduites ; `tests/palette.test.js` pour la palette).
- `src/logique/bot.js` (#334, prototype) : cerveau du bot, branché sur le moteur comme un joueur de plus
  (`decider()` rend la direction tenue à chaque image). Boucle à l'abri → cible → tracé → retour : rectangles
  candidats notés par la capture simulée (vrai `fermerTrace` sur une copie de la grille) contre le danger (rôdeurs,
  gardiens à la fermeture, traqueur). Trois niveaux = mêmes règles, réglages différents (`NIVEAUX_BOT`). Il ne lit que
  ce qu'un joueur voit et a son propre hasard à graine. Tests : `tests/bot.test.js` (manches simulées).
- `outils/simulation.js` (manche simulée sans écran), `outils/tournoi.js` (`npm run tournoi -- --parties 100 --bots
  difficile --niveaux 1,8`, réparti sur les cœurs), `outils/essai-bot.html` (essai local à l'œil, avec `npm run dev` :
  `/outils/essai-bot.html?bot=moyen&niveau=3&graine=1&vitesse=2`, hors du build).
- `src/affichage/` : canvas (plateau), palette d'ambiance du plateau (`palette.js`, réglage `palette` : `theme`,
  `parchemin`, `nuit`), commandes (clavier, flèches tactiles), sons synthétisés (Web Audio).
- `public/graphismes/` : le mineur (5 poses) et la matière du voile, dessinés par `outils/generer-graphismes.py`
  (`python3 outils/generer-graphismes.py`, Pillow, reproductible) ; licence CC0, voir `LICENCE-GRAPHISMES.md`.
- `src/main.js` : écrans et liaison avec Navinum (configuration, joueur, mémoire du joueur, événements).

Détails : `docs/projet/interactifs.md` (section « Dévoilement »).
