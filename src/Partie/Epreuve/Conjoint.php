<?php

namespace App\Partie\Epreuve;

use App\Partie\Retour;

/**
 * Éléments conjoints (#258), règle `conjoint = { joueurs, fenetre, delai?, champ? }` de l'épreuve (`Regles`) : un
 * élément n'est trouvé que quand `joueurs` joueurs **distincts** ont envoyé la bonne réponse dans une fenêtre de
 * `fenetre` ms (horloge du serveur). Les activations en attente sont gardées dans l'état de la partie (en base :
 * jamais en mémoire du serveur), avec l'identifiant du joueur et non son rang, qui change quand un autre s'en va (#628) ;
 * celles d'un joueur parti ne comptent plus. Avec `champ`, seuls les éléments dont ce champ vaut `true` (ou un entier ≥ 2, qui
 * remplace `joueurs`) sont conjoints. Groupe plus petit que `joueurs` (dont le solo) : un même joueur peut compter
 * plusieurs fois, ses activations séparées d'au moins `delai` ms (défaut : la moitié de la fenêtre, 1 s au plus).
 * Réglages invalides : option ignorée.
 */
final class Conjoint
{
    /**
     * Règles des éléments conjoints (#258) : `{ fenetre, delai, joueurs: rang → joueurs requis }`, ou null si l'option
     * est absente ou invalide.
     *
     * @param list<array{element: mixed}> $elements
     *
     * @return array{fenetre: int, delai: int, joueurs: array<int, int>}|null
     */
    public static function reglesConjoint(array $elements, mixed $option): ?array
    {
        if (!\is_array($option)) {
            return null;
        }
        $requis = $option['joueurs'] ?? null;
        $fenetre = $option['fenetre'] ?? null;
        if (!\is_int($requis) || $requis < 2 || !\is_int($fenetre) || $fenetre <= 0) {
            return null;
        }
        $delai = \is_int($option['delai'] ?? null) && $option['delai'] >= 0 ? min($option['delai'], $fenetre) : min(1000, intdiv($fenetre, 2));
        $champ = \is_string($option['champ'] ?? null) && '' !== $option['champ'] ? $option['champ'] : null;
        $joueurs = [];
        foreach ($elements as $i => $e) {
            $marque = null === $champ ? true : (\is_array($e['element']) ? ($e['element'][$champ] ?? null) : null);
            if (true === $marque) {
                $joueurs[$i] = $requis;
            } elseif (\is_int($marque) && $marque >= 2) {
                $joueurs[$i] = $marque;
            }
        }

        return [] === $joueurs ? null : ['fenetre' => $fenetre, 'delai' => $delai, 'joueurs' => $joueurs];
    }

    /**
     * Garde les joueurs qui ont activé un élément conjoint (#258) dans sa résolution (`participants`, noms sans
     * doublon) : les activations en attente sont effacées quand l'élément est trouvé, l'indice de coopération (#283)
     * en a besoin ensuite. Élément non résolu pour le groupe : rien ne change.
     *
     * @param list<string> $noms
     */
    public static function noterParticipants(array $session, int $index, array $noms): array
    {
        $resolus = (array) ($session['epreuve']['resolus'] ?? []);
        if (!isset($resolus[(string) $index])) {
            return $session;
        }
        $resolution = (array) $resolus[(string) $index];
        $resolution['participants'] = array_values(array_unique(array_filter($noms, 'is_string')));
        $resolus[(string) $index] = $resolution;
        $session['epreuve']['resolus'] = $resolus;

        return $session;
    }

    /** Nombre de joueurs requis pour l'élément `$index` s'il est conjoint, sinon null. */
    public static function requisConjoint(array $session, int $index): ?int
    {
        $requis = ((array) ($session['epreuve']['conjoint']['joueurs'] ?? []))[(string) $index] ?? null;

        return \is_int($requis) ? $requis : null;
    }

    /**
     * Activations encore valables d'un élément : dans la fenêtre, et d'un joueur présent (#628 : ni sorti du groupe, ni page
     * fermée). `$maintenant` null : sans regarder la fenêtre.
     *
     * @return list<array{joueur: string, a: int}>
     */
    private static function valables(array $session, int $index, ?int $maintenant = null): array
    {
        $presents = array_map(static fn (int $rang): string => (string) ($session['players'][$rang]['visiteur'] ?? ''), Retour::presents($session));
        $liste = ((array) ($session['epreuve']['attentes'] ?? []))[(string) $index] ?? [];

        return array_values(array_filter((array) $liste, static fn (mixed $a): bool => \is_array($a)
            && \in_array($a['joueur'], $presents, true)
            && (null === $maintenant || $maintenant - (int) $a['a'] <= (int) $session['epreuve']['conjoint']['fenetre'])));
    }

    /**
     * Activations en attente telles que les voient les joueurs : le rang du joueur dans la partie publiée, jamais son
     * identifiant.
     */
    public static function attentesPubliques(array $session): \stdClass
    {
        $rangs = array_flip(array_map(static fn (array $j): string => (string) ($j['visiteur'] ?? ''), $session['players'] ?? []));
        $publiques = [];
        foreach (array_keys((array) $session['epreuve']['attentes']) as $index) {
            $liste = array_map(static fn (array $a): array => ['joueur' => $rangs[$a['joueur']], 'a' => $a['a']], self::valables($session, (int) $index));
            if ([] !== $liste) {
                $publiques[$index] = $liste;
            }
        }

        return (object) $publiques;
    }

    /**
     * Activation d'un élément conjoint par un joueur qui a donné la bonne réponse (#258). Les activations sorties de la
     * fenêtre et celles des joueurs partis sont oubliées ; celle du joueur compte s'il n'en a pas déjà une dans la fenêtre, ou, quand le groupe est
     * plus petit que le nombre requis, si la sienne la plus récente date d'au moins `delai` ms. `complet` : assez
     * d'activations, l'élément peut être trouvé (`Verdict::jouer()`), ses activations sont effacées.
     *
     * @return array{session: array, complet: bool, attente: array{index: int, joueur: string, prets: int, requis: int, joueurs: list<string>, compte: bool, expire: ?int}}
     */
    public static function activer(array $session, int $joueur, int $index, int $maintenant): array
    {
        $requis = self::requisConjoint($session, $index) ?? 1;
        $fenetre = (int) $session['epreuve']['conjoint']['fenetre'];
        $delai = (int) $session['epreuve']['conjoint']['delai'];
        $visiteur = (string) $session['players'][$joueur]['visiteur'];
        $attentes = (array) ($session['epreuve']['attentes'] ?? []);
        $liste = self::valables($session, $index, $maintenant);
        $miennes = array_filter($liste, static fn (array $a): bool => $a['joueur'] === $visiteur);
        $petitGroupe = \count(Retour::presents($session)) < $requis; // un joueur parti qui peut revenir (#276) n'est pas là
        $compte = [] === $miennes || ($petitGroupe && $maintenant - max(array_column($miennes, 'a')) >= $delai);
        if ($compte) {
            $liste[] = ['joueur' => $visiteur, 'a' => $maintenant];
        }
        $complet = \count($liste) >= $requis;
        if ($complet || [] === $liste) {
            unset($attentes[(string) $index]);
        } else {
            $attentes[(string) $index] = $liste;
        }
        $session['epreuve']['attentes'] = (object) $attentes;
        $libelles = array_column($session['players'], 'name', 'visiteur');
        $noms = array_values(array_unique(array_map(static fn (array $a): string => (string) ($libelles[$a['joueur']] ?? ''), $liste)));

        return ['session' => $session, 'complet' => $complet, 'attente' => [
            'index' => $index,
            'joueur' => (string) ($session['players'][$joueur]['name'] ?? ''),
            'prets' => \count($liste),
            'requis' => $requis,
            'joueurs' => $noms,
            'compte' => $compte,
            'expire' => $complet || [] === $liste ? null : (int) min(array_column($liste, 'a')) + $fenetre,
        ]];
    }
}
