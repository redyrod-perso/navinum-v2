<?php

namespace App\Service;

use App\Entity\Poste;
use App\Entity\Rfid;
use App\Entity\Visiteur;
use App\Entity\VisiteurAppareil;
use App\Repository\RfidRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\RateLimiter\RateLimiterFactory;

/**
 * Un badge passe devant un écran du musée (#5) : son joueur y ouvre une session de jeu ; sans joueur, l'écran demande un
 * pseudo (premier passage). Le poste est toujours prouvé par l'appelant ({@see PosteCourant}, {@see LaunchService::posteProuve()}).
 *
 * Le numéro du badge ne reste nulle part : ni base, ni journal, ni réponse.
 *
 * État rendu : `libre`, `connecte` (avec `session`), `pseudo` (premier passage en attente), `occupe` (un autre joueur est en
 * place et rien n'a changé).
 */
final class PassagesDeBadge
{
    public const LIBRE = 'libre';
    public const CONNECTE = 'connecte';
    public const PSEUDO = 'pseudo';
    public const OCCUPE = 'occupe';

    /** Temps laissé pour choisir un pseudo au premier passage. */
    public const ATTENTE_PSEUDO = '+2 minutes';
    public const PSEUDO_MIN = 2;
    public const PSEUDO_MAX = 20;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly RfidRepository $rfid,
        private readonly Badges $badges,
        private readonly SessionsDePoste $sessions,
        private readonly VisiteurToken $jetons,
        private readonly ClockInterface $clock,
        private readonly LoggerInterface $logger,
        #[Autowire(service: 'limiter.badge_passages')] private readonly RateLimiterFactory $passages,
        #[Autowire(service: 'limiter.badge_echecs_poste')] private readonly RateLimiterFactory $echecsDuPoste,
        #[Autowire(service: 'limiter.badge_echecs')] private readonly RateLimiterFactory $echecs,
    ) {
    }

    /** @return array{etat: string, session: ?VisiteurAppareil} */
    public function lire(Poste $poste): array
    {
        $session = $this->sessions->enCours($poste);

        return ['etat' => match (true) {
            null !== $session => self::CONNECTE,
            null !== $poste->getBadgeEnAttente($this->clock->now()) => self::PSEUDO,
            default => self::LIBRE,
        }, 'session' => $session];
    }

    /**
     * @param bool $remplacer le joueur en place laisse l'écran ; sinon, `occupe`
     *
     * @return array{etat: string, session: ?VisiteurAppareil}
     *
     * @throws BadgeRefuse
     */
    public function passer(Poste $poste, #[\SensitiveParameter] string $numero, bool $remplacer): array
    {
        $this->limiter($poste);
        $empreinte = $this->badges->empreinte($numero);
        if (null === $empreinte) {
            throw new BadgeRefuse('VALIDATION', 'Ce badge n\'a pas pu être lu : recommence.');
        }

        $resultat = $this->sessions->sousVerrou(function (Fermetures $f) use ($poste, $empreinte, $remplacer): array {
            $this->relire($poste);
            $badge = $this->rfid->findOneBy(['empreinte' => $empreinte]);
            $refus = match (true) {
                null === $badge => 'inconnu',
                !$badge->isActive() => 'désactivé',
                Rfid::TYPE_VISITEUR !== $badge->getType() => 'réservé au personnel',
                false === $badge->getVisiteur()?->isActive() => 'joueur désactivé',
                default => null,
            };
            if (null !== $refus) {
                return ['refus' => $refus];
            }
            $joueur = $badge->getVisiteur();
            $enPlace = $this->sessions->enCours($poste);
            if (null !== $joueur && true === $enPlace?->getVisiteur()->getId()->equals($joueur->getId())) {
                return ['etat' => self::CONNECTE, 'session' => $enPlace];
            }
            if (null !== $enPlace && !$remplacer) {
                return ['etat' => self::OCCUPE, 'session' => null];
            }
            if (null === $joueur) {
                $this->sessions->fermer($poste);
                $poste->attendrePseudo($badge, $this->clock->now()->modify(self::ATTENTE_PSEUDO));

                return ['etat' => self::PSEUDO, 'session' => null];
            }

            return ['etat' => self::CONNECTE, 'session' => $this->ouvrir($joueur, $poste, $f)];
        });
        if (isset($resultat['refus'])) {
            // La raison est au journal seulement : la même réponse pour tous n'apprend rien à qui essaie des numéros
            $this->logger->info('Badge non reconnu sur un écran du musée.', ['poste' => $poste->getId()->toRfc4122(), 'raison' => $resultat['refus']]);
            $this->compterEchec($poste);
            throw new BadgeRefuse('BADGE_INCONNU', 'Ce badge n\'est pas reconnu : demande à l\'accueil.');
        }

        return $resultat;
    }

    /**
     * Termine le premier passage : joueur invité créé, badge rattaché, session ouverte.
     *
     * @return array{etat: string, session: VisiteurAppareil}
     *
     * @throws BadgeRefuse
     */
    public function choisirPseudo(Poste $poste, string $pseudo): array
    {
        $pseudo = trim($pseudo);
        if (mb_strlen($pseudo) < self::PSEUDO_MIN || mb_strlen($pseudo) > self::PSEUDO_MAX) {
            throw new BadgeRefuse('VALIDATION', \sprintf('Le pseudo doit faire entre %d et %d caractères.', self::PSEUDO_MIN, self::PSEUDO_MAX));
        }
        $session = $this->sessions->sousVerrou(function (Fermetures $f) use ($poste, $pseudo): ?VisiteurAppareil {
            $this->relire($poste);
            $badge = $poste->getBadgeEnAttente($this->clock->now());
            null === $badge || $this->em->refresh($badge);
            // Attribué entre-temps (autre écran, accueil), ou plus à prêter
            if (null === $badge || null !== $badge->getVisiteur() || !$badge->isActive() || Rfid::TYPE_VISITEUR !== $badge->getType()) {
                $poste->oublierAttente();

                return null;
            }
            $joueur = (new Visiteur())->setPseudoSon($pseudo)->setIsAnonyme(true)->setType('invite');
            $this->em->persist($joueur);
            $this->badges->rattacher($joueur, $badge);

            return $this->ouvrir($joueur, $poste, $f);
        });
        if (null === $session) {
            throw new BadgeRefuse('BADGE_A_REPASSER', 'Repasse ton badge pour continuer.');
        }

        return ['etat' => self::CONNECTE, 'session' => $session];
    }

    /** Session de jeu : le secret de l'appareil n'est donné à personne. */
    private function ouvrir(Visiteur $joueur, Poste $poste, Fermetures $fermetures): VisiteurAppareil
    {
        [$appareil] = $this->jetons->creerAppareil($joueur);
        $this->sessions->installer($appareil->setPortee(VisiteurAppareil::PORTEE_JEU), $poste, $fermetures);

        return $appareil;
    }

    /** Sous verrou : l'état du poste a pu changer depuis qu'il a été reconnu. */
    private function relire(Poste $poste): void
    {
        $this->em->refresh($poste);
        if ($poste->isRevoked()) {
            throw new BadgeRefuse('POSTE_REQUIS', 'Cet écran n\'est pas un poste du musée.');
        }
    }

    private function limiter(Poste $poste): void
    {
        $id = $poste->getId()->toRfc4122();
        $passage = $this->passages->create($id)->consume();
        if ($passage->isAccepted() && 0 === $passage->getRemainingTokens()) {
            $this->logger->warning('Trop de badges passés sur un écran du musée.', ['poste' => $id]);
        }
        if (!$passage->isAccepted() || 0 === $this->echecsDuPoste->create($id)->consume(0)->getRemainingTokens()
            || 0 === $this->echecs->create('tous')->consume(0)->getRemainingTokens()) {
            throw new BadgeRefuse('TROP_DE_TENTATIVES', 'Trop de tentatives : réessaie dans quelques minutes.');
        }
    }

    private function compterEchec(Poste $poste): void
    {
        $id = $poste->getId()->toRfc4122();
        foreach (['écran' => $this->echecsDuPoste->create($id), 'installation' => $this->echecs->create('tous')] as $ou => $limite) {
            if (0 === $limite->consume()->getRemainingTokens()) {
                $this->logger->warning('Trop de badges non reconnus : passages refusés un moment.', ['ou' => $ou, 'poste' => $id]);
            }
        }
    }
}
