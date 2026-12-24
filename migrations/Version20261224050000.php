<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Rendez-vous programmés (#501) : parties ouvertes à une heure réglée dans l'admin. */
final class Version20261224050000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Rendez-vous programmés (#501)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE rendez_vous (titre VARCHAR(100) NOT NULL, heure TIME(0) WITHOUT TIME ZONE NOT NULL, repetition VARCHAR(20) NOT NULL, jour DATE DEFAULT NULL, jours JSON NOT NULL, ouverture INT DEFAULT 10 NOT NULL, places INT DEFAULT NULL, compte_a_rebours BOOLEAN DEFAULT true NOT NULL, actif BOOLEAN DEFAULT true NOT NULL, derniere_ouverture TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL, id UUID NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, etape_id UUID NOT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE INDEX idx_rendez_vous_etape ON rendez_vous (etape_id)');
        $this->addSql('ALTER TABLE rendez_vous ADD CONSTRAINT fk_rendez_vous_etape FOREIGN KEY (etape_id) REFERENCES parcours_interactif (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE rendez_vous');
    }
}
