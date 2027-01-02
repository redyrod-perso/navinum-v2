<?php

namespace App\Validator;

use Symfony\Component\Validator\Constraint;

/** Place d'un parcours sur une carte (#875) : latitude et longitude, les deux ou aucune, et un repère connu. */
#[\Attribute(\Attribute::TARGET_CLASS)]
final class LieuValide extends Constraint
{
    public string $incomplete = 'Donnez la latitude et la longitude, ou videz les deux.';
    public string $latitude = 'La latitude est un nombre de -90 à 90.';
    public string $longitude = 'La longitude est un nombre de -180 à 180.';
    public string $repere = 'Repère inconnu : « {{ repere }} ».';

    public function getTargets(): string
    {
        return self::CLASS_CONSTRAINT;
    }
}
