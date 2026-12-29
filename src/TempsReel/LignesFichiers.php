<?php

namespace App\TempsReel;

/**
 * Lignes de fichiers de logs, lues au fil de l'eau (jamais un fichier entier en mémoire) et relisibles : chaque parcours
 * rouvre les fichiers (#768, la chronologie d'une partie lit le journal deux fois). « - » désigne l'entrée standard, qui
 * ne se lit qu'une fois ; un fichier illisible est passé.
 *
 * @implements \IteratorAggregate<int, string>
 */
final readonly class LignesFichiers implements \IteratorAggregate
{
    /** @param list<string> $fichiers */
    public function __construct(private array $fichiers)
    {
    }

    /** @return \Generator<int, string> */
    public function getIterator(): \Generator
    {
        foreach ($this->fichiers as $fichier) {
            $flux = '-' === $fichier ? fopen('php://stdin', 'r') : (is_readable($fichier) ? fopen($fichier, 'r') : false);
            if (false === $flux) {
                continue;
            }
            try {
                while (false !== ($ligne = fgets($flux))) {
                    yield $ligne;
                }
            } finally {
                fclose($flux);
            }
        }
    }
}
