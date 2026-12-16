<?php

namespace App\Command;

use App\Sante\ReglagesProduction;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * Réglages de production (#474) : sort en erreur si un secret de signature est vide, trop court ou laissé à sa valeur
 * d'exemple. Lancée par `bin/deployer` à chaque déploiement ; aucune valeur n'est affichée.
 */
#[AsCommand(name: 'app:sante:reglages', description: 'Vérifie que les secrets de production sont propres au serveur')]
final class ReglagesProductionCommand
{
    public function __construct(private readonly ReglagesProduction $reglages)
    {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        if (!$this->reglages->concerne()) {
            $io->note('Contrôle des réglages fait en production seulement (APP_ENV=prod).');

            return Command::SUCCESS;
        }
        $problemes = $this->reglages->problemes();
        if ([] !== $problemes) {
            $io->error($problemes);

            return Command::FAILURE;
        }
        $io->success('Secrets de production propres au serveur.');

        return Command::SUCCESS;
    }
}
