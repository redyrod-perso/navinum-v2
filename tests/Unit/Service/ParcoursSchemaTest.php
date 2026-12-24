<?php

namespace App\Tests\Unit\Service;

use App\Entity\Interactif;
use App\Gamification\Decouvertes;
use App\Partie\Epreuve\Regles;
use App\Partie\Repartition;
use App\Service\ConfigSchema;
use App\Service\FormulaireConfiguration;
use App\Service\OngletsConfiguration;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * #589 : les options `x-navinum` d'un champ sont lues de la même façon partout où le schéma permet de le déclarer, et
 * refusées à l'import ailleurs. Une forme de déclaration par cas.
 */
final class ParcoursSchemaTest extends TestCase
{
    private const SECRET = ['type' => 'string', 'title' => 'Code', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite']]];
    private const IMAGE = ['type' => 'string', 'title' => 'Image', 'format' => 'navinum-media'];
    private const REF = ['$ref' => '#/definitions/code'];

    private static function objet(array $proprietes, array $definitions = []): array
    {
        return ['type' => 'object', 'properties' => $proprietes] + ([] === $definitions ? [] : ['definitions' => $definitions]);
    }

    /**
     * Mêmes formes que l'admin (tests/Outils/parcours-schema.test.cjs) : schéma, configuration, partie publique, pointeur
     * d'un secret (sa valeur : « S »).
     *
     * @return iterable<string, array{0: array, 1: array, 2: array, 3: string}>
     */
    public static function formes(): iterable
    {
        foreach (json_decode((string) file_get_contents(__DIR__.'/../../Fixtures/parcours-schema.json'), true, flags: \JSON_THROW_ON_ERROR) as $f) {
            yield $f['nom'] => [$f['schema'], $f['config'], $f['publique'], $f['pointeur']];
        }
    }

    /** @return iterable<string, array{0: array}> */
    public static function schemas(): iterable
    {
        foreach (self::formes() as $nom => [$schema]) {
            yield $nom => [$schema];
        }
    }

    #[DataProvider('formes')]
    public function testSecretLuDansChaqueForme(array $schema, array $config, array $publique, string $pointeur): void
    {
        $this->assertSame([], ConfigSchema::erreursDuSchema($schema), 'forme acceptée à l\'import');
        $interactif = (new Interactif())->setVariable((string) json_encode($schema));
        $this->assertSame($publique, $interactif->configurationPublique($config), 'jamais envoyé au navigateur');
        $this->assertSame('S', ConfigSchema::secret($schema, $config, $pointeur)['valeur'] ?? null, 'désigné par son pointeur');

        $masquee = FormulaireConfiguration::masquerSecrets($schema, $config);
        $this->assertStringNotContainsString('"S"', (string) json_encode($masquee));
        $this->assertSame($config, OngletsConfiguration::restaurerSecrets($schema, $masquee, $config), 'un masque garde la valeur enregistrée');
        $this->assertTrue(FormulaireConfiguration::aDesSecrets($schema));

        $index = FormulaireConfiguration::index($schema, [['id' => 'jeu', 'champs' => array_keys($schema['properties'])]], $config);
        $this->assertNotSame([], $index);
        $this->assertLessThan(20, \count($index), 'une définition récursive n\'est pas dépliée sans fin');
        $this->assertDoesNotMatchRegularExpression('/\bS\b/', (string) json_encode($index), 'absent de la recherche de l\'admin');
    }

    /** Un secret avec une valeur par défaut est refusé sous chaque forme, une seule fois par déclaration. */
    #[DataProvider('schemas')]
    public function testValeurParDefautRefuseeDansChaqueForme(array $schema): void
    {
        $avecDefaut = static function (array $noeud) use (&$avecDefaut): array {
            if (true === ($noeud['x-navinum']['secret'] ?? null)) {
                $noeud['default'] = 'S';
            }

            return array_map(static fn (mixed $v): mixed => \is_array($v) ? $avecDefaut($v) : $v, $noeud);
        };
        $erreurs = ConfigSchema::erreursDuSchema($avecDefaut($schema));
        $this->assertStringContainsString('un champ secret ne peut pas avoir de valeur par défaut', implode($erreurs));
        $this->assertSame(array_values(array_unique($erreurs)), $erreurs);
    }

    /** @return iterable<string, array{0: array, 1: string}> schéma refusé, chemin cité par le message */
    public static function endroitsRefuses(): iterable
    {
        yield from self::endroits(self::SECRET);
        yield 'autre option' => [self::objet(['a' => ['oneOf' => [['type' => 'array', 'x-navinum' => ['titre' => 'nom']]]]]), 'a.oneOf'];
    }

    /** @return iterable<string, array{0: array, 1: string}> */
    public static function endroitsRefusesAuxImages(): iterable
    {
        yield from self::endroits(self::IMAGE);
    }

    /** @return iterable<string, array{0: array, 1: string}> `$champ` déclaré à chaque endroit que Navinum ne lit pas */
    private static function endroits(array $champ): iterable
    {
        $avec = static fn (array $a, array $racine = []): array => ['type' => 'object', 'properties' => ['a' => $a]] + $racine;
        foreach (['oneOf', 'anyOf', 'allOf'] as $mot) {
            yield $mot => [$avec([$mot => [self::objet(['code' => $champ])]]), "a.$mot.code"];
        }
        foreach (['not', 'if', 'then', 'else', 'contains', 'propertyNames', 'additionalItems', 'unevaluatedProperties', 'unevaluatedItems'] as $mot) {
            yield $mot => [$avec([$mot => self::objet(['code' => $champ])]), "a.$mot.code"];
        }
        foreach (['patternProperties', 'dependencies', 'dependentSchemas'] as $mot) {
            yield $mot => [$avec(['type' => 'object', $mot => ['default' => self::objet(['code' => $champ])]]), "a.$mot.code"];
        }
        yield 'à la racine' => [$avec(['type' => 'string'], ['then' => self::objet(['code' => $champ])]), 'then.code'];
        yield 'règle qui appelle une définition' => [$avec(['oneOf' => [self::REF]], ['definitions' => ['code' => $champ]]), 'a.oneOf'];
        yield 'définition lue aussi à un endroit permis' => [self::objet(['a' => self::REF, 'b' => ['oneOf' => [self::REF]]], ['code' => $champ]), 'b.oneOf'];
        yield 'champs à côté d\'une référence' => [$avec(['$ref' => '#/definitions/fiche', 'properties' => ['code' => $champ]], ['definitions' => ['fiche' => ['type' => 'object']]]), 'a.code'];
        yield 'mot-clé inconnu (faute de frappe)' => [$avec(['type' => 'object', 'propreties' => ['code' => $champ]]), 'a.propreties.code'];
    }

    #[DataProvider('endroitsRefuses')]
    public function testDeclarationRefuseeAilleurs(array $schema, string $chemin): void
    {
        $erreurs = ConfigSchema::erreursDuSchema($schema);
        $this->assertCount(1, $erreurs, implode(' ; ', $erreurs));
        $this->assertStringStartsWith($chemin.' : « x-navinum » n\'est pas lu à cet endroit', $erreurs[0]);
    }

    /** #594 : un champ image déclaré là échapperait à la médiathèque ; même refus, même message. */
    #[DataProvider('endroitsRefusesAuxImages')]
    public function testChampImageRefuseAilleurs(array $schema, string $chemin): void
    {
        $erreurs = ConfigSchema::erreursDuSchema($schema);
        $this->assertCount(1, $erreurs, implode(' ; ', $erreurs));
        $this->assertStringStartsWith($chemin.' : « navinum-media » n\'est pas lu à cet endroit', $erreurs[0]);
    }

    /** #594 : à côté d'une `$ref`, `format` est ignoré : le champ ne serait pas une image. */
    public function testFormatImageACoteDUneReferenceRefuse(): void
    {
        $schema = self::objet(['a' => ['$ref' => '#/definitions/texte', 'format' => 'navinum-media']], ['texte' => ['type' => 'string']]);
        $this->assertSame(['a : « format » est ignoré à côté de « $ref », à placer dans la définition'], ConfigSchema::erreursDuSchema($schema));
    }

    /** Une règle sans option `x-navinum` reste permise, comme une définition que rien n'appelle. */
    public function testReglesSansOptionAcceptees(): void
    {
        $schema = self::objet(['a' => ['oneOf' => [['type' => 'string'], self::objet(['x' => ['type' => 'integer']])]]], ['code' => self::SECRET]);
        $this->assertSame([], ConfigSchema::erreursDuSchema($schema));
    }

    /** Une référence qui ne mène qu'à elle-même n'a pas de sens : refusée, jamais suivie sans fin. */
    public function testReferenceEnBoucleRefusee(): void
    {
        $schema = self::objet(['a' => ['$ref' => '#/definitions/x']], ['x' => ['$ref' => '#/definitions/y'], 'y' => ['$ref' => '#/definitions/x']]);
        $this->assertStringContainsString('ne peut pas être appliqué', implode(ConfigSchema::erreursDuSchema($schema)));
        $this->assertSame(['a' => 1], ConfigSchema::sansSecrets($schema, ['a' => 1]));
    }

    public function testEpreuveDeclareeParReference(): void
    {
        $element = self::objet(['nom' => ['type' => 'string'], 'solution' => ['$ref' => '#/definitions/solution'], 'indices' => ['$ref' => '#/definitions/indices']]);
        $schema = self::objet(
            ['duree' => ['type' => 'integer'], 'elements' => ['type' => 'array', 'items' => ['$ref' => '#/definitions/element']]],
            [
                'element' => $element,
                'solution' => ['type' => 'string', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => ['essais' => 2, 'duree' => '/duree']]],
                'indices' => ['type' => 'array', 'x-navinum' => ['secret' => true]],
            ],
        );
        $config = ['duree' => 40, 'elements' => [['nom' => 'a', 'solution' => 'x', 'indices' => ['i']]]];
        $this->assertTrue(Regles::declarees($schema));
        $epreuve = Regles::resoudre($schema, $config, '/elements');
        $this->assertSame([2, 40], [$epreuve['regles']['essais'] ?? null, $epreuve['regles']['duree'] ?? null]);
        $this->assertSame([['i']], $epreuve['regles']['indices']['textes']);
        $this->assertSame(['duree' => ['elements']], OngletsConfiguration::liens($schema), 'champs liés par l\'épreuve, dans le formulaire');
        $this->assertFalse(Regles::declarees(self::objet(['suite' => ['$ref' => '#']])), 'schéma récursif sans épreuve');
    }

    public function testRepartitionDeclareeParReference(): void
    {
        $schema = self::objet(
            ['parLieu' => ['type' => 'object', 'additionalProperties' => ['$ref' => '#/definitions/carnet']]],
            ['carnet' => ['type' => 'array', 'items' => ['type' => 'string'], 'x-navinum' => ['secret' => true, 'repartition' => ['absence' => 12]]]],
        );
        $this->assertSame(['elements' => ['/parLieu/a~1b/0' => 'A', '/parLieu/c/0' => 'C'], 'absence' => 12], Repartition::elements($schema, ['parLieu' => ['a/b' => ['A'], 'c' => ['C']]]));
    }

    public function testDecouvertesParReference(): void
    {
        $schema = static fn (string $parmi): array => self::objet(
            ['lieux' => ['type' => 'array', 'items' => ['$ref' => '#/definitions/lieu']], 'parNom' => ['type' => 'object', 'additionalProperties' => ['$ref' => '#/definitions/lieu']]],
            ['lieu' => self::objet(['id' => ['type' => 'string'], 'code' => self::SECRET])],
        ) + ['x-navinum' => ['decouvertes' => ['lieu.vu' => ['champ' => 'lieu', 'parmi' => $parmi]]]];
        $this->assertSame([], Decouvertes::erreurs($schema('/lieux/*/id')));
        $this->assertSame([], Decouvertes::erreurs($schema('/parNom/*/id')));
        $this->assertCount(1, Decouvertes::erreurs($schema('/lieux/*/code')), 'identifiants pris dans un champ secret');
        $this->assertCount(1, Decouvertes::erreurs($schema('/parNom/*/code')));
        $parRang = self::objet(['l' => ['type' => 'array', 'items' => [['type' => 'string'], self::SECRET]]]) + ['x-navinum' => ['decouvertes' => ['vu' => ['champ' => 'id', 'parmi' => '/l/*']]]];
        $this->assertCount(1, Decouvertes::erreurs($parRang), 'liste dont les éléments ont chacun leur schéma');
    }
}
