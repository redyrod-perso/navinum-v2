<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Un lancement ouvert sur un écran du musée (#5) est effacé avec son poste, au lieu de devenir celui d'un appareil ordinaire. */
final class Version20261225100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Lancements d\'un poste effacés avec lui (#5)';
    }

    public function up(Schema $schema): void
    {
        $this->remplacer('CASCADE');
    }

    public function down(Schema $schema): void
    {
        $this->remplacer('SET NULL');
    }

    private function remplacer(string $suppression): void
    {
        $this->addSql('ALTER TABLE launch_token DROP CONSTRAINT FK_C1E6F32AA0905086');
        $this->addSql("ALTER TABLE launch_token ADD CONSTRAINT FK_C1E6F32AA0905086 FOREIGN KEY (poste_id) REFERENCES poste (id) ON DELETE $suppression NOT DEFERRABLE");
    }
}
