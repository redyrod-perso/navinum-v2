<?php

namespace App\Partie;

use App\Service\ConfigSchema;

/**
 * Règles d'un jeu « à questions » (#149, le quiz) : la liste des questions est dans la configuration, et chaque question
 * porte un champ secret (ex. `correcte`, comparateur `egalite`) que seul le serveur connaît.
 *
 * État ajouté à la partie : `questions = { cle, champ, limite }` (`cle` : pointeur vers la liste des questions, `champ` :
 * nom du champ secret de chaque question, `limite` : nombre de questions jouées, les premières de la liste) et, par
 * joueur, `repondues` (rangs des questions déjà répondues). Chaque question ne compte qu'une fois par joueur ; une bonne
 * réponse vaut +1 au score (tenu par le serveur, plus de score déclaré par le navigateur).
 */
final class Questions
{
    /**
     * Liste de questions vérifiable désignée par `$cle` : la liste (non secrète) et le nom de son champ secret à
     * comparateur connu ; null sinon.
     *
     * @return array{liste: list<mixed>, champ: string}|null
     */
    public static function liste(array $schema, array $config, string $cle): ?array
    {
        $noeud = ConfigSchema::noeud($schema, $config, $cle);
        if (null === $noeud || ConfigSchema::estSecret($noeud['schema']) || !\is_array($noeud['valeur']) || !array_is_list($noeud['valeur']) || [] === $noeud['valeur']) {
            return null;
        }
        foreach ($noeud['schema']['items']['properties'] ?? [] as $champ => $sous) {
            if (\is_string($champ) && \is_array($sous) && ConfigSchema::estSecret($sous) && null !== Verification::comparateur($sous)) {
                return ['liste' => $noeud['valeur'], 'champ' => $champ];
            }
        }

        return null;
    }

    public static function demarrer(array $session, string $cle, string $champ, int $limite): array
    {
        $session['questions'] = ['cle' => $cle, 'champ' => $champ, 'limite' => max(1, $limite)];
        foreach ($session['players'] as $i => $joueur) {
            $session['players'][$i] = ['score' => 0, 'repondues' => []] + $joueur;
            $session['players'][$i]['score'] = 0;
            $session['players'][$i]['repondues'] = [];
        }

        return $session;
    }

    /** La question `$question` fait-elle partie de la partie ? */
    public static function jouable(array $session, mixed $question): bool
    {
        return \is_int($question) && $question >= 0 && $question < (int) ($session['questions']['limite'] ?? 0);
    }

    /**
     * Réponse d'un joueur à une question. Déjà répondue : rien ne change (`deja`).
     *
     * @return array{0: array, 1: bool} [partie, deja]
     */
    public static function repondre(array $session, int $joueur, int $question, bool $juste): array
    {
        $repondues = $session['players'][$joueur]['repondues'] ?? [];
        if (\in_array($question, $repondues, true)) {
            return [$session, true];
        }
        $repondues[] = $question;
        $session['players'][$joueur]['repondues'] = $repondues;
        if ($juste) {
            $session['players'][$joueur]['score'] = (int) ($session['players'][$joueur]['score'] ?? 0) + 1;
        }

        return [$session, false];
    }
}
