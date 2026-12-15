<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use App\Portail\Portail;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Titre de l'étape en champ dédié (#464) : la clé `titre` de la configuration d'un placement devient la colonne
 * `titre` de l'étape et quitte la configuration, sauf si le schéma de l'interactif déclare lui-même un champ `titre`
 * (réglage du jeu, laissé dans la configuration).
 */
final class Version20261215220000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Titre de l\'étape en champ dédié, repris de la configuration du placement (#464)';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE parcours_interactif ADD titre VARCHAR(255) DEFAULT NULL');

        $etapes = $this->connection->fetchAllAssociative(
            "SELECT pi.id, pi.config, i.variable FROM parcours_interactif pi JOIN interactif i ON i.id = pi.interactif_id
             WHERE pi.config IS NOT NULL AND pi.config::text LIKE '%\"titre\"%'"
        );
        foreach ($etapes as $ligne) {
            $config = json_decode((string) $ligne['config'], true);
            $schemaInteractif = json_decode((string) $ligne['variable'], true);
            if (!\is_array($config) || array_is_list($config)) {
                continue;
            }
            [$titre, $reste] = Portail::separerTitre($config, \is_array($schemaInteractif) ? $schemaInteractif : []);
            if ($reste === $config) {
                continue; // pas de clé `titre`, ou réglage déclaré par le jeu
            }
            $this->addSql('UPDATE parcours_interactif SET titre = :titre, config = :config WHERE id = :id', [
                'titre' => null === $titre ? null : mb_substr($titre, 0, 255),
                'config' => null === $reste ? null : json_encode($reste, \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES),
                'id' => $ligne['id'],
            ]);
        }
    }

    public function down(Schema $schema): void
    {
        foreach ($this->connection->fetchAllAssociative('SELECT id, titre, config FROM parcours_interactif WHERE titre IS NOT NULL') as $ligne) {
            $config = json_decode((string) $ligne['config'], true);
            $config = ['titre' => $ligne['titre']] + (\is_array($config) ? $config : []);
            $this->addSql('UPDATE parcours_interactif SET config = :config WHERE id = :id', [
                'config' => json_encode($config, \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES),
                'id' => $ligne['id'],
            ]);
        }
        $this->addSql('ALTER TABLE parcours_interactif DROP titre');
    }
}
