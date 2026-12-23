<?php

namespace App\Validator;

use App\Portail\Scenes;
use Symfony\Component\Validator\Constraint;
use Symfony\Component\Validator\ConstraintValidator;
use Symfony\Component\Validator\Exception\UnexpectedTypeException;

final class SceneValideValidator extends ConstraintValidator
{
    public function __construct(private readonly Scenes $scenes)
    {
    }

    public function validate(mixed $value, Constraint $constraint): void
    {
        if (!$constraint instanceof SceneValide) {
            throw new UnexpectedTypeException($constraint, SceneValide::class);
        }
        if (null === $value) {
            return; // pas de scène : le portail en choisit une (image, sinon scène neutre)
        }
        foreach ($this->scenes->erreurs($value) as $champ => $message) {
            $violation = $this->context->buildViolation($message);
            if ('' !== $champ) {
                $violation->atPath($champ);
            }
            $violation->addViolation();
        }
    }
}
