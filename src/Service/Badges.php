<?php

namespace App\Service;

use App\Entity\Rfid;
use App\Entity\RfidGroupe;
use App\Entity\Visiteur;
use App\Repository\RfidRepository;
use App\Schedule;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/**
 * Badges des visiteurs (#5) : reconnaître un badge lu, le rattacher à un joueur (invité ou compte), le remettre à zéro.
 *
 * Le numéro lu ne sort jamais d'ici : seule son empreinte (HMAC-SHA256, clé `BADGE_CLE`) est gardée. Un numéro court
 * (6 caractères) se retrouverait en essayant toutes les valeurs : c'est la clé qui le protège. Changer la clé rend
 * tous les badges inconnus.
 */
final class Badges
{
    public const NUMERO_MIN = 6;
    public const NUMERO_MAX = 32;
    private const IDENTIFIANT_PREFIXE = 'nvb1';

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly RfidRepository $badges,
        private readonly ClockInterface $clock,
        #[Autowire('%env(BADGE_CLE)%')] #[\SensitiveParameter] private readonly string $cle,
    ) {
    }

    /**
     * Forme unique d'un numéro lu, hexadécimal ou décimal selon le lecteur : sans espaces, `:` ni `-`, en majuscules.
     * Null si ce n'est pas un numéro de badge.
     */
    public static function normaliser(#[\SensitiveParameter] string $numero): ?string
    {
        $numero = strtoupper((string) preg_replace('/[\s:\-]+/', '', $numero));

        return preg_match('/^[0-9A-F]{'.self::NUMERO_MIN.','.self::NUMERO_MAX.'}$/D', $numero) ? $numero : null;
    }

    /** Empreinte à clé d'un numéro déjà normalisé (aussi utilisée par la migration des anciens badges). */
    public static function calculer(#[\SensitiveParameter] string $numeroNormalise, #[\SensitiveParameter] string $cle): string
    {
        return hash_hmac('sha256', 'badge:'.$numeroNormalise, $cle);
    }

    /** Empreinte d'un numéro lu, ou null si ce n'est pas un numéro de badge. */
    public function empreinte(#[\SensitiveParameter] string $numero): ?string
    {
        $normalise = self::normaliser($numero);

        return null === $normalise ? null : self::calculer($normalise, $this->cle);
    }

    public function duVisiteur(Visiteur $visiteur): ?Rfid
    {
        return $this->badges->findOneBy(['visiteur' => $visiteur]);
    }

    /**
     * Rattache le badge lu au visiteur. Un badge encore inconnu est enregistré.
     *
     * @param bool $remplacer remplace le badge actuel du visiteur (remis à zéro) ; sinon refus `BADGE_DEJA_ENREGISTRE`
     * @param bool $accueil   fait par l'accueil (admin) : un badge du personnel est accepté
     *
     * @return array{badge: Rfid, identifiant: ?string} `identifiant` : à écrire sur le badge (Web NFC), donné cette seule
     *                                                   fois ; null si ce badge était déjà celui du visiteur
     *
     * @throws BadgeRefuse
     */
    public function attribuer(Visiteur $visiteur, #[\SensitiveParameter] string $numero, bool $remplacer = false, bool $accueil = false): array
    {
        $empreinte = $this->empreinte($numero);
        if (null === $empreinte) {
            throw new BadgeRefuse('VALIDATION', 'Ce badge n\'a pas pu être lu : recommence.');
        }

        return $this->sousVerrou(function () use ($visiteur, $empreinte, $remplacer, $accueil): array {
            $badge = $this->badges->findOneBy(['empreinte' => $empreinte]);
            $actuel = $this->duVisiteur($visiteur);
            if (null !== $badge && $badge === $actuel) {
                return ['badge' => $badge, 'identifiant' => null];
            }
            if (null !== $badge && !$badge->isActive()) {
                throw new BadgeRefuse('BADGE_DESACTIVE', 'Ce badge est désactivé : demande un autre badge à l\'accueil.');
            }
            if (null !== $badge && !$accueil && Rfid::TYPE_VISITEUR !== $badge->getType()) {
                throw new BadgeRefuse('BADGE_RESERVE', 'Ce badge est réservé au personnel du musée.');
            }
            if (null !== $badge?->getVisiteur()) {
                throw new BadgeRefuse('BADGE_DEJA_UTILISE', 'Ce badge est déjà utilisé par un autre visiteur.');
            }
            if (null !== $actuel) {
                if (!$remplacer) {
                    throw new BadgeRefuse('BADGE_DEJA_ENREGISTRE', 'Un badge est déjà enregistré : confirme son remplacement.');
                }
                $actuel->detacher();
                $this->em->flush(); // l'ancien libéré d'abord : un seul badge par visiteur (contrainte unique)
            }
            if (null === $badge) {
                $badge = (new Rfid())->setEmpreinte($empreinte);
                $this->em->persist($badge);
            }
            $identifiant = self::IDENTIFIANT_PREFIXE.'.'.bin2hex(random_bytes(16));
            $badge->attribuer($visiteur, hash('sha256', $identifiant), $this->clock->now());
            $this->em->flush();

            return ['badge' => $badge, 'identifiant' => $identifiant];
        });
    }

    /** Retire son badge au visiteur ; false s'il n'en avait pas. */
    public function retirer(Visiteur $visiteur): bool
    {
        return $this->sousVerrou(function () use ($visiteur): bool {
            $badge = $this->duVisiteur($visiteur);
            $badge?->detacher();
            $this->em->flush();

            return null !== $badge;
        });
    }

    /** Remet un badge à zéro ; false s'il ne doit jamais l'être ({@see Rfid::isReinitialisable()}). */
    public function remettreAZero(Rfid $badge): bool
    {
        if (!$badge->isReinitialisable()) {
            return false;
        }
        $badge->detacher();
        $this->em->flush();

        return true;
    }

    public function remettreAZeroGroupe(RfidGroupe $groupe): int
    {
        return $this->badges->remettreAZero($groupe);
    }

    /**
     * Remise à zéro de la nuit. Seulement les badges prêtés avant la dernière échéance (`Schedule::BADGES_HEURE`) : si le
     * serveur était éteint la nuit et rattrape la tâche en pleine journée, les visiteurs du jour gardent leur badge.
     */
    public function remettreAZeroDeLaNuit(): int
    {
        $maintenant = $this->clock->now()->setTimezone(new \DateTimeZone(Schedule::FUSEAU));
        $echeance = $maintenant->modify('today '.Schedule::BADGES_HEURE);
        if ($echeance > $maintenant) {
            $echeance = $echeance->modify('-1 day');
        }

        // Dates enregistrées dans le fuseau de PHP, sans décalage : même fuseau pour la comparaison
        return $this->badges->remettreAZero(avant: $echeance->setTimezone(new \DateTimeZone(date_default_timezone_get())));
    }

    /** Deux personnes qui passent le même badge en même temps : l'une après l'autre. */
    private function sousVerrou(callable $action): mixed
    {
        return $this->em->getConnection()->transactional(function () use ($action): mixed {
            $this->em->getConnection()->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', ['badges']);

            return $action();
        });
    }
}
