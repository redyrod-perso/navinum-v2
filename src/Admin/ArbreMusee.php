<?php

namespace App\Admin;

use App\Controller\Admin\OrganisateurScopeTrait;
use App\Entity\Exposition;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Portail\Portail;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\Security\Core\User\UserInterface;
use Twig\Attribute\AsTwigFunction;

/**
 * Le musée en arbre (#621) : expositions, parcours et étapes que l'utilisateur gère (mêmes limites que les listes :
 * un organisateur ne voit que ses expositions). Sert à l'accueil de l'admin, au menu et à la recherche rapide.
 */
final readonly class ArbreMusee
{
    use OrganisateurScopeTrait;

    public function __construct(private EntityManagerInterface $em, private Security $security)
    {
    }

    /**
     * Expositions gérées, dans l'ordre du portail, avec leurs parcours déjà chargés.
     *
     * @return list<Exposition>
     */
    #[AsTwigFunction('expositions_admin')]
    public function expositions(): array
    {
        $expositions = $this->scopeExpositions($this->em->getRepository(Exposition::class)->createQueryBuilder('e')
            ->select('e', 'p')->leftJoin('e.parcours', 'p'), 'e')->getQuery()->getResult();
        $rang = static fn (Exposition $e): array => [$e->estTerminee(), $e->getOrdre() ?? \PHP_INT_MAX, null === $e->getStartAt(), $e->getStartAt(), $e->getLibelle()];
        usort($expositions, static fn (Exposition $a, Exposition $b) => $rang($a) <=> $rang($b));

        return $expositions;
    }

    /** @return list<Parcours> parcours d'une exposition, dans l'ordre des listes */
    #[AsTwigFunction('parcours_admin')]
    public function parcours(Exposition $exposition): array
    {
        return self::trier($exposition->getParcours()->toArray());
    }

    /**
     * Parcours d'aucune exposition : seul l'admin les gère.
     *
     * @return list<Parcours>
     */
    public function sansExposition(): array
    {
        return $this->isFullAdmin() ? self::trier($this->em->getRepository(Parcours::class)->createQueryBuilder('p')
            ->where('p.expositions IS EMPTY')->getQuery()->getResult()) : [];
    }

    /**
     * Étapes de ces parcours, dans l'ordre, en une requête : identifiant du parcours => étapes et leur titre du portail.
     *
     * @param list<Parcours> $parcours
     *
     * @return array<string, list<array{id: string, titre: string, interactif: string}>>
     */
    #[AsTwigFunction('etapes_admin')]
    public function etapes(array $parcours): array
    {
        $etapes = [];
        $placements = [] === $parcours ? [] : $this->em->getRepository(ParcoursInteractif::class)->createQueryBuilder('pi')
            ->select('pi', 'i')->innerJoin('pi.interactif', 'i')->where('pi.parcours IN (:parcours)')
            ->setParameter('parcours', array_map(static fn (Parcours $p): string => (string) $p->getId(), $parcours))
            ->orderBy('pi.ordre', \SortDirection::Ascending)->getQuery()->getResult();
        foreach ($placements as $pi) {
            $etapes[(string) $pi->getParcours()->getId()][] = ['id' => (string) $pi->getId(), 'titre' => Portail::titre($pi), 'interactif' => $pi->getInteractif()->getLibelle()];
        }

        return $etapes;
    }

    /** Exposition montrée au-dessus d'un parcours dans le fil d'Ariane : la première que l'utilisateur gère. */
    #[AsTwigFunction('exposition_du_parcours')]
    public function expositionDuParcours(Parcours $parcours): ?Exposition
    {
        foreach ($parcours->getExpositionsTriees() as $exposition) {
            if ($this->canManageExposition($exposition)) {
                return $exposition;
            }
        }

        return null;
    }

    /**
     * @param array<Parcours> $parcours
     *
     * @return list<Parcours>
     */
    private static function trier(array $parcours): array
    {
        usort($parcours, static fn (Parcours $a, Parcours $b) => [$a->getOrdre() ?? \PHP_INT_MAX, $a->getLibelle()] <=> [$b->getOrdre() ?? \PHP_INT_MAX, $b->getLibelle()]);

        return $parcours;
    }

    private function isGranted(string $role): bool
    {
        return $this->security->isGranted($role);
    }

    private function getUser(): ?UserInterface
    {
        return $this->security->getUser();
    }
}
