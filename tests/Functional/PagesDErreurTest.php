<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Poste;
use App\Service\PosteCourant;
use App\Service\Postes;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\BrowserKit\Cookie;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Controller\ArgumentResolver;
use Symfony\Component\HttpKernel\Controller\ArgumentResolverInterface;
use Symfony\Component\HttpKernel\Exception\HttpException;

/** Pages d'erreur (#747), telles qu'un visiteur les voit : sans le mode de mise au point, qui montre la page de Symfony. */
final class PagesDErreurTest extends WebTestCase
{
    private const MESSAGE = 'Le chemin s\'arrête ici.';
    private const BOUTON = 'Revenir à l\'accueil';

    private ?string $base = null;

    protected function tearDown(): void
    {
        if (null !== $this->base) {
            $_ENV['DATABASE_URL'] = $_SERVER['DATABASE_URL'] = $this->base;
            $this->base = null;
        }
        parent::tearDown();
    }

    private function client(): KernelBrowser
    {
        $client = static::createClient(['debug' => false]);
        $client->disableReboot();

        return $client;
    }

    /** Plus aucune connexion à la base n'aboutit. */
    private function couperLaBase(): void
    {
        $this->base = $_SERVER['DATABASE_URL'] ?? $_ENV['DATABASE_URL'];
        $_ENV['DATABASE_URL'] = $_SERVER['DATABASE_URL'] = 'postgresql://absent:absent@127.0.0.1:1/absente?serverVersion=16';
    }

    /** La prochaine page demandée échoue avec ce code, avant son contrôleur. */
    private function echouer(int $code): void
    {
        static::getContainer()->set('argument_resolver', new class(500 === $code ? new \RuntimeException('détail secret') : new HttpException($code, 'détail secret')) implements ArgumentResolverInterface {
            public function __construct(private ?\Throwable $erreur)
            {
            }

            public function getArguments(Request $request, callable $controller, ?\ReflectionFunctionAbstract $reflector = null): array
            {
                [$erreur, $this->erreur] = [$this->erreur, null];

                return null === $erreur ? (new ArgumentResolver())->getArguments($request, $controller, $reflector) : throw $erreur;
            }
        });
    }

    /** Le message, le bouton, et rien d'autre à lire. */
    private function assertPageDuPortail(KernelBrowser $client, int $code): void
    {
        $this->assertResponseStatusCodeSame($code);
        $this->assertResponseHeaderSame('Content-Type', 'text/html; charset=UTF-8');
        $page = $client->getCrawler();
        $this->assertSame(self::MESSAGE, $page->filter('h1')->text());
        $this->assertSame(self::BOUTON, $page->filter('main a.nv-bouton')->text());
        $this->assertSame('/poste', $page->filter('main a.nv-bouton')->attr('href'), 'accueil de l\'écran du musée ; ailleurs, celui du portail');
        $this->assertSame(self::MESSAGE.' '.self::BOUTON, $page->filter('main')->text());
        $this->assertSame('noindex', $page->filter('meta[name=robots]')->attr('content'));
        $contenu = (string) $client->getResponse()->getContent();
        foreach (['détail secret', 'Symfony', 'Exception', 'Not Found', 'Forbidden'] as $absent) {
            $this->assertStringNotContainsString($absent, $contenu);
        }
        $this->assertDoesNotMatchRegularExpression('/\b'.$code.'\b/', $page->filter('body')->text().$page->filter('title')->text());
    }

    public function testAdresseInconnue(): void
    {
        $client = $this->client();
        $client->request('GET', '/adresse-secrete/perdue?cle=motcache');

        $this->assertPageDuPortail($client, 404);
        $this->assertStringNotContainsString('adresse-secrete', (string) $client->getResponse()->getContent());
        $this->assertStringNotContainsString('motcache', (string) $client->getResponse()->getContent());
        $toile = $client->getCrawler()->filter('canvas');
        $this->assertSame('true', $toile->attr('aria-hidden'), 'dessin décoratif');
        $this->assertSelectorNotExists('[data-poste]');
        $this->assertSelectorNotExists('dialog');
    }

    public function testExpositionRetiree(): void
    {
        $client = $this->client();
        $client->request('GET', '/expositions/jamais-ouverte');

        $this->assertPageDuPortail($client, 404);
        $this->assertStringNotContainsString('jamais-ouverte', (string) $client->getResponse()->getContent());
    }

    #[TestWith([403])]
    #[TestWith([405])]
    #[TestWith([410])]
    #[TestWith([429])]
    #[TestWith([500])]
    #[TestWith([503])]
    public function testMemePagePourToutesLesErreurs(int $code): void
    {
        $client = $this->client();
        $this->echouer($code);
        $client->request('GET', '/');

        $this->assertPageDuPortail($client, $code);
    }

    public function testPanneDeLaBase(): void
    {
        $this->couperLaBase();
        $client = $this->client();
        $client->getCookieJar()->set(new Cookie(PosteCourant::COOKIE, Postes::PREFIX.str_repeat('a', 64), secure: true));
        $client->request('GET', '/', server: ['HTTPS' => 'on']);

        $this->assertPageDuPortail($client, 500);
        $this->assertSelectorNotExists('script');
        $this->assertSelectorNotExists('[data-controller]');
        $this->assertFalse($client->getRequest()->hasSession() && $client->getRequest()->getSession()->isStarted());
    }

    /** L'écran du musée n'est pas reconnu sans la base : la page reste celle d'un autre écran. */
    public function testAdresseInconnueSansLaBase(): void
    {
        $this->couperLaBase();
        $client = $this->client();
        $client->getCookieJar()->set(new Cookie(PosteCourant::COOKIE, Postes::PREFIX.str_repeat('a', 64), secure: true));
        $client->request('GET', '/inconnue', server: ['HTTPS' => 'on']);

        $this->assertPageDuPortail($client, 404);
        $this->assertSelectorNotExists('[data-poste]');
    }

    /** Écran du musée : même page, où le badge et la fin de session d'un joueur parti marchent comme ailleurs (#5). */
    public function testSurUnEcranDuMusee(): void
    {
        $client = $this->client();
        $secret = Postes::PREFIX.bin2hex(random_bytes(32));
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist($this->poste($secret));
        $em->flush();
        $client->getCookieJar()->set(new Cookie(PosteCourant::COOKIE, $secret, secure: true));
        $client->request('GET', '/inconnue', server: ['HTTPS' => 'on']);

        $this->assertPageDuPortail($client, 404);
        $this->assertSelectorExists('body[data-poste][data-controller~="portail--poste"]');
        $this->assertResponseHeaderSame('Cache-Control', 'no-store, private');
    }

    /** @return iterable<string, array{string, array<string, string>}> */
    public static function demandesDApi(): iterable
    {
        yield 'sans préférence' => ['/api/inconnue', []];
        yield 'navigateur' => ['/api/inconnue', ['HTTP_ACCEPT' => 'text/html,application/xhtml+xml,*/*;q=0.8']];
        yield 'librairie' => ['/api/inconnue', ['HTTP_ACCEPT' => 'application/json']];
    }

    /** @param array<string, string> $entetes */
    #[DataProvider('demandesDApi')]
    public function testApiEnJson(string $adresse, array $entetes): void
    {
        $client = $this->client();
        $client->request('GET', $adresse, server: $entetes);

        $this->assertResponseStatusCodeSame(404);
        $this->assertJson((string) $client->getResponse()->getContent());
        $this->assertStringContainsString('json', (string) $client->getResponse()->headers->get('Content-Type'));
        $this->assertStringNotContainsString(self::MESSAGE, (string) $client->getResponse()->getContent());
    }

    public function testPanneDeLApiEnJson(): void
    {
        $client = $this->client();
        $this->echouer(500);
        $client->request('GET', '/api/portail/catalogue');

        $this->assertResponseStatusCodeSame(500);
        $this->assertJson((string) $client->getResponse()->getContent());
        $this->assertStringNotContainsString('détail secret', (string) $client->getResponse()->getContent());
    }

    #[TestWith(['/admin/inconnue', 404])]
    #[TestWith(['/login', 500])]
    public function testAdminAPart(string $adresse, int $code): void
    {
        $client = $this->client();
        if (500 === $code) {
            $this->echouer($code);
        }
        $client->request('GET', $adresse);

        $this->assertResponseStatusCodeSame($code);
        $this->assertSelectorNotExists('canvas');
        $this->assertSelectorNotExists('script');
        $this->assertSelectorExists('main.container a.btn[href="/admin"]');
        $contenu = (string) $client->getResponse()->getContent();
        $this->assertStringNotContainsString(self::MESSAGE, $contenu);
        $this->assertStringNotContainsString('inconnue', $contenu);
        $this->assertStringNotContainsString('détail secret', $contenu);
    }

    private function poste(string $secret): Poste
    {
        $suffixe = bin2hex(random_bytes(4));
        $exposition = (new Exposition())->setLibelle("Exposition $suffixe");
        static::getContainer()->get(EntityManagerInterface::class)->persist($exposition);

        return (new Poste())->setNom("Écran $suffixe")->setExposition($exposition)->setSecretHash(hash('sha256', $secret));
    }
}
