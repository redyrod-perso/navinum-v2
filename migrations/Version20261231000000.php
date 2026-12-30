<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Exposition en préparation, cachée aux visiteurs, et parcours dont les jeux s'ouvrent l'un après l'autre (#818). Rien ne change pour
 * l'existant : expositions montrées, parcours libres. Les visites déjà faites disent si le jeu a été fini.
 */
final class Version20261231000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Expositions en préparation, jeux d\'un parcours l\'un après l\'autre, visites où le jeu a été fini (#818)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE exposition ADD en_preparation BOOLEAN DEFAULT false NOT NULL');
        $this->addSql('ALTER TABLE parcours ADD successif BOOLEAN DEFAULT false NOT NULL');
        $this->addSql('ALTER TABLE log_visite ADD fini BOOLEAN DEFAULT false NOT NULL');
        // Même règle que App\Entity\LogVisite::FIN
        $this->addSql(<<<'SQL'
            UPDATE log_visite SET fini = true WHERE end_at IS NOT NULL OR resultats ~* '"type":"[a-z0-9_.-]*\.(completed|ended|terminee?s?)"'
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE log_visite DROP fini');
        $this->addSql('ALTER TABLE parcours DROP successif');
        $this->addSql('ALTER TABLE exposition DROP en_preparation');
    }
}
