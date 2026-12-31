<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Héritage V1 : « À synchroniser avec Navinum V1 » ne servait plus à rien. Les valeurs sont perdues ; le retour arrière remet la
 * colonne à sa valeur par défaut (vrai).
 */
final class Version20261231040000 extends AbstractMigration
{
    private const TABLES = [
        'contexte', 'csp', 'exposition', 'interactif', 'langue',
        'log_visite', 'medaille', 'medaille_type', 'organisateur', 'parcours',
        'preferencemedia', 'rfid', 'rfid_groupe', 'rfid_groupe_visiteur', 'typologie',
        'visite', 'visiteur', 'visiteur_medaille', 'xp',
    ];

    public function getDescription(): string
    {
        return 'Suppression de is_tosync (synchronisation avec Navinum V1) dans 19 tables';
    }

    public function up(Schema $schema): void
    {
        foreach (self::TABLES as $table) {
            $this->addSql("ALTER TABLE $table DROP is_tosync");
        }
    }

    public function down(Schema $schema): void
    {
        foreach (self::TABLES as $table) {
            $this->addSql("ALTER TABLE $table ADD is_tosync BOOLEAN DEFAULT true NOT NULL");
        }
    }
}
