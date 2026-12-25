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
        private readonly SessionsDePoste $sessions,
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
     * Rattache le badge lu au visiteur. Un badge encore inconnu n'est enregistré qu'à l'accueil : ailleurs, seuls ceux du
     * musée sont acceptés.
     *
     * @param bool $remplacer remplace le badge actuel du visiteur (remis à zéro) ; sinon refus `BADGE_DEJA_ENREGISTRE`
     * @param bool $accueil   fait par l'accueil (admin) : un badge inconnu ou du personnel est accepté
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

        return $this->sessions->sousVerrou(function (Fermetures $f) use ($visiteur, $empreinte, $remplacer, $accueil): array {
            $badge = $this->badges->findOneBy(['empreinte' => $empreinte]);
            $actuel = $this->duVisiteur($visiteur);
            if (null === $badge && !$accueil) {
                throw new BadgeRefuse('BADGE_INCONNU', 'Ce badge n\'est pas reconnu : demande à l\'accueil.');
            }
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
                $this->detacher($actuel, $f); // l'ancien libéré d'abord : un seul badge par visiteur (contrainte unique)
            }
            if (null === $badge) {
                $badge = (new Rfid())->setEmpreinte($empreinte);
                $this->em->persist($badge);
            }

            return ['badge' => $badge, 'identifiant' => $this->rattacher($visiteur, $badge)];
        });
    }

    /** Prête un badge libre au visiteur et rend l'identifiant à y écrire. Sous verrou ({@see SessionsDePoste::sousVerrou()}). */
    public function rattacher(Visiteur $visiteur, Rfid $badge): string
    {
        $identifiant = self::IDENTIFIANT_PREFIXE.'.'.bin2hex(random_bytes(16));
        $badge->attribuer($visiteur, hash('sha256', $identifiant), $this->clock->now());
        $this->em->flush();

        return $identifiant;
    }

    /**
     * Ajoute un badge du musée au groupe, avec le repère suivant (« Badge 12 »). Déjà connu : rien ne change.
     *
     * @return array{badge: Rfid, nouveau: bool}|null null si le numéro est illisible
     */
    public function enregistrer(#[\SensitiveParameter] string $numero, ?RfidGroupe $groupe): ?array
    {
        $empreinte = $this->empreinte($numero);

        return null === $empreinte ? null : $this->sessions->sousVerrou(function () use ($empreinte, $groupe): array {
            if (null !== $connu = $this->badges->findOneBy(['empreinte' => $empreinte])) {
                return ['badge' => $connu, 'nouveau' => false];
            }
            $badge = (new Rfid())->setEmpreinte($empreinte)->setGroupe($groupe)->setLibelle('Badge '.$this->badges->prochainRepere());
            $this->em->persist($badge);

            return ['badge' => $badge, 'nouveau' => true];
        });
    }

    /** Le badge n'est plus au visiteur : les sessions qu'il avait ouvertes sur des écrans du musée se ferment. */
    public function fermerSessions(Visiteur $visiteur): void
    {
        $this->sessions->sousVerrou(fn (Fermetures $f) => $this->sessions->fermerParBadge([$visiteur->getId()->toRfc4122()], $f));
    }

    private function detacher(Rfid $badge, Fermetures $fermetures): void
    {
        $visiteur = $badge->getVisiteur();
        $badge->detacher();
        $this->em->flush();
        if (null !== $visiteur) {
            $this->sessions->fermerParBadge([$visiteur->getId()->toRfc4122()], $fermetures);
        }
    }

    /** Retire son badge au visiteur ; false s'il n'en avait pas. */
    public function retirer(Visiteur $visiteur): bool
    {
        return $this->sessions->sousVerrou(function (Fermetures $f) use ($visiteur): bool {
            $badge = $this->duVisiteur($visiteur);
            null === $badge || $this->detacher($badge, $f);

            return null !== $badge;
        });
    }

    /** Remet un badge à zéro ; false s'il ne doit jamais l'être ({@see Rfid::isReinitialisable()}). */
    public function remettreAZero(Rfid $badge): bool
    {
        if (!$badge->isReinitialisable()) {
            return false;
        }
        $this->sessions->sousVerrou(function (Fermetures $f) use ($badge): void {
            $this->em->refresh($badge); // prêté entre-temps
            $this->detacher($badge, $f);
        });

        return true;
    }

    public function remettreAZeroGroupe(RfidGroupe $groupe): int
    {
        return $this->remettreAZeroEnLot($groupe);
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
        return $this->remettreAZeroEnLot(avant: $echeance->setTimezone(new \DateTimeZone(date_default_timezone_get())));
    }

    private function remettreAZeroEnLot(?RfidGroupe $groupe = null, ?\DateTimeImmutable $avant = null): int
    {
        return $this->sessions->sousVerrou(function (Fermetures $f) use ($groupe, $avant): int {
            $joueurs = $this->badges->remettreAZero($groupe, $avant);
            $this->sessions->fermerParBadge($joueurs, $f);

            return \count($joueurs);
        });
    }
}
