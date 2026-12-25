<?php

namespace App\Partie;

use Symfony\Component\HttpFoundation\JsonResponse;

/**
 * Entrée d'un joueur dans une partie, commune à tous les chemins (création, nom, code, invitation, partie ouverte, retour) :
 * d'abord le joueur prend sa place dans l'état ({@see entrer()}, rien n'est enregistré), puis la partie l'accueille
 * ({@see accueillir()} : bonne étape, enregistrement, publication, réponse). À appeler sous le verrou de la partie
 * ({@see Parties::sousVerrou()}), sur l'état relu sous ce verrou.
 */
final class EntreePartie
{
    public function __construct(
        private readonly Parties $parties,
        private readonly ConfigurationPartie $configurations,
        private readonly EtapePartie $etapes,
        private readonly EnregistrementPartie $enregistrement,
        private readonly CanalPartie $canal,
    ) {
    }

    /** Un autre joueur du groupe porte-t-il déjà ce nom ? */
    private static function nomPris(array $session, string $nom, string $visiteur): bool
    {
        foreach ($session['players'] ?? [] as $player) {
            if (($player['visiteur'] ?? null) !== $visiteur && 0 === strcasecmp(trim((string) ($player['name'] ?? '')), trim($nom))) {
                return true;
            }
        }

        return false;
    }

    private static function nomDejaPris(): JsonResponse
    {
        return Refus::erreur('Un autre joueur du groupe porte déjà ce nom : choisis-en un autre.', 'NOM_DEJA_PRIS', 409);
    }

    /** Nouveau joueur d'une partie. */
    public static function joueur(string $nom, string $visiteur, bool $leader): array
    {
        return ['name' => $nom, 'visiteur' => $visiteur, 'score' => 0, 'joinedAt' => time(), 'isLeader' => $leader];
    }

    /**
     * Entrée du visiteur dans le lobby, quel que soit le chemin (nom, création du même groupe, code, invitation, partie
     * ouverte) : déjà joueur (même visiteur, nom éventuellement mis à jour), ou nouveau joueur. Dans tous les cas c'est un
     * vrai retour (#480, #609, {@see Retour::revenir()}) : plus marqué parti, partie plus abandonnée, et hôte si l'hôte
     * est parti ou s'il n'y en a pas (rendez-vous, #501). Renvoie la partie à jour, ou une réponse d'erreur.
     */
    public static function entrer(array $session, string $nom, string $visiteur): array|JsonResponse
    {
        if (self::exclu($session, $visiteur)) {
            return self::refusExclu();
        }
        if (self::nomPris($session, $nom, $visiteur)) {
            return self::nomDejaPris();
        }
        $index = LecturePartie::indexJoueur($session, $visiteur);
        if (null !== $index) {
            $ancien = $session['players'][$index]['name'];
            $session['players'][$index]['name'] = $nom;
            if (($session['leader'] ?? null) === $ancien) {
                $session['leader'] = $nom;
            }

            return Retour::revenir($session, $index);
        }
        // Invité (#426) qui entre, par son invitation ou par le code : sa place réservée devient la sienne
        $invitation = InvitationsNominatives::de($session, $visiteur, time());
        if (null !== $invitation) {
            $session = InvitationsNominatives::retirer($session, $invitation['id']);
        }
        if (self::complet($session)) {
            return self::groupeComplet($session);
        }
        $session['players'][] = self::joueur($nom, $visiteur, false);

        return Retour::revenir($session, array_key_last($session['players']));
    }

    /** Ce visiteur a-t-il été exclu du groupe par l'hôte ? */
    public static function exclu(array $session, string $visiteur): bool
    {
        return \in_array($visiteur, $session['exclus'] ?? [], true);
    }

    /** Refus d'un visiteur exclu. */
    public static function refusExclu(): JsonResponse
    {
        return Refus::erreur('L\'hôte t\'a retiré de ce groupe : tu ne peux pas le rejoindre.', 'EXCLU', 403);
    }

    /** Refus d'un groupe sans place libre. */
    public static function groupeComplet(array $session): JsonResponse
    {
        $max = $session['maxPlayers'] ?? Places::DEFAUT;

        return Refus::erreur(\sprintf('Ce groupe est complet (%d joueurs maximum) : choisis-en un autre.', $max), 'GROUPE_COMPLET', 409);
    }

    /** Plus de place : joueurs et invitations nominatives en attente, qui réservent la leur (#426). */
    public static function complet(array $session): bool
    {
        return InvitationsNominatives::placesPrises($session, time()) >= ($session['maxPlayers'] ?? Places::DEFAUT);
    }

    /**
     * Fin commune de toute entrée dans une partie existante (nom, code, invitation, partie ouverte, retour) : `$session`
     * porte déjà le joueur, rien n'est encore enregistré. Un joueur dont la page n'est pas dans l'étape de la partie (#591,
     * {@see EtapePartie}) n'entre pas : 409 `AUTRE_ETAPE` avec un lancement à son nom pour cette étape (`lancement.url`), ou
     * `ETAPE_INACCESSIBLE`. Un joueur de la partie reçoit aussi son `sessionId`, pour pouvoir la quitter.
     *
     * @param array<string, mixed> $data Corps de l'appel (`launchToken`, `interactif` : d'où vient le joueur)
     */
    public function accueillir(string $sessionId, array $session, string $playerName, string $visiteur, array $data): JsonResponse
    {
        $refus = $this->etapes->refus($session, $data['launchToken'] ?? null, $data['interactif'] ?? null, $visiteur);
        if (null !== $refus) {
            $dejaJoueur = null !== LecturePartie::indexJoueur($this->parties->get($sessionId) ?? [], $visiteur);

            return new JsonResponse($refus + ($dejaJoueur ? ['sessionId' => $session['id'] ?? null] : []), 'TROP_DE_TENTATIVES' === $refus['code'] ? 429 : 409);
        }

        return $this->publierEntree($sessionId, $session, $playerName, $visiteur, $data);
    }

    /**
     * Enregistre la partie où le joueur vient d'entrer, l'annonce au groupe et lui répond. Entré ou revenu depuis un écran du
     * musée (#5) : la partie retient lequel, seul autorisé à rendre sa place sans jeton (route `leave`).
     *
     * @param array<string, mixed> $data Corps de l'appel (`launchToken`)
     */
    public function publierEntree(string $sessionId, array $session, string $playerName, string $visiteur, array $data): JsonResponse
    {
        $index = LecturePartie::indexJoueur($session, $visiteur);
        if (null !== $index) {
            unset($session['players'][$index]['ecran']);
            if (null !== $ecran = $this->configurations->ecranDuJoueur($data['launchToken'] ?? null, $visiteur)) {
                $session['players'][$index]['ecran'] = $ecran;
            }
        }
        $session = $this->enregistrement->enregistrer($sessionId, $session);
        $this->canal->publierEtat($sessionId, $session, $playerName);

        return $this->repondre($sessionId, $session, $playerName);
    }

    /** Réponse d'entrée dans un groupe : identifiant de partie, état, autorisation temps réel. */
    private function repondre(string $sessionId, array $session, string $playerName): JsonResponse
    {
        return new JsonResponse([
            'sessionId' => $session['id'] ?? null,
            'session' => LecturePartie::publique($session),
            'mercure' => $this->canal->abonnement($sessionId, $playerName),
        ]);
    }
}
