<?php

namespace App\Service;

use Symfony\Component\HtmlSanitizer\HtmlSanitizer;
use Symfony\Component\HtmlSanitizer\HtmlSanitizerAction;
use Symfony\Component\HtmlSanitizer\HtmlSanitizerConfig;
use Symfony\Component\Uid\Uuid;

/**
 * Texte à mise en forme simple (#578), valeur d'un champ `"format": "navinum-texte"` : nettoyage par liste blanche.
 *
 * Gardés : `p`, `br`, `strong`, `em`, `ul`, `ol`, `li`, sans aucun attribut, et `img` avec `data-media` (identifiant
 * d'une image de la médiathèque) et `alt`, tous deux obligatoires ; une image n'a jamais d'adresse. Le contenu actif ou
 * étranger ({@see self::RETIREES}) disparaît avec ce qu'il contient ; toute autre balise laisse son texte.
 *
 * La librairie `@navinum/api` applique les mêmes règles à l'affichage (`modules/texte/TexteMisEnForme.js`) : à changer
 * ensemble, les deux passent les mêmes entrées hostiles (`tests/Fixtures/textes-mis-en-forme.json`).
 *
 * Fonctions pures ; les champs d'une configuration sont trouvés par {@see TextesConfiguration}.
 */
final class TexteMisEnForme
{
    public const FORMAT = 'navinum-texte';

    /**
     * Taille maximale du texte avec ses balises, en octets, tel qu'écrit et une fois nettoyé (`&` devient `&amp;`) :
     * au-delà, refusé à l'enregistrement ({@see self::erreurs()}). Le nettoyage, lui, ne coupe jamais un texte.
     */
    public const TAILLE_MAX = 20000;

    /** Longueur maximale du texte alternatif d'une image. */
    public const ALT_MAX = 250;

    /** Mot variable dans le texte : `{nom}`. */
    public const VARIABLE = '/\{([A-Za-z][A-Za-z0-9_]{0,39})\}/';

    private const GARDEES = ['p', 'br', 'strong', 'em', 'ul', 'ol', 'li'];

    /** Balises retirées avec leur contenu. */
    private const RETIREES = [
        'script', 'style', 'svg', 'math', 'template', 'iframe', 'object', 'embed', 'noscript', 'noembed', 'noframes',
        'textarea', 'title', 'select', 'xmp', 'plaintext', 'canvas', 'audio', 'video',
    ];

    /** Sans donnée de requête : la même liste blanche pour tous (mode worker). */
    private static ?HtmlSanitizer $nettoyeur = null;

    /** Le texte réduit à la liste blanche. Un texte déjà nettoyé est rendu tel quel. */
    public static function nettoyer(string $texte): string
    {
        $document = self::document($texte);
        foreach (iterator_to_array($document->querySelectorAll('img')) as $img) {
            if (null === self::identifiant($img) || '' === self::alt($img)) {
                $img->remove();
            }
        }

        return $document->body->innerHTML;
    }

    /** Le texte seul, sans balises : ce que mesurent `minLength`, `maxLength` et `pattern` du schéma. */
    public static function brut(string $texte): string
    {
        return $texte === strip_tags($texte) && !str_contains($texte, '&') ? $texte : (string) self::document($texte)->body->textContent;
    }

    /**
     * Identifiants des images de la médiathèque citées par le texte.
     *
     * @return list<string> UUID en minuscules, sans doublon
     */
    public static function medias(string $texte): array
    {
        if (!str_contains(strtolower($texte), '<img')) {
            return [];
        }
        $ids = [];
        foreach (self::document($texte)->querySelectorAll('img') as $img) {
            if (null !== ($id = self::identifiant($img))) {
                $ids[$id] = true;
            }
        }

        return array_map(strval(...), array_keys($ids));
    }

    /**
     * Ce que le nettoyage retirerait sans que la personne qui écrit le sache : à corriger avant d'enregistrer.
     *
     * @param array<string, string>|null $variables mots variables déclarés par le jeu (null : aucun contrôle)
     *
     * @return list<array{regle: string, valeur: mixed}> règles de `ConfigSchema`
     */
    public static function erreurs(string $texte, ?array $variables = null): array
    {
        if (\strlen($texte) > self::TAILLE_MAX || \strlen(self::nettoyer($texte)) > self::TAILLE_MAX) {
            return [['regle' => 'texteTaille', 'valeur' => self::TAILLE_MAX]];
        }
        $erreurs = [];
        $document = self::document($texte);
        $ecrit = (string) $document->body->textContent;
        $sansAlt = false;
        foreach ($document->querySelectorAll('img') as $img) {
            $alt = self::alt($img);
            $sansAlt = $sansAlt || (null !== self::identifiant($img) && '' === $alt);
            $ecrit .= "\n".$alt; // les mots variables y sont remplacés aussi
        }
        if ($sansAlt) {
            $erreurs[] = ['regle' => 'texteAlternatif', 'valeur' => null];
        }
        if (null !== $variables) {
            preg_match_all(self::VARIABLE, $ecrit, $mots);
            foreach (array_unique($mots[1]) as $mot) {
                if (!\array_key_exists($mot, $variables)) {
                    $erreurs[] = ['regle' => 'texteVariable', 'valeur' => $mot];
                }
            }
        }

        return $erreurs;
    }

    /** Le texte passé à la liste blanche de symfony/html-sanitizer, relu ; les images y ont leurs deux attributs, dans l'ordre. */
    private static function document(string $texte): \Dom\HTMLDocument
    {
        $document = \Dom\HTMLDocument::createFromString('<!DOCTYPE html><body>'.self::nettoyeur()->sanitize($texte).'</body>', \LIBXML_NOERROR, 'UTF-8');
        foreach ($document->querySelectorAll('img') as $img) {
            $id = self::identifiant($img);
            $alt = self::alt($img);
            $img->removeAttribute('data-media');
            $img->removeAttribute('alt');
            if (null !== $id) {
                $img->setAttribute('data-media', $id);
            }
            $img->setAttribute('alt', $alt);
        }

        return $document;
    }

    private static function identifiant(\Dom\Element $img): ?string
    {
        $id = strtolower(trim((string) $img->getAttribute('data-media')));

        return Uuid::isValid($id, Uuid::FORMAT_RFC_4122) ? $id : null;
    }

    private static function alt(\Dom\Element $img): string
    {
        return trim(mb_substr(trim((string) $img->getAttribute('alt')), 0, self::ALT_MAX));
    }

    private static function nettoyeur(): HtmlSanitizer
    {
        if (null === self::$nettoyeur) {
            $config = (new HtmlSanitizerConfig())
                ->defaultAction(HtmlSanitizerAction::Block)
                ->withMaxInputLength(-1) // sinon la fin d'un texte long serait coupée sans le dire ; taille contrôlée par erreurs()
                ->allowElement('img', ['data-media', 'alt']);
            foreach (self::GARDEES as $balise) {
                $config = $config->allowElement($balise);
            }
            foreach (self::RETIREES as $balise) {
                $config = $config->dropElement($balise);
            }
            self::$nettoyeur = new HtmlSanitizer($config);
        }

        return self::$nettoyeur;
    }
}
