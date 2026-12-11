<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Réglages de l'avatar dessiné du visiteur (#404) : petit JSON versionné, aucune image. */
final class Version20261211150000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Visiteur : réglages de l\'avatar dessiné (#404)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE visiteur ADD avatar_reglages JSON DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE visiteur DROP avatar_reglages');
    }
}
