# Environnements, CI et suivi

> Stack identique local/VPS, CI GitHub Actions, suivi des tickets, URLs, dépannage. Index et règles communes : `CLAUDE.md`. À tenir à jour avec le code.

## URLs utiles

- **Quiz** (sous-domaine des interactifs, `*.localhost` = la machine, sans réglage) : http://interactif.localhost:8002/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/index.html
- **Admin:** http://localhost:8002/admin (compte créé avec `bin/console app:user:create`)
- **API Platform:** http://localhost:8002/api (si configuré)

## Environnements : même stack en local et sur le VPS

**Règle : ce qui démarre en local doit démarrer sur le VPS, et inversement.**

- Même Docker : **docker-ce officiel** (paquet apt) en local et sur le VPS. Pas le snap (AppArmor l'empêche d'arrêter
  ses conteneurs et casse le réseau entre conteneurs).
- Même `docker-compose.yaml` ; seules différences dans les overrides :
  - local : `docker compose -f docker-compose.yaml -f docker-compose.dev.yaml up -d` (`FRANKENPHP_WORKER_WATCH=watch`)
  - VPS : `bin/compose-prod up -d` (Traefik, `APP_ENV=prod`, `APP_DEBUG=0`) ; le script ajoute les réglages du serveur
    lus dans **`.env.prod.local`** (non suivi par git : secrets, Brevo, OAuth). Les fichiers suivis (`.env`, `.env.prod`)
    restent identiques au dépôt sur le VPS : jamais de réglage du serveur dedans (#87).
- Un seul `Caddyfile` (worker FrankenPHP + Mercure + Vulcain), paramétré par variables d'environnement.
  Site principal : `X-Frame-Options: SAMEORIGIN`, `nosniff`, `Referrer-Policy` ; corps des requêtes `/api/*` limité à
  1 Mo (413 au-delà). Le Caddyfile est lu au démarrage : après une modification, redémarrer le conteneur
  (ou `frankenphp reload --config /etc/frankenphp/Caddyfile` dans le conteneur).
- Adresses publiques (#118) : `NAVINUM_URL` (site) et `INTERACTIFS_URL` (sous-domaine des interactifs), passées au
  conteneur (Caddyfile + Symfony) ; en prod, fixées dans `docker-compose.prod.yml` avec les règles Traefik. Un
  `CORS_ALLOW_ORIGIN` resté dans un `.env.local` doit inclure le sous-domaine (`interactif\.localhost`).
  Les liens envoyés par e-mail sont construits sur `NAVINUM_URL`, jamais sur l'hôte de la requête.
- Mercure est intégré à FrankenPHP : plus de conteneur `mercure` ; `MERCURE_URL` interne = `http://localhost/.well-known/mercure`.
- `MERCURE_PUBLIC_URL` = `/.well-known/mercure` (relatif, même domaine que le site, identique partout) ; l'API de lancement
  le rend absolu pour les interactifs hébergés ailleurs.
- `MERCURE_JWT_SECRET` : **32 caractères minimum** (sinon la publication échoue : « Key provided is shorter than 256 bits »).
  En prod, le vrai secret va dans `.env.prod.local` du VPS (lu par `bin/compose-prod`), jamais dans le dépôt.
- Worker FrankenPHP : l'application reste en mémoire entre les requêtes → services sans état, pas de données
  propres à une requête dans des propriétés de service.

### Déployer la montée Symfony 8.2 (#168, #46)

Tout `vendor/` change (Symfony 7.4 → 8.2, Doctrine DBAL 4) et deux migrations s'ajoutent. Le dossier du dépôt est
monté sur `/app` (`docker-compose.yaml`) : le `vendor/` construit dans l'image est masqué, il faut donc l'installer
après la mise à jour du code. Ordre (détail des commandes : procédure de déploiement du porteur) :

1. **Sauvegarder la base avant tout** (`pg_dump` au format personnalisé, hors du dossier du dépôt), et noter le
   commit déployé pour un retour arrière.
2. Mettre à jour le code (`main`), puis dans le conteneur de l'application :
   `composer install --no-dev --optimize-autoloader --no-interaction`.
3. `bin/console doctrine:migrations:migrate -n`, puis `bin/console cache:clear` et **`bin/console asset-map:compile`**.
4. **Redémarrer l'application et le worker** (`docker restart navinum_app navinum_worker`) : l'ancien code reste en
   mémoire sinon (worker FrankenPHP et `messenger:consume`).
5. Vérifier : Admin › Santé tout au vert (worker « Actif »), `bin/console debug:scheduler` (purge RGPD planifiée), une
   connexion à l'admin, un interactif lancé depuis « Aperçu ».

Retour arrière : restaurer la sauvegarde, revenir au commit noté, `composer install`, vider le cache, redémarrer.

### Intégration continue (GitHub Actions)

`.github/workflows/ci.yml`, à chaque push sur `main` et chaque pull request (ne fusionner une PR que si tout est vert) :
- **Symfony** (PHP 8.4 + PostgreSQL 16) : `composer install`, lint YAML/Twig/conteneur, migrations depuis une base vide,
  `doctrine:schema:validate`, PHPUnit.
- **Librairie JS et quiz** (Node 22) : `npm ci`, **tests de la librairie** (`npm test`), build, vérification que
  `public/build/navinum-api.js` correspond au build (sinon : `npm run build` puis copier `dist/navinum-api.min.js`),
  syntaxe JSX du quiz, manifestes JSON valides, **aucun appel direct dans les interactifs** (`bin/check-interactifs.sh`,
  qui ignore `public/assets` à la racine, sortie locale d'`asset-map:compile`, mais vérifie les `assets` des
  interactifs, sauf le fichier `vendor-<moteur>-*.js` d'un moteur de jeu connu ; test :
  `tests/Unit/Kit/CheckInteractifsTest.php`), **poids des builds** (`bin/check-poids-interactifs.sh` : moteur, JavaScript
  et build entier, limites dans le kit ; test : `tests/Unit/Kit/CheckPoidsInteractifsTest.php`). Le cache npm couvre
  la librairie et les `package-lock.json` de tous les interactifs.
- Un clone neuf doit suffire : toute variable d'environnement utilisée doit avoir une valeur par défaut dans `.env`.
- Composer est réglé sur la plateforme **PHP 8.4.28** (`config.platform` de `composer.json`, la version de l'image) :
  aucune dépendance exigeant PHP 8.5 n'est installée ni proposée par Dependabot tant que l'image reste en 8.4.

### Suivi

- Les tickets de la feuille de route sont sur GitHub (étiquettes `auth`, `gamification`, `n8n`, `ia`, `quiz`, `infra`,
  `dette-technique`), regroupés en **jalons de sprint** (Sprint 1 quiz gamifié, Sprint 2 comptes visiteurs, Sprint 3 n8n)
  et suivis sur le tableau **GitHub Project « Navinum »** (champs Status et Sprint).
- Modèles : tickets « Bug » (avec la règle « un bug = un nouveau test ») et « Fonctionnalité », modèle de PR avec la
  check-list du projet (`.github/`).
- **Ordre de fusion des PR** : une PR qui en attend une autre porte « Dépend de #X » dans sa description et cible la
  branche de #X (diff limité à ses propres changements). Le workflow `.github/workflows/etiquettes-pr.yml`
  (`bin/etiqueter-prs.sh`) recalcule à chaque ouverture, modification ou fusion de PR les labels **`prête`** (vert :
  rien à fusionner avant) et **`bloquée`** (gris : #X encore ouverte) ; filtrer la liste des PR sur `prête` donne ce qui
  peut être fusionné maintenant. **`à rebaser`** (orange) : la PR est en conflit avec sa branche cible (souvent après
  la fusion d'une autre PR) ; un commentaire le signale, le label disparaît une fois le conflit réglé. Le workflow ne
  rebase ni ne pousse jamais rien : le rebase se fait à la main, tests et builds refaits (une CI rouge sans conflit,
  par exemple un build d'interactif périmé, se voit à la croix rouge de la PR). **`sensible`** (rouge, posé à la
  main) : à fusionner et déployer seule. Relance à la
  main : onglet Actions, « Étiquettes des PR », ou `bin/etiqueter-prs.sh --essai` en local pour voir les décisions.
- `main` est protégée : fusion uniquement par PR, jobs de CI « Symfony » et « Librairie JS et quiz » obligatoires,
  conversations résolues, pas de force-push.
- Dependabot ouvre chaque semaine des PR de mise à jour (Composer, npm de la librairie ; mensuel pour Actions et Docker),
  testées par la CI ; alertes et correctifs de sécurité activés. La protection contre les secrets bloque tout push
  contenant un mot de passe ou une clé détectée.
- ⚠️ Le dépôt est **public** : ne jamais y écrire (code, docs, tickets, messages de commit) d'adresse IP, de port exposé,
  de secret ou de faille de sécurité non corrigée. Ces points se suivent hors du dépôt.
- Claude Code : seul `.claude/settings.json` est versionné (autorisations communes au projet, à relire comme du code :
  aucune adresse, aucun secret, aucune commande destructrice ou de déploiement). Les réglages personnels vont dans
  `.claude/settings.local.json`, ignoré par git, comme les commandes speckit (`.claude/commands/`, liées à `/.specify`).

## Troubleshooting

### Build navinum-api échoue

```bash
cd assets/lib/navinum-api
rm -rf node_modules package-lock.json
npm install
npm run build
```

### Quiz ne se connecte pas

1. Vérifier que FrankenPHP tourne: `pgrep -f frankenphp`
2. Vérifier la console navigateur: erreurs réseau ?
3. Tester l'API directement:
```bash
JETON=$(curl -s -X POST http://localhost:8002/api/visiteur/invite -H "Content-Type: application/json" \
  -d '{"pseudo":"Test"}' | jq -r .token)
curl -X POST http://localhost:8002/api/session/create \
  -H "Content-Type: application/json" -H "Authorization: Bearer $JETON" \
  -d '{"playerName":"Test"}'
```
