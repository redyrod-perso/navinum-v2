<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Prochain lieu d'une exposition en carte (#877) : facultatif, vide pour toutes les expositions existantes. */
final class Version20270102100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Lieu « Bientôt » d\'une exposition en carte (#877)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE exposition ADD bientot JSON DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE exposition DROP bientot');
    }
}
