<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Réglages du portail (#504) : mode sur place ou en ligne, textes de présence. */
final class Version20261224060000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Réglages du portail (#504)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE reglages_portail (mode VARCHAR(20) NOT NULL, presence JSON NOT NULL, id UUID NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY (id))');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE reglages_portail');
    }
}
