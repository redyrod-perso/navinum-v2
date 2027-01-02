<?php

namespace App\Arbre;

use App\Entity\Exposition;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Portail\Cartes;
use App\Portail\Fiches;
use App\Portail\Portail;
use App\Service\ModeBorne;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Ce que montre la page d'un parcours dans l'admin (#819) : le parcours de l'arbre, plus l'image, la durée et les joueurs de chaque
 * jeu. Ses changements passent par les actions de {@see ArbreDuMusee}, avec les mêmes droits.
 */
final readonly class PageDeParcours
{
    public function __construct(private EntityManagerInterface $em, private Fiches $fiches, private Cartes $cartes)
    {
    }

    /** @return array<string, mixed>|null null : parcours supprimé, ou que ce compte ne gère pas */
    public function lire(Perimetre $perimetre, string $id): ?array
    {
        $parcours = Uuid::isValid($id) ? $this->em->find(Parcours::class, Uuid::fromString($id)) : null;

        return null === $parcours || !$perimetre->gereParcours($parcours) ? null : $this->decrire($perimetre, $parcours);
    }

    /** @return array<string, mixed> */
    public function decrire(Perimetre $perimetre, Parcours $parcours): array
    {
        $toutes = $parcours->getExpositionsTriees();
        // Celle d'un autre organisateur n'est jamais nommée, seulement comptée
        $gerees = array_values(array_filter($toutes, $perimetre->gere(...)));
        $page = ArbreDuMusee::parcours($parcours);
        foreach ($parcours->getEtapesTriees() as $rang => $etape) {
            $page['etapes'][$rang] += $this->etape($etape, $gerees);
        }

        return $page + [
            'expositions' => array_map(fn (Exposition $e): array => [
                'id' => $e->getId()->toRfc4122(),
                'libelle' => $e->getLibelle(),
                'slug' => $e->getSlug(),
                'sur_place' => $e->estSurPlace(),
                'terminee' => $e->estTerminee(),
                'en_preparation' => $e->isEnPreparation(),
                'dans_le_portail' => $e->estDansLePortail(),
                // En carte (#875) : son fond, et ce parcours y a-t-il sa place ?
                'fond' => $e->estEnCarte() ? $e->getFondCarte() : null,
                'place' => $e->estEnCarte() && $this->cartes->place($e->getFondCarte(), $parcours->getLatitude(), $parcours->getLongitude()),
            ], $gerees),
            'position' => null === $parcours->getLatitude() || null === $parcours->getLongitude() ? '' : $parcours->getLatitude().', '.$parcours->getLongitude(),
            'phrase' => $parcours->getPhrase(),
            'repere' => $parcours->getRepere(),
            'expositions_masquees' => \count($toutes) - \count($gerees),
        ];
    }

    /**
     * @param list<Exposition> $expositions
     *
     * @return array<string, mixed>
     */
    private function etape(ParcoursInteractif $etape, array $expositions): array
    {
        return [
            'image' => $etape->getImage(),
            'image_du_jeu' => $etape->getInteractif()->getLogo(),
            'minutes' => $etape->getMinutes(),
            // Ce que lit le visiteur : peut être le texte de la fiche plutôt que les minutes
            'duree' => $this->fiches->pourEtape($etape)['duree'],
            'joueurs' => Portail::texteJoueurs(Portail::joueurs($etape)),
            'lancable' => null !== $etape->getInteractif()->getAdresseLancement(),
            'sans_borne' => ModeBorne::declare($etape->getInteractif()->getConfigSchema()) ? [] : array_values(array_map(
                static fn (Exposition $e): string => $e->getLibelle(),
                array_filter($expositions, static fn (Exposition $e): bool => $e->estSurPlace() && !$e->estTerminee()),
            )),
        ];
    }
}
