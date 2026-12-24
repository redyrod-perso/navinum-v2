<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Portail animé (#602) : partie où des XP ont été gagnés, comme pour les médailles (`visiteur_medaille.connection`). Le
 * portail montre au retour d'un jeu ce que cette partie a rapporté. Les XP d'avant gardent une valeur vide.
 */
final class Version20261224040000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'XP : partie où ils ont été gagnés (#602)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql("ALTER TABLE xp ADD connection VARCHAR(255) DEFAULT '' NOT NULL");
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE xp DROP connection');
    }
}
