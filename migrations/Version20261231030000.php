<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Essayer un jeu avec des réglages pas encore enregistrés (#824) : ils ne vivent que dans ce lancement. */
final class Version20261231030000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Réglages essayés d\'un lancement (#824)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE launch_token ADD reglages_essayes JSON DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        // Sans cette colonne, un essai deviendrait un lancement ordinaire, compté
        $this->addSql('DELETE FROM launch_token WHERE reglages_essayes IS NOT NULL');
        $this->addSql('ALTER TABLE launch_token DROP reglages_essayes');
    }
}
