# Parties automatiques à 2 joueurs (#456) et essai de charge (#449)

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

Toute adresse qui n'est ni locale (`localhost`, `127.0.0.1`, `*.localhost`) ni de test (`*.test`) est refusée (serveur
réel : voir « Essai de charge »).
Aucune ressource en ligne à l'exécution : `npm ci` une fois, et le Chrome installé sur la machine (`NAVINUM_CHROME`
pour un autre exécutable).

## Essai de charge (#449)

Plusieurs jeux en même temps, sur les **vraies étapes du portail** (aucun jeu de données de test), et des joueurs
simulés. `bin/parties-test --help` donne toutes les options ; déroulé et seuils : `plans/charge.md`.

```bash
bin/parties-test --etapes quiz malle                                 # une partie par jeu, l'une après l'autre
bin/parties-test --ensemble --carte-graphique --duree 90             # les 7 parties en même temps (14 navigateurs)
bin/parties-test --ensemble --carte-graphique --tour 2               # autres appareils
bin/parties-test --etapes --appareils portable,iphone,pixel-paysage quiz   # appareils choisis, un par joueur
bin/parties-test --charge --paliers 4,8,12,16 --duree 60             # joueurs simulés, par paliers
bin/parties-test --historique --bruit 12 --coupures 20,120           # historique du hub
```

- **Vraies étapes** (`etapes/`) : l'étape est reconnue à son interactif (`lib/jeux.js`), quels que soient les titres du
  Navinum. Les joueurs jouent un temps donné puis quittent ; la fin de partie n'est pas exigée (finie avant, une autre
  est lancée). Rapport `resultats/etapes-<date>.md`, captures dans `resultats/captures/<date>/`.
- **Appareils** (`lib/appareils.js`) : `ordinateur`, `portable`, `iphone-se`, `iphone`, `iphone-max`, `pixel`, `galaxy`,
  `android-lent` (processeur ×4, 4G simulée) ; suffixe `-paysage` pour un téléphone à l'horizontale. Sans choix, ils sont
  répartis ; deux tours (`--tour 1`, `--tour 2`) font passer chaque jeu sur ordinateur, format iPhone et format Android.
  Tout se passe dans le Chrome du système, à l'écran, la densité, le toucher et l'agent du modèle : rien à installer. Les
  défauts propres à Safari, la fluidité, la veille et le son se vérifient sur de vrais téléphones. Le rapport liste les
  boutons hors de l'écran qu'aucun défilement n'atteint, et finit par un tableau « Par appareil ».
- **Tutoriel de WorldTrip** (`lib/worldtrip.js`) : lu en entier la première fois, écran par écran (captures
  `*-tutoriel-<n>-*`). Navinum retient qu'un invité l'a vu : aux essais suivants, le rapport dit « 0 : déjà vu ».
- **Carte graphique** (`--carte-graphique`) : carte NVIDIA, sans écran ; `NAVINUM_CARTE_GRAPHIQUE=integree` pour celle du
  système. Sans l'option, tout est dessiné par le processeur : quatre scènes 3D à la fois suffisent à retarder de plusieurs
  secondes ce que reçoit la page, sans que le serveur y soit pour rien.
- **Joueurs simulés** (`charge/`) : de vrais clients de la librairie (`public/build/navinum-api.js`) dans Node, sans
  écran. Groupes de 4, positions à la cadence du serveur, état partagé, une coupure de 5 s par palier ; une partie sur
  quatre est calme (pas de positions). Les joueurs d'un palier restent pour le suivant. Rapport
  `resultats/charge-<date>.md` et `.json` : temps de réponse, délai de réception, événements perdus, conflits, 4xx et 5xx,
  reconnexions.
- **429 et conflits ne sont pas des pannes** : tous les joueurs sortent de la même adresse IP, que le serveur limite
  (`config/packages/rate_limiter.yaml`). Les entrées et lancements sont étalés, les invités réutilisés d'un essai à
  l'autre (`resultats/invites/`, jetons : jamais dans Git), et un 429 est compté à part.
- **Arrêt automatique** (code 3) : la page d'accueil ne répond pas en 10 s deux fois de suite, ou plus de 5 % de
  réponses 5xx ou absentes sur une minute. Les joueurs simulés s'arrêtent aussi au premier signe de saturation.
- **Charge du PC** : dans chaque rapport (chargements à part avec `--ensemble`), avec la part des autres programmes (en
  local, le serveur d'essai en fait partie) ; « PC trop chargé » veut dire que les
  délais ne disent rien du serveur. Les traces des échecs y sont sans film ni copie de la page, trop lourds à 14 pages.

**Serveur réel** : refusé par défaut. Il faut l'option **et** l'adresse exacte, en https, jamais écrites dans le dépôt ;
et l'accord du porteur. Les scripts complets y sont refusés, aucun jeu de données n'y est chargé. Les données créées se
retrouvent à leur pseudo, qui commence par « Charge ».

```bash
NAVINUM_SERVEUR_REEL=https://<domaine> NAVINUM_INTERACTIFS_URL=https://<domaine des interactifs> \
    bin/parties-test --etapes --serveur-reel --duree 60
```

Tests de l'outil (sans serveur, aussi en CI) : `node --test tests/Outils/parties-test.test.cjs`.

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
3. Une configuration courte et prévisible (manches de quelques secondes, une seule scène) : une étape de plus dans le
   jeu de données `parties-test` (`data/jeux/parties-test/jeu.yaml`), lancée par `lancerEtape(joueur, titre)`.
4. Le jeu de données qui l'installe dans `bin/parties-test` (`donnees`).
5. Essai de charge : l'interactif dans `lib/jeux.js`, comment le lancer, y jouer et le quitter dans `etapes/jeux.js`, son
   nom dans la liste `reels` de `bin/parties-test`.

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
| Archives oubliées | `plans/archives.md` | `archives-oubliees` | 1 min |
| WorldTrip | `plans/worldtrip.md` | `worldtrip` | 2 min |

Échec attendu (ticket ouvert) : #506 (Malle, même joueur dans deux
onglets). Échec intermittent connu : #507 (7 différences, téléphone ralenti : le temps réel n'arrive plus chez B).

#507 (7 différences, téléphone ralenti : la différence trouvée par A n'apparaissait jamais chez B) n'était pas un
artefact de l'émulation réseau : la relecture de l'état faite à l'ouverture du flux revenait après la publication de
la différence et l'effaçait (corrigé dans la librairie 0.75.1). Pour lire un tel cas, `app:temps-reel:chronologie
<code>` montre l'ordre `evenement.recu` → `etat.relu` côté navigateur.
