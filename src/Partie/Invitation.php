<?php

namespace App\Partie;

/**
 * Invitation dans un groupe (#105) : code court à partager (oral, lien, QR) et nom de groupe généré.
 *
 * Code : 6 caractères sans ambiguïté à l'oral ni à l'écrit (ni I, O, 0, 1), unique parmi les parties en cours (colonne
 * `partie.code`). Un groupe **privé** n'est rejoint que par son code : son identifiant de partie est `#<code>`, jamais
 * son nom, qui reste un libellé modifiable par l'hôte.
 */
final class Invitation
{
    public const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    public const LONGUEUR = 6;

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
