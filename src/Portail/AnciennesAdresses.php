<?php

namespace App\Portail;

use App\Entity\Exposition;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Repository\AncienneAdresseRepository;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\ORM\Event\OnFlushEventArgs;
use Doctrine\ORM\Events;
use Doctrine\ORM\PersistentCollection;
use Doctrine\ORM\UnitOfWork;

/**
 * Anciennes adresses du portail (#773) : quand une étape change de parcours, un parcours d'exposition, ou qu'une adresse
 * est modifiée, celles que l'élément et son contenu quittent sont gardées, entières (`exposition/parcours/etape`) :
 * elles restent valables même si le parcours ou l'exposition d'origine est supprimé ensuite.
 *
 * L'écouteur lit les adresses en base, donc avant l'enregistrement en cours. En garder une qui n'est finalement pas
 * quittée est sans effet : l'adresse actuelle d'un élément l'emporte toujours.
 */
#[AsDoctrineListener(event: Events::onFlush)]
final class AnciennesAdresses
{
    public function __construct(private readonly AncienneAdresseRepository $adresses)
    {
    }

    public function onFlush(OnFlushEventArgs $args): void
    {
        $uow = $args->getObjectManager()->getUnitOfWork();
        $chemins = [];
        $ids = ['e' => [], 'p' => [], 'pi' => []];
        foreach ($uow->getScheduledEntityUpdates() as $entite) {
            $change = $uow->getEntityChangeSet($entite);
            if ($entite instanceof Exposition && isset($change['slug'])) {
                $ids['e'][] = $entite->getId()->toRfc4122();
            } elseif ($entite instanceof Parcours && isset($change['slug'])) {
                $ids['p'][] = $entite->getId()->toRfc4122();
            } elseif ($entite instanceof ParcoursInteractif && (isset($change['slug']) || isset($change['parcours']))) {
                $ids['pi'][] = $entite->getId()->toRfc4122();
            }
        }
        foreach ($uow->getScheduledEntityDeletions() as $entite) {
            if ($entite instanceof Exposition) {
                // Ses parcours peuvent vivre dans une autre exposition
                $ids['e'][] = $entite->getId()->toRfc4122();
            }
        }
        foreach ($ids as $alias => $liste) {
            foreach ($this->adresses->adressesEnBase($alias, $liste) as $ligne) {
                $chemins += self::chemins($ligne, $alias);
            }
        }
        foreach (self::parcoursRetires($uow) as $parcours => $expositions) {
            foreach ($this->adresses->adressesEnBase('p', [$parcours]) as $ligne) {
                if (\in_array($ligne['exposition'], $expositions, true)) {
                    $chemins += self::chemins($ligne, 'p');
                }
            }
        }
        foreach ($chemins as [$chemin, $type, $id]) {
            $this->adresses->garder($chemin, $type, $id);
        }
    }

    /**
     * Où mène une ancienne adresse, parmi ce que montre le portail ; null si elle est inconnue, portée aujourd'hui par un
     * autre élément, ou si le sien n'est pas montré (exposition terminée).
     *
     * @param list<array<string, mixed>> $expositions celles du catalogue ({@see Portail::catalogue()})
     *
     * @return array{exposition: string, parcours?: string, etape?: string}|null
     */
    public function cible(array $expositions, string $exposition, ?string $parcours = null, ?string $etape = null): ?array
    {
        if ($this->adresses->estActuelle($exposition, $parcours, $etape)) {
            return null;
        }
        $element = $this->adresses->element(implode('/', array_filter([$exposition, $parcours, $etape], static fn (?string $s) => null !== $s)));
        if (null === $element) {
            return null;
        }
        foreach ($this->expositionDemandeeDabord($expositions, $exposition) as $e) {
            if ('exposition' === $element['type']) {
                if ($e['id'] === $element['id']) {
                    return ['exposition' => $e['slug']];
                }
                continue;
            }
            foreach ($e['parcours'] as $p) {
                if ('parcours' === $element['type']) {
                    if ($p['id'] === $element['id']) {
                        return ['exposition' => $e['slug'], 'parcours' => $p['slug']];
                    }
                    continue;
                }
                foreach ($p['etapes'] as $pi) {
                    if ($pi['id'] === $element['id']) {
                        return ['exposition' => $e['slug'], 'parcours' => $p['slug'], 'etape' => $pi['slug']];
                    }
                }
            }
        }

        return null;
    }

    /**
     * Un parcours peut être dans plusieurs expositions : celle de l'ancienne adresse passe avant les autres.
     *
     * @param list<array<string, mixed>> $expositions
     *
     * @return list<array<string, mixed>>
     */
    private function expositionDemandeeDabord(array $expositions, string $slug): array
    {
        $actuelle = array_filter($expositions, static fn (array $e) => $e['slug'] === $slug);
        $id = $actuelle ? current($actuelle)['id'] : ($this->adresses->estActuelle($slug) ? null : $this->adresses->element($slug)['id'] ?? null);
        usort($expositions, static fn (array $a, array $b) => ($b['id'] === $id) <=> ($a['id'] === $id));

        return $expositions;
    }

    /**
     * Adresses d'une ligne à garder : celle de l'élément changé et celles de son contenu.
     *
     * @param array{exposition: string, parcours: ?string, etape: ?string, slugExposition: string, slugParcours: ?string, slugEtape: ?string} $ligne
     *
     * @return array<string, array{string, string, string}> chemin, type, identifiant
     */
    private static function chemins(array $ligne, string $depuis): array
    {
        $chemins = [];
        $chemin = '';
        $rang = array_search($depuis, ['e', 'p', 'pi'], true);
        foreach ([['exposition', $ligne['slugExposition']], ['parcours', $ligne['slugParcours']], ['etape', $ligne['slugEtape']]] as $i => [$type, $slug]) {
            $id = $ligne[$type];
            if (null === $id) {
                break;
            }
            $chemin .= (0 === $i ? '' : '/').$slug;
            if ($i >= $rang) {
                $chemins[$chemin.' '.$id] = [$chemin, $type, $id];
            }
        }

        return $chemins;
    }

    /** @return array<string, list<string>> expositions que quitte chaque parcours, par identifiants */
    private static function parcoursRetires(UnitOfWork $uow): array
    {
        $retires = [];
        foreach ([...$uow->getScheduledCollectionUpdates(), ...$uow->getScheduledCollectionDeletions()] as $collection) {
            $parcours = $collection->getOwner();
            if (!$parcours instanceof Parcours || 'expositions' !== $collection->getMapping()->fieldName) {
                continue;
            }
            $quittees = self::quittees($collection, $parcours);
            if ([] !== $quittees) {
                $id = $parcours->getId()->toRfc4122();
                $retires[$id] = [...$retires[$id] ?? [], ...$quittees];
            }
        }

        return $retires;
    }

    /**
     * @param PersistentCollection<int, Exposition> $collection
     *
     * @return list<string>
     */
    private static function quittees(PersistentCollection $collection, Parcours $parcours): array
    {
        return array_values(array_map(
            static fn (Exposition $e) => $e->getId()->toRfc4122(),
            array_filter($collection->getSnapshot(), static fn (Exposition $e) => !$parcours->getExpositions()->contains($e)),
        ));
    }
}
