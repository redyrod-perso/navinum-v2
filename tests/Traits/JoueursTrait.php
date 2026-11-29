<?php

namespace App\Tests\Traits;

use Symfony\Bundle\FrameworkBundle\KernelBrowser;

/**
 * Joueurs des parties multijoueur dans les tests (#58) : chaque nom de joueur correspond à un visiteur invité, dont le
 * jeton est joint aux appels (`Authorization: Bearer`), comme le fait la librairie `@navinum/api`.
 */
trait JoueursTrait
{
    /** @var array<string, string> Jeton visiteur par nom de joueur (un visiteur différent par nom) */
    protected array $jetonsJoueurs = [];

    protected function jetonJoueur(KernelBrowser $client, string $nom): string
    {
        if (!isset($this->jetonsJoueurs[$nom])) {
            $client->jsonRequest('POST', '/api/visiteur/invite', ['pseudo' => str_pad($nom, 2, '_')]);
            $this->jetonsJoueurs[$nom] = json_decode((string) $client->getResponse()->getContent(), true)['token'];
        }

        return $this->jetonsJoueurs[$nom];
    }

    /** En-têtes du joueur `$nom` (aucun si null). */
    protected function enTetesJoueur(KernelBrowser $client, ?string $nom): array
    {
        return null === $nom ? [] : ['HTTP_AUTHORIZATION' => 'Bearer '.$this->jetonJoueur($client, $nom)];
    }
}
