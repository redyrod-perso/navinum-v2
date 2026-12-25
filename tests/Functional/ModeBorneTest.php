<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\ReglagesPortail;
use App\Service\LaunchService;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

/** #313 : dans une exposition sur place, une étape s'ouvre toujours en mode borne ; en ligne, jamais. */
final class ModeBorneTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const BORNE = ['modeBorne' => ['type' => 'boolean', 'default' => false]];

    private KernelBrowser $client;
    private string $s;
    private int $jeux = 0;
    /** @var list<Update> */
    private array $publiees = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->s = bin2hex(random_bytes(4));
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), function (Update $update): string {
            $this->publiees[] = $update;

            return 'id-'.\count($this->publiees);
        }));
    }

    protected function tearDown(): void
    {
        try {
            $this->em()->clear();
            $this->em()->getConnection()->executeStatement('DELETE FROM exposition_parcours WHERE exposition_id IN (SELECT id FROM exposition WHERE libelle LIKE ?)', ['%'.$this->s]);
            foreach ([Exposition::class, Parcours::class, Interactif::class] as $classe) {
                $this->em()->createQuery("DELETE FROM $classe e WHERE e.libelle LIKE :s")->execute(['s' => '%'.$this->s]);
            }
        } finally {
            parent::tearDown();
        }
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private function exposition(string $nom, string $mode): Exposition
    {
        $e = (new Exposition())->setLibelle("$nom {$this->s}")->setMode($mode);
        $this->em()->persist($e);

        return $e;
    }

    /** Un jeu placé dans un parcours de ces expositions. */
    private function etape(array $proprietes, ?array $config, Exposition ...$expositions): ParcoursInteractif
    {
        $n = ++$this->jeux > 1 ? " n° {$this->jeux}" : '';
        $jeu = (new Interactif())->setLibelle("Jeu$n {$this->s}")->setEmplacement(Interactif::EMPLACEMENT_NAVINUM)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => ['duree' => ['type' => 'integer', 'default' => 10]] + $proprietes]));
        $parcours = (new Parcours())->setLibelle("Parcours$n {$this->s}");
        array_map($parcours->addExposition(...), $expositions);
        $etape = $parcours->addInteractif($jeu, $config);
        array_map($this->em()->persist(...), [$jeu, $parcours, $etape]);
        $this->em()->flush();

        return $etape;
    }

    /**
     * Relue : le gestionnaire d'entités est vidé après chaque appel.
     *
     * @template T of object
     *
     * @param T $entite
     *
     * @return T
     */
    private function relue(object $entite): object
    {
        return $this->em()->find($entite::class, $entite->getId());
    }

    /** Contexte reçu par le jeu, lancé depuis cette exposition. */
    private function contexte(?ParcoursInteractif $etape, ?Exposition $exposition = null, ?Interactif $jeu = null): array
    {
        $etape = null === $etape ? null : $this->relue($etape);
        $jeton = static::getContainer()->get(LaunchService::class)
            ->createToken(null === $jeu ? $etape->getInteractif() : $this->relue($jeu), $etape, null, null === $exposition ? null : $this->relue($exposition))->getToken();
        $this->client->request('GET', '/api/launch/'.$jeton);
        $this->assertResponseIsSuccessful();

        return json_decode((string) $this->client->getResponse()->getContent(), true);
    }

    /** Parcours partagé : la même étape est en borne ou non selon l'exposition d'où elle est lancée (#611). */
    public function testLExpositionDuLancementDecide(): void
    {
        $musee = $this->exposition('Au musée', ReglagesPortail::SUR_PLACE);
        $maison = $this->exposition('Chez soi', ReglagesPortail::EN_LIGNE);
        $this->em()->flush();
        // Déclaré ou non par le jeu, et quelle que soit la valeur enregistrée avant dans l'étape
        foreach ([[self::BORNE, true], [self::BORNE, false], [self::BORNE, null], [[], true], [[], null]] as [$proprietes, $ancien]) {
            $etape = $this->etape($proprietes, ['duree' => 5] + (null === $ancien ? [] : ['modeBorne' => $ancien]), $this->relue($musee), $this->relue($maison));
            foreach ([[$musee, 'sur_place', true], [$maison, 'en_ligne', false]] as [$exposition, $mode, $borne]) {
                $contexte = $this->contexte($etape, $exposition);
                $this->assertSame($mode, $contexte['exposition']['mode']);
                $this->assertSame($borne, $contexte['config']['modeBorne']);
                $this->assertSame(5, $contexte['config']['duree'], 'les autres réglages de l\'étape restent');
            }
        }
    }

    /** Changer le mode de l'exposition vaut aussitôt pour ses étapes. */
    public function testChangerLeModeDeLExposition(): void
    {
        $exposition = $this->exposition('Expo', ReglagesPortail::EN_LIGNE);
        $etape = $this->etape(self::BORNE, null, $exposition);
        $this->assertFalse($this->contexte($etape)['config']['modeBorne']);
        $this->relue($exposition)->setMode(ReglagesPortail::SUR_PLACE);
        $this->em()->flush();
        $this->assertTrue($this->contexte($etape)['config']['modeBorne']);
    }

    /** Hors exposition (« Aperçu » de l'admin, interactif ouvert seul) : le réglage de l'interactif. */
    public function testSansExpositionLeReglageDeLInteractif(): void
    {
        $etape = $this->etape(self::BORNE, ['modeBorne' => true]);
        $jeu = $etape->getInteractif();
        $this->assertFalse($this->contexte($etape)['config']['modeBorne'], 'la valeur de l\'étape n\'est plus lue');
        $this->relue($jeu)->setConfiguration(['modeBorne' => true]);
        $this->em()->flush();
        $this->assertTrue($this->contexte($etape)['config']['modeBorne']);
        $contexte = $this->contexte(null, null, $jeu);
        $this->assertNull($contexte['exposition']);
        $this->assertTrue($contexte['config']['modeBorne']);
    }

    /** Un réglage enregistré pendant une partie arrive aux deux publics, sans changer leur mode. */
    public function testConfigurationAChaudSelonLeMode(): void
    {
        $musee = $this->exposition('Au musée', ReglagesPortail::SUR_PLACE);
        $maison = $this->exposition('Chez soi', ReglagesPortail::EN_LIGNE);
        $etape = $this->etape(self::BORNE, null, $musee, $maison);
        $attendu = [];
        foreach ([[$musee, true], [$maison, false]] as [$exposition, $borne]) {
            $attendu[$this->contexte($etape, $exposition)['mercure']['topics']['config']] = $borne;
        }
        $this->assertCount(2, $attendu, 'un canal par mode');

        $this->publiees = [];
        static::getContainer()->get(LaunchService::class)->publishConfig($this->relue($etape));
        $recu = [];
        foreach ($this->publiees as $update) {
            $recu[$update->getTopics()[0]] = json_decode($update->getData(), true)['donnees']['config']['modeBorne'];
        }
        ksort($attendu);
        ksort($recu);
        $this->assertSame($attendu, $recu);
    }

    public function testLeReglageDisparaitDuFormulaireDeLEtape(): void
    {
        $this->login($this->client);
        $etape = $this->etape(self::BORNE, ['modeBorne' => true, 'duree' => 5], $this->exposition('Expo', ReglagesPortail::EN_LIGNE));
        $id = (string) $etape->getId();
        $url = '/admin/parcours/'.$etape->getParcours()->getId();
        $crawler = $this->client->request('GET', "$url/interactifs/$id/config");
        $this->assertResponseIsSuccessful();
        $this->assertSelectorNotExists('#config-anciens', 'ce n\'est pas un réglage inconnu à signaler');
        $this->assertStringNotContainsString('modeBorne', $crawler->filter('#config-donnees')->text());
        $affichee = $crawler->filter('#config-json')->text();
        $this->assertSame(['bandeau' => true, 'duree' => 5], json_decode($affichee, true));

        // Enregistrer l'étape telle quelle retire l'ancienne valeur
        $this->client->submit($crawler->filter('#config-form')->form(['config' => $affichee]));
        $this->assertResponseRedirects($url);
        $this->assertSame(['duree' => 5], $this->configEnBase($id));

        // Ancien export, ou JSON saisi à la main : accepté, sans effet, et dit
        $crawler = $this->client->request('GET', "$url/interactifs/$id/config");
        $this->client->submit($crawler->filter('#config-form')->form(['config' => (string) json_encode(['duree' => 6, 'modeBorne' => true])]));
        $this->assertResponseRedirects($url);
        $this->assertSame(['duree' => 6], $this->configEnBase($id));
        $this->client->followRedirect();
        $this->assertSelectorTextContains('.alert-info', 'il suit le mode de visite');

        // Page de l'interactif : le réglage reste, avec ce à quoi il sert
        $this->client->request('GET', '/admin/interactifs/'.$etape->getInteractif()->getId().'/configuration');
        $this->assertSelectorTextContains('#config-donnees', 'son mode de visite qui d');
    }

    private function configEnBase(string $etape): ?array
    {
        $this->em()->clear();

        return $this->em()->find(ParcoursInteractif::class, $etape)->getConfig();
    }

    /** Un jeu qui ne sait pas tourner sur une borne : prévenu partout, jamais bloqué. */
    public function testAvertissementSansBlocage(): void
    {
        $this->login($this->client);
        $expo = $this->exposition('Expo', ReglagesPortail::EN_LIGNE);
        $etape = $this->etape([], null, $expo);
        $parcours = '/admin/parcours/'.$etape->getParcours()->getId();
        $config = $parcours.'/interactifs/'.$etape->getId().'/config';
        $fiche = '/admin/expositions/'.$expo->getId().'/edit';
        $this->client->request('GET', $fiche);
        $this->assertSelectorNotExists('#sans-borne', 'en ligne : rien à signaler');
        $this->client->request('GET', $parcours);
        $this->assertSelectorNotExists('[data-sans-borne]');

        $crawler = $this->client->request('GET', $fiche);
        $this->client->submit($crawler->filter('form[name="exposition"]')->form(['exposition[mode]' => 'sur_place']));
        $this->assertResponseRedirects();
        $this->client->followRedirect();
        $this->assertSelectorTextContains('.alert-warning', "« Jeu {$this->s} » ne sait pas tourner sur un appareil partagé");
        $this->client->request('GET', $fiche);
        $this->assertSelectorTextContains('#sans-borne', "« Jeu {$this->s} »");
        foreach ([$parcours, $config] as $page) {
            $this->client->request('GET', $page);
            $this->assertSelectorTextContains('[data-sans-borne]', "« Expo {$this->s} » se visite sur place");
        }

        // Le jeu le déclare : plus d'avertissement
        $jeu = $this->em()->find(Interactif::class, $etape->getInteractif()->getId());
        $jeu->setVariable((string) json_encode(['type' => 'object', 'properties' => self::BORNE]));
        $this->em()->flush();
        foreach ([$parcours, $config] as $page) {
            $this->client->request('GET', $page);
            $this->assertSelectorNotExists('[data-sans-borne]');
        }
        $this->client->request('GET', $fiche);
        $this->assertSelectorNotExists('#sans-borne');
    }
}
