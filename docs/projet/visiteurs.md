# Visiteurs, authentification et sécurité de l'API

> Invités, sessions, comptes, e-mails, OAuth, borne partagée, pare-feu api, feuille de route auth. Index et règles communes : `CLAUDE.md`. À tenir à jour avec le code.

### Visiteurs et identification (prototype)

- `POST /api/visiteur/invite` `{pseudo}` → visiteur invité + **jeton visiteur** `nvv2.<données>.<signature>` (HMAC
  avec `APP_SECRET`, sans stockage) + **secret d'appareil** `nva1.…` (empreinte en base : `VisiteurAppareil`).
  `GET /api/visiteur/moi` (Bearer) → profil.
- **Sessions (#6)** : jeton valable **30 min d'inactivité**, **12 h au plus** ; `POST /api/visiteur/renouveler` (Bearer)
  le prolonge ; `POST /api/visiteur/reprendre` `{pseudo, appareil}` rend le **même profil** sur le même appareil
  (ou `{pseudo, ancienJeton}` pour échanger un ancien `nvv1`) ; `POST /api/visiteur/deconnexion` révoque l'appareil ;
  admin › Visiteurs › « Déconnecter partout » révoque tous ses appareils. Changement de `APP_SECRET` : mettre l'ancien
  dans `VISITEUR_SECRET_PRECEDENT` (facultative) au moins 30 min.
- **Comptes en ligne (#4)** : `POST /api/visiteur/inscription` `{email, motDePasse, pseudo?, newsletter?}` (Bearer d'un
  invité facultatif : il **devient** le compte, mêmes XP ; `fermerAutresSessions: true` révoque ses autres appareils, pour un invité
  venu d'un jeu, #677) et `POST /api/visiteur/connexion` `{email, motDePasse}` → même
  jeton visiteur. Service `CompteVisiteur` : adresse unique en minuscules (`uniq_visiteur_email`), mot de passe haché
  (hasher `visiteur`, champ `password_son`), newsletter seulement sur consentement explicite, `emailVerifieAt`
  (renseignée par le lien de vérification envoyé par e-mail, #71). Refus : `IDENTIFIANTS_INVALIDES` (message identique compte existant
  ou non), `EMAIL_DEJA_UTILISE`, `TROP_DE_TENTATIVES` (rate limiter `connexion_visiteur` 10 échecs / 15 min par IP +
  adresse ; `inscription_visiteur` 20 / h par IP ; `invite_visiteur` 300 invités / h par IP, large car un musée partage
  souvent une adresse). Connexion à l'admin : `login_throttling`, 5 échecs / 15 min. Admin › Visiteurs : champ « Nouveau mot de passe » (haché ; plus
  jamais d'affichage du mot de passe). Côté JS : mode `compte`, `api.auth.creerCompte()`.
- **E-mails de compte (#71)** : `EmailsCompte` (Symfony Mailer, envoi **par le worker** via Messenger ; Brevo en prod
  avec `MAILER_DSN=brevo+api://…` et `MAILER_FROM` dans le `.env.prod.local` du VPS ; **Mailpit en local**, http://localhost:8025,
  jamais d'envoi réel ; `null://null` par défaut). Liens signés sans stockage (`LienCompte`, HMAC `APP_SECRET` +
  empreinte du compte) vers les pages publiques `/compte/email/{jeton}` (48 h) et `/compte/mot-de-passe/{jeton}` (1 h,
  usage unique car lié au hachage du mot de passe ; révoque toutes les sessions). Vérification envoyée à l'inscription
  et à la connexion d'un compte non vérifié (3 / 24 h). API : `POST /api/visiteur/mot-de-passe/oublie {email}` (202,
  réponse identique compte ou non ; 10 / h par IP, 3 / h par adresse en silence), `…/mot-de-passe/reinitialiser
  {jeton, motDePasse}`, `…/email/verifier {jeton}`, `…/email/renvoyer` (Bearer) ; refus `LIEN_COMPTE_INVALIDE`. JS :
  `api.auth.motDePasseOublie()`, `reinitialiserMotDePasse()`, `renvoyerVerification()`.
- **OAuth multi-fournisseurs (#4)** : `App\OAuth\FournisseursOAuth` (préréglages Google, Microsoft, Facebook ; un
  fournisseur est actif dès que `OAUTH_<NOM>_ID` et `OAUTH_<NOM>_SECRET` sont dans le `.env.prod.local` du serveur, jamais dans
  le dépôt ; adresse de redirection à déclarer chez lui : `https://<site>/api/visiteur/oauth/<nom>/retour`).
  Parcours : `GET /api/visiteur/oauth/fournisseurs` → `POST …/<nom>/demarrer {retour, memoriser}` (Bearer facultatif)
  → `{url}` = `GET …/<nom>/aller?d=<demande signée>` (#478 : pose le cookie `navinum_oauth`, aléatoire, HttpOnly,
  SameSite=Lax, chemin `/api/visiteur/oauth`, 10 min) → fournisseur → `GET …/<nom>/retour` (exige ce cookie, puis
  l'efface) → redirection `retour#navinum-oauth=<code>` → `POST …/echange {code}` (usage unique, 2 min, cache.app).
  `state` signé (EtatOAuth, 10 min) et lié au navigateur qui a commencé la connexion (il porte l'empreinte du cookie) :
  une connexion se termine dans le navigateur qui l'a commencée, une seule connexion OAuth en cours à la fois par
  navigateur (la dernière commencée l'emporte). Retour sur le même site uniquement, jeton jamais dans une URL.
  Connexion refusée à l'étape `aller` ou au retour (cookie absent ou d'une autre connexion, état déjà utilisé, expiré
  ou falsifié, autre navigateur) : pas de page d'erreur, redirection vers la page de départ (lue dans l'état signé,
  même expiré, et vérifiée de nouveau comme au démarrage) avec `#navinum-oauth-erreur=CONNEXION_INTERROMPUE` ;
  page de départ inconnue ou hors des sites de Navinum : `/connexion` du portail (#478). Le cookie d'une connexion
  plus récente n'est pas effacé.
  Liaison (`ConnexionOAuth`, table `visiteur_identite`, plusieurs fournisseurs par visiteur) : compte
  fournisseur déjà lié → visiteur connecté au démarrage (le fournisseur lui est ajouté ; un invité devient un compte)
  → adresse garantie par le fournisseur (Google seulement) → nouveau compte. Pour un **invité**, le compte de l'adresse garantie passe
  avant (#688) : il le retrouve au lieu d'en avoir un second, et l'invité reste à part, sans fusion d'XP. `fermerAutresSessions: true`
  au démarrage (invité venu d'un jeu) : s'il devient le compte, ses sessions d'avant sont fermées, comme à l'inscription. Tests : faux fournisseur (MockHttpClient),
  identifiants factices dans `.env.test`. Côté JS : mode `oauth`, `api.auth.retourConnexion()`, `fournisseursOAuth()`.
- **Authentificateur du pare-feu `api`** : `VisiteurAuthenticator`, jeton Bearer `nvv2` valide → `VisiteurUser`
  (ROLE_VISITEUR) ; tolérant (jeton invalide : requête sans authentification) ; point d'entrée 401 `NON_IDENTIFIE`.
- **Session expirée pendant un jeu (#671)** : la librairie la reprend en silence par `POST /api/visiteur/reprendre`, puis rejoue l'appel une
  seule fois (`modules/auth/Session.js`, branché sur `ApiClient` : tout appel qui porte le jeton du joueur en profite). La durée des
  sessions ne change pas, et une page laissée seule ne prolonge rien : pas de reprise sans geste depuis 5 minutes. Jamais sur un appareil
  partagé (poste, mode borne, `memoriser: false`), ni après une déconnexion ou « Ce n'est pas moi », même faits dans un autre onglet.
  Reprise refusée : plus de joueur, et « Ta session a expiré » (« Me reconnecter », « Continuer la visite »). Un appel qui gère lui-même la
  session passe `reprise: false` (`moi`, `renouveler`, `deconnexion`, rattachement). Tests : `tests/session.test.cjs` de la librairie.
- **Joueurs des parties multijoueur (#58)** : chaque appel `/api/session/…` porte le jeton visiteur (Bearer) ; le
  joueur d'une partie est ce visiteur (`players[].visiteur`, jamais renvoyé ni publié), le nom n'est qu'un libellé
  unique dans le groupe (`NOM_DEJA_PRIS`). Détail : `docs/projet/interactifs.md`.
- **Remise du joueur à l'interactif (#118)** : servi sur son sous-domaine, l'interactif ne voit pas le stockage du
  site. `POST /api/launch/{jeton}/joueur` lui remet le joueur rattaché au lancement (nouvel appareil + jeton), une
  seule fois, dans les 15 min (`LaunchToken::remiseJoueurAvant`), jamais en mode borne. La remise ne s'ouvre qu'à la création du
  lancement (`createToken`), pas au rattachement (`identify`), sauf sur l'écran du musée d'où vient le jeu ; « Déconnecter partout »,
  un nouveau mot de passe et le compte créé par un invité ferment celles qui restent (`VisiteurToken::revoquerTout()`).
- **Retour au jeu après une connexion (#681)** : un seul chemin, quelle que soit la façon de se connecter. Le portail demande un
  lancement neuf (`POST /api/portail/interactifs/{id}/lancer`, `{ lancement: <nv d'origine> }`), qui reprend l'étape et l'exposition de
  l'ancien, jamais son joueur ni son journal de visite. Tests : `SousDomaineInteractifsTest`.
- **Borne partagée** : le joueur saisit son pseudo, il est déconnecté à la fin de sa partie et rien n'est conservé sur
  l'appareil. **L'exposition du lancement décide** (#313, `App\Service\ModeBorne`, `LaunchToken::estBorne()`) : sur place,
  toujours ; en ligne, jamais, sauf sur un écran du musée dont l'exposition est sur place (#5). Le même parcours dans deux expositions de modes différents donne donc deux lancements
  différents de la même étape. Ce qu'une étape avait enregistré n'est plus lu ; hors exposition, c'est le réglage de
  l'interactif. Le jeu le lit dans `config.modeBorne`. Un nouveau joueur reprend le lancement si le précédent n'est plus actif, et **toujours** en
  mode borne (le joueur parti sans se déconnecter ne reçoit pas les gains des suivants). Les gains ne vont qu'au
  joueur qui joue : la librairie joint son jeton (Bearer) aux événements et médailles demandées ; s'il ne désigne pas
  le visiteur rattaché au lancement, personne n'est crédité (`rattache: false`).
- `POST /api/launch/{jeton}/visiteur` (Bearer) rattache le visiteur au lancement : ses événements alimentent son `LogVisite`.
- Côté JS (lib 0.6.0) : **module `api.auth`** — `api.auth.connecter({ pseudo })` (mode invité, `compte` ou `oauth` ;
  `rfid` sur un écran du musée, fourni par `api.poste`) rattache aussi la partie lancée : visiteur conservé sur l'appareil (clé
  `navinum.visiteur`) ou nouvel invité ; `api.auth.joueur()` et `api.auth.oublier()`. Les anciens alias
  `api.visiteurs.identifier()`, `courant()` et `oublier()` sont retirés (lib 0.38.0, #216). Le quiz ne touche jamais au stockage lui-même.
- Tous les modes de connexion (pseudo, compte, fournisseur, **badge** sur un écran du musée) délivrent le même jeton : un
  interactif ne fait pas la différence. Profil public uniquement (`id`, `pseudo`, `anonyme`, `avatarReglages`), jamais d'email.

### Mémoire du joueur par interactif (#176)

- Entité `MemoireJoueur` (visiteur, interactif, `etat` JSON ; une par couple), service `App\Service\MemoireJoueurs`,
  routes `GET|PUT|DELETE /api/visiteur/moi/memoire/{interactif}` (Bearer, toujours le visiteur du jeton ;
  `NON_IDENTIFIE`, `INTROUVABLE`, `VALIDATION`). Objet JSON de 32 Ko au plus (`MemoireJoueurs::TAILLE_MAX`, 4 Ko avant #700), remplacé en entier ; Navinum n'en lit
  pas le contenu (socle générique). Librairie : `api.memoire`.
- Écrans déjà vus (`api.dejaVu`, #579) : rangés par la librairie dans ce même `etat`, sous la clé réservée `_dejaVu`
  (liste de textes, 1 Ko au plus) ; aucune route ni règle côté serveur. Ils sont donc dans l'export RGPD.
- Visiteur sans joueur (#677) : `api.memoire.mettreEnAttente()` garde l'état dans l'onglet seulement (`sessionStorage`), jamais chez
  Navinum, jamais en mode borne ni sur un écran du musée ; effacé une fois repris par le joueur, à la déconnexion et par « Ce
  n'est pas moi ».
- Invité qui part se connecter (#688) : la librairie garde de même une copie de sa mémoire, avec son identifiant. Elle n'est rendue qu'à
  un **autre joueur, qui a un compte** : donnée d'office à celui qui n'a rien pour ce jeu, sinon proposée au jeu par `attente()`.
- RGPD : dans l'export (`memoireDesInteractifs`), effacée à la suppression du compte et donc à la purge des invités.

### Badges des visiteurs (#5)

- **Le badge est prêté** : l'accueil le remet, le visiteur le rend, et il est **remis à zéro** (détaché de son joueur, qui
  garde son compte et ses gains). Entité `Rfid`, service `App\Service\Badges`. Un badge a un joueur au plus, un joueur
  un badge au plus (contraintes uniques, verrou consultatif pendant l'attribution) ; ce joueur est un compte **ou un
  invité**. Désactiver un badge (perdu, volé) le retire aussi à son joueur.
- **Le numéro n'est jamais gardé, affiché ni journalisé** : seulement son empreinte (HMAC-SHA256, clé `BADGE_CLE`). Forme
  unique avant l'empreinte : sans espaces, `:` ni `-`, en majuscules ; 6 à 32 caractères de `0-9A-F`, hexadécimal ou
  décimal selon le lecteur. Un même badge lu en hexadécimal par un lecteur et en décimal par un autre donne deux
  numéros différents : régler tous les lecteurs du musée de la même façon.
- **Identifiant Navinum** (`nvb1.…`, aléatoire) : à écrire sur le badge par Web NFC. Donné une seule fois, à
  l'attribution ; seule son empreinte est gardée ; il change à chaque prêt.
- **API**, pour un compte connecté (Bearer ; invité : 403 `NON_AUTORISE`), `App\Controller\Api\BadgeController` :
  `GET /api/visiteur/moi/badge` → `{badge: {depuis}|null}` ; `POST` `{numero, remplacer?}` → `{badge, identifiant}` (seuls
  les badges enregistrés par le musée sont acceptés, sinon 404 `BADGE_INCONNU` ; le badge déjà actif du joueur est accepté sans rien changer, `identifiant` null) ; `DELETE` → 204.
  Refus 409 : `BADGE_DEJA_ENREGISTRE` (un autre badge est actif : renvoyer avec `remplacer: true`), `BADGE_DEJA_UTILISE`,
  `BADGE_DESACTIVE`, `BADGE_RESERVE` (badge du personnel) ; 400 `VALIDATION` ; 429 `TROP_DE_TENTATIVES` (limiteur
  `badge_activation`, 10 essais par quart d'heure et par visiteur ; `badge_activation_echecs`, 100 badges non reconnus par
  heure, tous visiteurs confondus, avec une alerte au journal).
- **Remise à zéro chaque nuit** à 4 h, heure de Paris (`app:badges:remettre-a-zero`, `src/Schedule.php`) : seulement les
  badges de type `visiteur` marqués « Remis à zéro chaque nuit », et prêtés avant 4 h (une tâche rattrapée en journée ne
  retire pas les badges du matin). Jamais les badges `animateur` et `admin`. Même règle pour la remise à zéro d'un groupe.
- **RGPD** : `badge` dans l'export (date du prêt) ; le badge est détaché à la suppression du compte et à la purge.
- **Lecture dans le navigateur** : `api.rfid` de la librairie (README, « Badges »). Lecteur USB en mode clavier d'abord, réglé
  pour envoyer le numéro puis **Entrée** ; un réglage en clavier américain sur un poste en AZERTY est compris par la librairie,
  mais pas par les champs de l'admin, qui reçoivent les caractères tapés : régler le lecteur sur la langue du poste. Web NFC en
  complément (Chrome sur Android) ; le numéro lu par un téléphone peut différer de celui d'un lecteur USB (ordre des octets) :
  à vérifier avec les badges du musée avant de mélanger les deux.
- **Dans un jeu (#619)** : `api.rfid.surBadge()` donne un identifiant opaque, jamais le numéro ; ce n'est pas une connexion
  (`kit-developpeur.md`, « Réagir à un badge »).
- **Dans le profil** : rubrique « Mon badge » (`portail.md`, « Mon profil »).

### Connexion par badge sur un écran du musée (#5)

Côté pages : `portail.md`, « Écran du musée » ; côté jeux : `kit-developpeur.md`, « Écran du musée ».

- **Seulement sur un poste** (`admin.md`, « Postes »), prouvé par le serveur : le cookie de l'écran (`PosteCourant`), ou, pour
  un jeu, un lancement qui vient de ce poste, n'a pas expiré et est **le dernier ouvert** dessus
  (`LaunchService::posteProuve()`). Ailleurs : 403 `POSTE_REQUIS`.
- **La session est tenue par le serveur**, sur le poste (`VisiteurAppareil.poste`), qu'elle vienne d'un badge, d'un invité ou d'un
  compte. Rien ne se garde dans le navigateur : la réponse d'une connexion n'y a pas `appareil`. `App\Service\SessionsDePoste`
  est **le seul endroit** qui applique « un joueur à la fois » : en ouvrir une ferme la précédente du poste, et la session par
  badge du même visiteur sur un autre poste ; son téléphone n'est pas touché. La base ne l'impose pas : plusieurs badges dans
  une partie viendront plus tard.
- **Un seul verrou** (`SessionsDePoste::sousVerrou()`) pour les postes et les badges, au lieu d'un par poste et par visiteur : deux
  passages en même temps se suivent, sans interblocage possible. Tout changement passe par lui ; les écrans fermés sont prévenus
  après l'enregistrement en base.
- **API** (`App\Controller\Api\PosteController`), en `POST`, JSON, même origine exigée, réponses `no-store` :
  `/api/poste/session` (qui joue ; aussi `poste`, les réglages de l'écran et son canal), `/api/poste/badge`
  `{numero, remplacer?}`, `/api/poste/pseudo` `{pseudo}`, `/api/poste/fin` (204, toujours). Réponse
  `{etat, visiteur?, portee?, token?, expiresAt?}` ; `etat` : `libre`, `connecte`, `pseudo` ou `occupe` ; `portee` : `jeu` (badge) ou `compte`. Depuis un jeu :
  `contrat-lancement.md`, `badge` et `fin`.
- **`occupe`** : un autre joueur est en place, rien n'a changé et rien n'est dit de lui ; renvoyer avec `remplacer: true` pour
  prendre la place.
- **Premier passage** : un badge du musée sans joueur donne `pseudo`. Le poste retient le badge 2 minutes ; le pseudo (2 à 20
  caractères) crée un invité, lui prête le badge et ouvre sa session. Abandon : rien n'est créé. Trop tard, ou badge attribué
  entre-temps : 409 `BADGE_A_REPASSER`.
- **Refus** : badge inconnu, désactivé, réservé au personnel ou d'un joueur désactivé, la même réponse 404 `BADGE_INCONNU` ; la raison
  est au journal, sans le numéro. Le joueur en place n'est pas dérangé.
- **Limites** (`rate_limiter.yaml`) : 30 passages par minute et par poste (`badge_passages`) ; 20 non reconnus par quart d'heure et
  par poste (`badge_echecs_poste`), 200 par heure pour l'installation (`badge_echecs`). Au-delà, 429 même avec un bon badge, et une
  alerte au journal. Jouer sans badge reste possible.
- **Portée `jeu`** : un badge permet de jouer, de gagner et de voir sa progression, **sans aucun droit sur le compte**. Fermé par défaut
  (`App\Security\PorteeDeSession`) : hors des routes marquées `defaults: PorteeDeSession::JEU`, 403 `NON_AUTORISE` avant le
  contrôleur. Sont aussi fermées celles qui montrent d'autres visiteurs (invitations, parties ouvertes, visiteurs présents).
  `PorteeDeSessionTest` tient la liste et lit toutes les routes. Un joueur remis à un jeu sur un poste a toujours cette portée,
  même connecté par e-mail (elle est alors dans le jeton).
- **Un joueur n'est que sur un écran à la fois**, connecté par badge ou par e-mail : arriver sur un autre écran ferme aussitôt le
  premier (`autre_ecran`). Son téléphone reste connecté.
- **Fin d'une session** : `fin`, un autre joueur, un autre écran, badge remis à zéro, retiré, remplacé, désactivé ou supprimé, poste
  révoqué, réenregistré ou supprimé, « Fermer la session » et « Déconnecter partout » dans l'admin, compte supprimé. Le jeton ne
  vaut plus aussitôt. Une session par badge dépend en plus du prêt lui-même (`VisiteurToken::BADGE_VALABLE`) : rendu puis prêté
  de nouveau, l'ancienne ne revit pas. Sans rien de tout cela : 30 minutes sans activité, 12 heures au plus.
- **Dans le navigateur** (`api.poste`) : rien du joueur n'est écrit, quel que soit son mode de connexion ; chaque page demande au serveur
  qui joue. 45 s sans action : « Toujours là ? », puis fin 15 s après (réglages du poste). Réseau coupé : le joueur en place reste, un
  badge est à repasser ; « Terminer » et l'inactivité vident l'écran tout de suite, la session est fermée dès que possible.
- **Dans un jeu** (`PosteDeJeu` de la librairie, sans code dans les jeux) : badge d'un autre visiteur, « Laisser la place ? », 10 s ; sans
  réponse, la place est laissée. La session ne change qu'ensuite (`remplacer: true`) : le jeu a pu envoyer ses derniers événements et
  quitter la partie à plusieurs. La page est alors remplacée par `/poste`. Sans hub Mercure, le jeu vérifie son jeton toutes les 20 s.
- **Place rendue dans une partie à plusieurs** quand le joueur est repris par un autre écran : son jeton ne vaut plus, le lancement de
  l'ancien écran le remplace pour `leave`, et pour cela seulement, dans la partie où il est entré depuis cet écran
  (`ConfigurationPartie::joueurDuPoste()`). Une place prise ailleurs entre-temps n'est pas touchée.
- **Joueur remis au jeu** : au lancement, ou si le jeu ouvert sans joueur l'envoie se connecter au portail du même écran
  (`LaunchService::identify()`, prouvé par le cookie). Jamais pour une connexion faite ailleurs.
- **Canal privé** `/navinum/poste/{id}` : `session.fermee` `{motif}`, `autre_ecran` ou `terminee`, sans identité. Publié seulement si la
  fermeture ne vient pas de l'écran lui-même.
- Tests : `ConnexionParBadgeTest`, `PorteeDeSessionTest`, `BadgeTest` ; `tests/poste.test.cjs` et `tests/poste-jeu.test.cjs` de la librairie.

### Sécurité de l'API

- Pare-feu `api` (`^/api`) **sans session** ; les futurs modes d'authentification (clé d'intégration n8n, jeton visiteur,
  RFID) s'y brancheront.
- API Platform : catalogue en lecture publique (expositions, interactifs, organisateurs) ; visiteurs, badges RFID
  réservés à `ROLE_ADMIN` ; les postes (#128) n'ont pas de ressource API (l'écran est reconnu par un cookie, `portail.md`, « Écran du musée ») ; toute écriture réservée à `ROLE_ADMIN`. Groupes de visiteurs
  (`/api/rfid_groupes`) : toutes les opérations réservées à `ROLE_ADMIN` (#476) ; les jeux entrent en partie par l'API
  des parties (code, lien ou nom d'un groupe public), sans liste des groupes. Routes historiques du journal des visites
  (`/api/log_visite/*`) : `ROLE_ADMIN` ; un visiteur lit sa progression par `/api/visiteur/moi/progression`.
- Ne jamais exposer une relation qui boucle (ex. `Exposition.parcours` est `#[Ignore]`).
- **Fermé par défaut, vérifié par la CI** (#469, `tests/Functional/ApiFermeeParDefautTest.php`) : le test lit toutes
  les routes `/api` dans le routeur. Une route maison est appelée sans jeton puis avec un jeton d'invité, et doit
  répondre 401 ou 403 ; une opération API Platform doit déclarer `security: "is_granted('ROLE_ADMIN')"`. **Ouvrir une
  route** = l'ajouter, avec la raison de l'ouverture, à la liste qui convient du test : `OUVERTES` (sans jeton),
  `JOUEUR` (tout joueur identifié, invité compris : la route vérifie ensuite ce qui revient au joueur) ou
  `OPERATIONS_OUVERTES` (API Platform). Une entrée sans route fait aussi échouer le test.
- **Incidents des interactifs (#546)** : `POST /api/incidents` (liste `JOUEUR`) : jeton visiteur exigé (401
  `NON_IDENTIFIE`), corps de 16 Ko au plus et 20 incidents par lot (400 `VALIDATION`), limiteur `incidents` 6 envois
  par minute et par visiteur (429 `TROP_DE_REQUETES`). Journal `incidents` sans donnée personnelle en clair : visiteur
  sous une empreinte (HMAC tronqué de son identifiant avec `APP_SECRET`), requête par le nom de sa route (jamais son
  chemin, qui peut porter un nom de groupe), message masqué (e-mails, jetons, suites de chiffres), appareil ramené à
  type, système et navigateur ; ni IP, ni jeton, ni pseudo.

### Authentification (visiteurs et interactifs)

- **Module JS d'authentification partagé**, intégrable par n'importe quel interactif et distribué aux développeurs tiers.
- Modes : compte en ligne (email + mot de passe), **OAuth** (Google et autres fournisseurs), **badge RFID** en réseau
  local et sur le matériel équipé.
- Tous délivrent le même **jeton Bearer** visiteur (format actuel `nvv2.…` : expiration, révocation et
  rafraîchissement — faits en #6). Le pare-feu `api` (sans session) recevra l'authentificateur correspondant.
- Actuel : visiteur invité par pseudo, session de 30 min (12 h au plus), profil repris sur le même appareil (#6) ;
  comptes e-mail + mot de passe et OAuth Google / Microsoft / Facebook (#4), e-mails de compte via Brevo (#71).
  À venir : badge RFID (#5), Apple (compte développeur payant).

### Librairie : modes de connexion et compte (portail, pas les interactifs)

> Déplacé du README de `@navinum/api` : un interactif reçoit son joueur par `api.auth.exigerJoueur()` ou
> `api.auth.connecter({ pseudo })` et n'a pas à connaître ces modes. Ils servent au portail Twig (Stimulus) et à la
> librairie elle-même ; leurs méthodes portent la balise JSDoc `@interne` et n'apparaissent pas dans la référence
> publique (`/docs/librairie/`).

#### Portail visiteur

```javascript
const expositions = await api.portail.catalogue();      // [{ id, libelle, image, parcours: [{ libelle, etapes: [{ id, interactif }] }] }]
const p = await api.portail.progression();              // null sans joueur connecté
// p.niveau.pourcentage, p.medailles, p.etapes[etape.id]?.etat ('termine' | 'en_cours'), p.reprendre?.etape
location.href = await api.portail.lancer(etape.id, { exposition: expo.id });     // partie rattachée au joueur connecté
const { gains } = await api.portail.progression({ lancement });   // retour d'une partie (#602, jeton ?nv=) : { xp, medailles }
const medailles = await api.portail.medailles();        // #603 : [{ libelle, condition, obtenue, obtenueLe… }], obtenues puis à gagner ; null sans joueur
```

#### Comptes en ligne (e-mail + mot de passe)

```javascript
// Un invité connecté qui crée un compte le **devient** : mêmes XP, médailles et historique
const joueur = await api.auth.creerCompte({ email, motDePasse, pseudo, conditions: caseConditions.checked }); // conditions obligatoires
await api.auth.modifierProfil({ avatar: 'etoile', newsletter: caseNewsletter.checked });   // « Mon profil »
await api.auth.genre();   // jeux : 'femme', 'homme' ou null (#669) ; toujours null pour un invité ou une session par badge
await api.auth.connecter({ mode: 'compte', email, motDePasse });   // sur un autre appareil
await api.auth.connecter({ mode: 'compte' });                      // plus tard, sans mot de passe : session reprise sur l'appareil
```

Erreurs (module d'erreurs) : `IDENTIFIANTS_INVALIDES` (message identique que l'adresse existe ou non),
`EMAIL_DEJA_UTILISE`, `TROP_DE_TENTATIVES` (10 échecs en 15 min par adresse), `VALIDATION` (mot de passe de moins de
8 caractères, adresse invalide). L'adresse n'apparaît jamais dans le profil public.

##### E-mails de compte (vérification, mot de passe oublié)

Navinum envoie lui-même les e-mails ; les liens ouvrent des pages de Navinum (`/compte/…`) : l'interactif n'a rien à
héberger.

```javascript
// « Mot de passe oublié ? » : même réponse que le compte existe ou non → afficher le message tel quel
const { message } = await api.auth.motDePasseOublie(champEmail.value);

// Vérification de l'adresse : un lien part à l'inscription et à la connexion d'un compte non vérifié
await api.auth.renvoyerVerification();                // { emailVerifie, envoye } — 3 e-mails par 24 h au plus

// Facultatif : un interactif qui gère lui-même la page du lien
await api.auth.reinitialiserMotDePasse(jeton, nouveauMotDePasse);
```

- Lien de vérification : 48 h ; lien de mot de passe : **1 h, une seule fois**. Le nouveau mot de passe déconnecte
  le compte de tous ses appareils.
- Erreurs : `LIEN_COMPTE_INVALIDE` (expiré, déjà utilisé), `TROP_DE_TENTATIVES` (10 demandes par heure et par
  appareil ; au-delà de 3 par adresse, rien n'est envoyé, sans le dire).
- L'administration peut toujours définir un nouveau mot de passe (Admin › Visiteurs).

#### Connexion par Google, Microsoft, Facebook… (OAuth)

```javascript
await api.launch();                                     // d'abord, pour rattacher la partie au retour
try {
    await api.auth.retourConnexion();                   // au chargement : termine une connexion OAuth (sinon null)
} catch (err) { afficherErreur(NavinumAPI.erreurs.decrire(err)); } // CONNEXION_ANNULEE, CONNEXION_INTERROMPUE, NON_IDENTIFIE…

for (const f of await api.auth.fournisseursOAuth()) {   // seulement les fournisseurs activés sur le serveur
    ajouterBouton(`Continuer avec ${f.libelle}`, () => api.auth.connecter({ mode: 'oauth', fournisseur: f.nom }));
}
```

- La page est quittée vers le fournisseur puis rouverte (même adresse, lancement `?nv=` conservé). Le jeton
  n'apparaît jamais dans l'URL : seulement un code d'échange à usage unique (2 min).
- Un joueur **connecté** (invité ou compte) qui choisit un fournisseur se le **lie** : un compte peut réunir Google,
  Microsoft et Facebook ; un invité devient un compte et garde ses XP et médailles.
- Un compte existant n'est retrouvé par son adresse que si le fournisseur la garantit (Google) ; il passe alors avant l'invité (#688).

#### Ajouter un mode de connexion

Chaque mode (invité, compte, OAuth, et `rfid` sur un écran du musée, ajouté par `api.poste`) suit le même contrat et délivre le
même **jeton visiteur** : l'interactif n'a rien à changer.

```javascript
api.auth.ajouterMode('mon-mode', {
    connecter: async (options, api) => ({ id, pseudo, anonyme, token, expiresAt }), // obligatoire
    entretenir: async (joueur, { memoriser }, api) => joueurProlonge,                 // facultatif
    deconnecter: async (joueur, api) => { /* révoquer */ },                            // facultatif (défaut : révocation du jeton)
});
await api.auth.connecter({ mode: 'mon-mode', code: '042' });
```

`connecter()` peut aussi être une simple fonction (mode sans prolongation de session). Le mode invité
(`modules/auth/ModeInvite.js`) est l'implémentation de référence.

#### Visiteurs

Un interactif identifie son joueur par un **jeton visiteur** (`nvv1.…`). Pour le prototype, il s'obtient en créant
un **visiteur invité** à partir d'un pseudo ; le futur module d'authentification (compte en ligne, badge RFID) délivrera
le même jeton, sans changement pour les interactifs.

##### Identifier le joueur (recommandé)

`api.auth.connecter({ pseudo })` réutilise le visiteur conservé sur l'appareil s'il porte le même pseudo et que son jeton est valide,
sinon crée un visiteur invité et le conserve. Si l'API est injoignable, le visiteur connu est gardé.

```javascript
const joueur = await api.auth.connecter({ pseudo: 'Alice' }); // { id, pseudo, anonyme, token }
const pseudoConnu = api.auth.joueur()?.pseudo;                // sans appel réseau (pré-remplir le formulaire)
api.auth.oublier();                                           // « ce n'est pas moi » sur cet appareil
```

Le stockage se règle à la création du client : `new NavinumAPI({ storage: sessionStorage })`, ou `storage: null`
pour ne rien conserver. Bas niveau : `api.visiteurs.inviter(pseudo)` et `api.visiteurs.moi(token)`.

##### Rattacher la partie au visiteur

```javascript
const ctx = await api.launch();          // interactif lancé par Navinum (?nv=)
if (ctx) await ctx.identify(joueur.token); // POST /api/launch/{token}/visiteur (fait automatiquement par api.auth.connecter())
// les événements ctx.track(...) sont désormais enregistrés au nom du visiteur (LogVisite)
```

> Le profil renvoyé (`{ id, pseudo, anonyme, avatarReglages }`) ne contient jamais d'email ni de donnée personnelle.
> **Avatar dessiné (#404)** : `Visiteur.avatarReglages` (JSON versionné `v`, à côté de l'ancien `avatar`), validé par
> `App\Service\AvatarReglages` contre le catalogue partagé avec la librairie
> (`assets/lib/navinum-api/src/modules/avatar/catalogue.json` : valeurs connues seulement, sinon `VALIDATION`) ;
> modifié par `PATCH /api/visiteur/moi/profil {avatarReglages}` (null pour le retirer), invités compris ; exporté
> (`profil.avatarReglages`) et effacé avec le compte. Des réglages devenus inconnus (catalogue changé) ne sont pas
> rendus (null). Aucune image n'est stockée : la librairie redessine l'avatar (`NavinumAPI.avatar`).
> La lecture `api.visiteurs.getAll()` / `getById()` (`/api/visiteurs`) est réservée à
> l'admin : elles renvoient 401 depuis un interactif. `register()` et `getByRfid()`, qui appelaient des routes
> inexistantes, ont été retirées (lib 0.38.0, #216).
