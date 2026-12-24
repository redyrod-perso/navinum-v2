<?php

namespace App\Service;

use App\Entity\Interactif;

/**
 * Aperçu du jeu à côté du formulaire de configuration de l'admin (#580).
 *
 * Le manifeste le déclare dans son schéma : `x-navinum.apercu: { "page": "apercu/index.html", "onglets": ["textes"] }`,
 * page livrée dans le build du jeu. L'admin l'ouvre dans un `iframe`, comme l'éditeur dédié ({@see EditeurInteractif} :
 * autre origine que l'admin, `postMessage` seulement, `api.apercu` de la librairie) et lui envoie la configuration non
 * enregistrée, telle que le jeu la recevrait (sans les secrets). La page peut reporter un réglage dans le formulaire (un
 * repère posé en cliquant sur une image) ; le serveur valide toujours le tout à l'enregistrement.
 *
 * `onglets` (facultatif) : onglets du formulaire qui montrent l'aperçu, ouvert d'avance dans le premier ; par défaut, tous
 * ceux du jeu (pas « Général »). Le socle ne connaît aucun jeu : seule la déclaration du manifeste ouvre l'aperçu.
 */
final class ApercuInteractif
{
    public function __construct(
        private readonly EditeurInteractif $editeurs,
        private readonly MediasConfiguration $medias,
    ) {
    }

    /**
     * Page et onglets déclarés par le schéma, null sans déclaration ou si elle est fautive.
     *
     * @return array{page: string, onglets: list<string>}|null
     */
    public static function declaration(array $schema): ?array
    {
        $apercu = $schema['x-navinum']['apercu'] ?? null;
        if (!\is_array($apercu) || [] !== self::erreurs($schema)) {
            return null;
        }

        return ['page' => $apercu['page'], 'onglets' => $apercu['onglets'] ?? self::ongletsDuJeu($schema)];
    }

    /**
     * Erreurs de la déclaration `x-navinum.apercu` (import du manifeste).
     *
     * @return list<string>
     */
    public static function erreurs(array $schema): array
    {
        if (!\array_key_exists('apercu', \is_array($schema['x-navinum'] ?? null) ? $schema['x-navinum'] : [])) {
            return [];
        }
        $apercu = $schema['x-navinum']['apercu'];
        if (!\is_array($apercu) || array_is_list($apercu) || [] !== array_diff(array_keys($apercu), ['page', 'onglets'])) {
            return ['x-navinum.apercu : un objet { "page": "apercu/index.html" } est attendu.'];
        }
        if (null !== ($erreur = EditeurInteractif::erreurDePage($apercu['page'] ?? null))) {
            return ['x-navinum.apercu.page : '.$erreur];
        }
        if (\array_key_exists('onglets', $apercu)) {
            $onglets = $apercu['onglets'];
            if (!\is_array($onglets) || !array_is_list($onglets) || [] === $onglets || $onglets !== array_filter($onglets, 'is_string')) {
                return ['x-navinum.apercu.onglets : une liste d\'identifiants d\'onglets est attendue.'];
            }
            if ([] !== ($inconnus = array_diff($onglets, self::ongletsDuJeu($schema)))) {
                return [\sprintf('x-navinum.apercu.onglets : onglet inconnu « %s » (onglets du jeu : %s).', implode(' », « ', $inconnus), implode(', ', self::ongletsDuJeu($schema)))];
            }
        }

        return [];
    }

    /**
     * Ce que l'admin affiche, null si l'interactif ne déclare pas d'aperçu : `adresse` de la page (avec l'origine de
     * l'admin), `origine` attendue de ses messages, `onglets` qui le montrent, `medias` (images : `valeur` de la
     * configuration et `id` cité par un texte mis en forme → adresse absolue) ; ou `erreur` si la page ne peut pas être
     * ouverte (interactif externe, page absente du build).
     *
     * @return array{page: string, onglets: list<string>, adresse?: string, origine?: string, medias?: array{valeurs: object, textes: object}, erreur?: string}|null
     */
    public function vue(Interactif $interactif, ?array $schema, string $origineAdmin): ?array
    {
        $declaration = null !== $schema ? self::declaration($schema) : null;
        if (null === $declaration) {
            return null;
        }
        $ouverture = $this->editeurs->ouvrir($interactif, $declaration['page'], $origineAdmin, 'L\'aperçu du jeu', 'La page de l\'aperçu');
        if (isset($ouverture['erreur'])) {
            return $declaration + $ouverture;
        }
        $catalogue = $this->medias->catalogue($schema, $interactif);

        return $declaration + $ouverture + ['medias' => [
            'valeurs' => (object) array_column($catalogue, 'adresse', 'valeur'),
            'textes' => (object) array_column(array_filter($catalogue, static fn (array $m): bool => null !== $m['id']), 'adresse', 'id'),
        ]];
    }

    /** Identifiants des onglets du formulaire propres au jeu. @return list<string> */
    private static function ongletsDuJeu(array $schema): array
    {
        return array_values(array_diff(array_column(OngletsConfiguration::onglets($schema), 'id'), [OngletsConfiguration::GENERAL]));
    }
}
