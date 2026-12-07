<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

/**
 * Épreuve tirée par lots (#345) : scénario « La malle à ranger » (des objets à poser dans la bonne zone, tirés par
 * entrepôt ; les zones à poser sont les propositions du lot ; à la fin du temps, les objets restants sont passés).
 */
class PartieTirageTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private string $s;
    private Interactif $jeu;

    /** @var list<Update> */
    private array $publiees = [];

    /** Zones secrètes des objets : toutes différentes, pour savoir de quel objet vient une réponse. */
    private const ZONES = ['ZS-inde', 'ZS-chine', 'ZS-perou', 'ZS-egypte', 'ZS-grece', 'ZS-japon', 'ZS-mali', 'ZS-chili'];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('clock', new MockClock('2026-12-07 10:00:00 UTC'));
        static::getContainer()->set('mercure.hub.default', new MockHub(
            'http://hub.test/.well-known/mercure',
            new StaticTokenProvider('jwt'),
            function (Update $update): string {
                $this->publiees[] = $update;

                return 'id-'.\count($this->publiees);
            },
        ));
        $this->s = bin2hex(random_bytes(4));
    }

    private function jeu(array $epreuve, array $parLot = [2, 3]): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu = (new Interactif())->setLibelle('Malle '.$this->s)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => [
                'mode' => ['type' => 'string', 'default' => 'cooperatif'],
                'parEntrepot' => ['type' => 'array', 'items' => ['type' => 'integer']],
                'objets' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                    'nom' => ['type' => 'string'],
                    'fiche' => ['type' => 'string', 'x-navinum' => ['secret' => true]],
                    'zone' => ['type' => 'string', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'revele' => ['fiche', 'zone'], 'epreuve' => $epreuve]],
                ]]],
            ]]))
            ->setConfiguration([
                'parEntrepot' => $parLot,
                'objets' => array_map(static fn (string $zone, int $i): array => ['nom' => "Objet $i", 'fiche' => "FS-fiche-$i", 'zone' => $zone], self::ZONES, array_keys(self::ZONES)),
            ]);
        $em->persist($this->jeu);
        $em->flush();
    }

    private function appel(string $methode, string $url, ?string $joueur, ?array $data = null): array
    {
        $url .= (str_contains($url, '?') ? '&' : '?').'interactif='.$this->jeu->getId()->toRfc4122();
        $this->client->jsonRequest($methode, $url, $data ?? [], $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    /** @return array{0: string, 1: array} chemin de la partie et réponse du démarrage */
    private function partie(string ...$joueurs): array
    {
        $nom = 'Equipe '.$this->s;
        $this->appel('POST', '/api/session/create', $joueurs[0], ['playerName' => $joueurs[0], 'sessionId' => $nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $chemin = '/api/session/'.rawurlencode($nom);
        foreach (\array_slice($joueurs, 1) as $j) {
            $this->appel('POST', "$chemin/join", $j, ['playerName' => $j]);
        }

        return [$chemin, $this->appel('POST', "$chemin/start", $joueurs[0], ['playerName' => $joueurs[0], 'epreuve' => '/objets'])];
    }

    private function toutCeQuiEstSorti(): string
    {
        return implode("\n", array_map(fn (Update $u) => $u->getData(), $this->publiees));
    }

    public function testScenarioMalleARangerLotsTiresPropositionsPuisObjetsPassesALaFinDuTemps(): void
    {
        $this->jeu(['tirage' => ['lots' => '/parEntrepot', 'propositions' => true, 'distinct' => true], 'passer' => true]);
        [$chemin, $depart] = $this->partie('Alice', 'Bob');
        $this->assertResponseIsSuccessful();

        $epreuve = $depart['session']['epreuve'];
        $this->assertSame(5, $epreuve['total'], 'somme des lots');
        $this->assertTrue($epreuve['passer']);
        $this->assertSame([2, 3], array_map(static fn (array $lot): int => \count($lot['elements']), $epreuve['lots']));
        $tires = array_merge(...array_column($epreuve['lots'], 'elements'));
        $this->assertCount(5, array_unique($tires), 'sans remise');
        foreach ($epreuve['lots'] as $lot) {
            $attendues = array_map(static fn (int $i): string => self::ZONES[$i], $lot['elements']);
            sort($attendues);
            $propositions = $lot['propositions'];
            sort($propositions);
            $this->assertSame($attendues, $propositions, 'zones à poser : celles des objets du lot');
        }
        $horsPartie = array_values(array_diff(array_keys(self::ZONES), $tires));

        // Rien d'autre de secret : ni fiche, ni zone d'un objet non tiré, ni le lien objet → zone
        $sorti = json_encode($depart).$this->toutCeQuiEstSorti();
        $this->assertStringNotContainsString('FS-fiche', $sorti);
        foreach ($horsPartie as $i) {
            $this->assertStringNotContainsString(self::ZONES[$i], $sorti, 'zone d\'un objet non tiré');
        }

        // Un objet non tiré n'est pas de la partie : ni visé, ni trouvé par sa zone, ni passé, ni indice
        $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => self::ZONES[$horsPartie[0]], 'element' => $horsPartie[0]]);
        $this->assertResponseStatusCodeSame(400);
        $this->assertSame('VALIDATION', json_decode((string) $this->client->getResponse()->getContent(), true)['code']);
        $libre = $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => self::ZONES[$horsPartie[0]]]);
        $this->assertFalse($libre['juste'], 'sans élément visé : la zone d\'un objet non tiré ne désigne rien');
        $this->appel('POST', "$chemin/passer", 'Alice', ['elements' => [$horsPartie[0]]]);
        $this->assertResponseStatusCodeSame(400);

        // Bonne zone pour le premier objet : trouvé, fiche révélée
        [$premier, $deuxieme] = $epreuve['lots'][0]['elements'];
        $juste = $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => self::ZONES[$premier], 'element' => $premier]);
        $this->assertTrue($juste['juste']);
        $this->assertSame("FS-fiche-$premier", $juste['revele']['fiche']);

        // Fin du temps de l'entrepôt : l'arbitre passe les objets restants
        $passe = $this->appel('POST', "$chemin/passer", 'Alice', ['elements' => [$deuxieme, $premier]]);
        $this->assertResponseIsSuccessful();
        $this->assertSame([$deuxieme], $passe['passes'], 'un objet déjà trouvé n\'est pas passé');
        $this->assertSame(['fiche' => "FS-fiche-$deuxieme", 'zone' => self::ZONES[$deuxieme]], $passe['revele'][(string) $deuxieme]);
        $this->assertSame('Alice', $passe['session']['epreuve']['passes'][(string) $deuxieme]['joueur']);
        $this->assertSame([0, 1], array_column($passe['session']['players'], 'score'), 'passer ne rapporte rien');
        $this->assertSame('playing', $passe['session']['status']);
        $this->assertTrue($this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => self::ZONES[$deuxieme], 'element' => $deuxieme])['deja']);

        $fin = $this->appel('POST', "$chemin/passer", 'Bob', ['elements' => $epreuve['lots'][1]['elements']]);
        $this->assertSame('finished', $fin['session']['status'], 'tous les objets tirés réglés');
        $this->assertSame('perdu', $fin['session']['epreuve']['resultat'], 'des objets passés : pas tout trouvé');
        $this->assertCount(1, $fin['session']['epreuve']['resolus']);
        $this->assertCount(4, $fin['session']['epreuve']['passes']);
        $this->appel('POST', "$chemin/passer", 'Alice', ['elements' => [$premier]]);
        $this->assertResponseStatusCodeSame(409);
    }

    public function testPasserRefuseSansLOptionOuMalForme(): void
    {
        $this->jeu(['tirage' => ['lots' => [3]]]);
        [$chemin, $depart] = $this->partie('Alice');
        $this->assertSame(3, $depart['session']['epreuve']['total']);
        $this->assertArrayNotHasKey('propositions', $depart['session']['epreuve']['lots'][0], 'propositions seulement si demandées');
        $rang = $depart['session']['epreuve']['lots'][0]['elements'][0];

        $refus = $this->appel('POST', "$chemin/passer", 'Alice', ['elements' => [$rang]]);
        $this->assertResponseStatusCodeSame(409);
        $this->assertSame('CONFLIT', $refus['code']);

        $this->s .= 'b';
        $this->jeu(['passer' => true]);
        [$chemin] = $this->partie('Alice');
        foreach ([[], ['elements' => []], ['elements' => 'tout'], ['elements' => ['1']], ['elements' => [99]]] as $corps) {
            $this->appel('POST', "$chemin/passer", 'Alice', $corps);
            $this->assertResponseStatusCodeSame(400, json_encode($corps));
        }
        $this->appel('POST', "$chemin/passer", 'Intrus', ['elements' => [0]]);
        $this->assertResponseStatusCodeSame(403);
        $sansTirage = $this->appel('POST', "$chemin/passer", 'Alice', ['elements' => [7]]);
        $this->assertSame([7], $sansTirage['passes'], 'sans tirage, tous les éléments sont joués');
        $this->assertSame(8, $sansTirage['session']['epreuve']['total']);
        $this->assertArrayNotHasKey('lots', $sansTirage['session']['epreuve']);
    }

    public function testTirageImpossibleLaPartieNeDemarrePas(): void
    {
        $this->jeu(['tirage' => ['lots' => '/parEntrepot']], [5, 4]);
        [, $refus] = $this->partie('Alice');
        $this->assertResponseStatusCodeSame(400);
        $this->assertSame('VALIDATION', $refus['code']);
        $this->assertStringContainsString('Tirage impossible', $refus['error']);
    }
}
