<?php

namespace App\Avatar;

/** Analyse désactivée (aucun jeton configuré) : le portail ne propose pas la photo ; un appel est refusé. */
final class AnalyseurPortraitDesactive implements AnalyseurPortrait
{
    public function disponible(): bool
    {
        return false;
    }

    public function analyser(string $image, string $type, array $schema, string $consigne): array
    {
        throw new AnalyseImpossible('Composition par photo désactivée.');
    }
}
