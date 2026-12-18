<?php

namespace App\Partie;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\IpUtils;
use Symfony\Component\RateLimiter\RateLimiterFactory;

/**
 * Entrée dans un groupe par son code (#105, #496) : les codes inconnus sont comptés par visiteur, par adresse et en tout
 * (limiteurs `code_groupe_echecs_*`). Au-delà, l'entrée par code est refusée pendant un moment, même avec un bon code.
 * Une adresse IPv6 compte pour son préfixe /64 (un seul abonné en a des milliers).
 *
 * Sans état (mode worker) : les compteurs sont dans le stockage des limiteurs.
 */
final class TentativesCode
{
    public function __construct(
        #[Autowire(service: 'limiter.code_groupe_echecs_visiteur')] private readonly RateLimiterFactory $parVisiteur,
        #[Autowire(service: 'limiter.code_groupe_echecs_ip')] private readonly RateLimiterFactory $parAdresse,
        #[Autowire(service: 'limiter.code_groupe_echecs')] private readonly RateLimiterFactory $enTout,
    ) {
    }

    /** Clé d'une adresse pour les limiteurs : l'adresse IPv4, ou le préfixe /64 d'une adresse IPv6. */
    public static function cleAdresse(?string $ip): string
    {
        if (null === $ip || '' === $ip) {
            return 'inconnue';
        }

        return str_contains($ip, ':') ? IpUtils::anonymize($ip, 0, 8) : $ip;
    }

    /** Vrai si trop de codes inconnus ont été essayés (par ce visiteur, depuis cette adresse ou en tout). */
    public function bloque(string $visiteur, ?string $ip): bool
    {
        foreach ($this->limiteurs($visiteur, $ip) as $limiteur) {
            if (0 === $limiteur->consume(0)->getRemainingTokens()) {
                return true;
            }
        }

        return false;
    }

    /** Compte un code inconnu. */
    public function echec(string $visiteur, ?string $ip): void
    {
        foreach ($this->limiteurs($visiteur, $ip) as $limiteur) {
            $limiteur->consume();
        }
    }

    /** @return list<\Symfony\Component\RateLimiter\LimiterInterface> */
    private function limiteurs(string $visiteur, ?string $ip): array
    {
        return [
            $this->parVisiteur->create($visiteur),
            $this->parAdresse->create(self::cleAdresse($ip)),
            $this->enTout->create('tous'),
        ];
    }
}
