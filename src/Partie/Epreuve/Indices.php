<?php

namespace App\Partie\Epreuve;

use App\Service\ConfigSchema;

/**
 * Indices de l'épreuve (`Regles`) : compte des indices de chaque joueur (`compterIndice()`) et indices progressifs en
 * texte (#259, règle `indices`). Chaque élément peut porter une liste de textes (champ `indices`
 * par défaut ; `"indices": "aide"` ou `{ champ, equipe }` pour un autre champ), **secrète** : tout le secret, ou un
 * champ déclaré `x-navinum.secret` dans les éléments d'une liste publique (sinon ignorée). Révélés un par un à la
 * demande (`indiceTexte()`), jamais avant ; `equipe: true` dans une épreuve partagée : la progression est commune et
 * les textes révélés sont publiés au groupe (`epreuve.indices`).
 */
final class Indices
{
    /**
     * Indices texte des éléments (#259) : `{ equipe, textes: rang → textes }`, ou null si aucun élément n'en a. Les
     * textes viennent d'un champ secret (tout le secret, ou champ `x-navinum.secret` des éléments d'une liste publique) ;
     * ils sont relus dans la configuration à chaque demande, jamais gardés dans l'état de la partie avant d'être révélés.
     *
     * @param list<array{element: mixed}> $elements
     * @param array|null                  $schemaElement schéma des éléments d'une liste publique ; null : le secret
     *                                                   est la liste elle-même
     *
     * @return array{equipe: bool, textes: array<int, list<string>>}|null
     */
    public static function indicesTexte(array $elements, ?array $schemaElement, mixed $option): ?array
    {
        $champ = \is_string($option) && '' !== $option ? $option : (\is_array($option) && \is_string($option['champ'] ?? null) && '' !== $option['champ'] ? $option['champ'] : 'indices');
        if (null !== $schemaElement && !ConfigSchema::estSecret(\is_array($schemaElement['properties'][$champ] ?? null) ? $schemaElement['properties'][$champ] : [])) {
            return null; // liste publique : un champ d'indices non secret serait déjà visible de tous
        }
        $textes = [];
        foreach ($elements as $i => $e) {
            $liste = \is_array($e['element']) ? ($e['element'][$champ] ?? null) : null;
            if (\is_array($liste)) {
                $liste = array_values(array_filter($liste, static fn (mixed $t): bool => \is_string($t) && '' !== trim($t)));
                if ([] !== $liste) {
                    $textes[$i] = $liste;
                }
            }
        }

        return [] === $textes ? null : ['equipe' => \is_array($option) && true === ($option['equipe'] ?? false), 'textes' => $textes];
    }

    /**
     * Indice texte suivant de l'élément `$index` pour ce joueur (#259), compté dans ses `indices`. Progression commune
     * (`epreuve.indices`, publiée) si `$equipe` et l'épreuve est partagée, sinon propre au joueur (`indicesVus`).
     * Chaque indice publié porte `reste` (indices encore disponibles après lui) : toute l'équipe sait quand il n'y en a
     * plus, sans connaître les textes à venir.
     * Null : plus d'indice pour cet élément.
     *
     * @param list<string> $textes
     *
     * @return array{session: array, indice: array{texte: string, rang: int, reste: int, index: int}}|null
     */
    public static function indiceTexte(array $session, int $joueur, int $index, array $textes, bool $equipe, int $maintenant): ?array
    {
        $commun = $equipe && (bool) $session['epreuve']['partage'];
        $cle = (string) $index;
        if ($commun) {
            $reveles = (array) ($session['epreuve']['indices'] ?? []);
            $vus = \count((array) ($reveles[$cle] ?? []));
        } else {
            $parJoueur = (array) ($session['players'][$joueur]['indicesVus'] ?? []);
            $vus = (int) ($parJoueur[$cle] ?? 0);
        }
        if ($vus >= \count($textes)) {
            return null;
        }
        $texte = $textes[$vus];
        if ($commun) {
            $reveles[$cle] = [...(array) ($reveles[$cle] ?? []), ['texte' => $texte, 'joueur' => (string) $session['players'][$joueur]['name'], 'a' => $maintenant, 'reste' => \count($textes) - $vus - 1]];
            $session['epreuve']['indices'] = (object) $reveles;
        } else {
            $parJoueur[$cle] = $vus + 1;
            $session['players'][$joueur]['indicesVus'] = (object) $parJoueur;
        }

        return [
            'session' => self::compterIndice($session, $joueur),
            'indice' => ['texte' => $texte, 'rang' => $vus + 1, 'reste' => \count($textes) - $vus - 1, 'index' => $index],
        ];
    }

    public static function compterIndice(array $session, int $joueur): array
    {
        ++$session['players'][$joueur]['indices'];

        return $session;
    }
}
