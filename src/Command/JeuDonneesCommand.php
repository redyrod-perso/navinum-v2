<?php

namespace App\Command;

use App\JeuxDeDonnees\JeuInvalide;
use App\JeuxDeDonnees\JeuxDeDonnees;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * Jeux de données (#84) : `app:jeu` (liste), `app:jeu charger <nom> [--dry-run]`, `app:jeu retirer <nom>`.
 * Les jeux sont décrits dans `data/jeux/<nom>/jeu.yaml`.
 */
#[AsCommand(name: 'app:jeu', description: 'Liste, charge ou retire un jeu de données (data/jeux/<nom>)')]
final class JeuDonneesCommand
{
    public function __construct(private readonly JeuxDeDonnees $jeux)
    {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Argument('lister, charger ou retirer')] string $action = 'lister',
        #[Argument('Nom du jeu (dossier de data/jeux)')] ?string $nom = null,
        #[Option('Montre ce qui serait chargé, sans rien écrire', name: 'dry-run')] bool $simuler = false,
    ): int {
        try {
            return match ($action) {
                'lister' => $this->lister($io),
                'charger' => $this->charger($io, $this->nom($nom), $simuler),
                'retirer' => $this->retirer($io, $this->nom($nom)),
                default => throw new JeuInvalide(\sprintf('Action « %s » inconnue : lister, charger ou retirer.', $action)),
            };
        } catch (JeuInvalide $e) {
            $io->error($e->getMessage());

            return Command::FAILURE;
        }
    }

    private function lister(SymfonyStyle $io): int
    {
        $lignes = array_map(static fn (array $j) => [
            $j['nom'], $j['titre'], implode(', ', $j['environnements']) ?: 'tous', $j['charge'] ? 'oui ('.$j['elements'].' éléments)' : 'non',
        ], $this->jeux->lister());
        $io->table(['Nom', 'Titre', 'Environnements', 'Chargé'], $lignes);

        return Command::SUCCESS;
    }

    private function charger(SymfonyStyle $io, string $nom, bool $simuler): int
    {
        $rapport = $this->jeux->charger($nom, $simuler);
        $io->section($simuler ? "Simulation du chargement de « $nom » (rien n'est écrit)" : "Jeu « $nom » chargé");
        foreach (['crees' => 'Créés', 'misAJour' => 'Mis à jour', 'partages' => 'Déjà présents (utilisés sans modification)'] as $cle => $titre) {
            if ([] !== $rapport[$cle]) {
                $io->writeln("<info>$titre</info> (".\count($rapport[$cle]).') : '.implode(', ', $rapport[$cle]));
            }
        }
        $io->success($simuler ? 'Simulation terminée.' : 'Terminé.');

        return Command::SUCCESS;
    }

    private function retirer(SymfonyStyle $io, string $nom): int
    {
        $retires = $this->jeux->retirer($nom);
        $io->success([] === $retires ? "Le jeu « $nom » n'était pas chargé." : \sprintf('Jeu « %s » retiré : %d éléments supprimés.', $nom, \count($retires)));

        return Command::SUCCESS;
    }

    private function nom(?string $nom): string
    {
        return $nom ?? throw new JeuInvalide('Indiquez le nom du jeu (app:jeu lister pour les voir).');
    }
}
