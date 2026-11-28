<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20261128155058 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Parties multijoueur en base (#96)';
    }

    public function up(Schema $schema): void
    {
        // this up() migration is auto-generated, please modify it to your needs
        $this->addSql('CREATE TABLE partie (cle VARCHAR(64) NOT NULL, groupe VARCHAR(100) NOT NULL, donnees JSON NOT NULL, maj_le TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(cle))');
        $this->addSql('CREATE INDEX idx_partie_maj ON partie (maj_le)');
        $this->addSql('COMMENT ON COLUMN partie.maj_le IS \'(DC2Type:datetime_immutable)\'');
    }

    public function down(Schema $schema): void
    {
        // this down() migration is auto-generated, please modify it to your needs
        $this->addSql('DROP TABLE partie');
    }
}
