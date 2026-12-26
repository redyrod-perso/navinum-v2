<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/** Genre du visiteur (#669) : le texte libre devient une liste fixe (femme, homme, ou vide). */
final class Version20261226110000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Genre du visiteur : valeurs « femme », « homme » ou vide, reprise des textes libres sans ambiguïté (#669)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE visiteur SET genre = CASE
                WHEN translate(lower(trim(genre)), 'éÉâÂçÇ.', 'eeaacc') IN ('femme', 'f', 'feminin', 'female', 'fille', 'madame', 'mme', 'mlle') THEN 'femme'
                WHEN translate(lower(trim(genre)), 'éÉâÂçÇ.', 'eeaacc') IN ('homme', 'h', 'm', 'masculin', 'male', 'garcon', 'monsieur', 'mr') THEN 'homme'
                ELSE NULL
            END
            WHERE genre IS NOT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        // Colonne inchangée ; les textes d'origine ne sont pas gardés
    }
}
