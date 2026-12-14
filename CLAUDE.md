# Navinum : consignes de développement

Plateforme de visite de musée : expositions → parcours → étapes (interactifs), visiteurs, gamification.
Ce fichier ne garde que l'essentiel ; le détail de chaque domaine est dans `docs/projet/` (voir l'index ci-dessous) :
**lire le fichier du domaine touché avant de travailler dessus, et le mettre à jour avec le code.**

## Stack

- **Backend** : PHP 8.4, Symfony 7.4, Doctrine ORM, PostgreSQL 16, API Platform (GET par DTO, voir
  `docs/dto-architecture.md`), Messenger et Scheduler (conteneur `worker`,
  tâches planifiées dans `src/Schedule.php`, pas de cron serveur), Symfony Mailer.
- **Serveur** : FrankenPHP en **mode worker** (application gardée en mémoire : services sans état, rien de propre à
  une requête dans une propriété de service), **hub Mercure intégré**, Vulcain. Un seul `Caddyfile`.
- **Admin** : Symfony pur (`AbstractCrudController` + Twig Bootstrap 5). Sylius et EasyAdmin abandonnés.
- **Portail visiteur** (pages de Navinum) : **Twig + Stimulus** (AssetMapper), thème `public/theme/navinum.css`.
- **Interactifs** : applications **indépendantes de Symfony** (Vite/React, sources dans `interactifs/<nom>`, build commité),
  qui ne parlent à Navinum **que par la librairie `@navinum/api`** (`assets/lib/navinum-api`, bundle
  `public/build/navinum-api.js`).

## Structure

```text
src/Controller/Admin/   admin (un contrôleur par section)     src/Controller/Api/   API JSON maison
src/Entity/ Repository/ Form/ Dto/ State/                      src/Service/          services métier
src/Portail/ Sante/ JeuxDeDonnees/ Gamification/ OAuth/ Webhook/ TempsReel/ Partie/  (domaines)
templates/admin/  templates/portail/  templates/emails/        assets/controllers/portail/  (Stimulus)
public/interactifs/<uuid>/ (navinum.json : id, manifeste, schéma)  public/theme/  public/build/  public/medias/ (hors git)
assets/lib/navinum-api/src/{core,resources,modules,react}      data/jeux/<nom>/jeu.yaml     tests/
interactifs/<nom>/  sources des interactifs construits (Vite) → build commité dans public/interactifs/<uuid>/ ;
                    interactifs/modele = modèle de départ (bin/nouvel-interactif)
```

## Commandes

```bash
# Tests PHP : toujours sur la base dédiée navinum_test (DATABASE_URL du conteneur l'emporte sur .env.test)
docker exec -e APP_ENV=test -e DATABASE_URL=…/navinum_test navinum_app php bin/phpunit

bin/console doctrine:migrations:migrate | doctrine:schema:validate | debug:router
bin/console app:user:create admin@exemple.fr --admin             # ou --organisateur="Musée X"
bin/console app:interactif:import public/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/navinum.json [--dry-run]
bin/console app:jeu [charger|retirer] demo-musee [--dry-run]      # jeux de données (data/jeux/README.md)
bin/console app:rgpd:purger                                       # planifiée chaque nuit (src/Schedule.php)

# Librairie JS (dans assets/lib/navinum-api)
npm run build && cp dist/navinum-api.min.js ../../../public/build/navinum-api.js
npm run build:dev && npm test

# Interactif construit (dans interactifs/<nom>) : npm ci && npm run build   (build commité, vérifié par la CI)

# Local : docker compose -f docker-compose.yaml -f docker-compose.dev.yaml up -d   (Mailpit http://localhost:8025)
```

## Règles non négociables

- **Un bug = un nouveau test** qui échoue sans le correctif ; toute nouvelle API ou règle métier arrive avec ses tests.
- La suite PHPUnit sort en **code 0** (`phpunit.dist.xml` échoue sur toute dépréciation, notice ou avertissement).
- **Socle générique** : Navinum (Symfony, API, librairie) est un moteur commun à tous les interactifs. Aucun nom ni
  comportement propre à un jeu dans le socle (classes, méthodes, variables, routes, messages) : un besoin d'un jeu
  devient une option générique réglée par la configuration (ex. `x-navinum.epreuve`). Les tests, eux, ont un scénario
  par jeu (garde-fou : `tests/Unit/Partie/SocleGeneriqueTest.php`).
- **Sécurité par défaut** : une ressource API est fermée (`ROLE_ADMIN`) tant qu'on n'a pas décidé de l'ouvrir ; ne
  jamais exposer une relation qui boucle.
- **Interactifs** : `@navinum/api` est leur seul accès à Navinum. **Interdits** : `fetch`, `EventSource`,
  `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `localStorage`/`sessionStorage`, `indexedDB`, `document.cookie` directs
  (vérifié par `bin/check-interactifs.sh` en CI ; un moteur de jeu tiers est isolé dans `vendor-<moteur>-*.js`, voir le
  kit). Un besoin manquant → l'ajouter à la librairie, avec tests.
- **Librairie** : `resources/` = appels HTTP seulement ; toute logique dans `modules/`. À chaque modification de la
  librairie ou d'une API Symfony : JSDoc, `README.md` et `CHANGELOG.md` de la librairie à jour, bundle reconstruit et
  copié dans `public/build/` (la CI vérifie qu'il correspond). **Doc du développeur d'interactif**
  (`docs/projet/kit-developpeur.md`) mise à jour à chaque module ajouté ou modifié, et à chaque nouvel état ou
  comportement visible par un interactif.
- **Erreurs d'API** destinées aux interactifs : `{ "error": "…", "code": "…" }` avec un code du catalogue
  (`assets/lib/navinum-api/src/modules/erreurs/Erreurs.js`).
- **Thème** : toujours les variables `--nv-*` et composants `nv-*`, jamais de couleur en dur (marque blanche) ;
  aucune ressource en ligne ; `prefers-reduced-motion` respecté. L'admin garde Bootstrap.
- **Un clone neuf doit suffire** : toute variable d'environnement a une valeur par défaut dans `.env`. Réglages du
  serveur (secrets, Brevo, OAuth) uniquement dans `.env.prod.local` du VPS, jamais dans le dépôt.
- ⚠️ **Dépôt public** : jamais d'adresse IP, de port exposé, de secret ou de faille non corrigée dans le code, les docs,
  les tickets ou les messages de commit.
- `main` protégée : fusion par PR uniquement, CI verte (« Symfony » et « Librairie JS et quiz »), pas de force-push.
  Pendant un sprint, les tickets partent de `main` et, relus (`bin/verifier-pr.sh` compris), sont fusionnés le soir
  dans une branche `sprint` : une seule PR `sprint → main` (`docs/projet/environnements.md`, « Branche de sprint »).

## Déploiement (rappels)

`bin/compose-prod up -d` sur le VPS ; après chaque déploiement : migrations, **`bin/console asset-map:compile`**
(sinon les modules JS du portail ne sont pas servis) et **redémarrer le worker avec l'application**
(`docker restart navinum_app navinum_worker`). Détails : `docs/projet/environnements.md`.

## Index de la documentation

| Domaine | Fichier |
|---|---|
| Conventions backend, DTO API Platform | `docs/projet/backend.md`, `docs/dto-architecture.md` |
| Admin : médiathèque, santé, jeux de données, rôles | `docs/projet/admin.md` |
| Portail : carte, connexion, profil, RGPD, QR codes, API `api.portail` | `docs/projet/portail.md` |
| Interactifs : thème, quiz multijoueur, 7 différences, Dévoilement, temps réel (Mercure privé, présence, horloge), dépendances, état partagé et informations réparties des parties, configuration par JSON Schema, lancement `?nv=` | `docs/projet/interactifs.md` |
| Librairie `@navinum/api` : ressources, modules, erreurs, documentation | `docs/projet/librairie-js.md`, `assets/lib/navinum-api/README.md` |
| Visiteurs : invités, sessions, comptes, e-mails, OAuth, borne, sécurité de l'API | `docs/projet/visiteurs.md` |
| Gamification : XP, médailles, règles, scores contrôlés | `docs/projet/gamification.md` |
| n8n : webhooks sortants, clés d'intégration | `docs/projet/n8n.md` |
| Environnements, CI, suivi des tickets, URLs, dépannage | `docs/projet/environnements.md` |
| Kit du développeur d'interactif : modèle (`interactifs/modele`), `bin/nouvel-interactif`, bac à sable, manifeste, retours d'expérience | `docs/projet/kit-developpeur.md` |
| Contrat de lancement des interactifs | `specs/005-interactifs-config/contracts/launch-api.md` |

URLs locales : portail http://localhost:8002/, admin http://localhost:8002/admin, API http://localhost:8002/api,
interactifs hébergés http://interactif.localhost:8002/interactifs/<id>/ (sous-domaine, #118).
