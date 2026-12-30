<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Durée d'une étape en minutes (#819), vide pour l'existant : le portail montre toujours la durée écrite dans la fiche du jeu. */
final class Version20261231010000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Durée d\'une étape de parcours, en minutes (#819)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE parcours_interactif ADD minutes SMALLINT DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE parcours_interactif DROP minutes');
    }
}
