<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Connexion par badge sur les écrans du musée (#5) : session tenue par le poste, portée d'une session, réglages du poste. */
final class Version20261225090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Session d\'un joueur sur un poste, portée des sessions, réglages des postes (#5)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE poste ADD badge_en_attente_id UUID DEFAULT NULL');
        $this->addSql('ALTER TABLE poste ADD attente_expire_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE poste ADD delai_presence INT DEFAULT 45 NOT NULL');
        $this->addSql('ALTER TABLE poste ADD delai_fermeture INT DEFAULT 15 NOT NULL');
        $this->addSql('ALTER TABLE poste ADD lecteur_badge BOOLEAN DEFAULT true NOT NULL');
        $this->addSql('ALTER TABLE poste ADD CONSTRAINT FK_7C890FABF9896713 FOREIGN KEY (badge_en_attente_id) REFERENCES rfid (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('CREATE INDEX IDX_7C890FABF9896713 ON poste (badge_en_attente_id)');
        $this->addSql("ALTER TABLE visiteur_appareil ADD portee VARCHAR(10) DEFAULT 'compte' NOT NULL");
        $this->addSql('ALTER TABLE visiteur_appareil ADD poste_id UUID DEFAULT NULL');
        $this->addSql('ALTER TABLE visiteur_appareil ADD poste_depuis TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE visiteur_appareil ADD CONSTRAINT FK_E1295CE9A0905086 FOREIGN KEY (poste_id) REFERENCES poste (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('CREATE INDEX IDX_E1295CE9A0905086 ON visiteur_appareil (poste_id)');
    }

    public function down(Schema $schema): void
    {
        // Sans portée, une session ouverte par un badge aurait tous les droits du compte
        $this->addSql("UPDATE visiteur_appareil SET revoked_at = now() WHERE portee <> 'compte' AND revoked_at IS NULL");
        $this->addSql('ALTER TABLE visiteur_appareil DROP CONSTRAINT FK_E1295CE9A0905086');
        $this->addSql('DROP INDEX IDX_E1295CE9A0905086');
        $this->addSql('ALTER TABLE visiteur_appareil DROP portee');
        $this->addSql('ALTER TABLE visiteur_appareil DROP poste_id');
        $this->addSql('ALTER TABLE visiteur_appareil DROP poste_depuis');
        $this->addSql('ALTER TABLE poste DROP CONSTRAINT FK_7C890FABF9896713');
        $this->addSql('DROP INDEX IDX_7C890FABF9896713');
        $this->addSql('ALTER TABLE poste DROP badge_en_attente_id');
        $this->addSql('ALTER TABLE poste DROP attente_expire_at');
        $this->addSql('ALTER TABLE poste DROP delai_presence');
        $this->addSql('ALTER TABLE poste DROP delai_fermeture');
        $this->addSql('ALTER TABLE poste DROP lecteur_badge');
    }
}
