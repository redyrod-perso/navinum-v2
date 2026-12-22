<?php

namespace App\Incidents;

use Symfony\Component\Uid\Uuid;

/**
 * Lot d'incidents envoyé par la librairie `@navinum/api` (#546, module `incidents`) à `POST /api/incidents` :
 * erreurs de la librairie chez un joueur (API, temps réel) et incidents signalés par un interactif, déjà groupés.
 *
 * `{ incidents: [{ module, code, nombre, premiere, derniere, message?, statut?, requete? }], perdus?, contexte }` :
 * - `module` : partie de la librairie ou du jeu (MOTIF_MODULE), `code` : code du catalogue ou du jeu (MOTIF_CODE) ;
 *   un incident sans eux est ignoré ;
 * - `nombre` : occurrences (borné à MAX_NOMBRE), `premiere` / `derniere` : heures en millisecondes (horloge commune),
 *   hors de [FENETRE_PASSE avant, FENETRE_FUTUR après] l'heure du serveur, omises ;
 * - `message` : MESSAGE_MAX caractères au plus (rendu en `detail`), adresses e-mail, jetons et longues suites de chiffres masqués
 *   ({@see self::messageCourt()}) ;
 * - `requete` : `{ methode, chemin }` de l'appel en cause : le contrôleur n'en garde que le nom de la route,
 *   jamais le chemin (il peut contenir le nom d'un groupe) ;
 * - `contexte` : `interactif` (UUID), `versionInteractif`, `versionLibrairie`, `appareil` `{ type, systeme,
 *   navigateur }` ramené à des valeurs connues.
 *
 * Le lot entier est refusé (message d'erreur rendu) s'il n'a pas cette forme ou dépasse MAX_INCIDENTS.
 */
final class LotIncidents
{
    public const MAX_INCIDENTS = 20;
    /** Taille maximale du corps de la requête (octets), contrôlée avant décodage */
    public const TAILLE_CORPS = 16384;
    public const MESSAGE_MAX = 200;
    public const MAX_NOMBRE = 100000;
    public const MOTIF_MODULE = '/^[a-z][a-z0-9._-]{0,31}$/';
    public const MOTIF_CODE = '/^[A-Z][A-Z0-9_]{1,47}$/';
    private const MOTIF_VERSION = '/^[0-9A-Za-z.+-]{1,32}$/';
    /** Un incident peut avoir attendu dans le navigateur (page en veille, envoi refusé puis repris) : 1 h admise */
    public const FENETRE_PASSE = 3_600_000;
    public const FENETRE_FUTUR = 60_000;
    private const METHODES = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
    private const TYPES = ['telephone', 'tablette', 'ordinateur', 'inconnu'];
    private const SYSTEMES = ['android', 'ios', 'windows', 'macos', 'chromeos', 'linux', 'autre'];
    private const NAVIGATEURS = ['chrome', 'safari', 'firefox', 'edge', 'samsung', 'opera', 'autre'];

    /**
     * Lot décodé, validé et ramené à des valeurs sûres.
     *
     * @param int $maintenant Heure du serveur en millisecondes
     *
     * @return array{incidents: list<array<string, mixed>>, perdus: int, ignores: int, contexte: array<string, mixed>}|string
     *                                                                                                                      Lot prêt pour le journal, ou message d'erreur s'il est refusé
     */
    public static function lire(mixed $corps, int $maintenant): array|string
    {
        $liste = \is_array($corps) ? ($corps['incidents'] ?? null) : null;
        if (!\is_array($liste) || !array_is_list($liste)) {
            return 'Lot attendu : { incidents: [ … ], contexte: { … } }.';
        }
        if (\count($liste) > self::MAX_INCIDENTS) {
            return \sprintf('%d incidents au plus par envoi.', self::MAX_INCIDENTS);
        }
        $incidents = [];
        $ignores = 0;
        foreach ($liste as $brut) {
            $incident = \is_array($brut) ? self::incident($brut, $maintenant) : null;
            if (null === $incident) {
                ++$ignores;
                continue;
            }
            $incidents[] = $incident;
        }
        $perdus = $corps['perdus'] ?? 0;

        return [
            'incidents' => $incidents,
            'perdus' => \is_int($perdus) ? max(0, min($perdus, self::MAX_NOMBRE)) : 0,
            'ignores' => $ignores,
            'contexte' => self::contexte(\is_array($corps['contexte'] ?? null) ? $corps['contexte'] : []),
        ];
    }

    /**
     * Message court et sans donnée personnelle : adresses e-mail, jetons (visiteur, appareil, JWT) et suites de six
     * chiffres ou plus masqués, espaces resserrés, MESSAGE_MAX caractères au plus.
     */
    public static function messageCourt(mixed $texte): ?string
    {
        if (!\is_string($texte)) {
            return null;
        }
        $propre = preg_replace(
            ['/[^\s@]+@[^\s@]+\.[^\s@]+/u', '/\b(?:nvv\d|nva\d)\.[\w.-]+/u', '/\beyJ[\w-]+\.[\w-]+\.[\w-]*/u', '/\d{6,}/u', '/\s+/u'],
            ['[e-mail]', '[jeton]', '[jeton]', '[nombre]', ' '],
            $texte,
        );
        $propre = trim((string) $propre);
        if ('' === $propre) {
            return null;
        }

        return mb_strlen($propre) > self::MESSAGE_MAX ? mb_substr($propre, 0, self::MESSAGE_MAX - 1).'…' : $propre;
    }

    /** @return array<string, mixed>|null */
    private static function incident(array $brut, int $maintenant): ?array
    {
        $module = $brut['module'] ?? null;
        $code = $brut['code'] ?? null;
        if (!\is_string($module) || 1 !== preg_match(self::MOTIF_MODULE, $module) || !\is_string($code) || 1 !== preg_match(self::MOTIF_CODE, $code)) {
            return null;
        }
        $nombre = $brut['nombre'] ?? 1;
        $incident = [
            'module' => $module,
            'code' => $code,
            'nombre' => \is_int($nombre) ? max(1, min($nombre, self::MAX_NOMBRE)) : 1,
        ];
        foreach (['premiere', 'derniere'] as $champ) {
            $date = $brut[$champ] ?? null;
            if (\is_int($date) && $date >= $maintenant - self::FENETRE_PASSE && $date <= $maintenant + self::FENETRE_FUTUR) {
                $incident[$champ] = self::iso($date);
            }
        }
        $statut = $brut['statut'] ?? null;
        if (\is_int($statut) && $statut >= 100 && $statut <= 599) {
            $incident['statut'] = $statut;
        }
        if (null !== $message = self::messageCourt($brut['message'] ?? null)) {
            $incident['detail'] = $message; // « message » est déjà celui de la ligne du journal
        }
        $requete = $brut['requete'] ?? null;
        if (\is_array($requete) && \in_array($requete['methode'] ?? null, self::METHODES, true)
            && \is_string($requete['chemin'] ?? null) && str_starts_with($requete['chemin'], '/api/') && \strlen($requete['chemin']) <= 300) {
            $incident['requete'] = ['methode' => $requete['methode'], 'chemin' => $requete['chemin']];
        }

        return $incident;
    }

    /** @return array<string, mixed> */
    private static function contexte(array $brut): array
    {
        $version = static fn (mixed $v): ?string => \is_string($v) && 1 === preg_match(self::MOTIF_VERSION, $v) ? $v : null;
        $interactif = $brut['interactif'] ?? null;
        $appareil = \is_array($brut['appareil'] ?? null) ? $brut['appareil'] : [];
        $parmi = static fn (mixed $v, array $valeurs, string $defaut): string => \is_string($v) && \in_array($v, $valeurs, true) ? $v : $defaut;

        return [
            'interactif' => \is_string($interactif) && Uuid::isValid($interactif) ? $interactif : null,
            'versionInteractif' => $version($brut['versionInteractif'] ?? null),
            'versionLibrairie' => $version($brut['versionLibrairie'] ?? null),
            'appareil' => [
                'type' => $parmi($appareil['type'] ?? null, self::TYPES, 'inconnu'),
                'systeme' => $parmi($appareil['systeme'] ?? null, self::SYSTEMES, 'autre'),
                'navigateur' => $parmi($appareil['navigateur'] ?? null, self::NAVIGATEURS, 'autre'),
            ],
        ];
    }

    /** Date ISO 8601 en UTC, à la milliseconde. */
    private static function iso(int $millisecondes): string
    {
        return \DateTimeImmutable::createFromFormat('U.v', \sprintf('%d.%03d', intdiv($millisecondes, 1000), $millisecondes % 1000))
            ->format('Y-m-d\TH:i:s.vP');
    }
}
