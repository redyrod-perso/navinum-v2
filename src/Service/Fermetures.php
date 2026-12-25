<?php

namespace App\Service;

/** Écrans à prévenir que leur session vient d'être fermée ; ils le sont une fois la base à jour ({@see SessionsDePoste::sousVerrou()}). */
final class Fermetures
{
    /** @var array<string, string> identifiant du poste => motif */
    public private(set) array $motifs = [];

    public function ajouter(string $poste, string $motif): void
    {
        $this->motifs[$poste] = $motif;
    }
}
