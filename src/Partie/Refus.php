<?php

namespace App\Partie;

use Symfony\Component\HttpFoundation\JsonResponse;

/**
 * Réponses d'erreur communes aux routes des parties : même message, même code et même statut d'une route à l'autre. Un
 * refus propre à une seule route s'écrit dans son contrôleur, avec {@see erreur()}.
 */
final class Refus
{
    /** Réponse d'erreur avec un code métier stable, lu par la librairie (`NavinumAPI.erreurs`). */
    public static function erreur(string $message, string $code, int $status): JsonResponse
    {
        return new JsonResponse(['error' => $message, 'code' => $code], $status);
    }

    public static function nonIdentifie(): JsonResponse
    {
        return self::erreur('Identifie-toi pour jouer en groupe.', 'NON_IDENTIFIE', 401);
    }

    public static function introuvable(): JsonResponse
    {
        return self::erreur('Session non trouvée', 'SESSION_INTROUVABLE', 404);
    }

    public static function nonJoueur(): JsonResponse
    {
        return self::erreur('Seuls les joueurs du groupe peuvent suivre la partie.', 'NON_AUTORISE', 403);
    }

    /** Action au nom d'un bot (#332) inconnu de la partie, ou d'un bot que l'appareil ne pilote pas. */
    public static function bot(): JsonResponse
    {
        return self::erreur('Seul l\'appareil du joueur qui anime ce bot peut agir en son nom.', 'NON_AUTORISE', 403);
    }
}
