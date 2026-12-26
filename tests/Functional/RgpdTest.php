<?php

namespace App\Tests\Functional;

use App\Entity\PageLegale;
use App\Entity\Visiteur;
use App\Entity\VisiteurAppareil;
use App\Entity\Webhook;
use App\Entity\WebhookEnvoi;
use App\Service\DonneesPersonnelles;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Uid\Uuid;

/** RGPD (#92) : pages légales, export, suppression du compte (anonymisation), purge automatique. */
class RgpdTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private EntityManagerInterface $em;
    private string $email;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
        $this->email = 'rgpd.'.bin2hex(random_bytes(4)).'@exemple.test';
    }

    private function json(string $methode, string $url, array $donnees = [], ?string $jeton = null): array
    {
        $this->client->jsonRequest($methode, $url, $donnees, $jeton ? ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton] : []);
        $r = $this->client->getResponse();

        return ['status' => $r->getStatusCode(), 'body' => json_decode((string) $r->getContent(), true), 'reponse' => $r];
    }

    private function compte(): array
    {
        $r = $this->json('POST', '/api/visiteur/inscription', ['email' => $this->email, 'motDePasse' => 'secret-123', 'pseudo' => 'Léa', 'conditionsAcceptees' => true]);
        $this->json('PATCH', '/api/visiteur/moi/profil', ['prenom' => 'Léa', 'ville' => 'Paris', 'newsletter' => true], $r['body']['token']);

        return $r['body'];
    }

    public function testExport(): void
    {
        $this->assertSame(401, $this->json('GET', '/api/visiteur/moi/export')['status']);
        $compte = $this->compte();
        $r = $this->json('GET', '/api/visiteur/moi/export', [], $compte['token']);
        $this->assertSame(200, $r['status']);
        $this->assertStringContainsString('attachment; filename="mes-donnees-navinum.json"', (string) $r['reponse']->headers->get('Content-Disposition'));
        $this->assertSame([$this->email, 'Paris', true], [$r['body']['profil']['email'], $r['body']['profil']['ville'], $r['body']['profil']['newsletter']]);
        $this->assertFalse($r['body']['profil']['montrerAuxAutres'], 'se montrer aux autres (#400) : dans l\'export, décochée par défaut');
        $this->assertNotNull($r['body']['compte']['conditionsAccepteesLe']);
        $this->assertCount(1, $r['body']['compte']['appareils']);
        $this->assertSame([], $r['body']['parties']);
    }

    public function testSuppressionDuCompte(): void
    {
        $compte = $this->compte();
        $this->em->persist(new Webhook('n8n rgpd', 'http://n8n.test/rgpd', ['visiteur.supprime'], 'whsec_test'));
        $this->em->flush();

        $sans = $this->json('DELETE', '/api/visiteur/moi', [], $compte['token']);
        $this->assertSame([400, 'VALIDATION'], [$sans['status'], $sans['body']['code']], 'confirmation exigée');
        $this->assertSame(204, $this->json('DELETE', '/api/visiteur/moi', ['confirmation' => 'SUPPRIMER'], $compte['token'])['status']);

        $this->em->clear();
        $visiteur = $this->em->getRepository(Visiteur::class)->find(Uuid::fromString($compte['visiteur']['id']));
        $this->assertSame([null, null, null, null, false, DonneesPersonnelles::PSEUDO_SUPPRIME, false],
            [$visiteur->getEmail(), $visiteur->getPasswordSon(), $visiteur->getPrenom(), $visiteur->getVille(), (bool) $visiteur->getHasNewsletter(), $visiteur->getPseudoSon(), $visiteur->isActive()]);
        $this->assertSame(0, $this->em->getRepository(VisiteurAppareil::class)->count(['visiteur' => $visiteur, 'revokedAt' => null]), 'appareils révoqués');

        $this->assertSame(401, $this->json('GET', '/api/visiteur/moi/profil', [], $compte['token'])['status'], 'session révoquée');
        $this->assertSame(401, $this->json('POST', '/api/visiteur/connexion', ['email' => $this->email, 'motDePasse' => 'secret-123'])['status']);
        $nouveau = $this->json('POST', '/api/visiteur/inscription', ['email' => $this->email, 'motDePasse' => 'secret-456', 'conditionsAcceptees' => true]);
        $this->assertSame(201, $nouveau['status'], 'adresse libérée');

        // L'envoi de CE visiteur (d'autres tests suppriment aussi des comptes) : son identifiant, rien d'autre
        $envois = array_filter($this->em->getRepository(WebhookEnvoi::class)->findBy(['evenement' => 'visiteur.supprime']),
            static fn (WebhookEnvoi $e) => ($e->getDonnees()['visiteur']['id'] ?? null) === $compte['visiteur']['id']);
        $this->assertNotEmpty($envois, 'n8n prévenu');
        $this->assertSame(['visiteur' => ['id' => $compte['visiteur']['id']]], reset($envois)->getDonnees(), 'sans donnée personnelle');
    }

    public function testSuppressionEffaceTousLesChampsPersonnels(): void
    {
        // Visiteur dont tous les champs (y compris ceux de l'ancien modèle de données) sont remplis
        $visiteur = (new Visiteur())->setEmail('complet-'.bin2hex(random_bytes(3)).'@exemple.test')->setPasswordSon(bin2hex(random_bytes(8)))
            ->setPrenom('Léa')->setNom('Martin')->setDateNaissance(new \DateTimeImmutable('2000-01-01'))->setGenre('femme')
            ->setAdresse('1 rue du Musée')->setCodePostal('75001')->setVille('Paris')->setNumMobile('0600000000')
            ->setUrlAvatar('/medias/a.webp')->setAvatarReglages(['v' => 1, 'visage' => 'rond'])->setHasPhoto(true)->setFacebookId('fb')->setGoogleId('g')->setTwitterId('tw')
            ->setFlickrId('fl')->setDailymotionId('dm')->setHasNewsletter(true)->setMontrerAuxAutres(true)->setPseudoSon('Léa')->setIsAnonyme(false)
            ->setConditionsAccepteesAt(new \DateTimeImmutable())->setEmailVerifieAt(new \DateTimeImmutable());
        $this->em->persist($visiteur);
        $this->em->flush();

        $export = static::getContainer()->get(DonneesPersonnelles::class)->exporter($visiteur);
        $this->assertSame('femme', $export['profil']['genre'], 'genre (#669) : avec le profil');
        $this->assertSame(['adresse' => '1 rue du Musée', 'telephone' => '0600000000'],
            array_intersect_key($export['autresDonnees'], ['adresse' => 1, 'telephone' => 1]));
        $this->assertCount(5, $export['autresDonnees']['identifiantsReseauxSociaux']);

        static::getContainer()->get(DonneesPersonnelles::class)->supprimer($visiteur);
        $this->em->clear();
        $supprime = $this->em->getRepository(Visiteur::class)->find($visiteur->getId());

        // Seuls restent ces champs (aucun n'identifie la personne) ; tout autre champ, actuel ou futur, doit être vide
        $gardes = ['id', 'type', 'is_active', 'is_tosync', 'createdAt', 'updatedAt', 'is_anonyme', 'pseudo_son'];
        $meta = $this->em->getClassMetadata(Visiteur::class);
        foreach ($meta->getFieldNames() as $champ) {
            if (!\in_array($champ, $gardes, true)) {
                $this->assertContains($meta->getFieldValue($supprime, $champ), [null, false, ''], "champ « $champ » non effacé");
            }
        }
        foreach ($meta->getAssociationNames() as $relation) {
            $valeur = $meta->getFieldValue($supprime, $relation);
            $this->assertTrue(null === $valeur || (is_countable($valeur) && 0 === \count($valeur)), "relation « $relation » non effacée");
        }
        $this->assertSame(DonneesPersonnelles::PSEUDO_SUPPRIME, $supprime->getPseudoSon());
    }

    public function testPurgeDesInvitesInactifsEtDesJournaux(): void
    {
        $vieux = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Ancien'])['body']['visiteur']['id'];
        $recent = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Recent'])['body']['visiteur']['id'];
        $il_y_a_2_ans = new \DateTimeImmutable('-2 years');
        $this->em->createQuery('UPDATE '.Visiteur::class.' v SET v.createdAt = :d WHERE v.id = :id')->setParameter('d', $il_y_a_2_ans)->setParameter('id', Uuid::fromString($vieux), 'uuid')->execute();
        $this->em->createQuery('UPDATE '.VisiteurAppareil::class.' a SET a.lastSeenAt = :d WHERE a.visiteur = :id')->setParameter('d', $il_y_a_2_ans)->setParameter('id', Uuid::fromString($vieux), 'uuid')->execute();

        $webhook = new Webhook('n8n purge', 'http://n8n.test/purge', ['visiteur.modifie'], 'whsec_test');
        $this->em->persist($webhook);
        $ancienEnvoi = (new WebhookEnvoi($webhook, 'visiteur.modifie', []))->setCreatedAt(new \DateTimeImmutable('-200 days'));
        $this->em->persist($ancienEnvoi);
        $this->em->flush();
        $ancienId = $ancienEnvoi->getId();

        $donnees = static::getContainer()->get(DonneesPersonnelles::class);
        $simulation = $donnees->purger(simuler: true);
        $this->assertGreaterThanOrEqual(1, $simulation['invites']);
        $this->em->clear();
        $this->assertTrue($this->em->getRepository(Visiteur::class)->find(Uuid::fromString($vieux))->isActive(), 'simulation : rien de modifié');

        $donnees->purger();
        $this->em->clear();
        $this->assertFalse($this->em->getRepository(Visiteur::class)->find(Uuid::fromString($vieux))->isActive(), 'invité inactif anonymisé');
        $this->assertTrue($this->em->getRepository(Visiteur::class)->find(Uuid::fromString($recent))->isActive(), 'invité récent conservé');
        $this->assertNull($this->em->find(WebhookEnvoi::class, $ancienId), 'journal ancien supprimé');
    }

    public function testPagesLegales(): void
    {
        $this->client->request('GET', '/confidentialite');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('article', 'sera publié ici');

        $this->login($this->client);
        $crawler = $this->client->request('GET', '/admin/pages-legales/conditions');
        $this->client->submit($crawler->selectButton('Enregistrer')->form(['contenu' => "## Objet\n\nJouez **librement**.\n\n<script>alert(1)</script>\n\n[piège](javascript:alert(1))"]));
        $this->assertResponseRedirects('/admin/pages-legales');

        $crawler = $this->client->request('GET', '/conditions');
        $this->assertSelectorTextContains('article h2', 'Objet');
        $this->assertSelectorTextContains('article strong', 'librement');
        $html = $crawler->filter('article')->html();
        $this->assertStringNotContainsString('<script>', $html, 'HTML saisi échappé');
        $this->assertStringNotContainsString('href="javascript:', $html, 'lien dangereux refusé');
        $this->assertSelectorExists('footer a[href="/confidentialite"]');
        $this->assertSame(1, $this->em->getRepository(PageLegale::class)->count(['code' => 'conditions']));
    }
}
