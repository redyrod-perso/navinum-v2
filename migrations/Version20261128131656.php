<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20261128131656 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Jeux de données (#84) : suivi des éléments créés';
    }

    public function up(Schema $schema): void
    {
        // this up() migration is auto-generated, please modify it to your needs
        $this->addSql('CREATE TABLE jeu_donnees_element (id UUID NOT NULL, jeu VARCHAR(60) NOT NULL, cle VARCHAR(160) NOT NULL, classe VARCHAR(160) NOT NULL, entite_id UUID NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(id))');
        $this->addSql('CREATE UNIQUE INDEX uniq_jeu_donnees_element ON jeu_donnees_element (jeu, cle)');
        $this->addSql('COMMENT ON COLUMN jeu_donnees_element.id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN jeu_donnees_element.entite_id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN jeu_donnees_element.created_at IS \'(DC2Type:datetime_immutable)\'');
    }

    public function down(Schema $schema): void
    {
        // this down() migration is auto-generated, please modify it to your needs
        $this->addSql('DROP TABLE jeu_donnees_element');
    }
}
