<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20261128201322 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Lancement : remise du joueur à l\'interactif servi sur son sous-domaine (#118)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE launch_token ADD remise_joueur_avant TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('COMMENT ON COLUMN launch_token.remise_joueur_avant IS \'(DC2Type:datetime_immutable)\'');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE launch_token DROP remise_joueur_avant');
    }
}
