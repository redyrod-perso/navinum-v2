<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Organisateur;
use App\Entity\User;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Règles de gestion de l'admin (#475, docs/projet/admin.md, « Rôles de l'admin ») : suppression d'une exposition
 * réservée à son éditeur, garde-fous des comptes administrateurs, adresse externe d'un interactif en http(s).
 *
 * Les scénarios qui modifient les autres comptes tournent dans une transaction annulée à la fin du test.
 */
final class AdminReglesDeGestionTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
    }

    protected function tearDown(): void
    {
        $connexion = $this->em()->getConnection();
        while ($connexion->isTransactionActive()) {
            $connexion->rollBack();
        }
        parent::tearDown();
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    // --- Expositions : le diffuseur gère, seul l'éditeur supprime ---------------------------------------------------

    public function testLeDiffuseurNeSupprimePasLExposition(): void
    {
        [$editeur, $diffuseur, $expo] = $this->expositionDiffusee();
        $this->login($this->client, User::ROLE_ORGANISATEUR, $diffuseur);

        $crawler = $this->client->request('GET', '/admin/expositions?q='.urlencode($expo->getLibelle()));
        $this->assertResponseIsSuccessful();
        $this->assertCount(1, $crawler->filter('a[title="Modifier"]'), 'le diffuseur voit et modifie l\'exposition');
        $this->assertCount(0, $crawler->filter('form[action$="/delete"]'), 'pas de bouton de suppression');

        $id = $expo->getId()->toRfc4122();
        $this->client->request('POST', '/admin/expositions/'.$id.'/delete', ['_token' => $this->jeton('delete'.$id)]);
        $this->assertResponseStatusCodeSame(403);
        $this->em()->clear();
        $this->assertNotNull($this->em()->find(Exposition::class, $expo->getId()), 'exposition toujours là');
    }

    public function testLEditeurSupprimeLExposition(): void
    {
        [$editeur, $diffuseur, $expo] = $this->expositionDiffusee();
        $this->login($this->client, User::ROLE_ORGANISATEUR, $editeur);

        $crawler = $this->client->request('GET', '/admin/expositions?q='.urlencode($expo->getLibelle()));
        $this->client->submit($crawler->filter('form[action$="/delete"]')->first()->form());
        $this->assertResponseRedirects('/admin/expositions');
        $this->em()->clear();
        $this->assertNull($this->em()->find(Exposition::class, $expo->getId()));
    }

    // --- Comptes administrateurs ------------------------------------------------------------------------------------

    public function testOnNeRetirePasSonPropreRoleAdmin(): void
    {
        $moi = $this->login($this->client);
        $this->soumettreCompte($moi, ['storedRoles' => [User::ROLE_ORGANISATEUR], 'organisateur' => $this->organisateur()->getId()->toRfc4122()]);

        $this->assertResponseStatusCodeSame(422);
        $this->assertStringContainsString('votre propre rôle', (string) $this->client->getResponse()->getContent());
        $this->assertTrue($this->relu($moi)->isAdmin());
    }

    public function testOnNeSeDesactivePas(): void
    {
        $moi = $this->login($this->client);
        $this->soumettreCompte($moi, ['isActive' => null]);

        $this->assertResponseStatusCodeSame(422);
        $this->assertStringContainsString('votre propre compte', (string) $this->client->getResponse()->getContent());
        $this->assertTrue($this->relu($moi)->isActive());
    }

    public function testLeDernierAdminActifGardeSonRoleEtSonActivation(): void
    {
        $dernier = $this->admin();
        $org = $this->organisateur()->getId()->toRfc4122();
        $moi = $this->login($this->client);
        // Plus aucun autre administrateur actif que $dernier (la session de $moi reste ouverte).
        $this->em()->getConnection()->beginTransaction();
        $this->em()->createQuery('UPDATE '.User::class.' u SET u.isActive = false WHERE u.id != :id')
            ->setParameter('id', $dernier->getId(), 'uuid')->execute();

        $this->soumettreCompte($dernier, ['isActive' => null]);
        $this->assertResponseStatusCodeSame(422);
        $this->assertStringContainsString('dernier administrateur actif', (string) $this->client->getResponse()->getContent());

        $this->soumettreCompte($dernier, ['storedRoles' => [User::ROLE_ORGANISATEUR], 'organisateur' => $org]);
        $this->assertResponseStatusCodeSame(422);

        $relu = $this->relu($dernier);
        $this->assertTrue($relu->isAdmin() && $relu->isActive());
        $this->assertNotSame($moi->getId()->toRfc4122(), $relu->getId()->toRfc4122());
    }

    public function testUnAdminParmiDAutresPeutEtreDesactive(): void
    {
        $autre = $this->admin();
        $this->login($this->client);
        $this->soumettreCompte($autre, ['isActive' => null]);

        $this->assertResponseRedirects();
        $this->assertFalse($this->relu($autre)->isActive());
    }

    // --- Interactifs : adresse externe ------------------------------------------------------------------------------

    public function testAdresseExterneEnHttpSeulement(): void
    {
        $this->login($this->client);
        $libelle = 'Adresse '.bin2hex(random_bytes(4));
        foreach (['javascript:alert(1)', 'data:text/html,x', 'ftp://exemple.org/jeu'] as $adresse) {
            $this->soumettreInteractif($libelle, $adresse);
            $this->assertResponseStatusCodeSame(422, $adresse);
        }
        $this->assertNull($this->em()->getRepository(Interactif::class)->findOneBy(['libelle' => $libelle]));

        $this->soumettreInteractif($libelle, 'https://jeu.exemple.org/');
        $this->assertResponseRedirects();
        $this->assertSame('https://jeu.exemple.org/', $this->em()->getRepository(Interactif::class)->findOneBy(['libelle' => $libelle])?->getUrlFichierInteractif());
    }

    // --- Outils ------------------------------------------------------------------------------------------------------

    /** @return array{Organisateur, Organisateur, Exposition} éditeur, diffuseur, exposition */
    private function expositionDiffusee(): array
    {
        $editeur = $this->organisateur();
        $diffuseur = $this->organisateur();
        $expo = (new Exposition())->setLibelle('Expo règles '.bin2hex(random_bytes(4)))
            ->setOrganisateurEditeur($editeur)->setOrganisateurDiffuseur($diffuseur);
        $this->em()->persist($expo);
        $this->em()->flush();

        return [$editeur, $diffuseur, $expo];
    }

    private function organisateur(): Organisateur
    {
        $org = (new Organisateur())->setLibelle('Org règles '.bin2hex(random_bytes(4)));
        $this->em()->persist($org);
        $this->em()->flush();

        return $org;
    }

    private function admin(): User
    {
        $compte = (new User())->setEmail('autre-admin-'.bin2hex(random_bytes(4)).'@test.local')
            ->setRoles([User::ROLE_ADMIN])->setPassword('test-non-utilise');
        $this->em()->persist($compte);
        $this->em()->flush();

        return $compte;
    }

    private function relu(User $compte): User
    {
        $this->em()->clear();

        return $this->em()->find(User::class, $compte->getId());
    }

    /**
     * Soumet le formulaire du compte avec ces valeurs (null = case décochée).
     *
     * @param array<string, mixed> $valeurs
     */
    private function soumettreCompte(User $compte, array $valeurs): void
    {
        $url = '/admin/comptes/'.$compte->getId()->toRfc4122().'/edit';
        $this->em()->clear(); // un refus précédent laisse le compte modifié en mémoire (noyau partagé entre requêtes)
        $formulaire = $this->client->request('GET', $url)->filter('form[name="user"]')->form();
        $formulaire->disableValidation();
        $donnees = $formulaire->getPhpValues();
        foreach ($valeurs as $champ => $valeur) {
            if (null === $valeur) {
                unset($donnees['user'][$champ]);
            } else {
                $donnees['user'][$champ] = $valeur;
            }
        }
        $this->client->request('POST', $url, $donnees);
    }

    private function soumettreInteractif(string $libelle, string $adresse): void
    {
        $formulaire = $this->client->request('GET', '/admin/interactifs/new')->filter('form[name="interactif"]')->form();
        $formulaire->disableValidation();
        $donnees = $formulaire->getPhpValues();
        $donnees['interactif']['libelle'] = $libelle;
        $donnees['interactif']['date_diff'] = '2026-04-01';
        $donnees['interactif']['url_fichier_interactif'] = $adresse;
        $this->client->request('POST', '/admin/interactifs/new', $donnees);
    }

    /** Jeton CSRF valide pour la session du client (celle du compte connecté). */
    private function jeton(string $id): string
    {
        $this->client->request('GET', '/admin');
        $requete = $this->client->getRequest();
        $pile = static::getContainer()->get('request_stack');
        $pile->push($requete);
        try {
            $valeur = static::getContainer()->get('security.csrf.token_manager')->getToken($id)->getValue();
        } finally {
            $pile->pop();
        }
        $requete->getSession()->save();

        return $valeur;
    }
}
