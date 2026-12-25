<?php

namespace App\Gamification;

use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;
use Symfony\Component\ExpressionLanguage\Parser;
use Symfony\Component\ExpressionLanguage\SyntaxError;

/**
 * Évalue les règles de gamification d'un interactif pour un événement donné.
 *
 * Logique pure (aucun accès base) : renvoie ce qui doit être attribué ; GamificationService
 * se charge de l'enregistrer. Une règle qui ne s'applique pas (événement différent, condition
 * fausse, variable absente, expression en erreur) est simplement ignorée : elle ne bloque jamais
 * l'interactif.
 */
final class GamificationEngine
{
    public const TYPOLOGIE_PAR_DEFAUT = 'Général';
    public const POINTS_MAX = 100000;

    private readonly SafeExpressionLanguage $language;

    public function __construct(private readonly LoggerInterface $logger = new NullLogger())
    {
        $this->language = new SafeExpressionLanguage();
    }

    /**
     * @param array|null $rules   règles de l'interactif (format RulesSchema)
     * @param string     $type    type d'événement (ex. jeu.termine)
     * @param array      $payload données de l'événement
     *
     * @return array{xp: list<array{typologie: string, points: int}>, medailles: list<string>}
     */
    public function evaluate(?array $rules, string $type, array $payload): array
    {
        $result = ['xp' => [], 'medailles' => []];
        if (null === $rules) {
            return $result;
        }
        $variables = $this->variables($type, $payload);

        foreach ($rules['xp'] ?? [] as $rule) {
            if (!\is_array($rule) || !$this->applies($rule, $type, $variables)) {
                continue;
            }
            $points = $this->points($rule['points'] ?? null, $variables);
            if ($points > 0) {
                $typologie = trim((string) ($rule['typologie'] ?? '')) ?: self::TYPOLOGIE_PAR_DEFAUT;
                $result['xp'][] = ['typologie' => $typologie, 'points' => $points];
            }
        }

        foreach ($rules['medailles'] ?? [] as $rule) {
            $libelle = \is_array($rule) ? trim((string) ($rule['medaille'] ?? '')) : '';
            if ('' !== $libelle && $this->applies($rule, $type, $variables) && !\in_array($libelle, $result['medailles'], true)) {
                $result['medailles'][] = $libelle;
            }
        }

        return $result;
    }

    /**
     * Médailles que ces règles peuvent donner (#641), quoi que fasse le joueur : celles d'`attribuables`, et celles d'une
     * règle dont la condition ne lit que des valeurs connues. Un événement de `scoreSession` a les valeurs contrôlées par le
     * serveur ({@see SessionScoreVerifier}) ; un autre n'a que `evenement`, et `difficulte` si le jeu déclare des niveaux
     * (#477, #571) : une condition qui lit autre chose y est toujours fausse.
     *
     * @param bool $niveaux le jeu déclare des niveaux de difficulté
     *
     * @return list<string> libellés, chacun une fois
     */
    public function medaillesPossibles(?array $rules, bool $niveaux): array
    {
        $possibles = array_filter((array) ($rules['attribuables'] ?? []), 'is_string');
        $controles = array_filter((array) ($rules['scoreSession'] ?? []), 'is_string');
        foreach ((array) ($rules['medailles'] ?? []) as $rule) {
            if (!\is_array($rule)) {
                continue;
            }
            $evenement = (string) ($rule['evenement'] ?? '');
            $controle = array_any($controles, static fn (string $motif): bool => self::seCroisent($motif, $evenement));
            $connues = $controle ? null : ['evenement', ...($niveaux ? ['difficulte'] : [])];
            if ('' !== trim($evenement) && $this->evaluable((string) ($rule['si'] ?? ''), $connues)) {
                $possibles[] = trim((string) ($rule['medaille'] ?? ''));
            }
        }

        return array_values(array_unique(array_filter($possibles, static fn (string $libelle): bool => '' !== $libelle)));
    }

    /** Un même événement peut-il correspondre aux deux motifs ? `jeu.*` et `jeu.termine`, `jeu.*` et `jeu.fin.*`. */
    private static function seCroisent(string $a, string $b): bool
    {
        return self::matches($a, rtrim(trim($b), '*')) || self::matches($b, rtrim(trim($a), '*'));
    }

    /**
     * La condition peut-elle être évaluée avec ces variables ? Vide : oui. Trop longue ou invalide : jamais.
     *
     * @param list<string>|null $variables null : variables non vérifiées
     */
    private function evaluable(string $condition, ?array $variables): bool
    {
        if ('' === trim($condition)) {
            return true;
        }
        if (mb_strlen($condition) > SafeExpressionLanguage::MAX_LENGTH) {
            return false;
        }
        try {
            $this->language->lint($condition, $variables ?? [], null === $variables ? Parser::IGNORE_UNKNOWN_VARIABLES : 0);

            return true;
        } catch (SyntaxError) {
            return false;
        }
    }

    /** `jeu.termine` correspond à `jeu.termine` et à `jeu.*`. */
    public static function matches(string $pattern, string $type): bool
    {
        $pattern = trim($pattern);
        if (str_ends_with($pattern, '*')) {
            return str_starts_with($type, substr($pattern, 0, -1));
        }

        return $pattern === $type;
    }

    private function applies(array $rule, string $type, array $variables): bool
    {
        if (!self::matches((string) ($rule['evenement'] ?? ''), $type)) {
            return false;
        }
        $condition = $rule['si'] ?? null;
        if (null === $condition || '' === trim((string) $condition)) {
            return true;
        }

        return (bool) $this->expression((string) $condition, $variables);
    }

    private function points(mixed $points, array $variables): int
    {
        if (\is_int($points) || \is_float($points)) {
            $value = $points;
        } elseif (\is_string($points) && is_numeric(trim($points))) {
            $value = (float) $points;
        } else {
            $value = $this->expression((string) $points, $variables);
        }
        if (!\is_int($value) && !\is_float($value)) {
            return 0;
        }

        return (int) max(0, min(self::POINTS_MAX, round($value)));
    }

    /** Évalue une expression ; null si elle est trop longue, invalide ou utilise une variable absente. */
    private function expression(string $expression, array $variables): mixed
    {
        if (mb_strlen($expression) > SafeExpressionLanguage::MAX_LENGTH) {
            return null;
        }
        try {
            return $this->language->evaluate($expression, $variables);
        } catch (\Throwable $e) {
            $this->logger->info('Règle de gamification ignorée', ['expression' => $expression, 'erreur' => $e->getMessage()]);

            return null;
        }
    }

    /** Variables disponibles : `evenement` et les données de premier niveau de l'événement (scalaires et tableaux). */
    private function variables(string $type, array $payload): array
    {
        $variables = ['evenement' => $type];
        foreach ($payload as $name => $value) {
            if (\is_string($name) && preg_match('/^[a-zA-Z_][a-zA-Z0-9_]*$/', $name) && (null === $value || \is_scalar($value) || \is_array($value))) {
                $variables[$name] = $value;
            }
        }

        return $variables;
    }
}
