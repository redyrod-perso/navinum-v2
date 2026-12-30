<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Media;
use App\Entity\Parcours;
use App\Entity\ReglagesPortail;
use App\Entity\User;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\DomCrawler\Crawler;

/** Page du portail dans l'admin (#820) : ce qu'elle montre, « Mettre en ligne » d'un coup, l'aperçu. Le script : portail-admin.test.cjs. */
final class PageDuPortailTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private string $s;
    /** @var array<string, string> */
    private array $id = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->em()->getConnection()->beginTransaction();
        // Seules les expositions du test : l'ordre et « une seule exposition » se lisent sur tout le portail
        $this->em()->createQuery('UPDATE '.Exposition::class." e SET e.end_at = '2001-01-01'")->execute();
        $this->em()->createQuery('DELETE FROM '.ReglagesPortail::class)->execute();
        $this->s = bin2hex(random_bytes(4));
        $jeu = (new Interactif())->setLibelle("Jeu $this->s");
        $media = (new Media())->setFichier("portail-$this->s.webp")->setTypeMime('image/webp')->setTaille(1)->setNomOriginal('x.webp')->setTitre('X');
        $this->em()->persist($jeu);
        $this->em()->persist($media);
        foreach (['A' => 1, 'B' => 2, 'C' => 3, 'vide' => 4, 'finie' => 2] as $nom => $ordre) {
            $e = (new Exposition())->setLibelle("$nom $this->s")->setOrdre($ordre)->setMode('en_ligne')->setLogo('B' === $nom ? null : $media->getAdresse());
            if ('finie' === $nom) {
                $e->setEndAt(new \DateTimeImmutable('2001-01-01'));
            }
            $this->em()->persist($e);
            if ('vide' !== $nom) {
                $p = (new Parcours())->setLibelle("P$nom $this->s")->addExposition($e);
                $p->addInteractif($jeu);
                $this->em()->persist($p);
            }
            $this->id[$nom] = $e->getId()->toRfc4122();
        }
        $this->em()->flush();
        $this->em()->clear();
        $this->login($this->client);
    }

    protected function tearDown(): void
    {
        $connexion = $this->em()->getConnection();
        while ($connexion->isTransactionActive()) {
            $connexion->rollBack();
        }
        parent::tearDown();
        unset($this->client);
    }

    public function testLaPageDonneLesExpositionsDansLOrdre(): void
    {
        ['page' => $page] = $this->ouvrir();
        $this->assertSame([$this->id['A'], $this->id['B'], $this->id['C'], $this->id['vide']], array_column($page['expositions'], 'id'));
        $this->assertGreaterThanOrEqual(1, $page['terminees']);
        $this->assertSame([1, 1, 1, 0], array_column($page['expositions'], 'jeux'));
        $this->assertSame([true, false], array_column(\array_slice($page['expositions'], 0, 2), 'scene_reglable'), 'sans image : pas de couleur à régler');
        $this->assertSame(["Jeu $this->s"], $page['expositions'][0]['sans_borne'], 'dit avant même de choisir « sur place »');
        $this->assertSame(['en_ligne', ''], [$page['mode'], $page['presence']['musee']['un']]);
    }

    public function testToutEstMisEnLigneDUnCoup(): void
    {
        $page = $this->publier([
            'ordre' => [$this->id['C'], $this->id['vide'], $this->id['A'], $this->id['B']],
            'mode' => 'sur_place',
            'presence' => ['musee' => ['plusieurs' => '{n} curieux']],
            'expositions' => [
                $this->id['A'] => ['question' => ' Pourquoi ? ', 'reponse' => 'Parce que.', 'synopsis' => ' Un mot ', 'mode' => 'sur_place', 'couleur' => '#5cc2b5', 'forme' => 'globe'],
                $this->id['B'] => ['visible' => false],
            ],
        ])['page'];
        $this->assertSame([$this->id['C'], $this->id['vide'], $this->id['A'], $this->id['B']], array_column($page['expositions'], 'id'));
        $a = $this->expo('A');
        $this->assertSame(['Pourquoi ?', 'Parce que.', 'Un mot', 'sur_place'], [$a->getQuestion(), $a->getReponse(), $a->getSynopsis(), $a->getMode()]);
        // La scène tirée de l'image devient une scène composée, avec la même image
        $this->assertSame(['sol' => ['image' => $a->getLogo()], 'couleur' => '#5cc2b5', 'forme' => 'globe'], $a->getScene());
        $this->assertTrue($this->expo('B')->isEnPreparation());
        $crawler = $this->client->request('GET', '/');
        $this->assertSame([$this->id['C'], $this->id['A']], $this->scenes($crawler));
        $reglages = json_decode((string) $crawler->filter('body')->attr('data-reglages'), true);
        $this->assertSame(['sur_place', '{n} curieux'], [$reglages['mode'], $reglages['presence']['en_ligne']['musee']['plusieurs']]);
        // Couleur du thème : le reste de la scène est gardé
        $this->publier(['expositions' => [$this->id['A'] => ['couleur' => null]]]);
        $this->assertSame(['sol' => ['image' => $a->getLogo()], 'forme' => 'globe'], $this->expo('A')->getScene());
    }

    public function testUneErreurEmpecheTout(): void
    {
        $refus = $this->publier([
            'ordre' => [$this->id['C'], $this->id['A'], $this->id['B'], $this->id['vide']],
            'presence' => ['musee' => ['un' => 'Quelqu\'un']],
            'expositions' => [$this->id['A'] => ['question' => 'Pourquoi ?'], $this->id['C'] => ['synopsis' => 'Neuf', 'question' => str_repeat('x', 151), 'reponse' => 'y']],
        ], 422);
        $this->assertSame([$this->id['A'].'.reponse', $this->id['C'].'.question', 'presence.musee.un'], array_keys($refus['erreurs']));
        $this->em()->clear();
        $this->assertNull($this->expo('C')->getSynopsis());
        $this->assertSame([$this->id['A'], $this->id['B'], $this->id['C']], \array_slice(array_column($this->ouvrir()['page']['expositions'], 'id'), 0, 3));
        $this->assertSame(0, $this->em()->getRepository(ReglagesPortail::class)->count([]));
    }

    /** @return iterable<string, array{callable(array<string, string>): array<mixed>}> */
    public static function malFormes(): iterable
    {
        yield 'clé inconnue' => [static fn (): array => ['titre' => 'x']];
        yield 'champ inconnu' => [static fn (array $id): array => ['expositions' => [$id['A'] => ['libelle' => 'x']]]];
        yield 'exposition terminée' => [static fn (array $id): array => ['expositions' => [$id['finie'] => ['synopsis' => 'x']]]];
        yield 'exposition inconnue' => [static fn (): array => ['expositions' => ['x' => ['synopsis' => 'x']]]];
        yield 'mauvais type' => [static fn (array $id): array => ['expositions' => [$id['A'] => ['visible' => '0']]]];
        yield 'texte attendu' => [static fn (array $id): array => ['expositions' => [$id['A'] => ['synopsis' => ['x']]]]];
        yield 'mode inconnu' => [static fn (array $id): array => ['expositions' => [$id['A'] => ['mode' => 'ailleurs']]]];
        yield 'mode du portail inconnu' => [static fn (): array => ['mode' => 'ailleurs']];
        yield 'lieu inconnu' => [static fn (): array => ['presence' => ['cave' => ['un' => '{n}']]]];
        yield 'ordre incomplet' => [static fn (array $id): array => ['ordre' => [$id['A'], $id['B']]]];
        yield 'ordre en double' => [static fn (array $id): array => ['ordre' => [$id['A'], $id['A'], $id['B'], $id['C']]]];
        yield 'couleur' => [static fn (array $id): array => ['expositions' => [$id['A'] => ['couleur' => 'red;x']]]];
        yield 'forme' => [static fn (array $id): array => ['expositions' => [$id['A'] => ['forme' => 'cube']]]];
        yield 'scène sans image' => [static fn (array $id): array => ['expositions' => [$id['B'] => ['couleur' => '#5cc2b5']]]];
    }

    /** @param callable(array<string, string>): array<mixed> $changements */
    #[DataProvider('malFormes')]
    public function testCeQuiNeSeReglePasIciEstRefuse(callable $changements): void
    {
        $this->publier($changements($this->id), 422);
        $this->apercu($changements($this->id), statut: 422);
    }

    public function testQuelquUnDAutreAChangeLePortail(): void
    {
        $etat = $this->ouvrir()['page']['etat'];
        $this->expo('A')->setSynopsis('Écrit ailleurs');
        $this->em()->flush();
        $refus = $this->publier(['expositions' => [$this->id['A'] => ['synopsis' => 'Le mien']]], 409, $etat);
        $this->assertSame('CONFLIT', $refus['code']);
        $this->assertSame('Écrit ailleurs', $refus['page']['expositions'][0]['synopsis']);
        $this->em()->clear();
        $this->assertSame('Écrit ailleurs', $this->expo('A')->getSynopsis());
    }

    public function testLApercuMontreLesChangementsSansRienEnregistrer(): void
    {
        $changements = [
            'ordre' => [$this->id['C'], $this->id['B'], $this->id['A'], $this->id['vide']],
            'presence' => ['musee' => ['plusieurs' => '{n} curieux']],
            'expositions' => [$this->id['A'] => ['question' => 'Pourquoi <b> ?', 'couleur' => '#d9a0e0'], $this->id['B'] => ['visible' => false]],
        ];
        $crawler = $this->apercu($changements, ['devant' => $this->id['A'], 'surprise' => '1', 'joueurs' => '1']);
        $this->assertSame([$this->id['C'], $this->id['A']], $this->scenes($crawler));
        $this->assertSame('Pourquoi <b> ?', $crawler->filter('.portail-question-texte')->text(), 'réponse encore vide : montrée quand même');
        $this->assertStringContainsString('#d9a0e0', (string) $crawler->filter('.portail-scene')->last()->attr('data-scene'));
        $body = $crawler->filter('body');
        $this->assertSame('portail--apercu', $body->attr('data-controller'), 'ni joueur, ni présence comptée');
        $this->assertSame($this->id['A'], $body->attr('data-apercu-devant'));
        $this->assertStringContainsString('{n} curieux', (string) $body->attr('data-reglages'));
        // La page d'une exposition, puis d'une exposition cachée : l'accueil
        $this->assertSame($this->id['A'], $this->apercu($changements, ['vue' => $this->id['A']])->filter('.portail-accueil--expo')->attr('data-exposition'));
        $this->assertCount(0, $this->apercu($changements, ['vue' => $this->id['B']])->filter('.portail-accueil--expo'));

        $this->em()->flush();
        $this->em()->clear();
        $this->assertSame([null, null, false], [$this->expo('A')->getQuestion(), $this->expo('A')->getScene(), $this->expo('B')->isEnPreparation()]);
        $this->assertSame(0, $this->em()->getRepository(ReglagesPortail::class)->count([]));
    }

    public function testUneSeuleExpositionOuAucune(): void
    {
        $cachees = static fn (string ...$ids): array => ['expositions' => array_fill_keys($ids, ['visible' => false])];
        $this->assertCount(1, $this->apercu($cachees($this->id['B'], $this->id['C']))->filter('.portail-accueil--expo'), 'le portail y mène directement');
        $this->assertStringContainsString('Aucune exposition', $this->apercu($cachees($this->id['A'], $this->id['B'], $this->id['C']))->filter('main')->text());
    }

    public function testReserveALAdministrateurEtAuJeton(): void
    {
        foreach (['/admin/portail/mettre-en-ligne', '/admin/portail/apercu'] as $adresse) {
            $this->client->request('POST', $adresse, ['_token' => 'faux', 'changements' => '{}']);
            $this->assertResponseStatusCodeSame(403, $adresse);
        }
        $this->login($this->client, User::ROLE_ORGANISATEUR);
        foreach (['/admin/portail/mettre-en-ligne', '/admin/portail/apercu'] as $adresse) {
            $this->client->request('POST', $adresse, ['changements' => '{}']);
            $this->assertResponseStatusCodeSame(403, $adresse);
        }
    }

    public function testLePlusLongMotRegleLaTailleDuNom(): void
    {
        $this->expo('A')->setLibelle('Les impressionnistes');
        $this->em()->flush();
        $this->assertStringContainsString('--portail-mot: 16', (string) $this->client->request('GET', '/')->filter('.portail-scene-nom')->first()->attr('style'));
    }

    /** @return array<string, mixed> */
    private function ouvrir(): array
    {
        $crawler = $this->client->request('GET', '/admin/portail');
        $this->assertResponseIsSuccessful();
        $this->assertCount(1, $crawler->filter('[data-secours] form[name="reglages_portail"]'), 'sans script : le formulaire');

        return json_decode((string) $crawler->filter('[data-portail]')->attr('data-portail'), true);
    }

    /**
     * @param array<mixed> $changements
     *
     * @return array<string, mixed>
     */
    private function publier(array $changements, int $statut = 200, ?string $etat = null): array
    {
        ['page' => $page, 'jeton' => $jeton] = $this->ouvrir();
        $this->client->request('POST', '/admin/portail/mettre-en-ligne', ['_token' => $jeton, 'etat' => $etat ?? $page['etat'], 'changements' => json_encode($changements)]);
        $this->assertResponseStatusCodeSame($statut);

        return json_decode((string) $this->client->getResponse()->getContent(), true);
    }

    /**
     * @param array<mixed>          $changements
     * @param array<string, string> $plus
     */
    private function apercu(array $changements, array $plus = [], int $statut = 200): Crawler
    {
        $jeton = $this->ouvrir()['jeton'];
        $crawler = $this->client->request('POST', '/admin/portail/apercu', ['_token' => $jeton, 'changements' => json_encode($changements)] + $plus + ['vue' => 'accueil']);
        $this->assertResponseStatusCodeSame($statut);

        return $crawler;
    }

    /** @return list<string> */
    private function scenes(Crawler $crawler): array
    {
        return $crawler->filter('.portail-scene[data-exposition]')->each(static fn (Crawler $c): string => (string) $c->attr('data-exposition'));
    }

    private function expo(string $nom): Exposition
    {
        return $this->em()->find(Exposition::class, $this->id[$nom]);
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }
}
