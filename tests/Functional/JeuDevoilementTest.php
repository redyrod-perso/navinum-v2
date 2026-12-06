<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Medaille;
use App\Entity\Parcours;
use App\Service\ConfigSchema;
use App\Service\ManifestImporter;
use App\Tests\Traits\DatabaseTestTrait;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;

/**
 * Scénario du jeu « Dévoilement » (#177) : manifeste (8 niveaux par défaut, images livrées, médailles), jeu de
 * données (chargement et retrait), XP et médailles des événements, mémoire du joueur pour la reprise, bot du joueur
 * seul (#334). Le jeu ne demande rien de propre à lui au socle : tout passe par sa déclaration.
 */
class JeuDevoilementTest extends WebTestCase
{
    use DatabaseTestTrait;
    use JoueursTrait;

    private const ID = '579aa144-dca7-4ed9-bb5a-c82d218a5154';
    private const MEDAILLES = ['Premier coup de pinceau', 'Sans une égratignure', 'Grand dévoilement', 'Petit voyageur', 'Globe-trotteur'];

    private function dossier(): string
    {
        return \dirname(__DIR__, 2).'/public/interactifs/'.self::ID;
    }

    /** @return array<string, mixed> */
    private function manifeste(): array
    {
        return json_decode((string) file_get_contents($this->dossier().'/navinum.json'), true, flags: \JSON_THROW_ON_ERROR);
    }

    public function testManifesteHuitNiveauxProgressifsAvecLeursImages(): void
    {
        $manifeste = $this->manifeste();
        $this->assertSame(self::ID, $manifeste['id']);
        $this->assertSame('Dévoilement', $manifeste['libelle'], 'libellé par défaut (le nom affiché est celui de l\'admin)');
        $this->assertSame(['niveau.termine', 'partie.terminee', 'quiz.repondu'], array_column($manifeste['events'], 'type'));

        $schema = $manifeste['configSchema']['properties']['niveaux'];
        $this->assertSame('navinum-media', $schema['items']['properties']['image']['format'], 'image choisie dans la médiathèque');
        $niveaux = $schema['default'];
        $this->assertCount(8, $niveaux);
        // Progression du ticket (§ 3)
        $this->assertSame([70, 72, 75, 75, 78, 80, 82, 85], array_column($niveaux, 'objectif'));
        $this->assertSame([1, 1, 2, 2, 2, 3, 3, 4], array_column($niveaux, 'rodeurs'));
        $this->assertSame([0, 1, 1, 2, 2, 2, 3, 3], array_column($niveaux, 'gardiens'));
        $this->assertSame([false, false, false, false, false, true, true, true], array_column($niveaux, 'traqueur'));
        $this->assertSame([false, false, false, false, true, true, true, true], array_column($niveaux, 'pieges'));
        $this->assertSame([0, 0, 0, 180, 180, 150, 150, 120], array_column($niveaux, 'duree'));
        $this->assertSame('La tour Eiffel', $niveaux[0]['titre']);
        $this->assertCount(8, array_unique(array_column($niveaux, 'titre')), 'un monument par niveau');

        foreach ($niveaux as $niveau) {
            // Image livrée avec le jeu, en valeur par défaut du champ navinum-media (#183) : plus de champ imageLivree
            $this->assertStringStartsWith('images/', $niveau['image'], $niveau['titre'].' : image livrée par défaut');
            $this->assertFileExists($this->dossier().'/'.$niveau['image'], $niveau['titre'].' : image livrée avec le jeu');
            $this->assertArrayNotHasKey('imageLivree', $niveau);
            // Quiz : une réponse et deux leurres, tous différents ; le cartel ne donne pas la réponse (demande du porteur)
            $quiz = $niveau['quiz'];
            $this->assertCount(3, array_unique([$quiz['reponse'], ...$quiz['leurres']]), $niveau['titre'].' : trois propositions');
            $lieu = trim(explode('(', $quiz['reponse'])[0]);
            foreach (['legende', 'anecdote'] as $champ) {
                $this->assertStringNotContainsString($lieu, $niveau[$champ], $niveau['titre'].' : '.$champ.' sans la réponse du quiz');
            }
            $this->assertNotSame('', $niveau['credit'], $niveau['titre'].' : crédit de la photo');
            $this->assertNotSame('', $niveau['anecdote'], $niveau['titre'].' : cartel');
            $this->assertNotSame('', $niveau['texteAlternatif'], $niveau['titre'].' : accessibilité');
        }
        $this->assertSame(self::MEDAILLES, array_column($manifeste['gamification']['medailles'], 'libelle'));
    }

    public function testImportDuManifesteCreeLesMedailles(): void
    {
        static::createClient();
        [, $cree, $rapport] = static::getContainer()->get(ManifestImporter::class)->import((string) file_get_contents($this->dossier().'/navinum.json'), simulation: true);
        $this->assertTrue($cree);
        $this->assertSame(self::MEDAILLES, $rapport['medaillesCreees']);
    }

    public function testJeuDeDonneesChargeEtRetire(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $medias = $em->getRepository(\App\Entity\Media::class)->count([]);
        $this->chargerJeu('devoilement');
        try {
            $jeu = $em->find(Interactif::class, self::ID);
            $this->assertNotNull($jeu);
            $this->assertSame('Dévoilement', $jeu->getLibelle());
            foreach (self::MEDAILLES as $nom) {
                $medaille = $em->getRepository(Medaille::class)->findOneBy(['libelle' => $nom]);
                $this->assertNotNull($medaille, $nom);
                $this->assertSame(self::ID, $medaille->getInteractif()?->getId()->toRfc4122(), "$nom : rattachée au jeu");
            }
            $parcours = $em->getRepository(Parcours::class)->findOneBy(['libelle' => 'Le tour du monde en huit monuments']);
            $this->assertNotNull($parcours);
            $this->assertCount(1, $parcours->getParcoursInteractifs());

            // Mode autonome : la configuration publique donne les niveaux et leurs images livrées
            $client->request('GET', '/api/interactifs/'.self::ID.'/configuration');
            $this->assertResponseIsSuccessful();
            $config = json_decode($client->getResponse()->getContent(), true)['config'];
            $this->assertCount(8, $config['niveaux']);
            // Image livrée : adresse absolue dans le dossier du jeu, chargeable telle quelle (#183)
            $this->assertSame(rtrim((string) $_SERVER['INTERACTIFS_URL'], '/').'/interactifs/'.self::ID.'/images/tour-eiffel.jpg', $config['niveaux'][0]['image']);
        } finally {
            $this->retirerJeu('devoilement');
        }
        $em->clear();
        $this->assertNull($em->find(Interactif::class, self::ID), 'interactif retiré avec le jeu');
        foreach (self::MEDAILLES as $nom) {
            $this->assertNull($em->getRepository(Medaille::class)->findOneBy(['libelle' => $nom]), "$nom : retirée avec le jeu");
        }
        $this->assertSame($medias, $em->getRepository(\App\Entity\Media::class)->count([]), 'images retirées aussi');
    }

    /** Les événements du jeu donnent XP et médailles (règles du manifeste) ; la mémoire garde le niveau à reprendre. */
    public function testEvenementsXpMedaillesEtMemoire(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->chargerJeu('devoilement');
        try {
            $token = new LaunchToken($em->find(Interactif::class, self::ID));
            $em->persist($token);
            $em->flush();
            $entetes = $this->enTetesJoueur($client, 'Léa');
            $client->jsonRequest('POST', '/api/launch/'.$token->getToken().'/visiteur', [], $entetes);
            $this->assertResponseIsSuccessful();

            $evenement = function (string $type, array $payload, ?array $joueur = null, ?LaunchToken $lancement = null) use ($client, $token, $entetes): array {
                $client->jsonRequest('POST', '/api/launch/'.($lancement ?? $token)->getToken().'/events', ['type' => $type, 'payload' => $payload], $joueur ?? $entetes);
                $this->assertResponseIsSuccessful();

                return json_decode($client->getResponse()->getContent(), true)['gamification'];
            };

            // Médailles réservées au vainqueur de la manche (rang 1, ex aequo compris) ; XP de fin de manche pour tous (#333)
            $manche = fn (int $niveau, int $rang, int $viesPerdues): array => ['niveau' => $niveau, 'niveaux' => 8, 'pourcentage' => 74, 'score' => 40690, 'duree' => 95, 'viesRestantes' => 3 - $viesPerdues, 'viesPerdues' => $viesPerdues, 'rang' => $rang, 'joueurs' => 2];
            $gains = $evenement('niveau.termine', $manche(1, 2, 0));
            $this->assertSame(15, $gains['xp'][0]['points'], 'XP : 10 + 5 × niveau, même perdant');
            $this->assertSame([], $gains['medailles'], 'perdant de la manche 1 sans vie perdue : aucune médaille');
            $gains = $evenement('niveau.termine', $manche(2, 1, 2));
            $this->assertSame(20, $gains['xp'][0]['points']);
            $this->assertSame([], $gains['medailles'], 'gagnant de la manche 2 avec des vies perdues : aucune médaille');
            $gains = $evenement('niveau.termine', $manche(1, 1, 0));
            $this->assertSame(['Premier coup de pinceau', 'Sans une égratignure'], array_column($gains['medailles'], 'libelle'), 'gagnant de la manche 1 sans vie perdue');
            // Ex aequo à la première place : l'autre joueur, classé 1er lui aussi, gagne les mêmes médailles
            $tom = $this->enTetesJoueur($client, 'Tom');
            $lancementTom = new LaunchToken($em->find(Interactif::class, self::ID));
            $em->persist($lancementTom);
            $em->flush();
            $client->jsonRequest('POST', '/api/launch/'.$lancementTom->getToken().'/visiteur', [], $tom);
            $this->assertResponseIsSuccessful();
            $gains = $evenement('niveau.termine', $manche(1, 1, 0), $tom, $lancementTom);
            $this->assertSame(['Premier coup de pinceau', 'Sans une égratignure'], array_column($gains['medailles'], 'libelle'), 'ex aequo au rang 1 : médailles aussi');
            $gains = $evenement('partie.terminee', ['niveauAtteint' => 8, 'niveaux' => 8, 'score' => 300000, 'victoire' => true, 'rang' => 1, 'joueurs' => 2], $tom, $lancementTom);
            $this->assertSame(['Grand dévoilement'], array_column($gains['medailles'], 'libelle'), 'ex aequo à la dernière manche : médaille aussi');

            $fin = fn (int $rangDerniereManche): array => ['niveauAtteint' => 8, 'niveaux' => 8, 'score' => 300000, 'victoire' => 1 === $rangDerniereManche, 'rang' => 2, 'joueurs' => 2];
            $gains = $evenement('partie.terminee', ['niveauAtteint' => 3, 'niveaux' => 8, 'score' => 60690, 'victoire' => false, 'rang' => 2, 'joueurs' => 2]);
            $this->assertSame([[], []], [$gains['xp'], $gains['medailles']], 'abandon : rien');
            $gains = $evenement('partie.terminee', $fin(2));
            $this->assertSame([[], []], [$gains['xp'], $gains['medailles']], 'dernière manche perdue : ni bonus ni médaille');
            $gains = $evenement('partie.terminee', $fin(1));
            $this->assertSame(50, $gains['xp'][0]['points']);
            $this->assertSame(['Grand dévoilement'], array_column($gains['medailles'], 'libelle'), 'dernière manche gagnée');

            // Quiz du cartel : XP et « Petit voyageur » à la première bonne réponse, « Globe-trotteur » quand tout est juste
            $gains = $evenement('quiz.repondu', ['niveau' => 1, 'niveaux' => 8, 'juste' => false, 'points' => 0, 'secondes' => 30, 'bonnes' => 0]);
            $this->assertSame([[], []], [$gains['xp'], $gains['medailles']], 'mauvaise réponse : rien');
            $gains = $evenement('quiz.repondu', ['niveau' => 1, 'niveaux' => 8, 'juste' => true, 'points' => 1200, 'secondes' => 2, 'bonnes' => 1]);
            $this->assertSame(10, $gains['xp'][0]['points']);
            $this->assertSame(['Petit voyageur'], array_column($gains['medailles'], 'libelle'));
            $gains = $evenement('quiz.repondu', ['niveau' => 8, 'niveaux' => 8, 'juste' => true, 'points' => 900, 'secondes' => 16, 'bonnes' => 8]);
            $this->assertSame(['Globe-trotteur'], array_column($gains['medailles'], 'libelle'));

            // Reprise : la mémoire du joueur garde le niveau perdu et le record (#176), lue au lancement suivant
            $url = '/api/visiteur/moi/memoire/'.self::ID;
            $client->jsonRequest('PUT', $url, ['etat' => ['niveau' => 3, 'record' => 60690]], $entetes);
            $this->assertResponseIsSuccessful();
            $client->request('GET', $url, [], [], $entetes);
            $this->assertSame(['niveau' => 3, 'record' => 60690], json_decode($client->getResponse()->getContent(), true)['etat']);
            static::getContainer()->get(EntityManagerInterface::class)->clear(); // la mémoire part avec l'interactif (cascade de la base)
        } finally {
            $this->retirerJeu('devoilement');
        }
    }

    /**
     * Seul, on joue contre le bot du jeu (#334) : déclaré par `x-navinum.bot` (noms, niveaux, facile par défaut, champ
     * `niveauBot` réglé par placement) ; au départ d'une partie d'un seul joueur, le serveur l'ajoute ; il ne reçoit
     * ni XP ni médaille (seul le joueur qui envoie les événements est crédité).
     */
    public function testUnJoueurSeulJoueContreLeBotDuJeuQuiNEstJamaisCredite(): void
    {
        $schema = $this->manifeste()['configSchema'];
        $this->assertSame([], ConfigSchema::erreursDuSchema($schema), 'déclaration du bot valide');
        $bot = $schema['x-navinum']['bot'];
        $this->assertSame(['navigateur', ['facile', 'moyen', 'difficile'], 'facile', 'niveauBot'], [$bot['mode'], $bot['niveaux'], $bot['defaut'], $bot['champ']]);
        $this->assertSame(['enum' => $bot['niveaux'], 'default' => 'facile'], array_intersect_key($schema['properties']['niveauBot'], ['enum' => 1, 'default' => 1]));

        $client = static::createClient();
        $client->disableReboot();
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), fn (): string => 'id'));
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->chargerJeu('devoilement');
        try {
            $token = new LaunchToken($em->find(Interactif::class, self::ID));
            $em->persist($token);
            $em->flush();
            $alice = $this->enTetesJoueur($client, 'Alice');
            $client->jsonRequest('POST', '/api/launch/'.$token->getToken().'/visiteur', [], $alice);
            $this->assertResponseIsSuccessful();

            $l = ['launchToken' => $token->getToken()];
            $groupe = 'Dévoilement '.bin2hex(random_bytes(3));
            $client->jsonRequest('POST', '/api/session/create', ['playerName' => 'Alice', 'sessionId' => $groupe] + $l, $alice);
            $this->assertResponseIsSuccessful();
            $client->jsonRequest('POST', '/api/session/'.rawurlencode($groupe).'/start', $l, $alice);
            $this->assertResponseIsSuccessful();
            $session = json_decode((string) $client->getResponse()->getContent(), true)['session'];
            $this->assertCount(1, $session['players']);
            $this->assertCount(1, $session['bots'], 'un joueur seul a toujours un bot');
            $this->assertContains($session['bots'][0]['name'], $bot['noms']);
            $this->assertSame('facile', $session['bots'][0]['niveau'], 'facile par défaut');

            // Manche gagnée par le bot (Alice 2e sur 2) : Alice reçoit son XP de manche, rien n'est crédité au bot
            $client->jsonRequest('POST', '/api/launch/'.$token->getToken().'/events', ['type' => 'niveau.termine', 'payload' => [
                'niveau' => 1, 'niveaux' => 8, 'pourcentage' => 71, 'score' => 20000, 'duree' => 120, 'viesRestantes' => 3, 'viesPerdues' => 0, 'rang' => 2, 'joueurs' => 2,
            ]], $alice);
            $this->assertResponseIsSuccessful();
            $gains = json_decode((string) $client->getResponse()->getContent(), true)['gamification'];
            $this->assertCount(1, $gains['xp'], 'une seule ligne d\'XP : celle d\'Alice');
            $this->assertSame([], $gains['medailles'], 'médailles réservées au premier de la manche : ni Alice (2e) ni le bot');
            $em->clear(); // journal et XP partent avec l'interactif (cascade de la base)
        } finally {
            $this->retirerJeu('devoilement');
        }
    }
}
