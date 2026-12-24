<?php

namespace App\Validator;

use App\Entity\Exposition;
use App\Entity\Parcours;
use App\Repository\ExpositionRepository;
use Symfony\Component\Validator\Constraint;
use Symfony\Component\Validator\ConstraintValidator;
use Symfony\Component\Validator\Exception\UnexpectedTypeException;

final class ExpositionsNonPleinesValidator extends ConstraintValidator
{
    public function __construct(private readonly ExpositionRepository $expositions)
    {
    }

    public function validate(mixed $value, Constraint $constraint): void
    {
        if (!$constraint instanceof ExpositionsNonPleines) {
            throw new UnexpectedTypeException($constraint, ExpositionsNonPleines::class);
        }
        if (!$value instanceof Parcours) {
            throw new UnexpectedTypeException($value, Parcours::class);
        }
        foreach ($this->expositions->pleinesPour($value) as $exposition) {
            $this->context->buildViolation($constraint->message)
                ->setParameter('{{ exposition }}', $exposition->getLibelle())
                ->setParameter('{{ max }}', (string) Exposition::PARCOURS_MAX)
                ->atPath('expositions')
                ->addViolation();
        }
    }
}
