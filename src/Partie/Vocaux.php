<?php

namespace App\Partie;

use App\Service\ModeBorne;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;

/**
 * Messages vocaux courts entre les joueurs d'une partie (#265) : un joueur maintient un bouton, sa voix (20 s au plus)
 * est envoyée à son groupe, qui l'entend à la fin de l'enregistrement. Pas de conversation continue, pas de service
 * extérieur : les fichiers passent par Navinum.
 *
 * ## Conservation courte
 * Un fichier par message, dans un dossier par partie (`<dossier>/<Parties::cle()>/`), hors de `public/` et hors de la
 * base (donc jamais dans ses sauvegardes) : lu par l'API, joueurs de la partie seulement. Effacés quand la partie
 * n'est plus en cours (fin, nouveau lobby, suppression), et par `purger()` au-delà de CONSERVATION (filet de sécurité :
 * appelée par l'application à chaque envoi et création de partie, et par la purge RGPD planifiée).
 *
 * ## Réglages
 * - le jeu (manifeste), à la racine de son `configSchema` : `"x-navinum": { "vocal": false }` (aucun message vocal) ou
 *   `{ "vocal": { "duree": 15 } }` (durée maximale en secondes, DUREE_DEFAUT par défaut, DUREE_MAX au plus) ;
 * - le musée (configuration du placement ou de l'interactif) : `vocal: false` les coupe ; le mode borne aussi
 *   ({@see ModeBorne} : appareil partagé, pas de micro).
 *
 * ## Contrôles
 * Type reconnu à son contenu (WebM, Ogg ou MP4, jamais au type déclaré), taille ≤ TAILLE_MAX et cohérente avec la durée
 * déclarée (DEBIT_MAX octets par seconde, plus ENTETE), durée déclarée ≤ durée maximale (la durée n'est pas mesurée :
 * la taille borne le contenu réel). Débit : un message toutes les INTERVALLE ms par joueur et par partie, et autant
 * par visiteur toutes parties confondues (petite rafale tolérée, voir Signaux). Partie d'au moins deux joueurs.
 *
 * ## Disque
 * MAX_PAR_PARTIE messages par partie ; place totale bornée par `VOCAUX_DISQUE_MAX` (`.env`) : au-delà, purge des
 * messages oubliés, puis refus tant que la place manque.
 */
final class Vocaux
{
    public const DUREE_DEFAUT = 20;
    /** Durée maximale acceptée, quelle que soit la configuration (secondes). */
    public const DUREE_MAX = 30;
    /** Tolérance sur la durée déclarée (ms) : l'arrêt automatique du navigateur n'est pas exact. */
    public const TOLERANCE = 1000;
    /** Taille maximale d'un message (octets) : 30 s à 128 kbit/s. */
    public const TAILLE_MAX = 480_000;
    /** Débit maximal accepté (octets par seconde de durée déclarée) : 128 kbit/s (la voix en Opus en demande ~24). */
    public const DEBIT_MAX = 16_000;
    /** Octets accordés en plus du débit (en-têtes du conteneur). */
    public const ENTETE = 16_000;
    /** Intervalle minimal entre deux messages d'un joueur (ms). */
    public const INTERVALLE = 3000;
    /** Messages gardés par partie : au-delà, les plus anciens (déjà entendus) sont effacés ; borne le disque. */
    public const MAX_PAR_PARTIE = 60;
    /** Au-delà, un fichier est effacé même si sa partie semble encore en cours. */
    public const CONSERVATION = '-6 hours';

    /** Extension → type MIME servi. */
    public const TYPES = ['webm' => 'audio/webm', 'ogg' => 'audio/ogg', 'm4a' => 'audio/mp4'];

    private const MOTIF_FICHIER = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webm|ogg|m4a)$/';

    public function __construct(
        #[Autowire('%kernel.project_dir%/var/vocaux/%kernel.environment%')] private readonly string $dossier,
        private readonly ClockInterface $clock,
        #[Autowire('%env(int:VOCAUX_DISQUE_MAX)%')] private readonly int $disqueMax = 200_000_000,
    ) {
    }

    /** Place occupée par tous les messages (octets) : un `glob` des dossiers de parties, bon marché à cette échelle. */
    public function taille(): int
    {
        $total = 0;
        foreach (glob($this->dossier.'/*/*') ?: [] as $fichier) {
            $total += (int) @filesize($fichier);
        }

        return $total;
    }

    /**
     * Reste-t-il de la place pour un message de `$taille` octets (VOCAUX_DISQUE_MAX) ? Sinon, purge les messages
     * oubliés (purger()) et regarde à nouveau.
     */
    public function placePour(int $taille): bool
    {
        if ($this->taille() + $taille <= $this->disqueMax) {
            return true;
        }
        $this->purger();

        return $this->taille() + $taille <= $this->disqueMax;
    }

    /**
     * Réglages d'une partie : `actif` et `duree` maximale (secondes), d'après le `configSchema` du jeu et la
     * configuration du lancement (voir la classe).
     *
     * @return array{actif: bool, duree: int}
     */
    public static function reglages(?array $schema, array $config): array
    {
        $declare = $schema['x-navinum']['vocal'] ?? null;
        $duree = \is_array($declare) && \is_int($declare['duree'] ?? null) ? $declare['duree'] : self::DUREE_DEFAUT;

        return [
            'actif' => false !== $declare && false !== ($config['vocal'] ?? null) && !ModeBorne::actif($config),
            'duree' => min(self::DUREE_MAX, max(1, $duree)),
        ];
    }

    /** Extension d'après les premiers octets du fichier (WebM, Ogg, MP4), ou null si le type n'est pas accepté. */
    public static function typeDe(string $debut): ?string
    {
        return match (true) {
            str_starts_with($debut, "\x1A\x45\xDF\xA3") => 'webm',
            str_starts_with($debut, 'OggS') => 'ogg',
            'ftyp' === substr($debut, 4, 4) => 'm4a',
            default => null,
        };
    }

    /** Message d'erreur si la taille ou la durée déclarée (ms) ne conviennent pas, sinon null. */
    public static function controler(int $taille, mixed $dureeMs, int $dureeMax): ?string
    {
        if (!\is_int($dureeMs) || $dureeMs <= 0 || $dureeMs > $dureeMax * 1000 + self::TOLERANCE) {
            return \sprintf('Durée invalide : %d secondes au plus.', $dureeMax);
        }
        if ($taille <= 0 || $taille > self::TAILLE_MAX || $taille > self::ENTETE + (int) ceil(self::DEBIT_MAX * $dureeMs / 1000)) {
            return 'Fichier trop volumineux pour sa durée.';
        }

        return null;
    }

    /**
     * Enregistre un message de la partie `$sessionId` ; rend le nom du fichier. Les métadonnées (émetteur, durée) sont
     * gardées à côté, pour un signalement.
     *
     * @param array{joueur: string, visiteur: string, duree: int} $meta
     */
    public function enregistrer(string $sessionId, string $contenu, string $extension, array $meta): string
    {
        $dossier = $this->dossierDe($sessionId);
        if (!is_dir($dossier) && !mkdir($dossier, 0o770, true) && !is_dir($dossier)) {
            throw new \RuntimeException('Dossier des messages vocaux impossible à créer.');
        }
        $nom = Uuid::v7()->toRfc4122().'.'.$extension; // ordonné dans le temps (limiter()), 74 bits aléatoires
        file_put_contents("$dossier/$nom", $contenu, \LOCK_EX);
        file_put_contents("$dossier/".pathinfo($nom, \PATHINFO_FILENAME).'.json', json_encode($meta + ['a' => $this->clock->now()->format(\DATE_ATOM)]), \LOCK_EX);
        $this->limiter($dossier);

        return $nom;
    }

    /** Chemin d'un message de la partie, s'il existe (nom contrôlé : aucun accès hors du dossier de la partie). */
    public function chemin(string $sessionId, string $fichier): ?string
    {
        if (!preg_match(self::MOTIF_FICHIER, $fichier)) {
            return null;
        }
        $chemin = $this->dossierDe($sessionId).'/'.$fichier;

        return is_file($chemin) ? $chemin : null;
    }

    /** Métadonnées d'un message (émetteur, durée, date), ou null. */
    public function meta(string $sessionId, string $fichier): ?array
    {
        $chemin = $this->chemin($sessionId, $fichier);
        $meta = null === $chemin ? null : json_decode((string) @file_get_contents(substr($chemin, 0, (int) strrpos($chemin, '.')).'.json'), true);

        return \is_array($meta) ? $meta : null;
    }

    /** Efface tous les messages d'une partie ; rend le nombre de messages effacés. */
    public function effacer(string $sessionId): int
    {
        return $this->viderDossier($this->dossierDe($sessionId), null);
    }

    /** Efface tous les messages de toutes les parties. */
    public function toutEffacer(): int
    {
        $n = 0;
        foreach (glob($this->dossier.'/*', \GLOB_ONLYDIR) ?: [] as $dossier) {
            $n += $this->viderDossier($dossier, null);
        }

        return $n;
    }

    /** Efface les messages plus anciens que CONSERVATION (toutes parties) ; rend leur nombre. */
    public function purger(): int
    {
        $limite = $this->clock->now()->modify(self::CONSERVATION)->getTimestamp();
        $n = 0;
        foreach (glob($this->dossier.'/*', \GLOB_ONLYDIR) ?: [] as $dossier) {
            $n += $this->viderDossier($dossier, $limite);
        }

        return $n;
    }

    /** Messages présents pour une partie (noms de fichiers audio). */
    public function liste(string $sessionId): array
    {
        return array_values(array_filter(array_map('basename', glob($this->dossierDe($sessionId).'/*') ?: []),
            static fn (string $f): bool => 1 === preg_match(self::MOTIF_FICHIER, $f)));
    }

    /** Garde les MAX_PAR_PARTIE messages les plus récents du dossier (noms UUID v7 : l'ordre des noms est celui d'écriture). */
    private function limiter(string $dossier): void
    {
        $messages = array_values(array_filter(glob($dossier.'/*') ?: [], static fn (string $f): bool => 1 === preg_match(self::MOTIF_FICHIER, basename($f))));
        if (\count($messages) <= self::MAX_PAR_PARTIE) {
            return;
        }
        usort($messages, static fn (string $a, string $b): int => basename($a) <=> basename($b));
        foreach (\array_slice($messages, 0, \count($messages) - self::MAX_PAR_PARTIE) as $ancien) {
            @unlink($ancien);
            @unlink(substr($ancien, 0, (int) strrpos($ancien, '.')).'.json');
        }
    }

    private function dossierDe(string $sessionId): string
    {
        return $this->dossier.'/'.Parties::cle($sessionId);
    }

    /** Efface les fichiers du dossier (tous, ou ceux modifiés avant `$limite`), puis le dossier s'il est vide. */
    private function viderDossier(string $dossier, ?int $limite): int
    {
        if (!is_dir($dossier)) {
            return 0;
        }
        $n = 0;
        foreach (glob($dossier.'/*') ?: [] as $fichier) {
            if (null === $limite || (int) filemtime($fichier) < $limite) {
                $n += preg_match(self::MOTIF_FICHIER, basename($fichier)) ? 1 : 0;
                @unlink($fichier);
            }
        }
        if ([] === (glob($dossier.'/*') ?: [])) {
            @rmdir($dossier);
        }

        return $n;
    }
}
