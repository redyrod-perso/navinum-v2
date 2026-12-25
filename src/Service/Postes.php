<?php

namespace App\Service;

use App\Entity\Poste;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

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
        private readonly SessionsDePoste $sessions,
    ) {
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
     * cookie de l'écran. En une seule requête : ouvert deux fois en même temps, le lien ne sert qu'une fois. Rien de
     * l'ancien écran ne survit : sa session se ferme, et les jeux qui y sont ouverts ne valent plus.
     *
     * @return string|null null si le lien est inconnu, a expiré ou a déjà servi, ou si le poste est révoqué
     */
    public function enregistrer(string $code): ?string
    {
        $secret = self::PREFIX.bin2hex(random_bytes(32));
        $id = $this->em->getConnection()->fetchOne(
            'UPDATE poste SET secret_hash = :secret, lien_hash = NULL, lien_expire_at = NULL, dernier_contact = :maintenant
             WHERE lien_hash = :lien AND lien_expire_at > :maintenant AND revoked_at IS NULL RETURNING id',
            ['secret' => hash('sha256', $secret), 'lien' => hash('sha256', $code), 'maintenant' => $this->clock->now()],
            ['maintenant' => Types::DATETIME_IMMUTABLE],
        );

        if (false === $id) {
            return null;
        }
        $this->em->getConnection()->executeStatement('UPDATE launch_token SET expires_at = :maintenant WHERE poste_id = :id AND expires_at > :maintenant',
            ['id' => $id, 'maintenant' => $this->clock->now()], ['maintenant' => Types::DATETIME_IMMUTABLE]);
        $poste = $this->em->find(Poste::class, Uuid::fromString($id));
        $this->em->refresh($poste);
        $this->fermerSession($poste);

        return $secret;
    }

    /** Ferme la session du joueur en place et prévient l'écran, qui revient à son accueil. */
    public function fermerSession(Poste $poste): void
    {
        $this->sessions->sousVerrou(fn (Fermetures $f) => $this->sessions->fermer($poste, $f));
    }

    public function revoquer(Poste $poste): void
    {
        $poste->revoquer($this->clock->now());
        $this->em->flush();
        $this->fermerSession($poste);
    }
}
