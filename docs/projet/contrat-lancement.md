# Contrat de lancement d'un interactif

Ce que Navinum promet à un interactif : manifeste, lancement par `?nv=`, configuration, événements, temps réel.
Côté JavaScript, tout passe par la librairie `@navinum/api` (`docs/projet/librairie-js.md`) ; le guide du développeur
d'interactif est `docs/projet/kit-developpeur.md`. Ce fichier remplace `specs/005-interactifs-config` (spécification
d'origine, retirée au #443) : la règle qui fait foi est ici et dans le code (`App\Controller\Api\LaunchController`,
`App\Service\LaunchService`).

## 1. Manifeste `navinum.json` (publié par l'interactif)

```json
{
  "libelle": "Quiz multi-joueurs",
  "version": "1.0.0",
  "editeur": "Navinum",
  "description": "…",
  "source_type": "html5",
  "id": "01a1ff1a-e2c7-7a84-a105-14bce90f8e06",
  "pointEntree": "index.html",
  "events": [{ "type": "quiz.completed", "description": "Payload : { score, total, … }" }],
  "configSchema": { "type": "object", "properties": { "tempsParQuestion": { "type": "integer", "default": 20 } } }
}
```
`id` : UUID de l'interactif, le même partout ; interactif hébergé dans `public/interactifs/<id>/<pointEntree>`
(défaut `index.html`). Interactif externe : `"url": "https://…"` à la place de `pointEntree` (#116).

Import : admin → Interactifs → « Importer un manifeste », ou `bin/console app:interactif:import chemin/navinum.json`.
Le `configSchema` est enregistré dans `Interactif.variable` ; ses `default` forment la configuration initiale, et
l'admin en génère le formulaire de configuration (détail : `docs/projet/interactifs.md`, « Interactifs configurables »).

## 2. Lancement

Navinum ouvre `<url>?nv=<jeton>` (jeton : 48 caractères hexadécimaux, valable 12 h).

### `GET /api/launch/{jeton}` → 200
```json
{
  "interactif": { "id": "uuid", "libelle": "Quiz", "version": "1.0.0" },
  "parcours":   { "id": "uuid", "libelle": "…" } | null,
  "etape":      { "id": "uuid", "titre": "…", "adresse": "/expositions/…/…/…" | null } | null,  // #704 : nom de l'en-tête, page du retour
  "exposition": { "id": "uuid", "libelle": "…", "mode": "en_ligne" | "sur_place" } | null,
  "config":     { "…": "config effective = défauts du schéma ⊕ configuration de l'interactif (admin, #97) ⊕ config du parcours" },
  "medias":     { "<identifiant>": "https://<navinum>/medias/… (images citées par les textes mis en forme de config, #578 ; {} sinon)" },
  "visiteur":   { "id": "uuid", "pseudo": "Alice", "anonyme": false, "avatarReglages": { "v": 1, … } | null } | null,
  "expiresAt":  "2026-11-22T06:00:00+00:00",
  "apercu":     false,
  "poste":      { "id": "uuid", "nom": "Écran de l'entrée", "delaiPresence": 45, "delaiFermeture": 15, "lecteurBadge": true,
                  "mercure": { "hub": "…", "jeton": "…", "expire": "…", "topic": "/navinum/poste/{uuid}" } } | null,
  "ressources": { "modeles/port.glb": "https://…/ressources/{uuid de l'interactif}/port-1a2b3c4d.glb" },
  "mercure":    { "hub": "https://…/.well-known/mercure", "jeton": "<JWT d'abonnement>", "expire": "2026-11-22T06:00:00+00:00",
                  "topics": { "config": "/navinum/parcours-interactif/{uuid}/config" } } | null
}
```
404 jeton inconnu · 410 jeton expiré.

Fusion de la configuration (`App\Service\ConfigSchema::merge`) : récursive, les objets sont fusionnés clé par clé,
les listes et les valeurs simples sont remplacées. `visiteur` ne porte jamais l'identité civile du visiteur.

`exposition.mode` (#313) : mode de visite de l'exposition du lancement, `en_ligne` (chacun sur son appareil) ou `sur_place`
(écrans partagés du musée). Il décide de `config.modeBorne`, toujours présent dans une exposition : `true` sur place, `false` en
ligne, quel que soit le réglage de l'étape ou de l'interactif. Sans exposition, `modeBorne` est celui de l'interactif. Un jeu
s'adapte à l'appareil partagé d'après `config.modeBorne`. Sur un écran du musée dont l'exposition est sur place, `modeBorne` est
toujours `true`, même pour un jeu d'une exposition en ligne (#5).

`poste` (#128) : écran du musée d'où le jeu est ouvert, enregistré dans l'admin ; `null` sur l'appareil d'un visiteur, ou si le poste a
été révoqué. Le serveur le reconnaît au moment du lancement : aucun paramètre ni en-tête ne permet de le prétendre. Sur un poste, la
librairie appelle `POST /api/launch/{jeton}/poste` (204) toutes les 5 minutes pour dire que l'écran est toujours là. Pour adapter le
jeu à un appareil partagé, lire `config.modeBorne`, pas `poste`. Les autres champs servent à la librairie (#5) : secondes sans action
avant « Toujours là ? », puis avant la fermeture ; lecteur de badges ; canal privé de l'écran. Sur un poste, la librairie ne garde
rien du joueur dans le navigateur (0.97.0) : le joueur remis au jeu reste en mémoire, une page rechargée n'en a plus.

`apercu` (#619) : vrai seulement pour un lancement ouvert par « Aperçu » dans l'admin (Interactifs), jamais pour un visiteur. La
librairie y montre ses outils d'essai (badges simulés).

`ressources` (#485) : ressources lourdes déclarées par l'interactif (`x-navinum.ressources` du manifeste), chemin
logique → adresse sous `RESSOURCES_URL` ; `[]` s'il n'en déclare pas. Lues par `api.ressources.url(chemin)`.

### `POST /api/launch/{jeton}/visiteur` → 200 (contexte à jour)
En-tête `Authorization: Bearer <jeton visiteur>` (obtenu par `POST /api/visiteur/invite` `{ "pseudo": "Alice" }`,
ou par une connexion au compte). Rattache le visiteur au lancement et au `LogVisite`
déjà commencé. 401 `NON_IDENTIFIE` jeton visiteur invalide, 409 `DEJA_RATTACHE` lancement déjà rattaché à un autre visiteur, 409
`VERROUILLE` jeu que ce visiteur n'a pas encore ouvert dans un parcours où ils s'ouvrent l'un après l'autre (`avant: { id, titre }`, #818).

### `POST /api/launch/{jeton}/joueur` → 200 (remise du joueur, #118)
Un interactif servi sur le sous-domaine des interactifs ne voit pas le joueur conservé par le navigateur sur le site.
Le joueur pour qui le lancement a été créé (jeu lancé depuis le portail, ou retour au jeu après une connexion) lui est remis **une
seule fois, dans les 15 minutes**, jamais en mode borne. Rattacher un joueur (`/visiteur`) n'ouvre pas de remise (#681) : `{ visiteur, token, expiresAt, appareil }` (comme une connexion,
nouvel appareil). Sinon 401 `NON_IDENTIFIE`. Côté JS : `api.auth.reprendre()` s'en charge.

**Sur un écran du musée (#5)**, y compris en mode borne : le joueur en place sur cet écran, une fois, dans les **2 minutes**, si le
lancement est le dernier ouvert sur l'écran. Pas d'`appareil` dans la réponse, et le jeton ne sert qu'à jouer : 403 `NON_AUTORISE`
pour ce qui touche au compte (`visiteurs.md`, « Connexion par badge »).

**Retour au jeu après une connexion sur le portail (#681)** : toujours avec un **nouveau** `?nv=`. L'étape, l'exposition, l'ancre et les
autres paramètres de l'adresse sont gardés. Un interactif ne doit donc rien ranger sous son jeton de lancement.

### `POST /api/launch/{jeton}/badge` → 200 (#5)
Badge passé pendant un jeu ouvert sur un écran du musée : `{ "numero": "…", "remplacer": true }` → `{ "etat": "occupe" }`, et rien
d'autre. `occupe` : un autre joueur est en place, rien n'a changé ; renvoyer avec `remplacer: true` une fois la place laissée.
`connecte` ou `pseudo` : le joueur a changé, quitter la page pour `/poste`, qui lit la session. `connecte` aussi, sans changement, pour
le badge du joueur en place. Refus : 403 `POSTE_REQUIS` (jeu lancé d'ailleurs, ou plus le dernier ouvert sur l'écran), 404
`BADGE_INCONNU`, 400 `VALIDATION`, 429 `TROP_DE_TENTATIVES`.

### `POST /api/launch/{jeton}/fin` → 204 (#5)
Ferme la session de l'écran, si c'est encore celle du joueur de ce lancement ; sinon, sans effet. Le jeu quitte ensuite la page pour
`/poste`. La librairie appelle `badge` et `fin` d'elle-même (0.98.0).

Partie à plusieurs : `POST /api/session/{id}/leave` accepte `launchToken` à la place du jeton du joueur, pour un jeu ouvert sur un écran du
musée seulement, et dans la seule partie où le joueur est entré depuis cet écran. Le joueur repris par un autre écran y rend ainsi sa place.

### `POST /api/launch/{jeton}/events` → 202
Corps : `{ "type": "quiz.completed", "payload": { "score": 8 } }` →
`{ "accepted": true, "logVisite": "uuid", "gamification": { "xp": [{ "typologie": "Joueur", "points": 80 }], "medailles": [{ "libelle": "Sans faute", "description": "…", "image": null }], "totalXp": 230 } }`
(`gamification` vaut `null` si le visiteur n'est pas identifié ou si l'interactif n'a pas de règles)
- récompenses (#477) : XP et médailles ne s'évaluent que sur les valeurs contrôlées par le serveur (événements de
  `scoreSession`, voir plus bas) ; un événement hors `scoreSession` est gardé au journal mais ses données ne rapportent
  rien (seules les règles fixes, sans calcul ni condition sur les données, s'appliquent) ;
- niveau de difficulté (#571, jeu qui déclare `x-navinum.difficultes`) : `payload.difficulte` (`id` d'un niveau) est la
  seule donnée d'un événement hors `scoreSession` lue par les règles, bornée aux niveaux proposés par le placement
  (absente ou hors liste : niveau par défaut du placement) ; avec `payload.groupe`, le niveau de la partie du joueur
  l'emporte. Pour un événement de `scoreSession`, c'est toujours celui de la partie. Le journal garde la valeur retenue ;
- `payload.score` (entier) met à jour le score du `LogVisite` (historique du joueur) ; il n'entre dans un classement
  que s'il est contrôlé par le serveur ;
- **fin de partie** (#855, `App\Partie\FinDePartie`) : un type finissant par `.completed` ou `.ended`, `partie.terminee`, ou un type déclaré à la
  racine du `configSchema` (`"x-navinum": { "finDePartie": ["mission.terminee"] }`) clôt la visite. Sans elle, le portail garde le jeu « En cours »
  et propose de le reprendre ;
- ces types, et ceux finissant par `.termine(s)` ou `.terminee(s)` (jeu, niveau, mission), disent que le joueur a **fini** : ils ouvrent le jeu
  suivant d'un parcours où les jeux s'ouvrent l'un après l'autre (#818). Un jeu qui n'en envoie aucun bloquerait ce parcours ;
- résultat d'une épreuve (#563, #577, événement de `scoreSession`), finie ou qui a déjà rapporté un gain : la réponse
  porte en plus `resultat` (UUID). Le même résultat envoyé de nouveau (même joueur, partie, épreuve et `type`) reçoit
  exactement la même réponse, sans rien compter ni publier de plus ;
- résultat d'un joueur qui a fini sa part avant les autres (#609, épreuve `partage: false` encore en cours) : la réponse porte
  `enAttente: true`, des gains vides et `logVisite: null`. Il est jugé et enregistré à la fin de l'épreuve, même si le joueur
  est parti ; le même envoi rend alors les gains, sans les compter de nouveau ;
- événement de `scoreSession` sans partie commencée où joue le joueur (#587) : gardé au journal, aucun gain ;
- découverte (#587, événement déclaré dans `x-navinum.decouvertes`) : comptée une fois par partie (`payload.groupe`), sinon
  une fois par lancement, ou une fois par jour à l'heure de Paris avec `parJour` (#854) ; la réponse porte en plus `decouverte` (`nouvelle`, `deja`, `inconnue` si l'identifiant n'est
  pas dans la configuration, ou `seul` si elle ne compte que pour le premier d'une partie à plusieurs et qu'il n'y en a pas, #770), avec
  des gains vides sauf pour `nouvelle`. Détail : `docs/projet/gamification.md` ;
- `type` : `^[a-z0-9_.-]{1,64}$` (insensible à la casse) ; 500 événements au plus gardés par session ;
- 400 si `type` absent/invalide, `payload` non objet ou > 64 Ko.

### `GET /api/launch/{jeton}/medailles` → 200
Catalogue des médailles de l'interactif : `{ "medailles": [ … ] }`, avec `obtenue` pour le joueur du jeton visiteur
(`Authorization: Bearer`), à défaut pour le visiteur rattaché au lancement. Détail : `docs/projet/gamification.md`.

### `POST /api/launch/{jeton}/medailles` → 200
Corps `{ "medaille": "<libellé>" }` : médaille demandée par l'interactif (listée dans `attribuables` de ses règles).
401 `NON_IDENTIFIE` sans visiteur rattaché, 409 `DEJA_RATTACHE` si le jeton visiteur désigne un autre joueur,
400 `VALIDATION`, 404 `MEDAILLE_INCONNUE`, 403 `MEDAILLE_NON_ATTRIBUABLE`. Côté JS : `ctx.medailles()` et `ctx.demanderMedaille(libelle)` (voir
`docs/projet/gamification.md`).

## 3. Temps réel (Mercure, intégré à FrankenPHP, #95)

**Enveloppe unique** de toute publication (service `App\TempsReel\TempsReel`) :

```json
{ "id": "urn:uuid:…", "type": "partie.etat", "version": 1, "date": "2026-11-28T20:56:57.806+00:00", "donnees": { … } }
```

`id` est aussi l'identifiant SSE de l'événement (`Last-Event-ID`) ; `date` = heure du serveur (ms) ; `donnees` est
toujours un objet. Une indisponibilité du hub ne fait jamais échouer une requête (publication journalisée, ignorée).

| Topic | Canal | `type` → `donnees` | Abonnés |
|---|---|---|---|
| `/navinum/parcours-interactif/{id}/config` | privé | `config` → `{ config }` à chaque enregistrement (parcours, ou configuration de l'interactif) ; `…/config/sur-place` pour un lancement sur place (exposition #313, ou écran du musée #5) : prendre l'adresse donnée par `mercure.topics.config` | l'interactif lancé (`ctx.onConfigChange`), jeton du contexte de lancement |
| `/navinum/parties/{sha256 du nom du groupe}` | privé | `partie.etat` → `{ session }` à chaque changement (lobby, démarrage, scores, départ) ; `session.debut` = début absolu (ms) ; `partie.signal` → `{ joueur, type, donnees }` (signal éphémère d'un joueur, #255) | joueurs du groupe, jeton remis par `create`/`join` |
| `/navinum/parcours/{id}/events` | privé | `interactif.evenement` → `{ interactif, placement, type, score, session, at }` (sans identité visiteur) | page du parcours dans l'admin (jeton remis à la page, suivi par la librairie) |
| `/navinum/poste/{id}` | privé | `session.fermee` → `{ motif }`, `autre_ecran` ou `terminee`, sans identité (#5) | pages et jeux ouverts sur cet écran du musée, jeton de `ctx.poste.mercure` ou de `POST /api/poste/session` |
| `/navinum/presence` | privé | `presence.nombres` → `{ musee, expositions: { id: n }, interactifs: { id: n }, etapes: { id: n }, parties, partiesParEtape: { id: n } }` quand les nombres changent (lus toutes les 15 s), jamais de donnée personnelle (#400) | pages du portail et des jeux, jeton de `POST /api/portail/presence/abonnement` (qui porte le visiteur et le lieu ; l'étape vient du jeton de lancement, `lancement` dans le corps, #703 : la page compte parmi les présents) |

**Canaux privés.** Les publications privées ne vont qu'aux abonnés munis d'un jeton d'abonnement (JWT signé par
Navinum, limité aux topics de l'abonnement, sans droit de publication). L'API le remet dans un bloc `mercure` :
`{ hub, jeton, expire, topics }`. La librairie l'envoie au hub dans l'en-tête `Authorization: Bearer …` (lecteur SSE
sur `fetch`), jamais dans l'URL ni dans un cookie (plusieurs parties possibles par onglet).

- Joueur (#58) : chaque appel `/api/session/…` porte le jeton visiteur du joueur (`Authorization: Bearer nvv2.…`) ;
  le joueur est ce visiteur, `playerName` (create, join) n'est que son libellé, unique dans le groupe (409
  `NOM_DEJA_PRIS`). Sans jeton : 401 `NON_IDENTIFIE`. `GET /api/session/{id}`, `fin`, `abonnement` : joueurs seulement
  (403 `NON_AUTORISE`). L'état publié ne contient jamais l'identifiant des visiteurs.
- Partie = **interactif + nom du groupe** (#146) : `create` / `join` désignent l'interactif (`launchToken`, sinon
  `interactif`) ; la partie le retient (`session.interactif`) ; les appels suivants le repassent en paramètre d'URL
  `?interactif=<id>` (sans : partie du nom seul).
- Partie : `POST /api/session/create`, `POST /api/session/{id}/join` et `POST /api/session/code/{code}/join` →
  `{ sessionId, session, mercure }` (jeton de 4 h, payload `{ joueur }`) ; renouvellement :
  `POST /api/session/{id}/abonnement` → `{ mercure }` ;
  403 `NON_AUTORISE` si le joueur n'est pas dans le groupe, 404 `SESSION_INTROUVABLE`, 401 `NON_IDENTIFIE`.
- Groupe (#105) : chaque partie a un `code` (4 caractères sans 0, O, 1 ni I, #426) et un `nom` affiché (généré s'il manque). `create` avec
  `prive: true` → groupe **privé**, identifiant `sessionId` = `#<code>`, rejoint **par code seulement**
  (`join` par nom : 404 `SESSION_INTROUVABLE`) ; groupe public : identifiant = nom, rejoint par nom ou code. Hôte
  (leader), dans le lobby : `POST /api/session/{id}/reglages` `{ nom?, options? }` et `POST /api/session/{id}/exclure`
  `{ joueur }` (403 `NON_LEADER`, 409 `PARTIE_DEMARREE`) ; un joueur exclu : 403 `EXCLU`. L'état publié porte `code`,
  `nom`, `prive`, `options`, `exclusions` (noms), jamais les visiteurs exclus. Lien d'invitation : page de l'interactif
  + `?nvgroupe=<code>` (sans `nv`).
- Niveau de difficulté (#571, `x-navinum.difficultes`) : l'état publié porte `difficulte: { id, figee }` (absent si le
  jeu ne déclare pas de niveaux), au départ le niveau par défaut du placement de l'hôte. L'hôte le règle par
  `POST /api/session/{id}/reglages` `{ difficulte?, figer? }`, dans le lobby **ou partie démarrée**, tant que `figee` est
  faux ; figé par `figer: true` ou au lancement de la première épreuve. Erreurs : 400 `DIFFICULTE_INVALIDE` (niveau non
  proposé, jeu sans niveaux), 409 `DIFFICULTE_FIGEE`, 403 `NON_LEADER`, 409 `PARTIE_TERMINEE`, 409 `PARTIE_DEMARREE`
  (autre réglage dans le même corps après le départ).
- **Étape d'une partie** (#591, `App\Partie\EtapePartie`) : toute entrée (`create` d'un groupe public ouvert, `join` par
  nom ou code, partie ouverte, invitation, retour) compare l'étape de la page (`launchToken`, sinon `interactif` : hors
  étape) à celle de la partie. Même étape : rien ne change. Sinon **409 `AUTRE_ETAPE`**
  `{ error, code, etape, lancement: { url, expiresAt } }`, sans rien enregistrer ni publier (une invitation reste
  valable) : `lancement.url` est un lancement **au nom de ce joueur** pour l'étape de la partie, rendu à lui seul, jamais
  gardé dans la partie ni publié. `sessionId` en plus s'il est déjà joueur de la partie. **409 `ETAPE_INACCESSIBLE`**, sans
  lancement, si l'étape a été supprimée, n'est dans aucune exposition ouverte, si son jeu ne se lance pas, ou si la page ou
  l'étape est en mode borne. Lancements limités par visiteur (`limiter.lancement_portail`, 429 `TROP_DE_TENTATIVES`). Un
  appel sans `launchToken` ni `interactif` n'est pas contrôlé (page inconnue) ; la librairie envoie toujours l'un des deux.
- Paramètre **`nventree`** (librairie seulement, #591) : ajouté à `lancement.url` pour finir l'entrée dans la nouvelle page
  (`code:<code>`, `invitation:<id>`, `groupe:<nom>`, `ouverte:<id>`, `reprise`), lu une fois par `partie.reprendre()` puis retiré de
  l'adresse ; jamais dans un lien partagé.
- Paramètre **`nvouverte`** (#499) : `?nvouverte=<id>` (24 caractères hexadécimaux) désigne une partie ouverte. La présentation
  du jeu sur le portail (« Rejoindre la partie ») le transmet à l'adresse de lancement ; `partie.reprendre()` y fait entrer le joueur
  (`POST /api/session/ouverte/{id}/join`), puis le retire de l'adresse. Jamais dans un lien d'invitation.
  Ouvert sans joueur, le jeu demande la connexion ; au retour, l'adresse garde ce paramètre, comme `nvgroupe` (#503).
- « Nouvelle partie » (#540) : le portail ajoute `nvnouvelle=1` à l'adresse de lancement d'une étape en cours ; la
  librairie (`partie.reprendre()`) quitte alors la partie gardée sur l'appareil au lieu d'y revenir, et retire le
  paramètre de l'adresse (`api.multijoueur.nouvellePartieDemandee()` le donne au jeu). Délai d'inactivité :
  `x-navinum.retour.inactivite` (s, 15 par défaut, lu par la librairie seulement). Si un coéquipier joue encore dans la
  partie gardée, elle n'est pas quittée tout de suite : l'entrée commune prévient d'abord (#842).
- Places (#426) : `x-navinum.joueurs` `{ min, max, seul }` à la racine du `configSchema` ; l'état publié porte
  `maxPlayers` (`max` réduit par `joueursMax` du lancement), `minPlayers` et `seul`. `POST /api/session/{id}/start` sous
  le minimum : 409 `JOUEURS_INSUFFISANTS` (une partie d'un seul joueur se lance si `seul`).
- Journal du navigateur (#425) : `POST /api/session/{id}/journal` `{ evenements: [{ evenement, date, donnees? }] }`
  → 202 `{ recus }`, écrit dans le journal `temps_reel` du serveur (rien en base) avec le code de la partie, le pseudo
  du joueur (tiré de son jeton) et l'en-tête `X-Navinum-Connexion`. Joueurs seulement (403 `NON_AUTORISE`) ; 50
  événements au plus, `evenement` `^[a-z][a-z0-9._-]{0,47}$` (sinon ignoré), `date` en ms (horloge commune ; hors de
  15 min avant à 1 min après l'heure du serveur : heure de réception), `donnees` ≤ 512 octets en JSON (sinon omises),
  corps ≤ 32 Ko (400 `VALIDATION`) ; 30 envois par minute et par visiteur (429 `TROP_DE_REQUETES`). Envoyé par
  `api.tempsReel.journal`.
- Signaux éphémères (#255) : `POST /api/session/{id}/signal` `{ type, donnees }` → 202, publié aux joueurs
  (`partie.signal` → `{ joueur, type, donnees }`, `joueur` = libellé, jamais l'identifiant du visiteur), **rien n'est
  gardé** (ni en base, ni dans l'état). Joueurs seulement (403 `NON_AUTORISE`) ; `type` `^[a-z][a-z0-9._-]{0,31}$`,
  `donnees` JSON ≤ 512 octets (400 `VALIDATION`). Débit par joueur : un signal par `session.signaux.intervalle` ms
  (racine du `configSchema` : `"x-navinum": { "signaux": { "intervalle": 250 } }`, 250 par défaut, borné par
  `PARTIE_SIGNAL_INTERVALLE_MIN` du serveur, 100 par défaut, et 60 000), rafale de 3 tolérée ; au-delà 429
  `TROP_DE_REQUETES`, le signal est ignoré, les autres routes ne sont pas touchées.
- Bot du joueur seul (#332) : déclaré à la racine du `configSchema` (`"x-navinum": { "bot": { "mode": "navigateur",
  "noms", "niveaux", "defaut", "champ" } }` ; `mode: "serveur"` refusé à l'import tant qu'il n'existe pas). Au départ
  d'une partie d'un seul joueur présent, l'état porte `bots: [{ id, name, bot: true, niveau, score, pilotePar }]`
  (jamais dans `players`). Au nom du bot : `POST /score` `{ score, bot }` et `POST /signal` `{ type, donnees, bot }`
  (publié `{ joueur: <libellé du bot>, type, donnees, bot }`), réservés au joueur qui l'anime (403 `NON_AUTORISE`).
  Un bot n'est jamais crédité (XP, médailles, mémoire, `joueurs` des événements).
- Messages vocaux (#265) : `POST /api/session/{id}/vocal` (multipart `fichier`, `duree` en ms, `launchToken` ou
  `interactif`) → 201 `{ url, duree }`, publié aux joueurs (`partie.vocal` → `{ joueur, url, duree }`). Partie en
  cours d'au moins deux joueurs, joueurs seulement (403 `NON_AUTORISE`, 409 `PARTIE_TERMINEE`) ; WebM, Ogg ou MP4 reconnu au contenu, durée
  ≤ maximum du jeu (`"x-navinum": { "vocal": { "duree": 20 } }`, 30 s au plus) + 1 s, taille ≤ 480 000 octets et
  cohérente avec la durée (400 `VALIDATION`) ; un message toutes les 3 s par joueur dans la partie et par visiteur toutes parties
  confondues, place du serveur limitée (429 `TROP_DE_REQUETES`).
  Désactivés par `"x-navinum": { "vocal": false }`, ou par la configuration (`vocal: false`), et en mode borne.
  `GET /api/session/{id}/vocal/{fichier}` (joueurs seulement, jamais mis en cache) ; `POST …/{fichier}/signaler` → 202.
  Fichiers effacés dès que la partie n'est plus en cours ; 60 au plus par partie (les plus anciens sont effacés : 404).
  La session porte `vocal` → `{ actif, duree }` (s) pour régler le bouton ; librairie : module `api.voix` (0.48.0).
- Essai de réglages non enregistrés (admin, #824) : `mercure` est `null`, le lancement garde les réglages essayés, une heure.
- Lancement : `mercure.jeton` valable jusqu'à l'expiration du lancement.

**Reprise après coupure.** Le hub garde un historique borné (transport bolt, 5 000 événements) ; à la reconnexion, la
librairie renvoie `Last-Event-ID` et le hub rejoue ce qui a été manqué ; elle relit aussi l'état complet
(`GET /api/session/{id}`) à chaque (re)connexion.

**Présence.** Le jeton d'une partie autorise aussi `GET <hub>/subscriptions/{topic encodé}` et le sélecteur
`/.well-known/mercure/subscriptions/{topic encodé}{/subscriber}` (arrivées et départs en direct) ; chaque abonnement
porte le `payload` du jeton (`{ joueur }`). Jamais la présence d'un autre topic (401).

**Horloge commune.** `GET /api/horloge` (public, `no-store`) → `{ "maintenant": 1795899417806, "date": "…" }`.
Les échéances sont publiées en absolu (ms ou ISO 8601) ; la librairie corrige le décalage de l'appareil
(`api.horloge.synchroniser()`, `restant(echeance)`, `ecoule(instant)`).

## 3 bis. Secrets et épreuves (#98, #100, #149)

Champs `"format": "navinum-media"` (#148) : image de la médiathèque choisie dans l'admin ; dans `config`, adresse
absolue (`https://<navinum>/medias/…`). Image livrée avec le jeu (#183) : la valeur enregistrée est un chemin relatif
au dossier de l'interactif hébergé (`images/x.jpg`, souvent la valeur par défaut du manifeste) ; dans `config`, elle
devient l'adresse absolue du fichier sur le domaine des interactifs : `<INTERACTIFS_URL>/interactifs/<id>/images/x.jpg`.
Dans les deux cas, le jeu la charge telle quelle. Une valeur vide reste vide.

Champs `"format": "navinum-texte"` (#578) : texte mis en forme, déjà nettoyé (`p`, `br`, `strong`, `em`, `ul`, `ol`, `li`,
`<img data-media="<identifiant>" alt="…">`). L'adresse de chaque image est dans `medias`, à côté de `config` : au
lancement, dans `GET /api/interactifs/{id}/configuration` et dans l'événement `config` (`donnees` : `{ config, medias }`).
À afficher avec `api.texte` de la librairie, jamais avec `innerHTML`.

Indications pour l'admin (#410) : `x-navinum.ui.onglets` (`[{ id, titre, champs }]`, à la racine du `configSchema`)
range les champs de premier niveau en onglets du formulaire de configuration ; elles ne changent rien à `config` (les
clés restent au même niveau). Réglages communs fournis par Navinum même si le jeu ne les déclare pas, et donc
présents dans `config` quand l'admin les règle : `bandeau` (tous les jeux), `modeBorne` (interactif seulement : dans une
exposition, son mode décide, #313), `joueursMax`
(`x-navinum.joueurs`), le champ du bot (`x-navinum.bot.champ`), les niveaux de difficulté proposés et par défaut
(`x-navinum.difficultes.champs`, `niveauxProposes` et `niveauParDefaut` si absent, #570), `vocal` (`x-navinum.vocal`).
Une déclaration
d'onglets fautive est refusée à l'import ; voir `docs/projet/kit-developpeur.md`, « Le manifeste ». Sur un champ,
`x-navinum.ui.replie` (liste repliée, résumé par élément), `ordre`, `aide` (#465),
`avance`, `resume`, `designe`, `depart` et `images` (#822) ne changent que le formulaire de l'admin, jamais `config`.

Scène du portail (#597) : `x-navinum.scene`, à la racine du `configSchema`, est lue par le portail seulement ; elle ne change
rien au lancement ni à `config`. Format et contrôles : `docs/projet/kit-developpeur.md`, « Le manifeste ».

Niveaux de difficulté (#706) : le contexte porte `niveaux`, `{ "<id du niveau>": { "texte": "…", "image": { … } | null } }`, plus `nom` et `duree` si la fiche du jeu en donne pour ce contenu (#760) : la phrase et
l'image de chaque niveau pour cette étape (phrase du musée, sinon `x-navinum.fiche.niveaux` du jeu) ; vide si rien n'est réglé. La
librairie les rend dans `api.difficultes`.

Éditeur du jeu (#411) : `x-navinum.editeur` (`{ "page": "editeur/index.html" }`, à la racine du `configSchema`)
(`"secrets": true` facultatif, #412 : la page reçoit les secrets en clair) déclare une page du build ouverte par
l'admin dans l'onglet « Éditeur du jeu », qui propose la configuration par
`api.editeur` ; ne change rien au lancement ni à `config`. Voir `docs/projet/kit-developpeur.md`, « Éditeur du jeu
dans l'admin ».

Aperçu du jeu (#580) : `x-navinum.apercu` (`{ "page": "apercu.html", "onglets": ["textes"] }`, à la racine du `configSchema`,
`onglets` facultatif) déclare une page du build montrée par l'admin à côté du formulaire, par `api.apercu` ; ne change rien au
lancement ni à `config`.

Champs `x-navinum.secret` du schéma : absents de `config` (lancement, `GET /api/interactifs/{id}/configuration`, mises à
jour à chaud). Le serveur seul les compare. Mécanique commune à tous les interactifs (`App\Partie\Epreuve\…`), réglée par
`x-navinum.epreuve` du secret : `partage` (défaut `true`), `essais` (défaut illimité), `nombre` (pointeur ou entier),
`mode` et `duree` (pointeurs, défauts `/mode` et `/duree`), `requiert` (#256 : `true` ou nom du champ de chaque élément
qui liste les éléments à régler avant lui, par identifiant — champ `identifiant`, défaut `id` — ou par rang ; entrées
inconnues ou en cycle ignorées), `conjoint` (#258 : `{ joueurs, fenetre, delai?, champ? }`, voir plus bas), `indices` (#259 : nom du champ des
indices texte, ou `{ champ?, equipe? }`, défaut champ `indices`), `tirage` (#345 : `{ lots, propositions?, distinct? }`),
`passer` (#345 : `true`) et `limite` (#586 : `{ duree, tolerance? }`), voir plus bas.

- `POST /api/session/create` et `/join` acceptent `interactif` (id, mode autonome) en plus de `launchToken` : la partie
  retient `source` (`{ lancement: <id> }` ou `{ interactif: <id> }`, jamais le jeton).
- Réglages gardés (#821) : au départ, la partie garde sa configuration jusqu'à sa fin et porte leur clé, `session.reglages` (absente dans le
  lobby). `?reglages=<clé>` sur `GET /api/launch/{jeton}` ou `GET /api/interactifs/{id}/configuration` rend `config` et `medias` de cette
  partie tant qu'elle est en cours (même interactif, même étape), avec `reglages: <clé>` ; sinon la configuration du moment et `reglages: null`.
- `POST /api/session/{id}/start` `{ variante?, epreuve? }` (leader) : `variante` libre (texte, facultatif) ; `epreuve` =
  pointeur JSON vers un secret vérifiable, ou vers une liste dont chaque élément a un champ secret vérifiable, sinon 400
  `VALIDATION`. La partie reçoit `epreuve = { cle, total, mode, partage, essais, echeance, resolus, fin, resultat,
  gagnant }` (`echeance` en ms, horloge du serveur) et chaque joueur `erreurs`, `indices`, `resolus`, `essais`.
- `POST /api/session/{id}/verifier` `{ reponse, element? }` → `{ juste, deja, index, revele, session }` : `element` vise
  un élément (hors épreuve : 400 `VALIDATION`), sinon la réponse vaut pour n'importe lequel. `element` est
  obligatoire quand chaque joueur a ses propres essais ou son propre temps par élément (#590, `partage: false` avec
  `essais` ou `limite`) : 400 `VALIDATION` sans lui, rien n'est compté. Faux : `erreurs` +1 (et un
  essai de l'élément visé) ; trouvé : `score` +1 ; `revele` donné une fois l'élément réglé pour le joueur (trouvé ou
  essais épuisés), publié à tout le groupe si l'épreuve est partagée ; `deja` : rien ne change. Tout réglé → fin.
- Dépendances (#256) : la partie reçoit `epreuve.requiert` (objet rang → rangs requis, seulement s'il y en a) et l'état
  publié donne à chaque joueur `verrouilles` (rangs encore fermés pour lui : un prérequis n'est pas réglé, trouvé ou
  essais épuisés). `verifier` visant un élément verrouillé → 409 `VERROUILLE` ; sans élément visé, un élément
  verrouillé n'est jamais désigné ; la réponse porte `debloques` (rangs que cette réponse ouvre pour le joueur) ;
  `indice` ignore les éléments verrouillés. Les déblocages sont publiés au groupe (`partie.etat`).
- Éléments conjoints (#258) : `conjoint: { joueurs (≥ 2), fenetre (ms, > 0), delai? (ms, défaut min(1000, fenetre/2)),
  champ? }` ; avec `champ`, seuls les éléments dont ce champ vaut `true` (ou un entier ≥ 2, qui remplace `joueurs`)
  sont conjoints, sinon tous ; réglages invalides : option ignorée. La partie reçoit `epreuve.conjoint = { fenetre,
  delai, joueurs: { rang: requis } }` et `epreuve.attentes` (rang → `[{ joueur, a }]`, gardé dans la partie en base ; `joueur` : rang du joueur dans l'état publié).
  L'activation d'un joueur parti (sorti, ou page fermée) ne compte plus ; revenu dans la fenêtre, il la retrouve (#628).
  Une bonne réponse à un élément conjoint est une **activation** (horloge du serveur) : celles sorties de la fenêtre
  sont oubliées ; un joueur déjà compté dans la fenêtre ne compte pas à nouveau, sauf si le groupe compte moins de
  joueurs que requis (dont le solo) et que sa dernière activation date d'au moins `delai` ms. Tant qu'il en manque :
  `{ juste: true, revele: null, debloques: [], attente, session }` ; la dernière trouve l'élément (réponse habituelle,
  avec `attente`). `attente = { index, joueur, prets, requis, joueurs, compte, expire }` (`expire` : heure où la plus
  ancienne activation sort de la fenêtre, null une fois trouvé), publiée `epreuve.attente` au groupe à chaque
  activation. Réponses fausses comptées comme d'habitude ; après la fin : 409 `PARTIE_TERMINEE`.
- `POST /api/session/{id}/indice` `{ element? }` ; `indices` +1 du joueur. Deux formes :
  - texte (#259) : l'élément porte une liste d'indices **secrète** (tout le secret, ou champ `x-navinum.secret` des
    éléments d'une liste publique ; non secrète : ignorée) → `{ indice: { texte, rang, reste, index }, session }`
    (`rang` 1 pour le premier), révélés un par un, jamais avant la demande ; plus d'indice : 409 `CONFLIT`. Sans
    `equipe` : progression du joueur (`players[].indicesVus`, rang → nombre). `equipe: true` dans une épreuve
    partagée : progression commune, textes révélés gardés dans `epreuve.indices` (rang → `[{ texte, joueur, a, reste }]`, `reste` : indices encore disponibles),
    publiés `partie.etat` ;
  - zone (comparateur `zone`) : `{ indice: { x, y, r, index }, session }` (zone élargie autour du visé, ou du premier
    élément non réglé). Sans `element` : zone si possible, sinon texte du premier élément non réglé qui en a encore.
  Élément inconnu : 400 `VALIDATION` ; verrouillé : 409 `VERROUILLE` ; réglé ou sans indice : 409 `CONFLIT`.
- Tirage par lots (#345) : `tirage.lots` = pointeur vers une liste d'entiers ≥ 1, ou la liste. Au `start`, le serveur
  tire au hasard (générateur sûr), sans remise, autant d'éléments que la somme des lots : `epreuve.lots =
  [{ elements: [rangs] }]` (rangs dans la liste de la configuration, ordre tiré), `total` = la somme. Seuls ces
  éléments sont joués : `verifier`, `indice` et `passer` visant un autre rang → 400 `VALIDATION` ; une réponse sans
  `element` ne le désigne jamais ; un prérequis (`requiert`) non tiré ne verrouille rien. `propositions: true`
  (comparateur `egalite`) : chaque lot porte aussi `propositions`, les bonnes réponses de ses éléments (première
  valeur acceptée) mélangées à part. `distinct` : `true` (bonne réponse, comparée comme `egalite`) ou nom d'un champ des
  éléments : jamais deux éléments de même valeur dans un lot. Lots invalides, somme supérieure au nombre d'éléments,
  propositions sans comparateur `egalite` ou répartition distincte impossible : `start` → 400 `VALIDATION`
  (« Tirage impossible »), la partie reste dans le lobby.
- `POST /api/session/{id}/passer` `{ elements: [rangs] }` (#345, `passer: true`, joueur du groupe) → `{ passes, revele,
  session }` : les éléments sont réglés **sans point**, pour tout le groupe dans une épreuve partagée
  (`epreuve.passes`, rang → `{ joueur, a, revele }`), sinon pour le joueur (`players[].resolus` et `players[].passes`).
  `passes` : rangs réglés par cet appel (déjà réglés : ignorés) ; `revele` : rang → champs publics. La partie reçoit
  `epreuve.passer = true` et `epreuve.passes = {}` au `start`. Fin quand tous les éléments joués sont trouvés ou passés ;
  coopératif : `gagne` seulement si tout est **trouvé**. Option absente : 409 `CONFLIT` ; liste vide ou mal formée,
  rang hors partie : 400 `VALIDATION` ; élément verrouillé : 409 `VERROUILLE` ; après la fin : 409 `PARTIE_TERMINEE`.
- `POST /api/session/{id}/commencer` `{ element }` (#566, joueur du groupe) → `{ element, debut, ecoule }` : l'élément est
  montré au joueur. Le serveur garde l'heure du premier appel, par joueur et par élément (`debut`, ms) ; les suivants la
  rendent inchangée, avec le temps passé depuis (`ecoule`, ms). Rien n'est publié au groupe, et les débuts ne sont pas
  dans l'état de la partie. Élément hors partie ou mal formé : 400 `VALIDATION` ;
  verrouillé : 409 `VERROUILLE` ; après la fin : 409 `PARTIE_TERMINEE`.
- Activité (#850) : `activite: { champ, valeur, dureeMin }` dans `x-navinum.epreuve` ; est une activité tout élément dont le champ `champ` vaut
  `valeur`. Fixé au `start` : la partie reçoit `epreuve.activites` (rang → durée la plus courte, ms). `commencer` : chaque appel est un nouvel essai,
  `debut` repart de zéro. `verifier` : `{ element, reponse: true }` = réussie, toute autre réponse = essai perdu (200, `juste: false`) ; la `solution` de
  l'élément est ignorée, et `essais` comme `limite` ne s'appliquent pas à une activité. 409 `VERROUILLE` si un élément d'avant n'est pas réglé (aussi pour `commencer` et `passer`), 409 `ELEMENT_NON_COMMENCE` sans essai commencé, 409 `TROP_TOT`
  `{ error, code, attendre }` (ms) avant `dureeMin` : rien ne change. `passer` est permis pour une activité même sans l'option `passer`.
- Temps limité par élément (#586) : `limite.duree` et `limite.tolerance`, en secondes (nombre ou pointeur ; tolérance 3 par
  défaut, 30 au plus ; durée absente ou 0 : pas de limite ; épreuve partagée : ignorée). Fixé au `start` : la partie
  reçoit `epreuve.limite` (secondes). `verifier` compte alors le temps depuis
  `commencer`, à l'heure du serveur. Dans la durée et la tolérance : réponse habituelle. Après : 409 `TEMPS_ECOULE`
  `{ error, code, index, revele, session }`, l'élément est réglé sans point (`erreurs` +1), l'épreuve se termine si tout
  est réglé ; le même envoi répété rend la même erreur, sans rien recompter. `reponse: null` (temps écoulé dit par le jeu) :
  élément réglé, 200, à tout moment. Élément pas encore commencé : 409 `ELEMENT_NON_COMMENCE`, rien ne change.
- `POST /api/session/{id}/fin` : à l'échéance, termine la partie (sans effet avant) ; appelé par la librairie.
- `POST /score` refusé pendant une épreuve (409 `SCORE_REFUSE`) : le serveur tient le score.
- Course : meilleur score gagnant (égalité : aucun ; sans partage, le premier qui trouve tout termine) ; coopératif :
  `resultat` `gagne` ou `perdu`. Après la fin ou l'échéance : 409 `PARTIE_TERMINEE`. Joueur hors du groupe : 403
  `NON_AUTORISE`. Sans partage, quand le dernier joueur attendu s'en va (#609), l'épreuve finit pour ceux qui ont fini leur
  part : tout de suite après `leave`, ou une fois le délai de retour passé après `leave` avec `revenir`.
- Retour (#276) : `POST /api/session/{id}/leave` avec `{ revenir: true }` (page fermée) garde le joueur d'une partie en
  cours (`players[].parti: true`, rang, libellé et score conservés) pendant `session.retour.delai` secondes
  (`x-navinum.retour.delai` à la racine du `configSchema`, défaut 120, 0..900 ; partie lancée par un seul joueur : `x-navinum.retour.seul`,
  jusqu'à 169200, publié `retour: { delai, seul: true }`, #809) ; sans `revenir`, ou hors d'une partie
  en cours, il est retiré ; exception (#609) : un joueur qui a fini sa part d'une épreuve sans partage que d'autres jouent
  encore reste au classement (`parti: true`), sans pouvoir revenir ; épreuves enchaînées : retiré à la suivante. `join` (nom ou code) par le même visiteur pendant le délai → 200, sa place ; après, ou autre
  visiteur → 409 `PARTIE_EN_COURS`. `{ reprendre: true }` dans `join` : partie finie ou abandonnée → 404
  `SESSION_INTROUVABLE` (aucun nouveau lobby). Mode borne : pas de retour (visiteur non gardé).
- État partagé (#256) : `GET /api/session/{id}/etat` → `{ etat, version }` (`null`, 0 au départ) ; `PUT` même chemin
  `{ etat, version }` → `{ etat, version: version + 1 }`, publié `partie.etat-partage` → `{ etat, version, joueur }`.
  `version` obligatoire (400 `VALIDATION` sinon), égale à la version courante (409 `CONFLIT` sinon : relire) ; `etat`
  JSON quelconque, 16 384 octets au plus (400 `VALIDATION`) ; lobby ou partie en cours (409 `PARTIE_TERMINEE` après).
  Joueurs de la partie seulement (401 `NON_IDENTIFIE`, 403 `NON_AUTORISE`). Hors de l'état de la partie
  (`GET /api/session/{id}`, `partie.etat`) ; effacé avec la partie, vide dans un nouveau lobby.
- Informations réparties (#257) : chaque liste secrète déclarée `x-navinum.repartition` (`true` ou `{ absence: N }`,
  secondes, défaut 30) est répartie au `start` (tourniquet sur les joueurs, dans l'ordre de la configuration ;
  élément = son pointeur JSON). `GET /api/session/{id}/part` → `{ part: [{ element, valeur }], partages }`, au seul
  joueur qui la demande ; avant de répondre, le serveur lit la présence du canal (API des abonnements du hub) et
  redistribue la part des joueurs absents depuis N secondes (et, au `leave`, celle du joueur parti) au joueur présent
  qui en détient le moins ; `partie.part` → `{ joueurs }` (noms, sans contenu) prévient ceux dont la part change.
  `POST /api/session/{id}/partager` `{ element }` → `{ partage: { element, joueur, valeur, a }, session }` : élément de
  sa part seulement (403 `NON_AUTORISE`), partie en cours (409 `PARTIE_TERMINEE`) ; publié `partie.etat`. L'état
  publié ne porte que `repartition = { total, absence, partages }`, jamais qui détient quoi.
- Épreuves enchaînées (#467) : `"x-navinum": { "partie": { "enchainement": true } }` à la racine du `configSchema`
  (sinon rien ne change). La partie porte `enchainement: true` dès le lobby. La fin d'une épreuve (tout réglé,
  échéance) fige l'épreuve (`epreuve.fin`, `resultat`, `gagnant`, scores) **sans terminer la partie** : `status` reste
  `playing` (joueurs, présence, signaux, état partagé, messages vocaux, retour gardés) ; `verifier`, `indice`,
  `passer` → 409 `PARTIE_TERMINEE` jusqu'à l'épreuve suivante. `epreuve.rang` (1 pour la première) et `epreuve.debut`
  (ms) sont posés à chaque épreuve.
  - `POST /api/session/{id}/epreuve` `{ epreuve, variante? }` (leader) → `{ status, session }`, publié `partie.etat` :
    la nouvelle épreuve est résolue comme au `start` (tirage compris) ; `score`, `erreurs`, `indices`, `resolus`,
    `essais`, `indicesVus`, `passes`, `debuts` des joueurs et la répartition (#257) repartent de zéro ; `rang` +1 ; l'épreuve
    terminée rejoint `session.epreuves` (`[{ rang, cle, resultat, gagnant, fin, scores: { libellé: score } }]`, 50 au
    plus). Une épreuve échue est terminée d'abord. Erreurs : 409 `EPREUVE_EN_COURS` (la précédente n'est pas finie),
    403 `NON_LEADER`, 409 `ENCHAINEMENT_NON_DECLARE`, 409 `PARTIE_TERMINEE` (lobby, partie finie ou abandonnée),
    400 `VALIDATION` (pointeur ou variante).
  - `POST /api/session/{id}/terminer` (leader) → `{ status, session }` : l'épreuve en cours est terminée (résultat
    décidé par le serveur), puis `status: finished`. Mêmes erreurs (sans `EPREUVE_EN_COURS`). Sans appel, la partie
    s'arrête après le délai d'abandon habituel (15 min sans activité).
  - Reprise (`join` avec `reprendre: true`) : l'état rendu porte l'épreuve en cours, son rang et `epreuves`.
- Gamification (seules ces valeurs comptent pour les récompenses, #477) : avec `scoreSession`, `score`, `total`, `trouvesEquipe`, `erreurs`, `indices`, `mode`, `victoire`,
  `termine`, `duree`, `joueurs`, `epreuveRang`, `difficulte` (#571, null sans niveaux
  déclarés) sont repris de la partie, et les seuils `medailles.*` de la configuration du lancement. Partie sans
  épreuve : seuls `score` et `difficulte` sont contrôlés (`total` null, `victoire` false). Épreuves enchaînées :
  valeurs de l'épreuve **en cours ou juste terminée** (`duree` depuis son début) ; le jeu envoie l'événement de fin
  d'épreuve avant de lancer la suivante.
- `gagnant` : si l'événement en envoie un, le serveur le remplace par celui qu'il a calculé à la fin de l'épreuve (#629). Le jeu
  n'attend donc pas la fin pour envoyer son résultat.

## 4. Côté interactif (librairie `@navinum/api`)

```js
const api = new NavinumAPI();
const { config, ctx } = await api.configuration.charger(); // lancé : ctx.config ; autonome : GET /api/interactifs/{id}/configuration (#97)
await ctx?.track('quiz.completed', { score: 8 });
```
