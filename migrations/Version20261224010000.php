<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Portail animé (#597) : scène facultative d'une exposition et d'une étape. */
final class Version20261224010000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Portail : scène d\'une exposition et d\'une étape (#597)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE exposition ADD scene JSON DEFAULT NULL');
        $this->addSql('ALTER TABLE parcours_interactif ADD scene JSON DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE exposition DROP scene');
        $this->addSql('ALTER TABLE parcours_interactif DROP scene');
    }
}
