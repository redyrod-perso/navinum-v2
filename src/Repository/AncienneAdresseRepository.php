<?php

namespace App\Repository;

use App\Entity\AncienneAdresse;
use App\Entity\Exposition;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/**
 * Lecture et écriture directes en base (#773) : l'écriture a lieu pendant un enregistrement de Doctrine, et aucune
 * `AncienneAdresse` ne reste en mémoire quand son élément est supprimé.
 *
 * @extends ServiceEntityRepository<AncienneAdresse>
 */
class AncienneAdresseRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, AncienneAdresse::class);
    }

    /**
     * Adresses telles qu'elles sont en base, des expositions données jusqu'à leurs étapes, ou celles qui passent par les
     * parcours ou les étapes donnés. `parcours` et `etape` sont null quand il n'y en a pas.
     *
     * @param 'e'|'p'|'pi' $alias élément filtré : exposition, parcours ou étape
     * @param list<string> $ids
     *
     * @return list<array{exposition: string, parcours: ?string, etape: ?string, slugExposition: string, slugParcours: ?string, slugEtape: ?string}>
     */
    public function adressesEnBase(string $alias, array $ids): array
    {
        if ([] === $ids) {
            return [];
        }
        $lignes = $this->getEntityManager()->createQueryBuilder()->from(Exposition::class, 'e')
            ->select('e.id AS exposition', 'p.id AS parcours', 'pi.id AS etape', 'e.slug AS slugExposition', 'p.slug AS slugParcours', 'pi.slug AS slugEtape')
            ->leftJoin('e.parcours', 'p')->leftJoin('p.parcoursInteractifs', 'pi')
            ->where($alias.'.id IN (:ids)')->setParameter('ids', $ids)
            ->getQuery()->getScalarResult();

        return array_map(static fn (array $l): array => array_map(static fn ($v) => null === $v ? null : (string) $v, $l), $lignes);
    }

    /** @param 'exposition'|'parcours'|'etape' $type */
    public function garder(string $chemin, string $type, string $id): void
    {
        $bdd = $this->getEntityManager()->getConnection();
        // Déjà quittée par le même élément : elle redevient la plus récente
        $bdd->delete('ancienne_adresse', ['chemin' => $chemin, $type.'_id' => $id]);
        $bdd->insert('ancienne_adresse', ['id' => Uuid::v7()->toRfc4122(), 'chemin' => $chemin, $type.'_id' => $id]);
    }

    /**
     * Dernier élément à avoir quitté cette adresse.
     *
     * @return array{type: 'exposition'|'parcours'|'etape', id: string}|null
     */
    public function element(string $chemin): ?array
    {
        $ligne = $this->getEntityManager()->getConnection()->fetchAssociative(
            'SELECT exposition_id AS exposition, parcours_id AS parcours, etape_id AS etape FROM ancienne_adresse WHERE chemin = ? ORDER BY id DESC LIMIT 1',
            [$chemin],
        );
        foreach ($ligne ?: [] as $type => $id) {
            if (null !== $id) {
                return ['type' => $type, 'id' => (string) $id];
            }
        }

        return null;
    }

    /**
     * Étapes qui ont quitté cette adresse d'un parcours, quelle que soit l'exposition ; la dernière partie d'abord.
     *
     * @return list<string> identifiants
     */
    public function etapesParties(string $parcours, string $etape): array
    {
        return array_values(array_unique($this->getEntityManager()->getConnection()->fetchFirstColumn(
            'SELECT etape_id FROM ancienne_adresse WHERE etape_id IS NOT NULL AND chemin LIKE ? ORDER BY id DESC',
            ['%/'.addcslashes($parcours.'/'.$etape, '%_\\')],
        )));
    }

    /** Vrai si un élément porte cette adresse aujourd'hui, montré ou non par le portail (exposition terminée). */
    public function estActuelle(string $exposition, ?string $parcours = null, ?string $etape = null): bool
    {
        $requete = $this->getEntityManager()->createQueryBuilder()->from(Exposition::class, 'e')
            ->select('COUNT(e.id)')->where('e.slug = :exposition')->setParameter('exposition', $exposition);
        if (null !== $parcours) {
            $requete->join('e.parcours', 'p')->andWhere('p.slug = :parcours')->setParameter('parcours', $parcours);
        }
        if (null !== $etape) {
            $requete->join('p.parcoursInteractifs', 'pi')->andWhere('pi.slug = :etape')->setParameter('etape', $etape);
        }

        return (int) $requete->getQuery()->getSingleScalarResult() > 0;
    }
}
