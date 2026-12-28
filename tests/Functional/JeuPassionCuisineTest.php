<?php

namespace App\Tests\Functional;

/** Jeu de données « Passion cuisine » (#409). */
class JeuPassionCuisineTest extends JeuPassionTestCase
{
    protected const JEU = 'passion-cuisine';
    protected const PARCOURS = 'a-table';
    protected const THEMES = ['produits', 'recettes', 'gestes'];
    protected const NIVEAUX = 8;
    protected const SCENES = ['laitiere' => 'facile', 'marchande' => 'difficile'];
    protected const IMAGES_DES_ETAPES = ['quiz-du-chef' => 'marche', 'table-des-peintres' => 'niveau-cezanne', 'coup-d-oeil-du-chef' => 'laitiere-original'];
}
