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
 * Éléments d'épreuve à activer par plusieurs joueurs (#258, `x-navinum.epreuve.conjoint`) : scénario « Les Archives
 * oubliées » (deux leviers à actionner ensemble pour ouvrir la crypte) et « appuyez ensemble » d'un quiz d'équipe.
 */
class PartieConjointTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private MockClock $horloge;
    private string $s;
    private Interactif $jeu;

    /** @var list<Update> */
    private array $publiees = [];

    /** Le pupitre se résout seul ; les leviers de la crypte exigent deux joueurs en 3 s. */
    private const MISSION = ['etapes' => [
        ['id' => 'pupitre', 'solution' => 'GUTENBERG', 'explication' => 'L\'imprimerie…'],
        ['id' => 'leviers', 'solution' => 'TIRER', 'explication' => 'La crypte s\'ouvre.', 'ensemble' => true],
    ]];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->horloge = new MockClock('2026-12-02 10:00:00 UTC');
        static::getContainer()->set('clock', $this->horloge);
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

    private function jeu(array $conjoint, array $mission = self::MISSION): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu = (new Interactif())->setLibelle('Archives '.$this->s)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => [
                'mode' => ['type' => 'string', 'default' => 'cooperatif'],
                'duree' => ['type' => 'integer', 'default' => 600],
                'mission' => ['type' => 'object', 'properties' => [
                    'etapes' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                        'id' => ['type' => 'string'],
                        'explication' => ['type' => 'string'],
                        'ensemble' => ['type' => 'boolean'],
                        'solution' => ['type' => 'string', 'x-navinum' => [
                            'secret' => true, 'verification' => ['type' => 'egalite'], 'revele' => ['explication'],
                            'epreuve' => ['conjoint' => $conjoint],
                        ]],
                    ]]],
                ]],
            ]]))
            ->setConfiguration(['mission' => $mission]);
        $em->persist($this->jeu);
        $em->flush();
    }

    private function appel(string $methode, string $url, ?string $joueur, ?array $data = null): array
    {
        $url .= (str_contains($url, '?') ? '&' : '?').'interactif='.$this->jeu->getId()->toRfc4122();
        $this->client->jsonRequest($methode, $url, $data ?? [], $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    /** Partie démarrée avec ces joueurs (le premier est l'hôte) ; renvoie son chemin. */
    private function partie(string ...$joueurs): string
    {
        $nom = 'Equipe '.$this->s;
        $this->appel('POST', '/api/session/create', $joueurs[0], ['playerName' => $joueurs[0], 'sessionId' => $nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $chemin = '/api/session/'.rawurlencode($nom);
        foreach (\array_slice($joueurs, 1) as $j) {
            $this->appel('POST', "$chemin/join", $j, ['playerName' => $j]);
        }
        $this->appel('POST', "$chemin/start", $joueurs[0], ['playerName' => $joueurs[0], 'epreuve' => '/mission/etapes']);
        $this->assertResponseIsSuccessful();

        return $chemin;
    }

    private function attendre(int $ms): void
    {
        $this->horloge->sleep($ms / 1000);
    }

    /** @return list<array> données des publications `epreuve.attente` */
    private function attentesPubliees(): array
    {
        $enveloppes = array_map(fn (Update $u) => json_decode($u->getData(), true), $this->publiees);

        return array_values(array_map(fn (array $e) => $e['donnees'], array_filter($enveloppes, fn (array $e) => 'epreuve.attente' === $e['type'])));
    }

    public function testScenarioArchivesOublieesDeuxLeviersActionnesEnsemble(): void
    {
        $this->jeu(['joueurs' => 2, 'fenetre' => 3000, 'champ' => 'ensemble']);
        $chemin = $this->partie('Alice', 'Bob');

        // Le pupitre n'est pas conjoint : réglé tout de suite
        $this->assertTrue($this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'gutenberg', 'element' => 0])['juste']);

        $this->publiees = [];
        $alice = $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'tirer', 'element' => 1]);
        $this->assertTrue($alice['juste']);
        $this->assertNull($alice['revele'], 'rien n\'est révélé tant que l\'élément n\'est pas trouvé');
        $this->assertSame(['index' => 1, 'joueur' => 'Alice', 'prets' => 1, 'requis' => 2, 'joueurs' => ['Alice'], 'compte' => true, 'expire' => $alice['attente']['expire']], $alice['attente']);
        $this->assertSame('playing', $alice['session']['status']);
        $this->assertSame([['index' => 1, 'joueur' => 'Alice', 'prets' => 1, 'requis' => 2, 'joueurs' => ['Alice'], 'compte' => true, 'expire' => $alice['attente']['expire']]], $this->attentesPubliees(), 'attente publiée à l\'équipe');

        $this->attendre(1500);
        $bob = $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => 'TIRER', 'element' => 1]);
        $this->assertTrue($bob['juste']);
        $this->assertSame(['explication' => 'La crypte s\'ouvre.'], $bob['revele']);
        $this->assertSame(2, $bob['attente']['prets']);
        $this->assertSame(['Alice', 'Bob'], $bob['attente']['joueurs']);
        $this->assertSame('finished', $bob['session']['status']);
        $this->assertSame('gagne', $bob['session']['epreuve']['resultat']);
    }

    public function testActivationHorsFenetreOubliee(): void
    {
        $this->jeu(['joueurs' => 2, 'fenetre' => 3000, 'champ' => 'ensemble']);
        $chemin = $this->partie('Alice', 'Bob');
        $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'tirer', 'element' => 1]);
        $this->attendre(3500);

        $bob = $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => 'tirer', 'element' => 1]);
        $this->assertSame(1, $bob['attente']['prets'], 'l\'activation d\'Alice est sortie de la fenêtre');
        $this->assertSame(['Bob'], $bob['attente']['joueurs']);
        $this->assertNull($bob['revele']);
        $this->assertSame('playing', $bob['session']['status']);
    }

    public function testMemeJoueurDeuxFoisNeCompteQuUneFoisDansUnGroupeComplet(): void
    {
        $this->jeu(['joueurs' => 2, 'fenetre' => 3000, 'champ' => 'ensemble']);
        $chemin = $this->partie('Alice', 'Bob');
        $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'tirer', 'element' => 1]);
        $this->attendre(2000);

        $encore = $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'tirer', 'element' => 1]);
        $this->assertFalse($encore['attente']['compte']);
        $this->assertSame(1, $encore['attente']['prets']);
        $this->assertSame('playing', $encore['session']['status']);
        $this->assertSame(0, $encore['session']['players'][0]['score']);
    }

    public function testSeulLeMemeJoueurCompteDeuxFoisAvecLeDelaiMinimal(): void
    {
        $this->jeu(['joueurs' => 2, 'fenetre' => 3000, 'delai' => 800, 'champ' => 'ensemble']);
        $chemin = $this->partie('Alice');
        $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'gutenberg', 'element' => 0]);
        $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'tirer', 'element' => 1]);

        $this->attendre(300);
        $tropTot = $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'tirer', 'element' => 1]);
        $this->assertFalse($tropTot['attente']['compte'], 'deux activations trop rapprochées : une seule compte');

        $this->attendre(600);
        $fin = $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'tirer', 'element' => 1]);
        $this->assertTrue($fin['attente']['compte']);
        $this->assertSame(['explication' => 'La crypte s\'ouvre.'], $fin['revele']);
        $this->assertSame('gagne', $fin['session']['epreuve']['resultat']);
    }

    public function testDepartDUnJoueurMieuxPlaceNeDecalePasLesActivations(): void
    {
        $this->jeu(['joueurs' => 2, 'fenetre' => 3000, 'champ' => 'ensemble']);
        $chemin = $this->partie('Alice', 'Bob', 'Chloe', 'David');
        $bob = $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => 'tirer', 'element' => 1]);
        $this->assertSame([['joueur' => 1, 'a' => $bob['attente']['expire'] - 3000]], $bob['session']['epreuve']['attentes'][1], 'état publié : le rang');
        $this->appel('POST', "$chemin/leave", 'Alice', ['playerName' => 'Alice']);

        // Bob a pris le rang d'Alice, et Chloe le sien : Bob ne compte pas deux fois…
        $encore = $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => 'tirer', 'element' => 1]);
        $this->assertFalse($encore['attente']['compte']);
        $this->assertSame([1, ['Bob']], [$encore['attente']['prets'], $encore['attente']['joueurs']]);
        $this->assertSame(0, $encore['session']['epreuve']['attentes'][1][0]['joueur'], 'son nouveau rang');

        // … et Chloe compte
        $chloe = $this->appel('POST', "$chemin/verifier", 'Chloe', ['reponse' => 'tirer', 'element' => 1]);
        $this->assertSame([2, ['Bob', 'Chloe'], true], [$chloe['attente']['prets'], $chloe['attente']['joueurs'], $chloe['attente']['compte']]);
        $this->assertSame(['explication' => 'La crypte s\'ouvre.'], $chloe['revele']);
        $this->assertSame(['Bob', 'Chloe'], $chloe['session']['epreuve']['resolus'][1]['participants']);
    }

    public function testActivationDUnJoueurPartiRetiree(): void
    {
        $this->jeu(['joueurs' => 2, 'fenetre' => 3000, 'champ' => 'ensemble']);
        // Départ pour de bon, puis page fermée (sa place est gardée, mais il n'est plus là)
        foreach ([[], ['revenir' => true]] as $n => $depart) {
            $this->s .= $n;
            $chemin = $this->partie('Alice', 'Bob', 'Chloe');
            $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'tirer', 'element' => 1]);
            $quitte = $this->appel('POST', "$chemin/leave", 'Alice', ['playerName' => 'Alice'] + $depart);
            $this->assertSame([], $quitte['session']['epreuve']['attentes']);

            $bob = $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => 'tirer', 'element' => 1]);
            $this->assertSame([1, ['Bob']], [$bob['attente']['prets'], $bob['attente']['joueurs']]);
            $this->assertNull($bob['revele']);
            $this->assertSame(2, $this->appel('POST', "$chemin/verifier", 'Chloe', ['reponse' => 'tirer', 'element' => 1])['attente']['prets']);
        }
    }

    public function testRetourApresRechargementLActivationCompteUneSeuleFois(): void
    {
        $this->jeu(['joueurs' => 2, 'fenetre' => 3000, 'champ' => 'ensemble']);
        $chemin = $this->partie('Alice', 'Bob', 'Chloe');
        $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => 'tirer', 'element' => 1]);
        $this->appel('POST', "$chemin/leave", 'Bob', ['playerName' => 'Bob', 'revenir' => true]);
        $retour = $this->appel('POST', "$chemin/join", 'Bob', ['playerName' => 'Bob', 'reprendre' => true]);
        $this->assertResponseIsSuccessful();
        $this->assertSame(1, $retour['session']['epreuve']['attentes'][1][0]['joueur']);

        $encore = $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => 'tirer', 'element' => 1]);
        $this->assertSame([false, 1], [$encore['attente']['compte'], $encore['attente']['prets']]);
        $this->assertSame(['Bob', 'Alice'], $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'tirer', 'element' => 1])['attente']['joueurs']);
    }

    public function testLIdentifiantDuVisiteurNEstJamaisPublie(): void
    {
        $this->jeu(['joueurs' => 2, 'fenetre' => 3000, 'champ' => 'ensemble']);
        $chemin = $this->partie('Alice', 'Bob');
        $this->publiees = [];
        $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'tirer', 'element' => 1]);
        $reponse = (string) $this->client->getResponse()->getContent();
        $lu = json_encode($this->appel('GET', $chemin, 'Bob'));
        $uuid = '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/';
        $interactif = $this->jeu->getId()->toRfc4122();
        $this->assertNotSame([], $this->publiees);
        foreach ([$reponse, (string) $lu, ...array_map(static fn (Update $u): string => (string) json_encode(json_decode($u->getData(), true)['donnees']), $this->publiees)] as $texte) {
            preg_match_all($uuid, $texte, $trouves);
            $this->assertSame([], array_values(array_diff($trouves[0], [$interactif])));
        }
    }

    public function testPartieTermineeAucuneActivationAcceptee(): void
    {
        $this->jeu(['joueurs' => 2, 'fenetre' => 3000, 'champ' => 'ensemble']);
        $chemin = $this->partie('Alice', 'Bob');
        $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'tirer', 'element' => 1]);
        $this->attendre(600 * 1000);

        $bob = $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => 'tirer', 'element' => 1]);
        $this->assertResponseStatusCodeSame(409);
        $this->assertSame('PARTIE_TERMINEE', $bob['code']);
        $etat = $this->appel('GET', $chemin, 'Alice');
        $this->assertSame('perdu', $etat['session']['epreuve']['resultat']);
    }

    public function testQuizDEquipeAppuyezEnsembleSurTousLesElementsEtReponseFausseComptee(): void
    {
        // Sans `champ` : tous les éléments sont conjoints ; trois joueurs requis
        $this->jeu(['joueurs' => 3, 'fenetre' => 2000], ['etapes' => [['id' => 'q1', 'solution' => 'Paris', 'explication' => 'Capitale.']]]);
        $chemin = $this->partie('Alice', 'Bob', 'Chloe');
        $faux = $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => 'Lyon', 'element' => 0]);
        $this->assertFalse($faux['juste']);
        $this->assertArrayNotHasKey('attente', $faux);
        $this->assertSame(1, $faux['session']['players'][1]['erreurs']);

        $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'paris', 'element' => 0]);
        $this->assertSame(2, $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => 'paris', 'element' => 0])['attente']['prets']);
        $chloe = $this->appel('POST', "$chemin/verifier", 'Chloe', ['reponse' => 'paris', 'element' => 0]);
        $this->assertSame('gagne', $chloe['session']['epreuve']['resultat']);
    }

    public function testOptionInvalideIgnoree(): void
    {
        $this->jeu(['joueurs' => 1, 'fenetre' => 3000]);
        $chemin = $this->partie('Alice', 'Bob');
        $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'gutenberg', 'element' => 0]);
        $leviers = $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'tirer', 'element' => 1]);
        $this->assertArrayNotHasKey('attente', $leviers);
        $this->assertSame('finished', $leviers['session']['status']);
    }
}
