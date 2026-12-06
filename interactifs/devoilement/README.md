# Dévoilement (#177)

Jeu à plusieurs de capture de zones (1.9.0, #333, #334), en JavaScript sans framework + Vite, créé à partir du modèle
(`bin/nouvel-interactif`). Chaque mineur trace des lignes dans le voile ; chaque zone fermée sans rôdeur dévoile un
morceau de l'image du niveau et compte pour sa surface. Toucher le tracé d'un autre y allume une mèche. La plus grande
surface gagne la manche ; jamais seul : le second mineur est un bot (#334), animé par la page.
Il ne parle à Navinum **que par `@navinum/api`** (servie par Navinum, comme le thème et `/config.js`).

```bash
npm ci && npm test && npm run build   # tests de la logique, puis build dans public/interactifs/<id>/ (à committer)
npm run dev                           # Vite ; /build, /theme et /config.js relayés vers le Navinum local
npm run tournoi                       # bot (#334) : centaines de manches simulées, statistiques par niveau
```

- `public/navinum.json` : manifeste (8 niveaux par défaut, configuration dont `niveauBot`, déclaration du bot
  `x-navinum.bot`, événements, règles et médailles). XP de
  fin de manche pour tous ; médailles de manche réservées au premier (`rang == 1`, ex aequo compris).
- Couleurs des joueurs : palette `theme`, celles du thème Navinum (`--nv-joueur-1` à `6`, `api.theme.variables()`) ;
  palettes `parchemin` et `nuit`, les leurs (`COULEURS_JOUEURS` de `palette.js`, avec les couleurs de secours de
  `theme`). Éloignées des autres rôles de chaque palette (`ecartCouleurs`, ΔE, vérifié par `tests/palette.test.js`,
  qui lit aussi `public/theme/navinum.css`, variantes nuit et sable).
- Repères des joueurs (1.7.1) : sur le plateau, chaque mineur a une ellipse de sa couleur, une étiquette à son
  initiale (ronde pour un humain, carrée pour un bot), son tracé à sa couleur ; chaque zone capturée garde une teinte
  de 30 % de la couleur de son propriétaire. Panneau : une carte par joueur (initiale, nom, « bot », % dévoilé, vies ;
  la vôtre soulignée), jauge commune empilée par couleur. Fin de manche : classement (rang, % dévoilé, vies perdues,
  points, total cumulé), puis « Voir le cartel ». Fin de partie : classement au total des scores.
- `public/images/` : les huit monuments par défaut (photos libres de Wikimedia Commons, crédits dans chaque niveau
  et dans `data/jeux/devoilement/jeu.yaml`), recadrées en 1600 × 1000.
- `src/logique/` : grille (propriétaire de chaque case), capture par diffusion, mineurs (départs, contacts, mèches,
  élimination, classement), ennemis, objets, score. **Sans DOM**, testée par `npm test`
  (`tests/logique.test.js`, grilles réduites ; `tests/palette.test.js` pour la palette ; `tests/joueurs.test.js` pour
  les initiales, sans doublon, et les parts de la jauge).
- `src/logique/bot.js` (#334) : cerveau du bot, branché sur le moteur comme un joueur de plus (`decider()` rend la
  direction tenue à chaque pas). Boucle à l'abri → cible → tracé → retour : rectangles candidats notés par la capture
  simulée (vrai `fermerTrace` sur une copie de la grille) contre le danger (rôdeurs, gardiens à la fermeture,
  traqueur, autres mineurs). Trois niveaux = mêmes règles, réglages différents (`NIVEAUX_BOT`), dont l'attaque des
  tracés adverses (facile jamais, moyen au passage, difficile aussi de loin). Il ne lit que ce qu'un joueur voit et a
  son propre hasard à graine. Choix de la cible étalé sur plusieurs images (`chercherPlan`, `CALCULS_PAR_SECONDE`).
  Dans le jeu (`src/main.js`) : nom tiré de `x-navinum.bot.noms` du manifeste, niveau réglé dans l'admin
  (`niveauBot`, facile par défaut) ; la boucle découpe les images longues en pas de 1/60 s. Tests :
  `tests/bot.test.js` (manches simulées, en parallèle).
- `outils/simulation.js` (`jouerPartie` : manche simulée sans écran entre bots et mineurs immobiles ; `jouerManche` ;
  `jouerEnParallele`), `outils/tournoi.js` (`npm run tournoi -- --parties 100 --bots difficile --niveaux 1,8`,
  `--duels` pour les niveaux face à face, réparti sur les cœurs),
  `outils/essai-bot.html` (essai local à l'œil, avec `npm run dev` :
  `/outils/essai-bot.html?bot=moyen&niveau=3&graine=1&vitesse=2`, ou `?bots=difficile,facile` face à face, hors du build).
- `src/affichage/` : canvas (plateau), palette d'ambiance du plateau (`palette.js`, réglage `palette` : `theme`,
  `parchemin`, `nuit`), commandes (clavier, flèches tactiles), sons synthétisés (Web Audio).
- `public/graphismes/` : le mineur (5 poses) et la matière du voile, dessinés par `outils/generer-graphismes.py`
  (`python3 outils/generer-graphismes.py`, Pillow, reproductible) ; licence CC0, voir `LICENCE-GRAPHISMES.md`.
- `src/main.js` : écrans et liaison avec Navinum (configuration, joueur, mémoire du joueur, événements).

Détails : `docs/projet/interactifs.md` (section « Dévoilement »).
