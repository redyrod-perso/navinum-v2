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
        $this->manifestesAJour();

        return static::getContainer()->get(\App\JeuxDeDonnees\JeuxDeDonnees::class)->charger($nom);
    }

    /**
     * Comme `bin/deployer` (manifestes importés avant les jeux de données) : réimporte le manifeste d'un interactif dont
     * la version en base est plus ancienne que `public/interactifs/<id>/navinum.json`, sinon le jeu de données refuse de
     * se charger (#483). Utile sur une base de test locale gardée d'un lancement à l'autre ; en CI la base est neuve.
     */
    protected function manifestesAJour(): void
    {
        $container = static::getContainer();
        $em = $container->get(\Doctrine\ORM\EntityManagerInterface::class);
        foreach (glob($container->getParameter('kernel.project_dir').'/public/interactifs/*/navinum.json') ?: [] as $fichier) {
            $json = (string) file_get_contents($fichier);
            $manifeste = json_decode($json, true);
            if (!\is_array($manifeste) || !\is_string($manifeste['version'] ?? null)) {
                continue;
            }
            $interactif = $em->getRepository(\App\Entity\Interactif::class)->findOneBy(['libelle' => $manifeste['libelle'] ?? null]);
            if (null !== $interactif && version_compare((string) $interactif->getVersion(), $manifeste['version'], '<')) {
                $container->get(\App\Service\ManifestImporter::class)->import($json);
            }
        }
    }

    /** @return list<string> éléments retirés */
    protected function retirerJeu(string $nom = 'test-minimal'): array
    {
        return static::getContainer()->get(\App\JeuxDeDonnees\JeuxDeDonnees::class)->retirer($nom);
    }
}
