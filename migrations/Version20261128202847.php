<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20261128202847 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Interactif : configuration propre, réglée dans l\'admin (#97)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE interactif ADD configuration JSON DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE interactif DROP configuration');
    }
}
