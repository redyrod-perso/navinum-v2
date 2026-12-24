<?php

namespace App\Portail;

/**
 * Adresse du texte d'une licence d'après son nom usuel (#447), celui qu'on écrit dans la médiathèque et les manifestes :
 * « CC BY-SA 4.0 », « CC0 », « Licence Ouverte 2.0 ». Un nom inconnu n'a pas d'adresse : rien n'est deviné.
 */
final class Licences
{
    /** Licences Creative Commons avec attribution : l'auteur doit être cité. */
    private const CC_BY = '/^CC[ -](BY(?:-(?:SA|ND|NC|NC-SA|NC-ND))?)[ -](1\.0|2\.0|2\.5|3\.0|4\.0)$/i';

    public static function adresse(?string $licence): ?string
    {
        $nom = trim((string) $licence);
        if (1 === preg_match(self::CC_BY, $nom, $m)) {
            return 'https://creativecommons.org/licenses/'.strtolower($m[1]).'/'.$m[2].'/deed.fr';
        }

        return match (true) {
            1 === preg_match('/^CC0(?: 1\.0)?$/i', $nom) => 'https://creativecommons.org/publicdomain/zero/1.0/deed.fr',
            1 === preg_match('/^Licence Ouverte(?: Etalab)? 2\.0$/i', $nom) => 'https://www.etalab.gouv.fr/licence-ouverte-open-licence/',
            default => null,
        };
    }

    /** La licence oblige-t-elle à citer l'auteur ? (famille Creative Commons BY, quelle que soit l'écriture de la version) */
    public static function exigeAuteur(?string $licence): bool
    {
        return 1 === preg_match('/^CC[ -]BY/i', trim((string) $licence));
    }
}
