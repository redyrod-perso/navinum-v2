<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Entity\ReglagesPortail;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\ORM\EntityManagerInterface;
use DoctrineMigrations\Version20261225010000;
use PHPUnit\Framework\Attributes\DataProvider;
use Psr\Log\NullLogger;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** #313 : chaque exposition a son mode, en ligne ou sur place ; celui du portail reste celui des pages communes. */
final class ModeExpositionTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private string $s;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->s = bin2hex(random_bytes(4));
    }

    protected function tearDown(): void
    {
        $this->em()->clear();
        foreach ([Parcours::class, Exposition::class, Interactif::class] as $classe) {
            foreach ($this->em()->getRepository($classe)->createQueryBuilder('x')->where('x.libelle LIKE :s')->setParameter('s', '%'.$this->s)->getQuery()->getResult() as $entite) {
                $this->em()->remove($entite);
            }
            $this->em()->flush();
        }
        $this->em()->createQuery('DELETE FROM '.ReglagesPortail::class)->execute();
        parent::tearDown();
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private function portail(string $mode): void
    {
        $reglages = $this->em()->find(ReglagesPortail::class, ReglagesPortail::ID) ?? new ReglagesPortail();
        $this->em()->persist($reglages->setMode($mode));
        $this->em()->flush();
    }

    private function exposition(string $nom, ?string $mode = null): Exposition
    {
        $e = (new Exposition())->setLibelle("$nom {$this->s}")->setMode($mode);
        $this->em()->persist($e);
        $jeu = (new Interactif())->setLibelle("$nom jeu {$this->s}");
        $parcours = (new Parcours())->setLibelle("$nom parcours {$this->s}")->addExposition($e);
        $parcours->addInteractif($jeu); // sans jeu, elle n'aurait pas de page (#775)
        $this->em()->persist($jeu);
        $this->em()->persist($parcours);
        $this->em()->flush();

        return $e;
    }

    private function modeEnBase(string $id): string
    {
        return (string) $this->em()->getConnection()->fetchOne('SELECT mode FROM exposition WHERE id = ?', [$id]);
    }

    private function modeDeLaPage(string $adresse): string
    {
        $crawler = $this->client->request('GET', $adresse);
        $this->assertResponseIsSuccessful();

        return json_decode((string) $crawler->filter('body')->attr('data-reglages'), true)['mode'];
    }

    public function testSansModeCeluiDuPortailALaCreation(): void
    {
        $enLigne = $this->exposition('Sans réglage');
        $this->assertSame('en_ligne', $enLigne->getMode());
        $this->portail('sur_place');
        $this->assertSame('sur_place', $this->exposition('Portail sur place')->getMode());
        $this->assertSame('en_ligne', $this->exposition('Choisi', 'en_ligne')->getMode(), 'un mode choisi est gardé');
        $this->assertSame('en_ligne', $this->modeEnBase((string) $enLigne->getId()), 'régler le portail ne change pas les expositions existantes');

        // Vidé (API) : celui du portail, jamais une erreur de la base
        $enLigne->setMode(null);
        $this->em()->flush();
        $this->assertSame('sur_place', $this->modeEnBase((string) $enLigne->getId()));
    }

    public function testFormulaire(): void
    {
        $this->portail('sur_place');
        $this->login($this->client);
        $crawler = $this->client->request('GET', '/admin/expositions/new');
        $form = $crawler->filter('form[name="exposition"]')->form(['exposition[libelle]' => "Neuve {$this->s}"]);
        $this->assertSame('sur_place', $form['exposition[mode]']->getValue(), 'mode du portail proposé');
        $this->assertSelectorTextContains('#exposition_mode_help', 'Réglages › Portail');
        $this->client->submit($form);
        $this->assertResponseRedirects();
        $id = (string) $this->em()->getRepository(Exposition::class)->findOneBy(['libelle' => "Neuve {$this->s}"])->getId();
        $this->assertSame('sur_place', $this->modeEnBase($id));

        $crawler = $this->client->request('GET', "/admin/expositions/$id/edit");
        $this->client->submit($crawler->filter('form[name="exposition"]')->form(['exposition[mode]' => 'en_ligne']));
        $this->assertResponseRedirects();
        $this->assertSame('en_ligne', $this->modeEnBase($id));
    }

    /** @return iterable<string, array{?string}> */
    public static function modesRefuses(): iterable
    {
        yield 'inconnu' => ['ailleurs'];
        yield 'aucun' => [null];
    }

    #[DataProvider('modesRefuses')]
    public function testModeRefuseDansLeFormulaire(?string $mode): void
    {
        $id = (string) $this->exposition('Expo', 'sur_place')->getId();
        $this->login($this->client);
        $valeurs = $this->client->request('GET', "/admin/expositions/$id/edit")->filter('form[name="exposition"]')->form()->getPhpValues();
        $valeurs['exposition'] = array_filter(['mode' => $mode] + $valeurs['exposition'], static fn ($v) => null !== $v);
        $this->client->request('POST', "/admin/expositions/$id/edit", $valeurs);
        $this->assertResponseStatusCodeSame(422);
        $this->assertSame('sur_place', $this->modeEnBase($id));
    }

    /** Deux expositions de modes différents : chaque page a le sien, l'accueil suit chaque scène, les pages communes le portail. */
    public function testDeuxExpositionsDeModesDifferents(): void
    {
        $modes = ['en_ligne' => $this->exposition('Chez soi', 'en_ligne'), 'sur_place' => $this->exposition('Au musée', 'sur_place')];
        foreach (['en_ligne', 'sur_place'] as $portail) {
            $this->portail($portail);
            foreach ($modes as $mode => $e) {
                $this->assertSame($mode, $this->modeDeLaPage('/expositions/'.$e->getSlug()), "portail $portail");
            }
            foreach (['/', '/profil', '/en-ce-moment'] as $commune) {
                $this->assertSame($portail, $this->modeDeLaPage($commune), $commune);
            }
            $crawler = $this->client->request('GET', '/');
            foreach ($modes as $mode => $e) {
                $scene = $crawler->filter('.portail-scene[data-exposition="'.$e->getId().'"]');
                $this->assertSame($mode, $scene->attr('data-mode'));
                $this->assertSame($mode, $scene->filter('[data-lieu="exposition:'.$e->getId().'"]')->attr('data-mode'), 'phrase de présence');
            }
        }

        $lieux = json_decode((string) $this->client->request('GET', '/en-ce-moment')->filter('[data-controller="portail--en-ce-moment"]')->attr('data-portail--en-ce-moment-lieux-value'), true);
        $this->client->request('GET', '/api/portail/catalogue');
        $catalogue = array_column(json_decode((string) $this->client->getResponse()->getContent(), true)['expositions'], 'mode', 'id');
        foreach ($modes as $mode => $e) {
            $this->assertSame($mode, $lieux['modes'][(string) $e->getId()], 'filtre de « En ce moment »');
            $this->assertSame($mode, $catalogue[(string) $e->getId()]);
        }
    }

    /** @return iterable<string, array{?string, string}> */
    public static function modesDuPortail(): iterable
    {
        yield 'jamais réglé' => [null, 'en_ligne'];
        yield 'en ligne' => ['en_ligne', 'en_ligne'];
        yield 'sur place' => ['sur_place', 'sur_place'];
    }

    /** Aller et retour, dans une transaction annulée : la base de test n'en garde rien. */
    #[DataProvider('modesDuPortail')]
    public function testMigrationReversible(?string $portail, string $attendu): void
    {
        require_once \dirname(__DIR__, 2).'/migrations/Version20261225010000.php';
        if (null !== $portail) {
            $this->portail($portail);
        }
        $id = (string) $this->exposition('Existante', 'en_ligne' === $attendu ? 'sur_place' : 'en_ligne')->getId();
        $base = $this->em()->getConnection();
        $base->beginTransaction();
        try {
            foreach (['down', 'up'] as $sens) {
                $migration = new Version20261225010000($base, new NullLogger());
                $migration->$sens(new Schema());
                foreach ($migration->getSql() as $requete) {
                    $base->executeStatement($requete->getStatement());
                }
                $colonnes = array_column($base->fetchAllAssociative("SELECT is_nullable FROM information_schema.columns WHERE table_name = 'exposition' AND column_name = 'mode'"), 'is_nullable');
                $this->assertSame('down' === $sens ? [] : ['NO'], $colonnes, $sens);
            }
            $this->assertSame($attendu, $this->modeEnBase($id));
        } finally {
            $base->rollBack();
        }
    }
}
