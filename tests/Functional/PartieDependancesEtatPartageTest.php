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
 * Dépendances entre les éléments d'une épreuve et état partagé de la partie (#256) : scénario « Les Archives
 * oubliées » (salles qui s'ouvrent, épreuve finale qui exige tout le reste, objets ramassés communs à l'équipe) et
 * plateau commun d'un jeu de société (état libre, écritures concurrentes).
 */
class PartieDependancesEtatPartageTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private string $s;
    private Interactif $jeu;

    /** @var list<Update> */
    private array $publiees = [];

    /** Mission : le vestibule, puis les chroniques (qui requièrent le vestibule), puis la finale (qui requiert tout). */
    private const MISSION = ['titre' => 'La bibliothèque interdite', 'etapes' => [
        ['id' => 'vestibule-1', 'titre' => 'Le pupitre', 'solution' => 'GUTENBERG', 'explication' => 'L\'imprimerie…'],
        ['id' => 'chroniques-1', 'titre' => 'La frise', 'solution' => '1492', 'explication' => 'Les grandes découvertes…', 'requiert' => ['vestibule-1']],
        ['id' => 'finale', 'titre' => 'Le grand registre', 'solution' => 'ALEXANDRIE', 'explication' => 'La bibliothèque antique…', 'requiert' => ['vestibule-1', 'chroniques-1']],
    ]];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('clock', new MockClock('2026-12-02 10:00:00 UTC'));
        static::getContainer()->set('mercure.hub.default', new MockHub(
            'http://hub.test/.well-known/mercure',
            new StaticTokenProvider('jwt'),
            function (Update $update): string {
                $this->publiees[] = $update;

                return 'id-'.\count($this->publiees);
            },
        ));
        $this->s = bin2hex(random_bytes(4));
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu = (new Interactif())->setLibelle('Archives '.$this->s)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => [
                'mode' => ['type' => 'string', 'default' => 'cooperatif'],
                'duree' => ['type' => 'integer', 'default' => 1500],
                'mission' => ['type' => 'object', 'properties' => [
                    'titre' => ['type' => 'string'],
                    'etapes' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                        'id' => ['type' => 'string'],
                        'titre' => ['type' => 'string'],
                        'requiert' => ['type' => 'array', 'items' => ['type' => 'string']],
                        'explication' => ['type' => 'string'],
                        'solution' => ['type' => 'string', 'x-navinum' => [
                            'secret' => true, 'verification' => ['type' => 'egalite'], 'revele' => ['explication'],
                            'epreuve' => ['requiert' => true],
                        ]],
                    ]]],
                ]],
            ]]))
            ->setConfiguration(['mission' => self::MISSION]);
        $em->persist($this->jeu);
        $em->flush();
    }

    private function appel(string $methode, string $url, ?string $joueur, ?array $data = null): array
    {
        $url .= (str_contains($url, '?') ? '&' : '?').'interactif='.$this->jeu->getId()->toRfc4122(); // partie = interactif + groupe (#146)
        $entetes = $this->enTetesJoueur($this->client, $joueur);
        if (null === $data) {
            $this->client->request($methode, $url, server: $entetes);
        } else {
            $this->client->jsonRequest($methode, $url, $data, $entetes);
        }

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    /** Groupe Alice (hôte) + Bob en lobby ; renvoie le chemin de la partie. */
    private function groupe(): string
    {
        $nom = 'Equipe '.$this->s;
        $this->appel('POST', '/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $chemin = '/api/session/'.rawurlencode($nom);
        $this->appel('POST', "$chemin/join", 'Bob', ['playerName' => 'Bob']);

        return $chemin;
    }

    /** @return list<array> enveloppes publiées du type donné */
    private function publications(string $type): array
    {
        $enveloppes = array_map(fn (Update $u) => json_decode($u->getData(), true), $this->publiees);

        return array_values(array_filter($enveloppes, fn (array $e) => $type === $e['type']));
    }

    public function testScenarioArchivesOublieesLesSallesSOuvrentDansLOrdreEtLaFinaleExigeTout(): void
    {
        $chemin = $this->groupe();
        $depart = $this->appel('POST', "$chemin/start", 'Alice', ['playerName' => 'Alice', 'epreuve' => '/mission/etapes']);
        $this->assertEquals(['1' => [0], '2' => [0, 1]], $depart['session']['epreuve']['requiert']);
        $this->assertSame([[1, 2], [1, 2]], array_column($depart['session']['players'], 'verrouilles'));

        // Une étape verrouillée ne se vérifie pas, même avec la bonne réponse
        $refus = $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => '1492', 'element' => 1]);
        $this->assertResponseStatusCodeSame(409);
        $this->assertSame('VERROUILLE', $refus['code']);
        // Sans élément visé, la bonne réponse d'une étape verrouillée ne la désigne pas (rien ne fuit)
        $sansCible = $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => 'alexandrie']);
        $this->assertFalse($sansCible['juste']);
        $this->assertSame([], $sansCible['debloques']);

        // Le vestibule ouvre les chroniques pour toute l'équipe ; la finale attend encore
        $this->publiees = [];
        $vestibule = $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => 'gutenberg', 'element' => 0]);
        $this->assertTrue($vestibule['juste']);
        $this->assertSame([1], $vestibule['debloques']);
        $publiee = $this->publications('partie.etat')[0]['donnees']['session'];
        $this->assertSame([[2], [2]], array_column($publiee['players'], 'verrouilles'), 'déblocage publié à l\'équipe');

        $this->assertSame([2], $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => '1492', 'element' => 1])['debloques']);
        $fin = $this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => 'Alexandrie', 'element' => 2]);
        $this->assertTrue($fin['juste']);
        $this->assertSame('finished', $fin['session']['status']);
        $this->assertSame('gagne', $fin['session']['epreuve']['resultat']);
    }

    public function testSansDependancesLEtatPublieNeChangePas(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $mission = self::MISSION;
        foreach ($mission['etapes'] as $i => $etape) {
            unset($mission['etapes'][$i]['requiert']);
        }
        $this->jeu->setConfiguration(['mission' => $mission]);
        $em->flush();
        $chemin = $this->groupe();
        $depart = $this->appel('POST', "$chemin/start", 'Alice', ['playerName' => 'Alice', 'epreuve' => '/mission/etapes']);
        $this->assertArrayNotHasKey('requiert', $depart['session']['epreuve']);
        $this->assertArrayNotHasKey('verrouilles', $depart['session']['players'][0]);
        $this->assertTrue($this->appel('POST', "$chemin/verifier", 'Bob', ['reponse' => 'alexandrie', 'element' => 2])['juste']);
    }

    public function testScenarioArchivesOublieesObjetsRamassesCommunsAEquipe(): void
    {
        $chemin = $this->groupe();
        $this->assertSame(['etat' => null, 'version' => 0], $this->appel('GET', "$chemin/etat", 'Bob'), 'vide au départ');

        $ecrit = $this->appel('PUT', "$chemin/etat", 'Alice', ['etat' => ['objets' => ['cle-bronze' => 'Alice'], 'leviers' => new \stdClass()], 'version' => 0]);
        $this->assertResponseIsSuccessful();
        $this->assertSame(1, $ecrit['version']);
        $this->assertSame('{"etat":{"objets":{"cle-bronze":"Alice"},"leviers":{}},"version":1}', $this->client->getResponse()->getContent(), 'objet vide gardé tel quel');

        $publie = $this->publications('partie.etat-partage');
        $this->assertCount(1, $publie);
        $this->assertSame(['etat' => ['objets' => ['cle-bronze' => 'Alice'], 'leviers' => []], 'version' => 1, 'joueur' => 'Alice'], $publie[0]['donnees']);

        // Relu à la reconnexion ; jamais dans l'état de la partie ni dans sa publication
        $this->assertSame(1, $this->appel('GET', "$chemin/etat", 'Bob')['version']);
        $session = $this->appel('GET', $chemin, 'Bob')['session'];
        $this->assertArrayNotHasKey('etatPartage', $session);
        foreach ($this->publications('partie.etat') as $enveloppe) {
            $this->assertArrayNotHasKey('etatPartage', $enveloppe['donnees']['session']);
        }

        // L'état reste modifiable pendant la partie, puis s'efface quand la partie se termine et que le groupe rejoue
        $this->appel('POST', "$chemin/start", 'Alice', ['playerName' => 'Alice', 'epreuve' => '/mission/etapes']);
        $this->assertSame(2, $this->appel('PUT', "$chemin/etat", 'Bob', ['etat' => ['salle' => 'chroniques'], 'version' => 1])['version']);
        foreach (['GUTENBERG', '1492', 'ALEXANDRIE'] as $i => $solution) {
            $this->appel('POST', "$chemin/verifier", 'Alice', ['reponse' => $solution, 'element' => $i]);
        }
        $this->assertSame('PARTIE_TERMINEE', $this->appel('PUT', "$chemin/etat", 'Bob', ['etat' => [], 'version' => 2])['code']);
        $this->appel('POST', "$chemin/join", 'Bob', ['playerName' => 'Bob']); // nouveau lobby
        $this->assertSame(['etat' => null, 'version' => 0], $this->appel('GET', "$chemin/etat", 'Bob'));
    }

    public function testPlateauDeJeuDeSocieteEcrituresConcurrentesEtControles(): void
    {
        $chemin = $this->groupe();
        $this->appel('PUT', "$chemin/etat", 'Alice', ['etat' => ['plateau' => ['a1' => 'pion-alice']], 'version' => 0]);

        // Bob a lu la version 0 avant l'écriture d'Alice : refusé, il relit puis réécrit
        $conflit = $this->appel('PUT', "$chemin/etat", 'Bob', ['etat' => ['plateau' => ['b2' => 'pion-bob']], 'version' => 0]);
        $this->assertResponseStatusCodeSame(409);
        $this->assertSame(['error', 'code'], array_keys($conflit));
        $this->assertSame('CONFLIT', $conflit['code']);
        $relu = $this->appel('GET', "$chemin/etat", 'Bob');
        $plateau = $relu['etat']['plateau'] + ['b2' => 'pion-bob'];
        $this->assertSame(2, $this->appel('PUT', "$chemin/etat", 'Bob', ['etat' => ['plateau' => $plateau], 'version' => $relu['version']])['version']);

        // Version obligatoire, corps attendu, taille bornée
        $this->assertSame('VALIDATION', $this->appel('PUT', "$chemin/etat", 'Bob', ['etat' => []])['code']);
        $this->assertSame('VALIDATION', $this->appel('PUT', "$chemin/etat", 'Bob', ['etat' => [], 'version' => '2'])['code']);
        $this->assertSame('VALIDATION', $this->appel('PUT', "$chemin/etat", 'Bob', ['version' => 2])['code']);
        $this->assertSame('VALIDATION', $this->appel('PUT', "$chemin/etat", 'Bob', ['etat' => str_repeat('x', 16384), 'version' => 2])['code']);
        $this->assertResponseStatusCodeSame(400);
        $this->assertSame(3, $this->appel('PUT', "$chemin/etat", 'Bob', ['etat' => str_repeat('x', 16000), 'version' => 2])['version'], 'juste sous la limite');

        // Autorisation : joueurs du groupe seulement
        $this->assertSame('NON_IDENTIFIE', $this->appel('GET', "$chemin/etat", null)['code']);
        $this->assertResponseStatusCodeSame(401);
        $this->assertSame('NON_AUTORISE', $this->appel('GET', "$chemin/etat", 'Chloé')['code']);
        $this->assertResponseStatusCodeSame(403);
        $this->assertSame('NON_AUTORISE', $this->appel('PUT', "$chemin/etat", 'Chloé', ['etat' => [], 'version' => 3])['code']);
        $this->assertSame('SESSION_INTROUVABLE', $this->appel('GET', '/api/session/inconnue-'.$this->s.'/etat', 'Bob')['code']);

        // Effacé avec la partie : le dernier joueur part, la partie et son état disparaissent
        $this->appel('POST', "$chemin/leave", 'Alice', []);
        $this->appel('POST', "$chemin/leave", 'Bob', []);
        $this->appel('GET', "$chemin/etat", 'Bob');
        $this->assertResponseStatusCodeSame(404);
    }
}
