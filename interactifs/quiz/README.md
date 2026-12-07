# Quiz Interactif Multi-Joueurs

Application de quiz en temps réel permettant à plusieurs joueurs de s'affronter simultanément sur différents thèmes.

## 🎯 Fonctionnalités

- **Multi-joueurs en temps réel** : Plusieurs joueurs peuvent participer simultanément
- **Groupes** : chaque joueur choisit ou crée un groupe ; le premier arrivé en est le leader
- **Lobby dynamique** : Visualisation des joueurs connectés avant le démarrage
- **Thèmes variés** : Histoire, Sciences, Géographie (exemples, à remplacer par vos questions)
- **Design « Cartel de musée » (#234)** : la question est le cartel d'une œuvre (image, salle, titre, légende), les
  réponses de grandes étiquettes, un minuteur circulaire, une anecdote « Le saviez-vous ? » après la réponse et un
  podium en fin de partie
- **Scores en direct** : Suivi des scores de tous les joueurs en temps réel
- **Déconnexion propre** : Possibilité de quitter la session à tout moment

## 🏗️ Architecture

### Backend (Symfony)

Le serveur tient les parties (groupe, lobby, démarrage) et **vérifie les réponses** (#149) : la bonne réponse et
l'anecdote sont des champs secrets du manifeste, jamais envoyés au navigateur avant la réponse ; il compte le score,
décide de la fin et du gagnant. Contrôleur : `src/Controller/SessionController.php` ; temps réel par le hub Mercure
(voir `docs/projet/interactifs.md`).

### Frontend (React)

**Fichier principal** : `interactifs/quiz/src/App.jsx` (React + Vite, #18 ; `npm ci && npm run build` construit
`public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/`, à commiter ; la CI vérifie que le build correspond)
- Chargement de la configuration (jeton Navinum `?nv=` ou valeurs par défaut du manifeste)
- Compte à rebours par question, nombre de questions et de joueurs configurables
- Partie multijoueur par `api.multijoueur` (lobby, démarrage, scores vérifiés par le serveur)
- **Logique séparée de l'affichage (#234)** : `src/logique/config.js` (configuration nettoyée, questions d'une partie,
  épreuve) et `src/logique/partie.js` (minuteur, verdict, question suivante, annonces, clavier, scores), sans React,
  testés par `npm test` (`tests/logique.test.js`, lancé par la CI). `App.jsx` ne garde que l'état React et l'affichage.
- **Thème Navinum (#234)** : `/theme/navinum.css`, `<body class="nv">`, composants `nv-*` et styles propres dans
  `src/styles.css`, uniquement en variables `--nv-*` (aucune couleur en dur : marque blanche) ; animations seulement
  sans `prefers-reduced-motion`.
- **Accessibilité (#234)** : focus sur le titre de chaque écran et sur l'énoncé de chaque question ; annonces
  (`#annonce`, `aria-live`) de la question, du verdict (avec la bonne réponse) et des 5 dernières secondes ; réponses au
  clavier (1 à 4 ou A à D) ; verdict écrit (« ✓ Bonne réponse », « ✗ Votre réponse »), pas seulement en couleur ;
  boutons à bascule `aria-pressed` (groupe, thème), champs étiquetés.
- **Design « Cartel de musée » (#234, partie 2, manifeste 1.4.0)** :
  - **question** : barre (numéro, minuteur circulaire `role="timer"`, « Quitter »), cartel papier (image, surtitre
    « lieu · thème », œuvre en italique, légende, énoncé à empattements, qui est le titre de l'écran), quatre étiquettes
    de réponse (64 px, lettre A à D), pied (points et rang « 1er sur 3 ») ;
  - **réponse** : pastille du verdict (« + 1 pt », « Raté », « Temps écoulé ») à la place du minuteur, la bonne réponse
    et la nôtre écrites (« Bonne réponse », « Votre réponse »), les autres effacées, anecdote « Le saviez-vous ? » sur un
    cartel si le serveur en révèle une, barre « Question suivante dans N s » ; avec une anecdote, la question suivante
    vient après 7 s au lieu de 2 s (le temps de la lire) ;
  - **fin** : podium des trois premiers (le premier au centre, avec la couronne ; égalités au même rang), suite du
    classement, cartel des gains (médailles, XP), « Rejouer » et « Retour au parcours » (`api.bandeau.urlPortail()`) ;
    seul, « Votre score » ;
  - **paysage** (téléphone) : cartel à gauche, réponses en 2 × 2 à droite (l'une sous l'autre sous 700 px de large) ;
  - couleurs : variables `--nv-*` uniquement (papier du cartel : `--nv-sable-50`, encre `--nv-nuit-800`) ; polices
    du système (empattements : Iowan Old Style, Palatino, Georgia…) ; sans `prefers-reduced-motion` seulement :
    anneau du minuteur, barre d'attente, apparition de l'anecdote, montée des marches du podium.
- **Réponses neuves à chaque question (1.4.1)** : survol des étiquettes seulement avec un vrai pointeur
  (`@media (hover: hover)`) et boutons recréés à chaque question (`cleReponse`) ; au toucher, le cadre de la réponse
  choisie restait sur la réponse au même emplacement à la question suivante.

### Manifeste et configuration

```
interactifs/quiz/
├── public/navinum.json     # Manifeste : libellé, version, événements, configSchema (copié dans le build)
├── src/App.jsx             # Application React : état et affichage
├── src/logique/            # Logique pure (configuration, déroulé d'une question), testée
├── src/styles.css          # Styles du quiz sur le thème (--nv-*)
├── src/main.jsx            # Montage
├── tests/                  # npm test (node --test)
├── index.html              # Point d'entrée (thème, zone d'annonce)
└── README.md               # Ce fichier
```

Le quiz déclare ses paramètres dans `navinum.json` (`configSchema`, JSON Schema draft-07) :

| Propriété | Type | Défaut | Rôle |
|-----------|------|--------|------|
| `tempsParQuestion` | entier (s) | 20 | Temps pour répondre ; 0 = illimité. Temps écoulé = réponse fausse |
| `nbQuestions` | entier | 10 | Nombre de questions posées (les premières du thème) |
| `joueursMax` | entier | 8 | Nombre maximum de joueurs par groupe |
| `themes` | tableau | 3 thèmes | `{ id, libelle, questions: [{ question, reponses: [4 chaînes], correcte: 0-3, anecdote?, oeuvre?, legende?, lieu?, image? }] }` |

Champs facultatifs d'une question (#234, partie 2) : `oeuvre` (titre de l'œuvre, en italique sur le cartel), `legende`
(artiste, date, technique), `lieu` (salle, en tête du cartel avec le thème), `image` (médiathèque, `navinum-media`) et
`anecdote` (240 caractères au plus). **`anecdote` est secrète**, comme `correcte` : `revele: [correcte, anecdote]`,
elle n'arrive qu'avec le verdict (elle pourrait trahir la bonne réponse).

**Source de la configuration au démarrage** (`api.configuration.charger()`, #97) :

- **Lancé par Navinum** (`/interactifs/<id>/index.html?nv=<token>`) : `api.launch()` récupère `ctx.config`
  (défauts du manifeste ⊕ configuration de l'interactif ⊕ configuration du parcours), fusionnée à nouveau
  sur les défauts du manifeste par sécurité. Le pseudo du visiteur est pré-rempli s'il est connu.
- **Mode autonome / dev** (sans `?nv=`) : configuration de l'interactif lue dans Navinum (Admin › Interactifs ›
  Configuration ; `GET /api/interactifs/{id}/configuration`), à défaut valeurs `default` du `configSchema` de
  `navinum.json`.
- **Mise à jour en direct** (avec `?nv=` et `ctx.mercure` non null) : le quiz s'abonne via
  `ctx.onConfigChange()`. Une configuration enregistrée dans l'admin est nettoyée, fusionnée sur
  les défauts du manifeste et appliquée **aux prochaines parties uniquement** (jamais pendant une
  partie en cours) ; un message discret « Configuration mise à jour » s'affiche sur l'accueil / le lobby.

### Événements émis (uniquement avec un jeton `?nv=`)

Envoyés via `ctx.track(type, payload)` (`POST /api/launch/{token}/events`) :

- `quiz.started` : `{ theme, nbQuestions, tempsParQuestion, joueurs, groupe }`
- `quiz.answered` : `{ theme, questionIndex, reponse, correcte, tempsReponse }`
- `quiz.completed` : `{ theme, score, total, gagnant, victoire, joueurs, duree }`
- `quiz.abandoned` : `{ theme, score, questionIndex, total }`

## 🚀 Démarrage

### Prérequis

- PHP 8.2+
- Symfony 7.3
- FrankenPHP
- Navigateur moderne supportant ES6+

### Lancer l'application

```bash
# Démarrer le serveur
make start

# Ou manuellement
frankenphp php-server --listen :8002 --root ./public
```

### Accéder au quiz

Ouvrir plusieurs onglets/navigateurs sur : `http://interactif.localhost:8002/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/index.html`

## 📋 API

Le quiz n'appelle Navinum que par la librairie `@navinum/api` (`api.multijoueur`, `api.auth`, `api.gamification`,
`api.configuration`, `api.bandeau`). Routes des parties (`/api/session/…` : `create`, `join`, `start`, `verifier`,
`leave`…) et leur format : `docs/projet/interactifs.md` et `specs/005-interactifs-config/contracts/launch-api.md`.
Le score n'est plus déclaré par le navigateur (`/score` répond `SCORE_REFUSE`) : il est compté par le serveur.

## 🎮 Flux utilisateur

```
┌─────────────┐
│   Accueil   │  ← Saisie du nom
└──────┬──────┘
       │
       ↓
┌─────────────┐
│    Lobby    │  ← Visualisation des joueurs
│             │  ← Sélection du thème
└──────┬──────┘
       │
       ↓ (Démarrage par n'importe quel joueur)
┌─────────────┐
│     Jeu     │  ← Cartel de la question, étiquettes de réponse
│             │  ← Verdict du serveur, anecdote
└──────┬──────┘
       │
       ↓
┌─────────────┐
│   Podium    │  ← Classement, gains
└─────────────┘
```

## 🔄 Synchronisation multi-joueurs

Chaque changement de partie est publié sur le hub Mercure (canal privé de la partie) ; le module `api.multijoueur`
de la librairie le suit (lobby, démarrage, scores, gagnant, départs). Plus de polling.

## 📝 Format des questions

Les thèmes et questions font partie de la configuration (`themes`) :

```json
{
  "id": "histoire",
  "libelle": "Histoire",
  "questions": [
    {
      "question": "En quelle année a eu lieu la Révolution française ?",
      "reponses": ["1789", "1792", "1804", "1815"],
      "correcte": 0,
      "anecdote": "Un an après la prise de la Bastille, …",
      "oeuvre": "La Prise de la Bastille",
      "legende": "Jean-Pierre Houël, 1789 · aquarelle",
      "lieu": "Salle 1",
      "image": "/medias/…"
    }
  ]
}
```

`correcte` est l'index (0 à 3) de la bonne réponse dans `reponses`. Les cinq derniers champs sont facultatifs.

## ➕ Ajouter un nouveau thème

- **Pour un parcours** : modifier la configuration de l'interactif dans l'administration du parcours.
- **Pour tous les parcours et le mode autonome** : Admin › Interactifs › Configuration (bouton curseurs) ; jamais
  écrasé par un nouvel import du manifeste.
- **Valeur par défaut du manifeste** : ajouter le thème dans
  `configSchema.properties.themes.default` de `public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json`.

## 🧹 Commandes utiles

### Via Makefile

```bash
# Démarrer le serveur
make start

# Arrêter le serveur
make stop

# Redémarrer le serveur
make restart

# Voir le statut
make status

# Réinitialiser toutes les sessions (fichiers)
make sessions-reset

# Nettoyer le cache complet
make clean
```

### Manuellement

```bash
# Supprimer toutes les sessions
rm -rf var/cache/sessions/*.json

# Créer le répertoire des sessions
mkdir -p var/cache/sessions
```

## 🛠️ Technologies utilisées

- **Backend** : Symfony 7.3, PHP 8.3+
- **Frontend** : React 18, construit avec Vite (embarqué dans le build)
- **Serveur** : FrankenPHP
- **Transport** : HTTP REST (`@navinum/api`) + Mercure

## 🐛 Dépannage

### Les joueurs ne se voient pas

1. Vérifier que tous utilisent la même URL
2. Vérifier que le serveur est démarré : `make status`
3. Réinitialiser les sessions : `make sessions-reset`

### Le quiz ne démarre pas

1. Vérifier qu'un thème est sélectionné
2. Vérifier que la session est en statut "lobby"
3. Consulter la console navigateur (F12)

### Aucun thème / configuration introuvable

1. Vérifier que `navinum.json` (à côté de la page) est accessible et valide (`python3 -m json.tool public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json`)
2. Avec `?nv=` : « Ce lien a expiré » = jeton expiré (410), « Lien de lancement invalide » = jeton inconnu (404)
3. Un thème sans question valide (4 réponses, `correcte` entre 0 et 3) est ignoré

## 📂 Structure du projet

```
/
├── src/
│   └── Controller/
│       └── SessionController.php    # Gestion des sessions
├── interactifs/quiz/                # Sources (React + Vite, #18)
│   ├── index.html                   # Point d'entrée
│   ├── src/App.jsx                  # Application React (état, affichage)
│   ├── src/logique/                 # Logique pure, testée (npm test)
│   ├── src/styles.css               # Design « Cartel de musée » (--nv-*)
│   ├── src/main.jsx                 # Montage
│   ├── public/navinum.json          # Manifeste + configSchema (thèmes par défaut)
│   └── vite.config.js               # Build → public/interactifs/01a1ff1a-…/
├── public/interactifs/01a1ff1a-…/   # Build commité (ne pas modifier à la main)
└── Makefile                         # Commandes utiles
```

## 🔐 Sécurité

- Chaque joueur est un visiteur Navinum (jeton visiteur) ; son nom est unique dans le groupe.
- Bonnes réponses et anecdotes : champs secrets, vérifiés et révélés par le serveur seulement.
- Les thèmes par défaut du manifeste sont publics (exemples) : les vraies questions se règlent dans l'admin.

## 📄 License

Projet propriétaire - Navinum SpecKit

## 👥 Contributeurs

- Développé avec Claude Code

---

Pour toute question, consulter la documentation Symfony : https://symfony.com/doc
