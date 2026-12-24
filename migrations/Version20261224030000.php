<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Crédits déclarés par le manifeste d'un interactif (#447), affichés sur la page « Crédits » du portail. */
final class Version20261224030000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Crédits des œuvres livrées avec un interactif (#447)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE interactif ADD credits JSON DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE interactif DROP credits');
    }
}
