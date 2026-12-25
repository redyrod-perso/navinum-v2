<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Enregistrer un écran (#128) : lien à usage unique du poste, et poste d'où un jeu est ouvert. */
final class Version20261225030000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Postes : lien d\'enregistrement et poste d\'un lancement (#128)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE poste ADD lien_hash VARCHAR(64) DEFAULT NULL');
        $this->addSql('ALTER TABLE poste ADD lien_expire_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_7C890FAB32353558 ON poste (lien_hash)');
        $this->addSql('ALTER TABLE launch_token ADD poste_id UUID DEFAULT NULL');
        $this->addSql('ALTER TABLE launch_token ADD CONSTRAINT FK_C1E6F32AA0905086 FOREIGN KEY (poste_id) REFERENCES poste (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('CREATE INDEX IDX_C1E6F32AA0905086 ON launch_token (poste_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE launch_token DROP CONSTRAINT FK_C1E6F32AA0905086');
        $this->addSql('DROP INDEX IDX_C1E6F32AA0905086');
        $this->addSql('ALTER TABLE launch_token DROP poste_id');
        $this->addSql('DROP INDEX UNIQ_7C890FAB32353558');
        $this->addSql('ALTER TABLE poste DROP lien_hash');
        $this->addSql('ALTER TABLE poste DROP lien_expire_at');
    }
}
