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

**Fichiers du portail** (#626) : certaines parties passent par le portail. Avant la première, un contrôle
(`lib/portail-servi.js`) demande sa page d'accueil et tous ses fichiers (styles, scripts, modules) ; s'il en manque, tout
s'arrête avec la liste et la commande à lancer dans le conteneur : `bin/console importmap:install`, puis
`bin/console asset-map:compile`. Sans débogage (`APP_DEBUG=0`), Symfony ne sert pas ces fichiers tant qu'ils ne sont pas
compilés : la page s'affiche quand même, sans style ni script, et l'échec arrivait plus loin, sur un bouton innocent. Une fois
compilés, ils sont figés : recompiler après chaque changement du portail, le contrôle ne voit pas une ancienne version.

Deux autres échecs viennent du serveur d'essai, pas des jeux :

- **Bonus « En équipe » absent** (Quiz, #609 : « + 20 XP » jamais affiché) : sur une copie d'une base où le Quiz était
  déjà installé, l'import n'ajoute pas la règle d'XP du manifeste (« Règles du manifeste non appliquées »). La reporter dans
  l'admin du serveur d'essai (Interactifs › 🏆).
- **« compte … » refusé en 429** : 20 inscriptions par heure et par adresse, et le fichier du Quiz en fait 4. Quand on
  relance souvent : `bin/console cache:pool:clear cache.rate_limiter` dans le conteneur d'essai.

Toute adresse qui n'est ni locale (`localhost`, `127.0.0.1`, `*.localhost`) ni de test (`*.test`) est refusée.
Aucune ressource en ligne à l'exécution : `npm ci` une fois, et le Chrome installé sur la machine (`NAVINUM_CHROME`
pour un autre exécutable).

## Lire le résultat

- `resultats/rapport-<date>.md` : un tableau par jeu, chaque partie réussie ou non, et ses mesures. Une mesure au-delà
  de son seuil est marquée ⚠️ sans faire échouer la partie. 🟡 : échec attendu (ticket ouvert, `test.fail`) ; s'il
  réussit, le rapport demande de retirer la marque.
- Un échec : capture et trace dans `resultats/traces/<lancement>/<partie>/` (un dossier par lancement : une relance
  n'efface pas l'échec précédent) ; `npx playwright show-trace <trace.zip>` rejoue la
  partie pas à pas (pages des deux joueurs, réseau, console).

## Ajouter un jeu

1. `plans/<jeu>.md` : le scénario minimal (voir #456) et ce qu'on mesure, avec les seuils proposés.
2. `specs/<jeu>.spec.js` : les helpers génériques de `lib/navinum.js` (joueurs invités, ouverture directe ou
   lancement d'une étape comme depuis le portail, entrée par code ou par lien, veille, ralentissement, mesures) ; ce
   qui est propre au jeu (lancer, jouer un tour, lire la fin) reste dans le script du jeu. `lancerEtape(joueur, titre,
   { parcours, query })` : `parcours` choisit l'étape quand plusieurs parcours en ont une du même titre, `query` ajoute
   des paramètres à l'adresse du jeu (ex. `debug` pour lire ou régler l'état du jeu depuis le script).
   **Nom d'un bouton** : `getByRole('button', { name: 'Rejouer' })` trouve aussi « Rejouer seul », et même « Jouer seul »
   trouve « Rejouer seul » (partie du nom, majuscules ignorées). Quand un nom est contenu dans un autre, demander le nom
   exact (`exact: true`), sinon le script contrôle un autre bouton que le sien (#626).
3. Une configuration courte et prévisible (manches de quelques secondes, une seule scène) : une étape de plus dans le
   jeu de données `parties-test` (`data/jeux/parties-test/jeu.yaml`), lancée par `lancerEtape(joueur, titre)`.
4. Le jeu de données qui l'installe dans `bin/parties-test` (`donnees`).

Scène 3D ou animée jouée au clavier : `imagesRegulieres([a, b])` avant de tenir une touche. Les deux joueurs partagent la même
carte graphique ; la scène de l'un, en démarrant, fige celle de l'autre une seconde, et une touche tenue moins longtemps n'est
jamais vue par le jeu (#625).

Jeu dessiné dans un canvas (position d'un autre joueur, objet déplacé) : ce qui ne se lit pas dans la page se lit
dans le temps réel reçu, `tempsReel(joueur)` puis `attendreEvenement(suivi, filtre)` (flux du hub lu par le protocole
DevTools, la page n'est pas modifiée).

## Jeux couverts

| Jeu | Plan | Jeu de données | Durée |
|---|---|---|---|
| Quiz | `plans/quiz.md` | `test-minimal` | 7 min |
| Dévoilement | `plans/devoilement.md` | `parties-test` | 8 min |
| 7 différences | `plans/sept-differences.md` | `parties-test` | 1 min |
| Malle à ranger | `plans/malle.md` | `parties-test` | 2 min |
| Archives oubliées | `plans/archives.md` | `archives-oubliees`, `parties-test` | 1 min |
| WorldTrip | `plans/worldtrip.md` | `worldtrip` | 4 min |
| Tous : partie fermée pendant une veille (#609) | `plans/fermeture.md` | `parties-test`, `archives-oubliees`, `worldtrip` | 2 min |

Échec attendu (ticket ouvert) : #506 (Malle, même joueur dans deux onglets).

#507 (7 différences, téléphone ralenti : la différence trouvée par A n'apparaissait jamais chez B) n'était pas un
artefact de l'émulation réseau : la relecture de l'état faite à l'ouverture du flux revenait après la publication de
la différence et l'effaçait (corrigé dans la librairie 0.75.1). Pour lire un tel cas, `app:temps-reel:chronologie
<code>` montre l'ordre `evenement.recu` → `etat.relu` côté navigateur.

#624 (même jeu, même téléphone ralenti, scores finaux différents) : même famille. La réponse au toucher de B revenait après la
différence suivante de A et l'effaçait (corrigé dans la librairie 0.95.1). Dans la chronologie, `differences.recues` recule juste
après `clic.verdict`. Pour rejouer un tel retard sans hasard, retenir la réponse avec `page.route()` : partie « #624 » de
`specs/sept-differences.spec.js`.
