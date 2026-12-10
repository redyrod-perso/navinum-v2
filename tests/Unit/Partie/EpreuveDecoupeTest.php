<?php

namespace App\Tests\Unit\Partie;

use PHPUnit\Framework\TestCase;

/**
 * Règles de l'épreuve rangées par classe dans `src/Partie/Epreuve/` (#368) : chaque fichier reste court (on sait où
 * ajouter une règle sans relire tout le reste) et aucune classe ne garde d'état (mode worker de FrankenPHP : rien de
 * propre à une requête ne survit dans le processus).
 */
final class EpreuveDecoupeTest extends TestCase
{
    private const DOSSIER = __DIR__.'/../../../src/Partie/Epreuve';

    public function testChaqueFichierResteCourt(): void
    {
        $fichiers = glob(self::DOSSIER.'/*.php') ?: [];
        $this->assertGreaterThanOrEqual(8, \count($fichiers));
        foreach ($fichiers as $fichier) {
            $this->assertLessThanOrEqual(300, \count(file($fichier)), basename($fichier).' : plus de 300 lignes, découper par règle');
        }
    }

    public function testAucuneClasseNeGardeDEtat(): void
    {
        foreach (glob(self::DOSSIER.'/*.php') ?: [] as $fichier) {
            $classe = new \ReflectionClass('App\\Partie\\Epreuve\\'.basename($fichier, '.php'));
            $this->assertTrue($classe->isFinal(), $classe->getName());
            $this->assertSame([], $classe->getProperties(), $classe->getName().' : propriété interdite (mode worker)');
            foreach ($classe->getMethods() as $methode) {
                $this->assertTrue($methode->isStatic(), $classe->getName().'::'.$methode->getName().' : fonction pure attendue');
            }
        }
    }
}
