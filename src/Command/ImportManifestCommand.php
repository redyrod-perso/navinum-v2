<?php

namespace App\Command;

use App\Entity\Interactif;
use App\Service\ManifestImporter;
use App\Service\RessourcesLourdes;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * Enregistre ou met à jour un interactif depuis son manifeste.
 *
 *   bin/console app:interactif:import public/interactifs/<id>/navinum.json
 *   bin/console app:interactif:import public/interactifs/<id>/navinum.json --dry-run   # rapport seul, rien n'est enregistré
 *
 * Les règles de gamification déjà réglées dans l'admin ne sont jamais modifiées : seules les règles absentes
 * de l'interactif sont ajoutées (voir ManifestImporter).
 *
 * Ressources lourdes déclarées (#485, `x-navinum.ressources`) : chacune est vérifiée (en ligne, bonne taille, CORS) ;
 * un problème est un avertissement, ou un échec (code 1) avec `--strict`.
 */
#[AsCommand(name: 'app:interactif:import', description: 'Enregistre un interactif depuis son manifeste navinum.json')]
final class ImportManifestCommand extends Command
{
    public function __construct(private readonly ManifestImporter $importer, private readonly RessourcesLourdes $ressources)
    {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addArgument('manifest', InputArgument::REQUIRED, 'Chemin du fichier navinum.json')
            ->addOption('dry-run', null, InputOption::VALUE_NONE, 'Affiche ce qui serait fait, sans rien enregistrer')
            ->addOption('strict', null, InputOption::VALUE_NONE, 'Échoue si une ressource lourde déclarée est absente, de mauvaise taille ou sans CORS');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $path = $input->getArgument('manifest');
        if (!is_file($path) || !is_readable($path)) {
            $io->error("Fichier introuvable : $path");

            return Command::INVALID;
        }

        $simulation = (bool) $input->getOption('dry-run');
        try {
            // Images des médailles : relatives au dossier du manifeste
            [$interactif, $created, $rapport] = $this->importer->import((string) file_get_contents($path), null, $simulation, \dirname((string) realpath($path)));
        } catch (\InvalidArgumentException $e) {
            $io->error($e->getMessage());

            return Command::FAILURE;
        }

        $lignes = [
            'Règles ajoutées : '.([] === $rapport['reglesAjoutees'] ? 'aucune' : implode(', ', $rapport['reglesAjoutees'])),
            'Médailles créées : '.([] === $rapport['medaillesCreees'] ? 'aucune' : implode(', ', $rapport['medaillesCreees'])),
            'Médailles déjà présentes, laissées telles quelles (l\'admin fait foi) : '.([] === $rapport['medaillesExistantes'] ? 'aucune' : implode(', ', $rapport['medaillesExistantes'])),
            'Images de médailles importées dans la médiathèque : '.([] === $rapport['imagesImportees'] ? 'aucune' : implode(', ', $rapport['imagesImportees'])),
        ];
        if ([] !== $rapport['avertissements']) {
            $io->warning($rapport['avertissements']); // n'empêchent pas l'import (#225)
        }
        if ($simulation) {
            $io->note(array_merge([\sprintf('Simulation : l\'interactif « %s » serait %s. Rien n\'a été enregistré.', $rapport['libelle'], $created ? 'créé' : 'mis à jour')], $lignes));
        } else {
            $io->success(array_merge([\sprintf('Interactif « %s » %s (%s).', $interactif->getLibelle(), $created ? 'créé' : 'mis à jour', $interactif->getId())], $lignes));
        }
        // Ce que l'import n'a pas appliqué (#226) : à regarder, rien n'a été modifié pour autant
        if ([] !== ($alertes = ManifestImporter::alertes($rapport))) {
            $io->warning($alertes);
        }
        $problemes = $interactif instanceof Interactif ? $this->ressources->problemes($interactif) : [];
        if ([] !== $problemes) {
            $strict = (bool) $input->getOption('strict');
            $io->{$strict ? 'error' : 'warning'}(['Ressources lourdes (bin/publier-ressources) :', ...$problemes]);

            return $strict ? Command::FAILURE : Command::SUCCESS;
        }

        return Command::SUCCESS;
    }
}
