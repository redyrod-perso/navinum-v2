<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use App\Service\Badges;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Badges des visiteurs (#5) : joueur rattaché, empreinte à clé à la place des numéros en clair.
 *
 * Badges déjà enregistrés : tous gardés. Leur numéro devient une empreinte (clé BADGE_CLE, à poser avant) ; un numéro
 * vide, illisible ou en double laisse le badge désactivé et sans empreinte, à ressaisir dans l'admin. Le retour en
 * arrière rend les anciennes colonnes, vides : les numéros ne se retrouvent pas, c'est le but.
 */
final class Version20261224220000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Badges des visiteurs : joueur rattaché, empreinte du numéro (#5)';
    }

    public function up(Schema $schema): void
    {
        $badges = $this->connection->fetchAllAssociative('SELECT id, valeur1 FROM rfid ORDER BY is_active DESC, created_at DESC, id DESC');

        $this->addSql('ALTER TABLE rfid ADD libelle VARCHAR(100) DEFAULT NULL');
        $this->addSql('ALTER TABLE rfid ADD empreinte VARCHAR(64) DEFAULT NULL');
        $this->addSql('ALTER TABLE rfid ADD visiteur_id UUID DEFAULT NULL');
        $this->addSql('ALTER TABLE rfid ADD attribue_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE rfid ADD identifiant_hash VARCHAR(64) DEFAULT NULL');

        $cle = $_SERVER['BADGE_CLE'] ?? $_ENV['BADGE_CLE'] ?? getenv('BADGE_CLE');
        $this->abortIf([] !== $badges && (!\is_string($cle) || '' === $cle), 'BADGE_CLE est vide : la définir avant de migrer les badges.');
        // La valeur d'exemple de .env est publique : les numéros courts se retrouveraient en les essayant tous
        $production = 'prod' === ($_SERVER['APP_ENV'] ?? $_ENV['APP_ENV'] ?? getenv('APP_ENV'));
        $this->abortIf([] !== $badges && $production && str_starts_with((string) $cle, 'dev-seulement'), 'BADGE_CLE a la valeur d\'exemple du dépôt : en mettre une propre au serveur dans .env.prod.local avant de migrer les badges.');
        $vues = [];
        foreach ($badges as $badge) {
            $numero = Badges::normaliser((string) $badge['valeur1']);
            $empreinte = null === $numero ? null : Badges::calculer($numero, (string) $cle);
            if (null === $empreinte || isset($vues[$empreinte])) {
                $this->addSql('UPDATE rfid SET is_active = false WHERE id = ?', [$badge['id']]);
                continue;
            }
            $vues[$empreinte] = true;
            $this->addSql('UPDATE rfid SET empreinte = ? WHERE id = ?', [$empreinte, $badge['id']]);
        }

        // Type libre auparavant : vide = visiteur ; un type inconnu reste tel quel (jamais remis à zéro)
        $this->addSql("UPDATE rfid SET type = COALESCE(NULLIF(LOWER(TRIM(type)), ''), 'visiteur')");
        $this->addSql("ALTER TABLE rfid ALTER type SET DEFAULT 'visiteur'");
        $this->addSql('ALTER TABLE rfid ALTER type SET NOT NULL');
        $this->addSql('ALTER TABLE rfid DROP valeur1');
        $this->addSql('ALTER TABLE rfid DROP valeur2');
        $this->addSql('ALTER TABLE rfid DROP valeur3');
        $this->addSql('ALTER TABLE rfid ADD CONSTRAINT FK_52C875367F72333D FOREIGN KEY (visiteur_id) REFERENCES visiteur (id) ON DELETE SET NULL');
        $this->addSql('CREATE UNIQUE INDEX uniq_rfid_empreinte ON rfid (empreinte)');
        $this->addSql('CREATE UNIQUE INDEX uniq_rfid_visiteur ON rfid (visiteur_id)');
        $this->addSql('CREATE UNIQUE INDEX uniq_rfid_identifiant ON rfid (identifiant_hash)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE rfid DROP CONSTRAINT FK_52C875367F72333D');
        $this->addSql('DROP INDEX uniq_rfid_empreinte');
        $this->addSql('DROP INDEX uniq_rfid_visiteur');
        $this->addSql('DROP INDEX uniq_rfid_identifiant');
        $this->addSql('ALTER TABLE rfid DROP libelle');
        $this->addSql('ALTER TABLE rfid DROP empreinte');
        $this->addSql('ALTER TABLE rfid DROP visiteur_id');
        $this->addSql('ALTER TABLE rfid DROP attribue_at');
        $this->addSql('ALTER TABLE rfid DROP identifiant_hash');
        $this->addSql('ALTER TABLE rfid ALTER type DROP DEFAULT');
        $this->addSql('ALTER TABLE rfid ALTER type DROP NOT NULL');
        $this->addSql("ALTER TABLE rfid ADD valeur1 VARCHAR(255) DEFAULT '' NOT NULL");
        $this->addSql("ALTER TABLE rfid ADD valeur2 VARCHAR(255) DEFAULT '' NOT NULL");
        $this->addSql("ALTER TABLE rfid ADD valeur3 VARCHAR(255) DEFAULT '' NOT NULL");
    }
}
