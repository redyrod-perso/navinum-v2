<?php

namespace App\Portail;

use App\Entity\ParcoursInteractif;

/** Lancement refusé (#818) : ce joueur doit d'abord finir un autre jeu du parcours ({@see OuvertureDesJeux}). */
final class JeuPasEncoreOuvert extends \RuntimeException
{
    public function __construct(public readonly ParcoursInteractif $avant)
    {
        parent::__construct(\sprintf('Finis d\'abord « %s » : ce jeu s\'ouvrira ensuite.', Portail::titre($avant)));
    }

    /** @return array{error: string, code: string, avant: array{id: string, titre: string}} */
    public function reponse(): array
    {
        return ['error' => $this->getMessage(), 'code' => 'VERROUILLE', 'avant' => ['id' => $this->avant->getId()->toRfc4122(), 'titre' => Portail::titre($this->avant)]];
    }
}
