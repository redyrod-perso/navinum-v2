# Navinum API Client

Librairie JavaScript complète pour interagir avec les APIs Symfony de Navinum. Supporte tous les interactifs (quiz, jeux, parcours, etc.) avec gestion des erreurs, retry automatique et mode debug.

> **Principe : c'est le seul point d'accès d'un interactif à Navinum.** API REST, temps réel (Mercure),
> identification du joueur, lancement et configuration passent tous par cette librairie. Un interactif ne fait
> **jamais** de `fetch`, d'`EventSource` ni de `localStorage` direct (la CI de Navinum le vérifie). C'est ce qui
> permet aux développeurs tiers de créer un interactif sans connaître les détails de l'API, et à Navinum de faire
> évoluer ces détails (authentification OAuth / RFID, nouveaux endpoints) sans casser les interactifs.

> **Référence complète** (toutes les classes et méthodes, générée depuis les commentaires) : servie par Navinum à
> `/docs/librairie/index.html`, régénérée par `npm run doc`. Pour créer un interactif, partir du guide
> `docs/projet/kit-developpeur.md` et du modèle `interactifs/modele`.

---

## Table des matières

- [Installation](#installation)
- [Quick Start](#quick-start)
- [API Usage](#api-usage)
- [Modules réutilisables](#modules-réutilisables)
- [Référence des exports](#référence-des-exports)
- [Authentification des joueurs](#authentification-des-joueurs)
- [Niveaux de difficulté](#niveaux-de-difficulté)
- [Mémoire du joueur](#mémoire-du-joueur)
- [Écrans déjà vus](#écrans-déjà-vus)
- [Ressources lourdes](#ressources-lourdes)
- [Gamification](#gamification)
- [Avatar du joueur](#avatar-du-joueur)
- [Multijoueur](#multijoueur)
- [En-tête commun](#en-tête-commun)
- [Coins Navinum](#coins-navinum)
- [Commandes de déplacement](#commandes-de-déplacement)
- [Accessibilité](#accessibilité)
- [Badges](#badges)
- [Écran du musée](#écran-du-musée)
- [Score arcade](#score-arcade)
- [Temps réel](#temps-réel)
- [Gestion des erreurs](#gestion-des-erreurs)
- [Configuration avancée](#configuration-avancée)
- [Exemples réels](#exemples-réels)
- [Développement](#développement)
- [Contribuer](#contribuer)

---

## Installation

### Méthode 1 : Inclusion directe dans le HTML (Recommandé pour le développement)

```html
<!DOCTYPE html>
<html>
<head>
    <title>Mon Interactif</title>
</head>
<body>
    <!-- Incluez la librairie avant votre code -->
    <script src="/build/navinum-api.js"></script>

    <script>
        // La classe NavinumAPI est maintenant disponible globalement
        const api = new NavinumAPI({
            debug: true
        });

        // Utiliser l'API
        api.sessions.create({ playerName: 'Alice' })
            .then(data => console.log('Session créée:', data))
            .catch(err => console.error('Erreur:', err));
    </script>
</body>
</html>
```

### Méthode 2 : Build depuis les sources

```bash
# 1. Aller dans le dossier de la librairie
cd assets/lib/navinum-api

# 2. Installer les dépendances
npm install

# 3. Builder la librairie
npm run build          # Build dev + prod
# ou
npm run build:dev      # Build développement uniquement
npm run build:prod     # Build production (minifié) uniquement

# 4. Copier le fichier build dans votre projet
cp dist/navinum-api.js /path/to/your/public/build/
```

### Méthode 3 : Via npm (Futur - après publication)

```bash
npm install @navinum/api
```

Puis dans votre code :

```javascript
// ESM
import NavinumAPI from '@navinum/api';

// CommonJS
const NavinumAPI = require('@navinum/api');
```

---

## Quick Start

### Exemple simple : Créer et rejoindre une session de quiz

```javascript
// 1. Initialiser l'API
const api = new NavinumAPI({
    baseURL: 'http://localhost:8002',  // URL de votre backend Symfony
    debug: true                         // Voir les requêtes dans la console
});

// 2. Créer une session
const createSession = async () => {
    try {
        const result = await api.sessions.create({
            playerName: 'Alice',
            sessionId: 'global'
        });

        console.log('Session créée:', result.session);
        console.log('Joueurs:', result.session.players);
    } catch (error) {
        console.error('Erreur:', error.message);
    }
};

// 3. Rejoindre une session existante
const joinSession = async () => {
    try {
        const result = await api.sessions.join('global', {
            playerName: 'Bob'
        });

        console.log('Session rejointe:', result.session);
    } catch (error) {
        if (error instanceof NavinumAPI.NotFoundError) {
            console.error('Session introuvable');
        }
    }
};

// Exécuter
createSession();
```

## API Usage

### Sessions (Quiz, Jeux multi-joueurs)

> Pour un jeu multijoueur, préférez le module [`api.multijoueur`](#multijoueur) : il fait tous ces appels lui-même.

**Joueur identifié par son jeton visiteur (#58, 0.26.0)** : chaque appel porte le jeton visiteur du joueur
(`{ visiteurToken }` en dernier argument, joint en `Authorization: Bearer`). Le serveur reconnaît le joueur par ce
jeton ; `playerName` n'est que son libellé, **unique dans le groupe** (`NOM_DEJA_PRIS` sinon). Sans jeton :
`NON_IDENTIFIE` (401). L'état d'une partie n'est lu que par ses joueurs (`NON_AUTORISE`, 403), et l'identifiant des
visiteurs n'y figure jamais.

**Partie = interactif + groupe (#146, 0.27.0)** : `create` / `join` désignent l'interactif (`launchToken` ou
`interactif`) ; la partie le retient (`session.interactif`) et les appels suivants le repassent
(`{ visiteurToken, interactif: session.interactif }`).

```javascript
const joueur = await api.auth.connecter({ pseudo: 'Alice' });
const moi = { visiteurToken: joueur.token };

// Créer (ou entrer dans le lobby existant)
const { session, mercure } = await api.sessions.create({ playerName: 'Alice', sessionId: 'Classe 4B' }, moi);
// session = { id, status: 'lobby', leader: 'Alice', players: [{ name: 'Alice', score: 0, isLeader: true }], … }

// Rejoindre : le même visiteur qui revient retrouve sa place (libellé mis à jour)
await api.sessions.join('Classe 4B', { playerName: 'Bob' }, { visiteurToken: jetonDeBob });

// Démarrer (leader seulement), marquer un point (+1 au plus par appel), lire l'état
await api.sessions.start('Classe 4B', { variante: 'sciences' }, moi);
await api.sessions.updateScore('Classe 4B', { score: 1 }, moi);
const { session: etat } = await api.sessions.get('Classe 4B', moi);

// Quitter
await api.sessions.leave('Classe 4B', {}, moi);
```

#### Suivre la session en temps réel (Mercure, canal privé)

Pas de polling. `create` et `join` renvoient, avec la session, l'autorisation d'abonnement du joueur (`mercure` :
`{ hub, jeton, expire, topics: { partie } }`). Le module `api.multijoueur` s'en sert tout seul ; pour un autre jeu,
voir [Temps réel](#temps-réel).

```javascript
// jeton expiré ou page rechargée :
const { mercure: renouvele } = await api.sessions.abonnement('Classe 4B', {}, moi); // NON_AUTORISE si hors du groupe
```

#### Réinitialiser ou supprimer (administration)

```javascript
await api.sessions.reset('global');   // ROLE_ADMIN
await api.sessions.clearAll();        // ROLE_ADMIN
```

---

#### Quitter le groupe à la fermeture de la page

```javascript
// Dans le lobby ou en partie : le joueur quitte le groupe si la page est fermée ou rechargée.
// Une fonction pour le jeton : il est relu au départ (prolongé entre-temps)
const stop = api.sessions.quitterEnPartant('Classe 4B', {}, { visiteurToken: () => api.auth.joueur()?.token });
// départ normal : retirer l'écouteur puis quitter
stop();
await api.sessions.leave('Classe 4B', {}, moi);
```

#### Nombre maximum de joueurs (imposé par le serveur)

Transmettre le jeton de lancement à `create()` / `join()` : le serveur applique `joueursMax` de la configuration du
parcours (8 sans jeton, 50 au plus) et refuse le joueur suivant avec `GROUPE_COMPLET`.

```javascript
await api.sessions.join('Classe 4B', { playerName: 'Léa', launchToken: NavinumAPI.getLaunchToken() });
```

`updateScore()` n'accepte qu'une progression plausible : partie en cours, joueur du groupe, +1 au plus par appel
(sinon `SCORE_REFUSE`).

Les noms de groupe sont encodés dans l'URL (`?`, `#`, espaces, accents…). `reset()` et `clearAll()` sont réservés à
l'administration.

### Expositions

> **Lecture seule.** Expositions, parcours et interactifs sont saisis dans l'admin de Navinum, jamais par un
> interactif : la librairie ne propose ni création, ni modification, ni suppression.

#### Lister toutes les expositions

```javascript
const expositions = await api.expositions.getAll();
// Retourne un tableau d'expositions
```

#### Récupérer une exposition par ID

```javascript
const expo = await api.expositions.getById(1);
console.log('Nom:', expo.nom);
console.log('Description:', expo.description);
```

#### Rechercher des expositions

```javascript
const results = await api.expositions.search({
    nom: 'Art',
    annee: 2025
});
```

---

### Interactifs (Jeux, Quiz, Points d'intérêt)

#### Lister tous les interactifs

```javascript
const interactifs = await api.interactifs.getAll();
```

#### Récupérer les interactifs d'un parcours

```javascript
const interactifs = await api.interactifs.getByParcours(1);

interactifs.forEach(interactif => {
    console.log('Interactif:', interactif.nom);
    console.log('Type:', interactif.type);
});
```

#### Charger le manifeste et sa configuration par défaut

```javascript
// Valeurs `default` du configSchema de navinum.json (mode autonome, base de fusion)
const { manifest, defaults } = await api.interactifs.chargerManifeste(new URL('navinum.json', document.baseURI).href);
const ctx = await api.launch();
const config = ctx ? { ...defaults, ...ctx.config } : defaults;
```

### Visiteurs

Un interactif ne gère pas les visiteurs lui-même : il reçoit son joueur par le module d'authentification
(`api.auth.exigerJoueur()`, ou `api.auth.connecter({ pseudo })` sur une borne), voir
[Authentification des joueurs](#authentification-des-joueurs). Les appels bas niveau (`api.visiteurs`) servent au
portail et à la librairie elle-même.

---

### Groupes de visiteurs

Les jeux entrent en partie par l'API des parties : `api.multijoueur.partie()` (créer, rejoindre par code ou par nom
d'un groupe public, écrans communs `api.multijoueur.entree`). Le catalogue historique des groupes (`/api/rfid_groupes`)
est réservé à l'admin : `api.rfidGroupes` et `api.multijoueur.groupes` sont retirés depuis la 0.77.0 (#476).

---

### Configuration de l'interactif (lancé ou autonome)

```javascript
// Une seule source, quel que soit le mode : lancé par Navinum (?nv=) ou autonome (sans lien de lancement)
const { config, ctx, defaults, source, interactif } = await api.configuration.charger();   // manifeste : navinum.json à côté de la page
document.title = interactif.libelle; // nom saisi dans l'admin (lancé ou autonome), à défaut celui du manifeste
// source : 'lancement' (manifeste ⊕ interactif ⊕ parcours), 'navinum' (manifeste ⊕ interactif, réglée dans l'admin)
//          ou 'manifeste' (Navinum injoignable)
```

**Présence (#400)** : une fois chargé, l'interactif compte parmi les « joueurs en ce moment » affichés par le portail
(`api.presence.suivre({ interactif, exposition, lancement })`, rien à faire), à l'étape de son lancement (0.113.0, #703) ; il ne compte plus
quand sa page se ferme ou reste cachée plus de 2 minutes (il recompte dès qu'elle redevient visible), et la
déconnexion rouvre l'abonnement sans l'identité du joueur. Option `new NavinumAPI({ presence: false })` pour ne pas
compter.

Ordre de fusion : valeurs par défaut du manifeste → **configuration de l'interactif** (Admin › Interactifs ›
Configuration) → configuration du parcours. En mode autonome, `GET /api/interactifs/{id}/configuration` (`id` du
manifeste ; `api.interactifs.configuration(id)`).

Lancé par `?nv=`, le manifeste et le lancement sont demandés **en même temps** (0.76.0, #450 : un aller-retour de moins
avant le premier écran) ; en mode autonome, la configuration attend le manifeste, qui donne l'`id`.

### Lancement d'un interactif (jeton `?nv=`)

> Depuis la version 0.2.0

Navinum ouvre un interactif via `<url de l'interactif>?nv=<token>`. Le jeton donne accès au
**contexte de lancement** : l'interactif, le parcours, l'exposition, le visiteur éventuel et
surtout la **configuration fusionnée** (valeurs saisies pour le parcours par-dessus les `default`
du `configSchema` déclaré par l'interactif dans son manifeste `navinum.json`).

#### Récupérer le contexte

```javascript
const api = new NavinumAPI();

// Lit automatiquement ?nv= dans window.location.search
const ctx = await api.launch();

// ...ou avec un jeton explicite
// const ctx = await api.launch('abc123');

if (ctx) {
    console.log(ctx.token);       // 'abc123'
    console.log(ctx.interactif);  // { id, libelle, version }
    console.log(ctx.parcours);    // { id, libelle } | null
    console.log(ctx.exposition);  // { id, libelle, mode: 'en_ligne' | 'sur_place' } | null (mode : 0.93.0)
    console.log(ctx.config);      // { tempsParQuestion: 20, nbQuestions: 10, ... }
    console.log(ctx.visiteur);    // { id, pseudo, anonyme, avatarReglages } | null
    console.log(ctx.expiresAt);   // '2026-11-21T18:00:00+01:00'
    console.log(ctx.poste);       // { id, nom, … } sur un écran enregistré du musée, null ailleurs (0.94.0)
    console.log(ctx.mercure);     // { hub, jeton, expire, topics: { config } } | null (jeton : 0.24.0+)
} else {
    // Aucun ?nv= : interactif lancé hors Navinum (mode autonome / dev)
    // -> utiliser les valeurs `default` du configSchema
}
```

`api.launch()` retourne `null` (sans appel réseau) quand aucun jeton n'est présent.

Jeton inconnu ou expiré (0.100.0) : la librairie affiche elle-même « Ce jeu doit être relancé » et un bouton « Retour à l'accueil »,
puis lève l'erreur (`LIEN_INVALIDE`, `LIEN_EXPIRE`). Le jeu n'a rien à proposer de plus.
Pour simplement tester la présence d'un jeton : `NavinumAPI.getLaunchToken()` (retourne le jeton ou `null`).

#### Envoyer des événements

```javascript
await ctx.track('quiz.started', { theme: 'histoire' });
await ctx.track('quiz.completed', { theme: 'histoire', score: 8, total: 10 });
// -> POST /api/launch/{token}/events  { "type": "...", "payload": { ... } }  => 202 { accepted: true }
```

Les types d'événements doivent être déclarés dans la clé `events` du manifeste `navinum.json` de l'interactif.

**Page rechargée en pleine partie (0.121.0, #821)** : `charger()` rend les réglages de la partie que le joueur va reprendre, pas ceux enregistrés
depuis dans l'admin ; `ctx.reglages` porte alors leur clé (null sinon). À la fin de la partie, ou si elle ne peut plus être reprise, la librairie
relit ceux du moment et les remet par `ctx.onConfigChange()`. Rien à faire dans le jeu, à part écouter `onConfigChange()`.

#### Suivre les modifications de configuration en direct (Mercure)

> Depuis la version 0.3.0

Quand un organisateur enregistre la configuration dans l'admin, Navinum publie l'événement `config`
(`donnees` : `{ config: { …config effective complète… } }`) sur le canal privé `ctx.mercure.topics.config`.

```javascript
const unsubscribe = ctx.onConfigChange(config => {
    // Nouvelle configuration complète (même forme que ctx.config)
    console.log('Configuration mise à jour', config);
});

// Pour arrêter l'écoute
unsubscribe();
```

- S'abonne à `<topics.config>` avec le jeton `ctx.mercure.jeton` (en-tête `Authorization`), avec reprise (voir
  [Temps réel](#temps-réel)).
- `callback(config)` est appelé à chaque événement `config` ; les autres messages sont ignorés.
- **Pendant une partie** (`api.multijoueur.partie()`), l'appel attend sa fin (0.121.0) : une partie garde les réglages de son départ. Seule la
  dernière configuration reçue est remise.
- Si `ctx.mercure` est `null` (aperçu hors parcours) ou si `fetch` n'existe pas, c'est un no-op
  qui retourne une fonction vide : on peut appeler `unsubscribe()` sans test préalable.
- Variante bas niveau : `LaunchAPI.subscribeConfig(mercure, callback)`.

#### Erreurs

```javascript
try {
    const ctx = await api.launch();
} catch (error) {
    if (error instanceof NavinumAPI.GoneError) {
        // 410 : jeton expiré
    } else if (error instanceof NavinumAPI.NotFoundError) {
        // 404 : jeton inconnu
    } else if (error instanceof NavinumAPI.NetworkError) {
        // serveur injoignable
    }
}
```

#### Accès bas niveau

```javascript
const data = await api.launches.get('abc123');                          // GET /api/launch/{token}
await api.launches.sendEvent('abc123', 'quiz.completed', { score: 8 }); // POST /api/launch/{token}/events
```

---

#### Médaille demandée par l'interactif

```javascript
const ctx = await api.launch();
await api.auth.connecter({ pseudo: 'Léa' });          // le visiteur doit être rattaché au lancement
const { medaille, nouvelle, totalXp } = await ctx.demanderMedaille('Explorateur');
```

Anti-triche : seules les médailles listées dans `attribuables` des règles de gamification de l'interactif
(admin › Interactifs › 🏆, ou manifeste) sont accordées (`MEDAILLE_NON_ATTRIBUABLE` sinon). Idempotent : une médaille
unique s'obtient une fois par visiteur (`nouvelle: false` ensuite), une autre au plus une fois par partie.

## Modules réutilisables

La librairie est faite de **modules sans HTML ni design**, réutilisables par n'importe quel interactif (le quiz
n'en est qu'un exemple) :

| Module | Accès | Rôle |
|--------|-------|------|
| socle | `new NavinumAPI()`, `api.launch()` | configuration, appels HTTP, temps réel Mercure, lancement `?nv=` |
| erreurs | `NavinumAPI.erreurs` | codes stables, messages, actions conseillées |
| auth | `api.auth` | identification, sessions (30 min / 12 h), reprise sur l'appareil, mode borne |
| gamification | `api.gamification` | événements de la partie, XP et médailles gagnés, médaille demandée |
| multijoueur | `api.multijoueur` | groupe, lobby, leader, démarrage synchronisé, scores en direct, gagnant, départs |
| texte | `api.texte` | textes mis en forme écrits par le musée : affichage sûr, mots variables, images de la médiathèque (voir [Textes mis en forme](#textes-mis-en-forme)) |
| difficultes | `api.difficultes` | niveaux de difficulté au choix du joueur : ceux que propose le musée, niveau par défaut (voir [Niveaux de difficulté](#niveaux-de-difficulté)) |
| dejaVu | `api.dejaVu` | écrans et conseils montrés une seule fois à chaque joueur (voir [Écrans déjà vus](#écrans-déjà-vus)) |
| voix | `api.voix` | messages vocaux d'une partie : bouton « parler », envoi, lecture à la suite |
| temps réel | `api.tempsReel`, `api.horloge` | canaux privés, reprise après coupure, présence, horloge commune |
| poste | `api.poste` | écran enregistré du musée : session tenue par le serveur, inactivité (voir [Écran du musée](#écran-du-musée)) |
| rfid | `api.rfid` | badges : réagir au passage d'un badge ; lecteur USB en émulation clavier, Web NFC sur Android (voir [Badges](#badges)) |
| incidents | `api.incidents` | erreurs de la librairie (API, temps réel) remontées d'elles-mêmes au serveur, groupées et bornées ; `signaler()` pour une erreur du jeu (voir [Remontée des incidents](#remontée-des-incidents-546)) |
| bandeau | `api.bandeau` | en-tête commun (accueil, retour, nom, XP, profil), ou les deux coins d'avant 0.114.0 (rendu DOM isolé dans `VueCoins`) |
| commandes | `api.commandes`, `NavinumAPI.commandes` | clavier et joystick virtuel communs (`nv-joystick`) |
| accessibilite | `api.accessibilite`, `NavinumAPI.accessibilite` | annonces aux lecteurs d'écran (y compris sous un `<dialog>` modal), focus gardé dans un panneau |
| boutons | `api.boutons`, `NavinumAPI.boutons` | bouton « en cours » dès l'appui, une image affichée avant le travail (#689) |
| arcade | `api.arcade`, `NavinumAPI.arcade` | score façon arcade dans le jeu (`nv-arcade`) |
| avatar | `NavinumAPI.avatar`, `api.avatar` | avatar dessiné du joueur (#404) : réglages, dessin SVG, `reglagesDepuis` |
| editeur | `api.editeur`, `NavinumAPI.Editeur` | éditeur dédié d'un interactif, ouvert dans l'admin (#411) : `lire()`, `proposer(config)`, `choisirMedia()`, `valide(rappel)` (voir [Éditeur](#éditeur-dédié-dun-interactif)) |
| apercu | `api.apercu`, `NavinumAPI.Apercu` | aperçu du jeu à côté du formulaire de l'admin (#580) : `suivre(rappel)`, `changer(champ, valeur)`, `aide(texte)` (voir [Aperçu](#aperçu-dun-interactif-dans-ladmin)) |
| React *(facultatif)* | `NavinumAPI.creerHooksReact(React)` | hooks `usePartie`, `useJoueur`, `useGains` (logique, pas de design), composant `Avatar` |

**Interactif HTML** : un seul fichier, tous les modules — `<script src="/build/navinum-api.js"></script>`.

**Avec un bundler** (Vite, webpack…) : chaque module a son propre point d'entrée.

```javascript
import NavinumAPI from '@navinum/api';
import { erreurs } from '@navinum/api/erreurs';           // utilisable seul, sans instance
import { Auth } from '@navinum/api/auth';                 // classes, pour composer ou étendre
import { Gamification } from '@navinum/api/gamification';
import { Partie } from '@navinum/api/multijoueur';
import { Difficultes } from '@navinum/api/difficultes';
import { TexteMisEnForme } from '@navinum/api/texte';
import { TempsReel, Horloge } from '@navinum/api/temps-reel';
import { Voix } from '@navinum/api/voix';
import { Rfid } from '@navinum/api/rfid';
import { Incidents } from '@navinum/api/incidents';
import { Bandeau } from '@navinum/api/bandeau';
import { commandes } from '@navinum/api/commandes';
import { arcade } from '@navinum/api/arcade';
import { avatar } from '@navinum/api/avatar';
import { Editeur } from '@navinum/api/editeur';
import { creerHooks } from '@navinum/api/react';
```

Pas de fichier `<script>` par module : chacun embarquerait le socle (code chargé plusieurs fois, versions
incompatibles possibles sur une même page).

### Éditeur dédié d'un interactif

Quand le formulaire généré par l'admin ne suffit pas (placer des zones sur une image, poser des personnages sur un
plan…), le jeu livre une **page d'éditeur** dans son build et la déclare dans son schéma :
`"x-navinum": { "editeur": { "page": "editeur/index.html" } }`. L'admin l'ouvre dans l'onglet **« Éditeur du jeu »**
de la configuration (de l'interactif ou d'une étape), dans un `iframe` sur le sous-domaine des interactifs (autre
origine que l'admin, sans cookie de session, `sandbox="allow-scripts allow-same-origin"`).

La page ne parle qu'à l'admin, par `postMessage` (origines vérifiées des deux côtés) ; jamais au serveur :

```javascript
const api = new NavinumAPI();
if (!api.editeur.disponible()) { /* page ouverte hors de l'admin */ }
const { config, schema, medias, erreurs } = await api.editeur.lire(); // secrets masqués « ••• »
api.editeur.valide((liste) => afficherErreurs(liste));              // erreurs du serveur et des propositions
const { erreurs: aCorriger } = await api.editeur.proposer({ ...config, zones }); // configuration complète
const image = await api.editeur.choisirMedia({ actuel: config.image }); // { valeur, adresse } ou null
```

- `proposer()` reporte la configuration dans les onglets de l'admin et rend les erreurs du schéma ; rien n'est
  enregistré avant « Enregistrer » dans l'admin, où le serveur valide encore tout.
- Un secret laissé `•••` garde sa valeur (au même chemin : un élément de liste déplacé ne garde pas le sien).
- `"editeur": { "page": "…", "secrets": true }` (#412) : l'éditeur reçoit les secrets **en clair**, quand il doit
  les montrer (zones d'une scène des 7 différences). Ils ne vont que de l'admin à la page et retour, jamais chez un
  joueur ; à réserver à ce besoin.
- `medias` : adresse absolue de chaque image proposée (valeur de la configuration → adresse à afficher).
- Erreur `EDITEUR_HORS_ADMIN` : page ouverte hors de l'admin, ou admin qui ne répond pas (10 s ; pas de délai pour
  `choisirMedia`).

### Aperçu d'un interactif dans l'admin

> Depuis la version 0.86.0 (#580)

Une page du build, déclarée par `"x-navinum": { "apercu": { "page": "apercu.html", "onglets": ["textes"] } }`, que l'admin
montre à côté du formulaire : le vrai rendu du jeu, avec les changements non enregistrés. Même isolation que l'éditeur dédié.

```javascript
const api = new NavinumAPI();
await api.apercu.suivre(({ config, medias, champ, format, erreurs }) => dessiner(config, { medias, champ, format }));
await api.apercu.changer('ecrans.2.reperes', [{ x: 10, y: 87 }]);            // reporté dans le formulaire
await api.apercu.aide('Cliquez sur l’image pour poser un repère.');          // affiché par l'admin, sous l'aperçu
```

- `config` : comme `ctx.config` au lancement (secrets retirés, images en adresse absolue), mais parfois incomplète ou invalide
  pendant la saisie ; `medias` : images des textes mis en forme, pour `api.texte.rendre(…, { medias })`.
- `champ` : champ en cours de saisie (`ecrans.2.titre`), ou null ; `format` : `portrait`, `paysage` ou `ordinateur`.
- `changer()` est refusé (`VALIDATION`) pour un champ inconnu, hors des onglets de l'aperçu, ou qui contient un secret.
- La page ne prend jamais le focus d'elle-même : l'administrateur est en train d'écrire dans le formulaire.
- Erreur `EDITEUR_HORS_ADMIN` : page ouverte hors de l'admin, ou admin qui ne répond pas (10 s).

## Référence des exports

Tout ce que `src/index.js` exporte (`import { … } from '@navinum/api'`) ; dans le bundle `<script>`, les mêmes noms
sont attachés à `NavinumAPI` quand une colonne « Accès » l'indique. La JSDoc complète est publiée dans
`/docs/librairie/` du serveur Navinum.

| Export | Accès | Rôle |
|--------|-------|------|
| `NavinumAPI` (défaut) | `new NavinumAPI(options)` | point d'entrée, instancie les ressources et les modules |
| `NavinumAPIError`, `NetworkError`, `ValidationError`, `UnauthorizedError`, `NotFoundError`, `GoneError`, `ServerError` | `NavinumAPI.<Classe>` | classes d'erreur (voir [Gestion des erreurs](#gestion-des-erreurs)) |
| `Erreurs`, `erreurs` | `NavinumAPI.Erreurs`, `NavinumAPI.erreurs`, `api.erreurs` | module d'erreurs (classe et instance prête) |
| `CODES` | — | catalogue figé des codes d'erreur stables : `{ titre, message, reessayable, action }` par code |
| `ACTIONS` | — | actions conseillées : `REESSAYER`, `RECHARGER`, `RELANCER`, `CORRIGER`, `SE_RECONNECTER`, `CHOISIR_AUTRE_GROUPE`, `ATTENDRE`, `AUCUNE` |
| `LaunchAPI` | `api.launches` | appels HTTP du lancement `?nv=` (voir [Lancement](#lancement-dun-interactif-jeton-nv)) |
| `Auth` | `NavinumAPI.Auth`, `api.auth` | identification des joueurs (voir [Authentification](#authentification-des-joueurs)) |
| `Gamification` | `NavinumAPI.Gamification`, `api.gamification` | XP et médailles (voir [Gamification](#gamification)) |
| `Multijoueur`, `Partie` | `NavinumAPI.Multijoueur`, `NavinumAPI.Partie`, `api.multijoueur` | groupe, lobby, partie (voir [Multijoueur](#multijoueur)) |
| `equipe`, `Positions` | `NavinumAPI.equipe`, `api.multijoueur.equipe`, `NavinumAPI.Positions` | briques d'équipe : `ecranDe`, `presentsDe`, `joueeSeul`, `arbitre`, vote (`ouvrirVote`, `voter`, `issueVote`, `cloreVote`, `voteOuvert`) ; positions par `partie.positions()` (voir [Briques d'équipe](#briques-déquipe--positions-arbitre-vote-écran-369)) |
| `avatar` | `NavinumAPI.avatar`, `api.avatar` | avatar dessiné (#404) : `dessiner(reglages, { nom, taille })` (SVG), `element()`, `reglagesValides()`, `reglagesDepuis(proposition)`, `couleurProche()`, `auHasard()`, `libelle()`, `couleurs()`, `CATALOGUE`, `REGLAGES`, `valeurs()` ; d'après une photo (#405) : `CADRAGE`, `mesurerCouleurs()`, `reglagesDepuisPhoto()` (voir [Avatar du joueur](#avatar-du-joueur)) |
| `Theme` | `api.theme` | thème graphique : `adresse()`, `appliquer({ variante, activer })`, `variante(nom)`, `variables()` (voir [Thème](#thème-graphique-navinum-facultatif)) |
| `Bandeau` | `NavinumAPI.Bandeau`, `api.bandeau` | coins Navinum (voir [Coins](#coins-navinum)) |
| `commandes`, `Commandes` | `NavinumAPI.commandes`, `NavinumAPI.Commandes`, `api.commandes` | clavier et joystick : `ecouter(options)`, `directionClavier()`, `directionJoystick()`, `borneJoystick()`, `directionCardinale()` (voir [Commandes](#commandes-de-déplacement)) |
| `accessibilite` | `NavinumAPI.accessibilite`, `api.accessibilite` | `annoncer(texte)`, `pieger(panneau, { focus, echap })` → `liberer()`, `focusables(panneau)` (voir [Accessibilité](#accessibilité)) |
| `boutons` | `NavinumAPI.boutons`, `api.boutons` | `occuper(bouton, action, { texte, garder })`, `marquer(bouton, { texte })`, `liberer(bouton)`, `estOccupe(bouton)`, `image()` (voir [Boutons en cours](#boutons-en-cours)) |
| `arcade`, `CompteurArcade` | `NavinumAPI.arcade`, `NavinumAPI.CompteurArcade`, `api.arcade` | score arcade : `creer(parent, options)`, `formaterScore()`, `vies()` (voir [Score arcade](#score-arcade)) |
| `Configuration` | `api.configuration` | manifeste et configuration de l'interactif (voir [Configuration](#configuration-de-linteractif-lancé-ou-autonome)) |
| `TexteMisEnForme` | `NavinumAPI.TexteMisEnForme`, `api.texte` | textes mis en forme : `afficher(element, texte, options)`, `rendre(texte, options)`, `medias` (voir [Textes mis en forme](#textes-mis-en-forme)) |
| `Difficultes` | `NavinumAPI.Difficultes`, `api.difficultes` | niveaux de difficulté : `declaration()`, `proposes()`, `valide(id)` (voir [Niveaux de difficulté](#niveaux-de-difficulté)) |
| `Editeur` | `NavinumAPI.Editeur`, `api.editeur` | éditeur dédié ouvert dans l'admin : `disponible()`, `lire()`, `proposer(config)`, `choisirMedia({ actuel })`, `valide(rappel)` (voir [Éditeur](#éditeur-dédié-dun-interactif)) |
| `Apercu` | `NavinumAPI.Apercu`, `api.apercu` | aperçu du jeu à côté du formulaire de l'admin : `disponible()`, `suivre(rappel)`, `changer(champ, valeur)`, `aide(texte)` (voir [Aperçu](#aperçu-dun-interactif-dans-ladmin)) |
| `Memoire` | `api.memoire` | mémoire du joueur par interactif : `lire()`, `ecrire(etat)`, `effacer()` ; sans joueur : `mettreEnAttente(etat)`, `attente()`, `oublierAttente()` (voir [Mémoire](#mémoire-du-joueur)) |
| `DejaVu` | `NavinumAPI.DejaVu`, `api.dejaVu` | écrans et conseils montrés une seule fois : `vu(cle)`, `marquer(...cles)`, `effacer()` (voir [Écrans déjà vus](#écrans-déjà-vus)) |
| `Rfid` | `NavinumAPI.Rfid`, `api.rfid` | badges : `surBadge()`, `ouvrirNfc()`, `disponible()`, `sources()` ; le reste est réservé au portail (voir [Badges](#badges)) |
| `PosteDeJeu`, `Poste` | `api.poste` | écran enregistré du musée : `actif`, `terminer()`, `surFermeture()`, `signalerActivite()` ; `Poste` : pages de Navinum (voir [Écran du musée](#écran-du-musée)) |
| `Ressources` | `NavinumAPI.Ressources`, `api.ressources` | ressources lourdes hors build : `url(chemin)`, `liste()` (voir [Ressources lourdes](#ressources-lourdes)) |
| `PleinEcran` | `NavinumAPI.PleinEcran`, `api.pleinEcran` | plein écran : `possible()`, `actif()`, `basculer()`, `onChange(callback)` ; orientation en plein écran : `verrouillerOrientation('landscape')`, `deverrouillerOrientation()` (Android ; `false` sans erreur ailleurs) |
| `Portail` | `api.portail` | page d'accueil de musée, sans HTML : `catalogue()` (chaque étape porte son interactif : `libelle`, `image`, `synopsis`, `description`, `images`, et `joueurs` `{ min, max, seul }`, null si on ne le sait pas ; l'`image` d'une étape est celle à montrer, `{ adresse, texteAlternatif, origine }`, la sienne ou celle du jeu, null sans image (0.102.0) ; sa `fiche`, type `FichePortail`, textes et images de l'affiche et du chemin, déjà choisis entre le musée et le jeu (0.115.0) ; expositions et étapes portent leur `scene`, type `ScenePortail` ; expositions déjà triées, avec leur `mode`, `en_ligne` ou `sur_place` (0.92.0), `ordre`, `question` et `reponse`, null si vides ; exposition montrée en carte : `affichage` (`chemin` ou `carte`), `fondCarte`, `bientot` (prochain lieu annoncé), et pour chaque parcours `latitude`, `longitude`, `phrase`, `repere`, null si vides (0.126.0) ; parcours dont les jeux s'ouvrent l'un après l'autre : `successif`, et pour chaque étape `apres`, les jeux à finir avant, `[{ id, titre }]`, à comparer à `fini` de `progression().etapes[id]` ; pas encore ouvert, `lancer` est refusé avec `VERROUILLE` et `error.body.avant` (0.120.0)), `lancer(etapeId, { exposition })` (0.88.0 : l'exposition affichée, où le bouton de retour du jeu ramènera ; un parcours peut être dans plusieurs), `lancerInteractif(interactifId, { depuis })` (retour vers un jeu : lancement neuf, à l'étape du `?nv=` de `depuis`, dont les autres paramètres sont gardés, 0.108.0), `progression({ lancement })` (avec le jeton `?nv=` d'une partie, la réponse porte aussi ses `gains` : `{ xp, medailles }`, pour ce joueur seulement), `medailles()` (celles du joueur, puis celles qu'il peut gagner dans les expositions ouvertes ; null sans joueur), `analysePortrait()` et `analyserPortrait(image, { consentement })` (avatar d'après une photo, #405) |
| `creerHooks` | `NavinumAPI.creerHooksReact` | hooks React facultatifs (voir [Avec React](#avec-react)) |

### Méthodes réservées au portail et à Navinum

Marquées `@interne` dans la JSDoc : un interactif n'en a pas besoin (il reçoit le joueur par `exigerJoueur()` /
`connecter()`, quel que soit le mode de connexion), mais elles sont publiques pour les pages de Navinum.

| Méthode | Rôle |
|---------|------|
| `api.auth.profil()` | profil du joueur connecté (« Mon profil »), ou `null` sans joueur |
| `api.auth.modifierProfil(donnees)` | modifie les champs fournis (`pseudo`, `avatar`, `prenom`, `nom`, `dateNaissance`, `genre` (`femme`, `homme` ou vide, #669), `codePostal`, `ville`, `newsletter`, `montrerAuxAutres` pour un compte, #400) ; erreurs `VALIDATION`, `NON_IDENTIFIE` |
| `api.auth.supprimerCompte()` | supprime définitivement le compte, après confirmation explicite du visiteur ; erreur `NON_IDENTIFIE` |
| `api.auth.exporterDonnees()` | données du joueur (RGPD) à télécharger ; erreur `NON_IDENTIFIE` |
| `api.auth.creerCompte({ email, motDePasse, pseudo, conditions, newsletter, memoriser })` | crée un compte (un invité connecté devient ce compte et garde ses gains) ; erreurs `VALIDATION`, `EMAIL_DEJA_UTILISE`, `TROP_DE_TENTATIVES` |
| `api.auth.motDePasseOublie(email, { retour })` | envoie un lien de nouveau mot de passe (1 h, usage unique) ; réponse neutre, que le compte existe ou non |
| `api.auth.reinitialiserMotDePasse(jeton, motDePasse)` | nouveau mot de passe depuis le lien reçu ; révoque toutes les sessions ; erreurs `LIEN_COMPTE_INVALIDE`, `VALIDATION` |
| `api.auth.renvoyerVerification()` | renvoie l'e-mail de vérification de l'adresse (3 par 24 h au plus) ; erreur `NON_IDENTIFIE` |
| `api.rfid.activer({ delai, confirmer, surEtape })` | attend un badge et le rattache au compte connecté (voir [Badges](#badges)) ; `{ badge: { depuis }, ecrit }`, ou `null` si rien n'a changé |
| `api.rfid.annuler()` | annule l'activation en cours (panneau fermé, bouton « Annuler ») |
| `api.rfid.etat()`, `api.rfid.retirer()` | badge du compte connecté (`{ depuis }` ou `null`) ; le détacher ; erreurs `NON_IDENTIFIE`, `NON_AUTORISE` (invité) |
| `api.poste.demarrer({ surEtat })`, `arreter()` | sur un écran du musée : lit la session, puis écoute les badges, le canal de l'écran et l'inactivité (voir [Écran du musée](#écran-du-musée)) |
| `api.poste.sur(evenement, rappel)` | `lecture`, `connecte`, `pseudo`, `refuse`, `hors-ligne`, `presence`, `ferme` ; rend la fonction d'arrêt |
| `api.poste.choisirPseudo(pseudo)` | premier passage d'un badge |
| `api.presence.suivre({ exposition, interactif, lancement }, callback)` | « En ce moment » (#400) : la page compte parmi les présents et reçoit les nombres `{ disponible, musee, expositions: {id: n}, interactifs: {id: n}, etapes: {id: n}, parties, partiesParEtape: {id: n} }` (`etapes` : joueurs par étape, **jamais soi-même**, 0.113.0 ; `lancement` : jeton du lancement, d'où le serveur tire l'étape ; `parties` : parties ouvertes aux autres visiteurs, #498 ; `partiesParEtape` : les mêmes par étape, 0.88.0) (tout de suite, puis à chaque changement publié) ; rend la fonction d'arrêt. Abonnement refermé et rouvert sans identité à la déconnexion ; fermé quand la page est quittée (`pagehide`). Avec `callback`, nombres relus quand la page redevient visible (`visibilitychange`, retour arrière) puis toutes les minutes tant qu'elle l'est, jamais onglet caché (#537) |
| `api.presence.onParties(callback)` | une partie ouverte vient d'apparaître ou de disparaître (#499) : `{ interactif, exposition }`, jamais qui ; relire alors la liste. Appelé tant que la présence est suivie ; rend la fonction d'arrêt. Un interactif utilise plutôt `api.multijoueur.ouvertes.suivre()` |
| `api.presence.nombres()` | nombres de la présence, publics (borne comprise) ; jamais d'exception (`disponible: false`) |
| `api.presence.visibles({ exposition, interactif, recherche })` | visiteurs présents qui se montrent (`cle` pour les inviter, pseudo, avatar, lieux dont `etapes`, `enPartie`), pour un **compte** connecté ; erreurs `NON_IDENTIFIE` (invité compris), `TROP_DE_REQUETES` |
| `api.bandeau.urlPortail()` | adresse du retour au portail : page de l'exposition du lancement, sinon accueil du portail |
| `api.bandeau.ecran({ nom, enPartie, retour })` | écran montré par le jeu, pour l'en-tête (0.114.0, voir [En-tête commun](#en-tête-commun)) |
| `api.bandeau.urlFiche()` | page de ce jeu sur le portail ; sinon `urlPortail()` (0.114.0) |
| `api.bandeau.retour()` | ce que fait le bouton « retour » de l'en-tête : écran d'avant dans le jeu, sinon `urlFiche()` (0.114.0) |
| `api.bandeau.urlCredits()` | page des crédits du portail, à la section de ce jeu (#614) ; pour un jeu qui n'affiche pas les coins |
| `api.bandeau.proposerPseudo(fonction)` | « Choisir un pseudo » dans le panneau du profil d'un visiteur sans joueur (0.105.0) ; `null` pour le retirer |
| `api.bandeau.retourPortail()` | retour au portail une fois confirmé : appelle `avantPortail` (2 s au plus), puis ouvre `urlPortail()` |

Fonctions internes (`@private`, susceptibles de changer, à ne pas appeler) : `Erreurs.codeDe(erreur)`,
`Erreurs.detailsDe(erreur)` (utiliser `api.erreurs.decrire()` / `api.erreurs.est()`), `Partie#recevoirEpreuve()`
(appelée par la partie à chaque état reçu du serveur).

## Authentification des joueurs

Pour un interactif, **l'authentification est une boîte noire** : il demande le joueur et le reçoit, avec son
**jeton visiteur**. Comment le visiteur s'est connecté au portail (invité, compte e-mail, Google…, badge) ne change
rien pour le jeu. Si l'interactif a été lancé par Navinum (`?nv=`), la partie est **rattachée automatiquement** au
joueur (ses événements alimentent son parcours, ses XP et ses médailles).

```javascript
// Hors borne : le joueur du portail (sans joueur : écran de connexion du portail, puis retour ici)
const joueur = await api.auth.exigerJoueur();   // { id, pseudo, anonyme, avatarReglages, token, … }

// Borne partagée : le joueur déjà en place sur l'écran du musée (badge…), sinon un pseudo saisi sur place ; rien n'est conservé
const joueur = await api.auth.joueurDeBorne() ?? await api.auth.connecter({ pseudo: 'Léa', memoriser: false });

api.auth.joueur();          // joueur connecté, sans appel réseau
const genre = await api.auth.genre();   // 'femme', 'homme' ou null (#669) : facultatif et privé, prévoir un rendu pour null
api.auth.onChange(j => …);  // connexion / déconnexion ; retourne la fonction de désabonnement
await api.auth.deconnecter(); // fin de partie sur une borne, si le joueur a donné son nom dans le jeu (pas celui de joueurDeBorne())
```

**Session :** le jeton expire après **30 minutes d'inactivité** et au plus **12 heures** ; la librairie le prolonge
toute seule à chaque événement de la partie. Expirée alors que le jeu est resté ouvert, elle est **reprise en silence** au premier appel
(0.106.0, #671), et l'appel est rejoué une fois : le jeu ne voit rien. Si elle ne peut plus être reprise (appareil révoqué…), la
librairie affiche « Ta session a expiré » : « Me reconnecter » (puis retour au jeu) ou « Continuer la visite ». Il n'y a alors plus de joueur :

```javascript
api.auth.surSessionPerdue({
    perdue: () => api.memoire.mettreEnAttente(etat),   // tout de suite : garder ce qui peut l'être
    continuer: () => partie.quitter(),                 // « Continuer la visite » : la partie en cours n'a plus de joueur
});
```

Jamais sur un écran du musée, en mode borne ou avec `memoriser: false`, ni après une déconnexion. Sur une borne, c'est l'exposition qui décide
(#313) : `config.modeBorne` est vrai dans une exposition sur place, faux dans une exposition en ligne.
Le rattachement de la partie n'est jamais bloquant : en cas d'échec, `joueur.rattache === false` et le joueur reste
connecté.

Les modes de connexion (compte en ligne, OAuth, ajout d'un mode) et la gestion du compte relèvent du portail
Navinum : voir `docs/projet/visiteurs.md` dans le dépôt.

---

### Thème graphique Navinum (facultatif)

Le thème est **une offre, pas une obligation** : sans thème demandé, l'interactif a le style qu'il veut. Pour suivre
l'identité du musée (marque blanche), il utilise le thème Navinum ci-dessous. Dans tous les cas : aucune ressource en
ligne (polices, CDN : les bornes peuvent être hors ligne) et les animations respectent `prefers-reduced-motion`.

```javascript
await api.theme.appliquer();                       // thème « nuit » (variante claire : { variante: 'sable' })
const { accent, recompense } = api.theme.variables(); // couleurs actuelles, pour un canvas ou une animation
const couleur = api.theme.variables()[`joueur${rang + 1}`]; // couleur du joueur de rang 0 à 5 dans une partie
```

Couleurs des joueurs (#332) : `--nv-joueur-1` à `--nv-joueur-6` (corail, lavande, bleu, rose, vert, sable, dans
l'ordre des joueurs), distinctes entre elles et de la progression, de la récompense, de l'erreur, de l'accent et du
texte, lisibles sur le fond, dans les deux variantes ; `variables()` les donne en `joueur1` à `joueur6`.

```html
<button class="nv-bouton nv-bouton--principal">Jouer</button>
<div class="nv-carte"><span class="nv-badge nv-badge--xp">240 XP</span></div>
```

La feuille de styles `/theme/navinum.css` du serveur Navinum fournit des variables `--nv-*` (couleurs, polices,
rayons, durées) et des composants (`nv-bouton`, `nv-carte`, `nv-saisie`, `nv-alerte`, `nv-jauge`, `nv-medaille`…).
Un interactif qui suit le thème utilise ces variables plutôt que des couleurs en dur : un musée pourra personnaliser
le thème (marque blanche) sans toucher à l'interactif. Aucune ressource en ligne, animations coupées si le visiteur réduit les animations.
Guide de style : `/theme/index.html`.

---

### Joueur obligatoire : connexion par le portail

```javascript
// Hors borne : le joueur est celui du portail Navinum (même appareil, même jeton)
const joueur = await api.auth.exigerJoueur();   // sans joueur : écran de connexion du portail, puis retour ici
afficher(`Tu joues en tant que ${joueur.pseudo}`);

// Changer de joueur
await api.auth.deconnecter();
location.assign(api.auth.urlConnexion());
```

`api.auth.reprendre()` rend le joueur de l'appareil (ou null) sans quitter la page. Sur une **borne partagée**, ne
pas exiger de joueur : saisie du pseudo sur place, `api.auth.connecter({ pseudo, memoriser: false })`.

**Jeu qui s'ouvre sans joueur** (0.104.0, #677) : `connecter({ pseudo })` dans le jeu au moment voulu, ou
`api.auth.allerSeConnecter({ rubrique: 'compte' })` (`'creer'` : créer un compte) vers le portail, qui ramène ici. Si la personne
renonce, `reprendre()` rend `null` et on peut redemander aussitôt. Garder avant ce qui a été fait : `api.memoire.mettreEnAttente(etat)`.

**Invité qui crée un compte** (0.105.0) : `await api.auth.allerCreerCompte()`, déjà proposé par le panneau du profil. C'est l'invité
qui devient le compte, avec ses XP, ses médailles et sa mémoire. Son jeton ne passe pas dans l'adresse : le portail le reçoit par
un lancement neuf (`?nv=`), et ses autres sessions sont fermées. Par un fournisseur (Google…) aussi (0.109.0). Au retour, `reprendre()` ou `exigerJoueur()` rend le compte, ou le même
invité s'il a renoncé. Rejette sans quitter la page si l'invité ne peut pas être transmis (réseau).

**Invité qui a déjà un compte** (0.109.0, #688) : `await api.auth.allerSeConnecter()`, proposé aussi par le panneau du profil. Au retour,
`reprendre()` rend le compte. Sa mémoire du jeu le suit (voir [Mémoire](#mémoire-du-joueur)) ; ses points et ses médailles restent à
l'invité, ce que l'écran du portail dit avant.

#### Interactif servi sur le sous-domaine des interactifs (#118)

Les interactifs hébergés par Navinum sont servis sur leur propre sous-domaine (ex. `interactif.<site>`), à part de
l'administration et de l'API. Rien à changer dans l'interactif :

- `<script src="/config.js">` donne l'adresse du site (`window.APP_CONFIG.API_URL`) : la librairie y envoie ses
  appels et s'abonne à son hub Mercure ;
- le navigateur conserve le joueur **par domaine** : sur le sous-domaine, `api.auth.reprendre()` (et donc
  `exigerJoueur()`) récupère le joueur du lancement (`ctx.recupererJoueur()`, `POST /api/launch/{jeton}/joueur`),
  **une seule fois, dans les 15 minutes** qui suivent le lancement depuis le portail ou la connexion, jamais en mode
  borne ; il est ensuite conservé sur cet appareil. Le jeton visiteur ne passe jamais dans une adresse ;
- l'écran de connexion du portail ramène à l'interactif avec un **lancement neuf** (0.108.0, #681) : même étape, même exposition, mêmes
  paramètres, seul `?nv=` change ;
- **interactif ouvert directement**, sans `?nv=` (QR code, favori ; depuis 0.39.0, #173) : même chemin, avec un lancement sans étape. Un
  joueur déjà connecté au portail y est renvoyé sans rien ressaisir. Si le joueur ne peut toujours pas être remis,
  `exigerJoueur()` **rejette** avec le code `NON_IDENTIFIE` au lieu de renvoyer encore vers la connexion (un seul
  aller-retour) : afficher le message et proposer de passer par le portail ;
- la politique de sécurité du sous-domaine n'autorise les échanges qu'avec Navinum (`connect-src`) : tout passe par
  la librairie.

### Intégrer l'authentification dans un nouvel interactif

Exemple complet en JavaScript simple (sans React), à copier : **`public/exemples/identification/index.html`**
(en local : http://localhost:8002/exemples/identification/index.html). L'essentiel :

```javascript
const api = new NavinumAPI();
const ctx = await api.launch();                        // null en mode autonome
api.auth.onChange(joueur => afficher(joueur));          // connexion / déconnexion
champPseudo.value = api.auth.joueur()?.pseudo ?? '';   // joueur déjà venu sur l'appareil

try {
    const joueur = await api.auth.connecter({ pseudo: champPseudo.value, memoriser: !borne });
    if (joueur.rattache === false) prevenir(joueur.motif); // ex. DEJA_RATTACHE, VERROUILLE (lien vers un jeu qu'il n'a pas encore ouvert, #818) : gains non comptés
} catch (err) {
    afficherErreur(NavinumAPI.erreurs.decrire(err));     // titre + message, aucun HTML imposé
}
// « Ce n'est pas moi » : api.auth.oublier()   — fin de partie sur une borne : await api.auth.deconnecter()
```

## Niveaux de difficulté

> Depuis la version 0.84.0 (#572)

Un jeu peut proposer plusieurs niveaux au joueur. Il les déclare dans son manifeste (`x-navinum.difficultes` ; format
dans le kit du développeur, « Niveaux de difficulté ») ; le musée règle, pour chaque placement, ceux qu'il propose et
celui choisi d'avance. Ce que change un niveau est l'affaire du jeu.

```javascript
await api.configuration.charger();                      // manifeste et configuration : à faire d'abord
const { niveaux, defaut, choix } = api.difficultes.proposes();
// niveaux : [{ id, nom, description, duree, details, image }] ; choix : false s'il n'y a rien à demander au joueur
const niveau = choix ? await demanderNiveau(niveaux, defaut) : defaut;

api.difficultes.valide(memoire.niveau);                 // niveau encore proposé ici ?
api.difficultes.declaration();                          // { niveaux, defaut, champs } du manifeste, ou null
```

- **Niveau optionnel** (0.124.0, #760) : déclaré avec `optionnel: true`, un niveau n'est proposé que si l'étape le coche. Sans réglage,
  `proposes()` rend tous les autres. Utile quand un seul des contenus du jeu a un niveau de plus.
- **Nom et durée de l'étape** (0.124.0, #760) : `nom` et `duree` sont ceux que la fiche du jeu donne pour ce contenu, sinon ceux de la déclaration.
- **Phrase et image de l'étape** (0.116.0, #706) : `description` est la phrase du musée pour cette étape, sinon celle que la fiche du jeu
  donne pour ce contenu (`x-navinum.fiche.niveaux`), sinon celle de la déclaration ; `image` `{ adresse, texteAlternatif }` ou null.
- **Niveaux finis** (0.116.0, #706) : un jeu dont les niveaux se suivent range `niveauxFinis` dans son état `api.memoire`, au premier rang :
  `{ niveauxFinis: { bordeaux: ['niveau-1'] } }` (clé : valeur du `champ` de la fiche, `''` sans `champ`). Le portail sait alors quelle étape
  du chemin est ouverte. Rien d'autre de la mémoire n'est lu, et cette clé ne donne ni droit ni récompense.
- **Jeu sans niveaux** : `proposes()` rend `{ niveaux: [], defaut: null, choix: false }`, `declaration()` null.
- **Mêmes règles que le serveur** : aucun niveau connu dans le réglage, tous sont proposés ; niveau par défaut non
  proposé, le premier proposé le remplace (avertissement dans la console, une fois).
- **Mode autonome** : tous les niveaux du manifeste, sauf si l'interactif a son propre réglage dans l'admin.
- **À plusieurs**, le niveau est celui de la partie, réglé par l'hôte :

```javascript
partie.etat().difficulte;                               // { id: 'balade', figee: false }, null sans niveaux
await partie.regler({ difficulte: 'enquete' });         // hôte, dans le lobby ou après le départ
await partie.figerDifficulte();                         // = regler({ figer: true }) : le niveau ne change plus
```

  Le lancement de la première épreuve fige aussi le niveau. Après le départ, `difficulte` et `figer` s'envoient sans
  autre réglage. Erreurs : `DIFFICULTE_INVALIDE`, `DIFFICULTE_FIGEE`, `NON_LEADER`, `PARTIE_TERMINEE`.

---

## Textes mis en forme

> Depuis la version 0.85.0 (#578)

Un champ `"format": "navinum-texte"` du manifeste est un texte que le musée met en forme dans l'admin : gras, italique,
listes, images de la médiathèque. Il s'affiche **par ce module seulement, jamais avec `innerHTML`**.

```javascript
const { config } = await api.configuration.charger();
api.texte.afficher(bulle, config.accueil, { variables: { personnage: 'Alice' } });   // remplace le contenu de `bulle`
panneau.append(api.texte.rendre(config.aide));                                        // ou un DocumentFragment
```

- **Gardés** : `p`, `br`, `strong`, `em`, `ul`, `ol`, `li`, sans attribut, et `img` (image de la médiathèque avec son
  texte alternatif). Scripts, SVG, cadres… sont retirés avec leur contenu ; toute autre balise laisse son texte. Le
  serveur applique la même liste à l'enregistrement (`App\Service\TexteMisEnForme`, à changer ensemble).
- **Mots variables** : `{personnage}` prend la valeur donnée (texte ou nombre), toujours en texte brut : des balises
  dans la valeur s'affichent telles quelles. Un mot sans valeur reste écrit `{personnage}`.
- **Images** : le texte ne contient que leur identifiant ; les adresses arrivent avec la configuration (`ctx.medias`,
  `api.configuration.medias`) et suivent `ctx.onConfigChange()`. Une image inconnue n'est pas affichée. Pour un aperçu
  non enregistré, les donner : `{ medias: { [id]: adresse } }`.
- Une valeur absente ou d'un autre type donne un contenu vide, sans erreur.

---

## Mémoire du joueur

> Depuis la version 0.32.0 (#176)

Un petit état gardé par Navinum, **propre au joueur connecté et à l'interactif** : dernier niveau atteint, record
personnel, options… Il suit le joueur d'un appareil à l'autre et fonctionne en mode borne (où rien n'est gardé sur
l'appareil). C'est la seule façon de retenir quelque chose d'une partie à l'autre : pas de `localStorage`.

```javascript
await api.configuration.charger();                 // interactif du lancement, ou du manifeste en mode autonome
await api.auth.exigerJoueur();
const memoire = (await api.memoire.lire()) ?? { niveau: 1, record: 0 };   // null : rien encore (ou sans joueur)
// … fin de partie
await api.memoire.ecrire({ niveau: niveauPerdu, record: Math.max(memoire.record, score) }); // remplace l'état
await api.memoire.effacer();                       // recommencer de zéro
```

- Un **objet JSON de 32 Ko au plus** (32 768 octets, 4 Ko avant la 0.112.0 ; sinon erreur `VALIDATION`, et l'état d'avant est gardé) ;
  `ecrire()` remplace l'état en entier. Il reste un **petit état**, pas un stockage de contenu.
- Navinum n'en lit pas le contenu ; il est exporté et effacé avec les données du joueur (RGPD).
- Sans joueur connecté : `lire()` rend `null`, `ecrire()` n'enregistre rien et rend `null`.
- En attendant un joueur (0.104.0) : `mettreEnAttente(etat)` garde l'état dans l'onglet, `attente()` le rend (rechargement, retour de
  la connexion), `oublierAttente()` une fois écrit dans la mémoire du joueur. Rien en mode borne ni sur un écran du musée.
- Invité qui se connecte à un compte (0.109.0) : `lire()` donne sa mémoire au compte qui n'en a pas pour ce jeu ; sinon `attente()` la
  rend, et le jeu réunit les deux comme pour un visiteur sans joueur. Jamais rendue à un autre invité.
- Les appels passent l'un après l'autre, dans l'ordre (0.85.0).
- Page cachée ou quittée (0.110.0) : `ecrire(etat, { keepalive: true })` sur `visibilitychange` et `pagehide` ; la requête aboutit même si la
  page disparaît. Une session expirée n'est alors pas reprise : écrire aussi de temps en temps pendant le jeu.

---

## Écrans déjà vus

> Depuis la version 0.85.0 (#579)

Montrer un écran ou un conseil **une seule fois** à chaque joueur (tutoriel, bulle d'aide, nouveauté).

```javascript
if (!(await api.dejaVu.vu('aide:commandes'))) {     // après la configuration et la connexion du joueur
    await montrerCommandes();
    api.dejaVu.marquer('aide:commandes');           // plusieurs clés possibles ; inutile d'attendre
}
await api.dejaVu.effacer();                         // « Revoir l'aide »
```

- Gardé dans la mémoire du joueur sous la clé réservée `_dejaVu`, **à part** de l'état du jeu : `api.memoire.lire()` ne
  la rend pas, `ecrire()` la garde, `api.memoire.effacer()` l'efface aussi.
- Invité : retenu tant que dure sa session. Sans joueur ou sans Navinum : le temps de la page (gardées par le
  joueur qui s'y connecte ensuite, 0.104.0).
- **Jamais bloquant** : rien ne rejette. Réseau en erreur, ou plus de 2 s d'attente : `vu()` rend `false`, l'écran se
  montre. `marquer()` et `effacer()` rendent `false` si Navinum n'a rien enregistré ; repris à l'écriture suivante.
- 1 Ko de clés au plus, pris sur les 32 Ko de la mémoire : au-delà, les plus anciennes sont oubliées. L'état du jeu
  passe avant les clés vues.

---

## Ressources lourdes

> Depuis la version 0.71.0 (#485)

Fichiers trop gros pour le build commité (modèle 3D, relief, son long) : ils sont publiés **hors Git** par
`bin/publier-ressources`, sous un nom qui porte l'empreinte du contenu, et servis par l'hôte des ressources de
Navinum (réglage serveur `RESSOURCES_URL` : `/ressources` du sous-domaine des interactifs par défaut, stockage objet
ou serveur local du musée sinon). Le jeu ne connaît que le **chemin logique** déclaré dans son manifeste
(`x-navinum.ressources`) et ne connaît jamais l'hôte.

```javascript
await api.configuration.charger();                       // ou api.lancer() : adresses du contexte de lancement
const adresse = api.ressources.url('modeles/vieux-port.glb');
await BABYLON.SceneLoader.AppendAsync('', adresse, scene);  // le chargement reste celui du moteur
api.ressources.liste();                                  // { 'modeles/vieux-port.glb': 'https://…/<id>/vieux-port-1a2b3c4d.glb' }
```

- **Lancé par Navinum** (`?nv=`) : adresses calculées par le serveur (`ctx.ressources`).
- **Mode autonome** : adresses tirées du manifeste chargé par `api.configuration.charger()`, sous
  `<base>/<id de l'interactif>/<fichier>` ; base = `window.APP_CONFIG.RESSOURCES_URL` (servi par `config.js`),
  sinon `/ressources` de la page.
- Chemin non déclaré : `NavinumAPIError` de code `INTROUVABLE`.
- Déclarer et publier une ressource : kit du développeur d'interactif, « Ressources lourdes ».

---

## Gamification

Module `api.gamification`, sans affichage. Les XP et médailles se décident côté serveur, selon les règles de
l'interactif (admin › Interactifs › 🏆, ou section `gamification` du manifeste).

```javascript
await api.launch();                                  // lancé par Navinum (?nv=)
await api.auth.connecter({ pseudo: 'Léa' });         // joueur identifié

api.gamification.onGains(gains => afficher(gains));  // à chaque XP ou nouvelle médaille
const gains = await api.gamification.evenement('quiz.completed', { score: 8, total: 10 });
// { xp: [{ typologie: 'Joueur', points: 80 }], medailles: [{ libelle: 'Sans faute', … }], totalXp: 240 }
const gainsFinaux = await api.gamification.resultat(partie, 'quiz.completed'); // fin d'une partie : attend les autres joueurs
await api.gamification.demanderMedaille('Explorateur'); // médaille « attribuable » par l'interactif
api.gamification.bilan();                            // { xp, medailles, totalXp } depuis l'ouverture de la page
const medailles = await api.gamification.medailles(); // catalogue de l'interactif : [{ libelle, description, image,
                                                     //   condition, unique, attribuable, obtenue, obtenueLe }]
```

- `evenement()` est **jamais bloquant** : en mode autonome (sans `?nv=`), sans joueur identifié ou en cas d'erreur
  réseau, il rend `null` et le jeu continue. Chaque appel prolonge aussi la session du joueur.
- **Résultat d'une partie : `resultat(partie, type, donnees, { surAttente })`** (0.95.0, #609). Quand chacun joue de son côté
  (`partage: false`), un joueur peut finir avant les autres : la victoire et la fin ne sont pas encore connues. Le serveur
  garde son résultat et compte ses gains à la fin de l'épreuve, **même s'il a quitté l'écran ou fermé la page**. `resultat()`
  attend cette fin et rend les vrais gains ; `surAttente()` est appelée si le joueur doit patienter. Avec `evenement()`, le
  serveur fait la même chose, mais le jeu reçoit seulement `{ …, enAttente: true }`. Une épreuve partagée répond tout de suite.
- **Niveaux de difficulté** (0.84.0, #571, jeu qui déclare `x-navinum.difficultes`) : les règles lisent `difficulte`,
  l'`id` du niveau. Événement de `scoreSession` : niveau de la partie, contrôlé par le serveur, rien à envoyer. Autre
  événement : `evenement('salle.exploree', { difficulte: 'balade' })`, et `groupe` à plusieurs (le niveau de la partie
  l'emporte) ; absent ou non proposé par le placement, le niveau par défaut compte.
- **Découvertes** (#587, jeu qui déclare `x-navinum.decouvertes`) : `evenement('objet.examine', { objet: 'globe', groupe })`
  rapporte ses points une fois par partie et par élément (une fois par lancement sans `groupe` ; une fois par jour si elle est déclarée avec `parJour`, #854). Un envoi répété rend des
  gains vides, avec `totalXp` à jour. Format de la déclaration : kit du développeur, « Le manifeste ».
- `medailles()` : médailles de l'interactif (définies dans l'admin ou son manifeste), avec `obtenue` pour le joueur
  connecté (null sans joueur) — de quoi afficher « à gagner » et « déjà gagnées ». Null en mode autonome.
- `demanderMedaille()` lève les refus (`MEDAILLE_NON_ATTRIBUABLE`, `NON_IDENTIFIE`…, voir le module d'erreurs).

## Avatar du joueur

Chaque joueur peut se dessiner un avatar dans son profil du portail (#404) : visage, peau, coupe et couleur des
cheveux, yeux, bouche, accessoire, couleur de la tenue, fond. Seuls ses **réglages** sont enregistrés (un petit JSON
versionné, jamais d'image) ; la librairie le redessine partout en SVG, à partir de pièces qu'elle embarque (aucune
ressource en ligne). Le joueur connecté les porte : `joueur.avatarReglages` (null s'il n'a rien personnalisé ; le
portail affiche alors son ancien avatar).

```javascript
const joueur = await api.auth.exigerJoueur();
// Texte SVG, nom accessible « Avatar de Léa » ; sans `nom`, décoratif (aria-hidden)
vignette.innerHTML = NavinumAPI.avatar.dessiner(joueur.avatarReglages, { nom: joueur.pseudo, taille: 48 });
// Ou un élément prêt à insérer (interactif sans framework)
carte.prepend(NavinumAPI.avatar.element(joueur.avatarReglages, { nom: joueur.pseudo, taille: 40 }));
// Couleurs #rrggbb pour teindre un personnage (peau, cheveux, tenue, fond)
const { peau, cheveux, tenue } = NavinumAPI.avatar.couleurs(joueur.avatarReglages);
```

- Les réglages sont ceux du catalogue (`NavinumAPI.avatar.CATALOGUE`, `catalogue.json`, que le serveur lit aussi) :
  `reglagesValides(r)` applique la même règle que le serveur (version `v`, chaque réglage connu, rien d'autre).
- `reglagesDepuis(proposition)` rend toujours des réglages valides à partir d'une proposition venue d'ailleurs :
  formes connues gardées, couleurs (identifiant, `#rrggbb`, `rgb()`, `[r, g, b]`) ramenées à la plus proche de la
  palette (ΔE dans CIELAB), le reste par défaut. Le dessin passe toujours par elle : rien d'étranger au catalogue
  n'est inséré dans le SVG, et le nom est échappé.
- `auHasard(alea)` (« Au hasard »), `libelle(cle, valeur)` (« Coupe : bouclés »), `CATALOGUE.modeles` (6 modèles de
  départ), `CATALOGUE.defaut`.
- Le portail les modifie par `api.auth.modifierProfil({ avatarReglages })` (null pour retirer) : le joueur de
  l'appareil est mis à jour et ses abonnés (`api.auth.onChange`) prévenus.
- Les couleurs de l'avatar sont des données du joueur : elles ne suivent pas le thème (`--nv-*`).
- Le SVG empile des calques (fond, cheveux de derrière, buste, cou, oreilles, visage, joues, nez, yeux, sourcils,
  bouche, cheveux de devant, accessoire) teintés par des variables posées sur le `<svg>` (`--avatar-peau`,
  `--avatar-cheveux`, `--avatar-tenue`, `--avatar-fond` et leurs ombres).

### Avatar d'après une photo (#405, portail)

Le joueur se prend en photo dans le créateur ; l'avatar se compose avec les pièces du créateur, jamais à partir d'un
dessin d'IA. La photo n'est gardée ni sur l'appareil ni sur le serveur.

```javascript
const { disponible, autorise } = await api.portail.analysePortrait();   // ne lève pas
// Portrait carré cadré sur NavinumAPI.avatar.CADRAGE (ovale), 512 px
const { data, width, height } = contexte.getImageData(0, 0, 512, 512);
const couleurs = NavinumAPI.avatar.mesurerCouleurs(data, width, height);  // { peau, cheveux } mesurées sur l'appareil
let proposition;                                                        // absente en mode « couleurs seulement »
if (disponible && autorise !== false && consentementDonne) {
    proposition = await api.portail.analyserPortrait(canvas.toDataURL('image/jpeg', 0.85), { consentement: true });
}
brouillon = NavinumAPI.avatar.reglagesDepuisPhoto(brouillon, { couleurs, proposition });
```

- `CADRAGE` : l'ovale où placer le visage et les zones de mesure (joues, au-dessus du front), en fractions du côté.
- `mesurerCouleurs()` rend `null` pour une couleur dont la mesure n'est pas sûre (ombre, mèche, fond).
- `reglagesDepuisPhoto()` : couleurs mesurées d'abord, formes du serveur (coupe, accessoire), couleurs du serveur en
  secours ; le reste ne change pas, toute valeur inconnue est ignorée.
- `analyserPortrait()` exige `consentement: true` (sinon `VALIDATION`, rien n'est envoyé) ; refus `NON_AUTORISE`
  (moins de 15 ans), `TROP_DE_TENTATIVES` (5 par jour), `SERVEUR` (service désactivé ou en échec).

## Multijoueur

Module `api.multijoueur`, sans affichage : tout ce qu'il faut pour un jeu à plusieurs dans un groupe. Règle par
défaut : **le premier qui atteint l'objectif gagne**, et la partie se termine pour tout le groupe.

Le joueur est le **visiteur connecté** (`api.auth`, #58) : son jeton est joint à chaque appel, le nom n'est qu'un
libellé unique dans le groupe. Sans visiteur connecté, `rejoindre()` lève `NON_IDENTIFIE`.

```javascript
const partie = api.multijoueur.partie({ objectif: theme => questions(theme).length }); // ou un nombre

partie.onChange((etat, avant) => {
    // etat : { etape: 'hors'|'lobby'|'en_cours'|'terminee', groupe, nomGroupe, code, prive, places, options, exclu, fermee,
    //          moi, joueurs: [{ nom, score, leader, moi, parti }], leader, joueursMax, joueursMin, seul, variante, objectif, score, gagnant,
    //          victoire, debut, presents, epreuve }
    if (avant.etape === 'lobby' && etat.etape === 'en_cours') afficherQuestions(etat.theme);
    if (etat.etape === 'terminee') afficherPodium(etat.joueurs, etat.gagnant);
});

await api.auth.exigerJoueur();                  // ou api.auth.connecter({ pseudo }) : le joueur est ce visiteur
await partie.rejoindre('Classe 4B', 'Léa');     // groupe public : sa partie ouverte si besoin ; lobby (GROUPE_COMPLET, NOM_DEJA_PRIS…)
if (partie.etat().leader) await partie.demarrer('histoire'); // tous les joueurs démarrent ensemble
await partie.marquerPoint();                    // bonne réponse : +1 (contrôlé par le serveur ; envoi perdu : renvoyé au point suivant, 0.99.0)
partie.terminer();                              // fini sans atteindre l'objectif
await partie.quitter();                         // départ définitif ; page fermée : place gardée (reprendre())
```

### Entrée en partie : écrans communs (#426)

Tous les jeux à plusieurs entrent en partie par les **mêmes écrans**, fournis par la librairie (thème : composant
`nv-entree`) : « Créer une partie » / « Rejoindre une partie » (/ « Jouer seul » si le jeu le déclare), salle
d'attente du créateur (code à 4 caractères, « Partager » par les applications du téléphone, « Envoyer par e-mail » sur un ordinateur (0.100.0), « Copier le lien », « QR code » à scanner (0.101.0, pas sur une borne),
joueurs, « Lancer la partie » à partir du minimum de joueurs), saisie du code (refusé, il reste affiché et le premier caractère
tapé, ou un code collé, en commence un nouveau ; 0.117.1), salle d'attente d'un invité. Le lien
partagé fait entrer directement. Seul le créateur partage. Une partie gardée sur l'appareil mais quittée depuis plus
que le délai d'inactivité (#540) donne d'abord l'écran « Une partie t'attend » : « Reprendre » ou « Nouvelle partie »
(qui prévient d'abord si un coéquipier y joue encore, 0.123.0, #842).
Le même joueur dans un second onglet du navigateur voit l'écran « Le jeu est ouvert dans un autre onglet » (`ailleurs`,
0.76.0) : « Jouer dans cet onglet » y prend la main, l'autre onglet se retire.
Le même joueur sur **deux appareils** ne compte que pour un : après 10 s, la salle d'attente le dit sur les deux (0.122.0, #838),
sans rien bloquer, jusqu'au départ de l'un d'eux (`etat.autreAppareil`, `entree.modele().autreAppareil`).

```javascript
const partie = api.multijoueur.partie({ interactif: manifest.id });
const entree = api.multijoueur.entree(partie, {
    lancer: (p) => p.demarrer('niveau-1'),   // « Lancer la partie » (défaut : p.demarrer())
    seulChoisi: () => jouerSeul(),           // « Jouer seul », si x-navinum.joueurs.seul
});
entree.afficher(document.querySelector('#entree'));   // masqué pendant la partie
await entree.demarrer();   // retour après un rechargement (partie.reprendre()), sinon ?nvgroupe=<code>
```

- Places, à la racine du `configSchema` : `"x-navinum": { "joueurs": { "min": 2, "max": 6, "seul": true } }` ;
  `joueursMax` de la configuration de l'étape réduit `max`. État : `joueursMax`, `joueursMin`, `seul`. Lancer sous le
  minimum : `JOUEURS_INSUFFISANTS`.
- Rendu propre au jeu : `entree.modele()` / `entree.onChange(modele => …)` et les actions (`creer`, `saisir`,
  `rejoindre`, `partager`, `copier`, `lancer`, `quitter`, `versPortail`…). Fonctions seules : `NavinumAPI.Entree.outils`.
- **Départ garanti** (0.65.0, #428) : dans la salle d'attente, les écrans communs attendent le départ par
  `partie.attendre()` (nom `depart` dans le journal) : un téléphone dont le flux est muet passe quand même au jeu,
  la relecture déclenchant `onChange` comme une publication. Le jeu n'a rien à ajouter ; `entree.detruire()`
  abandonne l'attente (quitter la partie aussi).
- **Invitations nominatives** (0.68.0) : le créateur connecté avec un compte invite des joueurs présents sur ce jeu qui
  se montrent aux autres (« Inviter des joueurs » : liste jusqu'à 20, recherche au-delà) ; l'invité voit l'invitation
  sur l'écran du choix (« Accepter », « Refuser »). Une invitation vaut 10 minutes, réserve une place et est annulée au
  lancement si personne n'a répondu. Elle dit dans quelle étape se joue la partie (`invitation.etape`, 0.86.0). Sans les
  écrans communs :

```javascript
const { joueurs } = await api.presence.visibles({ interactif: manifest.id });
await partie.inviter(joueurs.map(j => j.cle));       // NON_LEADER, GROUPE_COMPLET, JOUEUR_INDISPONIBLE
// QR code du lien (créateur, dans le lobby, 0.101.0) : image SVG en `data:`, lien construit par le serveur
const { image, lien } = await partie.qrInvitation(); // NON_LEADER, PARTIE_DEMARREE, ETAPE_INACCESSIBLE (borne…)
const arret = api.multijoueur.invitations.suivre({ interactif: manifest.id }, (invitations) => afficher(invitations));
await partie.accepterInvitation(invitation.id, pseudo); // entre dans la partie ; INVITATION_INTROUVABLE
await api.multijoueur.invitations.refuser(invitation.id);
```

### Parties ouvertes et « Rejouer avec d'autres » (#499)

Le créateur peut **ouvrir** sa partie aux visiteurs du musée : elle est alors listée sur le portail et rejointe sans code.
Seuls les **comptes qui se montrent aux autres** ouvrent, voient et rejoignent ces parties ; un invité joue par code.

- **Écrans communs** : interrupteur « Partie ouverte » dans la salle du créateur, éteint au départ. Le compte qui ne se
  montre pas y lit pourquoi et peut toucher « Me montrer aux autres » (la case de son profil). Un joueur arrivé par la
  liste porte « Par les parties ouvertes » et le créateur peut le retirer. Rien à écrire dans le jeu.
- **Arrivée par `?nvouverte=<id>`** (lien du portail) : traitée par `partie.reprendre()`, donc par `entree.demarrer()`,
  une fois, joueur connecté ; le paramètre est ensuite retiré de l'adresse. Elle passe avant la partie gardée sur
  l'appareil. Refus : `partie.refusEntree()` → `{ code, message…, ouverte }`, affiché par les écrans communs.
  `api.multijoueur.idPartieOuverte()` dit si la page a été ouverte ainsi (identifiant ou null).
- **Panneau « Rejouer avec d'autres »**, dans l'écran de fin d'une partie jouée seul
  (`NavinumAPI.equipe.joueeSeul(partie.etat())`, bots non comptés, 0.87.0) :

```javascript
const panneau = api.multijoueur.rejouerAvecDautres({
    partie,                                       // la partie de la page, celle de api.multijoueur.entree()
    element: document.querySelector('#suite'),    // un élément vide de l'écran de fin
    texte: 'À plusieurs, on gagne plus d’XP.',    // facultatif
    seul: () => recommencer(),                    // « Rejouer seul » ; masqué sans cette option
    rejointe: () => montrerSalle(),               // le joueur est en salle d'attente : afficher les écrans communs
});
// en quittant l'écran de fin
panneau.detruire();
```

  Il montre au plus 4 parties du même jeu, tenues à jour en direct, puis « Créer une partie ouverte ». Compte qui ne se
  montre pas, invité, borne partagée : le nombre de parties et « Créer une partie », avec un code. Pour tous, « Rejoindre
  avec un code » (0.88.0) : la saisie du code remplace la liste, dans le panneau. Autres options : `nom`,
  `interactif`, `titre`, `creer` (options de `partie.creer()`), `retour` (`false` pour masquer « Autres jeux », ou une
  fonction). Rendu propre au jeu : sans `element`, `panneau.modele()` / `onChange()` et les actions `rejoindre(id)`,
  `creer()`, `seMontrer()`, `rejouerSeul()`, `retour()` ; code : `demanderCode()`, `saisirCode(texte)`,
  `rejoindreParCode()`, `fermerCode()` (`modele().saisie` : `{ code, cases, complet, reste, peutRejoindre }` ou null).
  Entrée refusée depuis une partie finie (complète, commencée, réseau…) : l'étape reste `terminee`, donc l'écran de fin
  et le message du panneau aussi (0.87.0).
- **Sans les écrans communs** :

```javascript
await partie.creer('Léa', { ouverte: true });     // ou, dans le lobby : partie.regler({ ouverte: true })
partie.etat().ouverte;                            // { id, depuis } ou null
const { acces, total, parEtape, parties } = await api.multijoueur.ouvertes.lister({ interactif: manifest.id });
// acces : 'ouvert' (parties données) | 'cache' (compte qui ne se montre pas) | 'invite' (total et parEtape : tout le musée)
// parEtape : nombre de parties par identifiant d'étape, pour tous (0.88.0)
const arret = api.multijoueur.ouvertes.suivre({ interactif: manifest.id }, (liste) => afficher(liste));
await partie.rejoindreOuverte(parties[0].id, 'Tom');
```

  Chaque partie dit qui attend (`hote.pseudo`, `hote.avatar`, `hote.avatarReglages` pour `NavinumAPI.avatar.dessinerAvatar()`),
  à quoi (`jeu`, `titre`), les places (`joueurs`, `max`, `places`) et depuis quand (`depuis`). `etape`, `exposition` et `lien`
  (0.88.0) disent où elle se joue : le portail s'en sert, un jeu n'en a pas besoin. `rendezVous` (0.88.0, `{ titre, heure }` ou
  null) : partie ouverte par le musée à une heure annoncée ; tant que `joueurs` vaut 0, montrer son titre plutôt que l'hôte.

- Erreurs : `PROFIL_CACHE`, `NON_IDENTIFIE` (invité), `SESSION_INTROUVABLE` (partie lancée ou refermée),
  `GROUPE_COMPLET`, `EXCLU`. Au lancement, la partie quitte la liste ; l'interrupteur repart éteint à la partie suivante.

### Créer un groupe et inviter (#105)

Pour un jeu en ligne, l'**hôte** crée le groupe et partage un **code court** ou un **lien** ; il n'y a pas de recherche
de joueurs inconnus. Un groupe créé par `creer()` est **privé par défaut** : il ne se rejoint que par son code et
n'apparaît jamais dans la liste publique des groupes.

```javascript
// Hôte
const etat = await partie.creer('Léa');                 // privé, nom généré (« Les Castors curieux »)
// ou : partie.creer('Léa', { nomGroupe: 'Les Archivistes', prive: false, options: { duree: 5 } })
afficher(etat.nomGroupe, etat.code, partie.lienInvitation()); // lien = page + ?nvgroupe=K7P2, sans le jeton ?nv=
await partie.regler({ nomGroupe: 'Les Explorateurs', options: { duree: 10 } }); // lobby, hôte seulement
await partie.exclure('Tom');                            // Tom ne peut plus revenir ; chez lui : etape 'hors', exclu: true
if (etat.leader) await partie.demarrer();

// Invités
const code = api.multijoueur.codeInvitation();          // code lu dans le lien, ou null
await partie.rejoindreParCode(code || saisie, 'Tom');   // espaces, tirets, minuscules tolérés
```

- État : `groupe` (identifiant à transmettre tel quel, ex. événements `groupe`), `nomGroupe` (à afficher), `code`,
  `prive`, `places` (places restantes), `options` (réglées par l'hôte, `{}` sinon), `exclu`, `difficulte` (niveau de la
  partie, voir [Niveaux de difficulté](#niveaux-de-difficulté)).
- Erreurs : `SESSION_INTROUVABLE` (code inconnu), `EXCLU`, `TROP_DE_TENTATIVES` (trop de codes essayés),
  `NON_LEADER`, `PARTIE_DEMARREE` (réglages et exclusion : dans le lobby seulement, sauf le niveau de difficulté).
- **Partie fermée sans le joueur** (0.95.0, #609) : plus personne n'est là depuis le délai de retour (`x-navinum.retour.delai` ;
  15 minutes au moins dans une salle d'attente), le serveur ferme la partie. Le joueur qui sort de veille passe à l'étape
  `hors` avec **`etat.fermee: true`**, en pleine partie comme dans la salle d'attente, sans reprise possible ; les écrans
  communs lui disent pourquoi. Un jeu qui dessine ses propres écrans revient à son accueil dès l'étape `hors`.
- **Partie d'une autre étape** (0.86.0, #591) : le même jeu peut être placé dans plusieurs étapes réglées différemment. Une
  partie se joue toujours avec la configuration de **son** étape. Si la page du joueur vient d'ailleurs, toute entrée
  (`rejoindre()`, `rejoindreParCode()`, `accepterInvitation()`, `creer()` d'un groupe public déjà
  ouvert, `reprendre({ forcer: true })`) remplace la page par l'étape de la partie, une seule fois ; la promesse reste en attente. Dans la
  nouvelle page, `partie.reprendre()` termine l'entrée : **appelez-la au démarrage** (`entree.demarrer()` le fait), même
  si votre jeu n'a pas de retour. Refusée entre-temps (partie complète, lancée…), elle rend null et
  `partie.refusEntree()` donne l'erreur, une fois ; `partie.partieGardee()` (0.118.0, #790) dit alors si le joueur peut revenir dans la
  partie d'où il venait, par `partie.reprendre({ forcer: true })` (« Revenir à ta partie » des écrans communs). Sans ce choix du joueur,
  `reprendre()` rend null jusqu'à sa prochaine entrée : la page ne repart pas d'elle-même. Étape qui n'est pas accessible : `ETAPE_INACCESSIBLE`, sans changer de
  page. **Partie gardée d'une autre étape** (0.126.1) : `reprendre()` au démarrage rend null et la page reste à l'étape que le joueur vient
  d'ouvrir ; `partie.partieGardee()` lui propose d'y revenir. Un jeu qui force le retour de lui-même passe `conduire: false`.
- **Partie en réserve** (0.117.0, #786) : `partie.mettreEnReserve()` met de côté la partie en cours (une mission jouée seul, par exemple)
  pendant que le joueur en choisit une autre. Les écrans communs montrent le choix, `etat.enReserve` est vrai, et la partie continue sur le
  serveur (page rechargée : `reprendre()` y revient). Elle n'est quittée qu'une fois le joueur entré ailleurs : création refusée, code faux ou
  groupe complet ne la font pas perdre. `partie.mettreEnReserve(false)` : le joueur y revient. Sans effet hors d'une partie.
- `rejoindre(nom, joueur)` reste le chemin des groupes **publics** désignés par leur nom (borne, classe au musée).
- **Un seul onglet par jeu et par joueur** (0.76.0, #506) : la page qui entre dans une partie prend un verrou du
  navigateur (Web Locks, `navigator.locks`, nom `navinum:partie:<interactif>:<visiteur>`) et le garde jusqu'à sa
  sortie (`quitter()`, exclusion, fin du groupe) ou sa fermeture. Dans un autre onglet, le même joueur reçoit
  `JEU_OUVERT_AILLEURS` de `reprendre()`, `creer()`, `rejoindre()`, `rejoindreParCode()` et `accepterInvitation()`,
  sans appel au serveur ni flux temps réel ouvert (deux onglets en HTTP/1.1 prenaient sinon toutes les connexions
  permises vers le serveur). Option de configuration `verrous` (`navigator.locks` par défaut, `null` : aucune
  vérification, comme sans Web Locks).
- **Un seul onglet actif** (0.76.0, #540) : `reprendre()` refusé par le verrou rend **null** (plus d'erreur) ; tout
  refus met l'état à **`ailleurs: true`** (`partie.ouverteAilleurs()`). Les écrans communs affichent alors l'écran
  **`ailleurs`** (« Le jeu est ouvert dans un autre onglet ») et son action `entree.jouerIci()`. **`partie.jouerIci()`**
  (« Jouer dans cet onglet ») prend le verrou à l'autre onglet (Web Locks `steal`) et revient dans la partie
  (`reprendre({ forcer: true })`) ; l'autre onglet se retire sans quitter la partie côté serveur ni effacer la reprise
  (étape `hors`, `ailleurs: true`, journal `partie.ailleurs`), puis **recharge sa page** : option de
  `api.multijoueur.partie()` `retrait` (`'recharger'` par défaut ; `'etat'` : le jeu gère `etat.ailleurs` lui-même).
  `abandonnerReprise()` lève `JEU_OUVERT_AILLEURS` au lieu de quitter la partie jouée ailleurs (avec `?nvnouvelle=1`,
  `reprendre()` rend null et `ailleurs: true`).

- Le jeton de lancement (`api.launch()`) est transmis : le serveur impose le nombre maximum de joueurs du parcours.
- Temps réel sur le canal **privé** de la partie (jeton remis par le serveur, renouvelé s'il expire), état relu à
  chaque (re)connexion, reprise sans perte après une coupure ; une relecture dont la réponse arrive après un état plus
  récent reçu par le flux (réseau lent) est ignorée (0.76.0, #507 ; journal `etat.relu` avec `perimee: true`), comme la
  réponse à une action arrivée en retard (0.95.1, #624) : l'état d'une partie ne revient jamais en arrière ;
  **retour de la page** (0.63.0, #428) : quand la page redevient visible (sortie de veille), est restaurée ou retrouve
  le réseau, l'état de la session et l'état partagé sont relus tout de suite (journal `etat.relu`, cause `retour`,
  `restauree` ou `en-ligne`) ; si le flux n'a toujours rien reçu 4 s plus tard, il est relancé
  (`connexion.relancee`). Une annonce publiée pendant la veille (départ, manche suivante) arrive ainsi au retour ; pour une attente,
  `partie.attendre()` relit en plus à intervalle croissant (0.64.0, voir « Attente garantie ») ;
  **page cachée pendant la partie** (0.66.0, #441) : veille, autre application ou onglet, page gelée (`freeze`) : la
  page ferme aussitôt son flux, le hub la sort de la présence et l'arbitre suivant prend la main sans attendre que le
  hub constate la coupure (journal `presence.retrait`) ; revenue, elle rouvre le flux (avec `Last-Event-ID`), relit
  l'état, et ne redevient arbitre qu'ensuite (`presence.reprise`) ; délai réglable `Partie.RETRAIT_CACHEE` (0 ms) ; `etat.presents` = joueurs connectés en ce moment, sans ceux marqués `parti` (page fermée ou rechargée, #357) ;
  `etat.debut` = heure absolue du démarrage côté serveur (`api.horloge.ecoule(etat.debut)`).
- Après la fin, les scores continuent d'arriver (joueurs qui finissent après nous) ; notre score n'est jamais écrasé
  par un état plus ancien.

### Attente garantie : `partie.attendre()` (#428)

> Depuis la version 0.64.0

Un jeu qui attend une information (le départ de la partie dans le salon, l'annonce de la manche suivante par l'hôte
dans l'état partagé) ne doit jamais dépendre d'une seule publication : un téléphone en veille ou un flux muet la
manque. `attendre(condition, options)` la garantit :

```javascript
// Salon → jeu
await partie.attendre((etat) => etat.etape === 'en_cours', { nom: 'depart' });
// Annonce de l'hôte dans l'état partagé ; abandon au bout d'une minute
const manche = await partie.attendre((etat, partage) => partage?.manches?.[3], { nom: 'manche-3', delaiMax: 60000 });
if (manche === null) afficherAttenteTropLongue();
```

- `condition(etat, partage)` reçoit l'état de la partie et le contenu de l'état partagé connu (null s'il n'a jamais été
  lu) ; elle est vérifiée tout de suite, puis à chaque changement de l'un ou de l'autre. La promesse rend la **valeur**
  qu'elle renvoie dès qu'elle est vraie.
- Tant qu'elle ne l'est pas, la librairie relit l'état de la session et l'état partagé après **2 s, 4 s, puis toutes
  les 8 s** (`Partie.INTERVALLES_ATTENTE`). Ces relectures passent aussi par `onChange` et `onEtatPartage`.
- Abandon : `delaiMax` (ms) dépassé, `signal` (`AbortController`) abandonné, partie quittée → la promesse rend `null`
  (jamais d'erreur, sauf celle levée par la condition elle-même). Hors d'une partie : `null` tout de suite si la
  condition n'est pas déjà remplie.
- Journal (#425) : `attente.debut`, puis `attente.satisfaite` ou `attente.abandonnee` (`nom`, `duree` en ms,
  `relectures`, `cause` : `delai`, `signal`, `sortie`, `erreur`) ; chaque relecture est un `etat.relu` de cause
  `attente`. `nom` est un repère du jeu : jamais de donnée personnelle.

### Signaux éphémères : positions, signaux prédéfinis, réactions (#255)

> Depuis la version 0.41.0

Messages courts entre les joueurs d'un groupe, **jamais gardés** (ni en base ni dans l'état de la partie) : position
de chaque joueur dans un jeu en temps réel, « Viens ici », repère posé, réaction. Seuls les joueurs connectés les
reçoivent ; un joueur qui arrive ne voit pas les anciens.

```javascript
// Envoi : appeler aussi souvent qu'on veut, la librairie tient le rythme du groupe
partie.signaler('position', { x: Math.round(perso.x), y: Math.round(perso.y), dir: perso.direction });
partie.signaler('viens-ici', { x: 12, y: 40 });

// Réception : { joueur, type, donnees, moi, a } (a = heure du serveur, ms)
partie.onSignal(({ joueur, type, donnees, moi }) => {
    if (moi) return;                                     // le hub renvoie aussi nos propres signaux
    if (type === 'position') fantomes.get(joueur)?.allerVers(donnees.x, donnees.y);   // à interpoler
});
```

- **Rythme** : un signal par joueur tous les `x-navinum.signaux.intervalle` ms (racine du `configSchema` de
  l'interactif, **250 ms par défaut**, jamais moins que la limite du serveur, 100 ms par défaut). Un signal qui arrive
  trop tôt attend son tour ; un nouveau signal **du même type remplace** celui qui attend (seul le dernier part) ; les
  types en attente partent chacun leur tour.
- `type` : `^[a-z][a-z0-9._-]{0,31}$` ; `donnees` : JSON, **512 octets** au plus. Sinon `signaler()` lève `VALIDATION`.
- **Un seul envoi à la fois** (#609) : si le serveur met plus d'un intervalle à répondre (réseau lent, serveur chargé), la
  suite attend sa réponse, 5 s au plus, et seule la dernière donnée de chaque type part. Un signal perdu (réseau,
  `TROP_DE_REQUETES`) est suivi d'une seconde de pause ; il ne repart que si rien de plus récent du même type ne l'a
  remplacé, et pas au-delà de 5 s.
- **Signaux qui se complètent** (un chemin, des annonces : en perdre un fausse la suite) : tant que
  `partie.signalEnCours(type)` est vrai, garder les nouvelles données et les mettre toutes dans le signal suivant.
- Jamais bloquant : erreurs réseau et refus du serveur journalisés ; hors d'un groupe, `signaler()` rend `false`.
- Pour des positions : envoyer quand la direction ou la vitesse change (pas à chaque image), interpoler chez les autres.
- Sans le module (jamais renvoyé si le réseau manque) : `api.sessions.signal(groupe, { type, donnees }, { visiteurToken })` (`POST /api/session/{id}/signal`
  → 202), publié sur le canal de la partie (`partie.signal` → `{ joueur, type, donnees }`).

### Bot : un joueur seul ne joue jamais seul (#332)

> Depuis la version 0.50.0

Un interactif déclare un bot à la racine de son `configSchema` ; au **départ** d'une partie qui n'a **qu'un joueur
présent**, le serveur ajoute ce bot. Si un second joueur rejoint avant le départ, il n'y a pas de bot.

```json
"x-navinum": { "bot": { "mode": "navigateur", "noms": ["Pinceau", "Vernis", "Fusain"],
                        "niveaux": ["facile", "moyen", "difficile"], "defaut": "facile", "champ": "niveauBot" } }
```

- `mode` : `navigateur` (l'appareil du joueur anime le bot : le « cerveau » est dans l'interactif). Le mode `serveur`
  (le serveur fait jouer le bot, pour les jeux aux réponses secrètes) n'existe pas encore : un manifeste qui le
  demande est refusé à l'import.
- `noms` : libellés possibles (le serveur en tire un que ne porte aucun joueur) ; `niveaux`, `defaut` (le premier
  par défaut) ; `champ` : champ de la configuration qui règle le niveau par placement (`niveauBot` par défaut), à
  déclarer dans `properties` avec un `enum` pris dans `niveaux`.

```javascript
for (const bot of partie.bots()) cerveau.animer(bot);          // [{ id, nom, niveau, score }] : bots à animer ici
partie.marquerPoint({ bot: bot.id });                          // point au nom du bot
partie.signaler('position', { x, y }, { bot: bot.id });        // signal au nom du bot (son propre rythme)
partie.onSignal(({ joueur, bot, pilote }) => { if (pilote) return; /* … */ });
```

- Le bot est dans `etat.joueurs`, après les joueurs, avec `bot: true`, `id`, `niveau` et `pilote` (animé par cette
  page). Il ne prend pas de place (`etat.places`), n'est jamais hôte ni « présent ».
- Seul l'appareil qui l'anime peut marquer ou signaler en son nom (le serveur refuse les autres, `NON_AUTORISE`).
- Un bot n'est **jamais crédité** : ni XP, ni médaille, ni mémoire, ni compté parmi les `joueurs` des événements de
  fin de partie. S'il atteint l'objectif d'une partie, il la gagne (`gagnant` = son libellé).
- Signal reçu d'un bot : `bot` (son identifiant) et `pilote` (envoyé par cette page : à ignorer comme `moi`).
- Sans le module : `{ score, bot }` pour `api.sessions.updateScore`, `{ type, donnees, bot }` pour
  `api.sessions.signal` ; l'état de la partie porte `bots: [{ id, name, bot, niveau, score, pilotePar }]`.

### Messages vocaux : bouton « parler » (#265)

> Depuis la version 0.48.0

Le joueur **maintient** un bouton, sa voix (20 s au plus par défaut) part à son groupe, qui l'entend dès la fin de
l'enregistrement. Ce n'est pas une conversation en continu, et aucun service extérieur n'est utilisé.

```javascript
const voix = api.voix.pour(partie, { touche: 'v' });          // touche dédiée facultative
const debrancher = voix.brancher(document.querySelector('#parler'));
voix.onEtat(({ disponible, micro, restant, parle, lectureBloquee }) => {
    boutonParler.hidden = !disponible && !micro;
    jauge.textContent = micro && restant !== null ? `${Math.ceil(restant / 1000)} s` : '';
    qui.textContent = parle ? `${parle} parle…` : '';          // indication de qui parle
    boutonEcouter.hidden = !lectureBloquee;                    // bouton qui appelle voix.ecouter()
});
voix.onErreur((info) => afficherMessage(info.message));       // micro refusé, TROP_DE_REQUETES…
voix.onMessageVocal(({ joueur, moi }) => { if (!moi) journal.ajouter(`Message de ${joueur}`); });
```

- **Micro coupé par défaut** : l'accès n'est demandé qu'au premier appui ; le micro est rendu dès l'arrêt. Refus du
  joueur ou navigateur sans enregistreur : `MICRO_INDISPONIBLE` (réessayable).
- **Bouton** (`brancher`) : maintenu à la souris ou au doigt, ou **Espace / Entrée** quand il a le focus, ou la touche
  dédiée n'importe où dans la page (sauf dans un champ de saisie). Il reçoit `aria-pressed` et `data-nv-voix`
  (`pret`, `micro`, `envoi`, `indisponible`) pour son style ; lui donner `touch-action: none` (sinon un début de
  défilement sur écran tactile coupe l'enregistrement). Sans `brancher` : `commencer()` / `arreter()` / `annuler()`.
  Une seule instance `api.voix.pour(partie)` par partie.
- **Enregistrement** : `MediaRecorder`, WebM/Opus (MP4/AAC sur Safari), 32 kbit/s ; arrêt et envoi **automatiques** à
  la durée maximale ; un appui de moins de 0,4 s n'envoie rien (fausse manœuvre).
- **Lecture** : les messages des autres sont lus **à la suite** (file d'attente, 20 au plus), jamais pendant son propre
  enregistrement (le message coupé reprend après) ; ses propres messages ne sont pas rejoués
  (`ecouterMesMessages: true` pour le faire, `lecture: false` pour les lire soi-même). Si le navigateur refuse la
  lecture automatique, `lectureBloquee` passe à `true` : appeler `voix.ecouter()` depuis un clic.
- **Disponible** (`disponible`, `raison`) : navigateur capable (`navigateur`), messages permis par le jeu et le musée
  (`desactive`), partie en cours (`hors-partie`), au moins deux joueurs (`seul`). Réglages donnés par le serveur
  (`session.vocal` → `{ actif, duree }`), qui recontrôle tout à chaque envoi.
- `voix.couperSon(true | false)` : coupe ou rétablit le son des messages reçus (`sonCoupe`) ; ils restent annoncés par
  `onMessageVocal`.
- `voix.signaler(message)` : signale un message reçu (contenu déplacé), journalisé pour l'organisateur.
- `voix.fermer()` : arrête tout (à la sortie de l'écran de jeu).
- Côté jeu : `"x-navinum": { "vocal": false }` à la racine du `configSchema` pour s'en passer, ou
  `{ "vocal": { "duree": 15 } }` (30 s au plus). Le musée les coupe avec `vocal: false` ; ils le sont toujours
  en mode borne.
- Sans le module : `api.sessions.envoyerVocal(groupe, { fichier, duree }, options)`, `lireVocal(url, options)` (Blob),
  `signalerVocal(url, options)`.

## En-tête commun

Depuis 0.114.0 (#704), un jeu affiche le **même en-tête que le portail**, dans le même ordre : **accueil, retour, nom, XP, profil**.

```javascript
if (config.bandeau !== false) api.bandeau.afficher({ entete: true });   // mêmes autres options que les coins
api.bandeau.ecran({ enPartie: false, retour: null });                   // choix du niveau : retour à la page du jeu
api.bandeau.ecran({ enPartie: true, retour: () => choixDuNiveau() });   // en jeu : retour au choix du niveau
```

- **Nom** : le titre de l'étape (`api.contexte.etape.titre`), sinon le libellé de l'interactif, ou `ecran({ nom })`. Une ligne, il prend la
  place restante et se termine par « … » ; les lecteurs d'écran ont le nom entier.
- **Accueil** : `urlPortail()`. **Retour** : un écran en arrière. Écran d'entrée d'une partie (code, salle) → choix de départ ; puis
  `ecran({ retour })`, fonction du jeu ; sinon, ou si elle rend `false`, la page du jeu sur le portail (`urlFiche()`).
- **En partie, les deux demandent un appui maintenu** (1,5 s, souris, doigt, Entrée ou Espace) ; ailleurs, un appui suffit. Sans `enPartie`,
  la librairie le sait par la partie `api.multijoueur` (étape `en_cours`) ; sans partie connue, l'appui maintenu est demandé.
- **Compte** : XP et avatar, ou « Se connecter » sans joueur. Écran du musée : « Terminer » tant qu'un joueur est en place, ni « Se
  connecter » ni crédits. Le panneau du profil est celui des [coins](#coins-navinum).
- **Plein écran** : dans la barre, page couchée ou debout. Debout avec « Terminer » (écran du musée), il est dans le panneau du profil.
- **Mise en page** : la barre est fixe. Le jeu commence dessous avec `--nv-entete-place` (60 px, 52 px sur un téléphone couché, encoche
  comprise) : `padding-top: var(--nv-entete-place)`. La page reçoit `body.nv-avec-entete`. Écrans d'entrée communs : ils laissent la place
  eux-mêmes ; un jeu qui l'a déjà laissée au-dessus d'eux pose `--nv-entree-haut: 0px`.
- **Compatibilité** : sans `entete: true`, les deux coins restent, avec leurs règles de mise en page.

## Coins Navinum

Sans l'option `entete` (jeux construits avant 0.114.0). Le panneau du profil, les notifications et les gains décrits ici valent aussi pour
l'en-tête commun.

Depuis 0.60.0 (#427), le bandeau laisse la place à **deux coins flottants**, en surimpression : ils ne réservent
aucune place au jeu, en portrait comme en paysage. L'objet reste `api.bandeau`.

- **Coin gauche** : **retour au portail** (icône maison, confirmé par un **appui maintenu 1,5 s** : un anneau se
  remplit, un appui bref annonce « Maintiens pour revenir à l'accueil ») et **plein écran** (masqué si l'appareil ne le
  permet pas, comme sur iPhone ; `pleinEcran: false` pour le masquer).
- **Écran du musée** (0.98.0, #5) : à gauche, **« Terminer »** tant qu'un joueur est en place (`api.poste.terminer()`), avec son texte sur
  un grand écran, en icône à la place du plein écran sur une page étroite. Le panneau n'a alors ni « Mon profil », ni « Ce n'est pas
  moi », ni « Crédits ». Sans les coins (`bandeau: false`), le jeu montre « Terminer » lui-même ; l'inactivité ferme de toute façon.
- **Coin droit** : l'**avatar** du joueur (son avatar dessiné #404, sinon son initiale). Il ouvre le **panneau du
  profil** : pseudo, XP (détail par typologie au survol), médailles et niveau, **dernières notifications** (5 au
  plus, la plus récente d'abord), lien **Mon profil**, **« Ce n'est pas moi »** et **Crédits**. Une
  **pastille dorée** signale du nouveau depuis la dernière ouverture ; Échap ou un toucher ailleurs ferme le panneau.
- **Sans joueur ou invité** (0.105.0, #677) : le panneau propose « Créer un compte » et « Se connecter » (invité : « Créer un
  compte » d'abord, il garde sa progression ; les deux depuis 0.109.0) ; « Choisir un pseudo » s'y ajoute si le jeu l'a demandé par `proposerPseudo()`. Avant de
  quitter la page, `avantConnexion` (à défaut `avantPortail`) est attendu 2 s au plus. Un échec est dit dans le panneau. Rien de cela en
  mode borne ni sur un écran du musée.
- **Popin du profil** (0.76.0, #542) : « Mon profil » ouvre une popin **au-dessus du jeu**, qui reste chargé dessous
  et reprend à la fermeture (bouton Fermer, 44 px en haut à droite, ou Échap). Elle affiche la page `/profil/jeu` de
  Navinum (pseudo, avatar, compte, sans « Mes données ») dans un cadre ; le jeu n'a rien à faire. Le joueur affiché est
  **celui du jeu** : la page le demande par `postMessage` (`navinum:profil-pret`), les coins le lui envoient
  (`navinum:profil-joueur`, pour l'origine du site Navinum seulement) ; un profil enregistré revient
  (`navinum:profil-modifie`) et est reporté sur le joueur (`api.auth.appliquerProfil()`, interne) : pseudo et avatar
  des coins redessinés. « Créer un compte » et, si la session est finie, « Se connecter » y sont confiés au jeu
  (`navinum:profil-compte`, 0.105.0). Seuls les messages du cadre de la popin ouverte, venus de l'origine du site, sont traités.
  Ctrl/Cmd + clic sur le lien ouvre la page du portail à part. Par code : `api.bandeau.profil(true|false)`.
  Pour un interactif hébergé hors du sous-domaine des interactifs, sa CSP doit autoriser le site Navinum en
  `frame-src`, et ce site doit l'accepter en `frame-ancestors` (voir le kit).
- **Crédits** (0.88.0, #614) : le lien ouvre la page des crédits du portail (`/credits#interactif-<id>` : auteurs, sources et
  licences des œuvres du jeu) dans un nouvel onglet, sans quitter la partie. Visible même sans joueur identifié ; masqué sur
  une borne partagée (`modeBorne`), où personne ne pourrait refermer l'onglet.

```javascript
if (config.bandeau !== false) api.bandeau.afficher();   // réglage « bandeau » de la configuration (manifeste)
api.bandeau.afficher({ avantPortail: () => api.memoire.ecrire(etat) }); // enregistrer avant le retour au portail
api.bandeau.proposerPseudo(() => ouvrirMonPanneauPseudo()); // jeu qui s'ouvre sans joueur (0.105.0)
api.bandeau.notifier({ texte: 'Bonus débloqué', type: 'recompense', icone: '★' }); // canal générique
api.bandeau.panneau(true);                              // ouvrir le panneau du profil par code
api.bandeau.profil(true);                               // ouvrir la popin du profil par code (#542)
api.bandeau.masquer();                                  // borne, écran sans coins…
```

- **Sources** : le joueur (`api.auth`, suivi à chaque changement), sa progression (`api.portail.progression()`), ses
  gains en direct (`api.gamification.onGains()`), et toute partie créée par `api.multijoueur.partie()` (suivie
  automatiquement, `api.bandeau.suivrePartie()`) : arrivées et départs du groupe, points des autres, éléments trouvés
  d'une épreuve partagée, fin de partie. Un bot porte toujours la marque « robot » (« Pinceau (robot) joue avec toi »).
- **Notifications** : `notifier()` les annonce aux lecteurs d'écran (`aria-live="polite"`), les garde dans le panneau
  et allume la pastille ; elles ne masquent jamais le jeu. `{ discret: true }` : annoncée seulement.
- **Gains animés**, communs à tous les jeux : un « +N XP » s'envole de l'avatar, et chaque **nouvelle médaille** est
  célébrée 3,6 s sous l'avatar (illustration ou 🏅, « Nouvelle médaille ! », libellé), une à la fois. Animations
  réduites si le visiteur le demande (`prefers-reduced-motion`).
- **Score et actions du jeu** : dans le jeu lui-même. Le score s'affiche façon arcade (voir [Score arcade](#score-arcade)) ;
  pause, son, règles sont des boutons du jeu. `api.bandeau.score(n)` retient seulement la valeur (il n'est plus
  affiché) ; `actions()`, `majAction()`, `replier()`, `deplier()` n'existent plus.
- **« Ce n'est pas moi »** (appareil partagé : borne, tablette de classe) : quitte les parties suivies, déconnecte le
  joueur (session révoquée, oublié sur l'appareil) puis recharge l'interactif, qui repart de zéro. Autre comportement :
  `api.bandeau.afficher({ apresPasMoi: () => retourAccueil() })` ; aussi par code : `await api.bandeau.pasMoi()`.
- **Retour au portail** : `urlPortail()` est la page de l'exposition du lancement (`?nv=`), sinon l'accueil du
  portail ; `libelleRetour()` donne le texte du bouton de fin de partie (« Autres jeux », ou « Retour à l'accueil » sans
  exposition, 0.100.0) ; `avantPortail` est attendu 2 s au plus et ne bloque jamais.
- **Plein écran** : le même service est disponible pour un jeu (`api.pleinEcran.possible()`, `basculer()`,
  `onChange()`). Un jeu peut verrouiller l'orientation en plein écran :
  `api.pleinEcran.onChange(actif => { if (actif) api.pleinEcran.verrouillerOrientation('landscape'); })`. Seul Android
  le permet (rend `false` sans erreur sur iPhone et sur ordinateur) : chaque jeu reste bon en portrait et en paysage.
- **Mise en page** : le jeu garde libres les deux coins du haut, `--nv-coins-taille` (44 px) + `--nv-coins-marge`
  (8 px), encoche comprise (`env(safe-area-inset-*)`). La page reçoit `body.nv-avec-coins`.
- Styles : composants `nv-coins`, `nv-coin`, `nv-profil`, `nv-celebration` du thème (`/theme/navinum.css`, chargé
  s'il manque) ; aucune couleur propre à l'interactif. Rendu personnalisé :
  `new NavinumAPI.Bandeau(api, { vue: options => ({ rendre, detruire }) })`.

## Commandes de déplacement

Commandes communes aux jeux qui déplacent un personnage (#427, reprises des Archives oubliées) : **clavier**
(flèches, ZQSD, WASD ; Entrée pour l'action) et **joystick virtuel**, à droite sous le pouce, translucide, affiché
seulement sur un écran tactile. Le joystick remplace les flèches à l'écran.

```javascript
const commandes = api.commandes.ecouter({
    actif: () => !panneauOuvert,          // pas de déplacement pendant un panneau, une pause…
    onAction: () => examiner(),            // Entrée (sauf sur un bouton ou un lien qui a le focus)
});
function image() {                         // à chaque image : direction à l'écran, intensité de 0 à 1
    const d = commandes.direction();
    avancer(d.x * d.intensite, d.y * d.intensite);
}
// jeu sur une grille : un pas par changement de direction
commandes.onChange(d => { const sens = NavinumAPI.commandes.directionCardinale(d); if (sens) pas(sens); });
// jeu sur une grille où l'on avance tant qu'une direction est tenue : à chaque image
const sens = commandes.directionCardinale(); // 'haut', 'bas', 'gauche', 'droite' ou null
commandes.arreter();                       // fin de partie : écouteurs retirés, joystick ôté
```

- `directionCardinale()` (0.61.0) : la direction réduite aux quatre directions. Au clavier, **la dernière touche
  enfoncée l'emporte** : on tourne sans lâcher la précédente (deux touches ne s'annulent pas). Au joystick, la
  composante la plus forte. Exemple : Dévoilement.
- Masquer le joystick hors du jeu (cartel, pause) : `commandes.joystick.hidden = true` (règle `.nv-joystick[hidden]` du
  thème).

- Options : `joystick` (`true` par défaut : créé par la librairie, fixe, en bas à droite ; un élément : le joystick du
  jeu, qui contient `.nv-joystick__bouton` ; `false` : clavier seulement), `parent`, `touchesAction` (`['Enter']`).
- Une saisie (`input`, `textarea`, `dialog`…) garde ses touches ; les raccourcis (Ctrl, Alt, ⌘) sont ignorés ; quitter
  la fenêtre relâche tout. Le joystick tenu l'emporte sur le clavier.
- Fonctions pures, sans instance : `NavinumAPI.commandes.directionClavier(touches)`, `directionJoystick(dx, dy, rayon)`,
  `borneJoystick(dx, dy, rayon)`, `directionCardinale(d)`, `estToucheDeplacement(cle)`, `TOUCHES`.
- Styles : composant `nv-joystick` du thème (`--nv-joystick-taille`, 128 px ; 112 px en paysage sur téléphone).

## Accessibilité

`NavinumAPI.accessibilite` (aussi `api.accessibilite`, ou `import { annoncer, pieger } from '@navinum/api/accessibilite'`,
#454) : ce que tous les jeux refaisaient chacun, sans instance.

```javascript
const { annoncer, pieger } = NavinumAPI.accessibilite;

annoncer('Manche 2 sur 5 : à toi de jouer');   // manche, tour, score, fin : en texte, jamais seulement dessiné

const liberer = pieger(panneau, { echap: fermer }); // panneau qui n'est pas un <dialog> modal
// … à la fermeture
liberer();                                          // le focus revient à l'élément qui l'avait
```

- **`annoncer(texte)`** écrit dans la zone `aria-live` de la page (`<p id="annonce" class="nv-lecteur" aria-live="polite">`
  de `index.html`, créée dans `body` si elle manque). La zone est vidée puis remplie 100 ms plus tard : un même texte
  répété est relu, et la dernière annonce remplace celle encore en attente. **Pendant qu'un `<dialog>` est ouvert par
  `showModal()`**, le reste de la page est inerte, zone d'annonce comprise : l'annonce va alors dans une zone du panneau
  (`[data-nv-annonce]`, créée au besoin). Un `<dialog>` ouvert par `show()` ne change rien. Texte vide ou pas de
  document : rien.
- **`pieger(panneau, options)`** garde le focus dans un panneau affiché par-dessus le jeu (`role="dialog"`,
  `aria-modal="true"`) : `options.focus` (sinon le premier élément focusable, sinon le panneau lui-même) reçoit le
  focus, Tab et Maj+Tab tournent dans le panneau, Échap appelle `options.echap` s'il est donné. Rend `liberer()`, qui
  retire le piège et rend le focus à l'élément qui l'avait (s'il est encore dans la page). Inutile pour un `<dialog>`
  ouvert par `showModal()` : le navigateur le fait.
- **`focusables(panneau)`** : éléments du panneau qui prennent le focus au clavier, dans l'ordre (hors `hidden`, `inert`).

## Boutons en cours

`NavinumAPI.boutons` (aussi `api.boutons`, ou `import { boutons } from '@navinum/api/boutons'`, 0.111.0, #689) : montrer tout de suite que
l'appui est pris en compte, avant un travail qui peut occuper la page.

```javascript
bouton.onclick = () => api.boutons.occuper(bouton, () => preparerLaPartie(), { texte: 'On y va…' });
```

- **`occuper(bouton, action, { texte, garder })`** : marque le bouton, attend qu'une image soit affichée, puis appelle `action()` et rend ce
  qu'elle rend. Second appui ignoré (`undefined`). Bouton rendu à la fin, sur une erreur (relancée) et au retour arrière du navigateur ;
  `garder: true` : pas après une réussite (la page s'en va). `bouton` null (formulaire validé sans bouton) : l'action seule.
- **`marquer(bouton, { texte })`, `liberer(bouton)`, `estOccupe(bouton)`** : les mêmes marques, à la main.
- **`image()`** : promesse tenue une fois une image affichée ; 300 ms au plus, aucune attente si la page est cachée.
- **Aspect** : thème Navinum, `.nv-bouton[aria-busy="true"]` et `data-attente`. Le bouton garde sa taille, son nom et le focus.

## Badges

`api.rfid` (#5, #619) lit les badges, par un **lecteur USB** en émulation clavier d'abord, et par **Web NFC** (Chrome sur
Android, page en HTTPS, hors `<iframe>`) en complément. Un jeu réagit au passage d'un badge ; le portail, lui, rattache au
compte le badge prêté au visiteur.

**Dans un jeu** : `surBadge(rappel, { antiRebond })`. Ce n'est **pas une connexion** : le joueur ne change pas.

```javascript
const arreter = api.rfid.surBadge(({ badge, source, premier }) => {
    // badge   : 'badge-5f0c…', le même à chaque passage du même badge tant que la page est ouverte
    // source  : 'usb' | 'nfc' | 'simule'
    // premier : vrai au premier passage de ce badge remis à un jeu depuis l'ouverture de la page
    if (premier) accueillir(badge); else ouvrirLaPorte(badge);
});
arreter(); // en quittant l'écran

// Téléphone Android : la lecture s'ouvre sur un geste du joueur
bouton.hidden = !api.rfid.sources().includes('nfc');
bouton.addEventListener('click', () => api.rfid.ouvrirNfc().catch((e) => afficher(api.erreurs.decrire(e).message)));
```

- **`badge` n'est pas le numéro du badge** : il est tiré au hasard, gardé en mémoire, et change à chaque page. Il ne sert donc pas
  à reconnaître un badge d'une partie à l'autre, ni d'un appareil à l'autre.
- **Badge laissé sur le lecteur** : un seul événement. Il compte de nouveau après `antiRebond` ms (2000 par défaut) sans être lu.
- **Plusieurs écoutes** possibles ; une erreur dans l'une est écrite dans la console et n'arrête pas les autres.
- **Pendant l'activation d'un badge**, le passage est réservé : le jeu ne reçoit rien.
- **`ouvrirNfc()`** rejette avec `LECTEUR_INDISPONIBLE` (pas de Web NFC, NFC éteint ou refusé), sans gêner l'écoute. La lecture se
  ferme avec la dernière écoute : en garder une seule du début à la fin de la partie.
- **Rien ne prouve au serveur qu'un badge est passé** : ne pas donner de gain sur cette seule foi.
- **« Aperçu » de l'admin** : trois boutons simulent des badges (`source: 'simule'`) tant que le jeu écoute. Le serveur dit qu'il
  s'agit d'un aperçu (`ctx.apercu`) : un visiteur ne les voit jamais.

Lecture, pour les jeux comme pour le portail :

- **`disponible()`** : le navigateur ne distingue pas un lecteur USB d'un clavier. La réponse est donc `true` sur tout appareil
  à souris (ordinateur, borne), même sans lecteur branché ; sur un téléphone ou une tablette, seulement avec Web NFC. Pour une
  borne tactile sans souris : `new NavinumAPI({ lecteurBadge: true })` ; `false` pour ne jamais lire de badge. `true` aussi dans
  « Aperçu ». `sources()` donne le détail : `usb` (supposé), `nfc` (sûr).
- **Lecteur USB** : reconnu à sa vitesse (50 ms au plus entre deux touches, une personne met 80 ms et plus) et à la touche Entrée
  qui termine le numéro. Une saisie dans un champ n'est jamais prise pour un badge. L'Entrée du lecteur est retenue : elle
  n'active pas le bouton qui a le focus.
- **Numéros** : 6 à 32 caractères, hexadécimaux ou décimaux. Majuscules, minuscules, espaces, `:` et `-` donnent le même badge,
  de même qu'un lecteur réglé en clavier américain sur un poste en AZERTY.
- **Le numéro ne sort jamais du module** : ni rendu à la page, ni écrit dans la console, ni gardé sur l'appareil.
- Le clavier et le NFC ne sont écoutés que pendant une activation, ou tant qu'un jeu écoute.

**Activation, sur le portail** (un compte, pas un invité ; à appeler dans un clic, le navigateur l'exige pour le NFC) :

```javascript
const resultat = await api.rfid.activer({
    delai: 30000,                                    // attente du badge (ms), défaut
    surEtape: (etape) => afficher(etape),            // 'attente', 'illisible', 'envoi', 'ecriture'
    confirmer: () => demander('Remplacer ton badge ?'), // un autre badge est actif ; le badge lu n'est pas à repasser
});
// { badge: { depuis: '2026-12-24T…' }, ecrit: null } ; null : annulé, ou ancien badge gardé
```

- `ecrit` : identifiant Navinum écrit sur le badge par Web NFC (`true`), écriture manquée (`false` : le badge est quand même
  enregistré), rien à écrire (`null`, toujours le cas avec un lecteur USB). Pendant l'étape `ecriture`, le visiteur garde son badge
  contre le téléphone.
- Erreurs : `BADGE_NON_LU`, `LECTEUR_INDISPONIBLE`, `BADGE_DEJA_ENREGISTRE` (sans `confirmer`), `BADGE_DEJA_UTILISE`,
  `BADGE_INCONNU`, `BADGE_DESACTIVE`, `BADGE_RESERVE`, `NON_IDENTIFIE`, `NON_AUTORISE`, `TROP_DE_TENTATIVES`. NFC refusé sur un appareil qui peut
  avoir un lecteur USB : pas d'erreur, l'attente continue.

## Écran du musée

`api.poste` (#5, 0.97.0 ; dans les jeux, 0.98.0) : la page est-elle sur un écran enregistré dans l'admin ? Un joueur y joue à la fois, et sa session est tenue
par le serveur : **rien du joueur n'est gardé dans le navigateur**, qu'il soit venu par badge, pseudo ou compte.

```javascript
const { config } = await api.configuration.charger();
const joueur = await api.auth.joueurDeBorne();         // en place sur l'écran, ou null (toujours null ailleurs)
if (config.modeBorne && !joueur) demanderLeNom();      // comme sur toute borne : connecter({ pseudo, memoriser: false })

api.poste.actif;                                       // true sur un écran du musée (`ctx.poste`)
api.poste.terminer();                                  // bouton « Terminer » de l'écran de fin : la page est quittée
api.poste.signalerActivite();                          // une séquence se joue seule (film, récit) : quelqu'un est là
api.poste.surFermeture(({ motif }) => api.memoire.ecrire(etat)); // s'arrêter proprement ; rend la fonction d'arrêt
```

- **Fin de partie** : le joueur de `joueurDeBorne()` n'est **pas déconnecté** ; lui proposer « Rejouer » et « Terminer ». Celui qui a donné
  son nom dans le jeu : `deconnecter()`, puis « Joueur suivant », comme sur toute borne.
- **Fait par la librairie**, sans code dans le jeu :
  - « Terminer » dans le bandeau ; « Toujours là ? », puis fin sans réponse ;
  - badge d'un autre visiteur : « Laisser la place ? », 10 s, le jeu continue dessous ; sans réponse, la place est laissée. Personne en
    place : le badge prend l'écran aussitôt. Un jeu qui écoute les badges (`surBadge`) les reçoit tous, aucun ne change le joueur ;
  - joueur parti sur un autre écran, session fermée par le musée ;
  - à la fin : page couverte tout de suite, `surFermeture`, parties à plusieurs quittées, session fermée (nouvel essai toutes les 5 s
    sans réseau), puis `/poste` remplace la page.
- **`surFermeture`** : `motif` vaut `terminee`, `inactivite`, `autre_badge` ou `autre_ecran` (la session est alors déjà fermée : les appels
  au nom du joueur sont refusés). Une promesse rendue est attendue 2 s au plus.
- Page rechargée : plus de joueur, comme en mode borne ; ne pas recharger la page entre deux parties. Pour adapter le jeu à un appareil
  partagé, lire `config.modeBorne`.

**Portail** (`@interne`) : le serveur dit à la page qu'elle est sur un tel écran.

```javascript
const api = new NavinumAPI({ poste: true });
api.poste.sur('lecture', () => dire('Badge lu…'));              // avant la réponse du serveur
api.poste.sur('connecte', ({ joueur, nouveau }) => …);          // nouveau : false, le badge du joueur déjà en place
api.poste.sur('pseudo', ({ precedent }) => …);                  // badge sans joueur : demander un pseudo, puis choisirPseudo()
api.poste.sur('refuse', ({ code, message }) => …);              // rien n'a changé
api.poste.sur('hors-ligne', () => …);                           // pas de réponse en 5 s : repasser le badge
api.poste.sur('presence', ({ reste }) => …);                    // « Toujours là ? » est affiché par la librairie ; null : réponse
api.poste.sur('ferme', async ({ motif, pret }) => { vider(); await pret; location.replace('/poste'); });
const joueur = await api.poste.demarrer();                      // null : écran libre
```

- **Badges** : un seul lecteur par page. Un badge passé va d'abord à une activation, puis à un jeu qui écoute (`surBadge`), enfin à
  l'écran. Le même badge laissé sur le lecteur ne compte qu'une fois. `connecter({ mode: 'rfid' })` attend le prochain badge.
- **Inactivité** : toucher, souris, clavier, manette et badge comptent ; un signal du réseau, non. « Toujours là ? » après
  `delaiPresence` secondes, fin après `delaiFermeture` de plus (réglages de l'écran). Écran libre : pas de question, mais `ferme` si
  quelqu'un y a touché puis est parti, pour ne pas laisser un formulaire commencé.
- **Fin** : `terminer()` vide l'écran tout de suite, même sans réseau, et réessaie toutes les 5 s de fermer la session ; `pret` est
  tenue quand c'est fait. `motif` : `terminee`, `inactivite`, `autre_ecran`.
- **Sans hub Mercure**, la session est relue toutes les 20 s, seulement si un joueur est en place.

---

## Score arcade

Le score s'affiche **dans le jeu**, façon arcade (#427) : chiffres à largeur fixe (`012480`), libellé discret, vies
en cœurs. Pas de bloc qui change de taille : la largeur ne bouge pas quand le score monte.

```javascript
const hud = api.arcade.creer(document.querySelector('.hud'), { vies: 3 });   // options : libelle, chiffres (6), vies
hud.score(12480);      // « 012480 », défile s'il augmente (sauf animations réduites)
hud.vies(2);           // ♥ ♥ ♡
hud.detruire();
NavinumAPI.arcade.formaterScore(480);   // '000480', sans instance (rendu par un framework)
NavinumAPI.arcade.vies(2, 3);           // [true, true, false]
```

Les lecteurs d'écran lisent le nombre exact (« Score : 12480 »). En HTML ou en JSX, sans `creer()` :
`<p class="nv-arcade" role="img" aria-label="Score : 480"><span class="nv-arcade__libelle" aria-hidden="true">Score</span><span class="nv-arcade__chiffres" aria-hidden="true">000480</span></p>`.

## Temps réel

> Depuis la version 0.24.0 (#95)

Module `api.tempsReel` (et `api.horloge`), sans affichage. Tout passe par le hub Mercure de Navinum :

- **Enveloppe unique** : chaque événement est `{ id, type, version, date, donnees }` (`date` = heure du serveur).
- **Canaux privés** : l'API remet une autorisation `{ hub, jeton, expire, topics }` ; la librairie envoie le jeton
  au hub dans l'en-tête `Authorization` (lecteur SSE sur `fetch`, pas d'`EventSource`).
- **Reprise après coupure** : reconnexion automatique (1 s, doublée jusqu'à 30 s), `Last-Event-ID` renvoyé, le hub
  rejoue ce qui a été manqué ; `onOpen` à chaque (re)connexion pour relire l'état complet. La fonction d'arrêt
  renvoyée porte `stop.relancer()` (reconnexion immédiate avec `Last-Event-ID`, pour un flux resté muet) et
  `stop.derniereReception()` (heure des dernières données reçues du hub) (0.63.0, #428), et `stop.suspendre()`
  (connexion fermée, donc sortie de la présence, jusqu'au prochain `relancer()` ; 0.66.0, #441).
- **Présence** : qui est connecté au canal (`payload` du jeton, ex. `{ joueur: 'Léa' }`) : liste lue à la connexion et
  relue à chaque reconnexion, puis arrivées et départs en direct (événements d'abonnement du hub, « subscription » ou
  « Subscription » ; corrigé en 0.41.1). La lecture donne aussi le dernier événement du hub (en-tête `Link` de la
  réponse) : la connexion qui suit part de là avec `Last-Event-ID`, rien n'est manqué entre les deux (corrigé en
  0.56.1 : le hub de FrankenPHP 1.14 ne le met plus dans le corps).
- **Horloge commune** : les échéances sont absolues ; `api.horloge` corrige le décalage de l'appareil.
- Rien n'est jamais levé : erreurs dans `onError`. Jeton expiré : redemandé par `renouveler()`. Si cette demande échoue à
  cause d'une coupure, d'une panne ou du débit du serveur, elle se retente au rythme des reconnexions (0.99.0, #628) ; un vrai
  refus (de la demande, ou du nouveau jeton) arrête l'écoute. `renouveler()` doit donc laisser passer ses erreurs.
- **Journal temps réel** (0.57.0, #425) : pendant une partie, `api.tempsReel.journal` note connexions et reconnexions
  au hub (avec ou sans `Last-Event-ID`), jeton renouvelé ou refusé, présence lue, événements reçus (sauf les signaux),
  relectures de l'état, page cachée ou revenue, et l'envoie par lots au serveur (`POST /api/session/{id}/journal`, au
  plus toutes les 10 s, tout de suite quand la page est cachée ou quittée). Un jeu y ajoute ses repères :
  `api.tempsReel.journal.noter('manche.depart', { manche: 3 })` (nom `^[a-z][a-z0-9._-]{0,47}$`, détails ≤ 512 octets,
  sans nom ni texte saisi : le serveur ajoute le pseudo). Chaque appel à l'API porte l'en-tête `X-Navinum-Connexion`
  et chaque abonnement le topic marqueur `/navinum/connexions/<id>` : la commande `app:temps-reel:chronologie` du
  serveur relie ainsi navigateur, publications et hub. Désactivable : `new NavinumAPI({ journalTempsReel: false })`.
  En quittant une partie (0.99.1, #637), le dernier lot part avant le départ du joueur, qui l'attend 1 s au plus ; rien n'est
  envoyé à une partie que le serveur a fermée.
  Repère générique (0.67.0, #440) : `partie.etape` à chaque changement d'étape d'une partie (`{ etape, avant }`,
  plus `retard` en ms par rapport au `debut` du serveur au départ, `duree` à la fin), pour tous les jeux.

```javascript
const { mercure } = await api.sessions.join(groupe, { playerName });
const stop = api.tempsReel.suivre(mercure, {
    onEvenement: ev => { if (ev.type === 'partie.etat') afficher(ev.donnees.session); },
    onOpen: () => relireEtat(),                                  // à chaque (re)connexion
    presence: true,
    onPresence: presents => afficherConnectes(presents.map(p => p.payload.joueur)),
    renouveler: async () => (await api.sessions.abonnement(groupe, { playerName })).mercure,
    onError: e => console.warn('temps réel', e),
});
stop(); // en quittant

await api.horloge.synchroniser();                 // GET /api/horloge, meilleure de 3 mesures ; jamais bloquant
api.horloge.maintenant();                         // heure du serveur estimée (ms)
api.horloge.restant(echeance);                    // ms restantes avant une échéance absolue (ms ou ISO), ≥ 0
api.horloge.ecoule(etat.debut);                   // ms écoulées depuis un instant absolu
```

Avec un bundler : `import { TempsReel, Horloge } from '@navinum/api/temps-reel'`.

### Épreuves vérifiées par le serveur

> Depuis la version 0.25.0 (#100), mécanique commune à tous les jeux depuis la 0.28.0

Une **épreuve** : des éléments secrets de la configuration (positions à trouver, solutions…) que le navigateur ne
connaît jamais. Ils sont déclarés `x-navinum.secret` dans le schéma de configuration et n'arrivent jamais dans
`config`. Le serveur compare, compte les erreurs et les indices, tient le chrono (échéance absolue) et désigne le
gagnant ; la librairie suit. Le moteur ne connaît aucun jeu : le comportement se règle dans la déclaration du secret.

```json
"zones": { "type": "array", "items": { … },
  "x-navinum": { "secret": true, "verification": { "type": "zone", "tolerance": 12 }, "revele": ["x", "y", "r", "anecdote"] } }

"enigmes": { "type": "array", "items": { "type": "object", "properties": {
  "texte": { "type": "string" },
  "solution": { "type": "string", "x-navinum": { "secret": true, "verification": { "type": "egalite" }, "revele": ["solution"],
    "epreuve": { "partage": false, "essais": 1, "nombre": "/nbEnigmes" } } } } } }
```

| `x-navinum.epreuve` | Défaut | Effet |
|---|---|---|
| `partage` | `true` | un élément trouvé l'est pour tout le groupe (le premier marque, il se révèle chez tous) ; `false` : chaque joueur joue chaque élément pour lui |
| `essais` | illimité | réponses permises par joueur et par élément visé ; épuisées, l'élément est réglé pour le joueur (sans point) |
| `nombre` | tous | pointeur (ou entier) : nombre d'éléments joués, les premiers de la liste |
| `mode`, `duree` | `/mode`, `/duree` | pointeurs vers le mode (`course` ou `cooperatif`) et la durée en secondes (0 : pas de chrono) |

```javascript
const partie = api.multijoueur.partie({ interactif: manifest.id });   // mode autonome ; lancé : inutile
await partie.rejoindre('Classe 4B', 'Léa');
await partie.demarrer('cabinet', { epreuve: '/scenes/0/zones' });       // leader : variante libre + éléments à trouver
const r = await partie.verifier({ x: 512, y: 300 });   // { juste, deja, index, revele } : n'importe quel élément
const s = await partie.verifier('Huygens', { element: 2 });   // vise l'élément de rang 2 (null : pas de réponse)
const zone = await partie.indice();                    // { x, y, r, index } : zone élargie (compte comme indice)
const aide = await partie.indice(2);                   // { texte, rang, reste, index } : indice texte suivant (#259)
partie.onChange(etat => {
    // etat.epreuve = { total, mode, partage, essais, echeance, resolus: [{ index, joueur, revele }], fin, resultat }
    const restant = api.horloge.restant(etat.epreuve?.echeance);
    if (etat.etape === 'terminee') afficherResultat(etat.epreuve.resultat, etat.gagnant, etat.victoire);
});
```

- **`element` obligatoire** quand chaque joueur a ses propres essais ou son propre temps par élément (`partage: false` avec
  `essais` ou `limite`, #590) : sans lui, `VALIDATION`, et la réponse ne compte ni erreur ni essai. Les autres épreuves
  acceptent une réponse sans `element` (elle vaut pour n'importe quel élément).
- `revele` : champs publics de l'élément, donnés une fois l'élément réglé pour le joueur (trouvé, ou essais épuisés) ;
  dans une épreuve partagée, ils sont aussi révélés à tout le groupe (`epreuve.resolus`).
- Course : chaque élément trouvé vaut +1 ; le meilleur score gagne (égalité : aucun). Sans partage, le premier qui
  trouve tout termine la partie.
- Coopératif : le groupe gagne s'il trouve tout avant l'échéance (`resultat` `gagne` ou `perdu`).
- Fin décidée par le serveur (tout réglé, ou échéance : la librairie demande la fin) ; ensuite `PARTIE_TERMINEE`.
  `terminer()` marque que le joueur a fini sa part, le reste du groupe continue.
- Points déclarés par le navigateur refusés pendant une épreuve (`SCORE_REFUSE`).
- Exemples : `interactifs/sept-differences` (épreuve partagée, zones) et le quiz (épreuve individuelle, un essai).

#### Dépendances entre éléments (`requiert`)

> Depuis la version 0.42.0 (#256)

Un élément peut en exiger d'autres (étapes qui s'ouvrent l'une après l'autre, épreuve finale qui exige toutes les
autres). Dans `x-navinum.epreuve` : `"requiert": true` (champ `requiert` de chaque élément) ou le nom du champ ;
chaque entrée est l'identifiant d'un élément (champ `identifiant`, défaut `id`) ou son rang.

```json
"etapes": { "type": "array", "items": { "type": "object", "properties": {
  "id": { "type": "string" }, "requiert": { "type": "array", "items": { "type": "string" } },
  "solution": { "type": "string", "x-navinum": { "secret": true, "verification": { "type": "egalite" },
    "epreuve": { "requiert": true } } } } } }
```

```javascript
partie.onChange((etat, avant) => {
    const ouverts = (avant.epreuve?.verrouilles ?? []).filter(i => !etat.epreuve?.verrouilles.includes(i));
    ouverts.forEach(ouvrirPorte);                      // déblocage, publié à tout le groupe
});
const { juste, debloques } = await partie.verifier('1492', { element: 1 });   // VERROUILLE si encore fermé
```

- `etat.epreuve.verrouilles` : rangs encore fermés pour ce joueur (un prérequis réglé sans être trouvé, essais épuisés,
  compte comme réglé : jamais de blocage définitif) ; `etat.epreuve.requiert` : rang → rangs requis.
- Une réponse sans `element` ne désigne jamais un élément verrouillé ; aucun indice n'est donné pour lui.
- Entrées inconnues, hors des éléments joués, ou en cycle : ignorées par le serveur.

#### Indices progressifs en texte (`indices`)

> Depuis la version 0.45.0 (#259)

Chaque élément peut porter une liste d'indices, du plus vague au plus précis, **secrète** (tout le secret, ou un champ
`x-navinum.secret` des éléments d'une liste publique ; sinon ignorée). Champ `indices` par défaut ; dans
`x-navinum.epreuve` : `"indices": "aide"` (autre champ) ou `{ "champ": "aide", "equipe": true }`.

```json
"etapes": { "type": "array", "items": { "type": "object", "properties": {
  "indices": { "type": "array", "items": { "type": "string" }, "x-navinum": { "secret": true } },
  "solution": { "type": "string", "x-navinum": { "secret": true, "verification": { "type": "egalite" },
    "epreuve": { "indices": { "equipe": true } } } } } } }
```

```javascript
const { texte, rang, reste } = await partie.indice(1);   // CONFLIT quand il n'en reste plus
```

- Révélés un par un, jamais avant la demande ; chacun compte dans `indices` du joueur (coût réglé par les règles de
  gamification du manifeste).
- `equipe: true` (épreuve partagée) : progression commune ; textes révélés dans `etat.epreuve.indices` (rang →
  `[{ texte, joueur, a, reste }]`), publiés à tout le groupe ; `reste` (0.74.0) : indices encore disponibles après
  celui-ci, 0 = plus d'indice pour l'étape, chez tous les joueurs. Sinon chaque joueur a les siens.
- Élément déjà réglé, sans indice ou verrouillé : `CONFLIT` / `VERROUILLE`.

#### Éléments à activer à plusieurs (`conjoint`)

> Depuis la version 0.44.0 (#258)

Un élément peut exiger que **plusieurs joueurs distincts** donnent la bonne réponse dans une courte fenêtre (deux
leviers à actionner ensemble, « appuyer ensemble » d'un quiz d'équipe). Dans `x-navinum.epreuve` :
`"conjoint": { "joueurs": 2, "fenetre": 3000, "delai": 800, "champ": "ensemble" }` (fenêtre et délai en ms, horloge
du serveur ; `champ` facultatif : seuls les éléments dont ce champ vaut `true`, ou un entier ≥ 2 qui remplace
`joueurs`, sont conjoints ; sans lui, tous les éléments le sont).

```javascript
partie.onAttente(({ index, joueur, prets, requis, expire, moi }) => {   // publiée à tout le groupe
    if (prets < requis) levier(index).clignoter(api.horloge.restant(expire));
});
const { juste, attente, revele } = await partie.verifier('TIRER', { element: 1 });
// juste && attente.prets < attente.requis : activation gardée, élément pas encore trouvé (revele: null)
```

- Rien de nouveau à appeler : `verifier()` rend `attente` (`{ index, joueur, prets, requis, joueurs, compte, expire }`)
  pour un élément conjoint ; la dernière activation trouve l'élément (état publié, comme toute réponse juste).
- Un même joueur ne compte qu'une fois dans la fenêtre (`compte: false`). Groupe plus petit que `joueurs` (dont le
  solo, mode entraînement) : il peut compter plusieurs fois, ses activations séparées d'au moins `delai` ms (défaut :
  la moitié de la fenêtre, 1 s au plus).
- Les réponses fausses sont comptées comme d'habitude (`erreurs`, `essais`) ; après la fin, `PARTIE_TERMINEE`.

#### Éléments tirés par lots, propositions et éléments passés (`tirage`, `passer`)

> Depuis la version 0.52.0 (#345)

Un jeu qui tire au hasard, à chaque partie, les questions qu'il pose et les regroupe par manche laisse le serveur faire
le tirage. Dans `x-navinum.epreuve` :

```json
"epreuve": { "partage": true, "revele": ["fiche"],
  "tirage": { "lots": "/parManche", "propositions": true, "distinct": true }, "passer": true }
```

- `tirage.lots` : pointeur vers une liste d'entiers ≥ 1 de la configuration (ex. `[3, 4, 5]`), ou la liste. Au
  démarrage, le serveur tire au hasard, **sans remise**, autant d'éléments que la somme des lots : `etat.epreuve.lots`
  = `[{ elements: [4, 11, 2], propositions }]` (rangs dans la liste de la configuration, ordre tiré). Seuls ces
  éléments sont joués (`total` = leur nombre) : viser un autre rang est refusé (`VALIDATION`), une réponse sans
  `element` ne le désigne jamais.
- `tirage.propositions: true` (comparateur `egalite`) : chaque lot porte aussi les **bonnes réponses de ses éléments,
  mélangées à part** (`propositions`), sans dire laquelle va avec quel élément (ex. les étiquettes des zones à poser).
  `null` sinon.
- `tirage.distinct` : `true`, deux éléments d'un même lot n'ont jamais la même bonne réponse ; un nom de champ, jamais
  la même valeur de ce champ. Lots invalides, pas assez d'éléments ou répartition impossible : la partie ne démarre pas
  (`VALIDATION`, « Tirage impossible »).
- `passer: true` : `partie.passer(rangs)` règle des éléments **sans point** (ex. à la fin du temps d'une manche),
  pour tout le groupe dans une épreuve partagée (`etat.epreuve.passes`), sinon pour le joueur seul. Un élément passé
  n'est pas trouvé (épreuve coopérative : le groupe ne gagne pas) ; l'épreuve se termine quand tous les éléments joués
  sont trouvés ou passés. Sans l'option : `CONFLIT`.

```javascript
const { lots } = partie.etat().epreuve;
afficherZones(lots[manche].propositions);                       // étiquettes à poser, dans un ordre sans indice
const { juste } = await partie.verifier('chine', { element: lots[manche].elements[0] });
const { passes, revele } = await partie.passer(restants);      // temps écoulé : fiches des éléments passés
```

#### Temps limité par élément (`partie.commencerElement`)

> Depuis la version 0.84.0 (#566)

Un jeu qui limite le temps de chaque élément (ex. 20 s par question) le signale au moment où il le montre : le serveur
garde l'heure du **premier** appel, pour ce joueur et cet élément. Page rechargée, le même appel rend le temps déjà
passé : le minuteur reprend où il en était, recharger ne donne pas de temps en plus.

```javascript
const { debut, ecoule } = await partie.commencerElement(rang);  // debut : heure du serveur ; ecoule : ms depuis
chrono.demarrer(Math.max(0, 20000 - ecoule));                   // à 0 : partie.verifier(null, { element: rang })
```

- `etat.reprise` : vrai quand le joueur est revenu dans une partie déjà lancée (page rechargée, « Reprendre » des
  écrans communs, code retapé) ; le jeu reprend à l'élément où il en était, sans rejouer le départ.
- `ecoule` est mesuré par le serveur : juste même si l'horloge de l'appareil est fausse.
- **Même durée pour le jeu et le serveur** (0.84.0, #586) : déclarée dans le manifeste, `"x-navinum": { "epreuve": {
  "partage": false, "limite": { "duree": "/tempsParQuestion", "tolerance": 3 } } }` (secondes, ou pointeurs), elle est dans
  `etat.epreuve.limite` (secondes, null sans limite). Le serveur accepte une réponse dans la durée plus la tolérance (3 s
  par défaut, pour les réseaux lents). Après, `verifier()` lève `TEMPS_ECOULE` : l'élément est réglé sans point, comme avec
  `verifier(null, { element })`, et `erreurs.decrire(err).details.revele` donne ce que le verdict révèle. `element` est alors
  obligatoire ; un début perdu en route est rattrapé par la librairie. Sans déclaration, la durée reste celle du jeu.
- Rien n'est publié aux autres joueurs. Une nouvelle épreuve (`epreuveSuivante`) efface les débuts.
- Erreurs : `VALIDATION` (élément hors de la partie), `VERROUILLE`, `PARTIE_TERMINEE`.

#### Activité : un élément qui se joue (`partie.reussirActivite`)

> Depuis la version 0.125.0 (#850)

Un élément sans réponse à trouver, réussi en jouant dans le navigateur : un jeu d'adresse au milieu d'un quiz. Déclaration, sur le champ
secret de l'épreuve : `"x-navinum": { "epreuve": { "activite": { "champ": "type", "valeur": "atelier", "dureeMin": 15 } } }`. Est une activité
tout élément dont le champ `champ` vaut `valeur` ; `dureeMin` : la plus courte réussite possible (secondes).

```javascript
jeu.surDebut(() => partie.commencerElement(rang).catch(() => {}));       // au début de CHAQUE essai : le temps repart de zéro
jeu.surReussite(async () => montrer((await partie.reussirActivite(rang)).revele));
jeu.surAbandon(() => partie.passer([rang]));                             // toujours permis, sans point
```

- Le serveur ne juge pas la partie. Il contrôle que les éléments d'avant sont réglés (`VERROUILLE`), qu'un essai a commencé et qu'il a duré
  au moins `dureeMin` (`TROP_TOT`) : la librairie attend le temps qui manque, puis renvoie la réussite. **Ne pas en faire un classement.**
- Essai perdu : rien à envoyer. Épreuve partagée : une réussite, ou un passage, vaut pour tout le groupe.
- `etat.epreuve.activites` : rangs des activités ; `etat.epreuve.passes` : celles qui ont été passées.
- Gamification (`scoreSession`) : `activitesReussies` et `activitesPassees`, comptées par le serveur.

#### Épreuves enchaînées dans une même partie (`x-navinum.partie.enchainement`)

> Depuis la version 0.70.0 (#467)

Un jeu qui enchaîne plusieurs épreuves (missions d'un voyage, manches d'un quiz…) sans couper ses joueurs le déclare à
la racine de son `configSchema` : `"x-navinum": { "partie": { "enchainement": true } }`. Sans elle, rien ne change :
la fin de l'épreuve termine la partie.

- La fin d'une épreuve **ne termine pas la partie** : `etat.epreuve.fin` (et `resultat`, `gagnant`, scores) est posé,
  l'étape reste `en_cours` ; joueurs, présence, signaux (positions), état partagé et messages vocaux restent.
- `partie.epreuveSuivante(cle, { variante })` (leader) : la nouvelle épreuve est résolue comme au démarrage ; trouvés,
  essais, erreurs, indices, tirage et répartition repartent de zéro ; `etat.epreuve.rang` monte de 1 (1 pour la
  première) et l'épreuve terminée rejoint `etat.epreuves` (`[{ rang, cle, resultat, gagnant, fin, scores }]`).
  Erreurs : `NON_LEADER`, `EPREUVE_EN_COURS` (la précédente n'est pas finie), `ENCHAINEMENT_NON_DECLARE`,
  `VALIDATION` (pointeur invalide), `PARTIE_TERMINEE`.
- `partie.onEpreuve(etat => …)` : à chaque nouvelle épreuve, chez tous les joueurs (la première au démarrage, celle
  retrouvée après une reprise comprise).
- `partie.terminer()` (leader) termine la partie pour tout le groupe (l'épreuve en cours est terminée d'abord) ; sinon
  elle s'arrête d'elle-même après le délai d'abandon habituel.
- **Gamification** : chaque épreuve compte à part. Envoyez l'événement de fin d'épreuve (règle `scoreSession`) **avant**
  `epreuveSuivante()` : le serveur le juge sur l'épreuve en cours ou juste terminée (`epreuveRang`, `duree` de
  l'épreuve seule).
- **Résultat envoyé en retard** (0.76.0, #481) : nommez l'épreuve dans le payload, `epreuveRang: etat.epreuve.rang`
  (relevé quand l'épreuve finit). L'envoi d'un joueur hors ligne qui arrive après le lancement de l'épreuve suivante
  est alors jugé sur la sienne, telle qu'à sa fin, s'il arrive dans les **10 min** qui suivent cette fin ; plus tard,
  ou pour une épreuve jamais jouée, rien n'est compté (`verifie: false`). Sans `epreuveRang`, l'épreuve en cours.
- **Résultat envoyé deux fois** (0.84.0, #563, #577 : avec ou sans enchaînement) : compté une seule fois. Le second
  appel rend les mêmes gains que le premier, sans les recompter dans `bilan()` ni rappeler `onGains()`.
- Reprise (`partie.reprendre()`) : l'épreuve en cours et son rang reviennent avec l'état.

```javascript
partie.onEpreuve((etat) => ouvrirEpreuve(etat.variante, etat.epreuve.rang));
partie.onChange((etat, avant) => {
    if (etat.epreuve?.fin && !avant.epreuve?.fin) afficherBilan(etat.epreuve);   // l'épreuve est finie
});
// Leader : score de cette épreuve d'abord, puis la suivante
await api.gamification.evenement('epreuve.terminee', { groupe: etat.groupe, epreuveRang: etat.epreuve.rang });
await partie.epreuveSuivante('/niveaux/1/elements', { variante: 'niveau-2' });
await partie.terminer();                                                         // fin de la partie
```

### Informations réparties entre les joueurs

> Depuis la version 0.43.0 (#257)

Une liste **secrète** de la configuration déclarée `x-navinum.repartition` (`true`, ou `{ "absence": 30 }`) est
répartie au démarrage : chaque élément va à un joueur (tourniquet ; un joueur seul reçoit tout). Chacun ne reçoit que
**sa part** : le serveur ne l'envoie qu'à lui (rien n'est envoyé à tous puis masqué).

```json
"indicesRepartis": { "type": "array", "items": { "type": "string" },
  "x-navinum": { "secret": true, "repartition": { "absence": 30 } } }
```

```javascript
partie.onPart(part => panneau.afficher(part.map(e => e.valeur)));   // au démarrage, puis à chaque changement
await partie.partager(part[0].element);                              // « Partager cet indice »
partie.onChange(etat => equipe.afficher(etat.partages));             // [{ element, joueur, valeur, a }]
```

- Plusieurs listes (une par étape d'une mission, par exemple) sont réparties ensemble, dans l'ordre de la configuration.
- Un joueur qui part, ou absent du canal temps réel depuis `absence` secondes (30 par défaut, présence constatée par le
  serveur), voit ses éléments redistribués aux autres (au joueur présent qui en a le moins) ; s'il revient, il garde
  sa part. La librairie relit la part toute seule.
- `partager()` d'un élément qui n'est pas dans sa part : `NON_AUTORISE`. Partie terminée : `PARTIE_TERMINEE`.

### État partagé de la partie

> Depuis la version 0.42.0 (#256)

Un petit JSON libre commun au groupe (objets ramassés, mécanisme actionné, salle de chacun, plateau d'un jeu de
société), **16 Ko** au plus, avec un numéro de version. Il ne compte ni pour le score ni pour la victoire (c'est le
rôle de l'épreuve). Gardé avec la partie, effacé avec elle ; vide dans un nouveau lobby.

```javascript
partie.onEtatPartage(({ etat, version, joueur, moi }) => afficherObjets(etat?.objets ?? {}));
await partie.etatPartage.modifier(etat => ({ ...etat, objets: { ...etat?.objets, 'cle-bronze': moi } }));

const { etat, version } = await partie.etatPartage.lire();
await partie.etatPartage.ecrire({ ...etat, levier: 'bas' }, version);   // CONFLIT si quelqu'un a écrit entre-temps
```

- `ecrire(etat, version)` : `version` = celle lue (0 au départ), obligatoire ; `CONFLIT` si l'état a changé : relire
  puis réécrire, ce que fait `modifier(fn)` (12 essais).
- `onEtatPartage` reçoit chaque écriture (la nôtre comprise, `moi`) et la relecture faite à chaque (re)connexion
  (`joueur` null) ; les versions plus anciennes que la dernière connue sont ignorées. `actuel()` : dernier état connu.
- Lobby et partie en cours ; après la fin : `PARTIE_TERMINEE`. Trop gros, ou sans version : `VALIDATION`.

### Briques d'équipe : positions, arbitre, vote, écran (#369)

> Depuis la version 0.54.0

Ce que chaque jeu à plusieurs recodait. Aucune règle de jeu : les données et les réglages sont ceux du jeu.

```javascript
// Positions : appeler à chaque image, ne part que ce qui change ; battement à l'arrêt ; renvoi quand un joueur arrive
const positions = partie.positions({ type: 'pos', battement: 3000 });   // défauts : 'position', 5000 ms
positions.onPosition(({ joueur, donnees, bot }) => placer(joueur, donnees));   // jamais les siennes ni celles de ses bots
positions.envoyer({ x: Math.round(perso.x * 100), y: Math.round(perso.y * 100) });
positions.envoyer({ x: botX, y: botY }, { bot: bot.id });   // bot animé par cette page (#332)
positions.arreter();                                          // fin du jeu : plus de battement ni d'écoute

// Arbitre : un seul appareil fait les tâches communes (départ, fin du temps, clôture d'un vote)
partie.onChange((etat) => { if (partie.arbitre() === etat.moi) faireLesTachesCommunes(); });

// Écran selon l'étape : 'accueil' (hors), 'salon' (lobby), 'jeu', 'fin' ; autres noms : ecranDe(etat, { lobby: 'attente' })
partie.onChange((etat) => montrer(NavinumAPI.equipe.ecranDe(etat)));

// Vote d'équipe dans l'état partagé : fonctions pures, null quand l'action ne tient plus (rien à écrire)
const { ouvrirVote, voter, cloreVote, presentsDe } = NavinumAPI.equipe;
await partie.etatPartage.modifier((etat) => {
    const vote = ouvrirVote(etat.vote, { joueur: moi, maintenant: api.horloge.maintenant() });
    if (!vote) throw new Abandon();          // erreur du jeu : un vote est déjà ouvert, modifier() est rejeté, rien n'est écrit
    return { ...etat, vote };
});
// chaque joueur : voter(etat.vote, { joueur, oui, a: vote.a, maintenant }) ; l'arbitre, à chaque changement :
const fin = cloreVote(etat.vote, { presents: presentsDe(e.joueurs, e.presents, e.moi), maintenant });   // null : en cours
```

- **Positions** (`Positions`) : comparaison des données en JSON avec le dernier envoi de chaque émetteur (le joueur,
  chaque bot) ; le jeu choisit la précision (arrondi, direction discrète…), ce qui fixe ce qui « change ». Le rythme
  reste celui des signaux (`x-navinum.signaux.intervalle`, seul le dernier compte). Battement compté depuis le dernier
  envoi ; renvoi de tout quand `presents` gagne un nom (pas pour un deuxième onglet du même joueur). Hors d'un groupe,
  rien ne part (`false`) et tout est oublié en sortant ; `oublier(bot)` quand un bot s'arrête ; `envoyer(…, { forcer:
  true })` pour envoyer sans changement.
- **Arbitre** (`partie.arbitre()`, ou `NavinumAPI.equipe.arbitre(joueurs, presents, moi)` hors ligne) : premier joueur
  humain présent dans l'ordre de la partie ; jamais un bot ni un joueur parti ; le joueur de la page compte toujours
  comme présent ; présence pas encore connue : les joueurs pas partis. Le même sur tous les appareils ; quand l'hôte
  ferme sa page, le suivant prend la main au prochain `onChange`. Page cachée pendant la partie (veille, 0.66.0,
  #441) : elle n'est plus l'arbitre, ni pour les autres ni pour elle-même, et ne le redevient qu'après avoir relu
  l'état au retour : en ligne, toujours `partie.arbitre()`, jamais le calcul pur (qui ignore ce retrait). Une tâche
  d'arbitre s'écrit par `etatPartage.modifier()` et vérifie dans l'état relu qu'elle n'est pas déjà faite.
- **Vote** (`{ par, a, oui, issue?, non?, fin? }`, rangé où le jeu veut dans son état partagé) : `ouvrirVote` (l'auteur
  vote oui ; null si un vote est ouvert), `voter` (sur le vote vu, reconnu par `a` ; un non le refuse tout de suite),
  `issueVote` (`accepte` à l'unanimité des `presents` hors `bots`, `annule` après `duree`, 20 s par défaut,
  `en_cours`, ou l'issue d'un vote clos), `cloreVote` (par l'arbitre : `{ vote, issue }`, null tant qu'il est en
  cours). Toujours dans `etatPartage.modifier()` : la fonction s'applique à l'état relu, deux votes simultanés ne
  s'écrasent pas.

### Indice de coopération

> Depuis la version 0.47.0 (#283)

Dans une partie d'équipe avec une épreuve, le serveur compte pour chaque joueur un **indice de coopération**,
`etat.joueurs[].cooperation`, à partir d'actions qu'il vérifie lui-même (jamais des clics ni des signaux) :

- +1 par élément réparti (#257) que le joueur a **partagé** et qui appartient à un élément **résolu ensuite** par
  l'équipe ;
- +1 par élément conjoint (#258) résolu auquel il a **participé** avec au moins un autre joueur.

```javascript
const meilleurs = [...partie.etat().joueurs].sort((a, b) => b.cooperation - a.cooperation);
bilan.afficher(meilleurs.map(j => `${j.nom} : ${j.cooperation}`));
```

0 seul ou sans épreuve. Le compte est déduit de l'état de la partie à chaque publication : il reste juste après un
retour (#276). Les participants d'un élément conjoint sont gardés dans sa résolution (`epreuve.resolus[].participants`).

### Reprendre sa place après un rechargement

> Depuis la version 0.46.0 (#276)

Une page rechargée ou fermée en pleine partie (téléphone qui change d'application, page tuée par le système) ne fait
plus perdre sa place : le joueur reste dans la partie (`joueurs[].parti` pour les autres), avec son rang, son libellé
et son score, pendant le **délai de retour** réglé par l'interactif à la racine de son `configSchema`
(`"x-navinum": { "retour": { "delai": 120 } }`, secondes, 120 par défaut, 900 au plus, 0 : pas de retour).

```javascript
await api.auth.exigerJoueur();
if (!(await partie.reprendre())) afficherAccueil();   // sinon onChange montre la partie retrouvée (en_cours)
```

- `reprendre()` rejoint la dernière partie de ce joueur sur cet appareil (même visiteur, même interactif) ; null s'il
  n'y a rien à reprendre (délai passé, partie finie, autre interactif). Les autres joueurs voient revenir le joueur.
- Salle d'attente (0.76.0, #480) : le créateur seul qui recharge la page retrouve son lobby avec le même code.
  `entree.demarrer()` (écrans communs) appelle `reprendre()` avant de regarder le lien partagé.
- Une page restaurée par le navigateur (retour arrière) revient seule. L'état partagé est relu comme à toute
  connexion ; un jeu qui garde d'autres informations côté serveur les relit de même.
- La reprise est **liée au visiteur** (#532) : celle d'un autre joueur connecté sur l'appareil est ignorée et effacée ;
  `api.auth.deconnecter()` et `oublier()` l'effacent. Elle **expire** quand le délai de retour est écoulé depuis le
  départ (`pagehide`) ou, à défaut, depuis la dernière activité notée (toutes les 30 s au plus, page ouverte) : une page
  tuée par le téléphone sans `pagehide` ne se reprend plus indéfiniment. Le serveur clôt une partie dont plus aucun
  joueur n'est là depuis plus que le délai.
- **Délai d'inactivité** (#540) : le retour n'est **silencieux** que si la page a été quittée depuis peu
  (`"retour": { "inactivite": 15 }`, secondes, 15 par défaut, 0 : jamais ; option `inactivite` de
  `api.multijoueur.partie()`). Au-delà, `reprendre()` rend null **et garde la partie** : `partie.repriseEnAttente()`
  la décrit (`{ code, nom, depuis, seul, coequipier }`), les écrans communs affichent l'écran `reprise` (« Reprendre » →
  `reprendre({ forcer: true })`, « Nouvelle partie » → `abandonnerReprise()`, qui quitte proprement l'ancienne partie
  sans y entrer côté page). Ouvert avec `?nvnouvelle=1` (« Nouvelle partie » de la présentation du jeu sur le portail), le jeu quitte la
  partie gardée au lieu d'y revenir ; `api.multijoueur.nouvellePartieDemandee()` le lit (une fois, puis le retire de
  l'adresse).
- **Partie lancée par un seul joueur** (0.119.0, #809) : avec `"retour": { "delai": 900, "seul": 169200 }` (secondes, 47 h au plus), le
  serveur la garde tout ce temps, même sans activité, et le joueur y revient à l'élément où il en était, toujours jugé par le serveur.
  `repriseEnAttente()` porte alors `seul: true`. Jeu à un joueur, sans écrans d'entrée :

  ```javascript
  let etat = await partie.reprendre();
  if (!etat && partie.repriseEnAttente()?.seul) etat = await partie.reprendre({ forcer: true, conduire: false });
  ```

  Lancée à plusieurs, même si un seul joueur y reste, ou depuis un écran du musée : le délai habituel.
- **Place gardée à plusieurs** (0.123.0, #842) : avec `"retour": { "delai": 900, "equipe": 7200 }` (secondes, 4 h au plus), un joueur parti
  d'une partie en cours peut y revenir pendant deux heures **tant qu'un coéquipier est là**. Rien d'autre ne s'allonge : une partie vide se
  ferme après `delai`, et une épreuve n'attend pas plus longtemps le joueur parti. Au-delà de `delai`, `reprendre()` demande d'abord au serveur
  si la partie existe encore ; fermée : null et `etat.fermee`. Depuis un autre appareil : le code et le même compte. Jamais sur un écran du musée.
- **« Nouvelle partie » alors qu'un coéquipier joue encore** (0.123.0, #842) : les écrans communs préviennent avant de quitter. Avec ses
  propres écrans :

  ```javascript
  const coequipier = await partie.abandonnerReprise({ prevenir: true });   // son nom : rien n'est quitté ; null : partie quittée
  if (coequipier) demander(`${coequipier} joue encore`, {
      revenir: () => partie.reprendre({ forcer: true }),
      quitter: () => partie.abandonnerReprise(),
  });
  ```

  Ouvert avec `?nvnouvelle=1` : `reprendre()` rend null sans quitter, et `repriseEnAttente().coequipier` donne ce nom.
- `quitter()` reste définitif. L'hôte qui part passe la main au premier joueur présent ; il revient comme joueur.
  Proposez un bouton « Quitter la partie » **pendant le jeu** (pas seulement à la fin) : sans lui, un joueur ne peut
  revenir au menu (créer, inviter, jouer seul) que lorsque le délai de retour est écoulé.
- **Mode borne** (`memoriser: false`) : rien n'est gardé sur l'appareil et le visiteur suivant est un autre joueur ;
  le retour est impossible.

### Avec React

```javascript
const { usePartie, useJoueur, useGains, Avatar } = NavinumAPI.creerHooksReact(React);

function Lobby({ partie }) {
    const etat = usePartie(partie);   // re-rendu à chaque changement
    return <ul>{etat.joueurs.map(j => <li key={j.nom}>{j.leader ? '👑' : '👤'} {j.nom}</li>)}</ul>;
}
```

Exemple complet : le quiz (`interactifs/quiz/src/App.jsx`), qui ne contient plus que son affichage et ses questions.

Avatar dessiné d'un joueur (#404) : `<Avatar reglages={joueur.avatarReglages} nom={joueur.pseudo} taille={40} />`
(un `<span class="nv-avatar">` qui contient le SVG).

## Gestion des erreurs

### Module d'erreurs (recommandé)

`NavinumAPI.erreurs` (ou `api.erreurs`) transforme **n'importe quelle erreur** en description exploitable, **sans
HTML ni design** : chaque interactif choisit sa présentation.

```javascript
try {
    await api.sessions.join('Classe 4B', { playerName: 'Léa' });
} catch (err) {
    const info = NavinumAPI.erreurs.decrire(err);
    // { code: 'PARTIE_EN_COURS', titre: 'Partie en cours',
    //   message: 'Une partie est en cours dans ce groupe : attends la fin ou choisis un autre groupe.',
    //   reessayable: true, action: 'CHOISIR_AUTRE_GROUPE', status: 409, details: {…}, erreur: err }
    afficherBandeau(info.titre, info.message, info.reessayable);
}

NavinumAPI.erreurs.est(err, 'LIEN_EXPIRE', 'LIEN_INVALIDE');               // test par code
throw NavinumAPI.erreurs.creer('GROUPE_COMPLET', 'Ce groupe est complet.');   // erreur propre à l'interactif
api.onError(info => console.warn(info.code, info.message));                  // toutes les erreurs d'API (journal, télémétrie)
```

Le message est celui du serveur quand il en fournit un (en français, plus précis), sinon celui du catalogue.
Le serveur peut imposer le code : `{ "error": "…", "code": "PARTIE_EN_COURS" }` (contrôleurs de Navinum).

| Code | Cas | Réessayable | Action conseillée |
|------|-----|:-----------:|-------------------|
| `RESEAU` | serveur injoignable, timeout | oui | `REESSAYER` |
| `SERVEUR` | erreur 5xx | oui | `REESSAYER` |
| `VALIDATION` | données invalides (400, 422) | non | `CORRIGER` |
| `NON_IDENTIFIE` | jeton visiteur absent ou invalide (401) | non | `SE_RECONNECTER` |
| `NON_AUTORISE` | action interdite (403) | non | `AUCUNE` |
| `INTROUVABLE` | ressource inexistante (404) | non | `RECHARGER` |
| `CONFLIT` | conflit non précisé (409) | oui | `ATTENDRE` |
| `LIEN_INVALIDE` | jeton de lancement inconnu | non | `RELANCER` |
| `LIEN_EXPIRE` | jeton de lancement expiré (410) | non | `RELANCER` |
| `DEJA_RATTACHE` | partie déjà rattachée à un autre visiteur | non | `RELANCER` |
| `SESSION_INTROUVABLE` | groupe (session) inexistant | non | `CHOISIR_AUTRE_GROUPE` |
| `SESSION_INVALIDE` | nom de groupe invalide | non | `CORRIGER` |
| `PARTIE_EN_COURS` | partie en cours dans le groupe | oui | `CHOISIR_AUTRE_GROUPE` |
| `PARTIE_DEMARREE` | la partie a déjà commencé | non | `AUCUNE` |
| `JEU_OUVERT_AILLEURS` | le même joueur est déjà dans une partie de ce jeu dans un autre onglet (#506) | non | `RECHARGER` |
| `AUTRE_ETAPE` | la partie se joue dans une autre étape : la librairie y conduit la page, ce code n'arrive au jeu que si elle n'a pas pu (#591) | non | `RELANCER` |
| `ETAPE_INACCESSIBLE` | l'étape de la partie n'est pas accessible depuis cet appareil (#591) | non | `CHOISIR_AUTRE_GROUPE` |
| `GROUPE_COMPLET` | groupe complet | non | `CHOISIR_AUTRE_GROUPE` |
| `NON_LEADER` | action réservée au leader | non | `AUCUNE` |
| `DIFFICULTE_INVALIDE` | niveau de difficulté non proposé par le placement, ou jeu sans niveaux (#571) | non | `CORRIGER` |
| `DIFFICULTE_FIGEE` | niveau de difficulté déjà fixé pour cette partie (#571) | non | `AUCUNE` |
| `TEMPS_ECOULE` | réponse arrivée après le temps de l'élément, tolérance comprise (#586) | non | `AUCUNE` |
| `ELEMENT_NON_COMMENCE` | élément au temps limité pas encore commencé, `partie.commencerElement()` (#586) | oui | `REESSAYER` |
| `TROP_TOT` | activité réussie plus vite que possible, `partie.reussirActivite()` (#850) | oui | `REESSAYER` |
| `PROFIL_CACHE` | parties ouvertes : le compte ne se montre pas aux autres visiteurs (#498) | non | `AUCUNE` |
| `SCORE_REFUSE` | score non plausible (hors partie, saut de plus d'un point) | non | `AUCUNE` |
| `MEDAILLE_NON_ATTRIBUABLE` | médaille absente des `attribuables` de l'interactif | non | `AUCUNE` |
| `MEDAILLE_INCONNUE` | médaille inexistante | non | `AUCUNE` |
| `CONNEXION_ANNULEE` | connexion OAuth refusée chez le fournisseur | oui | `REESSAYER` |
| `CONNEXION_INTERROMPUE` | connexion OAuth refusée au retour (autre navigateur, déjà terminée ou expirée, #478) | oui | `REESSAYER` |
| `MICRO_INDISPONIBLE` | accès au micro refusé, ou navigateur sans enregistreur (messages vocaux) | oui | `REESSAYER` |
| `BADGE_DEJA_ENREGISTRE` | un autre badge est déjà actif sur le compte (#5) | non | `CORRIGER` |
| `BADGE_DEJA_UTILISE` | badge d'un autre visiteur | non | `AUCUNE` |
| `BADGE_DESACTIVE` | badge désactivé par le musée | non | `AUCUNE` |
| `BADGE_RESERVE` | badge du personnel | non | `AUCUNE` |
| `BADGE_INCONNU` | pas un badge du musée ; sur un écran du musée, aussi un badge désactivé ou réservé (0.96.0) | non | `AUCUNE` |
| `BADGE_A_REPASSER` | premier passage d'un badge trop ancien, ou badge attribué entre-temps (0.96.0) | oui | `REESSAYER` |
| `POSTE_REQUIS` | la page n'est pas ouverte sur un écran enregistré du musée (0.96.0) | non | `AUCUNE` |
| `BADGE_NON_LU` | aucun badge lu avant la fin du délai | oui | `REESSAYER` |
| `LECTEUR_INDISPONIBLE` | appareil sans lecteur, NFC refusé ou éteint | oui | `REESSAYER` |
| `MODE_INDISPONIBLE` | mode de connexion indisponible ici (badge hors d'un écran du musée) | non | `AUCUNE` |
| `INCONNU` | tout le reste | oui | `REESSAYER` |

Codes et actions : `NavinumAPI.erreurs.codes`, `NavinumAPI.erreurs.actions`.

### Remontée des incidents (#546)

Sur un téléphone, en partie réelle, la console du navigateur ne se lit jamais. `api.incidents` envoie donc
**de lui-même** au serveur les erreurs de la librairie : appels à l'API refusés ou impossibles (après les nouvelles
tentatives, comme `api.onError` : écriture de l'état partagé, signal, score…) et connexions au hub temps réel
échouées ou refusées. **Un interactif n'a rien à faire.** Pour une erreur propre au jeu :

```javascript
try {
    await chargerCarte();
} catch (e) {
    api.incidents.signaler(e, { module: 'carte', code: 'CARTE_INDISPONIBLE' }); // module et code facultatifs
    afficherCarteDeSecours();
}
api.incidents.signaler('Tuile absente', { module: 'carte' });  // un simple message
api.incidents.ignorer('PARTIE_EN_COURS');                      // un refus attendu par ce jeu, pas une panne
```

- **Ce qui part** : module (`api`, `temps-reel`, ou celui du jeu, `^[a-z][a-z0-9._-]{0,31}$`), code (catalogue
  d'erreurs, ou celui du jeu `^[A-Z][A-Z0-9_]{1,47}$`, sinon `INCONNU`), statut HTTP, requête (méthode et chemin,
  dont le serveur ne garde que le nom de la route), message court (200 caractères, adresses e-mail, jetons et longues
  suites de chiffres masqués), nombre d'occurrences, première et dernière date ; pour le lot : interactif et version
  (manifeste), version de la librairie (`NavinumAPI.VERSION`), appareil approximatif (`telephone` / `tablette` /
  `ordinateur`, système, famille de navigateur). Ni pseudo, ni agent utilisateur complet, ni contenu saisi : un jeu
  ne met aucune donnée personnelle dans ses messages.
- **Groupé et borné** : un incident identique n'est envoyé qu'une fois par lot avec son nombre ; 30 incidents
  différents en attente au plus (au-delà, leur nombre seul part), 20 par lot ; premier envoi 5 s après l'incident
  (une rafale part ensemble), puis toutes les 30 s au plus ; tout de suite en `keepalive` quand la page est quittée
  (et cachée, pendant une partie) ; 40 envois par page au plus ; pause de 5 min si le serveur limite le débit.
- **Pas de boucle** : l'envoi ne passe ni par les nouvelles tentatives ni par `api.onError` ; un envoi raté ne crée
  jamais d'incident (lot gardé si le serveur est en panne ou limite le débit, abandonné s'il le refuse).
- **Joueurs identifiés seulement** : l'envoi porte le jeton visiteur (`api.auth.joueur()`) ; sans joueur, les
  incidents attendent (bornés) qu'il y en ait un.
- **Pendant une partie**, un incident de l'API ou du jeu est aussi noté dans le journal temps réel (repère
  `incident`), et l'identifiant de connexion relie les deux journaux.
- **Désactivable** : `new NavinumAPI({ incidents: false })` ; ignorés par défaut (saisies du joueur, pas des pannes) :
  `IDENTIFIANTS_INVALIDES`, `EMAIL_DEJA_UTILISE`, `NOM_DEJA_PRIS`, `LIEN_COMPTE_INVALIDE`,
  les refus d'un badge (`BADGE_…`) et le débit dépassé (`TROP_DE_REQUETES`, 0.99.0, #628).
- **Situations normales** (0.99.0, #628) : une requête ou une connexion coupée parce que la page est quittée ne remonte pas
  (une coupure est retenue si la page est encore là 3 s plus tard, tout de suite si l'appareil se sait hors ligne) ;
  `SESSION_INTROUVABLE` non plus quand on relance, reprend ou quitte une partie finie. Une vraie coupure et une partie perdue
  en plein jeu remontent toujours. `api.onError` reçoit tout, comme avant.

Serveur : `POST /api/incidents` (jeton visiteur ; 202 `{ recus }`, 400 `VALIDATION`, 401 `NON_IDENTIFIE`, 429
`TROP_DE_REQUETES`), une ligne JSON par incident dans le journal `incidents` (fichier à part).

### Classes d'erreurs disponibles

La librairie fournit une hiérarchie d'erreurs pour gérer les différents cas :

- `NavinumAPIError` - Erreur de base
- `NetworkError` - Problème réseau (timeout, connexion)
- `ValidationError` - Données invalides (HTTP 400)
- `UnauthorizedError` - Non autorisé (HTTP 401)
- `NotFoundError` - Ressource introuvable (HTTP 404)
- `GoneError` - Ressource expirée, ex. jeton de lancement (HTTP 410)
- `ServerError` - Erreur serveur (HTTP 500+)

Toutes portent `status` (code HTTP réel), `code` (code métier du serveur, ou null) et `body` (corps de la réponse).

### Accès aux classes d'erreur

```javascript
// Via la classe NavinumAPI
const { NotFoundError, NetworkError } = NavinumAPI;

// Ou via import (si module)
import {
    NavinumAPIError,
    NetworkError,
    ValidationError,
    UnauthorizedError,
    NotFoundError,
    GoneError,
    ServerError
} from '@navinum/api';
```

### Exemple de gestion d'erreurs

```javascript
try {
    const session = await api.sessions.join('global', {
        playerName: 'Alice'
    });
} catch (error) {
    if (error instanceof NavinumAPI.NetworkError) {
        // Problème de connexion
        alert('Vérifie ta connexion internet');
    } else if (error instanceof NavinumAPI.NotFoundError) {
        // Session n'existe pas
        console.log('Session introuvable, création...');
        const newSession = await api.sessions.create({
            playerName: 'Alice',
            sessionId: 'global'
        });
    } else if (error instanceof NavinumAPI.ValidationError) {
        // Données invalides
        console.error('Données invalides:', error.details);
    } else if (error instanceof NavinumAPI.ServerError) {
        // Erreur serveur
        alert('Erreur serveur, réessaie plus tard');
    } else {
        // Autre erreur
        console.error('Erreur:', error.message);
    }
}
```

### Retry automatique

La librairie gère automatiquement les retry en cas d'erreur réseau :

```javascript
const api = new NavinumAPI({
    retryAttempts: 3,    // Nombre de tentatives
    retryDelay: 1000     // Délai entre tentatives (ms)
});

// En cas d'erreur réseau, la requête sera retentée 3 fois
// avec un délai de 1 seconde entre chaque tentative
```

---

## Configuration avancée

### Options de configuration

```javascript
const api = new NavinumAPI({
    // URL de base de l'API (défaut : window.APP_CONFIG.API_URL donné par /config.js, sinon l'origine de la page)
    baseURL: 'http://localhost:8002',

    // Timeout des requêtes (ms)
    timeout: 10000,

    // Headers HTTP personnalisés
    headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-Custom-Header': 'value'
    },

    // Mode debug (affiche les logs dans la console)
    debug: true,

    // Nombre de tentatives en cas d'erreur réseau
    retryAttempts: 3,

    // Délai entre les tentatives (ms)
    retryDelay: 2000,

    // Hub Mercure (temps réel) : relatif à baseURL ou absolu (défaut : /.well-known/mercure)
    mercureHub: '/.well-known/mercure',

    // Stockage du visiteur identifié (défaut : localStorage ; null : ne rien conserver)
    storage: localStorage,

    // Un interactif chargé compte parmi les joueurs « en ce moment » du portail (#400 ; défaut : true)
    presence: true,

    // Cet appareil a (true) ou n'a pas (false) un lecteur de badges USB (défaut : supposé, voir « Badges »)
    lecteurBadge: true

    // `poste` : réservé aux pages de Navinum (voir « Écran du musée »)
});
```

### Intercepteurs

#### Intercepteur de requête

```javascript
// Ajouter un token d'authentification
api.addRequestInterceptor((url, options) => {
    const token = localStorage.getItem('token');
    options.headers['Authorization'] = `Bearer ${token}`;
    return { url, options };
});

// Modifier l'URL
api.addRequestInterceptor((url, options) => {
    url += '?version=2';
    return { url, options };
});
```

#### Intercepteur de réponse

```javascript
// Logger toutes les réponses
api.addResponseInterceptor((response) => {
    console.log('API Response:', response.status, response.url);
    return response;
});

// Gérer le refresh token
api.addResponseInterceptor(async (response) => {
    if (response.status === 401) {
        // Token expiré, refresh
        await refreshToken();
    }
    return response;
});
```

### Configuration dynamique

```javascript
// Changer le baseURL
api.setBaseURL('https://navinum.example');

// Activer/désactiver le debug
api.setDebug(true);

// Accéder à la configuration
console.log(api.config.baseURL);
console.log(api.config.timeout);
```

---

## Exemples réels

### Exemple 1 : Quiz multi-joueur complet

```javascript
const api = new NavinumAPI({ debug: true });

// État de l'application
let sessionId = 'global';
let playerName = '';

// 1. Rejoindre ou créer la session
async function joinLobby(name) {
    playerName = name;

    try {
        // Essayer de rejoindre
        const result = await api.sessions.join(sessionId, {
            playerName: name
        });
        updatePlayersList(result.session.players);
    } catch (error) {
        if (error instanceof NavinumAPI.NotFoundError) {
            // Créer si n'existe pas
            const result = await api.sessions.create({
                playerName: name,
                sessionId: sessionId
            });
            updatePlayersList(result.session.players);
        }
    }
}

// 2. Polling pour les mises à jour
function startPolling() {
    setInterval(async () => {
        const data = await api.sessions.get(sessionId);

        // Mettre à jour l'UI
        updatePlayersList(data.session.players);

        // Quiz démarré ?
        if (data.session.status === 'playing') {
            startQuiz(data.session.theme);
        }
    }, 1000);
}

// 3. Démarrer le quiz
async function startQuiz(theme) {
    await api.sessions.start(sessionId, { variante });
}

// 4. Enregistrer une réponse
async function answerQuestion(isCorrect) {
    if (isCorrect) {
        const newScore = currentScore + 1;
        await api.sessions.updateScore(sessionId, {
            playerName: playerName,
            score: newScore
        });
    }
}

// 5. Déconnexion
async function disconnect() {
    await api.sessions.leave(sessionId, {
        playerName: playerName
    });
}
```

## Développement

### Scripts disponibles

```bash
# Build en mode développement (avec source maps)
npm run build:dev

# Build en mode production (minifié)
npm run build:prod

# Build les deux versions
npm run build

# Watch mode pour développement
npm run watch
```

### Structure du projet

```
navinum-api/
├── src/                        # Code source
│   ├── core/                   # Composants core
│   │   ├── ApiClient.js        # Client HTTP avec fetch
│   │   ├── Config.js           # Gestion configuration
│   │   ├── Errors.js           # Classes d'erreurs
│   │   └── Realtime.js         # Transport Mercure : lecteur SSE sur fetch, reprise, présence
│   ├── modules/                # Modules réutilisables (un dossier, un point d'entrée index.js)
│   │   ├── erreurs/            # NavinumAPI.erreurs
│   │   ├── auth/               # api.auth : Auth, ModeInvite (session), Stockage (appareil)
│   │   ├── gamification/       # api.gamification
│   │   ├── multijoueur/        # api.multijoueur (Partie)
│   │   ├── configuration/      # api.configuration ; Schema.js : défauts d'un configSchema
│   │   ├── difficultes/        # api.difficultes : niveaux proposés au joueur
│   │   ├── texte/              # api.texte : textes mis en forme de la configuration
│   │   ├── dejaVu/             # api.dejaVu : écrans et conseils montrés une seule fois
│   │   ├── rfid/               # api.rfid : LecteurUsb, LecteurNfc, Lecteur (le seul de la page), Passages, Simulateur, Rfid
│   │   ├── lancement/          # contexte de api.launch() (Lancement), configuration à chaud
│   │   ├── collections/        # collections paginées d'API Platform (Collections.toutesLesPages)
│   │   └── tempsReel/          # api.tempsReel (canaux privés, présence), api.horloge ; Enveloppes.js
│   ├── react/                  # Hooks React facultatifs (NavinumAPI.creerHooksReact)
│   ├── resources/              # Appels HTTP par ressource du serveur (sans logique)
│   │   ├── BaseResource.js     # Classe de base (CRUD)
│   │   ├── SessionAPI.js       # API Sessions
│   │   ├── ExpositionAPI.js    # API Expositions
│   │   ├── InteractifAPI.js    # API Interactifs
│   │   ├── VisiteurAPI.js      # API Visiteurs
│   │   └── LaunchAPI.js        # API Lancement (jeton ?nv= ; contexte : module lancement)
│   └── index.js                # Point d'entrée principal
├── dist/                       # Builds générés
│   ├── navinum-api.js          # Version développement
│   └── navinum-api.min.js      # Version production
├── package.json
├── webpack.config.js
├── .babelrc
├── .gitignore
└── README.md
```

### Ajouter une nouvelle ressource API

1. Créer le fichier dans `src/resources/` :

```javascript
// src/resources/MonNouvelleAPI.js
import { BaseResource } from './BaseResource.js';

export class MonNouvelleAPI extends BaseResource {
    constructor(client) {
        super(client, 'mon_resource', { basePath: '/api/mon-api' });
    }

    // Ajouter vos méthodes spécifiques
    async maMethodeSpeciale(id, data) {
        return this.client.post(`${this.basePath}/${id}/special`, data);
    }
}
```

2. L'importer et l'ajouter dans `src/index.js` :

```javascript
import { MonNouvelleAPI } from './resources/MonNouvelleAPI.js';

export class NavinumAPI {
    constructor(options = {}) {
        // ...
        this.monNouvelle = new MonNouvelleAPI(this.client);
    }
}
```

3. Rebuild :

```bash
npm run build
```

### Tests

```bash
# Ouvrir le quiz de test
open http://interactif.localhost:8002/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/index.html

# Vérifier les logs dans la console
# avec debug: true
```

---

## Roadmap

- [ ] Publication sur npm
- [ ] Obfuscation du code en production
- [ ] Support TypeScript (.d.ts)
- [ ] Tests unitaires (Jest)
- [ ] Support des WebSockets pour temps réel
- [ ] Cache intelligent des requêtes
- [ ] Support offline avec IndexedDB

---

## Licence

Propriétaire - Navinum

---

## Contribuer

⚠️ **IMPORTANT** : À chaque modification de la librairie ou des API Symfony, la documentation DOIT être mise à jour.

### Checklist avant chaque commit

- [ ] Code testé et fonctionnel
- [ ] JSDoc ajoutées/mises à jour dans le code source
- [ ] README.md mis à jour (si ajout/modification de méthode)
- [ ] CHANGELOG.md mis à jour avec la version et les changements
- [ ] Exemples testés et fonctionnels
- [ ] Build réussi (`npm run build`)

### Fichiers à maintenir à jour

1. **Code source** (`src/`) - Avec JSDoc complètes
2. **README.md** - Documentation utilisateur avec exemples
3. **CHANGELOG.md** - Historique des versions
4. **CONTRIBUTING.md** - Guide détaillé de contribution

**📖 Voir [CONTRIBUTING.md](./CONTRIBUTING.md) pour le guide complet de contribution et de documentation.**

---

## Support

Pour toute question ou problème :
- Consulter [CONTRIBUTING.md](./CONTRIBUTING.md) pour les guidelines
- Consulter [CHANGELOG.md](./CHANGELOG.md) pour l'historique des versions
- Ouvrir une issue sur GitHub
- Contacter l'équipe technique Navinum
