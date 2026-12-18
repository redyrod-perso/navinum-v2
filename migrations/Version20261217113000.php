<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Score du journal contrôlé par le serveur (#477) : seul un tel score compte dans un classement. Les scores déjà
 * enregistrés ne sont pas réputés contrôlés.
 */
final class Version20261217113000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Journal des visites : score contrôlé par le serveur (#477)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE log_visite ADD score_controle BOOLEAN DEFAULT false NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE log_visite DROP score_controle');
    }
}
