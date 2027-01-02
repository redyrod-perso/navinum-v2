<?php

namespace App\Validator;

use Symfony\Component\Validator\Constraint;

/**
 * Affichage d'une exposition (#875) : en carte, il lui faut un fond connu ; de retour en chemin, pas plus de parcours que le
 * chemin n'en montre. Une exposition déjà en chemin qui en a plus (données d'avant la règle) reste modifiable.
 */
#[\Attribute(\Attribute::TARGET_CLASS)]
final class AffichagePossible extends Constraint
{
    public string $sansFond = 'Choisissez le fond de la carte.';
    public string $fondInconnu = 'Fond de carte inconnu : « {{ fond }} ».';
    public string $tropDeParcours = 'Cette exposition a {{ nombre }} parcours et le chemin en montre {{ max }} au plus : retirez-en avant de quitter la carte.';

    public function getTargets(): string
    {
        return self::CLASS_CONSTRAINT;
    }
}
