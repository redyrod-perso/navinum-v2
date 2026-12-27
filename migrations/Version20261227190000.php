<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Fiche d'un jeu réglée par le musée sur une étape (#705) ; vide : celle livrée par le jeu. */
final class Version20261227190000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Fiche du portail propre à une étape de parcours (#705)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE parcours_interactif ADD fiche JSON DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE parcours_interactif DROP fiche');
    }
}
