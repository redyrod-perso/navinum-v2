<?php

namespace App\Service;

/**
 * Cause d'un JSON invalide, en français, avec sa position (#225) : `json_decode()` ne dit que « Syntax error ». Un
 * petit analyseur syntaxique (RFC 8259) parcourt le texte et s'arrête à la première erreur : ligne, colonne et ce qui
 * était attendu. Il ne construit rien (la lecture reste celle de `json_decode()`).
 */
final class JsonLisible
{
    private const PROFONDEUR_MAX = 512;

    private string $texte;
    private int $i = 0;
    private int $n;

    private function __construct(string $texte)
    {
        $this->texte = $texte;
        $this->n = \strlen($texte);
    }

    /** Message d'erreur si `$json` n'est pas un JSON valide, sinon null. */
    public static function erreur(string $json): ?string
    {
        if ('' === trim($json)) {
            return 'Le JSON est vide.';
        }
        json_decode($json);
        if (\JSON_ERROR_NONE === json_last_error()) {
            return null;
        }
        if (\JSON_ERROR_UTF8 === json_last_error()) {
            return 'Le JSON contient des caractères mal encodés (UTF-8 attendu).';
        }
        $lecteur = new self($json);
        try {
            $lecteur->valeur(0);
            $lecteur->blancs();
            if ($lecteur->i < $lecteur->n) {
                $lecteur->echec('rien d\'autre après la fin du JSON (une accolade de trop ?)');
            }
        } catch (\UnexpectedValueException $e) {
            return $e->getMessage();
        }

        return 'Le JSON n\'est pas valide : '.json_last_error_msg().'.'; // cas non repéré par l'analyseur (ex. profondeur)
    }

    private function valeur(int $profondeur): void
    {
        if ($profondeur > self::PROFONDEUR_MAX) {
            $this->echec('trop d\'imbrications');
        }
        $this->blancs();
        $c = $this->texte[$this->i] ?? '';
        match (true) {
            '{' === $c => $this->objet($profondeur),
            '[' === $c => $this->liste($profondeur),
            '"' === $c => $this->chaine(),
            '-' === $c || ctype_digit($c) => $this->nombre(),
            default => $this->mot(),
        };
    }

    private function objet(int $profondeur): void
    {
        ++$this->i;
        $this->blancs();
        if ('}' === ($this->texte[$this->i] ?? '')) {
            ++$this->i;

            return;
        }
        while (true) {
            $this->blancs();
            if ('"' !== ($this->texte[$this->i] ?? '')) {
                $this->echec('nom de champ entre guillemets doubles attendu'.match (true) {
                    '}' === ($this->texte[$this->i] ?? '') => ' (virgule de trop avant « } » ?)',
                    ctype_digit($this->texte[$this->i] ?? '') => ' (virgule décimale au lieu du point ?)',
                    default => '',
                });
            }
            $this->chaine();
            $this->blancs();
            $this->attendre(':', '« : » attendu après le nom du champ');
            $this->valeur($profondeur + 1);
            $this->blancs();
            $c = $this->texte[$this->i] ?? '';
            if ('}' === $c) {
                ++$this->i;

                return;
            }
            $this->attendre(',', 'virgule ou « } » attendue');
        }
    }

    private function liste(int $profondeur): void
    {
        ++$this->i;
        $this->blancs();
        if (']' === ($this->texte[$this->i] ?? '')) {
            ++$this->i;

            return;
        }
        while (true) {
            $this->blancs();
            if (']' === ($this->texte[$this->i] ?? '')) {
                $this->echec('valeur attendue (virgule de trop avant « ] » ?)');
            }
            $this->valeur($profondeur + 1);
            $this->blancs();
            if (']' === ($this->texte[$this->i] ?? '')) {
                ++$this->i;

                return;
            }
            $this->attendre(',', 'virgule ou « ] » attendue');
        }
    }

    private function chaine(): void
    {
        $debut = $this->i;
        ++$this->i;
        while ($this->i < $this->n) {
            $c = $this->texte[$this->i];
            if ('"' === $c) {
                ++$this->i;

                return;
            }
            if ('\\' === $c) {
                $suivant = $this->texte[$this->i + 1] ?? '';
                if ('u' === $suivant) {
                    if (!ctype_xdigit(substr($this->texte, $this->i + 2, 4)) || \strlen(substr($this->texte, $this->i + 2, 4)) < 4) {
                        $this->echec('séquence « \\u » suivie de 4 chiffres hexadécimaux attendue');
                    }
                    $this->i += 6;
                    continue;
                }
                if (!str_contains('"\\/bfnrt', $suivant) || '' === $suivant) {
                    $this->echec('échappement inconnu « \\'.$suivant.' »');
                }
                $this->i += 2;
                continue;
            }
            if (\ord($c) < 0x20) {
                $this->echec('retour à la ligne ou caractère de contrôle dans un texte (écrire \\n)');
            }
            ++$this->i;
        }
        $this->i = $debut;
        $this->echec('texte non fermé (guillemet double manquant)');
    }

    private function nombre(): void
    {
        if (!preg_match('/\G-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/', $this->texte, $m, 0, $this->i)) {
            $this->echec('nombre mal écrit');
        }
        $this->i += \strlen($m[0]);
        if (preg_match('/\G[0-9.]/', $this->texte, $x, 0, $this->i)) {
            $this->echec('nombre mal écrit (zéro en tête, ou virgule décimale au lieu du point ?)');
        }
    }

    private function mot(): void
    {
        foreach (['true', 'false', 'null'] as $mot) {
            if (substr($this->texte, $this->i, \strlen($mot)) === $mot) {
                $this->i += \strlen($mot);

                return;
            }
        }
        $c = $this->texte[$this->i] ?? '';
        $this->echec(match (true) {
            '' === $c => 'fin inattendue (accolade ou crochet non fermé ?)',
            '\'' === $c => 'guillemets simples : utiliser des guillemets doubles « " »',
            default => 'valeur attendue (texte entre guillemets, nombre, true, false, null, objet ou liste)',
        });
    }

    private function attendre(string $caractere, string $message): void
    {
        if (($this->texte[$this->i] ?? '') !== $caractere) {
            $this->echec($message);
        }
        ++$this->i;
    }

    private function blancs(): void
    {
        while ($this->i < $this->n && str_contains(" \t\n\r", $this->texte[$this->i])) {
            ++$this->i;
        }
    }

    private function echec(string $cause): never
    {
        $avant = substr($this->texte, 0, $this->i);
        $finLigne = strrpos($avant, "\n");
        $ligne = substr_count($avant, "\n") + 1;
        $colonne = mb_strlen(false === $finLigne ? $avant : substr($avant, $finLigne + 1)) + 1; // en caractères

        throw new \UnexpectedValueException(\sprintf('Le JSON n\'est pas valide (ligne %d, colonne %d) : %s.', $ligne, $colonne, $cause));
    }
}
