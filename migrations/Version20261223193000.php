<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Découvertes déjà comptées (#587) : une ligne par visiteur, partie (ou lancement), événement et élément. */
final class Version20261223193000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Gamification : une découverte rapporte ses points une fois par partie (#587)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE decouverte (portee VARCHAR(100) NOT NULL, evenement VARCHAR(64) NOT NULL, element VARCHAR(255) NOT NULL, creee_le TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, visiteur_id UUID NOT NULL, PRIMARY KEY (visiteur_id, portee, evenement, element))');
        $this->addSql('CREATE INDEX IDX_E9388F47F72333D ON decouverte (visiteur_id)');
        $this->addSql('CREATE INDEX idx_decouverte_creee ON decouverte (creee_le)');
        $this->addSql('ALTER TABLE decouverte ADD CONSTRAINT FK_E9388F47F72333D FOREIGN KEY (visiteur_id) REFERENCES visiteur (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE decouverte');
    }
}
