# Interactifs

> Thème, règles d'accès à Navinum, quiz multijoueur, interactifs configurables, interactifs IA. Index et règles communes : `CLAUDE.md`. À tenir à jour avec le code.

- **Thème graphique « Exploration » (#82)** : `public/theme/navinum.css` (bleu nuit, sable, corail, turquoise ;
  variante claire `data-nv-theme="sable"`), logo `public/theme/logo.svg`, guide de style `/theme/index.html`.
  Toujours passer par les variables `--nv-*` et les composants `nv-*` (jamais de couleur en dur : marque blanche à
  venir) ; aucune ressource en ligne (réseau local) ; `prefers-reduced-motion` respecté. Interactifs :
  `await api.theme.appliquer()`. L'admin garde Bootstrap.

- **Navinum API Client** : la librairie `@navinum/api` est le **seul point d'accès d'un interactif à Navinum**
  (API REST, temps réel Mercure, identification, lancement, manifeste). C'est une librairie indépendante, partagée
  avec les développeurs tiers, sur le même modèle que le futur module d'authentification.
  **Interdit dans un interactif** : `fetch`, `new EventSource`, `XMLHttpRequest`, `localStorage`/`sessionStorage`
  directs. Vérifié par `bin/check-interactifs.sh` (CI) ; un besoin manquant → l'ajouter à la librairie (avec tests).
- React: Functional components avec hooks (useState, useEffect)
- Naming: camelCase pour variables/fonctions, PascalCase pour composants
- Async/await pour les appels asynchrones
- Try/catch pour la gestion d'erreurs avec types spécifiques

**Exemple d'utilisation de l'API:**
```javascript
// ✅ BON - Utiliser la librairie
const api = new NavinumAPI({ debug: true });
const session = await api.sessions.create({ playerName: 'Alice' });

// ❌ MAUVAIS - Appel fetch direct
const res = await fetch('/api/session/create', { ... });
```

## Interactifs

### Quiz Multi-joueur

**Emplacement:** `public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/` (hébergé par Navinum)

**Technologies:** React 18 + Navinum API Client

**Fonctionnalités:** (logique dans les modules de la librairie — `api.multijoueur`, `api.auth`, `api.gamification` ;
`app.jsx` ne contient que l'affichage et les questions : c'est l'exemple de référence pour un nouvel interactif)
- Lobby multi-joueurs en temps réel (Mercure)
- Sélection de thème
- Questions à choix multiples
- Scores en temps réel
- Gestion des déconnexions

**Routes API utilisées:**
- `POST /api/session/create` - Créer session
- `POST /api/session/{id}/join` - Rejoindre
- `POST /api/session/{id}/start` - Démarrer
- `GET /api/session/{id}` - État session (lecture initiale)
- `POST /api/session/{id}/score` - Mettre à jour score (refusé si non plausible : hors partie, +1 au plus par appel → `SCORE_REFUSE`)
- `POST /api/session/{id}/leave` - Quitter (aussi à la fermeture de la page : `api.sessions.quitterEnPartant()`)
- `POST /api/session/{id}/reset`, `POST /api/sessions/clear` - maintenance, **réservées à `ROLE_ADMIN`**

Nombre maximum de joueurs **imposé par le serveur** : `create`/`join` reçoivent `launchToken` (jeton `?nv=`), la
session garde `maxPlayers` = `joueursMax` de la configuration du lancement (8 sans jeton, 50 au plus) ; au-delà, 409
`GROUPE_COMPLET`.

Les sessions (service `QuizSessions`) sont des lignes de la table `partie` (#96) : état JSON de la partie, clé = hachage
du nom du groupe (tout nom saisi reste une simple clé, 100 caractères max). Chaque action qui modifie une partie
s'exécute sous un **verrou propre à la partie** (`sousVerrou`, verrou consultatif PostgreSQL) : pas de mise à jour
perdue quand plusieurs joueurs marquent en même temps. Parties sans activité depuis 2 jours supprimées.

**Temps réel :** chaque changement de session est publié sur le hub Mercure intégré, topic
`/navinum/sessions/{id}` (`{"type": "session", "session": {…}}`). Le quiz s'y abonne avec `EventSource` et relit l'état
une fois à la connexion. Il n'y a plus de flux SSE tenu par PHP (`/api/session/{id}/stream` supprimé) : aucun thread
PHP n'est bloqué pendant une partie. Les fichiers `public/interactifs/*`, `public/exemples/*`, `public/build/*` et `/config.js` sont servis avec
`Cache-Control: no-cache` pour que les navigateurs prennent la nouvelle version après un déploiement.

**Configuration (thèmes, questions, temps, joueurs) :** déclarée dans le `navinum.json` du dossier du quiz (`configSchema`,
valeurs `default`), modifiable pour l'interactif (Admin › Interactifs › Configuration) et par parcours (Parcours →
Interactifs → Configurer). Plus de fichiers `.txt`.

### Interactifs configurables (spec `specs/005-interactifs-config`)

**Principe :** l'interactif décrit lui-même ses réglages. Aucun formulaire spécifique par interactif dans Navinum.

- `Interactif.variable` = **JSON Schema** (les `default` = config initiale). Outils : `App\Service\ConfigSchema`
  (defaults, merge, validate).
- `Exposition → Parcours → ParcoursInteractif (ordre, config JSON) → Interactif`. Config effective (#97) =
  défauts du schéma ⊕ **configuration de l'interactif** (`Interactif.configuration`, Admin › Interactifs ›
  Configuration ; jamais écrasée par un import) ⊕ config du parcours. Les deux niveaux réglés dans l'admin
  n'enregistrent que leurs **écarts** (`ConfigSchema::difference`) : un changement du niveau du dessous s'applique aux
  réglages non modifiés.
- Mode autonome (sans `?nv=`) : `GET /api/interactifs/{id}/configuration` (public, comme le contexte de lancement) ;
  côté JS `api.configuration.charger()` choisit la source (lancement, Navinum, à défaut le manifeste).
- Admin : formulaire **généré** depuis le schéma (json-editor), validé aussi côté serveur.
- Lancement : `<url>?nv=<jeton>` (`LaunchToken`, 12 h) → `GET /api/launch/{jeton}` (contexte + config),
  `POST /api/launch/{jeton}/events` (→ `LogVisite`, base de la gamification). Côté JS : `await api.launch()`.
- Temps réel (Mercure) : topic `/navinum/parcours-interactif/{id}/config` (config à chaud),
  `/navinum/parcours/{id}/events` (fil en direct de l'admin).
- Nouvel interactif = un manifeste `navinum.json` importé (admin → Interactifs → Importer, ou `app:interactif:import`).
- Contrat complet : `specs/005-interactifs-config/contracts/launch-api.md`.

### Emplacement des interactifs (#116)

- **Hébergé par Navinum** : `public/interactifs/<id>/`, où `<id>` est l'**UUID de l'entité Interactif**, le même
  dans tous les environnements : il est porté par le manifeste (`navinum.json` → `"id"`, généré une fois). L'import
  crée l'interactif avec cet identifiant, ou retrouve celui qui l'a déjà (un libellé existant avec un autre identifiant
  est refusé). Page d'entrée : `"pointEntree"` (défaut `index.html`, chemin relatif au dossier).
- **Externe** : le manifeste donne `"url"` (ou l'admin, champ « Adresse externe »).
- Admin › Interactifs : champ **« Emplacement »** ; le lien de lancement `?nv=` en découle
  (`Interactif::getAdresseLancement()`). Un interactif externe sans adresse n'est pas lançable.
- **Sous-domaine des interactifs (#118)** : les interactifs hébergés sont servis sur `INTERACTIFS_URL` (prod :
  `interactif.<domaine>`, local : `http://interactif.localhost:8002`, sans réglage), **jamais sur le site principal**
  (`/interactifs/*` y répond 404). Le Caddyfile y sert seulement `/interactifs/*`, `/build/*`, `/theme/*` et un
  `/config.js` statique (`APP_CONFIG.API_URL` = `NAVINUM_URL`) : ni PHP, ni API, ni cookie de session de l'admin.
  Politique de sécurité : `connect-src` limité à Navinum (tout passe par la librairie), `frame-ancestors` Navinum,
  `Referrer-Policy: no-referrer` (le jeton `?nv=` ne fuit pas) ; `unpkg.com` et `'unsafe-eval'` tolérés pour le quiz
  tant que son JSX n'est pas précompilé (#18). CORS de l'API (`CORS_ALLOW_ORIGIN`) et du hub Mercure (`NAVINUM_URL`,
  `INTERACTIFS_URL`) ouverts au sous-domaine ; adresses de retour (`App\Portail\Retour`, OAuth) acceptées vers lui
  seul. Joueur : remis par le lancement (voir `visiteurs.md`). Prod : routeur Traefik `navinum-interactifs`.
- Dans l'interactif, toujours des chemins **relatifs à la page** (`new URL('navinum.json', document.baseURI)`) : il
  pourra être servi depuis le sous-domaine des interactifs (#118).
- CI : chaque dossier de `public/interactifs/` doit porter un UUID égal à l'`id` de son manifeste, avec sa page
  d'entrée ; ses `.jsx` sont analysés.

### Développement frontend (nouvel interactif)

1. Générer un UUID (`php -r 'require "vendor/autoload.php"; echo Symfony\Component\Uid\Uuid::v7();'`), créer
   `public/interactifs/<uuid>/` avec `navinum.json` (`"id": "<uuid>"`) et `index.html`
2. Inclure `<script src="/build/navinum-api.js"></script>`
3. Utiliser la librairie pour appels API
4. Importer le manifeste (`app:interactif:import`) et tester depuis l'admin (bouton ▶)

### Interactifs intelligents (IA)

- Interactifs dialoguant avec une IA : **jeux de rôle, jeux éducatifs**, personnages de musée, tuteur…
- Deux voies possibles : workflows **n8n** exposés en API (prototypage rapide, sans code) ou **Symfony AI**
  (`symfony/ai`) dans Navinum (contrôle fin, quotas, journalisation). Dans les deux cas, l'interactif passe par l'API
  Navinum (jamais de clé d'IA côté navigateur) et reçoit sa personnalité/ses consignes via sa config JSON Schema.
