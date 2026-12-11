<?php

namespace App\Avatar;

use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/**
 * Choisit l'analyseur de portrait (#405) : Cloudflare Workers AI si un compte et un jeton sont configurés
 * (`CLOUDFLARE_AI_COMPTE`, `CLOUDFLARE_AI_JETON`, dans `.env.local` ou `.env.prod.local`, jamais dans le dépôt), sinon
 * l'analyseur désactivé. Les modèles sont un réglage (`AVATAR_ANALYSE_MODELES`, le premier puis les secours).
 */
final class AnalyseurPortraitFabrique
{
    public function __construct(
        private readonly HttpClientInterface $http,
        private readonly LoggerInterface $logger,
        #[Autowire('%env(default::CLOUDFLARE_AI_COMPTE)%')] private readonly ?string $compte,
        #[Autowire('%env(default::CLOUDFLARE_AI_JETON)%')] private readonly ?string $jeton,
        #[Autowire('%env(default::AVATAR_ANALYSE_MODELES)%')] private readonly ?string $modeles,
    ) {
    }

    public function creer(): AnalyseurPortrait
    {
        $modeles = array_values(array_filter(array_map('trim', explode(',', (string) $this->modeles))));
        if ('' === trim((string) $this->compte) || '' === trim((string) $this->jeton) || [] === $modeles) {
            return new AnalyseurPortraitDesactive();
        }

        return new AnalyseurPortraitCloudflare($this->http, $this->logger, trim((string) $this->compte), trim((string) $this->jeton), $modeles);
    }
}
