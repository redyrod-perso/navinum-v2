<?php

namespace App\Partie;

use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Platforms\PostgreSQLPlatform;

/**
 * Stockage des parties multijoueur (une par groupe et par interactif), en base (#96, table `partie`) : l'état complet
 * de la partie en JSON, sous une clé = hachage de `id()` (interactif + nom du groupe, #146 ; n'importe quel nom saisi
 * reste une simple clé). Les méthodes reçoivent cet identifiant de partie.
 *
 * Mises à jour concurrentes : `sousVerrou()` exécute une action (lire, modifier, enregistrer) dans une transaction
 * qui tient un verrou propre à la partie (PostgreSQL, verrou consultatif) : deux joueurs qui marquent en même temps
 * ne s'écrasent plus. Les parties sans activité depuis 2 jours sont supprimées.
 *
 * Code d'invitation (#105) : colonne `code`, unique, pour retrouver une partie sans connaître son nom ni son interactif.
 *
 * Partagé par l'API des sessions (SessionController) et le contrôle des scores (SessionScoreVerifier).
 */
final class Parties
{
    /** Parties sans activité depuis ce délai : supprimées (une partie dure quelques minutes). */
    public const CONSERVATION = '-2 days';

    public function __construct(private readonly Connection $connexion)
    {
    }

    public function get(string $sessionId): ?array
    {
        $donnees = $this->connexion->fetchOne('SELECT donnees FROM partie WHERE cle = ?', [self::cle($sessionId)]);
        $session = false === $donnees ? null : json_decode((string) $donnees, true);

        return \is_array($session) ? $session : null;
    }

    public function save(string $sessionId, array $session): void
    {
        $session['lastUpdate'] = time();
        $this->connexion->executeStatement(
            'INSERT INTO partie (cle, groupe, code, donnees, maj_le) VALUES (:cle, :groupe, :code, :donnees, :maj)
             ON CONFLICT (cle) DO UPDATE SET donnees = EXCLUDED.donnees, code = EXCLUDED.code, maj_le = EXCLUDED.maj_le',
            [
                'cle' => self::cle($sessionId),
                'groupe' => mb_substr(\is_string($session['id'] ?? null) ? $session['id'] : $sessionId, 0, 100),
                'code' => \is_string($session['code'] ?? null) ? $session['code'] : null,
                'donnees' => json_encode($session, \JSON_UNESCAPED_UNICODE),
                'maj' => (new \DateTimeImmutable())->format('Y-m-d H:i:s'),
            ],
        );
    }

    /**
     * Partie dont le code d'invitation est `$code` (#105), ou null. L'identifiant de partie s'en déduit :
     * `Parties::id($session['id'], $session['interactif'] ?? null)`.
     */
    public function parCode(string $code): ?array
    {
        $donnees = $this->connexion->fetchOne('SELECT donnees FROM partie WHERE code = ?', [$code]);
        $session = false === $donnees ? null : json_decode((string) $donnees, true);

        return \is_array($session) ? $session : null;
    }

    /** Ce code d'invitation est-il déjà pris par une partie ? */
    public function codePris(string $code): bool
    {
        return false !== $this->connexion->fetchOne('SELECT 1 FROM partie WHERE code = ?', [$code]);
    }

    public function delete(string $sessionId): void
    {
        $this->connexion->executeStatement('DELETE FROM partie WHERE cle = ?', [self::cle($sessionId)]);
    }

    /** Supprime toutes les parties ; renvoie leur nombre. */
    public function clear(): int
    {
        return (int) $this->connexion->executeStatement('DELETE FROM partie');
    }

    /** Supprime les parties sans activité depuis CONSERVATION ; renvoie leur nombre. */
    public function nettoyer(): int
    {
        return (int) $this->connexion->executeStatement('DELETE FROM partie WHERE maj_le < ?', [(new \DateTimeImmutable(self::CONSERVATION))->format('Y-m-d H:i:s')]);
    }

    /**
     * Exécute `$action` sous le verrou de la partie : aucune autre action sur la même partie ne peut s'intercaler
     * entre la lecture et l'enregistrement. Le verrou est libéré à la fin de la transaction.
     *
     * @template T
     *
     * @param callable(): T $action
     *
     * @return T
     */
    public function sousVerrou(string $sessionId, callable $action): mixed
    {
        return $this->connexion->transactional(function () use ($sessionId, $action) {
            if ($this->connexion->getDatabasePlatform() instanceof PostgreSQLPlatform) {
                $this->connexion->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', ['partie:'.self::cle($sessionId)]);
            }

            return $action();
        });
    }

    /**
     * Identifiant d'une partie (#146) : deux interactifs qui ont chacun un groupe « Classe 4B » ont deux parties. Sans interactif connu : le nom seul.
     */
    public static function id(string $groupe, ?string $interactif): string
    {
        return null === $interactif ? $groupe : $interactif.'/'.$groupe;
    }

    /** Clé d'une partie (hachage de son identifiant), aussi utilisée pour son topic Mercure. */
    public static function cle(string $sessionId): string
    {
        return hash('sha256', $sessionId);
    }
}
