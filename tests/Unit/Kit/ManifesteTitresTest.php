<?php

namespace App\Tests\Unit\Kit;

use App\Service\ConfigSchema;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * Garde-fou (#225) : chaque champ du `configSchema` des manifestes livrés a un `title`, le nom que le musée voit dans
 * le formulaire de l'admin et dans les messages d'erreur (règle du kit, docs/projet/kit-developpeur.md).
 */
class ManifesteTitresTest extends TestCase
{
    /** @return iterable<string, array{string}> */
    public static function manifestes(): iterable
    {
        $racine = \dirname(__DIR__, 3);
        $fichiers = [...glob($racine.'/interactifs/*/public/navinum.json') ?: [], ...glob($racine.'/public/interactifs/*/navinum.json') ?: []];
        foreach ($fichiers as $fichier) {
            yield substr($fichier, \strlen($racine) + 1) => [$fichier];
        }
    }

    #[DataProvider('manifestes')]
    public function testChaqueChampALeTitreQueVoitLeMusee(string $fichier): void
    {
        $manifeste = json_decode((string) file_get_contents($fichier), true, 512, \JSON_THROW_ON_ERROR);
        $schema = $manifeste['configSchema'] ?? null;
        $this->assertSame([], \is_array($schema) ? ConfigSchema::champsSansTitre($schema) : [], 'champs sans « title »');
    }

    public function testLesManifestesSontTrouves(): void
    {
        $this->assertGreaterThanOrEqual(5, iterator_count(self::manifestes()));
    }
}
