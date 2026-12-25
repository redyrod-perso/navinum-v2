<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Mode de chaque exposition (#313) : les expositions existantes prennent celui du portail (#504), en ligne sans réglage. */
final class Version20261225010000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Mode de visite des expositions (#313)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE exposition ADD mode VARCHAR(20) DEFAULT NULL');
        $this->addSql("UPDATE exposition SET mode = COALESCE((SELECT r.mode FROM reglages_portail r LIMIT 1), 'en_ligne')");
        $this->addSql('ALTER TABLE exposition ALTER COLUMN mode SET NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE exposition DROP mode');
    }
}
