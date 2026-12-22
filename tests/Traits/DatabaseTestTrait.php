<?php

namespace App\Tests\Traits;

use Doctrine\ORM\EntityManagerInterface;

/**
 * Outils communs des tests fonctionnels : connexion d'un compte d'admin, chargement des jeux de données.
 */
trait DatabaseTestTrait
{
    /**
     * Connecte un compte d'admin (créé à la volée) sur le client de test.
     * $role : User::ROLE_ADMIN ou User::ROLE_ORGANISATEUR.
     */
    protected function login($client, string $role = \App\Entity\User::ROLE_ADMIN, ?\App\Entity\Organisateur $organisateur = null): \App\Entity\User
    {
        $em = $client->getContainer()->get(EntityManagerInterface::class);
        $email = strtolower(str_replace('ROLE_', '', $role)).'-'.bin2hex(random_bytes(4)).'@test.local';
        $user = (new \App\Entity\User())
            ->setEmail($email)
            ->setRoles([$role])
            ->setOrganisateur($organisateur)
            ->setPassword('test-non-utilise');
        $em->persist($user);
        $em->flush();
        $client->loginUser($user);

        return $user;
    }

    /**
     * Charge un jeu de données (#84, `data/jeux/<nom>`) dans la base de test, par exemple `test-minimal`.
     * Rechargeable sans doublon ; retiré avec retirerJeu().
     *
     * @return array{crees: list<string>, misAJour: list<string>, partages: list<string>}
     */
    protected function chargerJeu(string $nom = 'test-minimal'): array
    {
        return static::getContainer()->get(\App\JeuxDeDonnees\JeuxDeDonnees::class)->charger($nom);
    }

    /** @return list<string> éléments retirés */
    protected function retirerJeu(string $nom = 'test-minimal'): array
    {
        return static::getContainer()->get(\App\JeuxDeDonnees\JeuxDeDonnees::class)->retirer($nom);
    }
}
