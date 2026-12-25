<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Postes (#128), à la place des périphériques et des flottes de la V1. Ces deux tables n'ont jamais servi : si l'une
 * contient quand même des lignes, la migration s'arrête avant de rien changer.
 */
final class Version20261225020000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Postes, à la place des périphériques et des flottes (#128)';
    }

    public function up(Schema $schema): void
    {
        foreach (['peripherique', 'flotte'] as $table) {
            $lignes = (int) $this->connection->fetchOne("SELECT COUNT(*) FROM $table");
            $this->abortIf($lignes > 0, "La table « $table » contient $lignes ligne(s) et cette migration la supprime. Rien n'a été changé : "
                .'vérifier ces lignes, les sauvegarder si besoin, vider la table, puis relancer la migration.');
        }
        $this->addSql('DROP TABLE peripherique');
        $this->addSql('DROP TABLE flotte');
        $this->addSql('CREATE TABLE poste (id UUID NOT NULL, exposition_id UUID NOT NULL, etape_id UUID DEFAULT NULL, nom VARCHAR(120) NOT NULL, destination VARCHAR(20) NOT NULL, secret_hash VARCHAR(64) DEFAULT NULL, dernier_contact TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL, revoked_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_7C890FABB390A88D ON poste (secret_hash)');
        $this->addSql('CREATE INDEX IDX_7C890FAB88ED476F ON poste (exposition_id)');
        $this->addSql('CREATE INDEX IDX_7C890FAB4A8CA2AD ON poste (etape_id)');
        $this->addSql('ALTER TABLE poste ADD CONSTRAINT FK_7C890FAB88ED476F FOREIGN KEY (exposition_id) REFERENCES exposition (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE poste ADD CONSTRAINT FK_7C890FAB4A8CA2AD FOREIGN KEY (etape_id) REFERENCES parcours_interactif (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE poste');
        $this->addSql('CREATE TABLE flotte (id UUID NOT NULL, exposition_id UUID DEFAULT NULL, libelle VARCHAR(255) NOT NULL, is_tosync BOOLEAN DEFAULT true NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE INDEX IDX_759BD95488ED476F ON flotte (exposition_id)');
        $this->addSql('CREATE UNIQUE INDEX uniq_flotte_libelle ON flotte (libelle)');
        $this->addSql('ALTER TABLE flotte ADD CONSTRAINT FK_759BD95488ED476F FOREIGN KEY (exposition_id) REFERENCES exposition (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('CREATE TABLE peripherique (id UUID NOT NULL, flotte_id UUID DEFAULT NULL, interactif_id UUID NOT NULL, adresse_mac VARCHAR(64) NOT NULL, adresse_ip VARCHAR(32) DEFAULT NULL, serial_number VARCHAR(255) DEFAULT NULL, is_tosync BOOLEAN DEFAULT true NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE INDEX IDX_CFCF03653AD377B3 ON peripherique (flotte_id)');
        $this->addSql('CREATE INDEX IDX_CFCF0365C5D2347F ON peripherique (interactif_id)');
        $this->addSql('CREATE UNIQUE INDEX uniq_peripherique_adresse_mac ON peripherique (adresse_mac)');
        $this->addSql('ALTER TABLE peripherique ADD CONSTRAINT FK_CFCF03653AD377B3 FOREIGN KEY (flotte_id) REFERENCES flotte (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE peripherique ADD CONSTRAINT FK_CFCF0365C5D2347F FOREIGN KEY (interactif_id) REFERENCES interactif (id) ON DELETE CASCADE NOT DEFERRABLE');
    }
}
