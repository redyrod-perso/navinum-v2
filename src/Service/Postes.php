<?php

namespace App\Service;

use App\Entity\Poste;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;

/**
 * Secret, enregistrement d'un écran et révocation des postes (#128). Le secret suit le modèle des clés d'intégration
 * ({@see ClesIntegration}) ; l'écran le reçoit dans un cookie en ouvrant un lien à usage unique ({@see PosteCourant}).
 */
final class Postes
{
    public const PREFIX = 'nvp1.';
    /** Durée d'un lien d'enregistrement. */
    public const LIEN_MINUTES = 10;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly ClockInterface $clock,
    ) {
    }

    /** Donne un nouveau secret au poste (l'ancien ne vaut plus) et le renvoie, à montrer une seule fois. */
    public function donnerSecret(Poste $poste): string
    {
        $secret = self::nouveauSecret();
        $poste->setSecretHash(hash('sha256', $secret));
        $this->em->flush();

        return $secret;
    }

    /** Donne un nouveau lien d'enregistrement (le précédent ne vaut plus) et renvoie son code, à montrer une seule fois. */
    public function donnerLien(Poste $poste): string
    {
        $code = bin2hex(random_bytes(24));
        $poste->setLien(hash('sha256', $code), $this->clock->now()->modify('+'.self::LIEN_MINUTES.' minutes'));
        $this->em->flush();

        return $code;
    }

    /** Poste que ce lien enregistrerait, sans l'utiliser ; null si le lien est inconnu, a expiré ou a déjà servi. */
    public function posteDuLien(string $code): ?Poste
    {
        $poste = $this->em->getRepository(Poste::class)->findOneBy(['lienHash' => hash('sha256', $code), 'revokedAt' => null]);

        return $poste?->getLienExpireAt() > $this->clock->now() ? $poste : null;
    }

    /**
     * Utilise le lien : le poste reçoit un nouveau secret (l'écran enregistré avant n'est plus reconnu), renvoyé pour le
     * cookie de l'écran. En une seule requête : ouvert deux fois en même temps, le lien ne sert qu'une fois.
     *
     * @return string|null null si le lien est inconnu, a expiré ou a déjà servi, ou si le poste est révoqué
     */
    public function enregistrer(string $code): ?string
    {
        $secret = self::nouveauSecret();
        $enregistres = $this->em->getConnection()->executeStatement(
            'UPDATE poste SET secret_hash = :secret, lien_hash = NULL, lien_expire_at = NULL, dernier_contact = :maintenant
             WHERE lien_hash = :lien AND lien_expire_at > :maintenant AND revoked_at IS NULL',
            ['secret' => hash('sha256', $secret), 'lien' => hash('sha256', $code), 'maintenant' => $this->clock->now()],
            ['maintenant' => Types::DATETIME_IMMUTABLE],
        );

        return 1 === $enregistres ? $secret : null;
    }

    private static function nouveauSecret(): string
    {
        return self::PREFIX.bin2hex(random_bytes(32));
    }

    public function revoquer(Poste $poste): void
    {
        $poste->revoquer($this->clock->now());
        $this->em->flush();
    }
}
