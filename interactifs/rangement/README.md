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
  `src/main.js` : écrans et lien avec Navinum.
- Scénario PHP du jeu à écrire dans `tests/Functional/` (règle du dépôt).

## Logique du jeu (`src/logique/`, #346 partie 1)

Règles de « La malle à ranger » en fonctions pures, sans DOM ni librairie (l'affichage arrive avec la partie 2) :

| Module | Contenu |
|---|---|
| `monde.js` | grille fixe, caisses, dockers ; `agir()` : marcher, échelles, chute, marche d'une case, poussée, chute des caisses, caisse lourde (deux dockers, même sens, moins d'une seconde) |
| `entrepot.js` | `jouer()`, `juger()` (fixée, ou retour au départ), `annuler()` (ces trois-là et `recommencer()` rendent `aJuger` : caisses immobilisées dans une zone, y compris par une chute), vote `proposer()` / `voter()` / `issueDuVote()`, `recommencer()`, `coincees()`, temps (`restant`, `alerte`, `ecoule`, `aPasser`), suite des entrepôts, `tirerPlan()` |
| `plan.js` | format des plans (11 lignes de 8 caractères), `lirePlan()`, `miroir()` |
| `solveur.js` | `resoudre()` (largeur, deux dockers supposés ; `affectation` : chaque caisse dans sa zone ; `livree` : une seule caisse poussée), `nonLivrables()` (affectations sans ordre de livraison caisse par caisse), `coincee()`, `replacement()`, `validerPlan()` (chaque affectation, miroir, accès, `erreursDeDifficulte()`) |
| `plans.js` | les 20 plans embarqués (5 faciles, 8 moyens, 7 difficiles), validés par `tests/plans.test.js` |
| `configuration.js` | contrôles de la configuration (entrepôts, temps, annulations), `validerPlansDuMusee()` (au chargement, un plan par image, plan invalide ou validé en plus de 2 s écarté avec un message en console) |

Le verdict d'une caisse viendra du serveur (#348) ; hors ligne, `verdictLocal(table, element, etiquette)` le simule.
L'heure (`maintenant`) est toujours passée en paramètre : le jeu donnera celle du serveur (`api.horloge`).

Guide : `docs/projet/kit-developpeur.md`.
