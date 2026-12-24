<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Portail animé (#598) : ordre d'affichage, question et réponse d'une exposition. Aucune donnée modifiée : une
 * exposition qui a déjà plus de 5 parcours les garde (la règle ne vaut que pour les nouveaux liens).
 */
final class Version20261224020000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Portail : ordre, question et réponse d\'une exposition (#598)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE exposition ADD ordre INT DEFAULT NULL');
        $this->addSql('ALTER TABLE exposition ADD question VARCHAR(150) DEFAULT NULL');
        $this->addSql('ALTER TABLE exposition ADD reponse VARCHAR(400) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE exposition DROP ordre');
        $this->addSql('ALTER TABLE exposition DROP question');
        $this->addSql('ALTER TABLE exposition DROP reponse');
    }
}
