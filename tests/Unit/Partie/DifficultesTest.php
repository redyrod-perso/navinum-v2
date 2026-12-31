<?php

namespace App\Tests\Unit\Partie;

use App\Partie\Difficultes;
use App\Service\ConfigSchema;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Niveaux de difficulté au choix (#570) : déclaration normalisée, erreurs situées, niveaux proposés et par défaut. */
class DifficultesTest extends TestCase
{
    private const NIVEAUX = [
        ['id' => 'balade', 'nom' => ' Balade ', 'description' => 'Pour les familles.', 'duree' => 'environ 20 min', 'details' => ['Deux salles', 'Des indices en plus']],
        ['id' => 'enquete', 'nom' => 'Enquête'],
        ['id' => '3', 'nom' => 'Expert'],
    ];

    private static function schema(array $difficultes, array $proprietes = [], array $xNavinum = []): array
    {
        return ['type' => 'object', 'properties' => $proprietes, 'x-navinum' => ['difficultes' => $difficultes] + $xNavinum];
    }

    public function testDeclarationNormaliseeAvecSesDefauts(): void
    {
        $this->assertSame([
            'niveaux' => [
                ['id' => 'balade', 'nom' => 'Balade', 'description' => 'Pour les familles.', 'duree' => 'environ 20 min', 'details' => ['Deux salles', 'Des indices en plus'], 'optionnel' => false],
                ['id' => 'enquete', 'nom' => 'Enquête', 'description' => '', 'duree' => '', 'details' => [], 'optionnel' => false],
                ['id' => '3', 'nom' => 'Expert', 'description' => '', 'duree' => '', 'details' => [], 'optionnel' => false],
            ],
            'defaut' => 'balade',
            'champs' => ['proposes' => 'niveauxProposes', 'defaut' => 'niveauParDefaut'],
        ], Difficultes::declaration(self::schema(['niveaux' => self::NIVEAUX])));

        $declaration = Difficultes::declaration(self::schema(['niveaux' => self::NIVEAUX, 'defaut' => 'enquete', 'champs' => ['defaut' => 'niveauConseille']]));
        $this->assertSame('enquete', $declaration['defaut']);
        $this->assertSame(['proposes' => 'niveauxProposes', 'defaut' => 'niveauConseille'], $declaration['champs'], 'un seul champ renommé');
    }

    public function testSansDeclarationOuDeclarationRefusee(): void
    {
        $this->assertNull(Difficultes::declaration(null));
        $this->assertNull(Difficultes::declaration(['type' => 'object']));
        $this->assertNull(Difficultes::declaration(self::schema(['niveaux' => []])), 'déclaration refusée : pas de niveaux');
        $this->assertSame([], Difficultes::erreurs(['type' => 'object']));
        $this->assertSame([], Difficultes::erreurs(['type' => 'object', 'x-navinum' => ['vocal' => true]]));
        // Un jeu sans déclaration garde ses champs, quels que soient leurs noms
        $this->assertSame([], Difficultes::erreurs(['type' => 'object', 'properties' => [
            'difficultes' => ['type' => 'array', 'items' => ['type' => 'string', 'enum' => ['facile']]],
            'niveauxProposes' => ['type' => 'integer'],
        ]]));
    }

    /** Les interactifs livrés restent acceptés, dont celui qui a son propre champ de configuration `difficultes`. */
    public function testInteractifsLivresAcceptes(): void
    {
        $avecChampDifficultes = 0;
        foreach (glob(\dirname(__DIR__, 3).'/public/interactifs/*/navinum.json') ?: [] as $fichier) {
            $schema = json_decode((string) file_get_contents($fichier), true)['configSchema'] ?? [];
            $this->assertSame([], Difficultes::erreurs($schema), $fichier);
            if (isset($schema['properties']['difficultes'])) {
                ++$avecChampDifficultes;
                $this->assertNull(Difficultes::declaration($schema), $fichier.' : un champ de configuration n\'est pas une déclaration');
            }
        }
        $this->assertGreaterThan(0, $avecChampDifficultes, 'la malle à ranger a un champ « difficultes »');
    }

    public function testBornesAcceptees(): void
    {
        $niveau = static fn (int $i): array => ['id' => str_repeat('a', 29).$i, 'nom' => str_repeat('é', 40), 'description' => str_repeat('é', 200),
            'duree' => str_repeat('é', 30), 'details' => array_fill(0, 8, str_repeat('é', 160))];
        $this->assertSame([], Difficultes::erreurs(self::schema(['niveaux' => array_map($niveau, range(1, 2))])));
        $this->assertSame([], Difficultes::erreurs(self::schema(['niveaux' => array_map($niveau, range(1, 6)), 'champs' => []])));
    }

    /** @param list<string> $attendues début de chaque message */
    #[DataProvider('declarationsRefusees')]
    public function testDeclarationRefuseeAvecUnMessageSitue(mixed $difficultes, array $attendues): void
    {
        $schema = ['type' => 'object', 'properties' => [], 'x-navinum' => ['difficultes' => $difficultes]];
        $erreurs = Difficultes::erreurs($schema);
        $this->assertCount(\count($attendues), $erreurs, implode("\n", $erreurs));
        foreach ($attendues as $i => $debut) {
            $this->assertStringStartsWith('x-navinum.difficultes'.$debut, $erreurs[$i]);
        }
        $this->assertSame($erreurs, ConfigSchema::erreursDuSchema($schema), 'même contrôle à l\'import et dans l\'admin');
        $this->assertNull(Difficultes::declaration($schema));
    }

    public static function declarationsRefusees(): iterable
    {
        $n = static fn (array $premier): array => ['niveaux' => [$premier + ['id' => 'a', 'nom' => 'A'], ['id' => 'b', 'nom' => 'B']]];
        $serie = static fn (int $nombre): array => ['niveaux' => array_map(static fn (int $i): array => ['id' => "n$i", 'nom' => "N$i"], $nombre > 0 ? range(1, $nombre) : [])];

        yield 'null' => [null, [' : un objet']];
        yield 'liste' => [['a', 'b'], [' : un objet']];
        yield 'niveaux absents' => [['defaut' => 'a'], ['.niveaux :']];
        yield 'aucun niveau' => [$serie(0), ['.niveaux :']];
        yield 'un seul niveau' => [$serie(1), ['.niveaux :']];
        yield 'sept niveaux' => [$serie(7), ['.niveaux :']];
        yield 'niveaux nommés par leur clé' => [['niveaux' => ['a' => ['nom' => 'A'], 'b' => ['nom' => 'B']]], ['.niveaux :']];
        yield 'niveau qui n\'est pas un objet' => [['niveaux' => ['a', ['id' => 'b', 'nom' => 'B']]], ['.niveaux[0] :']];
        yield 'id absent' => [['niveaux' => [['nom' => 'A'], ['id' => 'b', 'nom' => 'B']]], ['.niveaux[0].id :']];
        yield 'id avec majuscule' => [$n(['id' => 'Facile']), ['.niveaux[0].id :']];
        yield 'id avec accent' => [$n(['id' => 'découverte']), ['.niveaux[0].id :']];
        yield 'id vide' => [$n(['id' => '']), ['.niveaux[0].id :']];
        yield 'id avec saut de ligne final' => [$n(['id' => "a\n"]), ['.niveaux[0].id :']];
        yield 'id trop long' => [$n(['id' => str_repeat('a', 31)]), ['.niveaux[0].id :']];
        yield 'id numérique' => [$n(['id' => 1]), ['.niveaux[0].id :']];
        yield 'id en double' => [$n(['id' => 'b']), ['.niveaux[1].id : le niveau « b »']];
        yield 'nom absent' => [['niveaux' => [['id' => 'a'], ['id' => 'b', 'nom' => 'B']]], ['.niveaux[0].nom :']];
        yield 'nom blanc' => [$n(['nom' => '  ']), ['.niveaux[0].nom :']];
        yield 'nom trop long' => [$n(['nom' => str_repeat('é', 41)]), ['.niveaux[0].nom :']];
        yield 'description trop longue' => [$n(['description' => str_repeat('é', 201)]), ['.niveaux[0].description :']];
        yield 'durée en nombre' => [$n(['duree' => 20]), ['.niveaux[0].duree :']];
        yield 'durée trop longue' => [$n(['duree' => str_repeat('é', 31)]), ['.niveaux[0].duree :']];
        yield 'détails en texte' => [$n(['details' => 'Deux salles']), ['.niveaux[0].details :']];
        yield 'neuf détails' => [$n(['details' => array_fill(0, 9, 'x')]), ['.niveaux[0].details :']];
        yield 'détail trop long et détail vide' => [$n(['details' => ['ok', str_repeat('é', 161), '']]), ['.niveaux[0].details[1] :', '.niveaux[0].details[2] :']];
        yield 'défaut hors liste' => [$n([]) + ['defaut' => 'c'], ['.defaut :']];
        yield 'optionnel en texte' => [$n(['optionnel' => 'oui']), ['.niveaux[0].optionnel :']];
        yield 'défaut optionnel' => [$n(['optionnel' => true]) + ['defaut' => 'a'], ['.defaut : le niveau par défaut ne peut pas être optionnel']];
        yield 'premier niveau optionnel, sans défaut' => [$n(['optionnel' => true]), ['.defaut :']];
        yield 'id en liste, niveau optionnel' => [$n(['id' => ['a'], 'optionnel' => true]), ['.niveaux[0].id :']];
        yield 'défaut null' => [$n([]) + ['defaut' => null], ['.defaut :']];
        yield 'champs en liste' => [$n([]) + ['champs' => ['niveaux']], ['.champs :']];
        yield 'champ au nom invalide' => [$n([]) + ['champs' => ['proposes' => 'mes niveaux', 'defaut' => '']], ['.champs.proposes :', '.champs.defaut :']];
        yield 'même champ deux fois' => [$n([]) + ['champs' => ['proposes' => 'niveau', 'defaut' => 'niveau']], ['.champs.defaut : le champ « niveau » a déjà']];
        yield 'champ d\'un autre réglage commun' => [$n([]) + ['champs' => ['defaut' => 'modeBorne']], ['.champs.defaut : le champ « modeBorne » a déjà']];
    }

    public function testChampDuBotDejaPris(): void
    {
        $bot = ['bot' => ['mode' => 'navigateur', 'noms' => ['Fusain'], 'niveaux' => ['facile']]];
        $this->assertSame([], Difficultes::erreurs(self::schema(['niveaux' => self::NIVEAUX], [], $bot)));
        $this->assertCount(1, Difficultes::erreurs(self::schema(['niveaux' => self::NIVEAUX, 'champs' => ['defaut' => 'niveauBot']], [], $bot)));
    }

    /** Champs réservés que le jeu déclare lui-même : même sens et niveaux connus, sinon refusés. */
    public function testChampsReservesDeclaresParLeJeu(): void
    {
        $erreurs = static fn (array $proprietes): array => Difficultes::erreurs(self::schema(['niveaux' => self::NIVEAUX], $proprietes));
        $proposes = ['type' => 'array', 'items' => ['type' => 'string', 'enum' => ['balade', 'enquete']]];
        $defaut = ['type' => 'string', 'enum' => ['balade', '3']];
        $this->assertSame([], $erreurs(['niveauxProposes' => $proposes, 'niveauParDefaut' => $defaut]));
        $this->assertSame([], $erreurs(['difficultes' => ['type' => 'integer']]), '« difficultes » n\'est pas réservé');

        foreach ([['type' => 'integer'], ['type' => 'array'], ['type' => 'array', 'items' => ['type' => 'string']], ['type' => 'string', 'enum' => ['balade']], true] as $autreSens) {
            $e = $erreurs(['niveauxProposes' => $autreSens]);
            $this->assertCount(1, $e, (string) json_encode($autreSens));
            $this->assertStringContainsString('« niveauxProposes » est réservé', $e[0]);
        }
        $this->assertStringContainsString('« niveauParDefaut » est réservé', $erreurs(['niveauParDefaut' => ['type' => 'string']])[0] ?? '');
        $this->assertStringContainsString('absents de « niveaux » (expert, 3)', $erreurs(['niveauParDefaut' => ['type' => 'string', 'enum' => ['balade', 'expert', 3]]])[0] ?? '', 'comparaison stricte');
    }

    public function testNiveauxProposesEtParDefaut(): void
    {
        $d = Difficultes::declaration(self::schema(['niveaux' => self::NIVEAUX, 'defaut' => 'enquete']));
        $tous = ['balade', 'enquete', '3'];

        $this->assertSame($tous, Difficultes::proposes([], $d), 'sans réglage : tous');
        $this->assertSame('enquete', Difficultes::defaut([], $d), 'sans réglage : défaut du manifeste');
        $this->assertSame(['balade', '3'], Difficultes::proposes(['niveauxProposes' => ['3', 'balade', 'inconnu']], $d), 'ordre de la déclaration, inconnus ignorés');
        $this->assertSame('3', Difficultes::defaut(['niveauxProposes' => ['3', 'balade'], 'niveauParDefaut' => '3'], $d));
        $this->assertSame('balade', Difficultes::defaut(['niveauxProposes' => ['3', 'balade']], $d), 'défaut du manifeste non proposé : premier proposé');
        $this->assertSame('balade', Difficultes::defaut(['niveauParDefaut' => 'inconnu'], $d), 'défaut réglé inconnu : premier proposé');
        $this->assertSame(['3'], Difficultes::proposes(['niveauxProposes' => ['3']], $d), 'un seul niveau proposé');
        foreach ([[], null, 'balade', ['inconnu'], [3]] as $sansEffet) {
            $this->assertSame($tous, Difficultes::proposes(['niveauxProposes' => $sansEffet], $d), (string) json_encode($sansEffet));
        }

        $renomme = Difficultes::declaration(self::schema(['niveaux' => self::NIVEAUX, 'champs' => ['proposes' => 'choix', 'defaut' => 'conseil']]));
        $this->assertSame(['enquete', '3'], Difficultes::proposes(['choix' => ['enquete', '3'], 'niveauxProposes' => ['balade']], $renomme));
        $this->assertSame('3', Difficultes::defaut(['choix' => ['enquete', '3'], 'conseil' => '3'], $renomme));
    }

    /** #760 : un niveau ajouté à un jeu déjà en ligne n'apparaît que là où la configuration le nomme. */
    public function testNiveauOptionnelProposeSeulementOuIlEstNomme(): void
    {
        $niveaux = self::NIVEAUX;
        $niveaux[2]['optionnel'] = true;
        $schema = self::schema(['niveaux' => $niveaux]);
        $this->assertSame([], Difficultes::erreurs($schema));
        $d = Difficultes::declaration($schema);

        foreach ([[], ['niveauxProposes' => null], ['niveauxProposes' => []], ['niveauxProposes' => ['inconnu']], ['niveauxProposes' => ['balade', 'enquete']]] as $config) {
            $this->assertSame(['balade', 'enquete'], Difficultes::proposes($config, $d), (string) json_encode($config));
            $this->assertFalse(Difficultes::valide('3', $config, $d));
            $this->assertSame('balade', Difficultes::defaut(['niveauParDefaut' => '3'] + $config, $d));
        }
        $this->assertSame(['balade', 'enquete', '3'], Difficultes::proposes(['niveauxProposes' => ['3', 'enquete', 'balade']], $d));
        $this->assertSame('3', Difficultes::defaut(['niveauxProposes' => ['balade', '3'], 'niveauParDefaut' => '3'], $d));
        $this->assertTrue(Difficultes::defautNonPropose(['niveauParDefaut' => '3'], $d), 'réglage à corriger : il n\'est pas proposé');
        $this->assertFalse(Difficultes::defautNonPropose([], $d));
    }

    public function testDefautNonPropose(): void
    {
        $d = Difficultes::declaration(self::schema(['niveaux' => self::NIVEAUX, 'defaut' => 'enquete']));
        foreach ([
            [[], false, 'sans réglage'],
            [['niveauxProposes' => ['balade', '3'], 'niveauParDefaut' => '3'], false, 'défaut proposé'],
            [['niveauxProposes' => ['balade', '3'], 'niveauParDefaut' => 'enquete'], true, 'défaut non proposé'],
            [['niveauxProposes' => ['balade', '3']], true, 'défaut du manifeste non proposé'],
            [['niveauxProposes' => [], 'niveauParDefaut' => 'balade'], false, 'liste vide : erreur du schéma, pas de celle-ci'],
            [['niveauxProposes' => 'balade'], false, 'mal formé : idem'],
            [['niveauxProposes' => [['balade'], 3], 'niveauParDefaut' => 'balade'], false, 'éléments mal formés : idem'],
            [['niveauParDefaut' => 'inconnu'], false, 'niveau inconnu : idem'],
            [['niveauParDefaut' => ['balade']], false, 'défaut mal formé : idem'],
        ] as [$config, $attendu, $cas]) {
            $this->assertSame($attendu, Difficultes::defautNonPropose($config, $d), $cas);
        }
    }

    public function testNiveauValide(): void
    {
        $d = Difficultes::declaration(self::schema(['niveaux' => self::NIVEAUX]));
        $config = ['niveauxProposes' => ['balade', '3']];
        $this->assertTrue(Difficultes::valide('balade', $config, $d));
        $this->assertTrue(Difficultes::valide('3', $config, $d));
        $this->assertTrue(Difficultes::valide('enquete', [], $d));
        foreach (['enquete', 'inconnu', '', null, 3, true, ['balade']] as $refuse) {
            $this->assertFalse(Difficultes::valide($refuse, $config, $d), (string) json_encode($refuse));
        }
    }
}
