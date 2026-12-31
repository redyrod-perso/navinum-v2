<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Partie\Parties;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;

/**
 * Niveau de difficulté d'une partie (#571, `x-navinum.difficultes`) : `session.difficulte = { id, figee }`, celui par
 * défaut du placement à la création, réglé par l'hôte (`reglages`) tant qu'il n'est pas figé, même partie démarrée ;
 * figé à la première épreuve ou par `figer`. Jeu fictif à trois niveaux et à épreuves enchaînées.
 */
class PartieDifficulteTest extends WebTestCase
{
    use JoueursTrait;

    private const EPREUVE = '/enigmes';

    private KernelBrowser $client;
    private Interactif $jeu;
    private string $g;
    /** @var list<Update> */
    private array $publications = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), function (Update $u): string {
            $this->publications[] = $u;

            return 'id';
        }));
        $this->g = 'Niveaux '.bin2hex(random_bytes(4));
        $this->jeu = $this->jeu(true);
    }

    private function jeu(bool $niveaux, bool $enchainement = true): Interactif
    {
        $schema = [
            'type' => 'object',
            'x-navinum' => ['partie' => ['enchainement' => $enchainement]] + ($niveaux ? ['difficultes' => [
                'niveaux' => [['id' => 'doux', 'nom' => 'Doux'], ['id' => 'moyen', 'nom' => 'Moyen'], ['id' => 'corse', 'nom' => 'Corsé']],
                'defaut' => 'moyen',
            ]] : []),
            'properties' => ['enigmes' => ['type' => 'array', 'default' => [], 'items' => ['type' => 'object', 'properties' => [
                'code' => ['type' => 'string', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => ['partage' => true]]],
            ]]]],
        ];
        $jeu = (new Interactif())->setLibelle('Jeu à niveaux '.bin2hex(random_bytes(6)))->setVariable((string) json_encode($schema))
            ->setConfiguration(['enigmes' => [['code' => 'A']]]);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist($jeu);
        $em->flush();

        return $jeu;
    }

    /** Lancement depuis une étape dont la configuration est `$config`. */
    private function lancement(array $config): string
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist($parcours = (new Parcours())->setLibelle('Parcours '.$this->g));
        $em->persist($placement = (new ParcoursInteractif($parcours, $this->jeu))->setConfig($config));
        $em->persist($token = new LaunchToken($this->jeu, $placement));
        $em->flush();

        return $token->getToken();
    }

    private function appel(string $action, array $data = [], string $joueur = 'Léa', string $methode = 'POST'): array
    {
        $url = '/api/session/'.('create' === $action ? 'create' : rawurlencode($this->g).('' === $action ? '' : "/$action").'?interactif='.$this->jeu->getId()->toRfc4122());
        $this->client->jsonRequest($methode, $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true)];
    }

    /** Groupe Léa (hôte) + Tom, dans le lobby ; rend l'état vu par Tom. */
    private function groupe(array $source = []): array
    {
        $source = $source ?: ['interactif' => $this->jeu->getId()->toRfc4122()];
        $this->assertSame(200, $this->appel('create', ['playerName' => 'Léa', 'sessionId' => $this->g] + $source)['status']);
        $tom = $this->appel('join', ['playerName' => 'Tom'] + $source, 'Tom');
        $this->assertSame(200, $tom['status'], (string) json_encode($tom['body']));

        return $tom['body']['session'];
    }

    private function niveau(string $joueur = 'Tom'): ?array
    {
        return $this->appel('', [], $joueur, 'GET')['body']['session']['difficulte'] ?? null;
    }

    private function assertRefus(int $status, string $code, array $reponse, string $message = ''): void
    {
        $this->assertSame([$status, $code], [$reponse['status'], $reponse['body']['code'] ?? null], $message);
        $this->assertNotEmpty($reponse['body']['error']);
    }

    public function testLeNiveauDeDepartEstCeluiDuPlacementDeLHote(): void
    {
        $session = $this->groupe(['launchToken' => $this->lancement(['niveauxProposes' => ['doux', 'corse'], 'niveauParDefaut' => 'corse'])]);
        $this->assertSame(['id' => 'corse', 'figee' => false], $session['difficulte'], 'lu par le joueur qui rejoint');

        $this->assertRefus(400, 'DIFFICULTE_INVALIDE', $this->appel('reglages', ['difficulte' => 'moyen']), 'connu du jeu, pas proposé ici');
        $this->assertSame(['id' => 'doux', 'figee' => false], $this->appel('reglages', ['difficulte' => 'doux'])['body']['session']['difficulte']);
    }

    /** #760 : sans réglage, une étape déjà en ligne ne propose pas le niveau optionnel ajouté au jeu. */
    public function testNiveauOptionnelRefuseTantQueLEtapeNeLeProposePas(): void
    {
        $schema = json_decode((string) $this->jeu->getVariable(), true);
        $schema['x-navinum']['difficultes']['niveaux'][2]['optionnel'] = true;
        $this->jeu->setVariable((string) json_encode($schema));
        $this->groupe(['launchToken' => $this->lancement([])]);
        $this->assertRefus(400, 'DIFFICULTE_INVALIDE', $this->appel('reglages', ['difficulte' => 'corse']));

        $this->g .= ' bis';
        $this->jeu = static::getContainer()->get(EntityManagerInterface::class)->find(Interactif::class, $this->jeu->getId());
        $this->groupe(['launchToken' => $this->lancement(['niveauxProposes' => ['doux', 'moyen', 'corse']])]);
        $this->assertSame(['id' => 'corse', 'figee' => false], $this->appel('reglages', ['difficulte' => 'corse'])['body']['session']['difficulte']);
    }

    public function testSansLancementLeNiveauDeDepartEstCeluiDuManifeste(): void
    {
        $this->assertSame(['id' => 'moyen', 'figee' => false], $this->groupe()['difficulte']);
    }

    public function testLHoteRegleLeNiveauDansLeLobbyEtLeGroupeLeRecoit(): void
    {
        $this->groupe();
        $this->publications = [];
        $r = $this->appel('reglages', ['difficulte' => 'corse', 'options' => ['difficulte' => 'libre']]);
        $this->assertSame(200, $r['status']);
        $this->assertSame(['id' => 'corse', 'figee' => false], $r['body']['session']['difficulte']);
        $this->assertSame(['difficulte' => 'libre'], $r['body']['session']['options'], 'options libres : ni contrôlées, ni mêlées au niveau');

        $this->assertCount(1, $this->publications);
        $publie = json_decode($this->publications[0]->getData(), true);
        $this->assertSame('partie.etat', $publie['type']);
        $this->assertSame(['id' => 'corse', 'figee' => false], $publie['donnees']['session']['difficulte']);
        $this->assertSame(['id' => 'corse', 'figee' => false], $this->niveau());
    }

    public function testRefusSansRienChanger(): void
    {
        $this->groupe();
        $this->assertRefus(403, 'NON_LEADER', $this->appel('reglages', ['difficulte' => 'doux'], 'Tom'));
        $this->assertRefus(403, 'NON_LEADER', $this->appel('reglages', ['figer' => true], 'Tom'));
        $this->assertRefus(403, 'NON_AUTORISE', $this->appel('reglages', ['difficulte' => 'doux'], 'Zoé'));
        foreach (['inconnu', '', null, 1, true, ['doux']] as $invalide) {
            $this->assertRefus(400, 'DIFFICULTE_INVALIDE', $this->appel('reglages', ['difficulte' => $invalide, 'figer' => true]), (string) json_encode($invalide));
        }
        $this->assertRefus(400, 'VALIDATION', $this->appel('reglages', ['difficulte' => 'doux', 'figer' => 'oui']));
        $this->assertSame(['id' => 'moyen', 'figee' => false], $this->niveau(), 'un refus ne règle ni ne fige rien');

        // Partie démarrée : les droits restent les mêmes
        $this->appel('start');
        $this->assertRefus(403, 'NON_LEADER', $this->appel('reglages', ['difficulte' => 'doux'], 'Tom'));
    }

    public function testReglableApresLeDepartJusquAuGel(): void
    {
        $this->groupe();
        $depart = $this->appel('start', ['variante' => 'voyage']);
        $this->assertSame(['id' => 'moyen', 'figee' => false], $depart['body']['session']['difficulte'], 'sans épreuve, le départ ne fige rien');

        $r = $this->appel('reglages', ['difficulte' => 'doux']);
        $this->assertSame([200, ['id' => 'doux', 'figee' => false]], [$r['status'], $r['body']['session']['difficulte']]);
        // Les autres réglages restent ceux du lobby, même accompagnés du niveau
        $this->assertRefus(409, 'PARTIE_DEMARREE', $this->appel('reglages', ['options' => ['a' => 1]]));
        $this->assertRefus(409, 'PARTIE_DEMARREE', $this->appel('reglages', ['difficulte' => 'corse', 'options' => ['a' => 1]]));
        $this->assertSame('doux', $this->niveau()['id']);

        $r = $this->appel('reglages', ['difficulte' => 'corse', 'figer' => true]);
        $this->assertSame([200, ['id' => 'corse', 'figee' => true]], [$r['status'], $r['body']['session']['difficulte']]);
        $this->assertRefus(409, 'DIFFICULTE_FIGEE', $this->appel('reglages', ['difficulte' => 'doux']));
        $this->assertSame(200, $this->appel('reglages', ['figer' => true])['status'], 'double appui sur « Entrer » : sans effet');
        $this->appel('reglages', ['figer' => false]);
        $this->assertSame(['id' => 'corse', 'figee' => true], $this->niveau(), 'un niveau figé le reste');
    }

    public function testLaPremiereEpreuveLanceeAuDepartFigeLeNiveau(): void
    {
        $this->groupe();
        $this->assertSame(400, $this->appel('start', ['epreuve' => '/inconnue'])['status']);
        $this->assertFalse($this->niveau()['figee'], 'un départ refusé ne fige rien');
        $this->appel('reglages', ['difficulte' => 'doux']);
        $depart = $this->appel('start', ['epreuve' => self::EPREUVE]);
        $this->assertSame(['id' => 'doux', 'figee' => true], $depart['body']['session']['difficulte']);
        $this->assertRefus(409, 'DIFFICULTE_FIGEE', $this->appel('reglages', ['difficulte' => 'corse']));
    }

    public function testLaPremiereEpreuveEnchaineeFigeLeNiveau(): void
    {
        $this->groupe();
        $this->appel('start');
        $this->appel('reglages', ['difficulte' => 'corse']);
        $this->publications = [];
        $this->assertSame(200, $this->appel('epreuve', ['epreuve' => self::EPREUVE])['status']);
        $this->assertSame(['id' => 'corse', 'figee' => true], json_decode($this->publications[0]->getData(), true)['donnees']['session']['difficulte']);
        $this->assertRefus(409, 'DIFFICULTE_FIGEE', $this->appel('reglages', ['difficulte' => 'doux']));

        // Épreuve suivante : même niveau
        $this->appel('verifier', ['element' => 0, 'reponse' => 'A'], 'Tom');
        $this->assertSame(['id' => 'corse', 'figee' => true], $this->appel('epreuve', ['epreuve' => self::EPREUVE])['body']['session']['difficulte']);
    }

    public function testRetourApresRechargementEtNouvelHote(): void
    {
        $this->groupe();
        $this->appel('start');
        $this->appel('reglages', ['difficulte' => 'corse', 'figer' => true]);
        $this->appel('leave', ['revenir' => true], 'Tom');
        $retour = $this->appel('join', ['playerName' => 'Tom', 'reprendre' => true], 'Tom');
        $this->assertSame([200, ['id' => 'corse', 'figee' => true]], [$retour['status'], $retour['body']['session']['difficulte']], 'niveau pris sans choix');
        // L'hôte recharge aussi : il retrouve le niveau figé, pas l'écran de choix
        $this->appel('leave', ['revenir' => true]);
        $this->assertTrue($this->appel('join', ['playerName' => 'Léa', 'reprendre' => true])['body']['session']['difficulte']['figee']);
    }

    public function testLeRelaisDeLHoteChoisitLeNiveau(): void
    {
        $this->groupe();
        $this->appel('start');
        $this->appel('leave'); // l'hôte part pour de bon avant d'avoir choisi
        $r = $this->appel('reglages', ['difficulte' => 'doux', 'figer' => true], 'Tom');
        $this->assertSame([200, ['id' => 'doux', 'figee' => true]], [$r['status'], $r['body']['session']['difficulte']]);
    }

    public function testPartieFiniePuisNouveauLobby(): void
    {
        $this->groupe();
        $this->appel('start');
        $parties = static::getContainer()->get(Parties::class);
        $cle = Parties::id($this->g, $this->jeu->getId()->toRfc4122());
        $this->appel('reglages', ['difficulte' => 'corse']);
        $this->appel('terminer');
        $this->assertSame('finished', $parties->get($cle)['status']);
        $this->assertRefus(409, 'PARTIE_TERMINEE', $this->appel('reglages', ['difficulte' => 'doux']));

        $lobby = $this->appel('join', ['playerName' => 'Tom', 'interactif' => $this->jeu->getId()->toRfc4122()], 'Tom')['body']['session'];
        $this->assertSame(['lobby', ['id' => 'moyen', 'figee' => false]], [$lobby['status'], $lobby['difficulte']], 'nouvelle partie : niveau à choisir de nouveau');
    }

    public function testJeuSansNiveaux(): void
    {
        $this->jeu = $this->jeu(false);
        $session = $this->groupe(['launchToken' => $this->lancement([])]);
        $this->assertArrayNotHasKey('difficulte', $session);
        foreach ([['difficulte' => 'doux'], ['figer' => true]] as $corps) {
            $this->assertRefus(400, 'DIFFICULTE_INVALIDE', $this->appel('reglages', $corps));
        }
        $depart = $this->appel('start', ['epreuve' => self::EPREUVE]);
        $this->assertSame(200, $depart['status']);
        $this->assertArrayNotHasKey('difficulte', $depart['body']['session'], 'l\'épreuve n\'ajoute rien');
    }

    /** Sans enchaînement (une seule épreuve, ex. un jeu qui choisit dans le lobby) : rien à faire pour le jeu. */
    public function testJeuAUneSeuleEpreuve(): void
    {
        $this->jeu = $this->jeu(true, false);
        $this->groupe();
        $this->appel('reglages', ['difficulte' => 'corse']);
        $this->appel('start', ['epreuve' => self::EPREUVE]);
        $fin = $this->appel('verifier', ['element' => 0, 'reponse' => 'A'], 'Tom')['body']['session'];
        $this->assertSame(['finished', ['id' => 'corse', 'figee' => true]], [$fin['status'], $fin['difficulte']]);
    }
}
