<?php

namespace App\Service;

use App\Entity\Exposition;
use App\Entity\Poste;

/**
 * Mode borne (appareil partagé du musée), lu par le socle et les jeux dans `modeBorne` de la configuration (#313).
 *
 * C'est l'exposition du lancement qui décide : sur place, toujours ; en ligne, jamais. La même étape peut donc être ouverte
 * dans les deux modes si son parcours est dans deux expositions. Ce qu'une étape avait enregistré avant n'est plus lu.
 * Un écran du musée (poste) dont l'exposition est sur place est toujours une borne (#5), même pour un jeu d'une exposition
 * en ligne : c'est un appareil partagé.
 * Sans exposition (« Aperçu » de l'admin, interactif ouvert seul), c'est le réglage de l'interactif.
 *
 * Un interactif dit qu'il sait tourner sur une borne en déclarant `modeBorne` dans son `configSchema`.
 */
final class ModeBorne
{
    public const CHAMP = 'modeBorne';

    /** @param array<string, mixed>|null $config configuration d'un lancement */
    public static function actif(?array $config): bool
    {
        return true === ($config[self::CHAMP] ?? null);
    }

    /** Lancement sur place, d'après son poste puis son exposition ; null : ni l'un ni l'autre ne décide. */
    public static function surPlace(?Exposition $exposition, ?Poste $poste = null): ?bool
    {
        return true === $poste?->getExposition()?->estSurPlace() ? true : $exposition?->estSurPlace();
    }

    /** La configuration pour un lancement dans cette exposition, depuis cet écran ; inchangée si rien ne décide. */
    public static function selon(?Exposition $exposition, array $config, ?Poste $poste = null): array
    {
        if (null !== $surPlace = self::surPlace($exposition, $poste)) {
            $config[self::CHAMP] = $surPlace;
        }

        return $config;
    }

    /** Une configuration d'étape sans ce réglage, qui ne lui appartient pas. */
    public static function sans(array $config): array
    {
        unset($config[self::CHAMP]);

        return $config;
    }

    /** Le schéma pour le formulaire d'une étape : le réglage n'y est pas proposé ({@see OngletsConfiguration::reglagesCommuns()}). */
    public static function schemaDEtape(array $schema): array
    {
        unset($schema['properties'][self::CHAMP]);
        if (\is_array($schema['required'] ?? null)) {
            $schema['required'] = array_values(array_diff($schema['required'], [self::CHAMP]));
        }
        $schema['x-navinum'] = ['borneParExposition' => true] + (\is_array($schema['x-navinum'] ?? null) ? $schema['x-navinum'] : []);

        return $schema;
    }

    /** L'interactif de ce schéma sait-il tourner sur une borne ? */
    public static function declare(?array $schema): bool
    {
        return \is_array($schema['properties'][self::CHAMP] ?? null);
    }

    /**
     * Interactifs d'une exposition sur place qui ne savent pas tourner sur une borne ; aucun pour une exposition en ligne.
     *
     * @return list<string> libellés, une fois chacun
     */
    public static function incompatibles(Exposition $exposition): array
    {
        $libelles = [];
        foreach ($exposition->estSurPlace() ? $exposition->getParcours() : [] as $parcours) {
            foreach ($parcours->getParcoursInteractifs() as $etape) {
                if (!self::declare($etape->getInteractif()->getConfigSchema())) {
                    $libelles[$etape->getInteractif()->getId()->toRfc4122()] = $etape->getInteractif()->getLibelle();
                }
            }
        }
        sort($libelles);

        return $libelles;
    }
}
