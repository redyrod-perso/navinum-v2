<?php

namespace App\Tests\Unit\JeuxDeDonnees;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Yaml\Yaml;

/**
 * WorldTrip (#809) : dans chaque grande ville, la dernière mission de chaque niveau finit devant un monument que la photo
 * souvenir montre derrière le groupe (`photo.fonds` du plan). Une ville ajoutée au jeu de données est vérifiée sans rien ajouter ici.
 */
class PhotoDeFinDeNiveauTest extends TestCase
{
    /** Pas la place de reculer (ruelle en escalier) : la photo garde sa place habituelle. */
    private const SANS_FOND = ['marseille/montee-des-accoules'];

    public function testLaDerniereMissionDeChaqueNiveauAUnFond(): void
    {
        $racine = \dirname(__DIR__, 3);
        $verifies = 0;
        foreach (Yaml::parseFile($racine . '/data/jeux/worldtrip/jeu.yaml')['parcours'] as $cle => $parcours) {
            foreach ($parcours['interactifs'] ?? [] as $interactif) {
                foreach ($interactif['config']['destinations'] ?? [] as $destination) {
                    $derniers = [];
                    foreach ($destination['missions'] ?? [] as $mission) {
                        foreach ($mission['niveaux'] ?? [] as $niveau) {
                            $derniers[$niveau] = end($mission['etapes'])['emplacement'] ?? $mission['pnj']; // là où le jeu prend la photo
                        }
                    }
                    foreach ($derniers as $niveau => $pnj) {
                        [$scene, $emplacement] = explode('/', $pnj);
                        $plan = json_decode((string) file_get_contents("$racine/interactifs/worldtrip/src/scenes/$scene/plan.json"), true, 512, \JSON_THROW_ON_ERROR);
                        if (!isset($plan['quartiers'], $plan['photo']) || \in_array($pnj, self::SANS_FOND, true)) {
                            continue;
                        }
                        self::assertArrayHasKey($emplacement, $plan['photo']['fonds'] ?? [], "$cle, $niveau : photo.fonds de la scène $scene");
                        ++$verifies;
                    }
                }
            }
        }
        self::assertGreaterThanOrEqual(7, $verifies);
    }
}
