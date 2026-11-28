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
