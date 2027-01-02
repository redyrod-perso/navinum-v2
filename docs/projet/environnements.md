# Environnements, CI et suivi

> Stack identique local/VPS, CI GitHub Actions, suivi des tickets, URLs, dépannage. Index et règles communes : `CLAUDE.md`. À tenir à jour avec le code.

## URLs utiles

- **Quiz** (sous-domaine des interactifs, `*.localhost` = la machine, sans réglage) : http://interactif.localhost:8002/interactifs/01a1ff1a-e2c7-7a84-a105-14bce90f8e06/index.html
- **Admin:** http://localhost:8002/admin (compte créé avec `bin/console app:user:create`)
- **API Platform:** http://localhost:8002/api (si configuré)
- Mode HTTPS et HTTP/2, facultatif : https://localhost:8443 (voir « HTTPS et HTTP/2 en local »)

## Environnements : même stack en local et sur le VPS

**Règle : ce qui démarre en local doit démarrer sur le VPS, et inversement.**

- Même Docker : **docker-ce officiel** (paquet apt) en local et sur le VPS. Pas le snap (AppArmor l'empêche d'arrêter
  ses conteneurs et casse le réseau entre conteneurs).
- Même `docker-compose.yaml` ; seules différences dans les overrides :
  - local : `docker compose -f docker-compose.yaml -f docker-compose.dev.yaml up -d` (`FRANKENPHP_WORKER_WATCH=watch`) ;
    avec `-f docker-compose.https.yaml` en plus : HTTPS et HTTP/2, facultatif (voir « HTTPS et HTTP/2 en local »)
  - VPS : `bin/compose-prod up -d` (Traefik, `APP_ENV=prod`, `APP_DEBUG=0`) ; le script ajoute les réglages du serveur
    lus dans **`.env.prod.local`** (non suivi par git : secrets, Brevo, OAuth, Cloudflare Workers AI de l'avatar par
    photo : `CLOUDFLARE_AI_COMPTE`, `CLOUDFLARE_AI_JETON`, #405). Les fichiers suivis (`.env`, `.env.prod`)
    restent identiques au dépôt sur le VPS : jamais de réglage du serveur dedans (#87).
- **Réglages du serveur (#419)** : aucun domaine ni nom de serveur dans le dépôt public (`.env.prod` n'a que des
  valeurs neutres en `navinum.example`). Chaque serveur met dans son `.env.prod.local`, **obligatoirement** :

  | Variable | Exemple | Sert à |
  |---|---|---|
  | `NAVINUM_DOMAINE` | `navinum.example` | règle Traefik du site ; Compose en dérive `NAVINUM_URL` et `DEFAULT_URI` |
  | `INTERACTIFS_DOMAINE` | `interactif.navinum.example` | règle Traefik du sous-domaine des interactifs ; Compose en dérive `INTERACTIFS_URL` |
  | `CORS_ALLOW_ORIGIN` | `'^https://(interactif\.)?navinum\.example$'` | origines admises par l'API (points échappés) |

  Sans les deux domaines, `bin/compose-prod` refuse de démarrer (`${NAVINUM_DOMAINE:?}` dans
  `docker-compose.prod.yml`) ; `bin/deployer` contrôle les trois avant de toucher à quoi que ce soit (absents ou
  laissés à l'exemple : arrêt aux contrôles préalables). Un serveur d'essai avec sa propre surcharge Compose
  (`NAVINUM_COMPOSE`) les règle de même. Garde-fou : `bin/check-domaines.sh` (CI et `bin/verifier-pr.sh`) échoue si un
  domaine qui n'est ni réservé aux exemples (`.test`, `.example`, `.invalid`, `.localhost`, `.local`, `example.com`,
  `exemple.*`) ni un service public de `bin/domaines-publics.txt` apparaît dans un fichier suivi : adresses
  (`schéma://hôte`) partout, noms nus dans `.env*` et `docker-compose*`. Une doc ou un ticket écrit « le domaine de la
  prod », `<domaine>` ou `<serveur>`. L'historique git garde les anciennes valeurs (pas de réécriture : force-push
  interdit).
- Un seul `Caddyfile` (worker FrankenPHP + Mercure + Vulcain), paramétré par variables d'environnement.
  Site principal : `X-Frame-Options: SAMEORIGIN` (sauf `/profil/jeu`, encadrable par le sous-domaine des interactifs
  seulement, #542, voir `portail.md`), `nosniff`, `Referrer-Policy` ; corps des requêtes `/api/*` limité à
  1 Mo (413 au-delà). **Compression** (`encode zstd br gzip`) : la liste des types que Caddy compresse par défaut,
  recopiée dans un bloc `match` (Caddy v2.11.9, celle de l'image FrankenPHP 1.14.3), plus `model/gltf-binary` et
  `model/gltf+json` (modèles 3D des interactifs, #385) ; une ligne `header Content-Type` par type (sur une seule ligne,
  plus rien n'est compressé). À revoir si une montée de version de Caddy change sa liste. Images et sons, déjà
  compressés, n'y sont pas ; une réponse de moins de 512 octets n'est jamais compressée. Le type des `.glb` vient de
  `/etc/mime.types` de l'image. Vérifier : `curl -sI -H 'Accept-Encoding: zstd, br, gzip' <adresse d'un .glb>`
  → `Content-Encoding`. Le Caddyfile est lu au démarrage : après une modification, redémarrer le conteneur
  (ou `frankenphp reload --config /etc/frankenphp/Caddyfile` dans le conteneur).
- **Cache HTTP** (#451), réglé dans le Caddyfile, identique en local et en prod :
  - fichiers à empreinte (nom changé à chaque modification) : `Cache-Control: public, max-age=31536000, immutable`.
    Build Vite des interactifs (`/interactifs/<id>/assets/<nom>-<8 caractères>.<ext>`, sous-domaine) et fichiers
    compilés par AssetMapper (`/assets/<chemin>-<7 caractères>.<ext>`, après `asset-map:compile` ; en dev, Symfony
    sert `/assets` avec son propre en-tête) ;
  - fichiers sans empreinte (`index.html` et `navinum.json` des interactifs, `/build/navinum-api.js`, `/theme`,
    `/exemples`, `/docs`, manifestes de `/assets`, `/config.js`) : `no-cache`, le navigateur revalide par ETag (304)
    et voit un déploiement tout de suite. Ces valeurs par défaut sont écrites `?Cache-Control` (posées seulement si
    rien d'autre ne l'a fait) : Caddy applique la directive `header` sans condition après celles qui en ont une,
    elle écraserait sinon la règle d'empreinte ;
  - médias (`/medias`, nom unique jamais réécrit) : cache d'un an ; type MIME selon l'extension (`/etc/mime.types`
    de l'image : `.webp`, `.mp3`, `.ogg`, `.webm`, `.mp4`, `.glb`… vérifiés).
  - **Vérification** : `bin/check-entetes-http.sh [site] [interactifs]` (par défaut l'environnement local) contrôle
    chaque catégorie (cache, ETag et 304, type, compression zstd, br et gzip ou aucune pour un fichier déjà
    compressé), à partir des fichiers de `public/`. La CI (job Symfony) le lance sur l'image FrankenPHP de
    production (tirée du `Dockerfile`) avec le vrai Caddyfile et un worker PHP minimal, après `asset-map:compile`
    et la création de médias d'essai.
- Adresses publiques (#118) : `NAVINUM_URL` (site) et `INTERACTIFS_URL` (sous-domaine des interactifs), passées au
  conteneur (Caddyfile + Symfony) ; en prod, dérivées de `NAVINUM_DOMAINE` et `INTERACTIFS_DOMAINE` de `.env.prod.local`
  par `docker-compose.prod.yml`, comme les règles Traefik (#419). Un
  `CORS_ALLOW_ORIGIN` resté dans un `.env.local` doit inclure le sous-domaine (`interactif\.localhost`).
  Les liens envoyés par e-mail sont construits sur `NAVINUM_URL`, jamais sur l'hôte de la requête.
- **Ressources lourdes des interactifs (#485)** : `RESSOURCES_URL`, adresse **absolue** de base des fichiers publiés
  par `bin/publier-ressources` (modèles 3D, relief…), hors Git, sous `<RESSOURCES_URL>/<id de l'interactif>/<fichier
  à empreinte>`. Par défaut (`.env`) `http://interactif.localhost:8002/ressources` : Navinum sert `public/ressources/`
  (ignoré par Git) sur le sous-domaine des interactifs seulement (le site principal répond 404), cache d'un an
  `immutable`, `Access-Control-Allow-Origin` limité à `INTERACTIFS_URL`. Le Caddyfile ajoute `RESSOURCES_URL` à la CSP
  du sous-domaine (`connect-src`, `img-src`, `media-src`) et à `/config.js` (mode autonome de la librairie).
  - **Production** : `docker-compose.prod.yml` la dérive d'`INTERACTIFS_DOMAINE` (`https://<domaine>/ressources`) ;
    pour un autre hôte (stockage objet, serveur local d'un musée), `RESSOURCES_URL_PROD` dans `.env.prod.local`.
    Servi par Navinum, `public/ressources/` du serveur n'est pas dans Git : à recopier par `bin/publier-ressources
    <jeu> --cible <dossier>` lors d'un déploiement qui change une ressource (le manifeste importé l'exige). Le script
    refuse de publier si un fichier du manifeste manque sur le poste (#568, voir `docs/projet/kit-developpeur.md`).
  - **Versions compressées d'avance (#622)** : `bin/publier-ressources` écrit, à côté de chaque modèle, relief ou JSON,
    `<fichier>.br` et `<fichier>.zst`, que Caddy envoie tels quels (`file_server` avec `precompressed br zstd`, sous
    `/ressources` seulement) avec le type, le cache et le CORS du fichier. Le plus gros quartier de Marseille passe de
    11,7 Mo à 2,5 Mo, contre plus de 3 Mo compressé à la volée, et le serveur ne recalcule plus rien. Elles sont
    facultatives : un fichier sans version compressée est compressé à la volée comme avant (rien à faire sur un clone
    neuf). Pas de `.gz` : tous les navigateurs actuels prennent `br`, les autres clients gardent le gzip à la volée.
    - **Ressources déjà en place** : `bin/publier-ressources --compresser [<dossier>]` (par défaut `public/ressources`)
      prépare celles que déclarent les manifestes de `public/interactifs/`, ne refait pas ce qui est à jour et retire les
      versions dont le fichier a disparu ; `--tout` : aussi les anciennes ressources gardées pour un retour arrière.
      Environ 1 min de calcul sur 4 cœurs pour les 80 Mo de WorldTrip. À lancer après chaque copie de ressources faite
      autrement que par ce script, et après en avoir supprimé.
    - **Serveur sans Node.js** (22.15 ou plus récent ; sans lui, pas de `.zst`) : rien à y installer. Lancer la commande
      sur le poste qui publie, puis copier les `.br` et `.zst` avec les ressources, dans le même dossier. Le serveur les
      prend aussitôt, sans redémarrage (sauf la première fois, pour le nouveau `Caddyfile`).
  - **Stockage objet R2 (API S3)** : `bin/publier-ressources <jeu> --cible r2` envoie par l'outil `aws` (`aws s3 cp`,
    `Cache-Control: public, max-age=31536000, immutable`, type MIME selon l'extension). Réglages dans
    l'environnement du poste qui publie, jamais dans le dépôt : `R2_ENDPOINT`, `R2_BUCKET`, `AWS_ACCESS_KEY_ID`,
    `AWS_SECRET_ACCESS_KEY` (jeton R2 limité à l'écriture dans ce bucket). Le bucket doit être lisible publiquement
    (domaine public ou personnalisé, celui de `RESSOURCES_URL_PROD`) et porter une **règle CORS en lecture seule**
    pour l'origine des interactifs, posée une fois :
    `aws s3api put-bucket-cors --endpoint-url "$R2_ENDPOINT" --bucket "$R2_BUCKET" --cors-configuration
    '{"CORSRules":[{"AllowedOrigins":["https://<domaine des interactifs>"],"AllowedMethods":["GET","HEAD"],"AllowedHeaders":["*"],"MaxAgeSeconds":86400}]}'`.
  - **Contrôles** : `app:interactif:import … --strict` (échec si une ressource déclarée est absente, de mauvaise taille
    ou sans CORS ; disque si servie par Navinum, sinon requête `HEAD` avec l'`Origin` des interactifs) et page Santé
    (« Ressources lourdes des interactifs »). `bin/check-entetes-http.sh` vérifie cache et CORS de `/ressources`, et les
    versions compressées d'avance.
- Mercure est intégré à FrankenPHP : plus de conteneur `mercure` ; `MERCURE_URL` interne = `http://localhost/.well-known/mercure`
  pour l'application. **Le worker a la sienne** (#609) : le hub n'est pas dans son conteneur, il le joint par le réseau
  Docker (`MERCURE_URL_WORKER`, défaut `http://navinum_app/.well-known/mercure` dans `.env` et `docker-compose.yaml`).
  C'est un réglage du conteneur : le changer demande de le recréer (`up -d worker`), un `docker restart` ne suffit
  pas. Admin › Santé, « Temps réel vu du worker », dit si le worker joint le hub.
- `MERCURE_PUBLIC_URL` = `/.well-known/mercure` (relatif, même domaine que le site, identique partout) ; l'API de lancement
  le rend absolu pour les interactifs hébergés ailleurs.
- `MERCURE_JWT_SECRET` : **32 caractères minimum** (sinon la publication échoue : « Key provided is shorter than 256 bits »).
  En prod, le vrai secret va dans `.env.prod.local` du VPS (lu par `bin/compose-prod`), jamais dans le dépôt.
- **Réglages de production contrôlés (#474)** : en `prod`, `APP_SECRET`, `MERCURE_JWT_SECRET` et `BADGE_CLE` doivent être non vides,
  d'au moins 32 caractères et différents des valeurs d'exemple de `.env` et `.env.prod` (`App\Sante\ReglagesProduction`).
  Contrôle dans Admin › Santé (« Réglages de production ») et par `bin/console app:sante:reglages` (code 1 en cas de
  problème, aucune valeur affichée), lancée par `bin/deployer`. Générer un secret : `openssl rand -hex 32`.
- `BADGE_CLE` (#5) : clé de l'empreinte des numéros de badges. À poser dans `.env.prod.local` **avant** la migration
  `Version20261224220000`, qui convertit les badges déjà enregistrés (elle
  s'arrête en `prod` s'il y en a et que la clé est celle de l'exemple). La changer ensuite rend tous les badges inconnus : il
  faut ressaisir leur numéro.
- **Hôtes acceptés (#474)** : `framework.trusted_hosts` lit `TRUSTED_HOSTS` (noms d'hôte simples séparés par des
  virgules, sans expression régulière : `localhost,127.0.0.1,app,navinum-v2` dans `.env`) et y ajoute d'office les
  hôtes de `NAVINUM_URL`, `INTERACTIFS_URL` et `DEFAULT_URI` (`App\Sante\HotesDeConfiance`). Tout autre hôte, y compris
  dans `X-Forwarded-Host`, reçoit une 400. `localhost` sert au contrôle de santé du conteneur, `app` aux appels
  internes (n8n) ; un serveur n'a rien à déclarer pour son propre domaine. Un hôte en plus (autre nom du site) se
  met dans `TRUSTED_HOSTS` de `.env.prod.local`.
- Worker FrankenPHP : l'application reste en mémoire entre les requêtes → services sans état, pas de données
  propres à une requête dans des propriétés de service.

### HTTPS et HTTP/2 en local (facultatif, #651)

Par défaut, le site local est en `http`, donc en HTTP/1.1 : le navigateur n'ouvre que **6 connexions à la fois** vers une
même adresse, tous onglets confondus, et chaque jeu ouvert en garde plusieurs pour le temps réel. Dès le deuxième onglet
de jeu, les appels peuvent attendre sans fin. La production est en HTTP/2 et n'a pas cette limite. Le mode HTTPS local non plus : à prendre pour une
recette à plusieurs onglets, ou pour vérifier un comportement propre au HTTPS (cookies `Secure`, contenu mixte).

```bash
# Passer en HTTPS (recrée navinum_app et navinum_worker ; la base et les médias ne changent pas)
docker compose -f docker-compose.yaml -f docker-compose.dev.yaml -f docker-compose.https.yaml up -d
# Revenir au mode http, celui par défaut : la commande habituelle
docker compose -f docker-compose.yaml -f docker-compose.dev.yaml up -d
```

| | Mode `http` (défaut) | Mode HTTPS |
|---|---|---|
| Site, admin, API | http://localhost:8002 | https://localhost:8443 |
| Interactifs | http://interactif.localhost:8002 | https://interactif.localhost:8443 |

- **Principe** : `docker-compose.https.yaml` lance FrankenPHP avec `Caddyfile-https`, qui importe le `Caddyfile` commun
  sans le changer et ajoute devant lui un bloc HTTPS. Ce bloc transmet en `http` au port 80 du même conteneur, avec
  `X-Forwarded-Proto`, comme Traefik en production. Un Traefik local demanderait un conteneur de plus et des certificats
  à fabriquer soi-même. Le fichier règle aussi `NAVINUM_URL`, `INTERACTIFS_URL`, `RESSOURCES_URL` et `DEFAULT_URI` : CORS,
  CSP, Mercure, cookies et liens des e-mails en découlent. Garde-fou : `tests/Unit/Kit/ComposeHttpsTest.php`.
- **Anciennes adresses** : dans ce mode, le port 8002 renvoie (307) vers l'adresse HTTPS.
- **HTTP/3** n'est pas proposé en local.

**Accepter le certificat, une fois par navigateur.** Au premier démarrage, Caddy crée une autorité de certification propre
au poste, dans le volume `caddy_data` ; elle est gardée d'un démarrage et d'un mode à l'autre. Copier son certificat
public hors du dépôt :

```bash
docker compose cp app:/data/caddy/pki/authorities/local/root.crt ~/navinum-local.crt
```

- **Chrome (Linux)** : avec `certutil` (paquet `libnss3-tools`), puis relancer Chrome :
  ```bash
  mkdir -p ~/.pki/nssdb
  [ -f ~/.pki/nssdb/cert9.db ] || certutil -d sql:$HOME/.pki/nssdb -N --empty-password
  certutil -d sql:$HOME/.pki/nssdb -A -t "C,," -n "Navinum local" -i ~/navinum-local.crt
  ```
- **Firefox (Linux)** : Paramètres › Vie privée et sécurité › Certificats › Afficher les certificats › Autorités ›
  Importer, choisir `navinum-local.crt`, cocher « Confirmer cette AC pour identifier des sites web ».
- Accepter seulement l'avertissement du navigateur ne suffit pas : l'exception vaut pour une adresse, et les appels des
  interactifs vers le site resteraient bloqués.
- **Retirer la confiance** : `certutil -d sql:$HOME/.pki/nssdb -D -n "Navinum local"`, ou « Supprimer » dans Firefox. Si
  le volume `caddy_data` est supprimé, l'autorité change : retirer l'ancienne, puis refaire l'import.
- La **clé privée** de l'autorité reste dans le volume `caddy_data`. Ne jamais la copier ni la partager : qui l'a peut
  se faire passer pour n'importe quel site auprès des navigateurs qui font confiance à cette autorité.

À savoir :
- Le visiteur connecté est gardé par adresse (`http` ou `https`) : on se reconnecte en changeant de mode.
- `npm run dev` d'un interactif (Vite) relaie vers `http://interactif.localhost:8002` : l'utiliser en mode `http`.
- Connexion Google, etc. : déclarer aussi chez le fournisseur l'adresse de retour en `https://localhost:8443`.
- Scripts du dépôt : `CURL_CA_BUNDLE=~/navinum-local.crt bin/check-entetes-http.sh https://localhost:8443
  https://interactif.localhost:8443` ; `NODE_EXTRA_CA_CERTS=~/navinum-local.crt NAVINUM_URL=https://… bin/parties-test`
  (certificat déjà accepté dans Chrome).

### Déployer : `bin/deployer` (#371)

Sur le serveur, depuis le checkout de production : `cd <checkout> && bin/deployer`. Le script remplace la liste
d'étapes à la main (où `asset-map:compile`, ou `composer install` quand seul `importmap.php` changeait, ont déjà été
oubliés). Il s'arrête à la première erreur en disant à quelle étape ; sa sortie va aussi dans `deploiement.log` du
dossier de sauvegarde. Dépôt public : aucune adresse ni secret dans le script ; il lit les adresses publiques dans le
conteneur de l'application et les identifiants de la base dans le sien, et ne dit d'une variable que si elle existe.

| Commande | Effet |
|---|---|
| `bin/deployer --plan` | contrôles et plan seulement (ce qui change, ce qui serait fait ; les 40 derniers commits, puis « … et N autres »), rien n'est modifié |
| `bin/deployer` | déploie `origin/main` |
| `bin/deployer --jeu <nom>` (répétable) | déploie et charge ces jeux de données (`app:jeu charger`) |
| `bin/deployer --retour <dossier>` | revient au commit et aux images d'avant un déploiement |
| `bin/deployer --retour <dossier> --avec-base` | … et restaure la base, après avoir fait taper « oui » |
| `bin/deployer --aide` | aide |

Étapes :
1. **Contrôles préalables** : checkout sur `main`, aucun fichier suivi modifié sur le serveur (les réglages vont dans
   `.env.prod.local`), réglages du serveur présents dans `.env.prod.local` (`NAVINUM_DOMAINE`, `INTERACTIFS_DOMAINE`,
   `CORS_ALLOW_ORIGIN`, #419), `git fetch`, mise à jour en avance rapide, jeux de données demandés connus, CI de `main` verte
   pour le commit à déployer (avec `gh` ; sans `gh`, ou s'il ne peut pas lire la CI, un avertissement). Rien à
   déployer et pas de `--jeu` : le script s'arrête là.
2. **Plan** : commits à déployer ; image à reconstruire (`Dockerfile`) ; conteneurs à recréer (`Caddyfile`,
   `docker-compose*`, `.env`) ; migrations nouvelles ; manifestes d'interactifs ajoutés ou modifiés ; jeux de données
   modifiés (seulement signalés : ils ne sont chargés qu'avec `--jeu`).
3. **Sauvegarde** dans `/root/navinum-backups/<AAAAMMJJ-HHMM>-<commit>` (dossier en 700) : `base.dump`
   (`pg_dump -Fc`, vérifié non vide et lisible par `pg_restore -l`), fichiers `.env*`, `medias.tar.gz`
   (`public/medias`), `commit` (commit en place), `images` (si l'image change), `deploiement.log`.
4. **Mise à jour**, worker arrêté (voir « Worker arrêté pendant la mise à jour » ci-dessous) :
   `git merge --ff-only` du commit planifié (celui qu'on a contrôlé, même si `main` avance pendant le déploiement). Si le `Dockerfile` change, les images de `app` et `worker` sont étiquetées
   `avant-<commit>`, puis `bin/compose-prod build app worker` ; si l'image ou la configuration des conteneurs change,
   `bin/compose-prod up -d app` (le worker est recréé au moment de le relancer). Puis **toujours** :
   `composer install --no-dev --optimize-autoloader`,
   migrations, `asset-map:compile`, `cache:clear` (dans un conteneur ponctuel du service `app`,
   `compose run --rm --no-deps` : ça marche même si l'application ne démarre plus), puis `docker restart` de
   l'application, relance du worker, et attente de l'état `healthy`. Ce conteneur ponctuel reçoit
   `--label traefik.enable=false` : `compose run` recopie les labels du service `app`, et sans cela Traefik
   l'ajouterait au répartiteur du site alors qu'il ne le sert pas (une partie des requêtes recevrait une 502).
5. **Imports** : `app:interactif:import` pour chaque manifeste modifié ; `app:jeu charger` pour chaque `--jeu`.
6. **Vérifications** : application `healthy`, worker en marche, `doctrine:schema:validate`, purge RGPD dans
   `debug:scheduler`, `app:sante:reglages` (secrets propres au serveur, #474), présence (jamais la valeur) de `APP_SECRET`, `MERCURE_JWT_SECRET`, `DATABASE_URL`,
   `MAILER_DSN`, `NAVINUM_URL`, `INTERACTIFS_URL` ; réponses HTTP du site, de `/api/horloge`, de
   `build/navinum-api.js` et de `config.js` sur le sous-domaine des interactifs, d'un interactif sur son sous-domaine
   (200) et sur le site principal (404) ; journal d'accès de l'API sans donnée sensible (`bin/check-journal-api.sh`,
   #545). Puis un **résumé** : commit en place, sauvegarde, ce qui a été fait, ce qui
   reste à vérifier à la main (une partie au navigateur, l'admin : connexion, Santé au vert, worker « Actif »), et la
   commande de retour arrière. Une vérification en échec fait sortir le script en erreur, avec cette commande.

**Worker arrêté pendant la mise à jour** (#632) : entre la mise à jour du code et `cache:clear`, il démarrerait avec le
nouveau code et l'ancien cache compilé (plantage en boucle), ou traiterait une tâche avant les migrations. Le script
l'arrête donc avant de toucher au code et ne le relance qu'après `cache:clear` : même conteneur si sa configuration ne
change pas (`docker start`), sinon recréé (`up -d --no-deps --no-build worker`). La durée d'arrêt s'affiche, aussi dans
le résumé. Pendant ce temps, les tâches planifiées toutes les 15 s sont sautées et les e-mails et webhooks attendent,
sans dommage. Si le script s'arrête en route (erreur, Ctrl-C, connexion coupée) :
- rien n'a encore changé, ou la mise à jour est finie (`cache:clear` passé) : le worker est relancé, et c'est dit ;
- entre les deux, il **reste arrêté** et le script affiche « LE WORKER EST ARRÊTÉ », avec les deux issues : `--retour
  <dossier>`, ou finir la mise à jour à la main puis lancer la commande affichée. Relancer `bin/deployer` ne suffit pas :
  le code est déjà en place, il répondrait « Déjà à jour ».

**Retour arrière** (`--retour <dossier>`) : arbre propre exigé ; worker arrêté comme pour un déploiement (juste
après le retour du code si la configuration à défaire empêche Compose de répondre) ; `git reset --keep` au commit noté dans la
sauvegarde ; si l'image avait changé, les images `avant-<commit>` reprennent leur nom et les conteneurs sont recréés
(`up -d --no-build --force-recreate`) ; puis `composer install`, `asset-map:compile`, `cache:clear`, redémarrage et
vérifications. Les migrations ne sont pas défaites : le script affiche la commande de restauration de la base
(`pg_restore --clean --if-exists`, qui efface ce qui a été écrit depuis) et celle des médias. Avec `--avec-base`, il
demande de taper « oui », arrête de nouveau le worker, restaure la base, puis relance le worker et l'application. Si la
restauration échoue, le worker reste arrêté et le script le dit.

Réglages (variables d'environnement, pour un essai) : `NAVINUM_COMPOSE` (commande Compose, `bin/compose-prod` par
défaut), `NAVINUM_SAUVEGARDES` (`/root/navinum-backups`), `NAVINUM_DISTANT` et `NAVINUM_BRANCHE` (`origin`, `main`),
`NAVINUM_ATTENTE` (attente de l'application, 180 s). Les conteneurs sont trouvés par leur service
(`compose ps -q app`), jamais par un nom en dur ; celui du worker est retenu avant son arrêt (`compose ps -q` ne montre
plus un conteneur arrêté).

Tests : `tests/Unit/Kit/DeployerTest.php` (dépôts git temporaires : plan, image, conteneurs gardés ou recréés,
migrations nouvelles seulement, manifestes, jeux, déjà à jour, fichier modifié sur le serveur, historique divergent,
jeu inconnu, réglages du serveur absents, options, aucune adresse ni hôte dans le script ; avec de fausses commandes
`docker` et Compose qui notent leurs appels : ordre des étapes, arrêt et relance du worker, échec ou interruption en
route, retour arrière) ; `shellcheck bin/deployer` en CI. Le déploiement
complet et le retour arrière ont été essayés sur un environnement local qui imite la production (conteneurs de
production avec une surcharge Compose : autres noms, port et adresses ; `.env.prod.local` d'essai ; dépôt « origin »
local).

### Changer de serveur (#167)

Le nouveau serveur tourne d'abord **en parallèle**, sous des noms de test (`NAVINUM_DOMAINE`, `INTERACTIFS_DOMAINE` et
`CORS_ALLOW_ORIGIN` de son `.env.prod.local`), avec `MAILER_DSN=null://null` : son worker ne doit envoyer aucun e-mail
tant que l'ancien est en service. Le code se déploie avec `bin/deployer`, comme ailleurs.

**Avant**

1. Système à jour (`apt upgrade`, redémarrage si le noyau change), Docker, Traefik seul à publier 80 et 443.
2. Copier `public/ressources/` et `public/medias/` (hors Git), puis la base : `pg_dump -Fc` sur l'ancien, `pg_restore`
   dans une base neuve sur le nouveau, application et worker arrêtés. Comparer le nombre de lignes de chaque table.
3. Secrets recopiés par le porteur dans le `.env.prod.local` du nouveau, **sauf** `POSTGRES_PASSWORD` et `DATABASE_URL`
   (propres à chaque serveur) et `MAILER_DSN` (le jour J). `BADGE_CLE` et `APP_SECRET` doivent être **les mêmes** que sur
   l'ancien : les empreintes des badges en base en dépendent. Contrôle : `bin/console app:sante:reglages`.
4. La veille : TTL des enregistrements DNS du site et du sous-domaine des interactifs à 300 s.

**Le jour J** (site coupé une dizaine de minutes)

1. Les deux serveurs sur le même commit. Ancien serveur : arrêter le worker, puis l'application.
2. Refaire la copie de la base et de la médiathèque (étape 2 ci-dessus), comparer.
3. Nouveau serveur : vrais domaines, CORS et `MAILER_DSN` dans `.env.prod.local`, puis `bin/compose-prod up -d app worker`,
   `cache:clear` et redémarrage des deux conteneurs.
4. DNS : les deux enregistrements vers le nouveau serveur. Quand ils répondent, redémarrer Traefik pour qu'il demande les
   certificats tout de suite.
5. Vérifier : site, admin, connexion Google, une partie à plusieurs sur téléphone, un e-mail, Santé tout au vert.

**Retour arrière** : remettre le DNS et relancer l'ancien serveur (ce qui a été écrit entre-temps sur le nouveau est
perdu). **Ne jamais laisser les deux workers en marche** avec un vrai `MAILER_DSN` : e-mails en double. Garder l'ancien
serveur arrêté quelques jours avant de le rendre.

### Déployer la montée Symfony 8.2 (#168, #46)

Procédure de l'époque, faite à la main ; `bin/deployer` (ci-dessus) enchaîne désormais ces étapes.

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
5. Vérifier : Admin › Santé tout au vert (worker « Actif »), `bin/console debug:scheduler` (purge RGPD, présence du portail, #400, parties abandonnées, #532, et rendez-vous, #501, planifiés), une
   connexion à l'admin, un interactif lancé depuis « Aperçu ».

Retour arrière : restaurer la sauvegarde, revenir au commit noté, `composer install`, vider le cache, redémarrer.

### Intégration continue (GitHub Actions)

`.github/workflows/ci.yml`, à chaque push sur `main` et chaque pull request **vers `main`** (ne fusionner une PR que si
tout est vert), et à la demande (`gh workflow run CI --ref <branche>`, ou onglet Actions) :
- **Symfony** (PHP 8.6 + PostgreSQL 16 ; le nom du job dit encore 8.4, celui qu'exige la protection de `main`) : `composer install`, lint YAML/Twig/conteneur, migrations depuis une base vide,
  `doctrine:schema:validate`, PHPUnit.
- **Librairie JS et quiz** : bilan des deux jobs suivants, rouge dès que l'un n'est pas réussi. C'est ce nom que la
  protection de `main` exige ; le garder si l'on ajoute ou découpe un job (et l'ajouter à ses `needs`).
- **WorldTrip, tests 1/4 à 4/4** (#794) : tests du jeu dans ses vraies villes, répartis par fichier (`--test-shard`). Ses
  terrains sont dans Git ; un terrain absent, même d'une ville nouvelle, fait échouer (`tests/terrains.test.js`).
  Mesuré le 01/01/2027 : 1 à 3 min 25 s par partie (dix minutes au plus) ; la partie « librairie et interactifs » passe de 6 à
  4 min, sans eux. Une partie trop longue : en ajouter une (`matrix.partie` et `--test-shard`), jamais retirer un test.
- **Librairie et interactifs construits** (Node 22) : `npm ci`, **tests de la librairie** (`npm test`), build, vérification que
  `public/build/navinum-api.js` correspond au build (sinon : `npm run build` puis copier `dist/navinum-api.min.js`),
  syntaxe JSX du quiz, manifestes JSON valides, **aucun appel direct dans les interactifs** (`bin/check-interactifs.sh`,
  qui ignore `public/assets` à la racine, sortie locale d'`asset-map:compile`, mais vérifie les `assets` des
  interactifs, sauf le fichier `vendor-<moteur>-*.js` d'un moteur de jeu connu ; test :
  `tests/Unit/Kit/CheckInteractifsTest.php`), **poids des builds** (`bin/check-poids-interactifs.sh` : moteur, JavaScript
  et build entier, limites dans le kit ; test : `tests/Unit/Kit/CheckPoidsInteractifsTest.php`). Le cache npm couvre
  la librairie et les `package-lock.json` de tous les interactifs.
  **Aucun domaine réel dans les fichiers suivis** (`bin/check-domaines.sh`, #419 ; test :
  `tests/Unit/Kit/CheckDomainesTest.php`). Enfin **`shellcheck bin/deployer bin/verifier-pr.sh bin/check-entetes-http.sh bin/check-domaines.sh`**
  (scripts de déploiement, #371, de vérification avant relecture et garde-fou des domaines).
- Un clone neuf doit suffire : toute variable d'environnement utilisée doit avoir une valeur par défaut dans `.env`.
- Composer est réglé sur la plateforme **PHP 8.6.1** (`config.platform` de `composer.json`, la version de l'image) :
  aucune dépendance exigeant une version plus récente n'est installée ni proposée par Dependabot. Changer de version de PHP : `Dockerfile`,
  `config.platform`, puis `composer update --lock`, et `php-version` de `ci.yml`. Les images PHP 8.6 ne fournissent plus `mbstring` : il est installé par le `Dockerfile`.

### Branche de sprint

Pendant un sprint, les tickets ne passent pas chacun par une PR vers `main` : le soir, les tickets relus sont
fusionnés dans une branche **`sprint`** créée pour l'occasion, et la CI complète ne tourne que sur la PR
`sprint → main`. Moins d'attente de CI, et les conflits entre tickets se règlent une seule fois, au moment de la
fusion dans `sprint`.

1. **Ticket** (développeur) : branche créée depuis **`origin/main`**, comme hors sprint (une partie k+1, ou un ticket
   qui a besoin d'un autre pas encore dans `main` : depuis la branche dont il dépend, et le commentaire de fin le dit).
   Tests lancés par le développeur (PHPUnit en code 0, `doctrine:schema:validate`, `npm test` de ce qui est touché),
   puis **`bin/verifier-pr.sh`** (contrôles mécaniques sans IA, base `origin/main` par défaut ou `--base <branche>` :
   arbre propre, IP / secrets / ressources en ligne, couleurs en dur, garde-fous et manifestes des interactifs,
   version de chaque interactif identique dans son manifeste, `package.json` et `package-lock.json` (#569),
   migration manquante, variable d'environnement sans défaut, version / CHANGELOG / bundle / doc générée de la
   librairie, tests, build, version et poids des interactifs touchés) ; son résumé est collé dans le ticket.
   Pour le bundle isolé d'un moteur tiers (`public/interactifs/*/assets/vendor-*`), dont le nom change à chaque build,
   seules les adresses absentes des anciens bundles `vendor-*` du même interactif comptent comme ressources en ligne
   ajoutées ; un nouveau moteur, sans bundle précédent, est signalé en avertissement (#508,
   `tests/Unit/Kit/VerifierPrRessourcesTest.php`).
2. **Le soir, avant la recette** (lead dev) : relecture de chaque branche (`git diff origin/main...origin/<branche>`)
   et du commentaire de passation, sans relancer les tests déjà faits. Puis, s'il y a des branches à fusionner :
   `git fetch && git switch -c sprint origin/main`, pour chaque ticket relu dans l'ordre du sprint
   `git merge --no-ff origin/<branche> -m "Fusion de #<ticket> : <titre>"` (conflits réglés à ce moment-là, tests
   ciblés refaits sur la partie en conflit), `git push -u origin sprint`.
3. **PR `sprint → main`** : un « Closes #N » par ticket fini (ils se ferment à la fusion), CI obligatoire. Si elle est
   rouge alors que chaque ticket était vert, chercher le ticket en cause avec `git bisect` sur les fusions
   (`git log --first-parent --oneline sprint`). Recette sur cette branche, puis fusion par le porteur avec un
   **commit de fusion** (jamais squash : l'historique par ticket sert au bisect), déploiement. GitHub supprime la
   branche `sprint` après la fusion : le soir suivant, elle est recréée depuis `main`.
4. Si la PR de la veille n'est pas encore fusionnée le soir suivant, les nouveaux tickets s'ajoutent à la même
   branche `sprint` (la PR les regroupe). Les tickets de la nuit partent alors d'un `main` sans ceux de la veille :
   d'éventuels conflits se règlent à la fusion dans `sprint`.
5. **Correctif urgent** : PR directe vers `main` comme hors sprint (si `sprint` existe :
   `git merge origin/main` dedans).

La CI peut aussi se lancer à la main sur n'importe quelle branche : `gh workflow run CI --ref <branche>`. Hors sprint,
rien ne change : une PR par ticket vers `main`, CI obligatoire.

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
  Déclencheur `pull_request`, pas `pull_request_target` : GitHub bloque ce dernier par défaut dans les dépôts publics
  depuis le 02/12/2026 (exécutions en `startup_failure` sans journal, #458). Une PR venue d'un fork n'a qu'un jeton en
  lecture : le job est sauté et ses labels ne sont pas recalculés. Avec `pull_request`, GitHub ne lance pas le workflow
  sur une PR déjà en conflit : un conflit apparu sans fusion n'est relevé qu'au prochain événement ou par une relance.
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
- **Speckit** : les specs speckit (`/speckit.*`, écrites dans `specs/`) sont des brouillons de travail, la doc qui
  fait foi est `docs/projet` (#443 : l'ancien dossier `specs/` a été retiré, son contrat de lancement est devenu
  `docs/projet/contrat-lancement.md`). Ce qui reste valable d'une spec rejoint le fichier du domaine dans
  `docs/projet/` avant que la spec soit livrée.

### Parties automatiques à 2 joueurs (#456)

`bin/parties-test [jeu…]` fait jouer chaque jeu par deux vrais navigateurs sans écran (Playwright, Chrome du système),
contre un Navinum d'essai : multijoueur, jouabilité, performances (aussi en 4G simulée et processeur ×4). **À la
demande seulement** (avant une recette multijoueur, après un ticket qui touche le multijoueur ou un jeu), **jamais en
CI**. Détails, lecture du rapport et ajout d'un jeu : `tests/parties/README.md` ; un plan par jeu dans
`tests/parties/plans/`.

- **Serveur d'essai** : conteneur jetable de l'image de l'application sur le worktree (`--user`, base dédiée, jamais
  la base de dev), comme pour les autres essais ; `NAVINUM_URL` donne son adresse (port 8012 par défaut) et
  `NAVINUM_CONTENEUR` son nom, pour charger les jeux de données nécessaires. Une adresse qui n'est ni locale ni de test
  est refusée. Les fichiers du portail doivent être servis (`asset-map:compile` sur un serveur sans débogage) : contrôlé au
  démarrage, avec un message clair (#626).
- **Joueurs** : des invités créés par l'API, remis au jeu comme par le portail (joueur conservé par la librairie sur le
  sous-domaine des interactifs) ; aucun passage par la page de connexion.
- **Lire un échec** : `tests/parties/resultats/rapport-<date>.md` (un tableau par jeu, mesures hors seuil marquées
  ⚠️), puis la trace de la partie (`npx playwright show-trace`). Un échec attendu (ticket ouvert) est marqué
  `test.fail` avec son numéro.
- **Scénarios propres à un jeu** : dans son script (`tests/parties/specs/<jeu>.spec.js`), jamais dans le socle. Ex.
  WorldTrip, ferry-boat à deux (#547) : sur la grande scène de Marseille, A lance le bateau au passeur, B monte par
  la bulle d'invitation en affichage téléphone (390 × 844, toucher émulé, `pointer: coarse`), aussi après avoir fermé
  un panneau ouvert à l'arrivée de l'invitation ; « Passer » du lanceur fait descendre tout le bateau en face. Un
  scénario qui doit amener les joueurs loin du départ peut ouvrir le jeu avec son paramètre de recette (`query` de
  `lancerEtape`, ex. `?debug`) plutôt que de les faire marcher.

### Logs du temps réel (#425)

Les logs de Mercure et du temps réel passent en premier pour comprendre un incident de partie (un joueur qui ne reçoit
pas un départ, une reconnexion qui ne rejoue rien). Trois sources, reliées par la commande de chronologie :

- **Journal `temps_reel`** (application et worker) : `var/log/temps_reel-AAAA-MM-JJ.log`, une ligne JSON par
  publication Mercure (type, code de la partie, émetteur, taille, durée, id rendu par le hub, réussite), par jeton
  d'abonnement délivré et par lecture de la présence, avec la route et l'identifiant de connexion du navigateur. Ni
  e-mail, ni IP, ni jeton. Le dossier de l'application étant monté depuis l'hôte, le fichier est sur son disque, dans
  `var/log/` du dépôt déployé. **Signaux des joueurs** (positions…, #609, `App\Partie\JournalSignaux`) : pas une ligne
  chacun, mais un **bilan par joueur et par minute** (`signaux` : `de`, `a`, `acceptes`, `types`, et s'il y en a `refus`,
  `echecs`, `lentes`), écrit au signal suivant la minute, au départ du joueur ou à la fin de la partie. Le premier refus
  pour débit de la minute (`signal.refuse`) et la première publication en échec ou de plus d'une seconde (`publication`)
  sont écrits tout de suite. Un joueur disparu sans prévenir peut manquer son dernier bilan : ses appels sont dans le
  journal d'accès de l'API.
- **Logs du hub** : sortie de FrankenPHP (`docker logs navinum_app`), lignes `http.handlers.mercure` « New
  subscriber » / « Subscriber disconnected » (identifiant d'abonné, topics, `last_event_id` demandé). Heures en UTC.
- **Journal des navigateurs** (librairie 0.57.0) : envoyé par lots par chaque appareil pendant une partie, écrit dans
  le même canal (`navigateur.connexion.ouverte`, `navigateur.evenement.recu`, `navigateur.page.cachee`, repères du jeu
  comme `navigateur.manche.depart`…), avec le pseudo du joueur et l'heure de l'événement (horloge commune).

Lecture, à l'heure de Paris, pour une partie désignée par son **code** (celui des joueurs ; un groupe qui rejoue garde
son code : toutes ses parties sont reprises), la clé de son topic ou un début de clé (8 caractères) :

```bash
bin/console app:temps-reel:chronologie ABC123                                  # journal temps_reel seul
docker logs navinum_app --since 3h 2>&1 | docker exec -i navinum_app php bin/console app:temps-reel:chronologie ABC123 --hub=-
bin/console app:temps-reel:chronologie ABC123 --journal=var/log/temps_reel-2026-12-11.log --hub=hub.log
bin/console app:temps-reel:chronologie ABC123 --sans-signaux                    # sans les bilans des signaux
```

Le tableau donne heure, source (`serveur`, `hub`, `navigateur`), connexion, joueur et événement : publications avec
leur id (12 derniers caractères, à rapprocher du `Last-Event-ID` des abonnés du hub), connexions et déconnexions des
abonnés, et ce qu'a vécu chaque appareil (reçu ou relu, page cachée, reconnexion avec ou sans `Last-Event-ID`). Un
abonné du hub est relié à une connexion par le topic marqueur `/navinum/connexions/<id>` que la librairie ajoute à
ses abonnements ; la même connexion est dans l'en-tête `X-Navinum-Connexion` des appels à l'API.

La commande et la page Admin › Santé lisent les journaux ligne par ligne, **en deux passages** (#768) : les clés de la
partie, puis ses événements. Seuls ces derniers restent en mémoire : la taille des journaux gardés ne compte pas
(40 Mo lus sous les 128 Mo habituels). `Chronologie::assembler()` attend donc un journal relisible (un tableau ou
`Chronologie::lignes()`), pas un générateur.

**Conservation** : rotation quotidienne, **7 jours** en prod, 5 en dev (`max_files` du handler `temps_reel` dans
`config/packages/monolog.yaml`), les fichiers plus anciens sont supprimés par Monolog. Une ligne pèse environ 500
octets : quelques centaines de Ko par jour pour des parties de quiz ; les signaux d'une partie en temps réel ajoutent une
ligne par minute et par joueur (#609 ; environ 7 Mo par heure et par joueur auparavant). Les logs du hub suivent la rotation de Docker
(réglage du démon).

### Journal d'accès de l'API (#545)

Pour savoir si une requête de l'API est arrivée et ce que le serveur a répondu (bug vu seulement en production, comme
#535), FrankenPHP écrit **une ligne JSON par requête `/api`** dans `var/log/acces-api.log` du dépôt déployé (dossier
monté depuis l'hôte ; réglé dans le `Caddyfile`, en local comme en prod). Rien pour le reste du site : pages du portail
et de l'admin, fichiers statiques (`/build`, `/theme`, `/assets`, `/medias`), hub Mercure, sous-domaine des interactifs.

```json
{"level":"info","ts":1797901914.24,"logger":"http.log.access.journalApi","msg":"handled request","request":{"proto":"HTTP/1.1","method":"POST","host":"…","uri":"/api/session/code/…/join"},"bytes_read":33,"duration":0.0039,"size":72,"status":401,"connexion":"…"}
```

Champs : `ts` (horodatage Unix, UTC), méthode, hôte, chemin, `status`, `duration` (secondes), `bytes_read` et `size`
(tailles du corps reçu et envoyé). `level` vaut `error` pour une réponse 5xx. `connexion` (#565) : valeur de
l'en-tête `X-Navinum-Connexion`, identifiant technique aléatoire de la connexion temps réel, sans donnée personnelle ;
c'est celui du journal `temps_reel` et de la chronologie, il relie donc un appel à ce qu'a vécu l'appareil. L'en-tête
venant du client, il n'est écrit que s'il a la forme attendue (`[A-Za-z0-9_-]{6,40}`, comme dans `JournalTempsReel`) :
absent, trop long ou avec un autre caractère (espace, guillemet, retour à la ligne), la ligne n'a pas de champ
`connexion`. Une ligne du journal ne peut donc être ni gonflée ni falsifiée par cet en-tête.

**Aucune donnée personnelle ni secret** : tous les autres en-têtes de la requête (`Authorization`, `Cookie`,
`X-Forwarded-For`…) et ceux de la réponse (`Set-Cookie`) sont supprimés, de même que l'adresse IP, le port,
l'utilisateur et le TLS ; les corps ne sont jamais journalisés. Dans le chemin, les paramètres (`?…`) sont retirés,
et deux valeurs sont remplacées par `…` : le jeton de lancement (`/api/launch/…`, toute suite de 32 caractères
hexadécimaux ou plus) et le code d'un groupe privé (`/api/session/code/…/join`). Restent les identifiants
techniques du chemin (groupe `sessionId`, interactif, invitation), utiles pour suivre une partie. Une nouvelle route
qui mettrait un secret ou une donnée personnelle dans son chemin doit être masquée dans le filtre du `Caddyfile`
(`request>uri multi_regexp`) et dans `bin/check-journal-api.sh`.

**Conservation** : rotation à 10 Mo, 5 anciens fichiers gardés **7 jours** au plus (comme `temps_reel`), soit 60 Mo
au plus ; une ligne pèse environ 300 octets.

Lecture :

```bash
docker exec navinum_app tail -n 200 /app/var/log/acces-api.log                          # dernières requêtes
docker exec navinum_app grep -F '"uri":"/api/session/' /app/var/log/acces-api.log | tail  # un chemin
docker exec navinum_app grep -F '"level":"error"' /app/var/log/acces-api.log | tail       # réponses 5xx
docker exec navinum_app grep -F '"connexion":"<id>"' /app/var/log/acces-api.log           # les appels d'une connexion
```

Le fichier est en 0640 (propriétaire de FrankenPHP : root en prod) : sur l'hôte, `sudo tail var/log/acces-api.log`.
Pour une partie, prendre la connexion d'un joueur dans `app:temps-reel:chronologie` (ci-dessus) et chercher ses appels.

**Contrôle** : `bin/check-journal-api.sh [site] [--conteneur <nom> | --fichier <chemin>]` (par défaut le local)
envoie une requête `/api` munie d'`Authorization`, de `Cookie`, de `X-Navinum-Connexion` et de paramètres, deux autres
avec un `X-Navinum-Connexion` anormal (trop long, guillemets et espaces), un `POST` avec corps sur le code d'un groupe
privé, un jeton de lancement et un fichier statique. Il vérifie que les requêtes `/api` sont journalisées (code et
jeton masqués), que `connexion` est là pour la première et absent pour les valeurs anormales, et qu'aucun autre
en-tête, IP, paramètre, corps, jeton, code ni fichier statique n'est dans les lignes de l'essai. `bin/deployer`
le lance à chaque déploiement (étape Vérifications).

### Incidents des interactifs (#546)

Les erreurs vues chez les joueurs (appel à l'API refusé ou impossible, écriture de l'état partagé, hub injoignable ou
refusé, incident signalé par un jeu) sont envoyées par la librairie (`api.incidents`) et écrites dans le **journal
`incidents`** : `var/log/incidents-AAAA-MM-JJ.log` (dossier de l'application, sur le disque de l'hôte), une ligne
JSON `incident` par incident groupé : `module` (`api`, `temps-reel` ou celui du jeu), `code`, `nombre`, `premiere` /
`derniere` (UTC), `statut`, `route` et `methode` de l'appel en cause, `detail` (message court masqué), `interactif`,
`versionInteractif`, `versionLibrairie`, `appareil` (type, système, navigateur), `visiteur` (empreinte, pas
l'identifiant) et `connexion` (le même identifiant que dans le journal `temps_reel`). Une ligne `incidents.perdus`
compte ce que le navigateur n'a pas pu garder et les incidents mal formés. Ni IP, ni jeton, ni pseudo. **À lire dans
l'admin** : Santé › « Incidents des interactifs » (#564, `docs/projet/admin.md`) ; en ligne de commande :

```bash
f=var/log/incidents-$(date +%F).log
jq -c '.context | {derniere, module, code, nombre, route, statut, interactif, appareil}' "$f" | tail -50
jq -r '.context | [.interactif, .module, .code, .route] | @tsv' "$f" | sort | uniq -c | sort -rn | head  # les plus fréquents
jq -c 'select(.context.connexion == "<id de connexion>") | .context' "$f"   # un appareil, à rapprocher de la chronologie
```

Pendant une partie, chaque incident de l'API ou du jeu est aussi une ligne `navigateur.incident` du journal
`temps_reel` : `app:temps-reel:chronologie <code>` le montre à sa place dans la partie. **Conservation** : rotation
quotidienne, **14 jours** en prod, 5 en dev (handler `incidents` de `config/packages/monolog.yaml`) ; une ligne pèse
environ 600 octets et la librairie borne les envois (un toutes les 30 s par appareil au plus, 40 par page).

## Troubleshooting

### Build navinum-api échoue

```bash
cd assets/lib/navinum-api
rm -rf node_modules package-lock.json
npm install
npm run build
```

### Schéma de base ou cache incohérent (local)

```bash
bin/console doctrine:schema:validate              # écart entre entités et base
bin/console doctrine:schema:update --dump-sql     # SQL de l'écart (lecture seule : corriger par une migration)
bin/console doctrine:migrations:migrate prev -n   # défaire la dernière migration
rm -rf var/cache/* && bin/console cache:warmup    # cache abîmé (le worker FrankenPHP est à redémarrer ensuite)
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

### Local : un jeu reste bloqué ou vide avec plusieurs onglets de jeux ouverts

Le site local est en HTTP/1.1 : le navigateur n'ouvre que 6 connexions à la fois vers `localhost:8002`, tous onglets confondus, et chaque
onglet de jeu en garde plusieurs pour le temps réel. Deux onglets de jeux peuvent suffire : les appels attendent sans fin. Fermer les
autres onglets, ou utiliser un autre navigateur (ou une fenêtre privée) par joueur. En production (HTTP/2), cette limite n'existe pas.
