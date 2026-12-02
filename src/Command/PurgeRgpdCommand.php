<?php

namespace App\Command;

use App\Partie\Vocaux;
use App\Service\DonneesPersonnelles;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * Purge RGPD (#92), planifiée chaque nuit par Symfony Scheduler (src/Schedule.php, conteneur worker) : invités inactifs anonymisés, journaux d'envoi des
 * webhooks anciens supprimés. Durées : RGPD_INVITES_JOURS, RGPD_JOURNAUX_JOURS. Filet de sécurité des messages vocaux des
 * parties (#265) : ceux de plus de 6 heures sont effacés (Vocaux::CONSERVATION ; d'ordinaire, dès la fin de la partie).
 */
#[AsCommand(name: 'app:rgpd:purger', description: 'Anonymise les invités inactifs et supprime les journaux anciens (RGPD)')]
final class PurgeRgpdCommand
{
    public function __construct(private readonly DonneesPersonnelles $donnees, private readonly Vocaux $vocaux)
    {
    }

    public function __invoke(SymfonyStyle $io, #[Option('Montre ce qui serait purgé, sans rien modifier', name: 'dry-run')] bool $simuler = false): int
    {
        $bilan = $this->donnees->purger($simuler);
        $vocaux = $simuler ? 0 : $this->vocaux->purger();
        $io->success(\sprintf('%s : %d invité(s) inactif(s) anonymisé(s), %d journal(aux) d\'envoi supprimé(s), %d message(s) vocal(aux) effacé(s).',
            $simuler ? 'Simulation' : 'Purge faite', $bilan['invites'], $bilan['journaux'], $vocaux));

        return Command::SUCCESS;
    }
}
