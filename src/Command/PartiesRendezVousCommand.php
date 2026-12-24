<?php

namespace App\Command;

use App\Partie\RendezVousProgrammes;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * Rendez-vous programmés (#501) : ouvre les parties dont c'est l'heure. Planifiée toutes les
 * RendezVousProgrammes::INTERVALLE secondes (`src/Schedule.php`).
 */
#[AsCommand(name: 'app:parties:rendez-vous', description: 'Ouvre les parties des rendez-vous programmés dont c\'est l\'heure')]
final class PartiesRendezVousCommand extends Command
{
    public function __construct(private readonly RendezVousProgrammes $rendezVous)
    {
        parent::__construct();
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $ouvertes = $this->rendezVous->suivre();
        $output->writeln(\sprintf('%d partie(s) de rendez-vous ouverte(s).', $ouvertes), OutputInterface::VERBOSITY_VERBOSE);

        return Command::SUCCESS;
    }
}
