<?php

namespace App\Validator;

use Symfony\Component\Validator\Constraint;

/** Un parcours ne rejoint pas une exposition qui a déjà `Exposition::parcoursMax()` parcours (#598, #875). */
#[\Attribute(\Attribute::TARGET_CLASS)]
final class ExpositionsNonPleines extends Constraint
{
    public string $message = 'L\'exposition « {{ exposition }} » a déjà {{ max }} parcours, le maximum : retirez-en un avant d\'ajouter celui-ci.';

    public function getTargets(): string
    {
        return self::CLASS_CONSTRAINT;
    }
}
