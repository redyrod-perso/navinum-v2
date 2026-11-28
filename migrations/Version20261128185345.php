<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20261128185345 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Interactifs : emplacement (hébergé par Navinum ou externe) et page d\'entrée ; le quiz devient hébergé (#116)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE interactif ADD emplacement VARCHAR(10) DEFAULT \'externe\' NOT NULL');
        $this->addSql('ALTER TABLE interactif ADD point_entree VARCHAR(255) DEFAULT NULL');
        // Le quiz quitte /quiz/ pour public/interactifs/<son identifiant>/ (#116), sans redirection
        $this->addSql("UPDATE interactif SET emplacement = 'navinum', point_entree = 'index.html', url_fichier_interactif = NULL WHERE url_fichier_interactif LIKE '/quiz/%'");
    }

    public function down(Schema $schema): void
    {
        $this->addSql("UPDATE interactif SET url_fichier_interactif = '/quiz/' || COALESCE(point_entree, 'index.html') WHERE emplacement = 'navinum'");
        $this->addSql('ALTER TABLE interactif DROP emplacement');
        $this->addSql('ALTER TABLE interactif DROP point_entree');
    }
}
