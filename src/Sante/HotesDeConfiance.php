<?php

namespace App\Sante;

use Symfony\Component\DependencyInjection\EnvVarProcessorInterface;

/**
 * Hôtes acceptés par l'application (`framework.trusted_hosts: '%env(hotes:TRUSTED_HOSTS)%'`, #474).
 *
 * `TRUSTED_HOSTS` est une liste de **noms d'hôte simples** séparés par des virgules (`localhost,127.0.0.1,app`) : pas
 * d'expression régulière à écrire, donc pas d'ancrage à oublier. Les hôtes de `NAVINUM_URL`, `INTERACTIFS_URL` et `DEFAULT_URI`
 * s'ajoutent d'eux-mêmes : un serveur n'a rien à déclarer pour son propre domaine. Une entrée qui commence par `^` est
 * gardée telle quelle comme expression régulière (ancienne forme).
 *
 * Une requête dont l'hôte n'est pas dans la liste reçoit une erreur 400 (`Request::getHost()`), et rien ne se
 * construit sur un hôte inconnu (adresses absolues, retours OAuth).
 */
final class HotesDeConfiance implements EnvVarProcessorInterface
{
    /** Hôtes repris d'office depuis ces adresses. */
    private const ADRESSES = ['NAVINUM_URL', 'INTERACTIFS_URL', 'DEFAULT_URI'];

    /** Motifs séparés par des virgules : la forme que `Kernel::boot()` découpe pour `Request::setTrustedHosts()`. */
    public function getEnv(string $prefix, string $name, \Closure $getEnv): string
    {
        $hotes = [];
        foreach (explode(',', (string) $getEnv($name)) as $entree) {
            $entree = trim($entree);
            if ('' !== $entree) {
                $hotes[] = $entree;
            }
        }
        foreach (self::ADRESSES as $variable) {
            try {
                $hote = parse_url((string) $getEnv($variable), \PHP_URL_HOST);
            } catch (\Throwable) {
                continue; // variable absente : rien à ajouter
            }
            if (\is_string($hote) && '' !== $hote) {
                $hotes[] = $hote;
            }
        }

        return implode(',', self::motifs($hotes));
    }

    /**
     * Motifs pour `Request::setTrustedHosts()` : un seul motif ancré pour les noms simples, et les anciennes
     * expressions (`^…`) telles quelles.
     *
     * @param list<string> $hotes
     *
     * @return list<string>
     */
    public static function motifs(array $hotes): array
    {
        $noms = [];
        $expressions = [];
        foreach ($hotes as $hote) {
            if (str_starts_with($hote, '^')) {
                $expressions[] = $hote;
            } else {
                $noms[strtolower($hote)] = preg_quote(strtolower($hote), '{');
            }
        }

        return [...([] === $noms ? [] : ['^(?:'.implode('|', $noms).')$']), ...array_values(array_unique($expressions))];
    }

    public static function getProvidedTypes(): array
    {
        return ['hotes' => 'string'];
    }
}
