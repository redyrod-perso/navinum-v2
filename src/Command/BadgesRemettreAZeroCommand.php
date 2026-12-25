<?php

namespace App\Command;

use App\Service\Badges;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Remise à zéro des badges prêtés aux visiteurs (#5), planifiée chaque nuit (`src/Schedule.php`). */
#[AsCommand(name: 'app:badges:remettre-a-zero', description: 'Détache les badges prêtés aux visiteurs avant la dernière nuit')]
final class BadgesRemettreAZeroCommand
{
    public function __construct(private readonly Badges $badges)
    {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->success(\sprintf('%d badge(s) remis à zéro.', $this->badges->remettreAZeroDeLaNuit()));

        return Command::SUCCESS;
    }
}
