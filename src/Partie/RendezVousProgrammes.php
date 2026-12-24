<?php

namespace App\Partie;

use App\Entity\RendezVous;
use App\Portail\EnCeMoment;
use App\Repository\RendezVousRepository;
use App\Service\LaunchService;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Rendez-vous programmés (#501) : ouvre à l'heure d'ouverture la partie de chaque rendez-vous, **sans hôte**, listée parmi
 * les parties ouvertes ({@see PartiesOuvertes}) ; le premier arrivé en devient l'hôte. Une seule partie par date.
 *
 * Un rendez-vous modifié, désactivé ou supprimé alors que sa partie attend encore : cette partie est retirée (et une autre
 * est ouverte s'il y a lieu). Une partie où quelqu'un est entré n'est jamais touchée. Personne à la fin de l'attente : close
 * par {@see Abandons}. Tâche planifiée `app:parties:rendez-vous` (`src/Schedule.php`), toutes les INTERVALLE secondes.
 */
final class RendezVousProgrammes
{
    /** Intervalle de la tâche planifiée (secondes). */
    public const INTERVALLE = 30;

    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly RendezVousRepository $rendezVous,
        private readonly Parties $parties,
        private readonly Lobbies $lobbies,
        private readonly LaunchService $lancements,
        private readonly EnCeMoment $enCeMoment,
        private readonly LoggerInterface $logger,
    ) {
    }

    /** Retire les parties périmées, ouvre celles dont c'est l'heure ; rend le nombre de parties ouvertes. */
    public function suivre(?\DateTimeImmutable $maintenant = null): int
    {
        $maintenant ??= new \DateTimeImmutable();
        $this->retirerPerimees($maintenant->getTimestamp());
        $ouvertes = 0;
        foreach ($this->rendezVous->findBy(['actif' => true]) as $rendezVous) {
            $heure = $rendezVous->aOuvrir($maintenant);
            if (null !== $heure && $this->ouvrir($rendezVous, $heure, $maintenant->getTimestamp())) {
                ++$ouvertes;
            }
        }

        return $ouvertes;
    }

    private function ouvrir(RendezVous $rendezVous, \DateTimeImmutable $heure, int $maintenant): bool
    {
        $etape = $rendezVous->getEtape();
        $max = RendezVous::maximum($etape);
        if (null === $etape->getInteractif()->getAdresseLancement() || $max < 2) {
            // Jeu modifié depuis la saisie : dit une fois par date, pas à chaque passage
            if ($this->rendezVous->reserver($rendezVous, $heure)) {
                $this->logger->warning('Rendez-vous sans partie : ce jeu ne se lance pas, ou plus à plusieurs.', ['rendezVous' => (string) $rendezVous->getId()]);
            }

            return false;
        }
        [$session, $evenement] = $this->em->getConnection()->transactional(function () use ($rendezVous, $etape, $heure, $maintenant, $max): array {
            if (!$this->rendezVous->reserver($rendezVous, $heure)) {
                return [null, null]; // déjà ouverte pour cette date
            }
            $jeton = $this->lancements->createToken($etape->getInteractif(), $etape, null, $rendezVous->expositionLe($heure));
            $code = Invitation::codeLibre($this->parties->codePris(...));
            $session = $this->lobbies->nouveau([
                'id' => Invitation::idPrive($code),
                'nom' => $rendezVous->getTitre(),
                'prive' => true,
                'code' => $code,
                'interactif' => $etape->getInteractif()->getId()->toRfc4122(),
            ], null, ['launchToken' => $jeton->getToken()]);
            $session['maxPlayers'] = min($rendezVous->getPlaces() ?? $max, $max);
            $session['minPlayers'] = min($session['minPlayers'], $session['maxPlayers']);
            $session['rendezVous'] = ['id' => $rendezVous->getId()->toRfc4122(), 'titre' => $rendezVous->getTitre(), 'heure' => $heure->getTimestamp()];
            [$session, $evenement] = PartiesOuvertes::suivre(PartiesOuvertes::ouvrir($session, $maintenant), $maintenant);
            $this->parties->save(self::cle($session), $session);

            return [$session, $evenement];
        });
        if (null !== $evenement) {
            $this->enCeMoment->annoncerPartie($evenement, $session);
        }

        return null !== $session;
    }

    /** Parties sans joueur dont le rendez-vous n'existe plus, est inactif, ou n'est plus à cette heure ou sur cette étape. */
    private function retirerPerimees(int $maintenant): void
    {
        foreach ($this->parties->ouvertes($maintenant - PartiesOuvertes::FENETRE) as $lue) {
            if (!AttenteRendezVous::sansHote($lue, $maintenant)) {
                continue;
            }
            $rendezVous = $this->em->find(RendezVous::class, Uuid::fromString($lue['rendezVous']['id']));
            if (null !== $rendezVous && $rendezVous->aLieu($lue['rendezVous']['heure']) && $rendezVous->getEtape()->getId()->toRfc4122() === $lue['etape']) {
                continue;
            }
            $cle = self::cle($lue);
            $retiree = $this->parties->sousVerrou($cle, function () use ($cle, $maintenant): ?array {
                $session = $this->parties->get($cle); // relue sous le verrou : un joueur a pu entrer
                if (null === $session || !AttenteRendezVous::sansHote($session, $maintenant)) {
                    return null;
                }
                $this->parties->delete($cle);

                return $session;
            });
            if (null === $retiree) {
                continue;
            }
            if (null !== $rendezVous) {
                $this->rendezVous->oublier($rendezVous);
            }
            $this->enCeMoment->annoncerPartie('partie.fermee', $retiree);
        }
    }

    private static function cle(array $session): string
    {
        return Parties::id($session['id'], $session['interactif']);
    }
}
