<?php

namespace App\Partie;

use App\TempsReel\JournalNavigateur;
use App\TempsReel\JournalTempsReel;

/**
 * Signaux des joueurs dans le journal temps réel (#609). Une ligne par signal remplissait le disque (plusieurs par seconde
 * et par joueur) sans rien apprendre. À la place :
 * - `signaux` : un bilan par joueur et par minute (`de`, `a`, `acceptes`, `types`, et s'il y en a `refus`, `echecs`,
 *   `lentes`), écrit au premier signal de la minute suivante, au départ du joueur ou à la fin de la partie ;
 * - `signal.refuse` : le premier refus pour débit de la minute ;
 * - `publication` (la ligne habituelle, entière) : la première publication en échec ou lente de la minute.
 *
 * Le bilan vit dans l'état du limiteur ({@see Signaux}) : rien en mémoire du service. Celui d'un joueur qui disparaît sans
 * prévenir et ne revient pas est perdu (une minute au plus) ; ses appels restent dans le journal d'accès de l'API.
 */
final class JournalSignaux
{
    /** Publication d'un signal jugée lente à partir de cette durée (ms). */
    public const LENTE_MS = 1000;

    public function __construct(
        private readonly Signaux $signaux,
        private readonly JournalTempsReel $journal,
    ) {
    }

    /**
     * Compte un signal : true s'il respecte l'intervalle du groupe, false s'il est à refuser.
     *
     * @param string               $partie   Clé de la partie (`Parties::cle()`)
     * @param array<string, mixed> $session  Partie (son code va au journal)
     * @param string               $emetteur Identifiant de l'émetteur (jamais écrit dans le journal)
     * @param string               $nom      Son pseudo dans la partie
     */
    public function accepter(string $partie, array $session, string $emetteur, string $nom, int $intervalle, string $type): bool
    {
        $compte = $this->signaux->compter(self::cle($partie, $emetteur), $intervalle, $type);
        if (null !== $compte['bilan']) {
            $this->ecrire($partie, $session, $nom, $compte['bilan']);
        }
        if ($compte['premierRefus']) {
            $this->journal->noter('signal.refuse', self::commun($partie, $session, $nom) + ['type' => $type, 'intervalle' => $intervalle]);
        }

        return $compte['accepte'];
    }

    /**
     * La ligne `publication` de ce signal est-elle à écrire ? Seulement la première de la minute en échec, ou lente.
     *
     * @param array<string, mixed> $ligne
     */
    public function aNoter(string $partie, string $emetteur, array $ligne): bool
    {
        $genre = match (true) {
            true !== ($ligne['ok'] ?? null) => 'echecs',
            ($ligne['duree_ms'] ?? 0) >= self::LENTE_MS => 'lentes',
            default => null,
        };

        return null !== $genre && $this->signaux->incident(self::cle($partie, $emetteur), $genre);
    }

    /**
     * Écrit les bilans en cours des joueurs et des bots de la partie, ou d'un seul joueur (rang `$index`) qui la quitte.
     *
     * @param array<string, mixed> $session
     */
    public function solder(string $partie, array $session, ?int $index = null): void
    {
        $joueurs = $session['players'] ?? [];
        $emetteurs = array_column(null === $index ? $joueurs : [$joueurs[$index]], 'name', 'visiteur');
        foreach (null === $index ? $session['bots'] ?? [] : [] as $bot) {
            $emetteurs[self::bot($bot['id'])] = $bot['name'];
        }
        foreach ($emetteurs as $emetteur => $nom) {
            $bilan = $this->signaux->solder(self::cle($partie, (string) $emetteur));
            if (null !== $bilan) {
                // L'appel en cours peut être celui d'un autre joueur : pas de connexion plutôt qu'une fausse
                $this->ecrire($partie, $session, (string) $nom, $bilan, null === $index ? ['connexion' => null] : []);
            }
        }
    }

    /** Émetteur d'un signal envoyé au nom d'un bot (#332) : son débit se compte à part. */
    public static function bot(string $id): string
    {
        return 'bot|'.$id;
    }

    private static function cle(string $partie, string $emetteur): string
    {
        return $partie.'|'.$emetteur;
    }

    /** @return array<string, mixed> */
    private static function commun(string $partie, array $session, string $nom): array
    {
        return ['cle' => $partie, 'partie' => \is_string($session['code'] ?? null) ? $session['code'] : null, 'emetteur' => $nom];
    }

    private function ecrire(string $partie, array $session, string $nom, array $bilan, array $champs = []): void
    {
        $bilan['de'] = JournalNavigateur::iso((int) $bilan['de']);
        $bilan['a'] = JournalNavigateur::iso((int) $bilan['a']);
        foreach (['refus', 'echecs', 'lentes'] as $anomalie) {
            $bilan[$anomalie] = $bilan[$anomalie] ?: null; // zéro : pas écrit
        }
        $this->journal->noter('signaux', $champs + self::commun($partie, $session, $nom) + $bilan);
    }
}
