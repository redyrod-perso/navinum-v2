<?php

namespace App\Service;

use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\Routing\RouterInterface;

/**
 * Adresses absolues des images (#83) pour ce qui sort de Navinum : interactifs hébergés ailleurs, webhooks (n8n,
 * e-mails). Les entités gardent l'adresse relative (`/medias/…`), valable en ligne comme en réseau local.
 */
final class AdressesMedias
{
    public function __construct(
        private readonly RequestStack $requetes,
        private readonly RouterInterface $routeur,
    ) {
    }

    /** `/medias/x.webp` → `https://site/medias/x.webp` ; adresse déjà absolue ou vide : inchangée. */
    public function absolue(?string $adresse): ?string
    {
        if (null === $adresse || '' === $adresse || !str_starts_with($adresse, '/') || str_starts_with($adresse, '//')) {
            return '' === $adresse ? null : $adresse;
        }

        return $this->base().$adresse;
    }

    private function base(): string
    {
        $requete = $this->requetes->getMainRequest();
        if (null !== $requete) {
            return $requete->getSchemeAndHttpHost().$requete->getBasePath();
        }
        $contexte = $this->routeur->getContext();
        $port = 'https' === $contexte->getScheme() ? $contexte->getHttpsPort() : $contexte->getHttpPort();
        $defaut = 'https' === $contexte->getScheme() ? 443 : 80;

        return $contexte->getScheme().'://'.$contexte->getHost().($port !== $defaut ? ':'.$port : '').$contexte->getBaseUrl();
    }
}
