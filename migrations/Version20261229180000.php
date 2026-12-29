<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Jeux de données (#778) : ce que le fichier a donné au dernier chargement, pour reconnaître ce qui a été rangé dans l'admin. */
final class Version20261229180000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Jeux de données : rangement donné par le fichier au dernier chargement (#778)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE jeu_donnees_element ADD rangement JSON DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE jeu_donnees_element DROP rangement');
    }
}
