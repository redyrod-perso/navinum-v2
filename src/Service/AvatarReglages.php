<?php

namespace App\Service;

/**
 * Réglages de l'avatar d'un visiteur (#404) : un petit JSON versionné (`v`), jamais d'image. Chaque réglage désigne une
 * pièce ou une couleur du catalogue, partagé avec la librairie qui dessine l'avatar
 * (`assets/lib/navinum-api/src/modules/avatar/catalogue.json`) : seules les valeurs connues sont acceptées.
 */
final class AvatarReglages
{
    public const CATALOGUE = __DIR__.'/../../assets/lib/navinum-api/src/modules/avatar/catalogue.json';

    /** @var array<string, mixed>|null catalogue lu une fois (fichier livré, jamais modifié en cours d'exécution) */
    private static ?array $catalogue = null;

    /** @return array<string, mixed> */
    public static function catalogue(): array
    {
        return self::$catalogue ??= json_decode((string) file_get_contents(self::CATALOGUE), true, 16, \JSON_THROW_ON_ERROR);
    }

    /** @return array<string, list<string>> valeurs connues de chaque réglage (hors `v`), dans l'ordre des réglages par défaut */
    public static function valeurs(): array
    {
        $c = self::catalogue();
        $valeurs = [];
        foreach (array_keys($c['defaut']) as $cle) {
            if ('v' !== $cle) {
                $valeurs[$cle] = array_keys($c['formes'][$cle] ?? $c['couleurs'][$cle]);
            }
        }

        return $valeurs;
    }

    /**
     * Réglages vérifiés : tous les réglages du catalogue, chacun à une valeur connue, rien d'autre.
     *
     * @return array<string, int|string>
     *
     * @throws CompteRefuse code VALIDATION
     */
    public static function valider(mixed $reglages): array
    {
        $valeurs = self::valeurs();
        if (!\is_array($reglages) || array_is_list($reglages) || ($reglages['v'] ?? null) !== self::catalogue()['v']) {
            throw new CompteRefuse('VALIDATION', 'Réglages de l\'avatar invalides (version inconnue).');
        }
        $inconnus = array_diff(array_keys($reglages), ['v', ...array_keys($valeurs)]);
        if ([] !== $inconnus) {
            throw new CompteRefuse('VALIDATION', \sprintf('Réglage de l\'avatar inconnu : « %s ».', mb_substr((string) reset($inconnus), 0, 30)));
        }
        $propres = ['v' => self::catalogue()['v']];
        foreach ($valeurs as $cle => $connues) {
            if (!\in_array($reglages[$cle] ?? null, $connues, true)) {
                throw new CompteRefuse('VALIDATION', \sprintf('Réglage de l\'avatar « %s » manquant ou inconnu.', $cle));
            }
            $propres[$cle] = $reglages[$cle];
        }

        return $propres;
    }
}
