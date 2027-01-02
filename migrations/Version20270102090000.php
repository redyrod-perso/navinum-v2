<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Vue « en carte » d'une exposition (#875) : les expositions existantes restent en chemin. */
final class Version20270102090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Affichage d\'une exposition (chemin ou carte) et place des parcours sur la carte (#875)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql("ALTER TABLE exposition ADD affichage VARCHAR(20) DEFAULT 'chemin' NOT NULL, ADD fond_carte VARCHAR(60) DEFAULT NULL");
        $this->addSql('ALTER TABLE parcours ADD latitude DOUBLE PRECISION DEFAULT NULL, ADD longitude DOUBLE PRECISION DEFAULT NULL, ADD phrase VARCHAR(120) DEFAULT NULL, ADD repere VARCHAR(60) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE exposition DROP affichage, DROP fond_carte');
        $this->addSql('ALTER TABLE parcours DROP latitude, DROP longitude, DROP phrase, DROP repere');
    }
}
