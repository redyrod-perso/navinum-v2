<?php

namespace App\Validator;

use App\Entity\Exposition;
use App\Portail\Cartes;
use Symfony\Component\Validator\Constraint;
use Symfony\Component\Validator\ConstraintValidator;
use Symfony\Component\Validator\Exception\UnexpectedTypeException;

final class BientotValideValidator extends ConstraintValidator
{
    public function __construct(private readonly Cartes $cartes)
    {
    }

    public function validate(mixed $value, Constraint $constraint): void
    {
        if (!$constraint instanceof BientotValide) {
            throw new UnexpectedTypeException($constraint, BientotValide::class);
        }
        if (null === $value) {
            return;
        }
        if (!\is_array($value)) {
            throw new UnexpectedTypeException($value, 'array');
        }
        foreach (array_diff(array_keys($value), BientotValide::CHAMPS) as $champ) {
            $this->refuser($constraint->champ, (string) $champ, ['{{ champ }}' => (string) $champ]);
        }
        foreach (['nom', 'phrase', 'repere'] as $champ) {
            $texte = $value[$champ] ?? null;
            if (null !== $texte && !\is_string($texte)) {
                $this->refuser($constraint->texte, $champ);

                return;
            }
            if (isset(BientotValide::LONGUEURS[$champ]) && mb_strlen((string) $texte) > BientotValide::LONGUEURS[$champ]) {
                $this->refuser($constraint->tropLong, $champ, ['{{ limit }}' => (string) BientotValide::LONGUEURS[$champ]]);
            }
        }
        if (!isset($value['nom'])) {
            $this->refuser($constraint->nom, 'nom');
        }
        if (isset($value['repere']) && null === $this->cartes->repere($value['repere'])) {
            $this->refuser($constraint->repere, 'repere', ['{{ repere }}' => $value['repere']]);
        }
        foreach (['latitude' => 90, 'longitude' => 180] as $champ => $max) {
            $nombre = $value[$champ] ?? null;
            // Écrit ainsi pour refuser aussi NAN et les infinis
            if (!(\is_int($nombre) || \is_float($nombre)) || !(abs($nombre) <= $max)) {
                $this->refuser($constraint->place, $champ);

                return;
            }
        }
        $exposition = $this->context->getObject();
        if ($exposition instanceof Exposition && $exposition->estEnCarte() && null !== $this->cartes->fond($exposition->getFondCarte())
            && !$this->cartes->place($exposition->getFondCarte(), (float) $value['latitude'], (float) $value['longitude'])) {
            $this->refuser($constraint->horsDuFond, 'latitude');
        }
    }

    /** @param array<string, string> $valeurs */
    private function refuser(string $message, string $champ, array $valeurs = []): void
    {
        $this->context->buildViolation($message)->setParameters($valeurs)->atPath("[$champ]")->addViolation();
    }
}
