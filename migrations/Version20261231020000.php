<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Réglages du jeu gardés du début à la fin d'une partie (#821). Une partie déjà commencée garde l'ancien comportement : réglages du moment. */
final class Version20261231020000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Réglages du jeu gardés avec la partie (#821)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE partie ADD reglages JSON DEFAULT NULL');
        $this->addSql('ALTER TABLE partie ADD reglages_cle VARCHAR(32) DEFAULT NULL');
        $this->addSql('CREATE INDEX idx_partie_reglages ON partie (reglages_cle)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX idx_partie_reglages');
        $this->addSql('ALTER TABLE partie DROP reglages');
        $this->addSql('ALTER TABLE partie DROP reglages_cle');
    }
}
