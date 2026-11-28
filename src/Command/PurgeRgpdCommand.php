<?php

namespace App\Command;

use App\Service\DonneesPersonnelles;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * Purge RGPD (#92), planifiée chaque nuit par Symfony Scheduler (src/Schedule.php, conteneur worker) : invités inactifs anonymisés, journaux d'envoi des
 * webhooks anciens supprimés. Durées : RGPD_INVITES_JOURS, RGPD_JOURNAUX_JOURS.
 */
#[AsCommand(name: 'app:rgpd:purger', description: 'Anonymise les invités inactifs et supprime les journaux anciens (RGPD)')]
final class PurgeRgpdCommand
{
    public function __construct(private readonly DonneesPersonnelles $donnees)
    {
    }

    public function __invoke(SymfonyStyle $io, #[Option('Montre ce qui serait purgé, sans rien modifier', name: 'dry-run')] bool $simuler = false): int
    {
        $bilan = $this->donnees->purger($simuler);
        $io->success(\sprintf('%s : %d invité(s) inactif(s) anonymisé(s), %d journal(aux) d\'envoi supprimé(s).',
            $simuler ? 'Simulation' : 'Purge faite', $bilan['invites'], $bilan['journaux']));

        return Command::SUCCESS;
    }
}
