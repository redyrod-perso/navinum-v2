<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Code d'invitation des parties multijoueur (#105) : unique, pour rejoindre un groupe par son code.
 */
final class Version20261201191525 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Code d\'invitation des parties multijoueur (#105)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE partie ADD code VARCHAR(8) DEFAULT NULL');
        $this->addSql('CREATE UNIQUE INDEX uniq_partie_code ON partie (code)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX uniq_partie_code');
        $this->addSql('ALTER TABLE partie DROP code');
    }
}
