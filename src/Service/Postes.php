<?php

namespace App\Service;

use App\Entity\Poste;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;

/** Secret et révocation des postes (#128), sur le modèle des clés d'intégration ({@see ClesIntegration}). */
final class Postes
{
    public const PREFIX = 'nvp1.';

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ClockInterface $clock,
    ) {
    }

    /** Donne un nouveau secret au poste (l'ancien ne vaut plus) et le renvoie, à montrer une seule fois. */
    public function donnerSecret(Poste $poste): string
    {
        $secret = self::PREFIX.bin2hex(random_bytes(32));
        $poste->setSecretHash(hash('sha256', $secret));
        $this->em->flush();

        return $secret;
    }

    public function revoquer(Poste $poste): void
    {
        $poste->revoquer($this->clock->now());
        $this->em->flush();
    }
}
