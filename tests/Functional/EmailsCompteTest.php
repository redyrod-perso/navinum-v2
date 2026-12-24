<?php

namespace App\Tests\Functional;

use App\Entity\Visiteur;
use App\Portail\Retour;
use App\Service\LienCompte;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Mailer\Event\MessageEvent;
use Symfony\Component\Mime\Email;
use Symfony\Component\Uid\Uuid;

/** E-mails des comptes visiteurs (#71) : vérification de l'adresse, mot de passe oublié. */
class EmailsCompteTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private string $email;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->email = 'lea.'.bin2hex(random_bytes(4)).'@exemple.test';
    }

    private function post(string $url, array $data, ?string $token = null): array
    {
        $this->client->jsonRequest('POST', $url, $data, $token ? ['HTTP_AUTHORIZATION' => 'Bearer '.$token] : []);
        $r = $this->client->getResponse();

        return ['status' => $r->getStatusCode(), 'body' => json_decode((string) $r->getContent(), true)];
    }

    private function visiteur(string $id): Visiteur
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->clear();

        return $em->getRepository(Visiteur::class)->find(Uuid::fromString($id));
    }

    private function inscrire(): array
    {
        $r = $this->post('/api/visiteur/inscription', ['conditionsAcceptees' => true, 'email' => $this->email, 'motDePasse' => 'secret-123', 'pseudo' => 'Léa']);
        $this->assertSame(201, $r['status']);

        return $r['body'];
    }

    /**
     * E-mails mis en file par la dernière requête. Depuis Symfony 8.2, assertQueuedEmailCount() et getMailerMessage()
     * comptent tous les e-mails du test (requêtes précédentes comprises) : l'écouteur du conteneur courant, lui, ne
     * voit que la dernière requête.
     *
     * @return list<Email>
     */
    private function emailsDeLaDerniereRequete(): array
    {
        $evenements = static::getContainer()->get('mailer.message_logger_listener')->getEvents()->getEvents();

        return array_values(array_map(static fn (MessageEvent $e) => $e->getMessage(), array_filter($evenements, static fn (MessageEvent $e): bool => $e->isQueued())));
    }

    private function assertEmailsDeLaDerniereRequete(int $nombre, string $message = ''): void
    {
        $this->assertCount($nombre, $this->emailsDeLaDerniereRequete(), $message);
    }

    private function dernierEmail(): Email
    {
        $emails = $this->emailsDeLaDerniereRequete();
        $this->assertNotEmpty($emails, 'aucun e-mail mis en file par la dernière requête');

        return $emails[0];
    }

    /** Lien (chemin) contenu dans le dernier e-mail mis en file pour l'envoi, et vérifie son destinataire. */
    private function lienDuDernierEmail(string $prefixe): string
    {
        $this->assertEmailsDeLaDerniereRequete(1);
        $email = $this->dernierEmail();
        $this->assertInstanceOf(Email::class, $email);
        $this->assertEmailAddressContains($email, 'to', $this->email);
        $this->assertMatchesRegularExpression('#https?://[^/]+('.preg_quote($prefixe, '#').'[A-Za-z0-9_.-]+)#', (string) $email->getTextBody());
        preg_match('#https?://[^/]+('.preg_quote($prefixe, '#').'[A-Za-z0-9_.-]+)#', (string) $email->getTextBody(), $m);
        $this->assertStringContainsString($m[1], (string) $email->getHtmlBody());
        // Habillage (#93) : logo et lien du site en adresses absolues (le gabarit peut être rendu par le worker)
        $this->assertMatchesRegularExpression('#<img src="https?://[^/"]+/theme/logo-96\.png"#', (string) $email->getHtmlBody());

        return $m[1];
    }

    public function testVerificationDeLAdresseALInscription(): void
    {
        $compte = $this->inscrire();
        $lien = $this->lienDuDernierEmail('/compte/email/');
        $this->assertNull($this->visiteur($compte['visiteur']['id'])->getEmailVerifieAt());

        $this->client->request('GET', $lien);
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('h1', 'Adresse confirmée');
        $this->assertNotNull($this->visiteur($compte['visiteur']['id'])->getEmailVerifieAt());

        // Lien réutilisé : sans effet (déjà vérifiée) ; l'API rend la même chose
        $jeton = substr($lien, \strlen('/compte/email/'));
        $this->assertSame(200, $this->post('/api/visiteur/email/verifier', ['jeton' => $jeton])['status']);

        // Compte vérifié : plus d'e-mail à la connexion
        $this->post('/api/visiteur/connexion', ['email' => $this->email, 'motDePasse' => 'secret-123']);
        $this->assertEmailsDeLaDerniereRequete(0);
    }

    public function testLiensRefuses(): void
    {
        $compte = $this->inscrire();
        $jeton = substr($this->lienDuDernierEmail('/compte/email/'), \strlen('/compte/email/'));
        $visiteur = $this->visiteur($compte['visiteur']['id']);
        $liens = static::getContainer()->get(LienCompte::class);

        $altere = substr($jeton, 0, -2).('AA' === substr($jeton, -2) ? 'BB' : 'AA');
        $expire = $liens->creer(LienCompte::VERIFICATION, $visiteur, time() - 49 * 3600);
        $autreType = $liens->creer(LienCompte::MOT_DE_PASSE, $visiteur);
        foreach ([$altere, $expire, $autreType, 'nimporte.quoi'] as $mauvais) {
            $r = $this->post('/api/visiteur/email/verifier', ['jeton' => $mauvais]);
            $this->assertSame([400, 'LIEN_COMPTE_INVALIDE'], [$r['status'], $r['body']['code']]);
        }
        $this->client->request('GET', '/compte/email/'.$expire);
        $this->assertResponseStatusCodeSame(400);
        $this->assertNull($this->visiteur($compte['visiteur']['id'])->getEmailVerifieAt());
    }

    public function testConnexionDUnCompteNonVerifieEtRenvoi(): void
    {
        $compte = $this->inscrire();
        $connexion = $this->post('/api/visiteur/connexion', ['email' => $this->email, 'motDePasse' => 'secret-123']);
        $this->lienDuDernierEmail('/compte/email/');

        $renvoi = $this->post('/api/visiteur/email/renvoyer', [], $connexion['body']['token']);
        $this->assertSame([202, false, true], [$renvoi['status'], $renvoi['body']['emailVerifie'], $renvoi['body']['envoye']]);
        $this->assertEmailsDeLaDerniereRequete(1);

        // Limite : 3 e-mails de vérification par 24 h et par compte (inscription comprise : celle-ci est la 4e)
        $renvoi = $this->post('/api/visiteur/email/renvoyer', [], $connexion['body']['token']);
        $this->assertFalse($renvoi['body']['envoye']);
        $this->assertEmailsDeLaDerniereRequete(0);

        $invite = $this->post('/api/visiteur/invite', ['pseudo' => 'Tom']);
        $this->assertSame(401, $this->post('/api/visiteur/email/renvoyer', [], $invite['body']['token'])['status'], 'réservé aux comptes');
        $this->assertNotNull($compte['visiteur']['id']);
    }

    public function testMotDePasseOublie(): void
    {
        $compte = $this->inscrire();
        $connexion = $this->post('/api/visiteur/connexion', ['email' => $this->email, 'motDePasse' => 'secret-123']);

        $existant = $this->post('/api/visiteur/mot-de-passe/oublie', ['email' => strtoupper($this->email)]);
        $lien = $this->lienDuDernierEmail('/compte/mot-de-passe/');
        $inconnu = $this->post('/api/visiteur/mot-de-passe/oublie', ['email' => 'inconnu.'.$this->email]);
        $this->assertEmailsDeLaDerniereRequete(0);
        $this->assertSame([202, $existant['body']], [$inconnu['status'], $inconnu['body']], 'même réponse : ne révèle pas les comptes existants');

        // Page du lien : formulaire, puis refus si les deux saisies diffèrent ou si le mot de passe est trop court
        $this->client->request('GET', $lien);
        $this->assertResponseIsSuccessful();
        $this->client->request('POST', $lien, ['motDePasse' => 'nouveau-456', 'confirmation' => 'autre-456']);
        $this->assertResponseStatusCodeSame(422);
        $this->client->request('POST', $lien, ['motDePasse' => 'court', 'confirmation' => 'court']);
        $this->assertResponseStatusCodeSame(422);

        $this->client->request('POST', $lien, ['motDePasse' => 'nouveau-456', 'confirmation' => 'nouveau-456']);
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('h1', 'Mot de passe changé');

        // Sessions révoquées, ancien mot de passe refusé, nouveau accepté, adresse tenue pour vérifiée
        $this->client->request('GET', '/api/visiteur/moi', server: ['HTTP_AUTHORIZATION' => 'Bearer '.$connexion['body']['token']]);
        $this->assertResponseStatusCodeSame(401);
        $this->assertSame(401, $this->post('/api/visiteur/connexion', ['email' => $this->email, 'motDePasse' => 'secret-123'])['status']);
        $this->assertSame(200, $this->post('/api/visiteur/connexion', ['email' => $this->email, 'motDePasse' => 'nouveau-456'])['status']);
        $this->assertNotNull($this->visiteur($compte['visiteur']['id'])->getEmailVerifieAt());

        // Lien à usage unique
        $this->client->request('GET', $lien);
        $this->assertResponseStatusCodeSame(400);
        $r = $this->post('/api/visiteur/mot-de-passe/reinitialiser', ['jeton' => substr($lien, \strlen('/compte/mot-de-passe/')), 'motDePasse' => 'encore-789']);
        $this->assertSame([400, 'LIEN_COMPTE_INVALIDE'], [$r['status'], $r['body']['code']]);
    }

    public function testRetourVersLInteractifApresLeNouveauMotDePasse(): void
    {
        $this->inscrire();
        $this->post('/api/visiteur/mot-de-passe/oublie', ['email' => $this->email, 'retour' => '/interactifs/demo/index.html?nv=abc']);
        $email = $this->dernierEmail();
        $this->assertMatchesRegularExpression('#/compte/mot-de-passe/[^?\s]+\?retour=/interactifs/demo/index\.html\?nv%3Dabc\s#', (string) $email->getTextBody());
        preg_match('#https?://[^/]+(/compte/mot-de-passe/\S+)#', (string) $email->getTextBody(), $m);

        $crawler = $this->client->request('POST', $m[1], ['motDePasse' => 'nouveau-456', 'confirmation' => 'nouveau-456']);
        $this->assertSame('/connexion?retour=/interactifs/demo/index.html?nv%3Dabc#connexion-compte', $crawler->selectLink('Se connecter')->attr('href'));

        // Adresse extérieure : ignorée (pas de redirection ouverte)
        $this->post('/api/visiteur/mot-de-passe/oublie', ['email' => $this->email, 'retour' => 'https://exemple.test/piege']);
        $this->assertStringNotContainsString('retour=', (string) $this->dernierEmail()->getTextBody());
        $retours = static::getContainer()->get(Retour::class);
        $interactifs = rtrim($_SERVER['INTERACTIFS_URL'], '/');
        $hote = (string) parse_url($interactifs, \PHP_URL_HOST);
        foreach (['https://exemple.test/piege', '//exemple.test/piege', 'javascript:alert(1)', '/\\exemple.test', '', null, ['/'], str_repeat('/a', 600),
            // Sous-domaine des interactifs (#118) : exactement son origine, rien d'approchant
            'https://'.$hote.'.exemple.test/', 'ftp://'.$hote.'/', 'http://pirate@'.$hote.'/', $interactifs.'.exemple.test/x', $interactifs.'/a b'] as $piege) {
            $this->assertNull($retours->nettoyer($piege), \is_string($piege) ? $piege : 'non textuel');
        }
        $this->assertSame('/interactifs/demo/index.html?nv=abc', $retours->nettoyer('/interactifs/demo/index.html?nv=abc'));
        $this->assertSame($interactifs.'/interactifs/demo/index.html?nv=abc', $retours->nettoyer($interactifs.'/interactifs/demo/index.html?nv=abc'));

        // E-mail de mot de passe oublié depuis un interactif du sous-domaine : le lien y ramène
        $this->post('/api/visiteur/mot-de-passe/oublie', ['email' => $this->email, 'retour' => $interactifs.'/interactifs/demo/index.html?nv=abc']);
        $this->assertMatchesRegularExpression('#\?retour=https?(:|%3A)//'.preg_quote($hote, '#').'#', (string) $this->dernierEmail()->getTextBody());
    }

    public function testReinitialisationParLApiEtLienExpire(): void
    {
        $compte = $this->inscrire();
        $visiteur = $this->visiteur($compte['visiteur']['id']);
        $liens = static::getContainer()->get(LienCompte::class);

        $expire = $liens->creer(LienCompte::MOT_DE_PASSE, $visiteur, time() - 3601);
        $r = $this->post('/api/visiteur/mot-de-passe/reinitialiser', ['jeton' => $expire, 'motDePasse' => 'nouveau-456']);
        $this->assertSame([400, 'LIEN_COMPTE_INVALIDE'], [$r['status'], $r['body']['code']]);

        $r = $this->post('/api/visiteur/mot-de-passe/reinitialiser', ['jeton' => $liens->creer(LienCompte::MOT_DE_PASSE, $visiteur), 'motDePasse' => 'court']);
        $this->assertSame([400, 'VALIDATION'], [$r['status'], $r['body']['code']]);

        $r = $this->post('/api/visiteur/mot-de-passe/reinitialiser', ['jeton' => $liens->creer(LienCompte::MOT_DE_PASSE, $visiteur), 'motDePasse' => 'nouveau-456']);
        $this->assertSame(200, $r['status']);
        $this->assertSame(200, $this->post('/api/visiteur/connexion', ['email' => $this->email, 'motDePasse' => 'nouveau-456'])['status']);
    }

    public function testLimiteDesDemandesParAdresse(): void
    {
        $this->inscrire();
        for ($i = 1; $i <= 4; ++$i) {
            $r = $this->post('/api/visiteur/mot-de-passe/oublie', ['email' => $this->email]);
            $this->assertSame(202, $r['status'], 'même réponse, même au-delà de la limite');
            $this->assertEmailsDeLaDerniereRequete($i <= 3 ? 1 : 0, 'au plus 3 e-mails par heure et par adresse');
        }
        $this->assertSame(400, $this->post('/api/visiteur/mot-de-passe/oublie', ['email' => 'pas-une-adresse'])['status']);
    }

    public function testLiensDesEmailsSurLAdresseDuSite(): void
    {
        $this->inscrire();
        $site = rtrim($_SERVER['NAVINUM_URL'], '/');

        // Requête reçue sous un autre nom d'hôte : le lien reste sur l'adresse publique du site
        $this->client->jsonRequest('POST', '/api/visiteur/mot-de-passe/oublie', ['email' => $this->email], ['HTTP_HOST' => 'autre-hote.test']);
        $this->assertResponseStatusCodeSame(202);
        $corps = (string) $this->dernierEmail()->getTextBody();
        $this->assertStringContainsString($site.'/compte/mot-de-passe/', $corps);
        $this->assertStringNotContainsString('autre-hote.test', $corps);
        $this->assertStringContainsString('<img src="'.$site.'/theme/logo-96.png"', (string) $this->dernierEmail()->getHtmlBody());
    }
}
