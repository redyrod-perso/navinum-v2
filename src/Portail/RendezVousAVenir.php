<?php

namespace App\Portail;

use App\Entity\RendezVous;
use App\Repository\RendezVousRepository;

/**
 * Prochains rendez-vous programmés (#501), annoncés par le portail sur la scène de leur jeu. Seulement ceux dont la partie
 * s'ouvrira vraiment : actifs, sur un jeu qui se lance et se joue à plusieurs.
 */
final class RendezVousAVenir
{
    /** Dates données par rendez-vous : une page restée ouverte annonce encore le suivant. */
    private const DATES = 2;

    public function __construct(private readonly RendezVousRepository $rendezVous)
    {
    }

    /**
     * Du plus proche au plus lointain. `exposition` : celle où la partie se jouera ; `heure` et `ouverture` (de la partie) en
     * ISO 8601 ; `compteARebours` : le temps restant est montré.
     *
     * @return list<array{etape: string, exposition: string, titre: string, heure: string, ouverture: string, compteARebours: bool}>
     */
    public function liste(?\DateTimeImmutable $maintenant = null): array
    {
        $maintenant ??= new \DateTimeImmutable();
        $liste = [];
        foreach ($this->rendezVous->findBy(['actif' => true]) as $rendezVous) {
            $etape = $rendezVous->getEtape();
            if (null === $etape->getInteractif()->getAdresseLancement() || RendezVous::maximum($etape) < 2) {
                continue;
            }
            $heure = $rendezVous->prochain($maintenant);
            for ($n = 0; $n < self::DATES && null !== $heure; ++$n) {
                $liste[] = [
                    'etape' => $etape->getId()->toRfc4122(),
                    'exposition' => $rendezVous->expositionLe($heure)->getId()->toRfc4122(),
                    'titre' => $rendezVous->getTitre(),
                    'heure' => $heure->format(\DATE_ATOM),
                    'ouverture' => $heure->modify('-'.(int) $rendezVous->getOuverture().' minutes')->format(\DATE_ATOM),
                    'compteARebours' => $rendezVous->isCompteARebours(),
                ];
                $heure = $rendezVous->prochain($heure->modify('+1 minute'));
            }
        }
        usort($liste, static fn (array $a, array $b): int => new \DateTimeImmutable($a['heure']) <=> new \DateTimeImmutable($b['heure']));

        return $liste;
    }
}
