<?php

namespace App\Command;

use App\Portail\EnCeMoment;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * Présence du portail (#400) : relit les abonnés du canal de présence et publie les nombres s'ils ont changé.
 * Planifiée toutes les EnCeMoment::RAFRAICHISSEMENT secondes (`src/Schedule.php`).
 */
#[AsCommand(name: 'app:portail:presence', description: 'Relit la présence du portail et publie les nombres (« En ce moment »)')]
final class PresencePortailCommand extends Command
{
    public function __construct(private readonly EnCeMoment $enCeMoment)
    {
        parent::__construct();
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $publie = $this->enCeMoment->publier();
        $output->writeln($publie ? 'Nombres publiés.' : 'Rien de nouveau (ou hub injoignable).', OutputInterface::VERBOSITY_VERBOSE);

        return Command::SUCCESS;
    }
}
