<?php

namespace App\Portail;

use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Adresse de retour après une connexion ou un nouveau mot de passe (#89, #90) : un chemin de ce site, ou une page du
 * sous-domaine des interactifs (#118, `INTERACTIFS_URL`), jamais une autre adresse (pas de redirection ouverte).
 */
final class Retour
{
    public function __construct(#[Autowire('%env(INTERACTIFS_URL)%')] private readonly string $interactifsUrl)
    {
    }

    public function nettoyer(mixed $retour): ?string
    {
        if (!\is_string($retour) || '' === $retour || \strlen($retour) > 1000 || str_contains($retour, '\\') || preg_match('/[\x00-\x1f\s]/', $retour)) {
            return null;
        }
        if (str_starts_with($retour, '/')) {
            return str_starts_with($retour, '//') ? null : $retour;
        }

        return $this->estInteractif($retour) ? $retour : null;
    }

    /** L'adresse absolue désigne-t-elle le sous-domaine des interactifs (même schéma, hôte et port) ? */
    public function estInteractif(string $url): bool
    {
        return null !== ($origine = self::origine($url)) && $origine === self::origine($this->interactifsUrl);
    }

    /** Origine `schéma://hôte[:port]` d'une adresse http(s) absolue, sans identifiants ; null sinon. */
    private static function origine(string $url): ?string
    {
        $p = parse_url($url);
        if (!\is_array($p) || !\in_array(strtolower($p['scheme'] ?? ''), ['http', 'https'], true) || '' === ($p['host'] ?? '')
            || isset($p['user']) || isset($p['pass'])) {
            return null;
        }

        return strtolower($p['scheme']).'://'.strtolower($p['host']).(isset($p['port']) ? ':'.$p['port'] : '');
    }
}
