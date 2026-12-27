<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\MemoireJoueur;
use App\Service\DonneesPersonnelles;
use App\Service\MemoireJoueurs;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Mémoire du joueur par interactif (#176) : petit état JSON propre à un visiteur et à un interactif, lu et écrit par
 * le visiteur du jeton seulement, limité en taille, exporté et effacé avec ses données (RGPD).
 */
class MemoireJoueurTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private EntityManagerInterface $em;
    private Interactif $jeu;
    private Interactif $autreJeu;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
        $s = bin2hex(random_bytes(3));
        $this->jeu = (new Interactif())->setLibelle('Mémoire A '.$s);
        $this->autreJeu = (new Interactif())->setLibelle('Mémoire B '.$s);
        $this->em->persist($this->jeu);
        $this->em->persist($this->autreJeu);
        $this->em->flush();
    }

    private function json(string $methode, string $url, ?array $donnees = null, ?string $jeton = null): array
    {
        $entetes = $jeton ? ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton] : [];
        null === $donnees ? $this->client->request($methode, $url, [], [], $entetes) : $this->client->jsonRequest($methode, $url, $donnees, $entetes);
        $r = $this->client->getResponse();

        return ['status' => $r->getStatusCode(), 'body' => json_decode((string) $r->getContent(), true)];
    }

    private function invite(string $pseudo): string
    {
        return $this->json('POST', '/api/visiteur/invite', ['pseudo' => $pseudo])['body']['token'];
    }

    private function url(Interactif $jeu): string
    {
        return '/api/visiteur/moi/memoire/'.$jeu->getId()->toRfc4122();
    }

    public function testLireEcrireEffacer(): void
    {
        $jeton = $this->invite('Léa');
        $this->assertSame(['etat' => null, 'modifieeLe' => null], $this->json('GET', $this->url($this->jeu), null, $jeton)['body'], 'rien au départ');

        $ecrit = $this->json('PUT', $this->url($this->jeu), ['etat' => ['niveau' => 3, 'record' => 18600]], $jeton);
        $this->assertSame(200, $ecrit['status']);
        $this->assertSame(['niveau' => 3, 'record' => 18600], $ecrit['body']['etat']);
        $this->assertNotNull($ecrit['body']['modifieeLe']);

        $this->json('PUT', $this->url($this->jeu), ['etat' => ['niveau' => 4]], $jeton);
        $this->assertSame(['niveau' => 4], $this->json('GET', $this->url($this->jeu), null, $jeton)['body']['etat'], 'l’état est remplacé, pas fusionné');
        $this->assertSame(1, $this->em->getRepository(MemoireJoueur::class)->count(['interactif' => $this->jeu]), 'une seule mémoire par joueur et interactif');

        $this->assertSame(204, $this->json('DELETE', $this->url($this->jeu), null, $jeton)['status']);
        $this->assertNull($this->json('GET', $this->url($this->jeu), null, $jeton)['body']['etat']);
    }

    public function testChaqueJoueurEtChaqueInteractifOntLeurMemoire(): void
    {
        $lea = $this->invite('Léa');
        $tom = $this->invite('Tom');
        $this->json('PUT', $this->url($this->jeu), ['etat' => ['niveau' => 5]], $lea);

        $this->assertNull($this->json('GET', $this->url($this->jeu), null, $tom)['body']['etat'], 'un autre joueur ne voit pas la mémoire de Léa');
        $this->assertNull($this->json('GET', $this->url($this->autreJeu), null, $lea)['body']['etat'], 'un autre interactif non plus');
        $this->json('DELETE', $this->url($this->jeu), null, $tom);
        $this->assertSame(['niveau' => 5], $this->json('GET', $this->url($this->jeu), null, $lea)['body']['etat'], 'Tom ne peut pas effacer celle de Léa');
    }

    public function testErreurs(): void
    {
        $sans = $this->json('GET', $this->url($this->jeu));
        $this->assertSame([401, 'NON_IDENTIFIE'], [$sans['status'], $sans['body']['code']]);

        $jeton = $this->invite('Léa');
        foreach (['/api/visiteur/moi/memoire/pas-un-uuid', '/api/visiteur/moi/memoire/0190a0a0-0000-7000-8000-000000000000'] as $url) {
            $r = $this->json('GET', $url, null, $jeton);
            $this->assertSame([404, 'INTROUVABLE'], [$r['status'], $r['body']['code']], $url);
        }

        foreach ([[], ['etat' => 'texte'], ['etat' => [1, 2, 3]], ['etat' => ['grand' => str_repeat('x', MemoireJoueurs::TAILLE_MAX)]]] as $corps) {
            $r = $this->json('PUT', $this->url($this->jeu), $corps, $jeton);
            $this->assertSame([400, 'VALIDATION'], [$r['status'], $r['body']['code']], json_encode($corps));
        }
        $this->assertSame(200, $this->json('PUT', $this->url($this->jeu), ['etat' => []], $jeton)['status'], 'objet vide accepté');
    }

    /**
     * Règles dont dépend `api.dejaVu` de la librairie (#579, `octets()` dans DejaVu.js) : les clés vues sont une liste
     * à côté de l'état du jeu, et la taille est comptée sur le JSON de PHP (« é » = 6 octets, « / » = 2).
     */
    public function testClesVuesDeLaLibrairieEtTailleComptee(): void
    {
        $jeton = $this->invite('Léa');
        $etat = ['niveau' => 3, '_dejaVu' => ['aide:commandes', 'mission:été']];
        $this->json('PUT', $this->url($this->jeu), ['etat' => $etat], $jeton);
        $this->assertSame($etat, $this->json('GET', $this->url($this->jeu), null, $jeton)['body']['etat']);

        $juste = str_repeat('é/', intdiv(MemoireJoueurs::TAILLE_MAX - \strlen('{"t":""}'), 8));
        $this->assertSame(200, $this->json('PUT', $this->url($this->jeu), ['etat' => ['t' => $juste]], $jeton)['status']);
        $refus = $this->json('PUT', $this->url($this->jeu), ['etat' => ['t' => $juste.'é/']], $jeton);
        $this->assertSame([400, 'VALIDATION'], [$refus['status'], $refus['body']['code']]);
        $this->assertSame(['t' => $juste], $this->json('GET', $this->url($this->jeu), null, $jeton)['body']['etat'], 'l’état d’avant est gardé');
    }

    /** Limite annoncée aux jeux (#700) : 32 768 octets, à l'octet près. */
    public function testLimiteDe32Ko(): void
    {
        $jeton = $this->invite('Léa');
        $etat = static fn (int $octets) => ['etat' => ['t' => str_repeat('x', $octets - \strlen('{"t":""}'))]];
        $this->assertSame(200, $this->json('PUT', $this->url($this->jeu), $etat(32768), $jeton)['status']);
        $this->assertSame(400, $this->json('PUT', $this->url($this->jeu), $etat(32769), $jeton)['status']);
        $this->assertSame($etat(32768)['etat'], $this->json('GET', $this->url($this->jeu), null, $jeton)['body']['etat'], 'l’état d’avant est gardé');
    }

    public function testExporteeEtEffaceeAvecLeCompte(): void
    {
        $r = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Léa']);
        $jeton = $r['body']['token'];
        $this->json('PUT', $this->url($this->jeu), ['etat' => ['niveau' => 2]], $jeton);

        $export = $this->json('GET', '/api/visiteur/moi/export', null, $jeton)['body'];
        $this->assertSame([['interactif' => $this->jeu->getLibelle(), 'etat' => ['niveau' => 2]]],
            array_map(static fn (array $m) => ['interactif' => $m['interactif'], 'etat' => $m['etat']], $export['memoireDesInteractifs']));

        $visiteur = static::getContainer()->get(\App\Service\VisiteurToken::class)->resolve($jeton);
        static::getContainer()->get(DonneesPersonnelles::class)->supprimer($visiteur);
        $this->assertSame(0, $this->em->getRepository(MemoireJoueur::class)->count(['visiteur' => $visiteur]), 'effacée avec le compte');
    }
}
