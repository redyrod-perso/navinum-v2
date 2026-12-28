# La malle à ranger

Interactif Navinum créé à partir du modèle (`bin/nouvel-interactif`). Il ne parle à Navinum **que par
`@navinum/api`**.

```bash
npm ci          # dépendances, d'après package-lock.json (comme la CI)
npm test        # logique du jeu (src/logique, node --test)
npm run build   # → public/interactifs/<identifiant>/ (à commiter ; la CI le vérifie)
npm run dev     # Vite ; /build, /theme et /config.js relayés vers le Navinum local
```

- `public/navinum.json` : manifeste (configuration, bot, délai de retour, rythme des signaux). Monter sa
  `version` à chaque changement, sinon les nouvelles règles ne sont pas importées.
- `src/logique/` : règles du jeu en fonctions pures, testées par `npm test` ; `src/affichage/` : rendu ;
  `src/themes/<thème>/` : pack du thème ; le reste est rangé par rôle (voir « Organisation des sources »).
- Scénario PHP du jeu : `tests/Functional/PartieMalleARangerTest.php` (vrai manifeste, vrai jeu de données
  `data/jeux/rangement-voyage` : tirage, verdicts, erreurs, objets passés, fin, rien de secret publié) ; les mêmes tests
  sur chaque autre thème (`PartieMalleARangerEpicesTest`).

## Organisation des sources (#370)

Aucun fichier de plus de 400 lignes ; chaque module n'importe que ce dont il a besoin.

| Dossier ou fichier | Contenu |
|---|---|
| `src/main.js` | démarrage (configuration, joueur, entraînement ou objets du musée, plans du musée) et branchement sur Navinum (`partie.onChange`, `onPart`) |
| `src/etat.js` | **l'état de la page, à un seul endroit** (`etat`, dont `etat.vue` : les éléments de l'écran de jeu), la librairie `api` créée une fois, les packs de thème (`PACKS`) et les accesseurs : joueurs et bots, épreuve du serveur (objets trouvés, passés, fiches révélées), contexte d'une action sur l'état partagé (`ctx()`), `enJeu()` |
| `src/ecrans/` | un fichier par écran : `accueil.js` (hors ligne ; en ligne, les écrans communs d'entrée en partie), `pause.js` (annonce du premier entrepôt, pause après un entrepôt réglé), `jeu.js` (construction et mise à jour, outils, vote, verdict), `fin.js` (résultats, inventaire, événement de fin) ; `commun.js` (légende, annonce d'un entrepôt, fiches, messages) ; `rendre.js` choisit l'écran d'après l'état partagé et l'heure |
| `src/jeu/` | ce que fait la page : `partie.js` (équipe branchée, état reçu, battement de 250 ms), `arbitrage.js` (tâches de l'arbitre), `verdict.js`, `carnet.js`, `bot.js` (bots animés), `commandes.js` (actions du joueur), `positions.js` (signal `pos`), `ecrire.js` (écriture par `modifier()`) |
| `src/logique/` | les règles, en fonctions pures testées (ci-dessous) |
| `src/affichage/` | plateau, commandes (joystick commun, clavier), dessins SVG, outils DOM |
| `src/reseau/equipe.js` | l'équipe en ligne (`partie`) ou sur cet appareil (`equipeLocale`) |

## Logique du jeu (`src/logique/`, #346)

Règles de « La malle à ranger » en fonctions pures, sans DOM (de la librairie, seulement les briques d'équipe de
`briques.js`) :

| Module | Contenu |
|---|---|
| `monde.js` | grille fixe, caisses, dockers ; `agir()` : marcher, échelles, chute, marche d'une case, poussée, chute des caisses, caisse lourde (deux dockers, même sens, moins d'une seconde) |
| `entrepot.js` | `jouer()`, `juger()` (fixée, ou retour au départ), `annuler()` (ces trois-là et `recommencer()` rendent `aJuger` : caisses immobilisées dans une zone, y compris par une chute), `recommencer()` (vote accepté), `coincees()` (bloquée seule **et** entrepôt qui ne peut plus être rangé ; dans le doute, rien), temps (`restant`, `alerte`, `ecoule`, `aPasser`), suite des entrepôts, `tirerPlan()` |
| `equipe.js` | partie à plusieurs (#347) : état partagé de l'équipe et ses actions, chacune appliquée par `modifier()` à l'état relu (`pousser()`, `juger()`, `annuler()`, `proposer()` / `voter()` / `cloreVote()`, `finir()`, `etatDeDepart()`, `revenirAvantBlocage()` et `entrepotSuivant()`, #360) ; elle lève `Abandon` si ce qu'a vu le joueur ne tient plus (caisse déplacée, vote fini, autre entrepôt) ; tentatives d'une caisse lourde à l'heure du serveur, avec un écart d'horloge toléré de 250 ms (`recaler()`) |
| `epreuve.js` | lien avec l'épreuve du serveur (#348) : `lotsDuServeur()`, `aPasserAuServeur()`, `finParLeServeur()` |
| `briques.js` | briques d'équipe de la librairie (#369, `NavinumAPI.equipe`, servies avec elle et jamais embarquées) : `arbitre()` et `presentsDe()` (joueurs de `presents`, qui n'a jamais un joueur parti, #357), vote d'équipe (`voteOuvert()`, `ouvrirVote()`, `voter()`, `issueVote()`, `cloreVote()`) ; `npm test` les prend dans les sources de la librairie (`tests/navinum.js`) |
| `arbitrage.js` | décisions de l'arbitre (#370) : `tacheDeLArbitre()` (départ, passer, clore le vote, finir l'entrepôt, chercher les caisses sans verdict), `orphelins()` (caisses dans une zone sans verdict depuis `VERDICT_ORPHELIN`), `presentsDuVote()` |
| `libelles.js` | textes calculés des écrans (#370) : `duree()`, `resumeBilan()`, `nomAffiche()`, `lignesJoueurs()` (écran de fin) |
| `bot.js` | cerveau du bot (#347 partie 2, mode `navigateur`) : `decider()` rend une action par battement (un pas, une poussée, ou attendre) : aide aux caisses lourdes (tous niveaux), poussées sans risque qui rapprochent une caisse d'une zone sans l'y mettre (moyen, difficile : `pousseeSure()`, chaque affectation encore possible reste livrable), promenade près du joueur ; `conseil()` (difficile) : caisse à faire tomber d'abord. Il ne connaît aucune réponse et ne pousse jamais une caisse dans une zone |
| `jeu.js` | entraînement : `objetsEntrainement()` (caisses marquées de leur zone), `tirerLots()` (objets de chaque entrepôt, zones différentes, étiquettes mélangées), `tableDesZones()` (pour `verdictLocal`) ; `reglages()`, `scoreEntrepot()` (100 par caisse, + 50 du premier coup, + temps restant / 2 s si rangé), `jouerAvecCoequipier()` (le coéquipier sur la même case pousse les caisses lourdes avec le joueur ; en ligne, seulement les bots animés par l'appareil, option `aides`) |
| `savoir.js` | savoir (#348 partie 2) : `verdictDeja()` (réponse `deja` d'un verdict : trouvé ou passé), `pagesDuCarnet()` (ma part et les pages partagées par les autres), `indicesRevele()` (carnet du bot), `fusionnerInventaire()` / `inventaireDe()` (inventaire du joueur dans `api.memoire`) |
| `plan.js` | format des plans (11 lignes de 8 caractères), `lirePlan()`, `miroir()` |
| `solveur.js` | `resoudre()` (largeur, deux dockers supposés ; `affectation` : chaque caisse dans sa zone ; `livree` : une seule caisse poussée ; `echeance` : arrêt à l'heure donnée), `nonLivrables()` (affectations sans ordre de livraison caisse par caisse ; en cours de partie, une caisse fixée garde sa zone), `coincee()`, `replacement()`, `validerPlan()` (affectations vérifiées sur le plan, le miroir par symétrie ; accès ; `erreursDeDifficulte()`) |
| `plans.js` | les 50 plans embarqués (15 faciles, 18 moyens, 17 difficiles, #362), validés un par un par `tests/bibliotheque-<lot>.test.js` (contrôles communs dans `tests/bibliotheque.js`, huit lots joués en parallèle) ; un plan ajouté y entre seul, et a au moins 12 cases d'architecture différentes de chaque autre plan, miroir compris |
| `configuration.js` | contrôles de la configuration (entrepôts, temps, annulations), `validerPlansDuMusee()` (au chargement, un plan par image ; le solveur s'arrête à 2 s, le plan est alors écarté avec un message en console), `reglagesBruts()` (entrepôts de la configuration complétés par les valeurs du jeu, pour les contrôler) |

Le verdict d'une caisse vient du serveur (#348, voir « Savoir ») ; à l'entraînement, `verdictLocal(table, element,
etiquette)` le donne d'après la zone écrite sur la caisse.
L'heure (`maintenant`) est toujours passée en paramètre : le jeu donne celle du serveur (`api.horloge.maintenant()`).

## Affichage : partie seule, hors ligne (#346 partie 2)

- **Écrans** (`src/ecrans/`) : accueil minimal, intro d'un entrepôt (lieu, consigne, temps), **jeu** (en-tête : entrepôt
  n/N, lieu, temps restant, annulations ; légende des zones ; plateau ; outils ; joystick), **verdict** de chaque caisse
  (fiche, ou « Ce n'est pas sa place ! », dans la zone réservée sous le plateau, à côté en paysage ; elle se ferme
  seule ou par ×), **bilan** d'un entrepôt (plateau gardé, fiches, erreurs, points, « Entrepôt suivant », voir
  « Ergonomie » plus bas), **fin de partie** (score
  d'équipe, une ligne par joueur, inventaire des fiches, « Un nouvel entrepôt », « Autres jeux » ; en ligne,
  seul avec le bot : panneau « Rejouer avec d'autres » de la librairie, 0.12.0, #503).
- **Plateau** (`src/affichage/plateau.js`) : grille DOM de 8 × 11 cases ; caisses et dockers placés par `--x`, `--y`
  (glissent, sauf `prefers-reduced-motion`) ; chaque case a un nom accessible (« caisse : Thé », « zone B : Inde ») ;
  zones repérées par une **lettre** (A, B, C…) et nommées dans la légende (un nom de pays ne tient pas dans une case
  de 32 px à 11 px) ; caisse lourde : double bordure et « ×2 » ; fixée : cadenas ; coincée : contour pointillé ;
  nom d'une marchandise près de sa caisse (`montrerNom()`, case tapée : `onCase`).
- **Commandes** (`src/affichage/commandes.js`, #427) : commandes communes de Navinum (`api.commandes`) : flèches,
  ZQSD ou WASD, joystick translucide sur un écran tactile, placé par le jeu dans sa zone réservée (jamais sur le
  plateau). Un pas tout de suite, puis 5 pas par seconde tant qu'une direction est tenue ; au clavier, la dernière
  direction enfoncée l'emporte. U annule, C ouvre le carnet. Score de l'équipe façon arcade (`api.arcade`) dans
  l'en-tête du jeu, sous l'en-tête commun de Navinum (#704).
- **Bot** : il se déplace seul (voir « Le bot » plus bas) ; sur la même case que le joueur, il pousse avec lui les
  caisses lourdes, puis le joueur le rejoint s'il peut y marcher (`jouerAvecCoequipier()`).
- **Hors ligne** : sans Navinum (`configuration.charger()` rend la source `manifeste`), la configuration vient des
  valeurs par défaut du manifeste ; le joueur et son bot jouent sur l'appareil (`equipeLocale`, mêmes règles qu'en
  ligne), en **entraînement** (voir « Savoir ») ; le temps suit `api.horloge`.

## À plusieurs en ligne (#347 partie 1)

- **Équipe** (écrans communs de la librairie depuis 0.8.0, #426 : `api.multijoueur.entree`) : créer une partie (code
  à 4 caractères, « Partager » ou « Copier le lien »), la rejoindre par son code ou le lien, « Jouer seul » ; salle
  d'attente commune, l'hôte lance la partie. De 1 à 4 joueurs (`x-navinum.joueurs` `{ min: 1, max: 4, seul: true }`,
  `joueursMax` de l'étape les réduit) ; seul, le serveur ajoute un bot (`x-navinum.bot`, `partie.bots()`), animé par l'appareil du joueur.
- **État partagé** (`partie.etatPartage`, toujours par `modifier()`, moins de 4 Ko : schéma en tête de
  `src/logique/equipe.js`) : entrepôt en cours, plans et objets tirés au départ, `debut`, caisses, zones, annulations,
  historique, tentatives sur les caisses lourdes, vote, erreurs, inventaire, score, bilan du dernier entrepôt.
- **Qui écrit quoi** : l'appareil qui pousse calcule la poussée et la chute ; si la caisse a bougé entre-temps (conflit
  de version, puis relecture), il abandonne et le docker reste devant : deux poussées simultanées ne déplacent la
  caisse qu'une fois. Il demande ensuite le verdict au serveur (`src/jeu/verdict.js`, voir « Savoir ») et
  l'écrit. Caisse lourde : la première tentative entre dans `lourdes`, la seconde (autre
  docker, même sens, moins d'une seconde, heure du serveur) la pousse ; les autres joueurs voient « X attend de l'aide
  pour une caisse lourde : pousse vers la droite ».
- **Arbitre** : le joueur présent de plus petit rang (brique `arbitre()` de la librairie, #369 ; `presents` n'a
  jamais un joueur parti, même si la présence temps réel le garde quelques secondes, #357). Il écrit le départ, clôt les votes (tous les
  présents ont dit oui, le bot toujours ; refusé au premier non ; annulé après 20 s), règle la fin de l'entrepôt (rangé,
  ou temps écoulé : caisses passées au serveur, score, bilan, entrepôt suivant 30 s plus tard ou dès qu'un joueur clique
  « Entrepôt suivant ») et juge une caisse restée 3 s
  dans une zone sans verdict (appareil parti juste après sa poussée). Chacune de ses écritures vérifie l'état relu :
  deux arbitres d'un instant (changement de présence) ne font rien deux fois.
- **Dockers** : signal éphémère `pos` `{ x, y, e }` par la brique `partie.positions()` de la librairie (#369) : à
  chaque pas (200 ms au plus entre deux envois, `x-navinum.signaux`), toutes les 3 s à l'arrêt pendant un entrepôt
  en cours et dès qu'un joueur arrive ; les bots signalent avec `{ bot }`.
- **Temps commun et reprise** : `debut` dans l'état partagé (heure du serveur) ; une page rechargée revient dans la
  partie (`partie.reprendre()`, `x-navinum.retour.delai` = 300 s) au même entrepôt, au même état et au même temps
  restant ; son docker repart du départ de l'entrepôt jusqu'à son premier pas.
- **Attente garantie des annonces (0.10.0, #428)** : l'état de départ écrit par l'arbitre et, pendant la pause,
  l'ouverture avancée de l'entrepôt suivant par un coéquipier sont attendus par `partie.attendre()` de la librairie
  (`annonceAttendue()` de `logique/equipe.js`, `attendreAnnonce()` de `reseau/equipe.js`, testés) : tant qu'ils
  manquent (téléphone en veille, flux muet), l'état partagé est relu (2 s, 4 s, puis 8 s). Le départ de la partie
  (salle d'attente) est attendu par les écrans communs de la librairie.
- **Arbitre en veille (0.10.1, #441)** : l'arbitre est celui de la librairie (`partie.arbitre()`, librairie 0.66.0,
  par `arbitre()` de l'équipe et `estArbitre()` de `reseau/equipe.js`, testé) : un téléphone en veille cède tout de
  suite les tâches de l'arbitre au coéquipier suivant, et ne les reprend qu'après avoir relu l'état. Ses écritures
  passent par `modifier()`, qui relit l'état avant d'écrire : une tâche faite par le remplaçant n'est pas refaite.
- **Écrans** : avant le premier entrepôt, une annonce commune (lieu, temps, « L'ordre compte », compte à rebours,
  « Commencer ») ; entre deux entrepôts, le plateau réglé avec le bilan et « Entrepôt suivant » (#360) ; pendant un
  vote, la question remplace les outils.
- **Mise en page** : portrait (une colonne, plateau sur la place restante, `100dvh` sous l'en-tête commun ; toutes les
  autres lignes ont une hauteur fixe, #360) ; paysage (≤ 500 px de haut) : outils et zone réservée à gauche, plateau
  au centre, joystick à droite, consigne et ligne du coéquipier masquées ; les outils y sont deux par ligne (#704), et la question
  d'un vote ou d'une confirmation prend une ligne entière (deux lignes de texte au plus, #378).

## Le bot (#347 partie 2)

Seul en ligne, le serveur ajoute un bot (`partie.bots()`, niveau réglé par le champ `niveauBot` du placement, `moyen`
par défaut) ; hors ligne, `equipeLocale` en crée un au niveau `niveauBot` de la configuration. L'appareil du joueur
l'anime (`animerBots()` de `src/jeu/bot.js`, à chaque battement de 250 ms) avec le cerveau `src/logique/bot.js` :

- **Il ne connaît aucune réponse** et **ne pousse jamais une caisse dans une zone** : `decider()` écarte toute
  poussée après laquelle une caisse (poussée ou tombée) reposerait dans une zone, et la poussée est écrite avec
  `horsZone` (`pousser()` de `equipe.js` l'abandonne si l'état relu y mènerait quand même). Il ne fait donc juger
  aucune caisse : il n'entre ni dans l'inventaire ni dans le score, et le jeu n'envoie rien en son nom (ni point, ni
  XP, ni médaille, ni mémoire).
- **Tous les niveaux** : quand un joueur tente une caisse lourde, le bot va sur sa case (15 s au plus, tant que le
  joueur reste devant) ; s'il arrive dans la seconde, il pousse avec lui ; sinon il attend là, et la poussée suivante du
  joueur l'emmène (`aides`). Le reste du temps, il se promène à deux cases au plus du joueur le plus proche. Depuis
  #360, le joueur seul avec le bot joue des plans allégés, sans caisse lourde : cette aide ne sert plus qu'à un plan
  qui en garderait (état partagé d'avant #360).
- **Moyen** : en plus, toutes les 4 s au plus, il rapproche une caisse d'une zone (moins de poussées pour l'y amener
  seule) par une poussée **sans risque** : comme il ne sait pas quelle caisse va où, chaque affectation encore possible
  (caisses non fixées → zones libres) doit rester livrable (`nonLivrables()`, comme la validation des plans). Il laisse
  la dernière poussée, celle qui fait juger la caisse, au joueur. Calcul borné à 150 ms : au-delà, il s'abstient.
- **Difficile** : en plus, il propose l'ordre des chutes dans la ligne du coéquipier (« On fait tomber le thé
  d'abord ? ») : parmi les caisses qui, amenées seules dans une zone depuis la case du joueur, laissent les autres
  livrables une à une, celle qui demande le moins de poussées (`conseil()`).
- Il dit toujours oui à « Recommencer » ; il attend pendant un vote.
- « Changer de docker » (#346) a disparu : le bot se déplace seul, et le prendre en main ferait deux cerveaux pour un
  docker. Le joueur l'appelle en tentant la caisse lourde.

Tests : `tests/bot.test.js` (chemin, rythme, aide aux caisses lourdes, poussées sans risque, conseil) ; et, dans les
lots de `tests/bibliotheque-<lot>.test.js` (`tests/partie-bot.js`), sur chaque plan embarqué et son miroir, aux trois
niveaux : aucune poussée du bot dans une zone, inventaire et score vides, chaque affectation encore livrable.

## Savoir : verdict par le serveur (#348 partie 1)

Les bonnes zones sont **secrètes** : ni le build ni la configuration envoyée au navigateur ne les contiennent.

- **Configuration** (placement) : `zones` (`id`, `nom`) et `objets` (`nom`, `icone` ou `image`, `texteAlternatif` ;
  `zone`, `fiche` et `indices` **secrets**, retirés par le serveur de la configuration publique). Déclaration sur le
  champ `zone` : `verification: egalite`, `revele: [fiche, zone]`, `epreuve: { partage, indices: { equipe }, tirage:
  { lots: /caissesParEntrepot, propositions, distinct }, passer }` ; mode `cooperatif` (champ `mode`), sans durée (le
  temps est géré par entrepôt, par le jeu). `carnets` : pages secrètes, réparties entre les joueurs (voir « Carnets »).
- **Départ** : l'hôte lance `partie.demarrer('rangement', { epreuve: '/objets' })` ; le serveur tire les objets de
  chaque entrepôt (sans remise, **une zone au plus par entrepôt**) et publie par lot les bonnes zones mélangées
  (`epreuve.lots[].propositions`). L'arbitre les recopie dans l'état partagé (`lotsDuServeur()` : étiquettes posées
  dans les zones du plan ; refusés s'ils ne vont pas avec les entrepôts).
- **Verdict** : la caisse immobilisée dans une zone est jugée par `partie.verifier(zone, { element })` ; juste : la
  caisse est fixée et la fiche montrée (`revele`, publiée à toute l'équipe : le bandeau la complète si elle arrive
  après l'état partagé) ; fausse : elle retourne à son départ et l'**erreur est comptée par le serveur** (essais
  illimités). Pas de réponse (réseau) : rien n'est écrit, l'arbitre redemande 3 s plus tard. Réponse `deja` (objet
  réglé par un autre appareil) : juste s'il a été trouvé, faux s'il a été passé, d'après l'épreuve que porte la
  réponse (`verdictDeja()`, la librairie l'applique avant de rendre la main) ; sinon, l'arbitre redemandera.
- **Temps écoulé** : l'arbitre écrit la fin de l'entrepôt, puis **passe** au serveur les objets restants
  (`partie.passer`, fiches révélées) ; `aPasserAuServeur()` reprend ceux qui manquent si l'arbitre change entre-temps.
  Le bilan montre les caisses passées à part (« Passées »), avec leur zone et leur fiche, complétées à leur arrivée.
- **Fin** : le dernier verdict juste (ou le dernier objet passé) termine l'épreuve ; l'état partagé ne s'écrit plus,
  chaque appareil en déduit la même fin (`finParLeServeur()` : caisses trouvées fixées, bilan à l'heure de la fin du
  serveur). L'écran de fin ne dit jamais « perdu » (des objets passés font `perdu` côté serveur) : score, une ligne
  par joueur (caisses rangées et erreurs, valeurs du serveur ; le bot sans résultat), inventaire des fiches, caisses
  passées, inventaire du joueur (voir « Récompenses »).
- **Entraînement** : sans `objets` dans la configuration, ou hors ligne, chaque caisse porte la lettre de sa zone
  (« pour Brésil », `objetsEntrainement()`), le jeu tire les lots et juge lui-même ; aucune marchandise réelle.
- **Jeu de données** `data/jeux/rangement-voyage` : 8 zones, 15 marchandises du port de Marseille vers 1880 avec deux
  indices chacune, 8 pages du carnet du contremaître (textes à valider par le musée), exposition et parcours. Second
  thème : second parcours du même jeu, Venise vers 1490 (#362), mêmes tailles.

## Savoir : carnets, indices et récompenses (#348 partie 2)

- **Carnet** : bouton « Carnet (n) » dans les outils (touche **C**), panneau modal ; le jeu continue derrière, les
  touches de déplacement n'agissent pas tant qu'il est ouvert ; « Fermer » reste visible (pied fixé). Rien à
  l'entraînement.
- **Pages réparties** : `carnets` (secret, `repartition.absence` 30 s) ; chacun reçoit sa part (`partie.onPart`, relue
  quand un joueur part) et peut **partager** une page (`partie.partager`) : les autres la voient dans « Pages de
  l'équipe » (`etat.partages`), en direct. Seul, il reçoit toutes les pages (rien à partager).
- **Seul avec le bot** : « Demander à <bot> : <marchandise> » pour chaque caisse non rangée de l'entrepôt
  (`partie.indice(rang)`) ; indices d'équipe (`indices.equipe`), progressifs, comptés au joueur par le serveur ;
  présentés comme le « Carnet de <bot> ». Plus d'indice : le bouton s'éteint.
- **Récompenses** : à la fin, chaque appareil envoie une fois `rangement.termine` (`{ groupe, joueur }`). XP et
  médailles sont calculées par le serveur seul (`scoreSession`) : XP `trouvesEquipe × 5 + score × 10 − erreurs × 2`
  (au moins 0), plus `lotsTrouves × 20` ; médailles « Premier entrepôt » (`lotsTrouves >= 1`) et « Du premier coup »
  (`lotsSansErreur >= 1`). À plusieurs : 20 XP « En équipe » et la médaille du même nom, commune aux jeux (#502). Le bot n'a pas de visiteur : il n'est jamais crédité. Le score affiché (100 par caisse,
  +50 du premier coup, bonus de temps) reste un affichage du jeu.
- **Inventaire du joueur** : `api.memoire` garde `{ inventaire: [noms] }` (marchandises déjà rangées, toutes parties
  confondues ; 60 noms et 3,5 Ko au plus, les plus anciens oubliés ; jamais leur zone ni leur fiche) ; l'écran de fin dit combien de marchandises de la
  configuration ont déjà été rangées.

## Ergonomie (#360)

- **Zone réservée** sous le plateau (à côté en paysage), de hauteur fixe (`--en-infos`) : message, blocage, ligne du
  coéquipier, et la fiche par-dessus. Le plateau n'est jamais recouvert et ne change plus de taille : avant, la ligne
  du message passait de 0 à 49 px quand un message apparaissait (plateau de 233 × 320 à 198 × 272 en 375 × 812), et la
  ligne du coéquipier et celle des outils (deux rangées de boutons en portrait) variaient avec leur texte. Les outils
  tiennent sur une rangée (question d'un vote sur deux lignes au plus).
- **Fiche en paysage sur téléphone (0.16.1, #630)** : sous les outils en colonne, il ne lui restait que 18 à 33 px de
  haut en 640 × 360. Elle prend la place des outils le temps de la lire (9 s, ou ×), sans changement en portrait ni sur
  ordinateur ; le titre et × (44 px) sont fixes, seul le texte défile. Jusqu'à 740 px de large, le verdict faux fait de
  même, et la légende cède aussi la place si une question (vote, confirmation) ou un blocage reste à l'écran ; la
  question y est en bas de la colonne, « Oui » et « Non » côte à côte, pour qu'une fiche qui s'ouvre ou se ferme ne les
  déplace pas sous le doigt. Test : `tests/styles.test.js`.
- **Nom d'une marchandise** : quand le docker du joueur touche une caisse (voisine sur sa rangée, ou celle qu'il vient
  de pousser), ou quand le joueur tape ou clique sa case, son nom s'affiche 2,5 s près d'elle et il est annoncé
  (« caisse : Sucre de canne ») ; une fois tant que la caisse et le docker ne bougent pas.
- **L'ordre compte** : dit à l'accueil, à l'annonce du premier entrepôt et à celle de chaque suivant (texte `ordre`).
- **Blocage** (entrepôt qui ne peut plus être rangé : `coincees()`, jamais pendant qu'une caisse attend son verdict) :
  le message porte « Revenir avant le blocage » et « Recommencer » ; au premier blocage de la partie, il dit la règle
  du plancher (texte `plancher`). `revenirAvantBlocage()` (`equipe.js`, par `modifier()` comme `annuler()`, n'importe
  quel joueur) défait les poussées une à une jusqu'à une position que le solveur sait ranger, en 300 ms au plus
  (`DUREE_RETOUR`) ; sinon une seule. Il ne consomme pas d'annulation : 50 points par poussée défaite
  (`COUT_RETOUR`, compte `retours` de l'entrepôt), retirés au bilan, dont le score ne descend pas sous 0. Abandon si la
  position n'est plus bloquée (un coéquipier a débloqué entre-temps).
- **Fin d'entrepôt** : le bilan garde la position finale des caisses (`bilan.positions`) ; pendant la pause,
  `entrepotRegle()` redonne ce plateau, affiché avec le bilan, le score et « Entrepôt suivant ». N'importe quel joueur
  l'ouvre tout de suite (`entrepotSuivant()`, par l'état partagé) ; sans clic, il s'ouvre seul après 30 s (`PAUSE`),
  pour qu'un joueur absent ne bloque pas l'équipe. L'écran de fin ne change pas.
- **Écran du musée (0.16.2, #638)** : pas de « Toujours là ? » pendant cette pause ni pendant le compte à rebours du premier
  entrepôt (`src/logique/activite.js`, appelé par le battement). Rien pendant le jeu : un écran abandonné se libère. Test :
  `tests/activite.test.js`.
- **Premier plateau** : mesuré (profil du processeur, processeur ralenti six fois) : aucun calcul ne le retarde
  (une tâche de 56 ms, plateau peint 64 ms après sa construction) ; il attendait la préparation de 6 s (le temps que
  chaque appareil reçoive l'état) et le battement de 250 ms. Seul (avec le bot), la préparation passe à 2 s
  (`PREPARATION_SEUL`) ; « Commencer » ouvre l'entrepôt tout de suite ; l'écran passe au plateau à l'heure dite, sans
  attendre le battement. Plateau affiché 2,1 s après « Lancer la partie » (6,3 s avant). Les plans du musée
  (`validerPlansDuMusee()`) ne jouent pas : la configuration n'en a pas.
- **Seul avec le bot** : les plans tirés sont **allégés** (`tirerPlans(…, { allege: true })`, `plans[n].allege` dans
  l'état partagé, `alleger()` de `plan.js`) : leurs caisses lourdes deviennent ordinaires, on ne pousse jamais à deux, et
  le bot ne parle plus des caisses lourdes. Chaque plan embarqué allégé reste soluble, en miroir aussi, pour chaque
  affectation (testé). À deux joueurs humains ou plus, rien ne change.

Tests : `tests/equipe.test.js` (retour avant le blocage, coût et bilan, abandon, deux clics simultanés ; entrepôt
suivant à la demande et après la pause, plateau réglé ; plans allégés), `tests/bibliotheque-<lot>.test.js` (plans
allégés solubles), `tests/jeu.test.js` (textes `ordre`, `plancher` ; plus aucun « Textes de démonstration »).

## Design du tableau (#361)

- **Marchandises** : un dessin SVG embarqué par marchandise (`src/affichage/dessins.js`, `MARCHANDISES`), en étiquette
  claire sur une caisse de planches ; choisi d'après l'emoji `icone` de l'objet (`dessinMarchandise()`), donc sans
  rien changer à la configuration. Une **image** de l'objet (médiathèque) passe avant ; un emoji sans dessin reste
  affiché tel quel. Le dessin montre la marchandise, jamais son pays (ni drapeau, ni carte). Les fiches (verdict,
  bilan, inventaire de fin) reprennent le dessin à la place de l'emoji.
- **Zones** : un drapeau ou un emblème par zone (`ZONES`, d'après l'`id` de la zone), sur la case de la zone avec sa
  lettre dans le coin, et dans la légende. Choix, pour des marchandises **vers 1880** :
  - **drapeau d'époque** pour un État souverain : Brésil (Empire : losange jaune sur vert et écu simplifié), Chine
    (Qing : fanion triangulaire jaune au dragon bleu), Russie (pavillon marchand blanc, bleu, rouge, celui des navires
    de commerce), États-Unis (étoiles simplifiées), Égypte (khédivat : trois croissants et étoiles), Argentine ;
  - **emblème neutre dans un cartouche** pour une colonie : Antilles (palmier sur la mer), Sénégal (baobab), Inde
    (lotus), Indochine (pitons calcaires sur une baie), La Réunion (volcan). Aucun drapeau colonial : le drapeau de la
    puissance coloniale dirait « France » ou « Royaume-Uni » et non le pays d'origine, et inventer un drapeau serait
    faux ; un paysage ou une plante du lieu reste juste et ne reprend aucune marchandise du jeu (pas d'indice) ;
  - Dahomey, royaume indépendant en 1880 : la tête de lion, emblème du roi Glèlè, dans un cartouche.
  - Thème « epices » (**vers 1490**, #362) : un **emblème neutre pour toutes les zones**, aucun drapeau (Inde :
    lagune et cocotier ; Ceylan : le pic d'Adam ; Moluques : volcans ; Chine des Ming : pagode ; Perse : portail et
    cyprès ; Syrie : dromadaire ; Chypre : forteresse sur la mer ; Abruzzes : montagnes enneigées). Une zone au même nom
    qu'une zone d'un autre thème prend un **autre identifiant** (`malabar`, `chine-ming`), sinon elle en reprendrait le drapeau.
  - Une zone ajoutée par le musée sans dessin garde sa lettre seule (`dessinZone()` rend `null`).
- **Dockers** : petit personnage (`dessinDocker()`), casquette et maillot à la couleur du joueur (`--nv-joueur-N`,
  par `currentColor`), initiale sur le maillot, anneau aux pieds du docker du joueur ; le **bot** porte une marinière
  (maillot rayé) et l'étiquette « robot » au-dessus de la tête. Il tient dans sa colonne (82,5 % de la
  largeur d'une case) et ne dépasse que de 10 % vers le haut ; deux dockers sur une case se partagent la colonne, plus
  petits (#366). **Animé** (`Plateau.animer()`) : à chaque mise à jour, un docker qui a bougé marche, grimpe
  (case d'échelle) ou pousse (une caisse a avancé devant lui), tourné du côté où il va ; classe posée 320 ms.
  Immobile avec `prefers-reduced-motion` (et les caisses ne glissent plus, comme avant).
- **Décor** : entrepôt de port vers 1880 en CSS, sans image (`styles.css`, variables `--en-bois…` tirées du thème par
  `color-mix`) : mur de planches, planchers en poutres cloutées, échelles de bois, briques en quinconce, quai pavé ;
  les cases de zone sont teintées de l'accent du thème.
- **Polices** : sur téléphone (moins de 480 px de large ou de 500 px de haut), titres de l'annonce et de la fin à la
  taille `--nv-taille-titre-3`, sous-titres et textes de la pause à `--nv-taille`/`--nv-taille-petite` (le titre 1 du
  thème était trop gros pour ces écrans).
- **Grand écran** (900 × 560 et plus) : le plateau occupe toute la hauteur à gauche (527 × 724 en 1280 × 800, contre
  221 × 304 avant), titre, légende, messages, fiche, outils et croix en colonne à droite. **Paysage** de téléphone :
  inchangé depuis #360 (plateau sur toute la hauteur, outils, messages et fiche à gauche, croix à droite, rien ne
  défile pendant le jeu).
- Les dessins ont leurs propres couleurs, choisies lisibles sur les deux thèmes (nuit et sable) ; l'interface reste en
  variables `--nv-*`. Les nœuds SVG sont créés par `svg()` (`dom.js`) à partir de ces seules constantes, jamais d'un
  texte de la configuration.

**Crédits** : tous les dessins (marchandises, drapeaux et emblèmes, docker, décor) ont été dessinés pour ce jeu,
en SVG et en CSS, par l'équipe Navinum (#361), sous la même licence que le reste du dépôt ; ils ne reprennent aucune
ressource d'un tiers. Les drapeaux d'époque sont simplifiés (armoiries et dragon stylisés).

Tests : `tests/dessins.test.js` (un dessin pour chaque marchandise du jeu de données et chaque zone du pack, emoji avec
ou sans variante, rien pour un emoji inconnu ; SVG autonomes, sans lien, script ni ressource en ligne ; docker en
membres séparés, bot en marinière) ; `tests/styles.test.js` (#366 : aucun padding, marge ni inset en pourcentage sur
`.en-caisse` ou `.en-docker`, que le navigateur calcule sur la largeur du plateau et non sur celle de la case : avec
`padding: 8%`, une caisse de 32 px en faisait 45 ; personnage du docker à 110 % de haut au plus, dans sa colonne, seul
ou à deux). Le rendu se vérifie au navigateur (captures du ticket).

**Tailles (#366)** : une caisse fait exactement une case, quelle que soit sa variante (lourde, fixée, coincée) ; sa
marge intérieure est en `cqw` (le cadre est un conteneur, une case vaut 12,5cqw). Mesures en 375 × 812 : case 32 px,
caisse 45 px et personnage 52 × 70 px avant ; caisse 32 px et personnage 26 × 35 px après.

## Packs de thème (`src/themes/<thème>/`)

| Thème | Lieu et date | Jeu de données |
|---|---|---|
| `voyage` (par défaut) | le port de Marseille vers 1880 | `rangement-voyage` |
| `epices` (#362) | la route des épices, Venise vers 1490 | `rangement-voyage` (second parcours) |

Le thème se choisit dans la configuration du placement (`theme`). Chaque pack contient :

- `textes.json` : titre, consigne, accueil, mots du thème (docker, caisse, entrepôt…), messages (temps écoulé,
  « Ce n'est pas sa place ! », caisse lourde, caisse coincée), lieux par difficulté, noms du bot.
- `zones.json` : zones (pays ou régions) de l'**entraînement** seulement. Aucune marchandise ni bonne zone dans le
  build : les objets sont dans la configuration (jeu de données du thème).
- Tuiles et caisses sont dessinées en CSS avec les variables du thème Navinum ; marchandises, drapeaux, emblèmes et
  dockers sont des SVG embarqués (`src/affichage/dessins.js`, voir « Design du tableau ») ; aucune image chargée ; pas
  de son (coupé par défaut). **Ajouter un thème** : un dossier déclaré dans
  `PACKS` (`src/etat.js`) et dans l'`enum` du champ `theme` du manifeste (avec son nom dans `enum_titles`) ; les dessins
  de ses marchandises (un emoji libre chacune) et de ses zones ; son jeu de données `data/jeux/rangement-<thème>` ; le
  thème dans `THEMES` des tests (`jeu.test.js`, `dessins.test.js`) et une classe PHP comme `PartieMalleARangerEpicesTest`.
- Le nom du bot vient du pack à l'entraînement ; en ligne, le serveur le donne d'après le manifeste (`x-navinum.bot.noms`),
  le même pour tous les thèmes.

Guide : `docs/projet/kit-developpeur.md`.
