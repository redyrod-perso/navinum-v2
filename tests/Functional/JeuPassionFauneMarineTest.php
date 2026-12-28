<?php

namespace App\Tests\Functional;

/** Jeu de données « Passion faune marine » (#738). */
class JeuPassionFauneMarineTest extends JeuPassionTestCase
{
    protected const JEU = 'passion-faune-marine';
    protected const PARCOURS = 'sous-la-surface';
    protected const THEMES = ['geants', 'abysses', 'recifs', 'survie', 'nous'];
    protected const NIVEAUX = 15;
    protected const SCENES = ['crustaces' => 'facile', 'nus' => 'facile', 'ange' => 'facile', 'anemones' => 'difficile', 'goelands' => 'difficile', 'huile' => 'difficile'];
    protected const IMAGES_DES_ETAPES = ['quiz-des-profondeurs' => 'affiche-tortue', 'tresors-de-la-mer' => 'niveau-gamochonia', 'oeil-de-poisson' => 'ange-original'];
}
