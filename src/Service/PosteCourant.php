<?php

namespace App\Service;

use App\Entity\Poste;
use Doctrine\DBAL\Exception as ErreurDeBase;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\Event\TerminateEvent;
use Twig\Attribute\AsTwigFunction;

/**
 * « Je suis sur le poste X » (#128) : le poste d'une requête, reconnu par son cookie seulement, jamais par un paramètre
 * d'adresse ni un en-tête. Un jeu, servi sur un autre domaine, n'a pas ce cookie : son lancement porte le poste.
 *
 * Cookie inconnu, mal formé ou d'un poste révoqué : l'écran est un visiteur ordinaire, sans erreur.
 */
final class PosteCourant
{
    public const COOKIE = 'navinum_poste';
    /** Durée la plus longue acceptée par les navigateurs ; renouvelée à chaque ouverture de `/poste`. */
    private const DUREE = '+400 days';
    /** Le dernier contact n'est pas écrit plus souvent (secondes). */
    private const ECART = 60;
    private const ATTRIBUT = '_navinum_poste';

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly RequestStack $requetes,
        private readonly ClockInterface $clock,
        private readonly LoggerInterface $logger,
    ) {
    }

    /** Poste d'où vient cette requête ; lu une fois par requête. */
    public function pour(Request $request): ?Poste
    {
        if (!$request->attributes->has(self::ATTRIBUT)) {
            $secret = self::secret($request);
            $request->attributes->set(self::ATTRIBUT, null === $secret ? null
                : $this->em->getRepository(Poste::class)->findOneBy(['secretHash' => hash('sha256', $secret), 'revokedAt' => null]));
        }

        return $request->attributes->get(self::ATTRIBUT);
    }

    #[AsTwigFunction('poste_courant')]
    public function actuel(): ?Poste
    {
        $request = $this->requetes->getMainRequest();

        return null === $request ? null : $this->pour($request);
    }

    /** Pour une page d'erreur (#747), qui s'affiche aussi sans la base : l'écran est alors un visiteur ordinaire. */
    #[AsTwigFunction('poste_si_connu')]
    public function siConnu(): ?Poste
    {
        try {
            return $this->actuel();
        } catch (ErreurDeBase) {
            return null;
        }
    }

    /** Cookie de l'écran. `Lax` : envoyé aussi au retour d'une connexion par un fournisseur (OAuth). */
    public function cookie(#[\SensitiveParameter] string $secret): Cookie
    {
        return Cookie::create(self::COOKIE, $secret, $this->clock->now()->modify(self::DUREE), '/', null, true, true, false, Cookie::SAMESITE_LAX);
    }

    /** Le même cookie pour une nouvelle durée ; null si la requête ne vient pas d'un poste. */
    public function cookieRenouvele(Request $request): ?Cookie
    {
        return null === $this->pour($request) ? null : $this->cookie((string) self::secret($request));
    }

    /** Page montrée sur un poste (#5) : jamais gardée par le navigateur, « Retour » ne doit pas ramener le joueur précédent. */
    #[AsEventListener]
    public function nePasGarder(ResponseEvent $event): void
    {
        $reponse = $event->getResponse();
        if ($event->isMainRequest() && null !== $event->getRequest()->attributes->get(self::ATTRIBUT)
            && str_starts_with($reponse->headers->get('Content-Type') ?? 'text/html', 'text/html')) {
            $reponse->headers->set('Cache-Control', 'no-store, private');
        }
    }

    /**
     * Dernier contact : noté après la réponse, à chaque requête d'une page du portail ouverte sur le poste (cookie) ou
     * d'un jeu lancé depuis lui (jeton de lancement). L'admin ouvert sur cet écran ne compte pas.
     */
    #[AsEventListener]
    public function noterContact(TerminateEvent $event): void
    {
        $request = $event->getRequest();
        $jeton = str_starts_with((string) $request->attributes->get('_route'), 'api_launch_') ? $request->attributes->get('token') : null;
        $secret = self::secret($request);
        if (\is_string($jeton)) {
            $this->ecrireContact('id = (SELECT t.poste_id FROM launch_token t WHERE t.token = :cle AND t.expires_at > :maintenant)', $jeton);
        } elseif (null !== $secret && !str_starts_with($request->getPathInfo(), '/admin')) {
            $this->ecrireContact('secret_hash = :cle', hash('sha256', $secret));
        }
    }

    /** Écrit directement en base : aucun autre changement en attente de la requête n'est enregistré avec lui. */
    private function ecrireContact(string $condition, string $cle): void
    {
        $maintenant = $this->clock->now();
        try {
            $this->em->getConnection()->executeStatement(
                "UPDATE poste SET dernier_contact = :maintenant WHERE $condition AND revoked_at IS NULL
                 AND (dernier_contact IS NULL OR dernier_contact <= :avant)",
                ['cle' => $cle, 'maintenant' => $maintenant, 'avant' => $maintenant->modify('-'.self::ECART.' seconds')],
                ['maintenant' => Types::DATETIME_IMMUTABLE, 'avant' => Types::DATETIME_IMMUTABLE],
            );
        } catch (ErreurDeBase $e) {
            $this->logger->warning('Dernier contact d\'un poste non noté.', ['exception' => $e]);
        }
    }

    /** Secret du cookie s'il en a la forme. Lu dans la liste : `cookies->get()` refuserait un cookie en tableau par une erreur 400. */
    private static function secret(Request $request): ?string
    {
        $secret = $request->cookies->all()[self::COOKIE] ?? null;

        return \is_string($secret) && preg_match('/^'.preg_quote(Postes::PREFIX, '/').'[0-9a-f]{64}$/D', $secret) ? $secret : null;
    }
}
