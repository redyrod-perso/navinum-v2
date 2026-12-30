<?php

namespace App\State\Extension;

use ApiPlatform\Doctrine\Orm\Extension\QueryCollectionExtensionInterface;
use ApiPlatform\Doctrine\Orm\Extension\QueryItemExtensionInterface;
use ApiPlatform\Doctrine\Orm\Util\QueryNameGeneratorInterface;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\Operation;
use App\Entity\Exposition;
use App\Repository\ExpositionRepository;
use Doctrine\ORM\QueryBuilder;

/** `GET /api/expositions` est public : une exposition sans jeu (#775) ou en préparation (#818) n'y est pas, comme dans le portail. */
final class ExpositionsMontrees implements QueryCollectionExtensionInterface, QueryItemExtensionInterface
{
    public function applyToCollection(QueryBuilder $queryBuilder, QueryNameGeneratorInterface $queryNameGenerator, string $resourceClass, ?Operation $operation = null, array $context = []): void
    {
        self::filtrer($queryBuilder, $resourceClass);
    }

    public function applyToItem(QueryBuilder $queryBuilder, QueryNameGeneratorInterface $queryNameGenerator, string $resourceClass, array $identifiers, ?Operation $operation = null, array $context = []): void
    {
        // Lecture seulement : une écriture garde ses propres refus
        if ($operation instanceof Get) {
            self::filtrer($queryBuilder, $resourceClass);
        }
    }

    private static function filtrer(QueryBuilder $requete, string $classe): void
    {
        if (Exposition::class === $classe) {
            $requete->andWhere(ExpositionRepository::montree($requete->getRootAliases()[0]));
        }
    }
}
