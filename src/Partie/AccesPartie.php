<?php

namespace App\Partie;

use App\Security\VisiteurUser;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;

/** Qui appelle, et pour quelle partie : visiteur du jeton, clé de la partie visée, accès réservé à ses joueurs. */
final class AccesPartie
{
    public function __construct(
        private readonly Security $security,
        private readonly ConfigurationPartie $configurations,
        private readonly Parties $parties,
    ) {
    }

    /** Identifiant du visiteur qui appelle (jeton Bearer), ou null. */
    public function visiteurId(): ?string
    {
        $user = $this->security->getUser();

        return $user instanceof VisiteurUser ? $user->getVisiteur()->getId()->toRfc4122() : null;
    }

    /**
     * Clé de la partie (#146) : interactif + nom du groupe, pour que deux interactifs aient chacun leur groupe « Classe
     * 4B ». L'interactif est celui du lancement (`launchToken`), sinon `interactif` (corps, ou paramètre d'URL pour les
     * appels qui suivent l'entrée dans le groupe ; la librairie le reprend de `session.interactif`).
     */
    public function cle(string $nom, Request $request): string
    {
        // Envoi de fichier (multipart, messages vocaux #265) : mêmes champs dans le formulaire
        $data = 'form' === $request->getContentTypeFormat() ? $request->request->all() : json_decode($request->getContent(), true);
        $data = \is_array($data) ? $data : [];

        return Parties::id($nom, $this->configurations->interactif($data['launchToken'] ?? null, $data['interactif'] ?? $request->query->get('interactif')));
    }

    /**
     * Contrôles communs aux routes réservées aux joueurs d'une partie, dans cet ordre : visiteur identifié (401), partie
     * existante (404), joueur de cette partie (403, avec le message `$refus` s'il est donné). Rend la partie, le rang du
     * joueur et son visiteur, ou la réponse d'erreur.
     *
     * @return array{array<string, mixed>, int, string}|JsonResponse
     */
    public function joueur(string $sessionId, ?string $refus = null): array|JsonResponse
    {
        $visiteur = $this->visiteurId();
        if (null === $visiteur) {
            return Refus::nonIdentifie();
        }
        $session = $this->parties->get($sessionId);
        if (!$session) {
            return Refus::introuvable();
        }
        $index = LecturePartie::indexJoueur($session, $visiteur);
        if (null === $index) {
            return null === $refus ? Refus::nonJoueur() : Refus::erreur($refus, 'NON_AUTORISE', 403);
        }

        return [$session, $index, $visiteur];
    }
}
