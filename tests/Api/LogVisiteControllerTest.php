<?php

namespace App\Tests\Api;

use ApiPlatform\Symfony\Bundle\Test\ApiTestCase;
use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LogVisite;
use App\Entity\Visiteur;
use App\Service\LogVisiteService;

/**
 * Routes historiques du journal des visites : fermées par défaut (`ROLE_ADMIN`). Ni un anonyme ni un visiteur ne les
 * lisent ; la logique du calcul est couverte par `tests/Unit/Service/LogVisiteServiceTest.php`.
 */
class LogVisiteControllerTest extends ApiTestCase
{
    // Comportement explicite (défaut futur d'API Platform 5) : le noyau démarre avec chaque client de test
    protected static ?bool $alwaysBootKernel = true;

    private const EMAIL = 'compte.journal@exemple.test';

    private Visiteur $visiteur;
    private Exposition $exposition;
    private Interactif $interactif;

    protected function setUp(): void
    {
        parent::setUp();
        $em = static::getContainer()->get('doctrine')->getManager();
        $em->getConnection()->executeStatement('TRUNCATE TABLE log_visite, visiteur, interactif, exposition CASCADE');

        // Un compte (e-mail, mot de passe) qui a le meilleur score : rien de lui ne doit sortir
        $this->visiteur = (new Visiteur())->setPseudoSon('Léa')->setIsAnonyme(false)->setEmail(self::EMAIL)
            ->setPasswordSon('$2y$04$empreinte.de.test.qui.ne.doit.jamais.sortir');
        $this->exposition = (new Exposition())->setLibelle('Expo '.uniqid());
        $this->interactif = (new Interactif())->setLibelle('Interactif '.uniqid());
        $log = (new LogVisite())->setVisiteur($this->visiteur)->setExposition($this->exposition)
            ->setInteractif($this->interactif)->setScore(500)->setScoreControle(true)->setStartAt(new \DateTime());
        foreach ([$this->visiteur, $this->exposition, $this->interactif, $log] as $entite) {
            $em->persist($entite);
        }
        $em->flush();
    }

    /** @return list<string> */
    private function routes(): array
    {
        $v = $this->visiteur->getId();

        return [
            '/api/log_visite/total?visiteur_id='.$v,
            '/api/log_visite/visiteurExpositions?visiteur_id='.$v,
            '/api/log_visite/visiteurInteractifsExposition?visiteur_id='.$v.'&exposition_id='.$this->exposition->getId(),
            '/api/log_visite/highScore',
            '/api/log_visite/highScore?visiteur_id='.$v,
        ];
    }

    public function testFermeesSansJeton(): void
    {
        $client = static::createClient();
        foreach ($this->routes() as $url) {
            $client->request('GET', $url);
            $this->assertResponseStatusCodeSame(401, $url);
            $this->assertStringNotContainsString(self::EMAIL, $client->getResponse()->getContent(false), $url);
        }
    }

    public function testFermeesAUnVisiteur(): void
    {
        $client = static::createClient();
        $client->request('POST', '/api/visiteur/invite', ['json' => ['pseudo' => 'Tom']]);
        $jeton = $client->getResponse()->toArray()['token'];

        foreach ($this->routes() as $url) {
            $client->request('GET', $url, ['headers' => ['Authorization' => 'Bearer '.$jeton]]);
            $this->assertResponseStatusCodeSame(403, $url);
            $this->assertStringNotContainsString(self::EMAIL, $client->getResponse()->getContent(false), $url);
        }
    }

    public function testMeilleurScoreSansDonneePersonnelle(): void
    {
        static::createClient();
        $service = static::getContainer()->get(LogVisiteService::class);

        // Filtre « comptes seulement » : la requête DQL est valide (le champ s'appelle is_anonyme)
        $resultat = $service->getHighScore($this->interactif->getId(), null, false);

        $this->assertSame(500, $resultat['highScore']);
        $this->assertSame(['id' => (string) $this->visiteur->getId(), 'pseudo' => 'Léa'], $resultat['visiteur']);
        $this->assertNull($service->getHighScore($this->interactif->getId(), null, true));
    }

    /** Requêtes sur la vraie base (DBAL 4, #168) : les identifiants sont comparés à des colonnes `uuid` PostgreSQL. */
    public function testRequetesDesExpositionsSurLaBase(): void
    {
        static::createClient();
        $service = static::getContainer()->get(LogVisiteService::class);
        $autre = \Symfony\Component\Uid\Uuid::v7();

        $this->assertSame([(string) $this->interactif->getId()], array_map('strval', $service->getVisiteurInteractifsExposition($this->visiteur->getId(), [$this->exposition->getId(), $autre])));
        $this->assertSame([], $service->getVisiteurInteractifsExposition($this->visiteur->getId(), [$autre]));
        $this->assertNotEmpty($service->getVisiteurExpositions($this->visiteur->getId()));
    }
}
