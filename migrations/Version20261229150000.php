<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Anciennes adresses du portail (#773) : elles désignent l'élément et partent avec lui. */
final class Version20261229150000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Anciennes adresses des expositions, parcours et étapes du portail (#773)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE ancienne_adresse (id UUID NOT NULL, chemin VARCHAR(255) NOT NULL, exposition_id UUID DEFAULT NULL, parcours_id UUID DEFAULT NULL, etape_id UUID DEFAULT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE INDEX idx_ancienne_adresse_chemin ON ancienne_adresse (chemin)');
        $this->addSql('CREATE INDEX IDX_14B9109D88ED476F ON ancienne_adresse (exposition_id)');
        $this->addSql('CREATE INDEX IDX_14B9109D6E38C0DB ON ancienne_adresse (parcours_id)');
        $this->addSql('CREATE INDEX IDX_14B9109D4A8CA2AD ON ancienne_adresse (etape_id)');
        $this->addSql('ALTER TABLE ancienne_adresse ADD FOREIGN KEY (exposition_id) REFERENCES exposition (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE ancienne_adresse ADD FOREIGN KEY (parcours_id) REFERENCES parcours (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE ancienne_adresse ADD FOREIGN KEY (etape_id) REFERENCES parcours_interactif (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE ancienne_adresse');
    }
}
