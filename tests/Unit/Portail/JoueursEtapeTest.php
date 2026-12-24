<?php

namespace App\Tests\Unit\Portail;

use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Portail\Portail;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** #602 : seul ou à plusieurs, d'après l'interactif (`x-navinum.joueurs`) et la configuration de l'étape (`joueursMax`). */
final class JoueursEtapeTest extends TestCase
{
    /** @return iterable<string, array{?array<string, mixed>, array<string, mixed>, ?string}> */
    public static function etapes(): iterable
    {
        yield 'rien de déclaré' => [null, [], null];
        yield 'seul ou à plusieurs' => [['min' => 1, 'max' => 6, 'seul' => true], [], "Seul ou à plusieurs, jusqu'à 6 joueurs"];
        yield 'maximum réduit par l\'étape' => [['min' => 1, 'max' => 6, 'seul' => true], ['joueursMax' => 4], "Seul ou à plusieurs, jusqu'à 4 joueurs"];
        yield 'jamais augmenté' => [['max' => 6, 'seul' => true], ['joueursMax' => 40], "Seul ou à plusieurs, jusqu'à 6 joueurs"];
        yield 'réduit à un seul joueur' => [['min' => 1, 'max' => 6, 'seul' => true], ['joueursMax' => 1], 'Se joue seul'];
        yield 'à plusieurs seulement' => [['min' => 2, 'max' => 6], [], 'De 2 à 6 joueurs'];
        yield 'nombre fixe' => [['min' => 4, 'max' => 4], [], 'À 4 joueurs'];
        yield 'minimum inconnu' => [['max' => 6], [], "À plusieurs, jusqu'à 6 joueurs"];
        yield 'étape seule à le dire' => [null, ['joueursMax' => 5], "À plusieurs, jusqu'à 5 joueurs"];
    }

    #[DataProvider('etapes')]
    public function testTexte(?array $joueurs, array $config, ?string $attendu): void
    {
        $interactif = (new Interactif())->setLibelle('Jeu');
        $interactif->setVariable(json_encode(['type' => 'object', 'properties' => ['joueursMax' => ['type' => 'integer']]] + (null === $joueurs ? [] : ['x-navinum' => ['joueurs' => $joueurs]])));
        $etape = (new Parcours())->setLibelle('Parcours')->addInteractif($interactif);
        self::assertInstanceOf(ParcoursInteractif::class, $etape);
        $etape->setConfig($config ?: null);

        self::assertSame($attendu, Portail::texteJoueurs(Portail::joueurs($etape)));
    }
}
