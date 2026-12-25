<?php

namespace App\Partie;

use App\TempsReel\TempsReel;

/**
 * Canal temps réel (Mercure, privé) d'une partie : son topic, l'autorisation de le suivre, les publications à ses joueurs.
 * Une action publie sous le verrou de la partie ({@see Parties::sousVerrou()}) : l'ordre des états reçus est garanti.
 */
final class CanalPartie
{
    public function __construct(private readonly TempsReel $tempsReel)
    {
    }

    /**
     * Topic Mercure (privé) d'une partie (clé `Parties::id()`, interactif + nom) : le nom du groupe n'y apparaît
     * pas (hachage), le topic ne contient que `[a-z0-9/]`.
     */
    public static function sessionTopic(string $sessionId): string
    {
        return '/navinum/parties/'.Parties::cle($sessionId);
    }

    /**
     * Autorisation d'abonnement d'un joueur au canal de sa partie (et à la présence du groupe, avec son nom).
     *
     * @return array{hub: string, jeton: string, expire: string, topics: array{partie: string}}
     */
    public function abonnement(string $sessionId, string $playerName): array
    {
        $topic = self::sessionTopic($sessionId);

        return $this->tempsReel->abonnement([$topic], ['joueur' => $playerName], presence: true) + ['topics' => ['partie' => $topic]];
    }

    /**
     * Publie l'état courant de la session aux joueurs abonnés (best effort : n'interrompt jamais le jeu).
     *
     * @param array<string, mixed> $session  Partie telle qu'enregistrée ({@see EnregistrementPartie::enregistrer()}) : publiée sans être relue en base (#452)
     * @param string|null          $emetteur Joueur dont l'action a changé l'état (journal temps réel, #425)
     */
    public function publierEtat(string $sessionId, array $session, ?string $emetteur = null): void
    {
        $this->publier($sessionId, $session, 'partie.etat', ['session' => LecturePartie::publique($session)], $emetteur);
    }

    /**
     * Publie sur le canal de la partie ; le journal temps réel note le code de la partie et l'émetteur (#425).
     *
     * @param (callable(array<string, mixed>): bool)|null $aNoter Publications trop nombreuses pour une ligne chacune (#609)
     */
    public function publier(string $sessionId, array $session, string $type, array $donnees, ?string $emetteur = null, ?callable $aNoter = null): void
    {
        $this->tempsReel->publier(self::sessionTopic($sessionId), $type, $donnees, journal: [
            'partie' => \is_string($session['code'] ?? null) ? $session['code'] : null,
            'emetteur' => $emetteur,
            'aNoter' => $aNoter,
        ]);
    }
}
