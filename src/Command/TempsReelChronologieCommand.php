<?php

namespace App\Command;

use App\TempsReel\Chronologie;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Chronologie d'une partie à l'heure de Paris (#425), d'après le journal `temps_reel` (publications, abonnements,
 * présence, journal des navigateurs) et, en option, les logs du hub Mercure (abonnés connectés et déconnectés, avec
 * leur Last-Event-ID).
 *
 *   bin/console app:temps-reel:chronologie ABC123
 *   docker logs navinum_app --since 3h 2>&1 | bin/console app:temps-reel:chronologie ABC123 --hub=-
 *   bin/console app:temps-reel:chronologie ABC123 --hub=hub.log --journal=var/log/temps_reel-2026-12-11.log
 *   bin/console app:temps-reel:chronologie ABC123 --sans-signaux    # sans les publications partie.signal
 */
#[AsCommand(name: 'app:temps-reel:chronologie', description: 'Chronologie temps réel d\'une partie (publications, abonnements, hub), à l\'heure de Paris')]
final class TempsReelChronologieCommand extends Command
{
    public function __construct(
        #[Autowire('%kernel.logs_dir%')] private readonly string $dossierLogs,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addArgument('partie', InputArgument::REQUIRED, 'Code de la partie, clé de son topic, ou début de clé (8 caractères au moins)')
            ->addOption('journal', null, InputOption::VALUE_REQUIRED | InputOption::VALUE_IS_ARRAY, 'Fichier du journal temps_reel (par défaut : var/log/temps_reel*.log)')
            ->addOption('hub', null, InputOption::VALUE_REQUIRED | InputOption::VALUE_IS_ARRAY, 'Logs de FrankenPHP (ex. `docker logs navinum_app`), « - » pour l\'entrée standard')
            ->addOption('sans-signaux', null, InputOption::VALUE_NONE, 'Sans les publications des signaux éphémères (partie.signal), très nombreuses dans un jeu en temps réel');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $journaux = $input->getOption('journal') ?: (glob($this->dossierLogs.'/temps_reel*.log') ?: []);
        sort($journaux);
        foreach ([...$journaux, ...array_filter($input->getOption('hub'), static fn (string $f) => '-' !== $f)] as $fichier) {
            if (!is_readable($fichier)) {
                $io->error(\sprintf('Fichier illisible : %s', $fichier));

                return Command::FAILURE;
            }
        }
        if ([] === $journaux) {
            $io->warning(\sprintf('Aucun journal temps_reel dans %s.', $this->dossierLogs));
        }

        $partie = (string) $input->getArgument('partie');
        $evenements = Chronologie::assembler($partie, self::lignes($journaux), self::lignes($input->getOption('hub')),
            $input->getOption('sans-signaux') ? ['partie.signal'] : []);
        if ([] === $evenements) {
            $io->warning(\sprintf('Rien pour la partie « %s ».', $partie));

            return Command::SUCCESS;
        }
        $io->title(\sprintf('Partie %s : %d événements (heure de Paris)', $partie, \count($evenements)));
        $io->table(['Heure', 'Source', 'Connexion', 'Joueur', 'Événement'], array_map(static fn (array $e) => [
            $e['date']->format('d/m H:i:s.v'),
            $e['source'],
            $e['connexion'] ?? '',
            $e['joueur'] ?? '',
            $e['texte'],
        ], $evenements));

        return Command::SUCCESS;
    }

    /**
     * Lignes des fichiers donnés (« - » : entrée standard), lues au fil de l'eau.
     *
     * @param list<string> $fichiers
     *
     * @return \Generator<string>
     */
    private static function lignes(array $fichiers): \Generator
    {
        foreach ($fichiers as $fichier) {
            $flux = fopen('-' === $fichier ? 'php://stdin' : $fichier, 'r');
            if (false === $flux) {
                continue;
            }
            while (false !== ($ligne = fgets($flux))) {
                yield $ligne;
            }
            fclose($flux);
        }
    }
}
