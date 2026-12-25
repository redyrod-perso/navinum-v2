<?php

namespace App\Gamification;

use App\Entity\LaunchToken;
use App\Entity\Visiteur;
use App\Service\LaunchService;
use App\Webhook\Webhooks;

/**
 * Journal, gamification et webhook d'un événement de jeu accepté, envoyé par le jeu (`POST /api/launch/{jeton}/events`) ou
 * jugé plus tard par le serveur ({@see ResultatsEnAttente}, #609).
 */
final class EvenementsDeJeu
{
    public function __construct(
        private readonly LaunchService $launch,
        private readonly GamificationService $gamification,
        private readonly Webhooks $webhooks,
    ) {
    }

    /**
     * Enregistre l'événement et rend la réponse destinée à l'interactif.
     *
     * @param array                             $payload     données déclarées, complétées par les valeurs contrôlées
     * @param array                             $controle    valeurs contrôlées par le serveur, seules lues par les règles (#477)
     * @param bool                              $compte      l'événement peut rapporter (faux : gardé au journal seulement)
     * @param Visiteur|null                     $credite     joueur qui reçoit les gains, null : personne
     * @param array{visiteur: ?Visiteur}|null   $autreJoueur joueur autre que celui rattaché au lancement : son propre journal
     *
     * @return array{accepted: true, logVisite: string, gamification: ?array, rattache: bool}
     */
    public function enregistrer(LaunchToken $token, string $type, array $payload, array $controle, bool $compte, ?Visiteur $credite, ?array $autreJoueur = null): array
    {
        $log = $this->launch->recordEvent($token, $type, $payload, $autreJoueur, \is_int($controle['score'] ?? null));

        // Gamification : XP et médailles selon les règles de l'interactif (null sans visiteur identifié), sur les seules
        // valeurs contrôlées par le serveur (#477) : les données déclarées par le jeu restent au journal
        $gamification = $this->gamification->apply($token->getInteractif(), $credite, $type, $controle, self::origine($token), $compte);

        // Webhook « partie.terminee » (#10) : fin de partie, avec le score contrôlé et les gains
        if (str_ends_with($type, '.completed')) {
            $this->webhooks->publier('partie.terminee', [
                'evenement' => $type,
                'interactif' => $token->getInteractif()->getLibelle(),
                'parcours' => $token->getParcoursInteractif()?->getParcours()?->getLibelle(),
                'exposition' => $token->getExposition()?->getLibelle(),
                'donnees' => $payload,
                'visiteur' => Webhooks::visiteur($credite),
                'gains' => $gamification,
            ]);
        }

        return [
            'accepted' => true,
            'logVisite' => (string) $log->getId(),
            'gamification' => $gamification,
            'rattache' => null === $autreJoueur || null !== $credite,
        ];
    }

    /**
     * Réponse à un résultat gardé jusqu'à la fin de l'épreuve (#609) : aucun gain pour l'instant, rien au journal.
     *
     * @return array{accepted: true, logVisite: null, gamification: ?array, rattache: true, enAttente: true}
     */
    public function patienter(LaunchToken $token, string $type, ?Visiteur $credite): array
    {
        return [
            'accepted' => true,
            'logVisite' => null,
            'gamification' => $this->gamification->apply($token->getInteractif(), $credite, $type, [], self::origine($token), false),
            'rattache' => true,
            'enAttente' => true,
        ];
    }

    private static function origine(LaunchToken $token): string
    {
        return 'launch:'.substr($token->getToken(), 0, 16);
    }
}
