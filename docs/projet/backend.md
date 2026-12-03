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
- **Tests** : le client rattache maintenant aux assertions de Mailer les e-mails de **toutes** les requêtes du test
  (`assertQueuedEmailCount`, `getMailerMessage`) ; pour la dernière requête seule, voir `EmailsCompteTest`. Après une
  requête du client, le noyau a redémarré : reprendre `EntityManagerInterface` dans `static::getContainer()` avant
  d'écrire (les entités de l'ancien gestionnaire sont détachées, un `flush` n'y écrit rien).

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
2. Créer le Controller ou ApiResource
3. Tester avec cURL ou Postman
4. Documenter dans README si API publique
