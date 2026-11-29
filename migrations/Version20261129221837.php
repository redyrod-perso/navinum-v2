<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261129221837 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Mémoire du joueur par interactif (#176)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE memoire_joueur (id UUID NOT NULL, visiteur_id UUID NOT NULL, interactif_id UUID NOT NULL, etat JSON NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(id))');
        $this->addSql('CREATE UNIQUE INDEX memoire_joueur_unique ON memoire_joueur (visiteur_id, interactif_id)');
        $this->addSql('CREATE INDEX IDX_7E131BEE7F72333D ON memoire_joueur (visiteur_id)');
        $this->addSql('CREATE INDEX IDX_7E131BEEC5D2347F ON memoire_joueur (interactif_id)');
        $this->addSql('COMMENT ON COLUMN memoire_joueur.id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN memoire_joueur.visiteur_id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN memoire_joueur.interactif_id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN memoire_joueur.created_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('ALTER TABLE memoire_joueur ADD CONSTRAINT FK_7E131BEE7F72333D FOREIGN KEY (visiteur_id) REFERENCES visiteur (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
        $this->addSql('ALTER TABLE memoire_joueur ADD CONSTRAINT FK_7E131BEEC5D2347F FOREIGN KEY (interactif_id) REFERENCES interactif (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE memoire_joueur DROP CONSTRAINT FK_7E131BEE7F72333D');
        $this->addSql('ALTER TABLE memoire_joueur DROP CONSTRAINT FK_7E131BEEC5D2347F');
        $this->addSql('DROP TABLE memoire_joueur');
    }
}
