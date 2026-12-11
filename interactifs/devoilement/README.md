# Dévoilement (#177)

Jeu à plusieurs de capture de zones (1.10.0, #333, #334, #335), en JavaScript sans framework + Vite, créé à partir du modèle
(`bin/nouvel-interactif`). Chaque mineur trace des lignes dans le voile ; chaque zone fermée sans rôdeur dévoile un
morceau de l'image du niveau et compte pour sa surface. Toucher le tracé d'un autre y allume une mèche. La plus grande
surface gagne la manche ; jamais seul : le second mineur est un bot (#334), animé par la page. À plusieurs (#335),
chacun joue sur son téléphone : salle d'attente, positions par les signaux éphémères, ennemis simulés par l'hôte.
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
- **Réseau** (#335, partie 1/2 ; 1.10.0) : `src/logique/reseau.js`, logique pure testée par `tests/reseau.test.js`
  (deux moteurs jouent la même manche comme deux appareils : même chemin, même tracé fermé, mêmes surfaces).
  - Salle d'attente `api.multijoueur` : créer une partie (groupe privé, au niveau à reprendre ou au premier : option
    `niveau` de la partie), la rejoindre par son code ou le lien d'invitation (« Inviter un proche dans le groupe » :
    feuille de partage, sinon copie) ; joueurs présents avec couleur, initiale et place de départ ; seul, le bot et son
    niveau ; l'hôte « Commence ». `joueursMax` du placement (1 à 6, 6 par défaut), imposé par le serveur.
  - **Positions** : chaque appareil fait avancer son mineur ; un signal `mineur` (`{ m: manche, n, p: [[x, y], …] }`)
    porte les coins du chemin (changements de direction) et la position, au plus un par intervalle des signaux (250 ms),
    rien à l'arrêt. Une vie perdue est un point « saut » `[x, y, 1, vies]` (tracé effacé chez les autres). Les autres
    appareils font suivre ce chemin au mineur distant par le moteur (`distant` : ni ennemi, ni mèche, ni vie perdue
    calculés chez eux), à sa vitesse, jusqu'à 2 fois plus vite s'il a du retard : ses tracés et ses captures se refont
    sur les mêmes cases.
  - **Ennemis** : l'hôte (premier joueur présent, `partie.arbitre()`) les simule et ajoute leur état (`e` : rôdeurs,
    gardiens, objets, gel ; < 300 octets) à son signal deux fois par seconde. Ailleurs, ils avancent sans hasard entre
    deux états (`etat.suivi` du moteur), sans faire apparaître d'objet. Si l'hôte part, le suivant reprend à partir du
    dernier état reçu ; si deux appareils se croient hôtes (présence incomplète), celui de rang supérieur cède.
  - **Manches** à l'heure du serveur (`api.horloge`) : même graine partout (`graineCommune`), départ 3 s après le
    démarrage, temps restant calculé depuis ce départ ; l'hôte annonce la fin et le départ de la suivante (50 s plus
    tard : classement, cartel et quiz) dans l'état partagé (`{ manches, fins }`) ; les autres finissent une fois joués
    ses derniers chemins. Pause : seul son mineur s'arrête, la manche continue pour les autres.
  - Mode borne : un joueur et son bot sur la borne, comme avant.
  - Partie 2/2 (à venir) : contacts et captures annoncés, départs, reconnexion.
- `src/main.js` : écrans et liaison avec Navinum (configuration, joueur, mémoire du joueur, événements).

Détails : `docs/projet/interactifs.md` (section « Dévoilement »).
