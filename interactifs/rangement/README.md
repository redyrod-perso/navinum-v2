# La malle à ranger

Interactif Navinum créé à partir du modèle (`bin/nouvel-interactif`). Il ne parle à Navinum **que par
`@navinum/api`**.

```bash
npm ci          # dépendances, d'après package-lock.json (comme la CI)
npm test        # logique du jeu (src/logique, node --test)
npm run build   # → public/interactifs/<identifiant>/ (à commiter ; la CI le vérifie)
npm run dev     # Vite ; /build, /theme et /config.js relayés vers le Navinum local
```

- `public/navinum.json` : manifeste (configuration, épreuve, événements `rangement.*`, gamification). Monter sa
  `version` à chaque changement, sinon les nouvelles règles ne sont pas importées.
- `src/logique/` : règles du jeu en fonctions pures, testées par `npm test` ; `src/affichage/` : rendu ;
  `src/main.js` : écrans et lien avec Navinum ; `src/themes/<thème>/` : pack du thème.
- Scénario PHP du jeu à écrire avec #348 (épreuve du serveur), dans `tests/Functional/` (règle du dépôt).

## Logique du jeu (`src/logique/`, #346)

Règles de « La malle à ranger » en fonctions pures, sans DOM ni librairie :

| Module | Contenu |
|---|---|
| `monde.js` | grille fixe, caisses, dockers ; `agir()` : marcher, échelles, chute, marche d'une case, poussée, chute des caisses, caisse lourde (deux dockers, même sens, moins d'une seconde) |
| `entrepot.js` | `jouer()`, `juger()` (fixée, ou retour au départ), `annuler()` (ces trois-là et `recommencer()` rendent `aJuger` : caisses immobilisées dans une zone, y compris par une chute), vote `proposer()` / `voter()` / `issueDuVote()`, `recommencer()`, `coincees()` (bloquée seule **et** entrepôt qui ne peut plus être rangé ; dans le doute, rien), temps (`restant`, `alerte`, `ecoule`, `aPasser`), suite des entrepôts, `tirerPlan()` |
| `jeu.js` | partie seule hors ligne : `tirerLots()` (objets de chaque entrepôt, zones différentes, étiquettes mélangées), `tableDesZones()` (pour `verdictLocal`), `reglages()`, `scoreEntrepot()` (100 par caisse, + 50 du premier coup, + temps restant / 2 s si rangé), `jouerAvecCoequipier()` (le coéquipier sur la même case pousse les caisses lourdes avec le joueur) |
| `plan.js` | format des plans (11 lignes de 8 caractères), `lirePlan()`, `miroir()` |
| `solveur.js` | `resoudre()` (largeur, deux dockers supposés ; `affectation` : chaque caisse dans sa zone ; `livree` : une seule caisse poussée ; `echeance` : arrêt à l'heure donnée), `nonLivrables()` (affectations sans ordre de livraison caisse par caisse), `coincee()`, `replacement()`, `validerPlan()` (affectations vérifiées sur le plan, le miroir par symétrie ; accès ; `erreursDeDifficulte()`) |
| `plans.js` | les 20 plans embarqués (5 faciles, 8 moyens, 7 difficiles), validés par `tests/plans.test.js` |
| `configuration.js` | contrôles de la configuration (entrepôts, temps, annulations), `validerPlansDuMusee()` (au chargement, un plan par image ; le solveur s'arrête à 2 s, le plan est alors écarté avec un message en console) |

Le verdict d'une caisse viendra du serveur (#348) ; hors ligne, `verdictLocal(table, element, etiquette)` le simule.
L'heure (`maintenant`) est toujours passée en paramètre : le jeu donne celle du serveur (`api.horloge.maintenant()`).

## Affichage : partie seule, hors ligne (#346 partie 2)

- **Écrans** (`src/main.js`) : accueil minimal, intro d'un entrepôt (lieu, consigne, temps), **jeu** (en-tête : entrepôt
  n/N, lieu, temps restant, annulations ; légende des zones ; plateau ; outils ; croix), **verdict** de chaque caisse
  (bandeau opaque en haut du plateau : fiche, ou « Ce n'est pas sa place ! » ; il se ferme seul ou par ×), **bilan**
  d'un entrepôt (rangé ou temps écoulé : fiches, erreurs, points, « Entrepôt suivant »), **fin de partie** (score
  d'équipe, une ligne par joueur, inventaire des fiches, « Un nouvel entrepôt », « Retour au parcours »).
- **Plateau** (`src/affichage/plateau.js`) : grille DOM de 8 × 11 cases ; caisses et dockers placés par `--x`, `--y`
  (glissent, sauf `prefers-reduced-motion`) ; chaque case a un nom accessible (« caisse : Thé », « zone B : Inde ») ;
  zones repérées par une **lettre** (A, B, C…) et nommées dans la légende (un nom de pays ne tient pas dans une case
  de 32 px à 11 px) ; caisse lourde : double bordure et « ×2 » ; fixée : cadenas ; coincée : contour pointillé.
- **Commandes** (`src/affichage/commandes.js`) : croix de 4 boutons de 52 px (maintien = 5 pas par seconde), flèches
  ou ZQSD, **U** annuler, **E** changer de docker ; l'écouteur clavier ne vit que pendant le jeu.
- **Coéquipier** (en attendant le bot de #347) : le second docker reste immobile ; « Changer de docker » le prend en
  main ; sur la même case que le joueur, il pousse avec lui (caisses lourdes), puis le joueur le rejoint s'il peut y
  marcher (`jouerAvecCoequipier()`).
- **Hors ligne** : sans Navinum, la configuration vient des valeurs par défaut du manifeste ; les objets de chaque
  entrepôt sont tirés par le jeu (`tirerLots()`) ; le temps suit `api.horloge` ; « Recommencer » est accepté tout de
  suite (le bot dit oui).
- **Mise en page** : portrait (une colonne, plateau sur la place restante, `100dvh` sous le bandeau) ; paysage
  (≤ 500 px de haut) : outils à gauche, plateau au centre, croix à droite, consigne et ligne du coéquipier masquées.

## Pack du thème (`src/themes/voyage/`)

- `textes.json` : titre, consigne, accueil, mots du thème (docker, caisse, entrepôt…), messages (temps écoulé,
  « Ce n'est pas sa place ! », caisse lourde, caisse coincée), lieux par difficulté, noms du bot.
- `objets.json` : zones (pays ou régions) et objets (nom, icône, zone, fiche). **Textes de démonstration, à valider
  par le musée** ; en ligne (#348), les objets viendront de la configuration (zone et fiche secrètes).
- Tuiles, caisses et dockers sont dessinés en CSS avec les variables du thème Navinum (aucune image, aucune couleur en
  dur) ; pas de son (coupé par défaut). Un autre thème = un autre dossier, déclaré dans `PACKS` (`src/main.js`) et
  dans l'`enum` du champ `theme` du manifeste.

Guide : `docs/projet/kit-developpeur.md`.
