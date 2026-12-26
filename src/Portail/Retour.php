<?php

namespace App\Portail;

use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Adresse de retour après une connexion ou un nouveau mot de passe (#89, #90) : un chemin de ce site, ou une page du
 * sous-domaine des interactifs (#118, `INTERACTIFS_URL`), jamais une autre adresse (pas de redirection ouverte). L'écran de
 * connexion n'est pas une destination : une adresse qui y mène est remplacée par son propre `retour` (#688).
 * Même règle dans le navigateur : `assets/portail/connexion.js`.
 */
final class Retour
{
    public function __construct(#[Autowire('%env(INTERACTIFS_URL)%')] private readonly string $interactifsUrl)
    {
    }

    public function nettoyer(mixed $retour): ?string
    {
        // Adresses emboîtées : chaque niveau code de nouveau le suivant, d'où la longueur admise au départ
        $retour = $this->verifier($retour, 4000);
        while (null !== $retour && preg_match('#^/connexion(?:[/?\#]|$)#', $retour)) {
            parse_str((string) parse_url($retour, \PHP_URL_QUERY), $parametres);
            $retour = $this->verifier($parametres['retour'] ?? null, 4000);
        }

        return $this->verifier($retour, 1000);
    }

    private function verifier(mixed $retour, int $longueur): ?string
    {
        if (!\is_string($retour) || '' === $retour || \strlen($retour) > $longueur || str_contains($retour, '\\') || preg_match('/[\x00-\x1f\s]/', $retour)) {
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
