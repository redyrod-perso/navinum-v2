<?php

namespace App\Incidents;

use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Journal des incidents des interactifs (#546) : canal Monolog `incidents`, une ligne JSON par incident, dans un
 * fichier à part (`var/log/incidents-AAAA-MM-JJ.log`). Aucune donnée personnelle : voir {@see \App\Controller\Api\IncidentsController}.
 */
class JournalIncidents
{
    public function __construct(
        #[Autowire(service: 'monolog.logger.incidents')] private readonly LoggerInterface $logger,
    ) {
    }

    /** @param array<string, mixed> $champs */
    public function noter(string $message, array $champs): void
    {
        $this->logger->info($message, $champs);
    }
}
