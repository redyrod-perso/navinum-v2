<?php

namespace App\Avatar;

/**
 * Analyse d'un portrait pour composer un avatar (#405) : un modèle de vision **choisit des réglages** parmi les
 * valeurs connues du créateur (`App\Service\AvatarReglages`), il ne dessine rien. L'image n'est jamais gardée : elle
 * reste en mémoire le temps de l'appel, n'est écrite ni sur le disque ni dans les journaux.
 *
 * Implémentations : `AnalyseurPortraitCloudflare` (Workers AI), `AnalyseurPortraitDesactive` (sans jeton) ; le choix
 * est fait par `AnalyseurPortraitFabrique`.
 */
interface AnalyseurPortrait
{
    /** L'analyse est-elle possible (service configuré) ? Sinon le portail ne propose pas la photo. */
    public function disponible(): bool;

    /**
     * Réglages proposés pour ce portrait : un objet partiel, brut (à filtrer par l'appelant, voir `AnalysePortrait`).
     *
     * @param string               $image   octets de l'image (JPEG ou WebP déjà vérifiés)
     * @param string               $type    `image/jpeg` ou `image/webp`
     * @param array<string, mixed> $schema  schéma JSON de la réponse attendue (valeurs du créateur seulement)
     * @param string               $consigne consigne fixe donnée au modèle
     *
     * @return array<string, mixed>
     *
     * @throws AnalyseImpossible service désactivé, ou aucun modèle n'a répondu correctement
     */
    public function analyser(string $image, string $type, array $schema, string $consigne): array;
}
