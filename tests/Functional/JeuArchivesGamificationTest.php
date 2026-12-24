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
 * « Les Archives oubliées », mission « La bibliothèque interdite » (#263, partie 3/3) : gamification déclarée dans le
 * manifeste, avec le VRAI jeu de données. Chaque joueur envoie `mission.terminee` à la fin ; le serveur reprend le
 * résultat de la partie (`scoreSession`) : énigmes résolues, indices de l'équipe, temps restant, indice de coopération
 * (#283). Les médailles d'équipe se règlent par la configuration (`medailles.*`).
 */
class JeuArchivesGamificationTest extends WebTestCase
{
    use DatabaseTestTrait;
    use JoueursTrait;

    private const ID = '2c8cd72a-9b69-4b47-a1aa-27bd0aaaba65';
    private const MEDAILLES = ['Gardiens des archives', 'Sans un indice', 'Contre la montre', 'Main dans la main'];

    private KernelBrowser $client;
    private MockClock $horloge;
    private string $groupe;
    /** @var array<string, string> jeton de lancement par joueur (un lancement par appareil) */
    private array $lancements = [];
    /** @var list<array<string, mixed>> énigmes de la mission (configuration du placement) */
    private array $enigmes;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->horloge = new MockClock('2026-12-02 10:00:00 UTC');
        static::getContainer()->set('clock', $this->horloge);
        $this->chargerJeu('archives-oubliees');
        $this->groupe = 'Equipe '.bin2hex(random_bytes(4));

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $jeu = $em->find(Interactif::class, self::ID);
        $placement = $em->getRepository(ParcoursInteractif::class)->findOneBy(['interactif' => $jeu]);
        $this->enigmes = $placement->getEffectiveConfig()['enigmes'];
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
            $this->retirerJeu('archives-oubliees');
        } finally {
            parent::tearDown();
        }
    }

    private function appel(string $action, string $joueur, array $data = []): array
    {
        $url = 'create' === $action ? '/api/session/create' : '/api/session/'.rawurlencode($this->groupe).'/'.$action;
        // Lancement du joueur : la configuration (énigmes secrètes) est celle du placement dans le parcours
        $this->client->jsonRequest('POST', $url, $data + ['playerName' => $joueur, 'launchToken' => $this->lancements[$joueur]], $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    private function rang(string $id): int
    {
        return (int) array_search($id, array_column($this->enigmes, 'id'), true);
    }

    private function resoudre(string $joueur, string $id, string $reponse): void
    {
        $r = $this->appel('verifier', $joueur, ['reponse' => $reponse, 'element' => $this->rang($id)]);
        $this->assertTrue($r['juste'] ?? null, $id.' : '.json_encode($r, \JSON_UNESCAPED_UNICODE));
    }

    /** Ce que le jeu envoie à la fin (`finDePartie`) ; le navigateur peut mentir, le serveur reprend la partie. */
    private function fin(string $joueur): array
    {
        $this->client->jsonRequest('POST', "/api/launch/{$this->lancements[$joueur]}/events", ['type' => 'mission.terminee', 'payload' => [
            'groupe' => $this->groupe, 'joueur' => $joueur, 'score' => 99, 'indicesEquipe' => 0, 'cooperation' => 50, 'restant' => 1500,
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

    /** Équipe de deux, mission réussie en 10 min sans indice demandé : Bob partage un indice qui sert, finale à deux. */
    public function testMissionReussieEnEquipeSansIndice(): void
    {
        $this->appel('create', 'Alice', ['sessionId' => $this->groupe]);
        $this->appel('join', 'Bob');
        $this->appel('start', 'Alice', ['variante' => 'salle-archives', 'epreuve' => '/enigmes']);
        $this->client->request('GET', '/api/session/'.rawurlencode($this->groupe).'/part?interactif='.self::ID, server: $this->enTetesJoueur($this->client, 'Bob'));
        $indice = array_values(array_filter(json_decode((string) $this->client->getResponse()->getContent(), true)['part'],
            fn (array $e): bool => str_starts_with($e['element'], '/enigmes/'.$this->rang('registre').'/')))[0];
        $this->appel('partager', 'Bob', ['element' => $indice['element']]);

        $this->horloge->sleep(60);
        $this->resoudre('Alice', 'registre', '1455');
        foreach (['supports' => '2,4,3,1', 'pays-disparu' => '1991', 'etoile-du-nord' => 'F2'] as $id => $reponse) {
            $this->resoudre('Bob', $id, $reponse);
        }
        $this->horloge->sleep(540);
        $this->appel('verifier', 'Alice', ['reponse' => '3,1,2', 'element' => $this->rang('pli-scelle')]);
        $this->resoudre('Bob', 'pli-scelle', '3,1,2');

        // 10 min de jeu sur 25 : 900 s restantes ; équipe : 5 énigmes ; coopération : Alice 1 (finale), Bob 2
        $alice = $this->fin('Alice');
        $this->assertSame([
            5 * 20 + 1 * 10, // énigmes de l'équipe et les siennes (registre ; la finale à deux revient à Bob), aucun indice
            50 + 900 / 30,   // victoire et temps restant
            30,              // sans indice
            10,              // coopération 1
            20,              // bonus « En équipe » (#502)
        ], self::points($alice), 'valeurs reprises de la partie, pas du navigateur');
        $this->assertSame(['Gardiens des archives', 'Sans un indice', 'Contre la montre', 'En équipe'], self::medailles($alice));

        $bob = $this->fin('Bob');
        $this->assertSame([5 * 20 + 4 * 10, 80, 30, 20, 20], self::points($bob));
        $this->assertSame(['Gardiens des archives', 'Sans un indice', 'Contre la montre', 'Main dans la main', 'En équipe'], self::medailles($bob));

        // #577 : le même résultat envoyé de nouveau rend la réponse du premier envoi, sans rien compter de plus
        $this->assertSame($alice, $this->fin('Alice'));
        $this->assertSame($bob, $this->fin('Bob'));
    }

    /** Un indice demandé et le temps écoulé : moins d'XP, aucune médaille de réussite ; le seuil de coopération se règle. */
    public function testTempsEcouleAvecIndiceEtSeuilsDeLaConfiguration(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $placement = $em->getRepository(ParcoursInteractif::class)->findOneBy(['interactif' => self::ID]);
        $placement->setConfig([...$placement->getConfig(), 'medailles' => ['cooperationMin' => 1]]);
        $em->flush();

        $this->appel('create', 'Alice', ['sessionId' => $this->groupe]);
        $this->appel('join', 'Bob');
        $this->appel('start', 'Alice', ['variante' => 'salle-archives', 'epreuve' => '/enigmes']);
        $this->appel('indice', 'Alice', ['element' => $this->rang('registre')]);
        $this->resoudre('Alice', 'registre', '1455');
        $this->resoudre('Bob', 'supports', '2,4,3,1');
        $this->horloge->sleep(1501);
        $this->appel('fin', 'Alice'); // échéance passée : le jeu demande la fin, le serveur décide du résultat

        $alice = $this->fin('Alice');
        $this->assertSame([max(0, 2 * 20 + 1 * 10 - 1 * 5), 20], self::points($alice), 'pas de victoire, mais une partie terminée en équipe (#502)');
        $this->assertSame(['En équipe'], self::medailles($alice), 'aucune coopération vérifiable');
    }

    /** #502 : le bonus et la médaille « En équipe » demandent une partie terminée à plusieurs ; seul, rien. */
    public function testSeulPasDeBonusEnEquipe(): void
    {
        $this->appel('create', 'Alice', ['sessionId' => $this->groupe]);
        $this->appel('start', 'Alice', ['variante' => 'salle-archives', 'epreuve' => '/enigmes']);
        $this->resoudre('Alice', 'registre', '1455');
        $this->horloge->sleep(1501);
        $this->appel('fin', 'Alice');

        $alice = $this->fin('Alice');
        $this->assertSame([[1 * 20 + 1 * 10], []], [self::points($alice), self::medailles($alice)]);
    }

    /** Ce que le jeu envoie pour un objet examiné ou une salle explorée (`donneesDecouverte`). @return list<int> */
    private function decouvrir(string $joueur, string $type, array $payload): array
    {
        $this->client->jsonRequest('POST', "/api/launch/{$this->lancements[$joueur]}/events", ['type' => $type, 'payload' => $payload], $this->enTetesJoueur($this->client, $joueur));
        $this->assertResponseIsSuccessful();

        return self::points(json_decode((string) $this->client->getResponse()->getContent(), true)['gamification']);
    }

    /** #587, à plusieurs : objets et salles rapportent une fois par partie à chacun ; rejouer les rapporte à nouveau. */
    public function testDecouvertesAPlusieursUneFoisParPartie(): void
    {
        $globe = ['groupe' => $this->groupe, 'objet' => 'globe', 'nombre' => 1, 'total' => 5];
        $vestibule = ['groupe' => $this->groupe, 'salle' => 'vestibule', 'objets' => 1, 'secondes' => 12];
        foreach (['première partie', 'partie rejouée'] as $partie) {
            $this->appel('create', 'Alice', ['sessionId' => $this->groupe]);
            $this->appel('join', 'Bob');
            $this->appel('start', 'Alice', ['variante' => 'salle-archives', 'epreuve' => '/enigmes']);
            foreach (['Alice', 'Bob'] as $joueur) {
                $this->assertSame([2], $this->decouvrir($joueur, 'objet.examine', $globe), "$partie, $joueur");
                $this->assertSame([], $this->decouvrir($joueur, 'objet.examine', $globe), "$partie, $joueur : déjà examiné");
                $this->assertSame([10], $this->decouvrir($joueur, 'salle.exploree', $vestibule), "$partie, $joueur");
                $this->assertSame([], $this->decouvrir($joueur, 'salle.exploree', $vestibule), "$partie, $joueur : déjà explorée");
            }
            $this->assertSame([], $this->decouvrir('Alice', 'objet.examine', ['objet' => 'coffre'] + $globe), 'objet absent de la configuration');
            $this->horloge->sleep(1501);
            $this->appel('fin', 'Alice');
        }
    }

    /** #587, seul et sans énigmes réglées (pas de partie) : une fois par lancement. */
    public function testDecouvertesSeulUneFoisParLancement(): void
    {
        foreach (['pupitre', 'globe', 'vitrine', 'chronique', 'lunette'] as $i => $objet) {
            $this->assertSame([2], $this->decouvrir('Alice', 'objet.examine', ['objet' => $objet, 'nombre' => $i + 1, 'total' => 5]));
        }
        $this->assertSame([10], $this->decouvrir('Alice', 'salle.exploree', ['salle' => 'observatoire', 'objets' => 2, 'secondes' => 30]));
        $this->assertSame([], $this->decouvrir('Alice', 'objet.examine', ['objet' => 'globe', 'nombre' => 1, 'total' => 5]));
        $this->assertSame([], $this->decouvrir('Alice', 'salle.exploree', ['salle' => 'observatoire', 'objets' => 2, 'secondes' => 3]));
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
