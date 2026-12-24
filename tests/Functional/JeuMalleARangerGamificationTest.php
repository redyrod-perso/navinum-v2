<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Medaille;
use App\Entity\ParcoursInteractif;
use App\Tests\Traits\DatabaseTestTrait;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;

/**
 * « La malle à ranger » 3/3, partie 2 (#348) : XP et médailles déclarées dans le manifeste, avec le VRAI jeu de données.
 * Chaque joueur envoie `rangement.termine` à la fin ; le serveur reprend le résultat de la partie (`scoreSession`) :
 * caisses rangées par le joueur, caisses de l'équipe, erreurs, entrepôts tout rangés (`lotsTrouves`) et rangés sans
 * erreur (`lotsSansErreur`). Rien de ce que déclare le navigateur n'est cru.
 */
class JeuMalleARangerGamificationTest extends WebTestCase
{
    use DatabaseTestTrait;
    use JoueursTrait;

    private const ID = '61e70d90-0753-4ad6-933e-b3f9317c8944';
    private const MEDAILLES = ['Premier entrepôt', 'Du premier coup'];

    private KernelBrowser $client;
    private string $groupe;
    /** @var array<string, string> jeton de lancement par joueur (un lancement par appareil) */
    private array $lancements = [];
    /** @var list<array<string, mixed>> marchandises du placement (avec leur zone secrète, pour jouer juste) */
    private array $objets;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('clock', new MockClock('2026-12-08 10:00:00 UTC'));
        $this->chargerJeu('rangement-voyage');
        $this->groupe = 'Equipe '.bin2hex(random_bytes(4));

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $jeu = $em->find(Interactif::class, self::ID);
        $placement = $em->getRepository(ParcoursInteractif::class)->findOneBy(['interactif' => $jeu]);
        $this->objets = $placement->getEffectiveConfig()['objets'];
        foreach (['Alice', 'Bob'] as $joueur) {
            $lancement = new LaunchToken($jeu, $placement);
            $em->persist($lancement);
            $this->lancements[$joueur] = $lancement->getToken();
        }
        $em->flush(); // avant toute requête : chacune remet le gestionnaire d'entités à zéro
        foreach ($this->lancements as $joueur => $jeton) {
            $this->client->jsonRequest('POST', "/api/launch/$jeton/visiteur", [], $this->enTetesJoueur($this->client, $joueur));
            $this->assertResponseIsSuccessful();
        }
    }

    protected function tearDown(): void
    {
        try {
            // Les lancements du test d'abord : le retrait du jeu emporte ses placements
            static::getContainer()->get(EntityManagerInterface::class)->createQuery('DELETE FROM '.LaunchToken::class.' l WHERE l.token IN (:jetons)')
                ->setParameter('jetons', array_values($this->lancements))->execute();
            static::getContainer()->get(EntityManagerInterface::class)->clear();
            $this->retirerJeu('rangement-voyage');
        } finally {
            parent::tearDown();
        }
    }

    private function appel(string $action, string $joueur, array $data = []): array
    {
        $url = 'create' === $action ? '/api/session/create' : '/api/session/'.rawurlencode($this->groupe).'/'.$action;
        // Lancement du joueur : la configuration (zones secrètes) est celle du placement dans le parcours
        $this->client->jsonRequest('POST', $url, $data + ['playerName' => $joueur, 'launchToken' => $this->lancements[$joueur]], $this->enTetesJoueur($this->client, $joueur));
        $this->assertResponseIsSuccessful(json_encode($this->client->getResponse()->getContent()));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    /** Équipe Alice et Bob, partie démarrée comme le fait le jeu ; rend les lots tirés par le serveur. */
    private function demarrer(): array
    {
        $this->appel('create', 'Alice', ['sessionId' => $this->groupe]);
        $this->appel('join', 'Bob');

        return $this->appel('start', 'Alice', ['variante' => 'rangement', 'epreuve' => '/objets'])['session']['epreuve']['lots'];
    }

    /** Une caisse posée dans une zone : la bonne (`$juste`), ou une autre. */
    private function poser(string $joueur, int $rang, bool $juste = true): array
    {
        $zone = $this->objets[$rang]['zone'];
        if (!$juste) {
            $zone = array_values(array_filter(array_unique(array_column($this->objets, 'zone')), static fn (string $z): bool => $z !== $zone))[0];
        }
        $r = $this->appel('verifier', $joueur, ['reponse' => $zone, 'element' => $rang]);
        $this->assertSame($juste, $r['juste']);

        return $r;
    }

    /** Ce que le jeu envoie à la fin ; le navigateur peut mentir, le serveur reprend la partie. */
    private function fin(string $joueur): array
    {
        $this->client->jsonRequest('POST', "/api/launch/{$this->lancements[$joueur]}/events", ['type' => 'rangement.termine', 'payload' => [
            'groupe' => $this->groupe, 'joueur' => $joueur, 'score' => 99, 'erreurs' => 0, 'trouvesEquipe' => 12, 'lotsTrouves' => 3, 'lotsSansErreur' => 3,
        ]], $this->enTetesJoueur($this->client, $joueur));
        $this->assertResponseIsSuccessful();

        return json_decode((string) $this->client->getResponse()->getContent(), true)['gamification'];
    }

    /** @return list<string> */
    private static function medailles(array $gains): array
    {
        return array_map(static fn (array $m): string => $m['libelle'], $gains['medailles']);
    }

    /** @return list<int> points des gains d'XP, dans l'ordre des règles */
    private static function points(array $gains): array
    {
        return array_column($gains['xp'], 'points');
    }

    /**
     * Entrepôt 1 rangé avec une erreur de Bob, entrepôt 2 rangé sans erreur par Alice, entrepôt 3 : une caisse rangée,
     * le temps s'écoule, les autres sont passées (fin de la partie).
     */
    public function testDeuxEntrepotsRangesDontUnSansErreur(): void
    {
        $lots = $this->demarrer();
        [$a, $b, $c] = $lots[0]['elements'];
        $this->poser('Bob', $a, false);
        $this->poser('Alice', $a);
        $this->poser('Bob', $b);
        $this->poser('Bob', $c);
        foreach ($lots[1]['elements'] as $rang) {
            $this->poser('Alice', $rang);
        }
        [$d] = $lots[2]['elements'];
        $this->poser('Bob', $d);
        $fin = $this->appel('passer', 'Alice', ['elements' => \array_slice($lots[2]['elements'], 1)]);
        $this->assertSame('finished', $fin['session']['status']);

        // Équipe : 8 caisses rangées, 2 entrepôts tout rangés dont 1 sans erreur ; Alice 5 caisses, Bob 3 et 1 erreur
        $alice = $this->fin('Alice');
        $this->assertSame([8 * 5 + 5 * 10, 2 * 20, 20], self::points($alice), 'valeurs reprises de la partie, pas du navigateur');
        $this->assertSame([...self::MEDAILLES, 'En équipe'], self::medailles($alice));
        $bob = $this->fin('Bob');
        $this->assertSame([8 * 5 + 3 * 10 - 1 * 2, 2 * 20, 20], self::points($bob));
        $this->assertSame([...self::MEDAILLES, 'En équipe'], self::medailles($bob), 'médailles d\'équipe');

        // #577 : le même résultat envoyé de nouveau rend la réponse du premier envoi, sans rien compter de plus
        $this->assertSame($alice, $this->fin('Alice'));
        $this->assertSame($bob, $this->fin('Bob'));
    }

    /** Aucun entrepôt tout rangé : l'XP des caisses et le bonus « En équipe » (#502), aucune médaille d'entrepôt, malgré ce que déclare le navigateur. */
    public function testAucunEntrepotRangeNiXpDEntrepotNiMedaille(): void
    {
        $lots = $this->demarrer();
        [$a] = $lots[0]['elements'];
        $this->poser('Alice', $a, false);
        $this->poser('Alice', $a);
        $restants = array_values(array_diff(array_merge(...array_column($lots, 'elements')), [$a]));
        $this->assertSame('finished', $this->appel('passer', 'Bob', ['elements' => $restants])['session']['status']);

        $alice = $this->fin('Alice');
        $this->assertSame([1 * 5 + 1 * 10 - 1 * 2, 20], self::points($alice));
        $this->assertSame(['En équipe'], self::medailles($alice));
    }

    /** #502 : seul avec le robot, la partie ne se joue pas « en équipe » : ni bonus ni médaille. */
    public function testSeulAvecLeRobotPasDeBonusEnEquipe(): void
    {
        $this->appel('create', 'Alice', ['sessionId' => $this->groupe]);
        $session = $this->appel('start', 'Alice', ['variante' => 'rangement', 'epreuve' => '/objets'])['session'];
        $this->assertCount(1, $session['bots']);
        $lots = $session['epreuve']['lots'];
        foreach ($lots[0]['elements'] as $rang) {
            $this->poser('Alice', $rang);
        }
        $this->appel('passer', 'Alice', ['elements' => [...$lots[1]['elements'], ...$lots[2]['elements']]]);

        $alice = $this->fin('Alice');
        $this->assertSame([3 * 5 + 3 * 10, 1 * 20], self::points($alice));
        $this->assertSame(self::MEDAILLES, self::medailles($alice));
    }

    /**
     * #577 : le jeu affiche la fin, et envoie `rangement.termine`, dès que l'arbitre l'a écrite, parfois juste avant que
     * les caisses restantes soient passées et l'épreuve close : les points comptent, une fois.
     */
    public function testFinEnvoyeeJusteAvantLaClotureCompteUneFois(): void
    {
        $lots = $this->demarrer();
        foreach ($lots[0]['elements'] as $rang) {
            $this->poser('Alice', $rang);
        }
        $alice = $this->fin('Alice');
        $this->assertSame([3 * 5 + 3 * 10, 1 * 20, 20], self::points($alice), 'bonus « En équipe » compris (#502)');
        $this->assertSame($alice, $this->fin('Alice'));

        $restants = array_merge($lots[1]['elements'], $lots[2]['elements']);
        $this->assertSame('finished', $this->appel('passer', 'Bob', ['elements' => $restants])['session']['status']);
        $this->assertSame($alice, $this->fin('Alice'), 'épreuve close entre-temps');
        $this->assertSame([3 * 5, 1 * 20, 20], self::points($this->fin('Bob')), 'Bob, lui, a encore son résultat');
    }

    public function testMedaillesDuManifesteCreeesAvecLeJeu(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        foreach (self::MEDAILLES as $libelle) {
            $medaille = $em->getRepository(Medaille::class)->findOneBy(['libelle' => $libelle]);
            $this->assertNotNull($medaille, $libelle);
            $this->assertTrue($medaille->isUnique(), $libelle);
            $this->assertSame(self::ID, $medaille->getInteractif()?->getId()->toRfc4122(), "$libelle rattachée au jeu");
        }
    }
}
