<?php

namespace App\Command;

use App\Partie\Abandons;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * Parties abandonnées (#532) : clôt celles dont tous les joueurs humains sont partis depuis plus que le délai de retour.
 * Planifiée toutes les Abandons::INTERVALLE secondes (`src/Schedule.php`).
 */
#[AsCommand(name: 'app:parties:abandons', description: 'Clôt les parties dont tous les joueurs sont partis depuis plus que le délai de retour')]
final class PartiesAbandonsCommand extends Command
{
    public function __construct(private readonly Abandons $abandons)
    {
        parent::__construct();
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $closes = $this->abandons->suivre();
        $output->writeln(\sprintf('%d partie(s) abandonnée(s) close(s).', $closes), OutputInterface::VERBOSITY_VERBOSE);

        return Command::SUCCESS;
    }
}
