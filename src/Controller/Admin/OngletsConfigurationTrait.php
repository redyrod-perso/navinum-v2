<?php

namespace App\Controller\Admin;

use App\Entity\Interactif;
use App\Service\OngletsConfiguration;
use Symfony\Component\HttpFoundation\Request;

/**
 * Variables de la page de configuration en onglets (#410), communes à la configuration d'un interactif et à celle
 * d'une étape : onglets avec leur schéma, onglet ouvert (`?onglet=`), valeurs reprises et erreurs par onglet.
 * Le contrôleur fournit `$this->medias` (MediasConfiguration).
 */
trait OngletsConfigurationTrait
{
    /**
     * @param array<string, list<string>> $parOnglet erreurs du serveur rangées par onglet
     *
     * @return array<string, mixed>
     */
    private function vueOnglets(Request $request, ?array $schema, Interactif $interactif, array $base, array $parOnglet): array
    {
        if (null === $schema) {
            return ['schema' => null, 'onglets' => [], 'onglet' => null, 'base' => null, 'erreurs_onglets' => []];
        }
        // Schéma du formulaire : réglages communs ajoutés, images livrées (#183) et médiathèque (#148)
        $complet = $this->medias->schemaEditeur(OngletsConfiguration::schemaComplet($schema), $interactif);
        $onglets = array_map(static fn (array $o): array => $o + ['schema' => OngletsConfiguration::schemaOnglet($complet, $o)], OngletsConfiguration::onglets($schema));

        return [
            'schema' => $complet,
            'onglets' => $onglets,
            'onglet' => OngletsConfiguration::ongletOuvert($onglets, $request->query->get('onglet')),
            'base' => (object) $base,
            'erreurs_onglets' => $parOnglet,
        ];
    }
}
