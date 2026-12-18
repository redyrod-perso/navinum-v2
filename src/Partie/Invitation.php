<?php

namespace App\Partie;

/**
 * Invitation dans un groupe (#105) : code court à partager (oral, lien, QR) et nom de groupe généré.
 *
 * Code : 4 caractères (#426) sans ambiguïté à l'oral ni à l'écrit (ni I, O, 0, 1), unique parmi les parties
 * enregistrées (colonne `partie.code`, index unique ; une partie sans activité depuis 2 jours est supprimée et libère
 * son code). 32⁴ ≈ 1 million de codes : la saisie est limitée en débit (`limiter.code_groupe`,
 * et {@see TentativesCode} pour les codes inconnus). Un groupe **privé** n'est rejoint que par son code : son identifiant de partie est `#<code>`, jamais
 * son nom, qui reste un libellé modifiable par l'hôte.
 */
final class Invitation
{
    public const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    public const LONGUEUR = 4;

    /** Tirages au plus pour trouver un code libre ({@see codeLibre()}). */
    public const ESSAIS = 50;

    /** Préfixe de l'identifiant d'un groupe privé (interdit au début du nom d'un groupe public). */
    public const PREFIXE_PRIVE = '#';

    private const ANIMAUX = ['Lynx', 'Hiboux', 'Castors', 'Renards', 'Faucons', 'Dauphins', 'Loups', 'Bisons', 'Lézards', 'Corbeaux', 'Écureuils', 'Hérissons', 'Koalas', 'Manchots', 'Blaireaux', 'Chamois'];
    private const QUALITES = ['curieux', 'malins', 'rapides', 'intrépides', 'joyeux', 'audacieux', 'agiles', 'rusés', 'vaillants', 'sereins', 'farceurs', 'attentifs'];

    /** Nouveau code aléatoire (l'unicité est vérifiée par l'appelant). */
    public static function code(): string
    {
        $code = '';
        for ($i = 0; $i < self::LONGUEUR; ++$i) {
            $code .= self::ALPHABET[random_int(0, \strlen(self::ALPHABET) - 1)];
        }

        return $code;
    }

    /**
     * Code libre : tiré jusqu'à en trouver un que `$pris` ne refuse pas (ESSAIS tirages au plus).
     *
     * @param callable(string): bool  $pris  vrai si le code appartient déjà à une partie
     * @param (callable(): string)|null $tirer tirage d'un code (par défaut {@see code()} ; remplacé dans les tests)
     *
     * @throws \RuntimeException si aucun code libre n'a été trouvé
     */
    public static function codeLibre(callable $pris, ?callable $tirer = null): string
    {
        $tirer ??= self::code(...);
        for ($i = 0; $i < self::ESSAIS; ++$i) {
            $code = $tirer();
            if (!$pris($code)) {
                return $code;
            }
        }

        throw new \RuntimeException('Aucun code de partie libre.');
    }

    /**
     * Code saisi par un joueur, remis en forme (majuscules, sans espace ni tiret, `#` initial toléré), ou null s'il ne
     * peut pas être un code.
     */
    public static function normaliser(string $saisi): ?string
    {
        $code = strtoupper((string) preg_replace('/[\s\-#]/', '', $saisi));

        return 1 === preg_match('/^['.self::ALPHABET.']{'.self::LONGUEUR.'}$/', $code) ? $code : null;
    }

    /** Nom de groupe généré, ex. « Les Castors curieux » (modifiable ensuite par l'hôte d'un groupe privé). */
    public static function nom(): string
    {
        return 'Les '.self::ANIMAUX[random_int(0, \count(self::ANIMAUX) - 1)].' '.self::QUALITES[random_int(0, \count(self::QUALITES) - 1)];
    }

    /** Identifiant de partie d'un groupe privé. */
    public static function idPrive(string $code): string
    {
        return self::PREFIXE_PRIVE.$code;
    }
}
