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
use App\Partie\ConfigurationPartie;
use App\Partie\FinDePartie;
use App\Portail\Fiches;
use App\Portail\Portail;
use App\Security\VisiteurUser;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;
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
        private readonly SessionsDePoste $sessions,
        private readonly Security $security,
        private readonly PosteCourant $posteCourant,
        private readonly UrlGeneratorInterface $urls,
        private readonly Fiches $fiches,
        private readonly ConfigurationPartie $configurations,
        #[Autowire('%env(INTERACTIFS_URL)%')] private readonly string $interactifsUrl,
    ) {
    }

    /** Délai pendant lequel l'interactif peut récupérer le joueur du lancement (une fois). */
    public const REMISE_JOUEUR = '+15 minutes';
    /** Le même délai sur un écran du musée (#5) : le jeu le demande en s'ouvrant. */
    public const REMISE_JOUEUR_POSTE = '+2 minutes';

    /** Topic Mercure des événements d'un parcours (fil en direct de l'admin). */
    public static function parcoursEventsTopic(string $parcoursId): string
    {
        return "/navinum/parcours/$parcoursId/events";
    }

    /**
     * Topic Mercure de la configuration d'un interactif placé (poussée aux interactifs ouverts). Une étape ouverte sur place
     * a le sien : sa configuration n'est pas la même (mode borne, #313).
     */
    public static function configTopic(string $placementId, bool $surPlace = false): string
    {
        return "/navinum/parcours-interactif/$placementId/config".($surPlace ? '/sur-place' : '');
    }

    /** Publie la nouvelle configuration effective d'un placement aux interactifs en cours. */
    public function publishConfig(ParcoursInteractif $placement): void
    {
        $config = $placement->getEffectiveConfig();
        $lieux = [];
        foreach ($placement->getParcours()->getExpositions()->toArray() ?: [null] as $exposition) {
            $surPlace = true === ModeBorne::surPlace($exposition);
            $lieux[self::configTopic((string) $placement->getId(), $surPlace)] = ModeBorne::selon($exposition, $config); // une fois par mode de visite
        }
        // Une exposition en ligne ouverte sur un écran du musée y est en mode borne (#5)
        $lieux[self::configTopic((string) $placement->getId(), true)] ??= [ModeBorne::CHAMP => true] + $config;
        foreach ($lieux as $topic => $config) {
            $config = $this->medias->publique($placement->getInteractif(), $config);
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
     * Essai de réglages pas encore enregistrés (#824) : `$config`, déjà contrôlée, ne vaut que pour ce lancement, une heure.
     *
     * @param array<string, mixed> $config
     */
    public function creerEssai(ParcoursInteractif $placement, array $config): LaunchToken
    {
        $token = (new LaunchToken($placement->getInteractif(), $placement, '+1 hour'))->essayer($config);
        $token->setExposition($placement->getParcours()->expositionPour(null));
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
        return $this->adresse($token->getInteractif(), ['nv' => $token->getToken()]);
    }

    /**
     * Adresse de l'interactif avec ces paramètres, sans lancement ; null s'il n'est pas lançable (externe sans adresse).
     *
     * @param array<string, string> $parametres
     */
    public function adresse(Interactif $interactif, array $parametres): ?string
    {
        $url = $interactif->getAdresseLancement();
        if (null === $url) {
            return null;
        }
        if ($interactif->isHeberge()) {
            // Interactifs hébergés : servis sur leur sous-domaine (#118), jamais sur le site principal
            $url = rtrim($this->interactifsUrl, '/').$url;
        }

        return $url.(str_contains($url, '?') ? '&' : '?').http_build_query($parametres);
    }

    /**
     * Contexte renvoyé par GET /api/launch/{token}.
     *
     * @param string|null $reglages clé des réglages d'une partie où le joueur revient (#821) : tant qu'elle est en cours dans
     *                              cette étape, la page reçoit les siens ; sinon ceux du moment, et `reglages` vaut null
     */
    public function context(LaunchToken $token, ?string $reglages = null): array
    {
        $interactif = $token->getInteractif();
        $parcours = $token->getParcoursInteractif()?->getParcours();
        $exposition = $token->getExposition();
        $visiteur = $token->getVisiteur();
        $gardes = $this->configurations->enCours($reglages, $interactif->getId()->toRfc4122(), $token->getParcoursInteractif()?->getId()->toRfc4122());
        $config = $token->getConfig();
        if (null !== $gardes) {
            // Le mode borne reste celui de cet appareil, pas celui de l'hôte de la partie
            $config = array_intersect_key($config, [ModeBorne::CHAMP => true]) + ModeBorne::sans($gardes['config']);
        }
        $config = $this->medias->publique($interactif, $config, $gardes['schema'] ?? null); // sans secrets (#98), images absolues (#148)

        return [
            'interactif' => [
                'id' => (string) $interactif->getId(),
                'libelle' => $interactif->getLibelle(),
                'version' => $interactif->getVersion(),
            ],
            'parcours' => $parcours ? ['id' => (string) $parcours->getId(), 'libelle' => $parcours->getLibelle()] : null,
            // Étape jouée (#704) : son titre et sa page sur le portail, pour l'en-tête des jeux et leur retour
            'etape' => $this->etape($token),
            // `mode` (#313) : en ligne ou sur place ; sur place, `config.modeBorne` est toujours vrai
            'exposition' => $exposition ? ['id' => (string) $exposition->getId(), 'libelle' => $exposition->getLibelle(), 'mode' => $exposition->getMode()] : null,
            'config' => (object) $config,
            'medias' => (object) $this->medias->adressesDesTextes($interactif, $config, $gardes['schema'] ?? null), // images des textes mis en forme (#578)
            // Clé des réglages de la partie en cours (#821) ; null : ceux du moment
            'reglages' => null === $gardes ? null : $reglages,
            // Phrase et image des niveaux de difficulté pour cette étape (#706), pour `api.difficultes`
            'niveaux' => (object) (null === $token->getParcoursInteractif() ? [] : $this->fiches->niveaux($token->getParcoursInteractif())),
            'visiteur' => $visiteur ? VisiteurController::profile($visiteur) : null,
            'expiresAt' => $token->getExpiresAt()->format(\DATE_ATOM),
            // « Aperçu » de l'admin (#619) : la librairie montre ses outils d'essai (badges simulés)
            'apercu' => $token->isApercu(),
            // Écran du musée d'où le jeu est ouvert (#128), reconnu par le serveur ; null ailleurs ou s'il est révoqué
            'poste' => null !== ($poste = $token->getPoste()) ? ['id' => (string) $poste->getId(), 'nom' => $poste->getNom()] + $this->sessions->reglages($poste) : null,
            // Ressources lourdes déclarées par l'interactif (#485) : chemin logique → adresse (api.ressources.url())
            'ressources' => (object) $this->ressources->urls($interactif),
            // Temps réel (hub Mercure intégré à FrankenPHP, canal privé #95) : la config peut être mise à jour à chaud ;
            // autorisation d'abonnement valable jusqu'à l'expiration du lancement
            // Un essai garde ses réglages : ce qu'on enregistre ensuite ne lui est pas poussé (#824)
            'mercure' => $token->getParcoursInteractif() && !$token->estUnEssai() ? $this->tempsReel->abonnement(
                [$topic = self::configTopic((string) $token->getParcoursInteractif()->getId(), $token->estSurPlace())],
                expire: \DateTimeImmutable::createFromInterface($token->getExpiresAt()),
            ) + ['topics' => ['config' => $topic]] : null,
        ];
    }

    /** @return array{id: string, titre: string, adresse: ?string}|null `adresse` : chemin sur le portail, null hors d'une exposition */
    private function etape(LaunchToken $token): ?array
    {
        $etape = $token->getParcoursInteractif();
        if (null === $etape) {
            return null;
        }
        $slugs = ['exposition' => $token->getExposition()?->getSlug(), 'parcours' => $etape->getParcours()->getSlug(), 'etape' => $etape->getSlug()];

        return [
            'id' => (string) $etape->getId(),
            'titre' => Portail::titre($etape),
            'adresse' => \in_array(null, $slugs, true) ? null : $this->urls->generate('portail_etape', $slugs),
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
     * Sur un écran du musée (#5), une session ouverte dans le jeu devient celle de l'écran ({@see SessionsDePoste}).
     *
     * @return bool false si le lancement appartient à un autre visiteur encore actif (hors mode borne)
     */
    public function identify(LaunchToken $token, VisiteurAppareil $appareil): bool
    {
        $visiteur = $appareil->getVisiteur();
        $current = $token->getVisiteur();
        if (null !== $current && !$current->getId()->equals($visiteur->getId())) {
            if (!$token->estBorne() && $this->isActive($current)) {
                return false;
            }
            $token->setLogVisite(null); // la partie du joueur précédent reste à son nom
            if (!$token->vientDUnPoste()) {
                $token->setRemiseJoueurAvant(null); // la remise ouverte pour le précédent ne vaut que pour lui
            }
        }
        $token->setVisiteur($visiteur);
        if (null !== ($log = $token->getLogVisite()) && null === $log->getVisiteur()) {
            $log->setVisiteur($visiteur);
        }
        // Hors d'un écran du musée, la remise ne s'ouvre qu'à la création du lancement ({@see createToken()}, #681) : le portail en crée
        // un neuf après une connexion. Écran du musée : si le joueur s'est connecté sur le portail de cet écran (cookie)
        if ($token->vientDUnPoste() && true === $this->posteCourant->actuel()?->getId()->equals($token->getPoste()?->getId())) {
            $this->ouvrirRemise($token);
        }
        $this->em->flush();
        // Session ouverte depuis le lancement seulement : celle qu'un téléphone avait déjà n'est jamais celle de l'écran
        if (null === $appareil->getPoste() && $appareil->getCreatedAt() >= $token->getCreatedAt() && null !== $poste = $this->posteProuve($token)) {
            $this->sessions->accueillir($appareil, $poste);
        }

        return true;
    }

    /**
     * Écran du musée que ce lancement prouve : il en vient, et c'est le dernier qui y a été ouvert. Null sinon, et si le
     * poste a été révoqué ou le lancement expiré.
     */
    public function posteProuve(LaunchToken $token): ?Poste
    {
        $poste = $token->getPoste();
        if (null === $poste || $token->isExpired($this->clock->now())) {
            return null;
        }
        // Identifiants UUID v7 : dans l'ordre de création
        $dernier = $this->em->createQuery('SELECT t.id FROM '.LaunchToken::class.' t WHERE t.poste = :poste ORDER BY t.id DESC')
            ->setParameter('poste', $poste->getId(), 'uuid')->setMaxResults(1)->getSingleScalarResult();

        return $token->getId()->toRfc4122() === (string) $dernier ? $poste : null;
    }

    /**
     * Le joueur rattaché pourra être remis à l'interactif, une fois : dans les 15 minutes (#118), 2 sur un écran du musée.
     * Jamais sur une borne qui n'est pas un poste : un lien de borne passe de main en main. Jamais non plus pour une
     * session de jeu (badge, #5) hors de son écran : la remise y ouvrirait une session avec tous les droits du compte.
     */
    private function ouvrirRemise(LaunchToken $token): void
    {
        $utilisateur = $this->security->getUser();
        $sessionDeJeu = $utilisateur instanceof VisiteurUser && $utilisateur->sessionDeJeu;
        $delai = match (true) {
            null === $token->getVisiteur() => null,
            $token->vientDUnPoste() => self::REMISE_JOUEUR_POSTE,
            $token->estBorne() || $sessionDeJeu => null,
            default => self::REMISE_JOUEUR,
        };
        $token->setRemiseJoueurAvant(null === $delai ? null : $this->clock->now()->modify($delai));
    }

    /**
     * Remet le joueur du lancement à l'interactif (#118), une seule fois, dans le délai : nouvel appareil et jeton visiteur,
     * comme une connexion. Le jeton visiteur ne passe jamais dans une URL.
     *
     * Sur un écran du musée (#5), c'est la session de l'écran, si elle est encore celle de ce joueur : jeton limité au jeu,
     * sans secret d'appareil.
     *
     * @return array{visiteur: array, token: string, expiresAt: string, appareil?: string}|null null : rien à remettre
     */
    public function remettreJoueur(LaunchToken $token): ?array
    {
        $visiteur = $token->getVisiteur();
        $avant = $token->getRemiseJoueurAvant();
        if (null === $visiteur || null === $avant || $avant <= $this->clock->now() || !$visiteur->isActive()) {
            return null;
        }
        if ($token->vientDUnPoste()) {
            $poste = $this->posteProuve($token);
            $session = null === $poste ? null : $this->sessions->enCours($poste);
            if (true !== $session?->getVisiteur()->getId()->equals($visiteur->getId())) {
                return null;
            }
            $token->setRemiseJoueurAvant(null);
            $jeton = $this->visiteurTokens->issue($session, $session->getPosteDepuis()->getTimestamp(), jeu: true);
            $this->em->flush();

            return ['visiteur' => VisiteurController::profile($visiteur), ...$jeton];
        }
        if ($token->estBorne()) {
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
     * - la fin de la partie ({@see FinDePartie}, #855) clôt la visite (end_at) ;
     * - elle et les types en `.termine`, `.terminee` (jeu, niveau, mission) disent que le visiteur a fini (#818, {@see LogVisite::FIN}).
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
        $finDePartie = FinDePartie::est($type, $token->getInteractif()->getConfigSchema());
        if ($finDePartie) {
            $log->setEndAt(new \DateTime());
        }
        if ($finDePartie || 1 === preg_match(LogVisite::FIN, $type)) {
            $log->setFini(true);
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
