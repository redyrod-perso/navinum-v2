<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20261128121905 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Médiathèque de l\'admin (#83) : table media';
    }

    public function up(Schema $schema): void
    {
        // this up() migration is auto-generated, please modify it to your needs
        $this->addSql('CREATE TABLE media (id UUID NOT NULL, fichier VARCHAR(255) NOT NULL, miniature VARCHAR(255) DEFAULT NULL, nom_original VARCHAR(255) NOT NULL, type_mime VARCHAR(60) NOT NULL, taille INT NOT NULL, largeur INT DEFAULT NULL, hauteur INT DEFAULT NULL, titre VARCHAR(255) NOT NULL, texte_alternatif VARCHAR(255) DEFAULT NULL, auteur VARCHAR(255) DEFAULT NULL, source VARCHAR(500) DEFAULT NULL, licence VARCHAR(120) DEFAULT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(id))');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_6A2CA10C9B76551F ON media (fichier)');
        $this->addSql('COMMENT ON COLUMN media.id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN media.created_at IS \'(DC2Type:datetime_immutable)\'');
    }

    public function down(Schema $schema): void
    {
        // this down() migration is auto-generated, please modify it to your needs
        $this->addSql('DROP TABLE media');
    }
}
