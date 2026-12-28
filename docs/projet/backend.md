# Backend Symfony : conventions

> Conventions PHP/Symfony et architecture DTO d'API Platform. Index et règles communes : `CLAUDE.md`. À tenir à jour avec le code.

### Backend PHP/Symfony

- Entités avec EntityTrait pour UUID et timestamps
- **API Platform avec DTOs** (pas de serialization groups pour GET)
- FormType avec validation Symfony
- QueryBuilder optimisés pour éviter N+1 queries
- Templates Twig avec Bootstrap 5
- Relations many-to-many avec by_reference: false
- Controllers: une action = une responsabilité
- Services injectés via autowiring
- **Règles des parties multijoueur** : logique pure (fonctions statiques sur le tableau de la partie, sans état : mode
  worker) dans `src/Partie/`. Les règles de l'épreuve sont dans `src/Partie/Epreuve/`, une classe par règle (#368) :
  `Regles` (lecture de la configuration), `Deroulement`, `Verdict`, `Tirage`, `Dependances`, `Conjoint`, `Indices`,
  `Cooperation`. Une nouvelle règle va dans la classe de son domaine (tableau dans `interactifs.md`, « Champs secrets
  et vérification par le serveur ») ; aucun fichier de plus de 300 lignes. Les contrôleurs des parties gardent le HTTP
  (contrôles et codes d'erreur) et le verrou de la partie, et appellent ces classes.
- **Contrôleurs des parties** (#633), un par domaine, 800 lignes au plus :

  | Contrôleur | Routes |
  |---|---|
  | `SessionController` | créer, rejoindre (nom, code, partie ouverte), régler, exclure, quitter, lire, réinitialiser |
  | `Api\PartieEpreuveController` | lancer (`start`), épreuve suivante, `terminer`, `verifier`, `indice`, `passer`, `commencer`, `fin`, `score` |
  | `Api\PartieRepartitionController` | informations réparties : `part`, `partager` |
  | `Api\PartieInvitationsController` | invitations nominatives : envoi, liste, réponse |
  | `Api\PartieTempsReelController` | abonnement, signaux, état partagé, journal du navigateur |
  | `Api\PartieVocalController` | messages vocaux |

  Pas de classe mère : ils se partagent des services sans état de `src/Partie/`, un rôle chacun :

  | Classe | Rôle |
  |---|---|
  | `AccesPartie` | visiteur du jeton (`visiteurId()`), clé de la partie visée (`cle()`), contrôles communs d'une route réservée aux joueurs (`joueur()` : 401, 404, 403) |
  | `LecturePartie` (statique) | rang et nom d'un joueur, partie finie ou abandonnée (`estFinie()`), état vu par les joueurs (`publique()`) |
  | `EntreePartie` | entrée d'un joueur, commune à tous les chemins : `entrer()` (prend sa place, rien d'enregistré), puis `accueillir()` (bonne étape, enregistrement, publication, réponse) ; refus d'un exclu ou d'un groupe complet |
  | `EnregistrementPartie` | `enregistrer()`, `repondre()` (enregistre, publie, répond), `supprimer()`, avec leurs suites |
  | `CanalPartie` | topic (`sessionTopic()`), abonnement d'un joueur, publications (`publierEtat()`, `publier()`) |
  | `PartsReparties` | informations réparties : `constaterPresence()` (part des absents redistribuée), `prevenir()` les joueurs dont la part change (présence, départ) |
  | `Refus` (statique) | réponses d'erreur communes, et `erreur()` pour celles d'une seule route |
  | `Horloge` | heure du serveur en millisecondes |

  Ordre d'une action, à garder : verrou (`Parties::sousVerrou()`), état relu sous le verrou, enregistrement, publication de
  l'état enregistré, réponse ; le tout sous le verrou, pour que les joueurs reçoivent les états dans l'ordre. Une nouvelle
  route va dans `src/Controller/Api/`, lu par les garde-fous des erreurs et du tutoiement.

- **Base de tests à recréer de temps en temps** (#596) : les tests n'effacent pas tout ce qu'ils créent (comptes de
  l'admin, organisateurs, parcours…). La CI part d'une base vide : la suite y tient en 200 Mo environ. Sur une base
  gardée des semaines, les listes des formulaires chargent des milliers de lignes, et la suite s'arrête aux 512 Mo de
  `phpunit.dist.xml`. Ne pas monter la limite ni découper la suite : supprimer la base **de tests**, la recréer
  (`dropdb`, `createdb`), puis `doctrine:migrations:migrate`.

#### Doctrine (DBAL 4, ORM 3, doctrine-bundle 3), #168

- **Dates** : DBAL 4 refuse un `DateTimeImmutable` dans une colonne `datetime`/`date` (mutable). Les colonnes de
  date sont en `datetime_immutable`/`date_immutable` ; les setters acceptent un `\DateTimeInterface` (formulaires :
  `DateType` donne un `DateTime`) et le convertissent (`DateTimeImmutable::createFromInterface`). Une nouvelle colonne
  de date : type immuable. Seule exception : `Interactif::date_diff` (mutable, setter en `\DateTime`).
- **Plus de commentaires `(DC2Type:…)`** : `datetime` et `datetime_immutable` donnent la même colonne SQL ; changer
  l'un pour l'autre ne demande pas de migration. La migration `Version20261203180000` a retiré les anciens commentaires
  et passé `messenger_messages.id` en `IDENTITY`.
- Points de sauvegarde toujours actifs (option `use_savepoints` retirée) ; objets paresseux natifs de PHP 8.4 (plus
  de proxies générés : options `auto_generate_proxy_classes`, `proxy_dir`, `enable_lazy_ghost_objects` retirées).
- Requêtes directes (`App\Partie\Parties`, `Sante`) : API `fetchOne`/`executeStatement`, inchangée en DBAL 4.
- Commande retirée : `doctrine:query:sql` → `dbal:run-sql`.

#### Performance de l'API des parties (#452)

Chaque appareil appelle les routes de session à chaque geste : leur nombre de requêtes SQL est borné par
`tests/Functional/PartieRequetesTest.php` (une requête de plus doit être un choix : relever la borne en le disant).

- **Une partie = une ligne JSON** (`partie.donnees`) : le nombre de requêtes ne dépend pas du nombre de joueurs (testé
  à 4 et 16). Index : clé primaire `cle`, `code` unique, `maj_le` (nettoyage, présence, invitations).
- **Lecture courante** (`GET /api/session/{id}`, `GET …/etat`, `…/signal`, `…/abonnement`) : 3 requêtes
  (authentification, existence de l'interactif, partie). **Action sous verrou** (`verifier`, `PUT …/etat`, `join`,
  `start`…) : 7 à 8 (+ transaction, verrou consultatif de la partie, enregistrement).
- **La fiche de l'interactif n'est lue que par les routes qui s'en servent** (#609) : son schéma et ses réglages pèsent
  jusqu'à plusieurs centaines de Ko. Pour retrouver une partie, `ConfigurationPartie::interactif()` ne demande que son
  existence (`InteractifRepository::existe()`) ; `create`, `start`, `verifier` et `indice` lisent en plus la fiche, une
  fois. Le nombre de requêtes ne le montre pas : le test regarde les colonnes lues.
- **Authentification du visiteur** (`VisiteurToken::session()`) : appareil et visiteur dans une seule requête (jointure).
- **Jamais de relecture après enregistrement** : `Parties::save()` rend la partie telle qu'enregistrée (avec
  `lastUpdate` et son numéro, `revision`) ; `CanalPartie::publierEtat()` publie cette version et les réponses la
  rendent. Le numéro croît à chaque enregistrement : le navigateur ignore un état plus ancien que le sien (#624).
- Verrou : consultatif, par partie (`Parties::sousVerrou()`), pris seulement par les routes qui écrivent ; les
  lectures (`GET` de la partie, de l'état partagé, signal) n'en prennent pas.

Mesure du #452 (environnement de test, profileur, 4 et 16 joueurs, mêmes nombres) :

Depuis #609, une de plus pour `create` (deux), `start`, `verifier` et `indice` : l'existence de l'interactif, une ligne.

| Route | Requêtes avant | Requêtes après |
|---|---|---|
| `create` | 11 | 9 |
| `join`, `start`, `leave` | 9 | 7 |
| `GET` partie, `GET …/etat`, `abonnement`, `signal` | 4 | 3 |
| `PUT …/etat` | 8 | 7 |
| `verifier` | 10 | 7 |
| `indice`, `part` | 7 | 6 |

#### Symfony 8.2 (#46)

- **Version** : Symfony **8.2** (8.0 n'est plus maintenue et Composer refuse ses versions, visées par des avis de
  sécurité). Ce n'est pas une LTS : une montée par version mineure (tous les six mois), jusqu'à la 8.4 LTS.
- **Attributs** : `Symfony\Component\Routing\Attribute\Route` et `Symfony\Component\Serializer\Attribute\Groups`
  (les anciens `…\Annotation\…` n'existent plus). PHP **ignore sans erreur** un attribut dont la classe n'existe pas :
  `tests/Unit/AttributsExistantsTest.php` le vérifie pour tout `src/`.
- **Autowiring par nom de paramètre déprécié** : nommer la cible avec `#[Target]` (ex. `#[Target('default')]` sur la
  fabrique de jetons Mercure de `App\TempsReel\TempsReel`).
- **Configuration** : les fichiers gardent la forme `framework: mailer: …` (toujours acceptée) ; les recettes de 8.2
  écrivent `mailer: …` à la racine. `config/reference.php` est régénéré (et commité) ; `config/schema.json`, son schéma
  JSON pour les éditeurs, est ignoré par git.
- **Tâches planifiées** (#735) : `scheduler.use_messenger_routing: true` (`config/packages/scheduler.yaml`, valeur par
  défaut de Symfony 9). Un message planifié suit le routage de sa classe dans `messenger.yaml` ; `RunCommandMessage`,
  le seul utilisé par `src/Schedule.php`, n'y est pas routé et reste donc exécuté par le worker du planificateur. Ne pas
  le router (ni ajouter de règle `'*'`) sans le vouloir : `tests/Functional/ScheduleTest.php` le vérifie. Sans ce
  réglage, le worker écrit une dépréciation à chaque tâche.
- **Tests** : le client rattache maintenant aux assertions de Mailer les e-mails de **toutes** les requêtes du test
  (`assertQueuedEmailCount`, `getMailerMessage`) ; pour la dernière requête seule, voir `EmailsCompteTest`. Après une
  requête du client, le noyau a redémarré : reprendre `EntityManagerInterface` dans `static::getContainer()` avant
  d'écrire (les entités de l'ancien gestionnaire sont détachées, un `flush` n'y écrit rien).
- **Dépréciations Doctrine et API Platform** (#309) : aucune restante. Règles pour qu'elles ne reviennent pas :
  - direction de tri toujours en `\SortDirection::Ascending` / `::Descending` (énumération de PHP 8.6, fournie par
    `symfony/polyfill-php86` avant) : `orderBy()`, `addOrderBy()`, `findBy(…, [champ => …])`,
    `#[ORM\OrderBy]`, `'sort'` des contrôleurs CRUD de l'admin ; ordre par défaut des listes d'API Platform
    (`defaults.order` de `config/packages/api_platform.yaml`, identifiant croissant) ;
  - colonnes et paramètres de date immuables (`date_immutable`, `datetime_immutable`, `\DateTimeImmutable` en
    paramètre de requête : un `\DateTime` fait choisir à DBAL le type `datetime` déprécié) ;
  - filtres d'API Platform déclarés en `parameters` (`QueryParameter`) de l'opération, plus par `#[ApiFilter]` ;
  - `use_schema_editor_api: true` (`doctrine.yaml`, outil de schéma de DBAL 4.5+).
  - **PHPUnit les voit** : `DOCTRINE_DEPRECATIONS=trigger` (sans déduplication) dans `phpunit.dist.xml` fait passer
    `doctrine/deprecations` par `trigger_error`, et `ignoreIndirectDeprecations="false"` compte aussi celles levées
    par une bibliothèque appelée depuis notre code (tri passé à Doctrine, filtres lus par API Platform) : la suite
    échoue sur toute nouvelle dépréciation. Hors tests, elles vont au journal `dev` (canal `deprecation`).
- **Recette** (04/12, serveur d'essai, base copiée) : admin (toutes les sections et fiches), page Santé (worker, hub,
  file, disque), tâche planifiée `app:rgpd:purger` (`debug:scheduler`), e-mail d'inscription envoyé par le worker
  (Mailpit), lancement `?nv=` du quiz depuis « Aperçu », quiz réel (joueur, bandeau, groupes), partie à deux par la
  librairie (lobby, présence, démarrage commun, score et fin reçus par Mercure), horloge, gains d'XP contrôlés par le
  serveur (`scoreSession`).

#### Architecture DTO pour API Platform

**Principe:** Les opérations GET utilisent des DTOs (Data Transfer Objects) au lieu de serialization groups.

**Structure:**
```
src/
├── Dto/                           # DTOs output (readonly classes)
│   ├── MapperInterface.php        # Interface avec auto-tagging
│   ├── {Entity}Mapper.php         # Mapper Entité → DTO
│   └── {Entity}Output.php         # DTO readonly
└── State/Provider/
    └── EntityToDtoStateProvider.php  # Provider générique
```

**Configuration entité:**
```php
#[ApiResource(
    operations: [
        new GetCollection(
            output: RfidGroupeOutput::class,
            provider: EntityToDtoStateProvider::class
        ),
        new Get(
            output: RfidGroupeOutput::class,
            provider: EntityToDtoStateProvider::class
        ),
        new Post(),  // Pas de DTO, utilise serialization groups
        new Put(),   // Pas de DTO
    ],
    denormalizationContext: ['groups' => ['rfid_groupe:write']],
)]
```

**Avantages:**
- Séparation claire entité/DTO
- Type-safety avec readonly classes
- Autowire iterator (Symfony 7.1+) pour extensibilité
- Pas de pollution des entités avec Groups
- Performance (pas de réflexion)

**Documentation complète:** `docs/dto-architecture.md`

## Workflow de développement

### Développement backend (nouvelle API)

1. Créer l'entité Doctrine + Repository
2. Créer le Controller ou ApiResource : **fermé par défaut** (`ROLE_ADMIN`, ou 401 sans jeton visiteur). Une route
   `/api` ouverte s'inscrit, avec sa raison, dans `tests/Functional/ApiFermeeParDefautTest.php` (#469, voir
   `docs/projet/visiteurs.md`, « Sécurité de l'API ») : sinon la CI échoue
3. Tester avec cURL ou Postman
4. Documenter dans README si API publique
