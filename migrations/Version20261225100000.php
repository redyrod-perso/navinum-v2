<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Un lancement ouvert sur un écran du musée (#5) le reste, même quand son poste est supprimé. */
final class Version20261225100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Lancement ouvert sur un poste : marque gardée après la suppression du poste (#5)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE launch_token ADD ouvert_sur_poste BOOLEAN DEFAULT false NOT NULL');
        $this->addSql('UPDATE launch_token SET ouvert_sur_poste = true WHERE poste_id IS NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE launch_token DROP ouvert_sur_poste');
    }
}
