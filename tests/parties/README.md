# Parties automatiques à 2 joueurs (#456)

Deux vrais navigateurs sans écran (Playwright, Chrome du système) jouent chacun un joueur, par l'interface réelle du
jeu, contre un Navinum d'essai : **multijoueur** (entrée par code et par lien, départ, reprise après veille et après
rechargement, fin identique), **jouabilité** (rien de bloqué, aucune erreur dans la console) et **performances**
(chargement, écart de départ, propagation, mémoire ; aussi en 4G simulée et processeur ×4).

**À la demande seulement** : avant une recette multijoueur, ou après un ticket qui touche le multijoueur ou un jeu.
Jamais en CI (trop long). Comptez 1 à 7 minutes par jeu.

## Lancer

```bash
# Serveur d'essai (docs/projet/environnements.md, « Parties automatiques ») sur le port 8012, puis :
NAVINUM_CONTENEUR=<conteneur du serveur d'essai> bin/parties-test          # tous les jeux
NAVINUM_URL=http://localhost:8013 bin/parties-test quiz                    # un jeu, autre port
cd tests/parties && npx playwright test -g "veille"                        # une partie
```

Toute adresse qui n'est ni locale (`localhost`, `127.0.0.1`, `*.localhost`) ni de test (`*.test`) est refusée.
Aucune ressource en ligne à l'exécution : `npm ci` une fois, et le Chrome installé sur la machine (`NAVINUM_CHROME`
pour un autre exécutable).

## Lire le résultat

- `resultats/rapport-<date>.md` : un tableau par jeu, chaque partie réussie ou non, et ses mesures. Une mesure au-delà
  de son seuil est marquée ⚠️ sans faire échouer la partie. 🟡 : échec attendu (ticket ouvert, `test.fail`) ; s'il
  réussit, le rapport demande de retirer la marque.
- Un échec : capture et trace dans `resultats/traces/<partie>/` ; `npx playwright show-trace <trace.zip>` rejoue la
  partie pas à pas (pages des deux joueurs, réseau, console).

## Ajouter un jeu

1. `plans/<jeu>.md` : le scénario minimal (voir #456) et ce qu'on mesure, avec les seuils proposés.
2. `specs/<jeu>.spec.js` : les helpers génériques de `lib/navinum.js` (joueurs invités, entrée par code ou par lien,
   veille, ralentissement, mesures) ; ce qui est propre au jeu (lancer, jouer un tour, lire la fin) reste dans le
   script du jeu.
3. Le jeu de données qui l'installe dans `bin/parties-test` (`donnees`).
