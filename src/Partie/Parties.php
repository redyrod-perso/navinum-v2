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
 * Réglages du jeu gardés du début à la fin de la partie (#821) : colonnes `reglages` et `reglages_cle`, à part de l'état (ils
 * portent les secrets et peuvent être lourds). L'état n'a que leur clé, `reglages` ; enregistré sans elle (nouveau lobby), il
 * les efface.
 *
 * Partagé par l'API des parties (SessionController et les contrôleurs `Api\Partie…`) et le contrôle des scores (SessionScoreVerifier).
 */
final class Parties
{
    /** Parties sans activité depuis ce délai : supprimées (une partie dure quelques minutes). */
    public const CONSERVATION = '-2 days';

    /** Partie commencée sans activité depuis ce délai : ses joueurs ne sont plus « en partie » (#400). */
    public const EN_PARTIE = '-1 hour';

    public function __construct(private readonly Connection $connexion)
    {
    }

    public function get(string $sessionId): ?array
    {
        $donnees = $this->connexion->fetchOne('SELECT donnees FROM partie WHERE cle = ?', [self::cle($sessionId)]);
        $session = false === $donnees ? null : json_decode((string) $donnees, true);

        return \is_array($session) ? $session : null;
    }

    /**
     * Enregistre la partie (date d'activité `lastUpdate` mise à jour) et la rend telle qu'enregistrée : c'est elle qu'il
     * faut publier et rendre aux joueurs, avec son numéro.
     *
     * `revision` (#624) : numéro de l'état, plus grand à chaque enregistrement. Sur un réseau lent, une réponse peut arriver
     * après un état publié plus récent : le navigateur ignore le plus ancien des deux. L'heure en millisecondes, pour ne
     * pas repartir en arrière quand le groupe rouvre après avoir été vidé ; jamais moins que le précédent plus un.
     *
     * @return array<string, mixed>
     */
    public function save(string $sessionId, array $session): array
    {
        $session['lastUpdate'] = time();
        $session['revision'] = max((int) (microtime(true) * 1000), (int) ($session['revision'] ?? 0) + 1);
        $sansReglages = isset($session['reglages']) ? '' : ', reglages = NULL, reglages_cle = NULL';
        $this->connexion->executeStatement(
            'INSERT INTO partie (cle, groupe, code, donnees, maj_le) VALUES (:cle, :groupe, :code, :donnees, :maj)
             ON CONFLICT (cle) DO UPDATE SET donnees = EXCLUDED.donnees, code = EXCLUDED.code, maj_le = EXCLUDED.maj_le'.$sansReglages,
            [
                'cle' => self::cle($sessionId),
                'groupe' => mb_substr(\is_string($session['id'] ?? null) ? $session['id'] : $sessionId, 0, 100),
                'code' => \is_string($session['code'] ?? null) ? $session['code'] : null,
                'donnees' => json_encode($session, \JSON_UNESCAPED_UNICODE),
                'maj' => (new \DateTimeImmutable())->format('Y-m-d H:i:s'),
            ],
        );

        return $session;
    }

    /** Garde les réglages du jeu avec cette partie déjà enregistrée (#821), sous la clé que porte son état. */
    public function garderReglages(string $sessionId, string $cle, array $schema, array $config): void
    {
        $this->connexion->executeStatement('UPDATE partie SET reglages = ?, reglages_cle = ? WHERE cle = ?', [
            // Un nombre à virgule le reste (1.0), comme dans la configuration d'origine
            json_encode(['schema' => $schema, 'config' => $config], \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES | \JSON_PRESERVE_ZERO_FRACTION | \JSON_THROW_ON_ERROR),
            $cle,
            self::cle($sessionId),
        ]);
    }

    /**
     * Réglages gardés sous cette clé (secrets compris), ou null. `$enCours` : seulement pour une partie en cours de cet
     * interactif, dans cette étape (null : hors d'une étape).
     *
     * @param array{interactif: string, etape: ?string}|null $enCours
     *
     * @return array{schema: array, config: array}|null
     */
    public function reglages(string $cle, ?array $enCours = null): ?array
    {
        if (1 !== preg_match('/^[a-f0-9]{32}$/', $cle)) {
            return null;
        }
        $sql = 'SELECT reglages FROM partie WHERE reglages_cle = ? AND reglages IS NOT NULL';
        $valeurs = [$cle];
        if (null !== $enCours) {
            $sql .= " AND donnees->>'status' = 'playing' AND donnees->>'interactif' = ? AND COALESCE(donnees->>'etape', '') = ?";
            array_push($valeurs, $enCours['interactif'], $enCours['etape'] ?? '');
        }
        $reglages = $this->connexion->fetchOne($sql.' LIMIT 1', $valeurs);
        $reglages = false === $reglages ? null : json_decode((string) $reglages, true);

        return \is_array($reglages['schema'] ?? null) && \is_array($reglages['config'] ?? null) ? $reglages : null;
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

    /**
     * Visiteurs en train de jouer (#400, « En partie » dans la présence du portail) : joueurs d'une partie commencée
     * (`playing`) active depuis moins de EN_PARTIE, sans ceux qui ont quitté leur page. Rend visiteur → interactif.
     *
     * @return array<string, string|null>
     */
    public function visiteursEnPartie(): array
    {
        $depuis = (new \DateTimeImmutable(self::EN_PARTIE))->format('Y-m-d H:i:s');
        $joueurs = [];
        foreach ($this->connexion->fetchFirstColumn('SELECT donnees FROM partie WHERE maj_le >= ?', [$depuis]) as $donnees) {
            $session = json_decode((string) $donnees, true);
            // Partie d'un seul joueur gardée pour son retour (#809) : le suivi a constaté qu'il n'y est plus
            $attendue = \is_array($session) && Retour::gardeeSeul($session) && isset($session['personneDepuis']);
            if (!\is_array($session) || $attendue || 'playing' !== ($session['status'] ?? null)) {
                continue;
            }
            foreach (\is_array($session['players'] ?? null) ? $session['players'] : [] as $joueur) {
                if (\is_array($joueur) && \is_string($joueur['visiteur'] ?? null) && !Retour::parti($joueur)) {
                    $joueurs[$joueur['visiteur']] = \is_string($session['interactif'] ?? null) ? $session['interactif'] : null;
                }
            }
        }

        return $joueurs;
    }

    /**
     * Parties où ce visiteur a une invitation nominative en attente (#426) : seulement celles modifiées depuis moins de
     * la durée d'une invitation (une invitation s'écrit avec la partie). Rend identifiant de partie → partie.
     *
     * @return array<string, array<string, mixed>>
     */
    public function avecInvitation(string $visiteur, int $maintenant): array
    {
        $depuis = (new \DateTimeImmutable('@'.($maintenant - InvitationsNominatives::DUREE)))->setTimezone(new \DateTimeZone(date_default_timezone_get()))->format('Y-m-d H:i:s');
        $parties = [];
        foreach ($this->connexion->fetchFirstColumn('SELECT donnees FROM partie WHERE maj_le >= ?', [$depuis]) as $donnees) {
            $session = json_decode((string) $donnees, true);
            if (\is_array($session) && 'lobby' === ($session['status'] ?? null) && \is_string($session['id'] ?? null)
                && null !== InvitationsNominatives::de($session, $visiteur, $maintenant)) {
                $parties[self::id($session['id'], \is_string($session['interactif'] ?? null) ? $session['interactif'] : null)] = $session;
            }
        }

        return $parties;
    }

    /**
     * Parties ouvertes (#498, {@see PartiesOuvertes}) modifiées depuis l'instant `$depuis` (secondes) : celles dont les
     * données portent `ouverte: { … }`. Le filtre fin (lobby, places, hôte) est fait par PartiesOuvertes.
     *
     * @return list<array<string, mixed>>
     */
    public function ouvertes(int $depuis): array
    {
        $depuis = (new \DateTimeImmutable('@'.$depuis))->setTimezone(new \DateTimeZone(date_default_timezone_get()))->format('Y-m-d H:i:s');
        $parties = [];
        foreach ($this->connexion->fetchFirstColumn('SELECT donnees FROM partie WHERE maj_le >= ? AND CAST(donnees AS TEXT) LIKE ?', [$depuis, '%"ouverte":{%']) as $donnees) {
            $session = json_decode((string) $donnees, true);
            if (\is_array($session) && \is_array($session['ouverte'] ?? null)) {
                $parties[] = $session;
            }
        }

        return $parties;
    }

    /**
     * Parties actives depuis `$depuis` (#448, Admin › Santé › Chronologie), la plus récente d'abord : clé, code, nom du
     * groupe, dernière activité et nombre de joueurs (aucune donnée des joueurs).
     *
     * @return list<array{cle: string, code: ?string, groupe: string, majLe: \DateTimeImmutable, joueurs: int}>
     */
    public function recentes(string $depuis = '-24 hours', int $max = 50): array
    {
        $lignes = $this->connexion->fetchAllAssociative(
            'SELECT cle, code, groupe, donnees, maj_le FROM partie WHERE maj_le >= ? ORDER BY maj_le DESC LIMIT '.max(1, $max),
            [(new \DateTimeImmutable($depuis))->format('Y-m-d H:i:s')],
        );

        return array_map(static function (array $l): array {
            $session = json_decode((string) $l['donnees'], true);

            return [
                'cle' => (string) $l['cle'],
                'code' => null === $l['code'] ? null : (string) $l['code'],
                'groupe' => (string) $l['groupe'],
                'majLe' => new \DateTimeImmutable((string) $l['maj_le']),
                'joueurs' => \is_array($session['players'] ?? null) ? \count($session['players']) : 0,
            ];
        }, $lignes);
    }

    /**
     * Parties à suivre pour les abandons (#532) : identifiants des parties actives depuis CONSERVATION et pas finies. Une
     * partie finie n'est jamais close par ce suivi : inutile de relire son état et sa présence à chaque passage (#609), sauf si
     * un résultat y attend encore d'être compté (`aCrediter`, #629).
     *
     * @return list<string>
     */
    public function aSuivre(): array
    {
        $lignes = $this->connexion->fetchAllAssociative(
            "SELECT donnees->>'id' AS id, donnees->>'interactif' AS interactif FROM partie WHERE maj_le >= ? AND (donnees->>'status' IS DISTINCT FROM 'finished' OR CAST(donnees AS TEXT) LIKE '%\"aCrediter\":{%') AND donnees->>'id' IS NOT NULL",
            [(new \DateTimeImmutable(self::CONSERVATION))->format('Y-m-d H:i:s')],
        );

        return array_map(static fn (array $l): string => self::id((string) $l['id'], $l['interactif']), $lignes);
    }

    /**
     * Enregistre une note interne de la partie (#532) sans la compter comme une activité (`lastUpdate` et date de
     * modification inchangés).
     */
    public function annoter(string $sessionId, array $session): void
    {
        $this->connexion->executeStatement('UPDATE partie SET donnees = ? WHERE cle = ?', [json_encode($session, \JSON_UNESCAPED_UNICODE), self::cle($sessionId)]);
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
