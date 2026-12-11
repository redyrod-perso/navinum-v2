<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Image d'un parcours dans le portail (adresse de la médiathèque, comme le logo d'une exposition). */
final class Version20261211200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Parcours : image affichée dans le portail';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE parcours ADD image VARCHAR(255) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE parcours DROP image');
    }
}
