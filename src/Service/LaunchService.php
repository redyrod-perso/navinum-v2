<?php

namespace App\Service;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\LogVisite;
use App\Controller\Api\VisiteurController;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\Poste;
use App\Entity\Visiteur;
use App\Entity\VisiteurAppareil;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use App\TempsReel\TempsReel;

/**
 * Lancement des interactifs : création des jetons, contexte injecté, enregistrement des événements.
 */
final class LaunchService
{
    /** Nombre maximum d'événements conservés dans LogVisite::resultats. */
    private const MAX_EVENTS = 500;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly TempsReel $tempsReel,
        private readonly LoggerInterface $logger,
        private readonly ClockInterface $clock,
        private readonly VisiteurToken $visiteurTokens,
        private readonly MediasConfiguration $medias,
        private readonly RessourcesLourdes $ressources,
        #[Autowire('%env(INTERACTIFS_URL)%')] private readonly string $interactifsUrl,
    ) {
    }

    /** Délai pendant lequel l'interactif peut récupérer le joueur du lancement (une fois). */
    public const REMISE_JOUEUR = '+15 minutes';

    /** Topic Mercure des événements d'un parcours (fil en direct de l'admin). */
    public static function parcoursEventsTopic(string $parcoursId): string
    {
        return "/navinum/parcours/$parcoursId/events";
    }

    /**
     * Topic Mercure de la configuration d'un interactif placé (poussée aux interactifs ouverts). Une étape ouverte dans une
     * exposition sur place a le sien : sa configuration n'est pas la même (mode borne, #313).
     */
    public static function configTopic(string $placementId, ?Exposition $exposition = null): string
    {
        return "/navinum/parcours-interactif/$placementId/config".(true === $exposition?->estSurPlace() ? '/sur-place' : '');
    }

    /** Publie la nouvelle configuration effective d'un placement aux interactifs en cours. */
    public function publishConfig(ParcoursInteractif $placement): void
    {
        $lieux = [];
        foreach ($placement->getParcours()->getExpositions()->toArray() ?: [null] as $exposition) {
            $lieux[self::configTopic((string) $placement->getId(), $exposition)] = $exposition; // une fois par mode de visite
        }
        foreach ($lieux as $topic => $exposition) {
            $config = $this->medias->publique($placement->getInteractif(), ModeBorne::selon($exposition, $placement->getEffectiveConfig()));
            $this->tempsReel->publier($topic, 'config', [
                'config' => (object) $config,
                'medias' => (object) $this->medias->adressesDesTextes($placement->getInteractif(), $config), // images des textes (#578)
            ]);
        }
    }

    /**
     * @param Exposition|null $exposition exposition où se trouve le visiteur, gardée si elle convient au parcours de l'étape
     *                                    ({@see Parcours::expositionPour()}) ; ignorée sans étape
     * @param bool            $apercu     « Aperçu » de l'admin seulement (#619) : outils d'essai de la librairie
     * @param Poste|null      $poste      écran du musée d'où vient la demande (#128, {@see PosteCourant}), jamais donné par l'appelant
     */
    public function createToken(Interactif $interactif, ?ParcoursInteractif $placement = null, ?Visiteur $visiteur = null, ?Exposition $exposition = null, bool $apercu = false, ?Poste $poste = null): LaunchToken
    {
        $token = (new LaunchToken($interactif, $placement))->setVisiteur($visiteur)->setApercu($apercu)->setPoste($poste);
        $token->setExposition($placement?->getParcours()->expositionPour($exposition)); // avant la remise : elle dépend du mode
        $this->ouvrirRemise($token);
        $this->em->persist($token);
        $this->em->flush();

        return $token;
    }

    /**
     * URL d'ouverture de l'interactif avec son jeton (`?nv=`).
     * Null si l'interactif n'est pas lançable (externe sans adresse). Voir `Interactif::getAdresseLancement()`.
     */
    public function launchUrl(LaunchToken $token): ?string
    {
        $interactif = $token->getInteractif();
        $url = $interactif->getAdresseLancement();
        if (null === $url) {
            return null;
        }
        if ($interactif->isHeberge()) {
            // Interactifs hébergés : servis sur leur sous-domaine (#118), jamais sur le site principal
            $url = rtrim($this->interactifsUrl, '/').$url;
        }
        $separator = str_contains($url, '?') ? '&' : '?';

        return $url.$separator.'nv='.$token->getToken();
    }

    /** Contexte renvoyé par GET /api/launch/{token}. */
    public function context(LaunchToken $token): array
    {
        $interactif = $token->getInteractif();
        $parcours = $token->getParcoursInteractif()?->getParcours();
        $exposition = $token->getExposition();
        $visiteur = $token->getVisiteur();
        $config = $this->medias->publique($interactif, $token->getConfig()); // sans secrets (#98), images absolues (#148)

        return [
            'interactif' => [
                'id' => (string) $interactif->getId(),
                'libelle' => $interactif->getLibelle(),
                'version' => $interactif->getVersion(),
            ],
            'parcours' => $parcours ? ['id' => (string) $parcours->getId(), 'libelle' => $parcours->getLibelle()] : null,
            // `mode` (#313) : en ligne ou sur place ; sur place, `config.modeBorne` est toujours vrai
            'exposition' => $exposition ? ['id' => (string) $exposition->getId(), 'libelle' => $exposition->getLibelle(), 'mode' => $exposition->getMode()] : null,
            'config' => (object) $config,
            'medias' => (object) $this->medias->adressesDesTextes($interactif, $config), // images des textes mis en forme (#578)
            'visiteur' => $visiteur ? VisiteurController::profile($visiteur) : null,
            'expiresAt' => $token->getExpiresAt()->format(\DATE_ATOM),
            // « Aperçu » de l'admin (#619) : la librairie montre ses outils d'essai (badges simulés)
            'apercu' => $token->isApercu(),
            // Écran du musée d'où le jeu est ouvert (#128), reconnu par le serveur ; null ailleurs ou s'il est révoqué
            'poste' => null !== ($poste = $token->getPoste()) ? ['id' => (string) $poste->getId(), 'nom' => $poste->getNom()] : null,
            // Ressources lourdes déclarées par l'interactif (#485) : chemin logique → adresse (api.ressources.url())
            'ressources' => (object) $this->ressources->urls($interactif),
            // Temps réel (hub Mercure intégré à FrankenPHP, canal privé #95) : la config peut être mise à jour à chaud ;
            // autorisation d'abonnement valable jusqu'à l'expiration du lancement
            'mercure' => $token->getParcoursInteractif() ? $this->tempsReel->abonnement(
                [$topic = self::configTopic((string) $token->getParcoursInteractif()->getId(), $exposition)],
                expire: \DateTimeImmutable::createFromInterface($token->getExpiresAt()),
            ) + ['topics' => ['config' => $topic]] : null,
        ];
    }

    /**
     * Rattache un visiteur à un lancement (et au LogVisite déjà commencé, le cas échéant).
     *
     * Le même lancement peut servir à plusieurs joueurs successifs ; le nouveau joueur le reprend
     * (ses événements partent dans un nouveau LogVisite) :
     * - toujours en **mode borne** (exposition sur place, {@see ModeBorne}) : un joueur parti sans se
     *   déconnecter ne doit ni bloquer la borne ni recevoir les gains des suivants ;
     * - sinon, dès que le précédent n'est plus actif (déconnecté, ou 30 min sans activité).
     *
     * @return bool false si le lancement appartient à un autre visiteur encore actif (hors mode borne)
     */
    public function identify(LaunchToken $token, Visiteur $visiteur): bool
    {
        $current = $token->getVisiteur();
        if (null !== $current && !$current->getId()->equals($visiteur->getId())) {
            if (!$token->estBorne() && $this->isActive($current)) {
                return false;
            }
            $token->setLogVisite(null); // la partie du joueur précédent reste à son nom
        }
        $token->setVisiteur($visiteur);
        if (null !== ($log = $token->getLogVisite()) && null === $log->getVisiteur()) {
            $log->setVisiteur($visiteur);
        }
        $this->ouvrirRemise($token);
        $this->em->flush();

        return true;
    }

    /**
     * Le joueur rattaché pourra être remis à l'interactif, une fois, dans les 15 minutes (#118). Jamais en mode
     * borne : un lien de borne passe de main en main.
     */
    private function ouvrirRemise(LaunchToken $token): void
    {
        $token->setRemiseJoueurAvant(null !== $token->getVisiteur() && !$token->estBorne() ? $this->clock->now()->modify(self::REMISE_JOUEUR) : null);
    }

    /**
     * Remet le joueur du lancement à l'interactif (#118) : nouvel appareil et jeton visiteur, comme une connexion.
     * Une seule fois, dans le délai ; jamais en mode borne. Le jeton visiteur ne passe jamais dans une URL.
     *
     * @return array{visiteur: array, token: string, expiresAt: string, appareil: string}|null null : rien à remettre
     */
    public function remettreJoueur(LaunchToken $token): ?array
    {
        $visiteur = $token->getVisiteur();
        $avant = $token->getRemiseJoueurAvant();
        if (null === $visiteur || null === $avant || $avant <= $this->clock->now() || !$visiteur->isActive()
            || $token->estBorne()) {
            return null;
        }
        $token->setRemiseJoueurAvant(null);
        [$appareil, $secret] = $this->visiteurTokens->creerAppareil($visiteur);
        $this->em->flush();
        $session = $this->visiteurTokens->issue($appareil);
        $this->em->flush();

        return ['visiteur' => VisiteurController::profile($visiteur), ...$session, 'appareil' => $secret];
    }

    /** Journal de visite d'un joueur qui utilise un lancement rattaché à un autre visiteur (créé au besoin). */
    private function journalAutreJoueur(LaunchToken $token, ?Visiteur $joueur): LogVisite
    {
        $connection = 'launch:'.substr($token->getToken(), 0, 16).':'.($joueur ? $joueur->getId()->toRfc4122() : 'inconnu');
        $log = $this->em->getRepository(LogVisite::class)->findOneBy(['connection' => $connection]);
        if (null === $log) {
            $log = (new LogVisite())
                ->setInteractif($token->getInteractif())
                ->setInteractifLibelle($token->getInteractif()->getLibelle())
                ->setVisiteur($joueur)
                ->setExposition($token->getExposition())
                ->setConnection($connection)
                ->setStartAt(new \DateTime());
            $this->em->persist($log);
        }

        return $log;
    }

    /** Le visiteur a-t-il une session en cours (appareil non révoqué, actif depuis moins de 30 min) ? */
    private function isActive(Visiteur $visiteur): bool
    {
        $depuis = $this->clock->now()->modify(\sprintf('-%d seconds', VisiteurToken::INACTIVITE));

        return (int) $this->em->createQueryBuilder()
            ->select('COUNT(a.id)')
            ->from(VisiteurAppareil::class, 'a')
            ->where('a.visiteur = :visiteur AND a.revokedAt IS NULL AND a.lastSeenAt > :depuis')
            ->setParameter('visiteur', $visiteur->getId(), 'uuid')
            ->setParameter('depuis', $depuis)
            ->getQuery()->getSingleScalarResult() > 0;
    }

    /**
     * Consigne un événement de l'interactif dans le LogVisite associé au jeton (créé au premier événement).
     * - `payload.score` (entier) met à jour le score ;
     * - un type finissant par `.completed` ou `.ended` clôt la visite (end_at).
     */
    /**
     * @param array{visiteur: ?Visiteur}|null $autreJoueur événement envoyé par un autre joueur que le visiteur
     *        rattaché au lancement (lien réutilisé) : consigné dans un journal à part (à son nom s'il est
     *        identifié), jamais dans celui du titulaire
     */
    public function recordEvent(LaunchToken $token, string $type, array $payload, ?array $autreJoueur = null, bool $scoreControle = false): LogVisite
    {
        $log = null === $autreJoueur ? $token->getLogVisite() : $this->journalAutreJoueur($token, $autreJoueur['visiteur'] ?? null);
        if (null === $log) {
            $log = (new LogVisite())
                ->setInteractif($token->getInteractif())
                ->setInteractifLibelle($token->getInteractif()->getLibelle())
                ->setVisiteur($token->getVisiteur())
                ->setExposition($token->getExposition())
                ->setConnection('launch:'.substr($token->getToken(), 0, 16))
                ->setStartAt(new \DateTime());
            $this->em->persist($log);
            $token->setLogVisite($log);
        }

        $events = json_decode($log->getResultats() ?? '[]', true);
        $events = \is_array($events) ? $events : [];
        $events[] = ['type' => $type, 'payload' => $payload, 'at' => (new \DateTimeImmutable())->format(\DATE_ATOM)];
        $log->setResultats(json_encode(\array_slice($events, -self::MAX_EVENTS), \JSON_UNESCAPED_UNICODE));

        if (isset($payload['score']) && \is_int($payload['score'])) {
            // Score déclaré par le jeu : gardé dans l'historique, jamais dans un classement (#477)
            $log->setScore($payload['score'])->setScoreControle($scoreControle);
        }
        if (str_ends_with($type, '.completed') || str_ends_with($type, '.ended')) {
            $log->setEndAt(new \DateTime());
        }

        $this->em->flush();

        if ($placement = $token->getParcoursInteractif()) {
            // Fil en direct de l'admin : pas d'identité visiteur, seulement l'événement
            $this->tempsReel->publier(self::parcoursEventsTopic((string) $placement->getParcours()->getId()), 'interactif.evenement', [
                'interactif' => $token->getInteractif()->getLibelle(),
                'placement' => (string) $placement->getId(),
                'type' => $type,
                'score' => $log->getScore(),
                'session' => substr($token->getToken(), 0, 8),
                'at' => (new \DateTimeImmutable())->format(\DATE_ATOM),
            ]);
        }

        return $log;
    }
}
