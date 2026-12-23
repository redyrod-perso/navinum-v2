<?php

namespace App\Tests\Unit\Service;

use App\Service\ConfigSchema;
use PHPUnit\Framework\TestCase;

class ConfigSchemaTest extends TestCase
{
    private const SCHEMA = [
        'type' => 'object',
        'required' => ['duree'],
        'properties' => [
            'duree' => ['type' => 'integer', 'minimum' => 10, 'maximum' => 120, 'default' => 30],
            'mode' => ['type' => 'string', 'enum' => ['solo', 'equipe'], 'default' => 'solo'],
            'themes' => [
                'type' => 'array',
                'minItems' => 1,
                'items' => ['type' => 'object', 'required' => ['id'], 'properties' => ['id' => ['type' => 'string', 'minLength' => 1]]],
                'default' => [['id' => 'histoire']],
            ],
            'options' => ['type' => 'object', 'properties' => ['son' => ['type' => 'boolean', 'default' => true]]],
            'sansDefaut' => ['type' => 'string'],
        ],
    ];

    public function testDetecteUnSchema(): void
    {
        $this->assertTrue(ConfigSchema::isSchema(self::SCHEMA));
        $this->assertFalse(ConfigSchema::isSchema(['duree' => 30]));
    }

    public function testValeursParDefautRecursives(): void
    {
        $this->assertSame(
            ['duree' => 30, 'mode' => 'solo', 'themes' => [['id' => 'histoire']], 'options' => ['son' => true]],
            ConfigSchema::defaults(self::SCHEMA),
        );
    }

    public function testFusionObjetsEtRemplacementDesListes(): void
    {
        $merged = ConfigSchema::merge(
            ['duree' => 30, 'themes' => [['id' => 'a'], ['id' => 'b']], 'options' => ['son' => true, 'musique' => false]],
            ['themes' => [['id' => 'c']], 'options' => ['son' => false]],
        );
        $this->assertSame(['duree' => 30, 'themes' => [['id' => 'c']], 'options' => ['son' => false, 'musique' => false]], $merged);
    }

    public function testConfigValide(): void
    {
        $this->assertSame([], ConfigSchema::validate(self::SCHEMA, ['duree' => 60, 'mode' => 'equipe', 'themes' => [['id' => 'x']]]));
    }

    public function testErreursAvecChemin(): void
    {
        $errors = ConfigSchema::validate(self::SCHEMA, [
            'duree' => 5,
            'mode' => 'autre',
            'themes' => [['id' => '']],
            'options' => ['son' => 'oui'],
        ]);
        $this->assertContains('duree : doit être ≥ 10', $errors);
        $this->assertContains('mode : valeur non autorisée', $errors);
        $this->assertContains('themes[0].id : au moins 1 caractère(s)', $errors);
        $this->assertContains('options.son : type attendu « boolean »', $errors);
    }

    public function testChampObligatoireEtListeVide(): void
    {
        $errors = ConfigSchema::validate(self::SCHEMA, ['themes' => []]);
        $this->assertContains('duree : obligatoire', $errors);
        $this->assertContains('themes : au moins 1 élément(s)', $errors);
    }

    public function testTypeRacine(): void
    {
        $this->assertSame(['configuration : type attendu « object »'], ConfigSchema::validate(self::SCHEMA, [1, 2]));
    }

    /** Schéma d'un jeu à scènes (titres des champs, des listes et de leurs éléments), #225. */
    private const SCENES = ['type' => 'object', 'properties' => [
        'duree' => ['type' => 'integer', 'title' => 'Durée de la partie', 'minimum' => 30],
        'scenes' => ['type' => 'array', 'title' => 'Scènes', 'items' => ['type' => 'object', 'title' => 'Scène', 'required' => ['image'], 'properties' => [
            'image' => ['type' => 'string', 'title' => 'Image de la scène'],
            'differences' => ['type' => 'array', 'title' => 'Différences', 'items' => ['type' => 'object', 'properties' => [
                'r' => ['type' => 'integer', 'title' => 'Rayon'],
                'x' => ['type' => 'integer'],
            ]]],
        ]]],
    ]];

    public function testMessagesNommentLeChampParSonTitre(): void
    {
        $config = ['duree' => 10, 'scenes' => [
            ['image' => 'a.png'],
            ['differences' => [['r' => 4, 'x' => 1], ['r' => 4], ['r' => 'grand', 'x' => 'gauche']]],
        ]];
        $this->assertSame([
            '« Durée de la partie » : doit valoir au moins 30.',
            '« Image de la scène » (Scène 2) : obligatoire.',
            '« Rayon » (Scène 2 › Différences n° 3) : un nombre entier attendu.',
            '« x » (Scène 2 › Différences n° 3) : un nombre entier attendu.',
        ], ConfigSchema::messages(self::SCENES, $config), 'titre, sinon la clé ; éléments numérotés à partir de 1');
        $this->assertContains('scenes[1].differences[2].r : type attendu « integer »', ConfigSchema::validate(self::SCENES, $config),
            'validate() garde ses chemins techniques (règles de gamification, jeux de données)');
        $this->assertSame(['La configuration : un groupe de réglages attendu.'], ConfigSchema::messages(self::SCENES, [1, 2]));
        $this->assertSame([], ConfigSchema::messages(self::SCENES, ['duree' => 60]));
        $this->assertSame(['« Seuil » : un nombre entier ou une valeur vide attendu.'], ConfigSchema::messages(
            ['type' => 'object', 'properties' => ['seuil' => ['type' => ['integer', 'null'], 'title' => 'Seuil']]], ['seuil' => 'haut']));
    }

    public function testChampsSansTitre(): void
    {
        $this->assertSame(['scenes[].differences[].x'], ConfigSchema::champsSansTitre(self::SCENES));
        $this->assertSame(['duree', 'mode', 'themes', 'themes[].id', 'options', 'options.son', 'sansDefaut'], ConfigSchema::champsSansTitre(self::SCHEMA));
        $this->assertSame([], ConfigSchema::champsSansTitre(['type' => 'object']));
    }

    private const SECRETS = ['type' => 'object', 'properties' => [
        'mode' => ['type' => 'string'],
        'bonne' => ['type' => 'integer', 'x-navinum' => ['secret' => true]],
        'scenes' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
            'id' => ['type' => 'string'],
            'zones' => ['type' => 'array', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'zone']]],
        ]]],
    ]];

    public function testSansSecretsRetireLesChampsSecretsJusqueDansLesListes(): void
    {
        $config = ['mode' => 'course', 'bonne' => 2, 'scenes' => [['id' => 'a', 'zones' => [['x' => 1]]], ['id' => 'b']], 'libre' => 'gardé'];
        $this->assertSame(['mode' => 'course', 'scenes' => [['id' => 'a'], ['id' => 'b']], 'libre' => 'gardé'], ConfigSchema::sansSecrets(self::SECRETS, $config));
        $this->assertNull(ConfigSchema::sansSecrets(['x-navinum' => ['secret' => true]], 'tout'));
    }

    public function testPointeurVersUnSecretSeulement(): void
    {
        $config = ['mode' => 'course', 'bonne' => 2, 'scenes' => [['id' => 'a', 'zones' => [['x' => 1]]]]];
        $this->assertSame([['x' => 1]], ConfigSchema::secret(self::SECRETS, $config, '/scenes/0/zones')['valeur']);
        $this->assertSame(2, ConfigSchema::secret(self::SECRETS, $config, '/bonne')['valeur']);
        foreach (['/mode', '/scenes/0/id', '/scenes/1/zones', '/scenes/x/zones', 'bonne', '', '/inconnu'] as $pointeur) {
            $this->assertNull(ConfigSchema::secret(self::SECRETS, $config, $pointeur), $pointeur);
        }
    }

    public function testUnSecretNePeutPasAvoirDeValeurParDefaut(): void
    {
        $this->assertSame([], ConfigSchema::erreursSecrets(self::SECRETS));
        $schema = self::SECRETS;
        $schema['properties']['scenes']['items']['properties']['zones']['default'] = [['x' => 1]];
        $this->assertSame(['scenes[].zones : un champ secret ne peut pas avoir de valeur par défaut (le manifeste est public)'], ConfigSchema::erreursSecrets($schema));
    }

    /** #226 : une seule validation du schéma, pour l'import d'un manifeste et pour le champ de l'admin. */
    public function testErreursDuSchema(): void
    {
        $this->assertSame([], ConfigSchema::erreursDuSchema(self::SECRETS));
        $this->assertSame([], ConfigSchema::erreursDuSchema(['type' => 'object']));
        foreach ([[1, 2, 3], [], ['duree' => 30], 'texte', 12, null] as $refuse) {
            $this->assertSame(['La configuration doit être un JSON Schema (objet avec "type": "object").'],
                ConfigSchema::erreursDuSchema($refuse), json_encode($refuse));
        }
        $schema = self::SECRETS;
        $schema['properties']['scenes']['items']['properties']['zones']['default'] = [['x' => 1]];
        $this->assertSame(ConfigSchema::erreursSecrets($schema), ConfigSchema::erreursDuSchema($schema));
        $this->assertNotSame([], ConfigSchema::erreursDuSchema($schema));
    }

    /** Validation complète (#19) : schéma qui utilise les mots-clés que l'ancien sous-ensemble ignorait. */
    private const COMPLET = [
        '$schema' => 'http://json-schema.org/draft-07/schema#',
        'type' => 'object',
        'definitions' => ['positif' => ['type' => 'integer', 'minimum' => 1, 'title' => 'Nombre de manches']],
        'properties' => [
            'code' => ['type' => 'string', 'title' => 'Code', 'pattern' => '^[A-Z]{3}$'],
            'manches' => ['$ref' => '#/definitions/positif'],
            'cible' => ['title' => 'Cible', 'oneOf' => [['type' => 'string', 'minLength' => 2], ['type' => 'integer']]],
            'seuil' => ['type' => 'number', 'exclusiveMinimum' => 0, 'title' => 'Seuil'],
            'options' => ['type' => 'object', 'title' => 'Options', 'additionalProperties' => false, 'properties' => ['son' => ['type' => 'boolean']]],
            'reglages' => ['type' => 'object', 'properties' => []],
            'couleur' => ['type' => 'string', 'format' => 'color', 'x-navinum' => ['inconnu' => true], 'motCleInconnu' => 3],
        ],
    ];

    public function testValidationCompleteOneOfPatternRefEtMotCleInconnu(): void
    {
        $valide = ['code' => 'ABC', 'manches' => 3, 'cible' => 'nord', 'seuil' => 0.5, 'options' => ['son' => true], 'reglages' => [], 'couleur' => 'pas une couleur'];
        $this->assertSame([], ConfigSchema::validate(self::COMPLET, $valide), 'mot-clé inconnu et format ignorés ; [] accepté comme objet vide');
        $this->assertSame([], ConfigSchema::validate(self::COMPLET, ['cible' => 7]), 'seconde forme du oneOf');

        $this->assertSame([
            '« Code » : ne respecte pas le format attendu.',
            '« Nombre de manches » : doit valoir au moins 1.',
            '« Cible » : doit correspondre à une seule des formes permises.',
            '« Seuil » : doit valoir plus de 0.',
            '« bruit » (Options) : réglage inconnu.',
        ], ConfigSchema::messages(self::COMPLET, ['code' => 'abc', 'manches' => 0, 'cible' => 'x', 'seuil' => 0, 'options' => ['bruit' => 1]]),
            'messages en français, champ nommé par son titre, même à travers $ref ; une erreur pour un oneOf');
        $this->assertSame([
            'code : format attendu « ^[A-Z]{3}$ »',
            'manches : doit être ≥ 1',
            'cible : doit correspondre à une seule des formes permises',
            'seuil : doit être > 0',
            'options.bruit : réglage inconnu',
        ], ConfigSchema::validate(self::COMPLET, ['code' => 'abc', 'manches' => 0, 'cible' => 'x', 'seuil' => 0, 'options' => ['bruit' => 1]]));
    }

    public function testRegleNonTraduiteDonneUnMessageGenerique(): void
    {
        $schema = ['type' => 'object', 'properties' => ['n' => ['type' => 'integer', 'title' => 'N', 'not' => ['const' => 3]], 'l' => ['type' => 'array', 'title' => 'L', 'uniqueItems' => true]]];
        $this->assertSame(['« N » : valeur interdite.', '« L » : les éléments doivent être tous différents.'], ConfigSchema::messages($schema, ['n' => 3, 'l' => [1, 1]]));
        $this->assertSame(['configuration : valeur non conforme (règle « minContains »)'], (static function () {
            $regle = new \ReflectionMethod(ConfigSchema::class, 'regleLisible');

            return ['configuration : '.$regle->invoke(null, 'minContains', 2)];
        })(), 'une contrainte sans traduction reste lisible');
    }

    public function testReferencesExternesEtVersionsInconnuesRefusees(): void
    {
        $externe = ['type' => 'object', 'properties' => ['n' => ['$ref' => 'https://exemple.invalid/schema.json']]];
        $this->assertSame(['configuration : schéma invalide (référence introuvable ou externe, ou version de JSON Schema non prise en charge)'],
            ConfigSchema::validate($externe, ['n' => 1]), 'aucune requête réseau : une $ref externe est une erreur');
        $this->assertSame(['Le JSON Schema ne peut pas être appliqué : références « $ref » internes seulement (« #/definitions/… »), et drafts 4 à 7 de JSON Schema.'],
            ConfigSchema::erreursDuSchema($externe), 'refusé dès l’import du manifeste');
        $this->assertNotSame([], ConfigSchema::erreursDuSchema(['type' => 'object', 'properties' => ['n' => ['$ref' => '#/definitions/absente']]]));
        $this->assertNotSame([], ConfigSchema::erreursDuSchema(['$schema' => 'https://json-schema.org/draft/2020-12/schema', 'type' => 'object']));
        $this->assertSame([], ConfigSchema::erreursDuSchema(self::COMPLET));
    }

    /** #483 : champs absents du schéma, à tous les niveaux ; un objet libre n'est pas contrôlé. */
    public function testChampsInconnus(): void
    {
        $schema = [
            'type' => 'object',
            'definitions' => ['etape' => ['type' => 'object', 'properties' => ['nom' => ['type' => 'string']]]],
            'properties' => [
                'n' => ['type' => 'integer'],
                'etapes' => ['type' => 'array', 'items' => ['$ref' => '#/definitions/etape']],
                'libre' => ['type' => 'object', 'additionalProperties' => ['type' => 'string']],
                'ferme' => ['type' => 'object', 'additionalProperties' => false, 'properties' => ['a' => []]],
                'variantes' => ['oneOf' => [['type' => 'object', 'properties' => ['x' => []]]]],
            ],
        ];
        $this->assertSame([], ConfigSchema::champsInconnus($schema, ['n' => 1, 'etapes' => [['nom' => 'a']], 'libre' => ['k' => 'v'], 'variantes' => ['y' => 1]]));
        $this->assertSame(
            ['m', 'etapes[1].couleur', 'ferme.b'],
            ConfigSchema::champsInconnus($schema, ['n' => 1, 'm' => 2, 'etapes' => [['nom' => 'a'], ['nom' => 'b', 'couleur' => 'rouge']], 'ferme' => ['a' => 1, 'b' => 2]]),
        );
        // Mêmes champs, nommés pour l'admin, et configuration sans eux (#567)
        $config = ['n' => 1, 'm' => 2, 'etapes' => [['nom' => 'a'], ['nom' => 'b', 'couleur' => 'rouge']], 'libre' => ['k' => 'v']];
        $this->assertSame(['« m »', '« couleur » (etapes n° 2)'], array_column(ConfigSchema::champsInconnusLisibles($schema, $config), 'libelle'));
        $this->assertSame(['m', 'etapes'], array_column(ConfigSchema::champsInconnusLisibles($schema, $config), 'champ'));
        $this->assertSame(['n' => 1, 'etapes' => [['nom' => 'a'], ['nom' => 'b']], 'libre' => ['k' => 'v']], ConfigSchema::sansChampsInconnus($schema, $config));
        $this->assertSame([], ConfigSchema::champsInconnus(['type' => 'object'], ['tout' => 'accepté']), 'objet sans properties : libre');
    }
}
