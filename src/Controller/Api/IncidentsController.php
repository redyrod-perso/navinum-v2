<?php

namespace App\Controller\Api;

use App\Incidents\JournalIncidents;
use App\Incidents\LotIncidents;
use App\Security\PorteeDeSession;
use App\Service\VisiteurToken;
use App\TempsReel\JournalTempsReel;
use Psr\Clock\ClockInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Routing\Exception\ExceptionInterface as ExceptionRoutage;
use Symfony\Component\Routing\RouterInterface;

/**
 * Incidents des interactifs (#546) : `POST /api/incidents`, lots envoyés par la librairie (module `incidents`) avec
 * le jeton visiteur du joueur. Chaque incident devient une ligne `incident` du canal Monolog `incidents` (fichier
 * JSON à part, `var/log/incidents-AAAA-MM-JJ.log`) ; rien en base.
 *
 * - Joueurs identifiés seulement (401 `NON_IDENTIFIE`), invités compris ;
 * - corps de LotIncidents::TAILLE_CORPS octets au plus, forme et bornes de {@see LotIncidents} (400 `VALIDATION`) ;
 * - débit : limiteur `incidents` par visiteur (429 `TROP_DE_REQUETES`) ;
 * - aucune donnée personnelle en clair : le visiteur n'apparaît que par une empreinte (HMAC tronqué, stable pour
 *   regrouper les incidents d'un même joueur sans le nommer), la requête en cause par le nom de sa route (jamais son
 *   chemin), l'appareil par son type, son système et son navigateur ; ni IP, ni jeton, ni pseudo. L'identifiant de
 *   connexion (`X-Navinum-Connexion`) relie l'incident au journal temps réel d'une partie.
 *
 * → 202 `{ recus }`.
 */
final class IncidentsController extends AbstractController
{
    public function __construct(
        private readonly VisiteurToken $tokens,
        private readonly JournalIncidents $journal,
        #[Autowire(service: 'limiter.incidents')] private readonly RateLimiterFactory $limiteur,
        private readonly RouterInterface $router,
        private readonly ClockInterface $clock,
        #[Autowire('%kernel.secret%')] private readonly string $secret,
    ) {
    }

    #[Route('/api/incidents', name: 'api_incidents', methods: ['POST'], defaults: PorteeDeSession::JEU)]
    public function recevoir(Request $request): JsonResponse
    {
        $contenu = $request->getContent();
        if (\strlen($contenu) > LotIncidents::TAILLE_CORPS) {
            return self::erreur(\sprintf('Lot trop volumineux (%d octets au plus).', LotIncidents::TAILLE_CORPS), 'VALIDATION', 400);
        }
        $visiteur = $this->tokens->fromRequest($request);
        if (null === $visiteur) {
            return self::erreur('Identifie-toi pour envoyer des incidents.', 'NON_IDENTIFIE', 401);
        }
        $id = $visiteur->getId()->toRfc4122();
        if (!$this->limiteur->create($id)->consume()->isAccepted()) {
            return self::erreur('Incidents envoyés trop souvent : réessaie dans quelques minutes.', 'TROP_DE_REQUETES', 429);
        }
        $lot = LotIncidents::lire(json_decode($contenu, true), (int) $this->clock->now()->format('Uv'));
        if (\is_string($lot)) {
            return self::erreur($lot, 'VALIDATION', 400);
        }
        $commun = [
            'visiteur' => substr(hash_hmac('sha256', 'incidents|'.$id, $this->secret), 0, 16),
            'connexion' => self::connexion($request->headers->get(JournalTempsReel::EN_TETE_CONNEXION)),
        ] + $lot['contexte'];
        foreach ($lot['incidents'] as $incident) {
            if (isset($incident['requete'])) {
                $incident['route'] = $this->route($incident['requete']['methode'], $incident['requete']['chemin']);
                $incident['methode'] = $incident['requete']['methode'];
                unset($incident['requete']);
            }
            $this->journal->noter('incident', $incident + $commun);
        }
        if ($lot['perdus'] > 0 || $lot['ignores'] > 0) {
            $this->journal->noter('incidents.perdus', ['perdus' => $lot['perdus'], 'ignores' => $lot['ignores']] + $commun);
        }

        return new JsonResponse(['recus' => \count($lot['incidents'])], 202);
    }

    /**
     * Nom de la route de l'API appelée (le chemin n'est jamais journalisé : il peut porter le nom d'un groupe), ou
     * null. Le contexte du routeur, partagé en mode worker, est rendu tel quel.
     */
    private function route(string $methode, string $chemin): ?string
    {
        $contexte = $this->router->getContext();
        $this->router->setContext((clone $contexte)->setMethod($methode));
        try {
            $route = $this->router->match($chemin)['_route'] ?? null;

            return \is_string($route) && str_starts_with($route, 'api') ? $route : null;
        } catch (ExceptionRoutage) {
            return null;
        } finally {
            $this->router->setContext($contexte);
        }
    }

    private static function connexion(?string $valeur): ?string
    {
        return null !== $valeur && 1 === preg_match('/^[A-Za-z0-9_-]{6,40}$/', $valeur) ? $valeur : null;
    }

    private static function erreur(string $message, string $code, int $statut): JsonResponse
    {
        return new JsonResponse(['error' => $message, 'code' => $code], $statut);
    }
}
