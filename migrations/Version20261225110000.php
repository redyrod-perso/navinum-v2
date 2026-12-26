<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Image propre à une étape (#650), facultative : sans elle, le portail montre celle de l'interactif, comme avant. */
final class Version20261225110000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Étape d\'un parcours : image facultative dans le portail (#650)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE parcours_interactif ADD image VARCHAR(255) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE parcours_interactif DROP image');
    }
}
