<?php

namespace App\Validator;

use App\Entity\Exposition;
use App\Portail\Cartes;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Validator\Constraint;
use Symfony\Component\Validator\ConstraintValidator;
use Symfony\Component\Validator\Exception\UnexpectedTypeException;

final class AffichagePossibleValidator extends ConstraintValidator
{
    public function __construct(private readonly Cartes $cartes, private readonly EntityManagerInterface $em)
    {
    }

    public function validate(mixed $value, Constraint $constraint): void
    {
        if (!$constraint instanceof AffichagePossible) {
            throw new UnexpectedTypeException($constraint, AffichagePossible::class);
        }
        if (!$value instanceof Exposition) {
            throw new UnexpectedTypeException($value, Exposition::class);
        }
        $fond = $value->getFondCarte();
        if (null !== $fond && null === $this->cartes->fond($fond)) {
            $this->context->buildViolation($constraint->fondInconnu)->setParameter('{{ fond }}', $fond)->atPath('fondCarte')->addViolation();
        } elseif (null === $fond && $value->estEnCarte()) {
            $this->context->buildViolation($constraint->sansFond)->atPath('fondCarte')->addViolation();
        }
        // Seul le passage de la carte au chemin est refusé ; l'affichage d'avant est celui lu en base
        $avant = $this->em->getUnitOfWork()->getOriginalEntityData($value)['affichage'] ?? null;
        $nombre = Exposition::CARTE === $avant && !$value->estEnCarte() ? $value->getParcours()->count() : 0;
        if ($nombre > $value->parcoursMax()) {
            $this->context->buildViolation($constraint->tropDeParcours)
                ->setParameter('{{ nombre }}', (string) $nombre)->setParameter('{{ max }}', (string) $value->parcoursMax())
                ->atPath('affichage')->addViolation();
        }
    }
}
