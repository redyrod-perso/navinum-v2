<?php

namespace App\Validator;

use App\Entity\Parcours;
use App\Portail\Cartes;
use Symfony\Component\Validator\Constraint;
use Symfony\Component\Validator\ConstraintValidator;
use Symfony\Component\Validator\Exception\UnexpectedTypeException;

final class LieuValideValidator extends ConstraintValidator
{
    public function __construct(private readonly Cartes $cartes)
    {
    }

    public function validate(mixed $value, Constraint $constraint): void
    {
        if (!$constraint instanceof LieuValide) {
            throw new UnexpectedTypeException($constraint, LieuValide::class);
        }
        if (!$value instanceof Parcours) {
            throw new UnexpectedTypeException($value, Parcours::class);
        }
        [$latitude, $longitude, $repere] = [$value->getLatitude(), $value->getLongitude(), $value->getRepere()];
        if ((null === $latitude) !== (null === $longitude)) {
            $this->context->buildViolation($constraint->incomplete)->atPath(null === $latitude ? 'latitude' : 'longitude')->addViolation();
        }
        // Écrit ainsi pour refuser aussi NAN et les infinis
        if (null !== $latitude && !(abs($latitude) <= 90)) {
            $this->context->buildViolation($constraint->latitude)->atPath('latitude')->addViolation();
        }
        if (null !== $longitude && !(abs($longitude) <= 180)) {
            $this->context->buildViolation($constraint->longitude)->atPath('longitude')->addViolation();
        }
        if (null !== $repere && null === $this->cartes->repere($repere)) {
            $this->context->buildViolation($constraint->repere)->setParameter('{{ repere }}', $repere)->atPath('repere')->addViolation();
        }
    }
}
