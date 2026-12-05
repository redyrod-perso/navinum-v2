<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\LaunchToken;
use App\Entity\ParcoursInteractif;
use App\Entity\Typologie;
use App\Entity\Visiteur;
use App\Entity\Xp;
use App\Portail\Niveaux;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** API du portail visiteur (#88) : catalogue, lancement d'une étape, progression du joueur. */
class PortailTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->retirerJeu();
        $this->chargerJeu();
    }

    protected function tearDown(): void
    {
        $this->retirerJeu();
        parent::tearDown();
    }

    private function json(string $methode, string $url, array $donnees = [], ?string $jeton = null): array
    {
        $this->client->jsonRequest($methode, $url, $donnees, $jeton ? ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton] : []);
        $r = $this->client->getResponse();

        return ['status' => $r->getStatusCode(), 'body' => json_decode((string) $r->getContent(), true)];
    }

    /** @return array<string, mixed> l'exposition du jeu de test dans le catalogue */
    private function expositionDeTest(): array
    {
        $catalogue = $this->json('GET', '/api/portail/catalogue')['body'];
        $trouvees = array_values(array_filter($catalogue['expositions'], static fn ($e) => 'Exposition de test' === $e['libelle']));
        $this->assertCount(1, $trouvees);

        return $trouvees[0];
    }

    public function testCatalogue(): void
    {
        $expo = $this->expositionDeTest();
        $this->assertResponseIsSuccessful();
        $this->assertResponseHeaderSame('Cache-Control', 'max-age=60, public');
        $this->assertMatchesRegularExpression('#^https?://[^/]+/medias/#', $expo['image'], 'adresse absolue');
        $this->assertSame('Musée de test (jeu minimal)', $expo['organisateur']);
        $this->assertSame('Parcours découverte (test)', $expo['parcours'][0]['libelle']);
        $etape = $expo['parcours'][0]['etapes'][0];
        $this->assertSame('Quiz multi-joueurs', $etape['interactif']['libelle']);
        $this->assertTrue($etape['lancable']);
        // Présentation de l'interactif au visiteur (#317) : texte court, texte complet (du manifeste), images
        $this->assertArrayHasKey('synopsis', $etape['interactif']);
        $this->assertStringStartsWith('Quiz à choix multiples', (string) $etape['interactif']['description']);
        $this->assertIsList($etape['interactif']['images']);

        // Exposition terminée : masquée
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->getRepository(Exposition::class)->findOneBy(['libelle' => 'Exposition de test'])->setEndAt(new \DateTime('-1 day'));
        $em->flush();
        $catalogue = $this->json('GET', '/api/portail/catalogue')['body'];
        $this->assertNotContains('Exposition de test', array_column($catalogue['expositions'], 'libelle'));
    }

    public function testLancerUneEtape(): void
    {
        $etapeId = $this->expositionDeTest()['parcours'][0]['etapes'][0]['id'];

        $sans = $this->json('POST', "/api/portail/etapes/$etapeId/lancer");
        $this->assertSame(201, $sans['status']);
        $this->assertMatchesRegularExpression('#^https?://[^/]+/interactifs/[0-9a-f-]{36}/index\.html\?nv=[a-f0-9]{48}$#', $sans['body']['url']);

        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Léa']);
        $avec = $this->json('POST', "/api/portail/etapes/$etapeId/lancer", [], $invite['body']['token']);
        $jeton = substr($avec['body']['url'], -48);
        $lancement = static::getContainer()->get(EntityManagerInterface::class)->getRepository(LaunchToken::class)->findOneBy(['token' => $jeton]);
        $this->assertSame($invite['body']['visiteur']['id'], $lancement->getVisiteur()->getId()->toRfc4122(), 'partie rattachée au joueur');
        $this->assertSame($etapeId, $lancement->getParcoursInteractif()->getId()->toRfc4122());

        foreach (['00000000-0000-0000-0000-000000000000', 'pas-un-uuid'] as $inconnu) {
            $r = $this->json('POST', "/api/portail/etapes/$inconnu/lancer");
            $this->assertSame([404, 'INTROUVABLE'], [$r['status'], $r['body']['code']]);
        }
    }

    /** #173 : interactif ouvert directement (sans ?nv=) → lancement créé à la volée pour remettre le joueur. */
    public function testLancerUnInteractifOuvertDirectement(): void
    {
        $etape = $this->expositionDeTest()['parcours'][0]['etapes'][0];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $interactifId = $em->find(ParcoursInteractif::class, $etape['id'])->getInteractif()->getId()->toRfc4122();

        $sans = $this->json('POST', "/api/portail/interactifs/$interactifId/lancer");
        $this->assertSame([401, 'NON_IDENTIFIE'], [$sans['status'], $sans['body']['code']], 'joueur obligatoire');

        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Noé']);
        $r = $this->json('POST', "/api/portail/interactifs/$interactifId/lancer", [], $invite['body']['token']);
        $this->assertSame(201, $r['status']);
        $this->assertMatchesRegularExpression('#^https?://[^/]+/interactifs/'.$interactifId.'/index\.html\?nv=[a-f0-9]{48}$#', $r['body']['url']);
        $lancement = $em->getRepository(LaunchToken::class)->findOneBy(['token' => substr($r['body']['url'], -48)]);
        $this->assertSame($invite['body']['visiteur']['id'], $lancement->getVisiteur()->getId()->toRfc4122(), 'joueur remis à l\'interactif');
        $this->assertNull($lancement->getParcoursInteractif(), 'sans étape');

        // L'interactif récupère le joueur par son lancement
        $contexte = $this->json('GET', '/api/launch/'.$lancement->getToken());
        $this->assertSame(200, $contexte['status']);
        $this->assertSame('Noé', $contexte['body']['visiteur']['pseudo'] ?? null);

        foreach (['00000000-0000-0000-0000-000000000000', 'pas-un-uuid'] as $inconnu) {
            $r = $this->json('POST', "/api/portail/interactifs/$inconnu/lancer", [], $invite['body']['token']);
            $this->assertSame([404, 'INTROUVABLE'], [$r['status'], $r['body']['code']]);
        }
    }

    public function testProgression(): void
    {
        $this->assertSame(401, $this->json('GET', '/api/visiteur/moi/progression')['status']);

        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Tom']);
        $jetonJoueur = $invite['body']['token'];
        $vide = $this->json('GET', '/api/visiteur/moi/progression', [], $jetonJoueur)['body'];
        $this->assertSame([0, 1, 0, 0, null], [$vide['totalXp'], $vide['niveau']['numero'], $vide['medailles'], $vide['etapesJouees'], $vide['reprendre']]);
        $this->assertSame([], $vide['xpParTypologie']);

        $etapeId = $this->expositionDeTest()['parcours'][0]['etapes'][0]['id'];
        $jouer = function (bool $terminer, int $score) use ($etapeId, $jetonJoueur): void {
            $url = $this->json('POST', "/api/portail/etapes/$etapeId/lancer", [], $jetonJoueur)['body']['url'];
            $lancement = substr($url, -48);
            $this->json('POST', "/api/launch/$lancement/events", ['type' => 'partie.started', 'payload' => []]);
            if ($terminer) {
                $this->json('POST', "/api/launch/$lancement/events", ['type' => 'partie.completed', 'payload' => ['score' => $score]]);
            }
        };

        // Partie commencée, pas finie : à reprendre
        $jouer(false, 0);
        $p = $this->json('GET', '/api/visiteur/moi/progression', [], $jetonJoueur)['body'];
        $this->assertSame('en_cours', $p['etapes'][$etapeId]['etat']);
        $this->assertSame($etapeId, $p['reprendre']['etape']);

        // Partie terminée ensuite : plus rien à reprendre, meilleur score retenu
        $jouer(true, 7);
        $jouer(true, 4);
        $p = $this->json('GET', '/api/visiteur/moi/progression', [], $jetonJoueur)['body'];
        $this->assertSame(['termine', 7, 3], [$p['etapes'][$etapeId]['etat'], $p['etapes'][$etapeId]['meilleurScore'], $p['etapes'][$etapeId]['parties']]);
        $this->assertSame(1, $p['etapesJouees']);
        $this->assertNull($p['reprendre']);
    }

    /** #150 : XP du joueur par typologie (bandeau des interactifs), du plus grand au plus petit. */
    public function testXpParTypologie(): void
    {
        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Zoé']);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $visiteur = $em->find(Visiteur::class, $invite['body']['visiteur']['id']);
        $s = bin2hex(random_bytes(3));
        $art = (new Typologie())->setLibelle('Art '.$s);
        $science = (new Typologie())->setLibelle('Science '.$s);
        $em->persist($art);
        $em->persist($science);
        foreach ([[$art, 10], [$science, 40], [$art, 5]] as [$typologie, $points]) {
            $em->persist((new Xp())->setVisiteur($visiteur)->setTypologie($typologie)->setScore($points));
        }
        $em->flush();

        $p = $this->json('GET', '/api/visiteur/moi/progression', [], $invite['body']['token'])['body'];
        $this->assertSame([['typologie' => 'Science '.$s, 'points' => 40], ['typologie' => 'Art '.$s, 'points' => 15]], $p['xpParTypologie']);
        $this->assertSame(55, $p['totalXp']);
    }

    /** @return iterable<array{int, int, int}> */
    public static function niveaux(): iterable
    {
        yield 'débutant' => [0, 1, 0];
        yield 'à mi-chemin du niveau 2' => [25, 1, 50];
        yield 'niveau 2 tout juste' => [50, 2, 0];
        yield 'niveau 3' => [240, 3, 60];
        yield 'dernier niveau' => [20000, \count(Niveaux::PALIERS), 100];
    }

    #[DataProvider('niveaux')]
    public function testNiveaux(int $xp, int $numero, int $pourcentage): void
    {
        $niveau = Niveaux::pour($xp);
        $this->assertSame([$numero, $pourcentage], [$niveau['numero'], $niveau['pourcentage']]);
    }
}
