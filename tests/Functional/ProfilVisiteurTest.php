<?php

namespace App\Tests\Functional;

use App\Entity\Visiteur;
use App\Entity\Webhook;
use App\Entity\WebhookEnvoi;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Uid\Uuid;

/** Inscription courte et « Mon profil » (#91) : conditions d'utilisation, lecture et modification du profil. */
class ProfilVisiteurTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private string $email;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->email = 'profil.'.bin2hex(random_bytes(4)).'@exemple.test';
    }

    private function json(string $methode, string $url, array $donnees = [], ?string $jeton = null): array
    {
        $this->client->jsonRequest($methode, $url, $donnees, $jeton ? ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton] : []);
        $r = $this->client->getResponse();

        return ['status' => $r->getStatusCode(), 'body' => json_decode((string) $r->getContent(), true)];
    }

    private function compte(): array
    {
        $r = $this->json('POST', '/api/visiteur/inscription', ['email' => $this->email, 'motDePasse' => 'secret-123', 'pseudo' => 'Léa', 'conditionsAcceptees' => true]);
        $this->assertSame(201, $r['status']);

        return $r['body'];
    }

    public function testInscriptionCourteEtConditions(): void
    {
        $compte = $this->compte();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $visiteur = $em->getRepository(Visiteur::class)->find(Uuid::fromString($compte['visiteur']['id']));
        $this->assertNotNull($visiteur->getConditionsAccepteesAt(), 'date d\'acceptation enregistrée');
        $this->assertFalse((bool) $visiteur->getHasNewsletter(), 'newsletter : jamais par défaut');
    }

    public function testLireEtModifierSonProfil(): void
    {
        $jeton = $this->compte()['token'];
        $profil = $this->json('GET', '/api/visiteur/moi/profil', [], $jeton)['body'];
        $this->assertSame(['Léa', $this->email, true, false, null], [$profil['pseudo'], $profil['email'], $profil['compte'], $profil['newsletter'], $profil['avatar']]);

        // Webhook abonné aux modifications de profil (consentement newsletter suivi par n8n)
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist(new Webhook('n8n profil', 'http://n8n.test/profil', ['visiteur.modifie'], 'whsec_test'));
        $em->flush();

        $r = $this->json('PATCH', '/api/visiteur/moi/profil', [
            'pseudo' => 'Léa M.', 'avatar' => 'etoile', 'prenom' => 'Léa', 'nom' => 'Martin', 'dateNaissance' => '1990-05-17',
            'codePostal' => '75011', 'ville' => 'Paris', 'newsletter' => true,
        ], $jeton);
        $this->assertSame(200, $r['status']);
        $this->assertSame(['Léa M.', 'etoile', 'Martin', '1990-05-17', '75011', true], [$r['body']['pseudo'], $r['body']['avatar'], $r['body']['nom'], $r['body']['dateNaissance'], $r['body']['codePostal'], $r['body']['newsletter']]);

        $envoi = $em->getRepository(WebhookEnvoi::class)->findOneBy(['evenement' => 'visiteur.modifie'], ['createdAt' => 'DESC']);
        $this->assertNotNull($envoi);
        $this->assertTrue($envoi->getDonnees()['visiteur']['newsletter']);
        $this->assertContains('newsletter', $envoi->getDonnees()['champs']);

        // Effacer un champ, retirer son consentement
        $r = $this->json('PATCH', '/api/visiteur/moi/profil', ['ville' => '', 'newsletter' => false], $jeton);
        $this->assertSame([null, false, 'Martin'], [$r['body']['ville'], $r['body']['newsletter'], $r['body']['nom']]);

        // Le profil public (moi) reste sans données personnelles (les réglages de l'avatar, #404, n'en sont pas)
        $this->client->request('GET', '/api/visiteur/moi', server: ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton]);
        $this->assertSame(['id', 'pseudo', 'anonyme', 'avatarReglages'], array_keys(json_decode((string) $this->client->getResponse()->getContent(), true)['visiteur']));
    }

    public function testValidations(): void
    {
        $jeton = $this->compte()['token'];
        foreach ([
            ['pseudo' => 'X'], ['avatar' => 'licorne'], ['dateNaissance' => '2099-01-01'], ['dateNaissance' => '17/05/1990'],
            ['codePostal' => '<script>'], ['newsletter' => 'oui'], ['prenom' => str_repeat('a', 81)],
        ] as $donnees) {
            $r = $this->json('PATCH', '/api/visiteur/moi/profil', $donnees, $jeton);
            $this->assertSame([400, 'VALIDATION'], [$r['status'], $r['body']['code']], json_encode($donnees));
        }
    }

    public function testInviteEtSansJoueur(): void
    {
        $this->assertSame(401, $this->json('GET', '/api/visiteur/moi/profil')['status']);
        $this->assertSame(401, $this->json('PATCH', '/api/visiteur/moi/profil', ['pseudo' => 'Tom'])['status']);

        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Tom'])['body']['token'];
        $r = $this->json('PATCH', '/api/visiteur/moi/profil', ['pseudo' => 'Tommy', 'avatar' => 'vague'], $invite);
        $this->assertSame(['Tommy', 'vague', false, null], [$r['body']['pseudo'], $r['body']['avatar'], $r['body']['compte'], $r['body']['email']]);

        $r = $this->json('PATCH', '/api/visiteur/moi/profil', ['newsletter' => true], $invite);
        $this->assertSame([400, 'VALIDATION'], [$r['status'], $r['body']['code']], 'champs de compte refusés à un invité');
    }
}
