<?php

namespace App\Tests\Unit\JeuxDeDonnees;

use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Yaml\Yaml;

/**
 * Un organisateur ou une médaille appartient à un seul jeu : le même nom dans deux jeux livrés empêcherait de charger le
 * second à côté du premier (#738). Les tests d'un jeu, qui le chargent seul, ne le voient pas.
 */
class NomsUniquesTest extends TestCase
{
    #[TestWith(['organisateur'])]
    #[TestWith(['medaille'])]
    public function testDeuxJeuxLivresNeSePartagentPasUnNom(string $section): void
    {
        $jeux = [];
        foreach (glob(\dirname(__DIR__, 3).'/data/jeux/*/jeu.yaml') ?: [] as $fichier) {
            foreach (Yaml::parseFile($fichier)[$section] ?? [] as $element) {
                $jeux[$element['libelle']][] = basename(\dirname($fichier));
            }
        }

        $this->assertNotSame([], $jeux);
        $this->assertSame([], array_filter($jeux, static fn (array $noms): bool => \count($noms) > 1));
    }
}
