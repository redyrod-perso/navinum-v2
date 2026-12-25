<?php

namespace App\Controller\Api;

use App\Entity\Poste;
use App\Entity\VisiteurAppareil;
use App\Security\PorteeDeSession;
use App\Service\BadgeRefuse;
use App\Service\Fermetures;
use App\Service\PassagesDeBadge;
use App\Service\PosteCourant;
use App\Service\SessionsDePoste;
use App\Service\VisiteurToken;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/**
 * Joueur en place sur un écran du musée (#5), pour les pages du portail ouvertes sur cet écran. Le poste est reconnu par son
 * cookie ({@see PosteCourant}) ; un jeu passe par son lancement ({@see LaunchController::badge()}).
 *
 * Réponse `EtatPoste` : `{ etat, visiteur?, portee?, token?, expiresAt? }`, `etat` parmi `libre`, `connecte`, `pseudo`, `occupe` ;
 * `portee` : `jeu` (session ouverte par un badge) ou `compte`.
 * - POST /api/poste/session                     → état du poste, avec un jeton pour le joueur en place, et `poste` : ses
 *                                                 réglages (`delaiPresence`, `delaiFermeture`, `lecteurBadge`, `mercure`)
 * - POST /api/poste/badge  {numero, remplacer?} → passage d'un badge ; `remplacer: true` prend la place du joueur
 * - POST /api/poste/pseudo {pseudo}             → termine un premier passage (2 à 20 caractères)
 * - POST /api/poste/fin                         → 204, ferme la session et le premier passage en cours
 *
 * JSON et même origine exigés. Refus : 403 `POSTE_REQUIS`, 403 `NON_AUTORISE` (autre origine), 400 `VALIDATION`,
 * 404 `BADGE_INCONNU` (inconnu, désactivé ou réservé, sans distinction), 409 `BADGE_A_REPASSER`, 429 `TROP_DE_TENTATIVES`.
 */
#[Route('/api/poste', name: 'api_poste_', defaults: PorteeDeSession::JEU, methods: ['POST'])]
final class PosteController
{
    public function __construct(
        private readonly PosteCourant $postes,
        private readonly PassagesDeBadge $passages,
        private readonly SessionsDePoste $sessions,
        private readonly VisiteurToken $jetons,
        private readonly EntityManagerInterface $em,
    ) {
    }

    #[Route('/session', name: 'session')]
    public function session(Request $request): Response
    {
        return $this->repondre($request, fn (Poste $poste): array => $this->etat($this->passages->lire($poste)) + ['poste' => $this->sessions->reglages($poste)]);
    }

    #[Route('/badge', name: 'badge')]
    public function badge(Request $request): Response
    {
        return $this->repondre($request, fn (Poste $poste, array $corps): array => $this->etat(
            $this->passages->passer($poste, self::texte($corps, 'numero'), true === ($corps['remplacer'] ?? false)),
        ));
    }

    #[Route('/pseudo', name: 'pseudo')]
    public function pseudo(Request $request): Response
    {
        return $this->repondre($request, fn (Poste $poste, array $corps): array => $this->etat($this->passages->choisirPseudo($poste, self::texte($corps, 'pseudo'))));
    }

    #[Route('/fin', name: 'fin')]
    public function fin(Request $request): Response
    {
        return $this->repondre($request, function (Poste $poste): null {
            $this->sessions->sousVerrou(fn (Fermetures $f) => $this->sessions->fermer($poste));

            return null;
        }, sansPoste: new Response(status: 204));
    }

    /** @param callable(Poste, array<string, mixed>): ?array $action null : 204 */
    private function repondre(Request $request, callable $action, ?Response $sansPoste = null): Response
    {
        $corps = json_decode($request->getContent(), true);
        $poste = $this->postes->pour($request);
        try {
            $reponse = match (true) {
                !self::memeOrigine($request) => self::refus('Requête refusée : autre origine.', 'NON_AUTORISE', 403),
                'json' !== $request->getContentTypeFormat() || ('' !== $request->getContent() && !\is_array($corps)) => self::refus('Corps JSON attendu.', 'VALIDATION', 400),
                null === $poste => $sansPoste ?? self::refus('Cet écran n\'est pas un poste du musée.', 'POSTE_REQUIS', 403),
                default => null === ($donnees = $action($poste, $corps ?? [])) ? new Response(status: 204) : new JsonResponse($donnees),
            };
        } catch (BadgeRefuse $e) {
            $reponse = self::refus($e->getMessage(), $e->codeMetier, $e->statut());
        }
        $reponse->headers->set('Cache-Control', 'no-store, private');

        return $reponse;
    }

    /**
     * @param array{etat: string, session: ?VisiteurAppareil} $resultat
     *
     * @return array<string, mixed>
     */
    private function etat(array $resultat): array
    {
        $session = $resultat['session'];
        if (null === $session) {
            return ['etat' => $resultat['etat']];
        }
        $jeton = $this->jetons->issue($session, $session->getPosteDepuis()->getTimestamp());
        $this->em->flush();

        return ['etat' => $resultat['etat'], 'visiteur' => VisiteurController::profile($session->getVisiteur()), 'portee' => $session->getPortee()] + $jeton;
    }

    /** Un jeu, sur son sous-domaine, est du même site : le cookie du poste partirait avec sa requête. */
    private static function memeOrigine(Request $request): bool
    {
        $site = $request->headers->get('Sec-Fetch-Site');

        return null !== $site ? 'same-origin' === $site : $request->headers->get('Origin') === $request->getSchemeAndHttpHost();
    }

    private static function texte(array $corps, string $champ): string
    {
        return \is_string($corps[$champ] ?? null) ? $corps[$champ] : throw new BadgeRefuse('VALIDATION', \sprintf('Champ "%s" obligatoire (texte).', $champ));
    }

    private static function refus(string $message, string $code, int $statut): JsonResponse
    {
        return new JsonResponse(['error' => $message, 'code' => $code], $statut);
    }
}
