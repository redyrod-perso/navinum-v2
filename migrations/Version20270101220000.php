<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Parties finies mais jamais closes (#855) : le portail les proposait encore à reprendre. Les types repris ici sont ceux
 * que les interactifs du dépôt envoyaient en fin de partie avant de les déclarer (`x-navinum.finDePartie`).
 */
final class Version20270101220000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Clôt les visites dont la partie est finie (#855)';
    }

    public function up(Schema $schema): void
    {
        // Date de fin : celle du dernier événement gardé. Lue dans le texte, jamais en JSON : un journal illisible, ou un
        // « \u0000 » envoyé par un jeu, que PostgreSQL refuse de convertir, arrêterait toute la migration
        $this->addSql(<<<'SQL'
            UPDATE log_visite SET fini = true, end_at = COALESCE(
                CAST(substring(resultats from '"at":"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})[^"]*"\}\]$') AS timestamp), start_at)
            WHERE end_at IS NULL AND (
                resultats ~ '"type":"(partie\.terminee|rangement\.termine|enigmes\.terminees|spectacle\.reussi|vitraux\.allumes|cloche\.sonnee)"'
                OR (interactif_id = '2c8cd72a-9b69-4b47-a1aa-27bd0aaaba65' AND resultats ~ '"type":"mission\.terminee"')
            )
            SQL);
    }

    public function down(Schema $schema): void
    {
        // Rien à défaire : ces parties étaient bien finies
    }
}
