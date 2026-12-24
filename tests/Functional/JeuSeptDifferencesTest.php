<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Medaille;
use App\Service\ManifestImporter;
use App\Tests\Traits\DatabaseTestTrait;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Le jeu de données « 7 différences » (#100) : interactif importé de son manifeste, scènes et différences secrètes,
 * trois médailles illustrées ; le manifeste public ne contient aucune position. Deux niveaux (#166) : chaque scène
 * existe en « facile » (objets entiers changés) et en « difficile » (petits détails discrets).
 */
class JeuSeptDifferencesTest extends WebTestCase
{
    use DatabaseTestTrait;
    use JoueursTrait;

    private const ID = '01a2240c-0aaa-7209-9a74-ca602ee32fd1';

    public function testJeuChargeSansFuiteDesSecrets(): void
    {
        $client = static::createClient();
        $this->chargerJeu('sept-differences');
        try {
            $em = static::getContainer()->get(EntityManagerInterface::class);
            $jeu = $em->find(Interactif::class, self::ID);
            $this->assertSame('7 différences', $jeu->getLibelle());
            $scenes = $jeu->getConfiguration()['scenes'];
            $this->assertSame(['cabinet', 'atelier', 'cabinet-difficile', 'atelier-difficile'], array_column($scenes, 'id'));
            $this->assertSame([7, 7, 7, 7], array_map(fn ($s) => \count($s['differences']), $scenes));
            $this->assertSame(['facile', 'facile', 'difficile', 'difficile'], array_map(fn ($s) => $s['niveau'] ?? 'facile', $scenes));
            foreach ($scenes as $scene) {
                $rayons = array_column($scene['differences'], 'r');
                if ('difficile' === ($scene['niveau'] ?? null)) {
                    $this->assertLessThanOrEqual(30, max($rayons), $scene['id'].' : détails discrets');
                    $this->assertFileExists(\dirname(__DIR__, 2).'/public/interactifs/'.self::ID.'/'.$scene['imageModifiee']);
                } else {
                    $this->assertGreaterThan(50, min($rayons), $scene['id'].' : objets entiers');
                }
            }

            foreach (['Œil de lynx', 'Éclair', 'Esprit d\'équipe'] as $nom) {
                $medaille = $em->getRepository(Medaille::class)->findOneBy(['libelle' => $nom]);
                $this->assertNotNull($medaille, $nom);
                $this->assertStringStartsWith('/medias/', (string) $medaille->getImage(), "$nom : image de la médiathèque");
            }

            $client->request('GET', '/api/interactifs/'.self::ID.'/configuration');
            $this->assertResponseIsSuccessful();
            $public = $client->getResponse()->getContent();
            $this->assertStringContainsString('scenes\\/cabinet-original.jpg', $public);
            $this->assertStringNotContainsString('anecdote', $public, 'différences jamais envoyées');

            $manifeste = (string) file_get_contents(\dirname(__DIR__, 2).'/public/interactifs/'.self::ID.'/navinum.json');
            $this->assertStringNotContainsString('Huygens', $manifeste, 'manifeste public sans différences');
            $this->assertStringContainsString('Huygens', json_encode($scenes, \JSON_UNESCAPED_UNICODE), 'elles sont dans la configuration (serveur)');
        } finally {
            $this->retirerJeu('sept-differences');
        }
    }

    /** Scène difficile : la tolérance du clic suffit pour un petit détail, mais un clic à côté reste faux. */
    public function testSceneDifficileDetailsFins(): void
    {
        $client = static::createClient();
        $this->chargerJeu('sept-differences');
        try {
            $groupe = 'Difficile '.bin2hex(random_bytes(3));
            $appel = function (string $chemin, array $corps) use ($client, $groupe): array {
                $url = '/api/session/'.('create' === $chemin ? 'create' : rawurlencode($groupe).'/'.$chemin.'?interactif='.self::ID);
                $client->jsonRequest('POST', $url, $corps + ['interactif' => self::ID], $this->enTetesJoueur($client, 'Léa'));

                return json_decode($client->getResponse()->getContent(), true);
            };
            $appel('create', ['playerName' => 'Léa', 'sessionId' => $groupe]);
            $depart = $appel('start', ['variante' => 'cabinet-difficile', 'epreuve' => '/scenes/2/differences']);
            $this->assertSame(7, $depart['session']['epreuve']['total']);

            // L'œil de la chouette : rayon 9 px (+ tolérance 12)
            $rate = $appel('verifier', ['reponse' => ['x' => 330, 'y' => 600]]);
            $this->assertFalse($rate['juste'], 'à côté du détail : faux');
            $trouve = $appel('verifier', ['reponse' => ['x' => 300, 'y' => 586]]);
            $this->assertTrue($trouve['juste']);
            $this->assertSame('La chouette a un œil doré', $trouve['revele']['libelle']);
        } finally {
            $this->retirerJeu('sept-differences');
        }
    }

    /** #105 : groupe privé de l'hôte, l'invité entre par le code et trouve une différence pour tout le groupe. */
    public function testGroupePriveRejointParCode(): void
    {
        $client = static::createClient();
        $this->chargerJeu('sept-differences');
        try {
            $appel = function (string $url, array $corps, string $joueur) use ($client): array {
                $client->jsonRequest('POST', $url, $corps, $this->enTetesJoueur($client, $joueur));

                return json_decode($client->getResponse()->getContent(), true);
            };
            $session = $appel('/api/session/create', ['playerName' => 'Léa', 'prive' => true, 'interactif' => self::ID], 'Léa')['session'];
            $entree = $appel('/api/session/code/'.$session['code'].'/join', ['playerName' => 'Tom', 'interactif' => self::ID], 'Tom');
            $this->assertSame($session['id'], $entree['sessionId']);
            $url = fn (string $action) => '/api/session/'.rawurlencode($session['id']).'/'.$action.'?interactif='.self::ID;
            $depart = $appel($url('start'), ['variante' => 'cabinet-difficile', 'epreuve' => '/scenes/2/differences'], 'Léa');
            $this->assertSame(7, $depart['session']['epreuve']['total']);
            $trouve = $appel($url('verifier'), ['reponse' => ['x' => 300, 'y' => 586]], 'Tom');
            $this->assertTrue($trouve['juste']);
            $this->assertCount(1, $trouve['session']['epreuve']['resolus'], 'trouvée pour tout le groupe');
        } finally {
            $this->retirerJeu('sept-differences');
        }
    }

    /** #502 : une partie terminée à deux rapporte à chacun le bonus et la médaille « En équipe » ; seule, rien de tel. */
    public function testBonusEtMedailleEnEquipe(): void
    {
        $client = static::createClient();
        $client->disableReboot();
        $this->chargerJeu('sept-differences');
        try {
            $em = static::getContainer()->get(EntityManagerInterface::class);
            $jeu = $em->find(Interactif::class, self::ID);
            $differences = $jeu->getConfiguration()['scenes'][0]['differences'];
            $lancements = [];
            foreach (['Léa', 'Tom'] as $joueur) {
                $em->persist($lancement = new LaunchToken($jeu));
                $lancements[$joueur] = $lancement->getToken();
            }
            $em->flush();
            $appel = function (string $url, array $corps, string $joueur) use ($client, &$lancements): array {
                $client->jsonRequest('POST', $url, $corps + ['launchToken' => $lancements[$joueur]], $this->enTetesJoueur($client, $joueur));
                $this->assertResponseIsSuccessful((string) $client->getResponse()->getContent());

                return json_decode((string) $client->getResponse()->getContent(), true);
            };
            foreach ($lancements as $joueur => $jeton) {
                $appel("/api/launch/$jeton/visiteur", [], $joueur);
            }
            $jouer = function (array $joueurs) use ($appel, $differences, &$lancements): array {
                $groupe = 'Equipe '.bin2hex(random_bytes(3));
                $g = '/api/session/'.rawurlencode($groupe);
                $appel('/api/session/create', ['playerName' => $joueurs[0], 'sessionId' => $groupe], $joueurs[0]);
                foreach (\array_slice($joueurs, 1) as $joueur) {
                    $appel("$g/join", ['playerName' => $joueur], $joueur);
                }
                $appel("$g/start", ['variante' => 'cabinet', 'epreuve' => '/scenes/0/differences'], $joueurs[0]);
                foreach ($differences as $d) {
                    $r = $appel("$g/verifier", ['reponse' => ['x' => $d['x'], 'y' => $d['y']]], $joueurs[0]);
                }
                $this->assertSame('finished', $r['session']['status']);
                $gains = [];
                foreach ($joueurs as $joueur) {
                    $gains[$joueur] = $appel("/api/launch/{$lancements[$joueur]}/events", ['type' => 'differences.completed', 'payload' => ['groupe' => $groupe, 'joueur' => $joueur]], $joueur)['gamification'];
                }

                return $gains;
            };

            $seule = $jouer(['Léa'])['Léa'];
            $this->assertNotContains('En équipe', array_column($seule['xp'], 'typologie'));
            $this->assertNotContains('En équipe', array_column($seule['medailles'], 'libelle'));
            foreach ($jouer(['Léa', 'Tom']) as $joueur => $gains) {
                $this->assertSame(20, array_column($gains['xp'], 'points', 'typologie')['En équipe'] ?? null, $joueur);
                $this->assertContains('En équipe', array_column($gains['medailles'], 'libelle'), $joueur);
            }
            $em->createQuery('DELETE FROM '.LaunchToken::class.' l WHERE l.token IN (:jetons)')->setParameter('jetons', array_values($lancements))->execute();
            $em->clear();
        } finally {
            $this->retirerJeu('sept-differences');
        }
    }

    /** #169 : les médailles viennent du manifeste (créées à l'import, rattachées au jeu) et partent avec le jeu. */
    public function testMedaillesDuManifesteCreeesPuisRetirees(): void
    {
        static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $medias = $em->getRepository(\App\Entity\Media::class)->count([]);
        $this->chargerJeu('sept-differences');
        try {
            $medaille = $em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Éclair']);
            $this->assertNotNull($medaille);
            $this->assertSame(self::ID, $medaille->getInteractif()?->getId()->toRfc4122(), 'rattachée à l\'interactif');
            $this->assertSame('Une victoire fulgurante au jeu des 7 différences.', $medaille->getDescription(), 'texte du manifeste');
        } finally {
            $this->retirerJeu('sept-differences');
        }
        $em->clear();
        $this->assertNull($em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Éclair']), 'retirée avec le jeu');
        $this->assertSame($medias, $em->getRepository(\App\Entity\Media::class)->count([]), 'images retirées aussi');
    }

    public function testImportRefuseUnSecretAvecValeurParDefaut(): void
    {
        static::createClient();
        $manifeste = json_decode((string) file_get_contents(\dirname(__DIR__, 2).'/public/interactifs/'.self::ID.'/navinum.json'), true);
        $manifeste['id'] = '01a2240c-0aaa-7209-9a74-000000000000';
        $manifeste['libelle'] = 'Copie '.bin2hex(random_bytes(3));
        $manifeste['configSchema']['properties']['scenes']['items']['properties']['differences']['default'] = [['x' => 1, 'y' => 1, 'r' => 9, 'libelle' => 'fuite']];
        $this->expectExceptionMessage('un champ secret ne peut pas avoir de valeur par défaut');
        static::getContainer()->get(ManifestImporter::class)->import((string) json_encode($manifeste), simulation: true);
    }
}
