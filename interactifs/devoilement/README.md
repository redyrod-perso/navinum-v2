# Dévoilement (#177)

Jeu à plusieurs de capture de zones (1.11.2, #333, #334, #335, #394), en JavaScript sans framework + Vite, créé à partir du modèle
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
  de 30 % de la couleur de son propriétaire. Panneau : une carte par joueur (initiale, nom, « robot », % dévoilé, vies ;
  celle du joueur soulignée), jauge commune empilée par couleur. Fin de manche : classement (rang, % dévoilé, vies perdues,
  points, total cumulé), puis « Voir le cartel » (aucune réponse sélectionnée à l'ouverture ; verdict
  dans un léger halo, 1.17.3). Fin de partie : classement au total des scores ; jouée
  seul en ligne (finie ou abandonnée), panneau « Rejouer avec d'autres » de la librairie (1.16.0, #503).
- `public/images/` : les huit monuments par défaut (photos libres de Wikimedia Commons, crédits dans chaque niveau
  et dans `data/jeux/devoilement/jeu.yaml`), recadrées en 1600 × 1000. Les images d'un autre
  thème viennent de la médiathèque, par la configuration de l'étape : celles de la passion « Cuisine » sont dans le jeu de
  données `passion-cuisine` (1.17.2, #631).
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
- **Réseau** (#335 ; 1.10.0, puis 1.11.0 ; 1.11.1 : instantané compact, #394) : `src/logique/reseau.js`, logique pure testée par `tests/reseau.test.js`
  (deux moteurs jouent la même manche comme deux appareils : même chemin, même tracé fermé, mêmes surfaces) et
  `tests/annonces.test.js` (plusieurs appareils simulés échangent les vrais signaux : capture, contact, totaux, départ,
  instantané). Côté page : `src/partie/reseau.js` (signaux, hôte, manches, annonces) et `src/ecrans/salle.js`
  (entrée en partie) ; `src/contexte.js` (état commun) et `src/affichage/dom.js` (rendu).
  - **Entrée en partie commune (1.12.0, #426)** : créer, rejoindre par le code à 4 caractères ou le lien partagé, salle
    d'attente et lancement sont les écrans de la librairie (`api.multijoueur.entree`) ; le jeu règle le niveau de départ
    (celui à reprendre) et « Jouer seul » (partie lancée aussitôt, un mineur bot ajouté par le serveur). Places dans le
    manifeste : `x-navinum.joueurs` `{ min: 1, max: 6, seul: true }`, `joueursMax` de l'étape les réduit. La salle
    d'attente ne montre plus les places de départ ni le bot (attribués au lancement).
    **1.12.1** : quand un niveau est à reprendre, sous le choix, le niveau de départ et un bouton discret
    « Recommencer au niveau 1 » (ou « Reprendre au niveau N ») valable pour « Créer une partie » comme « Jouer seul »
    (`niveauDeDepart`, `src/logique/niveaux.js`, testé).
  - Journal temps réel (1.11.2, #425) : repères `manche.annoncee` / `manche.annonce-echec` (hôte), `manche.annonce-recue`,
    `manche.fin-recue`, `manche.attente`, `manche.depart` (`retard` en ms) par `api.tempsReel.journal.noter()`, pour
    savoir avec `app:temps-reel:chronologie` qui a reçu l'annonce de la manche suivante, et quand.
  - **Attente garantie des annonces (1.15.0, #428)** : le départ de la manche suivante et la fin annoncée par l'hôte
    sont attendus par `partie.attendre()` (librairie 0.64.0) : tant qu'ils manquent (téléphone en veille, flux muet),
    l'état partagé est relu (2 s, 4 s, puis 8 s) ; un joueur ne reste plus « En attente de l'hôte… ». Repères du
    journal `attente.*` (`manche-<n>`, `fin-<n>`, n à partir de 0) ; `attendreAnnonce` dans `src/logique/reseau.js`
    (testé). Le départ de la partie (salle d'attente) est attendu par les écrans communs (librairie 0.65.0).
  - **Hôte en veille (1.15.1, #441)** : l'hôte qui met son téléphone en veille cède sa place tout de suite
    (`partie.arbitre()`, librairie 0.66.0) : le suivant simule les ennemis et annonce la manche suivante. Revenu, il ne
    redevient hôte qu'après avoir relu l'état, et l'annonce de fin passe par `ecrireFinDeManche()` (une fin déjà
    annoncée n'est jamais réécrite). Redevenu hôte, il applique encore 2 s l'état des ennemis de son remplaçant
    (rejoué par le hub à la reconnexion) au lieu de repartir de son état d'avant la veille. Absent de la présence plus
    de 5 s, son mineur disparaît et reprend au bord à son retour (comme un téléphone éteint). `estHote()`,
    `ecrireFinDeManche()` et `ennemisRecus()` dans `src/logique/reseau.js` (testés).
  - Salle d'attente `api.multijoueur` : créer une partie (groupe privé, au niveau à reprendre ou au premier : option
    `niveau` de la partie), la rejoindre par son code ou le lien d'invitation (« Inviter un proche dans le groupe » :
    feuille de partage, sinon copie) ; joueurs présents avec couleur, initiale et place de départ ; seul, le bot et son
    niveau ; l'hôte « Commence ». `joueursMax` du placement (1 à 6, 6 par défaut), imposé par le serveur.
  - **Positions** : chaque appareil fait avancer son mineur ; un signal `mineur` (`{ m: manche, n, p: [[x, y], …] }`)
    porte les coins du chemin (changements de direction) et la position, au plus un par intervalle des signaux (250 ms),
    rien à l'arrêt. Réseau lent (1.16.4, #609) : tant que le serveur n'a pas répondu au signal précédent, les coins
    s'accumulent et partent ensuite, 16 par signal au plus : ni virage ni capture perdus. Une vie perdue est un point « saut » `[x, y, 1, vies]` (tracé effacé chez les autres). Les autres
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
    ses derniers chemins. Sur l'attente de la manche suivante, **« Commencer maintenant »** (1.15.3, #541) : réservé à
    l'hôte de la partie (leader), il avance ce départ commun à dans 3 s (décompte du plateau gardé, `avancerManche`,
    jamais reculé) et tous partent avec lui ; seul, la manche part dès son chargement. Pause : seul son mineur s'arrête, la manche continue pour les autres.
  - **Chacun juge de son mineur** (1.11.0) : un contact vu ici sur un mineur distant devient une demande `t`
    ([rang, début du tracé]) ; l'appareil touché la vérifie, allume la mèche et l'annonce (`c` : [par, position × 10]) ;
    les autres la font avancer à la même vitesse ; lui seul décide de la vie perdue. Une capture est annoncée avec les
    rôdeurs vus par celui qui capture (`k` : [x, y, rôdeurs]) : la zone gagnée est la même partout, même si les
    rôdeurs ne sont pas vus au même endroit. Chaque signal porte les totaux du joueur (`s` : surface, score, points
    de la manche), qui font foi en fin de manche (le plus récent l'emporte ; le classement attend le dernier signal de
    chacun, `f`, 3,5 s au plus).
  - **Départs** : joueur parti (page quittée, ou absent de la présence plus de 5 s) : son mineur disparaît, sa surface
    reste, aucun bot n'est ajouté, la manche continue même avec un seul joueur.
  - **Reconnexion** : page rechargée en pleine manche, le joueur demande la grille (`q`) ; le premier joueur présent
    l'écrit dans l'état partagé (`instantane` : grille, totaux, vies, ennemis) ; son mineur reste immobile jusque-là
    (4 s au plus) et reprend au bord. La grille est codée de la façon la plus courte (#394) : en plages `g` (grandes
    zones : 2 à 6 Ko) ou sur 3 bits par case en base64 `b` (taille fixe : 8 000 caractères pour 160 × 100). Au pire
    cas (damier sur toute la grille, 6 joueurs, 8 rôdeurs, 6 gardiens, 8 objets), l'instantané fait 8 500 caractères,
    sous la limite du jeu (`TAILLE_INSTANTANE_MAX`, 12 000 ; l'état partagé en accepte 16 384 octets), testé par
    `tests/instantane.test.js`. S'il dépassait quand même, le joueur qui répond n'écrit que `{ m, t, trop: 1 }` : le
    joueur revenu voit « Reprise à la manche suivante », son mineur reste hors du jeu jusqu'à la fin de la manche (il
    ne joue jamais sur une autre grille que les autres). Ses signaux sont numérotés à partir du temps écoulé dans la
    manche : chez les autres, il saute à son premier point.
  - Manifeste : `x-navinum.signaux.intervalle` = 250 ms (4 signaux par seconde et par joueur).
  - Mode borne : un joueur et son bot sur la borne. Joueur en place sur l'écran du musée (`api.auth.joueurDeBorne()`, #5) : pas de nom à
    donner, « Terminer » à la fin ; s'il part en pleine manche, son niveau est enregistré (`api.poste.surFermeture`).
    À plusieurs, un joueur éliminé qui a joué la manche peut en regarder la fin sans « Toujours là ? » (1.17.2, #638,
    `src/logique/activite.js`).
- `src/main.js` : écrans et liaison avec Navinum (configuration, joueur, mémoire du joueur, événements).

Détails : `docs/projet/interactifs.md` (section « Dévoilement »).
