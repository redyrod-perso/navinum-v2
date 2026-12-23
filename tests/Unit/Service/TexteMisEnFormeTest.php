<?php

namespace App\Tests\Unit\Service;

use App\Entity\Interactif;
use App\Service\ConfigSchema;
use App\Service\FormulaireConfiguration;
use App\Service\TexteMisEnForme;
use App\Service\TextesConfiguration;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** #578 : texte mis en forme (`navinum-texte`), liste blanche du serveur et recherche des champs dans une configuration. */
final class TexteMisEnFormeTest extends TestCase
{
    private const ID = '0193aaaa-bbbb-7ccc-8ddd-eeeeffff0001';
    private const HOSTILE = '<p onclick="alert(1)">a<script>alert(2)</script></p>';

    /** Mêmes entrées que la librairie (assets/lib/navinum-api/tests/texte.test.cjs). */
    public static function entrees(): iterable
    {
        foreach (json_decode((string) file_get_contents(__DIR__.'/../../Fixtures/textes-mis-en-forme.json'), true, flags: \JSON_THROW_ON_ERROR) as $c) {
            yield $c['nom'] => [$c['entree'], $c['attendu']];
        }
    }

    #[DataProvider('entrees')]
    public function testListeBlanche(string $entree, string $attendu): void
    {
        $this->assertSame($attendu, TexteMisEnForme::nettoyer($entree));
        $this->assertSame($attendu, TexteMisEnForme::nettoyer($attendu), 'un texte nettoyé ne change plus');
    }

    public function testImbricationDemesureeSansErreur(): void
    {
        $this->assertSame('x', TexteMisEnForme::brut(str_repeat('<b>', 6000).'x'));
        $this->assertStringContainsString('x', TexteMisEnForme::nettoyer(str_repeat('<ul><li>', 2000).'x'));
    }

    public function testImagesCitees(): void
    {
        $this->assertSame([self::ID], TexteMisEnForme::medias('<IMG data-media="'.strtoupper(self::ID).'" alt="a"><img data-media="'.self::ID.'" alt="b"><img data-media="x" alt="c">'));
        $this->assertSame([], TexteMisEnForme::medias('<script><img data-media="'.self::ID.'" alt="a"></script>'.self::ID));
    }

    private static function schema(array $champ = [], array $racine = []): array
    {
        return ['type' => 'object', 'properties' => [
            'accueil' => ['type' => 'string', 'title' => 'Accueil', 'format' => 'navinum-texte', 'maxLength' => 5] + $champ,
            'brut' => ['type' => 'string'],
            'ecrans' => ['type' => 'array', 'items' => ['$ref' => '#/definitions/ecran']],
            'parNom' => ['type' => 'object', 'additionalProperties' => ['type' => 'string', 'format' => 'navinum-texte']],
        ], 'definitions' => ['ecran' => ['type' => 'object', 'title' => 'Écran', 'properties' => [
            'texte' => ['type' => 'string', 'title' => 'Texte', 'format' => 'navinum-texte', 'x-navinum' => ['variables' => ['personnage' => 'Nom du personnage']]],
        ]]]] + $racine;
    }

    public function testNettoieChaqueChampDeclareEtRienDAutre(): void
    {
        $config = ['accueil' => self::HOSTILE, 'brut' => self::HOSTILE, 'ecrans' => [['texte' => self::HOSTILE]], 'parNom' => ['a' => self::HOSTILE]];
        $this->assertSame([], ConfigSchema::erreursDuSchema(self::schema()));
        $this->assertSame(
            ['accueil' => '<p>a</p>', 'brut' => self::HOSTILE, 'ecrans' => [['texte' => '<p>a</p>']], 'parNom' => ['a' => '<p>a</p>']],
            TextesConfiguration::nettoyer(self::schema(), $config),
        );
        // Clés « 0 », « 1 »… : PHP en fait une liste, le champ reste nettoyé
        $this->assertSame(['parNom' => ['<p>a</p>']], TextesConfiguration::nettoyer(self::schema(), ['parNom' => ['0' => self::HOSTILE]]));
    }

    public function testNettoieLesValeursParDefautATousLesNiveaux(): void
    {
        $schema = self::schema(['default' => self::HOSTILE]);
        $schema['properties']['ecrans']['default'] = [['texte' => self::HOSTILE]];
        $schema['definitions']['ecran']['default'] = ['texte' => self::HOSTILE];
        $propre = TextesConfiguration::nettoyerDefauts($schema);
        $this->assertSame('<p>a</p>', $propre['properties']['accueil']['default']);
        $this->assertSame([['texte' => '<p>a</p>']], $propre['properties']['ecrans']['default']);
        $this->assertSame(['texte' => '<p>a</p>'], $propre['definitions']['ecran']['default']);
    }

    public function testLongueurDuTexteSansSesBalises(): void
    {
        $this->assertSame([], ConfigSchema::validate(self::schema(), ['accueil' => '<p><strong>É&amp;tés</strong></p>']));
        $this->assertSame(['« Accueil » : au plus 5 caractère(s).'], ConfigSchema::messages(self::schema(), ['accueil' => '<p>Bonjour</p>']));
    }

    public function testErreursQueLeNettoyageCacherait(): void
    {
        $this->assertSame(
            ['« Texte » (Écran 1) : une image n’a pas de texte alternatif (ce qu’elle montre).', '« Texte » (Écran 1) : mot variable inconnu « {personage} ».'],
            ConfigSchema::messages(self::schema(), ['ecrans' => [['texte' => '{personnage} {personage}<img data-media="'.self::ID.'">']]]),
        );
        $this->assertSame([], ConfigSchema::messages(self::schema(), ['accueil' => '{x}']), 'champ sans mots déclarés : accolades libres');
        $this->assertStringContainsString('trop long', implode(ConfigSchema::messages(self::schema(), ['parNom' => ['a' => str_repeat('<p></p>', 3000)]])));
    }

    /** Le texte alternatif d'une image passe aussi par les mots variables à l'affichage. */
    public function testMotInconnuDansLeTexteAlternatif(): void
    {
        $texte = static fn (string $alt): array => ['ecrans' => [['texte' => '<img data-media="'.self::ID.'" alt="'.$alt.'">']]];
        $this->assertSame([], ConfigSchema::messages(self::schema(), $texte('Le port vu par {personnage}')));
        $this->assertStringContainsString('« {personage} »', implode(ConfigSchema::messages(self::schema(), $texte('Le port vu par {personage}'))));
    }

    /** Le nettoyage allonge un texte (`&` devient `&amp;`) : sa fin ne doit pas disparaître à l'enregistrement suivant. */
    public function testUnTexteLongNEstJamaisCoupe(): void
    {
        $long = str_repeat('é & è ', 2400).'fin';
        $this->assertLessThan(TexteMisEnForme::TAILLE_MAX, \strlen($long));
        $propre = TexteMisEnForme::nettoyer($long);
        $this->assertGreaterThan(TexteMisEnForme::TAILLE_MAX, \strlen($propre));
        $this->assertStringEndsWith('fin', $propre);
        $this->assertSame($propre, TexteMisEnForme::nettoyer($propre));
        $this->assertSame([['regle' => 'texteTaille', 'valeur' => TexteMisEnForme::TAILLE_MAX]], TexteMisEnForme::erreurs($long), 'refusé avant d\'être enregistré');
    }

    /** « navinum-texte » écrit avec des échappements JSON dans le schéma reste un texte à nettoyer. */
    public function testFormatEchappeDansLeSchema(): void
    {
        $interactif = (new Interactif())->setVariable('{"type":"object","properties":{"a":{"type":"string","format":"navinum\\u002dtexte"}}}');
        $interactif->setConfiguration(['a' => self::HOSTILE]);
        $this->assertSame(['a' => '<p>a</p>'], $interactif->getConfiguration());
    }

    /** Un champ que le serveur ne saurait pas trouver à coup sûr échapperait au nettoyage : le schéma est refusé. */
    #[DataProvider('schemasRefuses')]
    public function testDeclarationRefusee(array $schema, string $message): void
    {
        $this->assertStringContainsString($message, implode(' ; ', ConfigSchema::erreursDuSchema($schema)));
    }

    public static function schemasRefuses(): iterable
    {
        $texte = ['type' => 'string', 'format' => 'navinum-texte'];
        $objet = static fn (array $champ): array => ['type' => 'object', 'properties' => ['a' => $champ]];
        yield 'oneOf' => [$objet(['oneOf' => [['type' => 'integer'], $texte]]), 'pas dans une règle'];
        yield 'oneOf par une référence' => [$objet(['oneOf' => [['$ref' => '#/definitions/t']]]) + ['definitions' => ['t' => $texte]], 'pas dans une règle'];
        yield 'référence déjà vue hors de oneOf' => [['type' => 'object', 'properties' => ['a' => ['$ref' => '#/definitions/t'], 'b' => ['anyOf' => [['$ref' => '#/definitions/t']]]], 'definitions' => ['t' => $texte]], 'pas dans une règle'];
        yield 'then' => [['type' => 'object', 'properties' => [], 'if' => [], 'then' => $objet($texte)], 'pas dans une règle'];
        yield 'patternProperties' => [['type' => 'object', 'properties' => [], 'patternProperties' => ['^x' => $texte]], 'pas dans une règle'];
        yield 'prefixItems' => [['type' => 'object', 'properties' => ['l' => ['type' => 'array', 'prefixItems' => [$texte]]]], 'pas dans une règle'];
        yield 'type absent' => [$objet(['format' => 'navinum-texte']), 'de type « string »'];
        yield 'format à côté de $ref' => [$objet(['$ref' => '#/definitions/s', 'format' => 'navinum-texte']) + ['definitions' => ['s' => ['type' => 'string']]], 'à côté de « $ref »'];
        yield 'variables en liste' => [$objet($texte + ['x-navinum' => ['variables' => ['personnage']]]), 'x-navinum.variables'];
        yield 'nom de variable' => [$objet($texte + ['x-navinum' => ['variables' => ['mon nom' => 'x']]]), 'x-navinum.variables'];
        yield 'défaut : mot inconnu' => [$objet($texte + ['title' => 'T', 'default' => '{autre}', 'x-navinum' => ['variables' => ['nom' => 'Nom']]]), 'valeur par défaut de « T » : mot variable inconnu « {autre} »'];
        yield 'défaut : image sans texte alternatif' => [$objet($texte + ['default' => '<img data-media="'.self::ID.'">']), 'texte alternatif'];
    }

    public function testFormulaireDeLAdmin(): void
    {
        $formulaire = FormulaireConfiguration::schemaFormulaire(self::schema());
        $this->assertSame('textarea', $formulaire['properties']['accueil']['format']);
        $this->assertArrayNotHasKey('maxLength', $formulaire['properties']['accueil'], 'mesurée par le serveur, sans les balises');
        $this->assertSame(self::schema()['properties']['accueil']['maxLength'], $formulaire['properties']['accueil']['options']['longueurMax'], 'donnée à l\'éditeur, qui la mesure sans les balises (#580)');
        // Texte dans une définition ou une valeur libre : même éditeur
        $texte = ['type' => 'string', 'format' => 'navinum-texte'];
        $ailleurs = ['type' => 'object', 'properties' => ['a' => ['$ref' => '#/definitions/t'], 'b' => ['type' => 'object', 'additionalProperties' => $texte]], 'definitions' => ['t' => $texte]];
        $formulaire = FormulaireConfiguration::schemaFormulaire($ailleurs);
        $this->assertTrue($formulaire['definitions']['t']['options']['texteMisEnForme']);
        $this->assertTrue($formulaire['properties']['b']['additionalProperties']['options']['texteMisEnForme']);
        $this->assertTrue(TextesConfiguration::present($ailleurs));
        $this->assertFalse(TextesConfiguration::present(['type' => 'object', 'properties' => ['format' => ['type' => 'string', 'format' => 'textarea']]]));
        $liste = ['type' => 'object', 'properties' => ['l' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => ['t' => ['type' => 'string', 'format' => 'navinum-texte']]]]]];
        $index = FormulaireConfiguration::index(FormulaireConfiguration::schemaFormulaire($liste), [['id' => 'jeu', 'champs' => ['l']]], ['l' => [['t' => '<p>Un <strong>mot</strong></p>']]]);
        $this->assertSame('Un mot', $index[1]['texte'], 'recherche sans les balises');
    }
}
