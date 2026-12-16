<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use App\Portail\Portail;
use App\Portail\Slugs;
use App\Service\ConfigSchema;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Adresses lisibles du portail (#399) : colonne `slug` des expositions, des parcours et des étapes, calculée pour
 * l'existant comme à la création (`App\Portail\Slugs`) : depuis le libellé, le titre pour une étape ; unique partout
 * pour une exposition et un parcours, dans son parcours pour une étape.
 */
final class Version20261211140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Slugs des expositions, parcours et étapes pour les adresses du portail (#399)';
    }

    public function up(Schema $schema): void
    {
        foreach (['exposition', 'parcours', 'parcours_interactif'] as $table) {
            $this->addSql(\sprintf('ALTER TABLE %s ADD slug VARCHAR(80) DEFAULT NULL', $table));
        }

        foreach (['exposition' => [], 'parcours' => Slugs::RESERVES_PARCOURS] as $table => $reserves) {
            $pris = [];
            foreach ($this->connection->fetchAllAssociative(\sprintf('SELECT id, libelle FROM %s ORDER BY created_at, libelle', $table)) as $ligne) {
                $pris[] = $slug = Slugs::unique(Slugs::depuis((string) $ligne['libelle']), $pris, $reserves);
                $this->addSql(\sprintf('UPDATE %s SET slug = :slug WHERE id = :id', $table), ['slug' => $slug, 'id' => $ligne['id']]);
            }
        }

        // Étapes : titre vu par le visiteur (configuration effective : défauts du schéma, interactif, puis placement)
        $pris = [];
        $etapes = $this->connection->fetchAllAssociative(
            'SELECT pi.id, pi.parcours_id, pi.config, i.libelle, i.variable, i.configuration
             FROM parcours_interactif pi JOIN interactif i ON i.id = pi.interactif_id ORDER BY pi.parcours_id, pi.ordre, pi.created_at'
        );
        foreach ($etapes as $ligne) {
            $schemaInteractif = json_decode((string) $ligne['variable'], true);
            $schemaInteractif = \is_array($schemaInteractif) ? $schemaInteractif : [];
            $defauts = ConfigSchema::isSchema($schemaInteractif) ? ConfigSchema::defaults($schemaInteractif) : $schemaInteractif;
            $config = ConfigSchema::merge(\is_array($defauts) ? $defauts : [], json_decode((string) $ligne['configuration'], true) ?: []);
            $config = ConfigSchema::merge($config, json_decode((string) $ligne['config'], true) ?: []);
            $titre = Portail::titreDepuis(\is_string($config['titre'] ?? null) ? $config['titre'] : null, $config, $schemaInteractif, (string) $ligne['libelle']);
            $parcours = $ligne['parcours_id'];
            $pris[$parcours][] = $slug = Slugs::unique(Slugs::depuis($titre), $pris[$parcours] ?? []);
            $this->addSql('UPDATE parcours_interactif SET slug = :slug WHERE id = :id', ['slug' => $slug, 'id' => $ligne['id']]);
        }

        foreach (['exposition', 'parcours', 'parcours_interactif'] as $table) {
            $this->addSql(\sprintf('ALTER TABLE %s ALTER slug SET NOT NULL', $table));
        }
        $this->addSql('CREATE UNIQUE INDEX uniq_exposition_slug ON exposition (slug)');
        $this->addSql('CREATE UNIQUE INDEX uniq_parcours_slug ON parcours (slug)');
        $this->addSql('CREATE UNIQUE INDEX uniq_parcours_interactif_slug ON parcours_interactif (parcours_id, slug)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX uniq_exposition_slug');
        $this->addSql('DROP INDEX uniq_parcours_slug');
        $this->addSql('DROP INDEX uniq_parcours_interactif_slug');
        foreach (['exposition', 'parcours', 'parcours_interactif'] as $table) {
            $this->addSql(\sprintf('ALTER TABLE %s DROP slug', $table));
        }
    }
}
