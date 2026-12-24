<?php

namespace App\Validator;

use Symfony\Component\Validator\Constraint;

/** Scène du portail (#597) : format et images contrôlés par `App\Portail\Scenes`, une violation par champ. */
#[\Attribute(\Attribute::TARGET_PROPERTY)]
final class SceneValide extends Constraint
{
}
