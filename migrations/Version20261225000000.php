<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Lancements ouverts par « Aperçu » dans l'admin (#619) : la librairie y montre ses outils d'essai. */
final class Version20261225000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Lancements d\'aperçu (#619)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE launch_token ADD apercu BOOLEAN DEFAULT false NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE launch_token DROP apercu');
    }
}
