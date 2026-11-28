<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Auto-generated Migration: Please modify to your needs!
 */
final class Version20261128151020 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Suppression de l\'héritage V1 sans usage (synchronisation, Rulerz, notifications, anciens e-mails, agenda, besoins des visiteurs)';
    }

    public function up(Schema $schema): void
    {
        // this up() migration is auto-generated, please modify it to your needs
        $this->addSql('ALTER TABLE evenement_exposition DROP CONSTRAINT fk_4d4b415d88ed476f');
        $this->addSql('ALTER TABLE evenement_exposition DROP CONSTRAINT fk_4d4b415dfd02f13');
        $this->addSql('ALTER TABLE notification DROP CONSTRAINT fk_bf5476ca7f72333d');
        $this->addSql('ALTER TABLE notification DROP CONSTRAINT fk_bf5476cac1c5dc59');
        $this->addSql('ALTER TABLE preferencemedia_exposition_visiteurneeds DROP CONSTRAINT fk_37d03c7f5babc636');
        $this->addSql('ALTER TABLE preferencemedia_exposition_visiteurneeds DROP CONSTRAINT fk_37d03c7ff748211e');
        $this->addSql('ALTER TABLE rulerz_execution DROP CONSTRAINT fk_4c18c50cd6533704');
        $this->addSql('ALTER TABLE exposition_visiteurneeds DROP CONSTRAINT fk_b90578e288ed476f');
        $this->addSql('ALTER TABLE rulerz_listenner DROP CONSTRAINT fk_fe925b0cd6533704');
        $this->addSql('ALTER TABLE langue_exposition_visiteurneeds DROP CONSTRAINT fk_fab180f12aadbacd');
        $this->addSql('ALTER TABLE langue_exposition_visiteurneeds DROP CONSTRAINT fk_fab180f15babc636');
        $this->addSql('DROP TABLE evenement_exposition');
        $this->addSql('DROP TABLE notification');
        $this->addSql('DROP TABLE preferencemedia_exposition_visiteurneeds');
        $this->addSql('DROP TABLE delete_log');
        $this->addSql('DROP TABLE rulerz');
        $this->addSql('DROP TABLE sent_message');
        $this->addSql('DROP TABLE rulerz_execution');
        $this->addSql('DROP TABLE sync_log');
        $this->addSql('DROP TABLE exposition_visiteurneeds');
        $this->addSql('DROP TABLE template_mail');
        $this->addSql('DROP TABLE rulerz_listenner');
        $this->addSql('DROP TABLE langue_exposition_visiteurneeds');
        $this->addSql('DROP TABLE evenement');
    }

    public function down(Schema $schema): void
    {
        // this down() migration is auto-generated, please modify it to your needs
        $this->addSql('CREATE TABLE evenement_exposition (evenement_id UUID NOT NULL, exposition_id UUID NOT NULL, PRIMARY KEY(evenement_id, exposition_id))');
        $this->addSql('CREATE INDEX idx_4d4b415d88ed476f ON evenement_exposition (exposition_id)');
        $this->addSql('CREATE INDEX idx_4d4b415dfd02f13 ON evenement_exposition (evenement_id)');
        $this->addSql('COMMENT ON COLUMN evenement_exposition.evenement_id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN evenement_exposition.exposition_id IS \'(DC2Type:uuid)\'');
        $this->addSql('CREATE TABLE notification (id UUID NOT NULL, visiteur_id UUID NOT NULL, visite_id UUID NOT NULL, libelle VARCHAR(255) DEFAULT NULL, from_model VARCHAR(255) DEFAULT NULL, from_model_id VARCHAR(255) DEFAULT NULL, parameter VARCHAR(255) DEFAULT NULL, is_tosync BOOLEAN DEFAULT true NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(id))');
        $this->addSql('CREATE INDEX idx_bf5476ca7f72333d ON notification (visiteur_id)');
        $this->addSql('CREATE INDEX idx_bf5476cac1c5dc59 ON notification (visite_id)');
        $this->addSql('COMMENT ON COLUMN notification.id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN notification.visiteur_id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN notification.visite_id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN notification.created_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('CREATE TABLE preferencemedia_exposition_visiteurneeds (exposition_visiteurneeds_id UUID NOT NULL, preference_media_id UUID NOT NULL, PRIMARY KEY(exposition_visiteurneeds_id, preference_media_id))');
        $this->addSql('CREATE INDEX idx_37d03c7f5babc636 ON preferencemedia_exposition_visiteurneeds (exposition_visiteurneeds_id)');
        $this->addSql('CREATE INDEX idx_37d03c7ff748211e ON preferencemedia_exposition_visiteurneeds (preference_media_id)');
        $this->addSql('COMMENT ON COLUMN preferencemedia_exposition_visiteurneeds.exposition_visiteurneeds_id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN preferencemedia_exposition_visiteurneeds.preference_media_id IS \'(DC2Type:uuid)\'');
        $this->addSql('CREATE TABLE delete_log (id UUID NOT NULL, model_name VARCHAR(255) NOT NULL, is_tosync BOOLEAN DEFAULT true NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(id))');
        $this->addSql('COMMENT ON COLUMN delete_log.id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN delete_log.created_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('CREATE TABLE rulerz (id UUID NOT NULL, libelle VARCHAR(255) DEFAULT NULL, action TEXT DEFAULT NULL, is_tosync BOOLEAN DEFAULT true NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(id))');
        $this->addSql('COMMENT ON COLUMN rulerz.id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN rulerz.created_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('CREATE TABLE sent_message (id UUID NOT NULL, mail_from VARCHAR(255) NOT NULL, mail_to VARCHAR(255) NOT NULL, subject VARCHAR(255) NOT NULL, content TEXT DEFAULT NULL, is_tosync BOOLEAN DEFAULT true NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(id))');
        $this->addSql('COMMENT ON COLUMN sent_message.id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN sent_message.created_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('CREATE TABLE rulerz_execution (id UUID NOT NULL, rulerz_id UUID NOT NULL, event VARCHAR(255) DEFAULT NULL, entity_uid VARCHAR(255) DEFAULT NULL, status VARCHAR(255) DEFAULT NULL, execution_data TEXT DEFAULT NULL, is_tosync BOOLEAN DEFAULT true NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(id))');
        $this->addSql('CREATE INDEX idx_4c18c50cd6533704 ON rulerz_execution (rulerz_id)');
        $this->addSql('COMMENT ON COLUMN rulerz_execution.id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN rulerz_execution.rulerz_id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN rulerz_execution.created_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('CREATE TABLE sync_log (id UUID NOT NULL, from_datetime_sync TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, to_datetime_sync TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, origin VARCHAR(255) DEFAULT NULL, is_done BOOLEAN DEFAULT false NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(id))');
        $this->addSql('COMMENT ON COLUMN sync_log.id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN sync_log.created_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('CREATE TABLE exposition_visiteurneeds (id UUID NOT NULL, exposition_id UUID NOT NULL, has_genre BOOLEAN DEFAULT false NOT NULL, has_date_naissance BOOLEAN DEFAULT false NOT NULL, has_code_postal BOOLEAN DEFAULT false NOT NULL, has_ville BOOLEAN DEFAULT false NOT NULL, has_adresse BOOLEAN DEFAULT false NOT NULL, has_prenom BOOLEAN DEFAULT false NOT NULL, has_nom BOOLEAN DEFAULT false NOT NULL, has_csp BOOLEAN DEFAULT false NOT NULL, has_num_mobile BOOLEAN DEFAULT false NOT NULL, has_facebook_id BOOLEAN DEFAULT false NOT NULL, has_google_id BOOLEAN DEFAULT false NOT NULL, has_twitter_id BOOLEAN DEFAULT false NOT NULL, has_flickr_id BOOLEAN DEFAULT false NOT NULL, has_dailymotion_id BOOLEAN DEFAULT false NOT NULL, is_tosync BOOLEAN DEFAULT true NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(id))');
        $this->addSql('CREATE INDEX idx_b90578e288ed476f ON exposition_visiteurneeds (exposition_id)');
        $this->addSql('COMMENT ON COLUMN exposition_visiteurneeds.id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN exposition_visiteurneeds.exposition_id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN exposition_visiteurneeds.created_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('CREATE TABLE template_mail (id UUID NOT NULL, libelle VARCHAR(255) NOT NULL, contenu TEXT DEFAULT NULL, is_tosync BOOLEAN DEFAULT true NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(id))');
        $this->addSql('CREATE UNIQUE INDEX uniq_templatemail_libelle ON template_mail (libelle)');
        $this->addSql('COMMENT ON COLUMN template_mail.id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN template_mail.created_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('CREATE TABLE rulerz_listenner (id UUID NOT NULL, rulerz_id UUID NOT NULL, event VARCHAR(255) DEFAULT NULL, is_tosync BOOLEAN DEFAULT true NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(id))');
        $this->addSql('CREATE INDEX idx_fe925b0cd6533704 ON rulerz_listenner (rulerz_id)');
        $this->addSql('COMMENT ON COLUMN rulerz_listenner.id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN rulerz_listenner.rulerz_id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN rulerz_listenner.created_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('CREATE TABLE langue_exposition_visiteurneeds (exposition_visiteurneeds_id UUID NOT NULL, langue_id UUID NOT NULL, PRIMARY KEY(exposition_visiteurneeds_id, langue_id))');
        $this->addSql('CREATE INDEX idx_fab180f12aadbacd ON langue_exposition_visiteurneeds (langue_id)');
        $this->addSql('CREATE INDEX idx_fab180f15babc636 ON langue_exposition_visiteurneeds (exposition_visiteurneeds_id)');
        $this->addSql('COMMENT ON COLUMN langue_exposition_visiteurneeds.exposition_visiteurneeds_id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN langue_exposition_visiteurneeds.langue_id IS \'(DC2Type:uuid)\'');
        $this->addSql('CREATE TABLE evenement (id UUID NOT NULL, start_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, end_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL, libelle VARCHAR(255) NOT NULL, latitude VARCHAR(32) DEFAULT NULL, longitude VARCHAR(32) DEFAULT NULL, is_tosync BOOLEAN DEFAULT true NOT NULL, created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL, PRIMARY KEY(id))');
        $this->addSql('CREATE UNIQUE INDEX uniq_evenement_libelle ON evenement (libelle)');
        $this->addSql('COMMENT ON COLUMN evenement.id IS \'(DC2Type:uuid)\'');
        $this->addSql('COMMENT ON COLUMN evenement.created_at IS \'(DC2Type:datetime_immutable)\'');
        $this->addSql('ALTER TABLE evenement_exposition ADD CONSTRAINT fk_4d4b415d88ed476f FOREIGN KEY (exposition_id) REFERENCES exposition (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
        $this->addSql('ALTER TABLE evenement_exposition ADD CONSTRAINT fk_4d4b415dfd02f13 FOREIGN KEY (evenement_id) REFERENCES evenement (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
        $this->addSql('ALTER TABLE notification ADD CONSTRAINT fk_bf5476ca7f72333d FOREIGN KEY (visiteur_id) REFERENCES visiteur (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
        $this->addSql('ALTER TABLE notification ADD CONSTRAINT fk_bf5476cac1c5dc59 FOREIGN KEY (visite_id) REFERENCES visite (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
        $this->addSql('ALTER TABLE preferencemedia_exposition_visiteurneeds ADD CONSTRAINT fk_37d03c7f5babc636 FOREIGN KEY (exposition_visiteurneeds_id) REFERENCES exposition_visiteurneeds (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
        $this->addSql('ALTER TABLE preferencemedia_exposition_visiteurneeds ADD CONSTRAINT fk_37d03c7ff748211e FOREIGN KEY (preference_media_id) REFERENCES preferencemedia (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
        $this->addSql('ALTER TABLE rulerz_execution ADD CONSTRAINT fk_4c18c50cd6533704 FOREIGN KEY (rulerz_id) REFERENCES rulerz (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
        $this->addSql('ALTER TABLE exposition_visiteurneeds ADD CONSTRAINT fk_b90578e288ed476f FOREIGN KEY (exposition_id) REFERENCES exposition (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
        $this->addSql('ALTER TABLE rulerz_listenner ADD CONSTRAINT fk_fe925b0cd6533704 FOREIGN KEY (rulerz_id) REFERENCES rulerz (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
        $this->addSql('ALTER TABLE langue_exposition_visiteurneeds ADD CONSTRAINT fk_fab180f12aadbacd FOREIGN KEY (langue_id) REFERENCES langue (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
        $this->addSql('ALTER TABLE langue_exposition_visiteurneeds ADD CONSTRAINT fk_fab180f15babc636 FOREIGN KEY (exposition_visiteurneeds_id) REFERENCES exposition_visiteurneeds (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE');
    }
}
