<?php

namespace App\Tests\Functional;

use Symfony\Component\Yaml\Yaml;

/** Jeu de données « Passion peintres » (#739). */
class JeuPassionPeintresTest extends JeuPassionTestCase
{
    protected const JEU = 'passion-peintres';
    protected const PARCOURS = 'chefs-d-oeuvre';
    protected const THEMES = ['impressionnistes', 'vie-moderne', 'mer', 'portraits', 'secrets-d-atelier'];
    protected const NIVEAUX = 15;
    protected const SCENES = ['atelier' => 'facile', 'chambre' => 'facile', 'jatte' => 'facile', 'bohemienne' => 'facile', 'atelier-difficile' => 'difficile', 'folies' => 'difficile', 'canotiers' => 'difficile'];
    protected const SCENES_REPRISES = ['atelier', 'atelier-difficile'];
    protected const IMAGES_DES_ETAPES = ['quiz-des-peintres' => 'niveau-galette', 'tableaux-caches' => 'niveau-perle', 'le-faux-et-le-vrai' => 'chambre-original'];

    /** Les scènes de l'atelier restent celles du jeu des 7 différences : une correction là-bas doit être reportée ici. */
    public function testScenesDeLAtelierReprisesTellesQuelles(): void
    {
        $origine = Yaml::parseFile(\dirname(self::dossier()).'/sept-differences/jeu.yaml')['interactif']['differences']['configuration']['scenes'];
        $origine = array_column($origine, null, 'id');
        foreach (self::config(2)['scenes'] as $scene) {
            if (\in_array($scene['id'], self::SCENES_REPRISES, true)) {
                $this->assertEquals($origine[$scene['id']] + ['niveau' => 'facile'], $scene, $scene['id']);
            }
        }
    }

    /** Un tableau retouché est annoncé comme tel au joueur, dans son titre et son crédit. */
    public function testTableauxRetouchesAnnonces(): void
    {
        foreach (self::config(2)['scenes'] as $scene) {
            if (!\in_array($scene['id'], self::SCENES_REPRISES, true)) {
                $this->assertStringContainsString('tableau retouché', $scene['titre']);
                $this->assertStringContainsString('retouché par Navinum', $scene['credit']);
            }
        }
    }

    /** Dévoilement : de 75 % à 90 % de l'image à dévoiler, jamais plus, et sans jamais redescendre (demande du porteur, 28/12/2026). */
    public function testObjectifsDeDevoilement(): void
    {
        $objectifs = array_column(self::config(1)['niveaux'], 'objectif');
        $this->assertSame([75, 90], [min($objectifs), max($objectifs)]);
        $tries = $objectifs;
        sort($tries);
        $this->assertSame($tries, $objectifs);
    }
}
