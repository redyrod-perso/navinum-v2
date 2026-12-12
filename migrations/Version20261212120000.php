<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** « Me montrer aux autres visiteurs » (#400) : décochée par défaut, pour tous les visiteurs existants. */
final class Version20261212120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Visiteur : se montrer aux autres visiteurs (présence du portail)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE visiteur ADD montrer_aux_autres BOOLEAN DEFAULT false NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE visiteur DROP montrer_aux_autres');
    }
}
