<?php

namespace App\Validator;

use Symfony\Component\Validator\Constraint;

/** Lieu « Bientôt » d'une exposition en carte (#877) : un nom, une place sur son fond, et au besoin une phrase et un repère connu. */
#[\Attribute(\Attribute::TARGET_PROPERTY)]
final class BientotValide extends Constraint
{
    public const CHAMPS = ['nom', 'latitude', 'longitude', 'phrase', 'repere'];
    public const LONGUEURS = ['nom' => 60, 'phrase' => 120];

    public string $champ = 'Champ inconnu : « {{ champ }} ».';
    public string $nom = 'Donnez un nom au lieu « Bientôt », ou videz tous ses champs.';
    public string $texte = 'Un texte est attendu.';
    public string $tropLong = 'Ce texte est trop long ({{ limit }} caractères au plus).';
    public string $place = 'Donnez la latitude (de -90 à 90) et la longitude (de -180 à 180) du lieu « Bientôt ».';
    public string $horsDuFond = 'Ce lieu est en dehors du fond de la carte.';
    public string $repere = 'Repère inconnu : « {{ repere }} ».';
}
