<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\LogVisite;
use App\Entity\Medaille;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\Webhook;
use App\Entity\WebhookEnvoi;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Yaml\Yaml;

/**
 * Variable `difficulte` des règles de gamification (#571, `x-navinum.difficultes`).
 *
 * - Événement de `scoreSession` : niveau de la partie, jamais celui que déclare le navigateur.
 * - Événement hors `scoreSession` : valeur bornée aux niveaux proposés par le placement (sinon son niveau par défaut) ;
 *   le niveau de la partie l'emporte si l'événement nomme un groupe où joue ce visiteur.
 *
 * Scénario 1 : un **quiz fictif à trois niveaux** et à manches. Scénario 2 : **WorldTrip** (vrai schéma du manifeste,
 * vraie mission du jeu de données) avec deux niveaux.
 */
class GamificationDifficulteTest extends WebTestCase
{
    use JoueursTrait;

    private const MANCHE_1 = '/themes/0/questions';
    private const MANCHE_2 = '/themes/1/questions';

    private KernelBrowser $client;
    private string $s;
    private Interactif $jeu;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->s = bin2hex(random_bytes(4));
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private function enregistrerJeu(string $nom, array $schema, array $configuration, array $regles): void
    {
        foreach ($regles['medailles'] ?? [] as $regle) {
            $this->em()->persist((new Medaille())->setLibelle($regle['medaille'])->setIsUnique(false));
        }
        $this->jeu = (new Interactif())->setLibelle($nom.' '.$this->s)->setVariable((string) json_encode($schema))
            ->setConfiguration($configuration)
            ->setGamification($regles + ['xp' => [], 'medailles' => [], 'attribuables' => [], 'scoreSession' => []]);
        $this->em()->persist($this->jeu);
        $this->em()->flush();
    }

    /** Quiz fictif : deux manches d'une question ; récompenses par niveau, en partie et hors partie. */
    private function quiz(bool $niveaux = true): void
    {
        $question = static fn (int $correcte): array => ['question' => 'Q ?', 'reponses' => ['a', 'b', 'c'], 'correcte' => $correcte];
        $this->enregistrerJeu('Quiz à niveaux', [
            'type' => 'object',
            'x-navinum' => ['partie' => ['enchainement' => true]] + ($niveaux ? ['difficultes' => [
                'niveaux' => [['id' => 'doux', 'nom' => 'Doux'], ['id' => 'moyen', 'nom' => 'Moyen'], ['id' => 'corse', 'nom' => 'Corsé']],
                'defaut' => 'moyen',
            ]] : []),
            'properties' => ['themes' => ['type' => 'array', 'default' => [], 'items' => ['type' => 'object', 'properties' => [
                'questions' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                    'question' => ['type' => 'string'],
                    'reponses' => ['type' => 'array'],
                    'correcte' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => ['partage' => true]]],
                ]]],
            ]]]],
        ], ['themes' => [['questions' => [$question(0)]], ['questions' => [$question(1)]]]], [
            'xp' => [
                ['evenement' => 'manche.completed', 'points' => '10', 'si' => "termine and difficulte == 'doux'"],
                ['evenement' => 'manche.completed', 'points' => '20', 'si' => "termine and difficulte == 'moyen'"],
                ['evenement' => 'manche.completed', 'points' => 'score * 40', 'si' => "termine and difficulte == 'corse'"],
                ['evenement' => 'salle.vue', 'points' => '1', 'si' => "difficulte == 'doux'"],
                ['evenement' => 'salle.vue', 'points' => '2', 'si' => "difficulte == 'moyen'"],
                ['evenement' => 'salle.vue', 'points' => '3', 'si' => "difficulte == 'corse'"],
            ],
            'medailles' => [['medaille' => 'Corsé '.$this->s, 'evenement' => 'manche.completed', 'si' => "termine and difficulte == 'corse'"]],
            'scoreSession' => ['manche.completed'],
        ]);
    }

    private function post(string $url, array $data = [], string $joueur = 'Léa'): array
    {
        $this->client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($this->client, $joueur));
        $corps = json_decode((string) $this->client->getResponse()->getContent(), true);
        $this->assertTrue($this->client->getResponse()->isSuccessful(), "$url : ".json_encode($corps, \JSON_UNESCAPED_UNICODE));

        return $corps;
    }

    /** Lancement depuis une étape configurée par `$config`, rattaché à Léa. */
    private function lancer(array $config = []): string
    {
        $em = $this->em();
        $em->persist($parcours = (new Parcours())->setLibelle('Parcours '.$this->s.' '.bin2hex(random_bytes(3))));
        $em->persist($placement = (new ParcoursInteractif($parcours, $this->jeu))->setConfig($config));
        $em->persist($token = new LaunchToken($this->jeu, $placement));
        $em->flush();
        $this->post("/api/launch/{$token->getToken()}/visiteur");

        return $token->getToken();
    }

    private function appel(string $groupe, string $action, array $data = [], string $joueur = 'Léa'): array
    {
        return $this->post('/api/session/'.rawurlencode($groupe)."/$action?interactif=".$this->jeu->getId()->toRfc4122(), $data, $joueur);
    }

    /** Partie de `$joueur` au niveau `$niveau`, encore dans le lobby. */
    private function partie(string $launch, string $niveau, string $joueur = 'Léa', string $nom = 'Groupe'): string
    {
        $groupe = "$nom {$this->s}";
        $this->post('/api/session/create', ['playerName' => $joueur, 'sessionId' => $groupe, 'launchToken' => $launch], $joueur);
        $session = $this->appel($groupe, 'reglages', ['difficulte' => $niveau], $joueur)['session'];
        $this->assertSame($niveau, $session['difficulte']['id']);

        return $groupe;
    }

    private function evenement(string $launch, string $type, array $payload = []): array
    {
        return $this->post("/api/launch/$launch/events", ['type' => $type, 'payload' => $payload]);
    }

    /** @return list<int> */
    private static function points(array $reponse): array
    {
        return array_column($reponse['gamification']['xp'], 'points');
    }

    /** Données du dernier événement au journal de visite. */
    private function journal(array $reponse): array
    {
        $this->em()->clear();
        $evenements = json_decode((string) $this->em()->find(LogVisite::class, $reponse['logVisite'])->getResultats(), true);

        return end($evenements)['payload'];
    }

    public function testEnPartieLeNiveauDeLaPartieLEmporteSurCeluiQueDeclareLeNavigateur(): void
    {
        $this->quiz();
        $this->em()->createQuery('DELETE FROM '.Webhook::class)->execute();
        $this->em()->persist(new Webhook('test', 'http://webhook.test/x', ['partie.terminee'], 'whsec_test'));
        $launch = $this->lancer();
        $groupe = $this->partie($launch, 'doux');
        $this->appel($groupe, 'start', ['epreuve' => self::MANCHE_1]);
        $this->appel($groupe, 'verifier', ['element' => 0, 'reponse' => 0]);

        $reponse = $this->evenement($launch, 'manche.completed', ['groupe' => $groupe, 'difficulte' => 'corse']);

        $this->assertSame([10], self::points($reponse), 'niveau « doux » de la partie');
        $this->assertSame([], $reponse['gamification']['medailles']);
        $this->assertSame('doux', $this->journal($reponse)['difficulte'], 'journal : valeur contrôlée');
        $envois = $this->em()->getRepository(WebhookEnvoi::class)->findBy(['evenement' => 'partie.terminee']);
        $this->assertStringContainsString('"difficulte":"doux"', (string) json_encode(end($envois)->getDonnees()), 'webhook : valeur contrôlée');
    }

    public function testChaqueNiveauASesRecompensesMemePourUnResultatEnRetard(): void
    {
        $this->quiz();
        $launch = $this->lancer();
        $groupe = $this->partie($launch, 'corse');
        $this->appel($groupe, 'start', ['epreuve' => self::MANCHE_1]);
        $this->appel($groupe, 'verifier', ['element' => 0, 'reponse' => 0]);
        $this->appel($groupe, 'epreuve', ['epreuve' => self::MANCHE_2]);

        // Résultat de la manche 1, arrivé pendant la manche 2 (#481)
        $reponse = $this->evenement($launch, 'manche.completed', ['groupe' => $groupe, 'epreuveRang' => 1]);
        $this->assertSame([40], self::points($reponse));
        $this->assertSame(['Corsé '.$this->s], array_column($reponse['gamification']['medailles'], 'libelle'));

        // Manche jamais jouée : aucun niveau, même déclaré
        $inconnue = $this->evenement($launch, 'manche.completed', ['groupe' => $groupe, 'epreuveRang' => 9, 'difficulte' => 'corse']);
        $this->assertSame([], self::points($inconnue));
        $this->assertNull($this->journal($inconnue)['difficulte']);
    }

    public function testScoreSessionSansPartieRetrouveeNAPasDeNiveau(): void
    {
        $this->quiz();
        $launch = $this->lancer();
        $reponse = $this->evenement($launch, 'manche.completed', ['groupe' => 'Inconnu '.$this->s, 'termine' => true, 'difficulte' => 'corse']);

        $this->assertSame([], self::points($reponse));
        $this->assertNull($this->journal($reponse)['difficulte']);
    }

    public function testHorsPartieLeNiveauDeclareEstBorneAuxNiveauxDuPlacement(): void
    {
        $this->quiz();
        $launch = $this->lancer(['niveauxProposes' => ['doux', 'corse'], 'niveauParDefaut' => 'corse']);
        $cas = [
            'proposé' => [['difficulte' => 'doux'], 'doux', 1],
            'connu du jeu, pas proposé ici' => [['difficulte' => 'moyen'], 'corse', 3],
            'inconnu' => [['difficulte' => 'facile'], 'corse', 3],
            'mal formé' => [['difficulte' => ['doux']], 'corse', 3],
            'vrai n\'est pas un niveau' => [['difficulte' => true], 'corse', 3],
            'absent' => [[], 'corse', 3],
        ];
        foreach ($cas as $nom => [$payload, $niveau, $points]) {
            $reponse = $this->evenement($launch, 'salle.vue', $payload + ['salle' => 'A']);
            $this->assertSame([$points], self::points($reponse), $nom);
            $this->assertEquals(['difficulte' => $niveau, 'salle' => 'A'], $this->journal($reponse), $nom);
        }
    }

    /** #760 : XP d'un troisième niveau optionnel, seulement là où l'étape le propose. */
    public function testNiveauOptionnelCompteSeulementDansUneEtapeQuiLePropose(): void
    {
        $this->quiz();
        $schema = json_decode((string) $this->jeu->getVariable(), true);
        $schema['x-navinum']['difficultes']['niveaux'][2]['optionnel'] = true;
        $this->jeu->setVariable((string) json_encode($schema));
        $this->em()->flush();
        $points = function (array $config): array {
            $this->jeu = $this->em()->find(Interactif::class, $this->jeu->getId());

            return self::points($this->evenement($this->lancer($config), 'salle.vue', ['difficulte' => 'corse']));
        };
        $this->assertSame([2], $points([]), 'étape sans réglage : niveau par défaut');
        $this->assertSame([3], $points(['niveauxProposes' => ['doux', 'moyen', 'corse']]));
    }

    public function testHorsPartieSansReglageDuPlacementLeDefautEstCeluiDuManifeste(): void
    {
        $this->quiz();
        $this->assertSame([2], self::points($this->evenement($this->lancer(), 'salle.vue')));
    }

    public function testHorsPartieLeNiveauDuGroupeDuJoueurLEmporte(): void
    {
        $this->quiz();
        $launch = $this->lancer();
        $this->partie($launch, 'corse');
        $this->partie($launch, 'corse', 'Tom', 'Autre groupe');

        $sien = $this->evenement($launch, 'salle.vue', ['groupe' => 'Groupe '.$this->s, 'difficulte' => 'doux']);
        $this->assertSame([3], self::points($sien), 'niveau de sa partie');
        $this->assertSame('corse', $this->journal($sien)['difficulte']);

        foreach (['Autre groupe '.$this->s => 'un groupe où il ne joue pas', 'Inconnu '.$this->s => 'un groupe inconnu'] as $groupe => $nom) {
            $this->assertSame([1], self::points($this->evenement($launch, 'salle.vue', ['groupe' => $groupe, 'difficulte' => 'doux'])), $nom);
            $this->assertSame([2], self::points($this->evenement($launch, 'salle.vue', ['groupe' => $groupe])), $nom);
        }
    }

    public function testJeuSansNiveauxLaValeurDeclareeNeCompteJamais(): void
    {
        $this->quiz(false);
        $launch = $this->lancer();

        $reponse = $this->evenement($launch, 'salle.vue', ['difficulte' => 'corse']);
        $this->assertSame([], self::points($reponse), 'donnée déclarée : absente des règles (#477)');
        $this->assertSame(['difficulte' => 'corse'], $this->journal($reponse), 'journal inchangé');

        $groupe = 'Groupe '.$this->s;
        $this->post('/api/session/create', ['playerName' => 'Léa', 'sessionId' => $groupe, 'launchToken' => $launch]);
        $this->appel($groupe, 'start', ['epreuve' => self::MANCHE_1]);
        $this->appel($groupe, 'verifier', ['element' => 0, 'reponse' => 0]);
        $reponse = $this->evenement($launch, 'manche.completed', ['groupe' => $groupe, 'difficulte' => 'corse']);
        $this->assertSame([], self::points($reponse));
        $this->assertNull($this->journal($reponse)['difficulte']);
    }

    /** WorldTrip : la mission de Rosa au niveau de la partie, puis le carnet des monuments, envoyé hors partie. */
    public function testWorldTripRecompensesParNiveau(): void
    {
        $racine = static::getContainer()->getParameter('kernel.project_dir');
        $schema = json_decode((string) file_get_contents("$racine/public/interactifs/321b5d33-b5da-446b-9b93-089f113df25a/navinum.json"), true)['configSchema'];
        $schema['x-navinum']['difficultes'] = ['niveaux' => [['id' => 'decouverte', 'nom' => 'Découverte'], ['id' => 'aventure', 'nom' => 'Aventure']], 'defaut' => 'decouverte'];
        $voyage = Yaml::parseFile("$racine/data/jeux/voyages-test/jeu.yaml")['parcours']['marche-mediterraneen']['interactifs'][0]['config'];
        $this->enregistrerJeu('WorldTrip', $schema, $voyage, [
            'xp' => [['evenement' => 'mission.terminee', 'points' => "total * (difficulte == 'aventure' ? 20 : 15)", 'si' => 'termine']],
            'medailles' => [
                ['medaille' => 'Monuments en Découverte '.$this->s, 'evenement' => 'monuments.decouverts', 'si' => "difficulte == 'decouverte'"],
                ['medaille' => 'Monuments en Aventure '.$this->s, 'evenement' => 'monuments.decouverts', 'si' => "difficulte == 'aventure'"],
            ],
            'scoreSession' => ['mission.terminee'],
        ]);
        $launch = $this->lancer();
        $groupe = $this->partie($launch, 'aventure', 'Léa', 'Voyage');
        $this->appel($groupe, 'start', ['variante' => 'etal-de-rosa', 'epreuve' => '/destinations/0/missions/0/etapes']);
        foreach (['2', '3', 'marche/pres-fontaine'] as $etape => $reponse) {
            $this->assertTrue($this->appel($groupe, 'verifier', ['element' => $etape, 'reponse' => $reponse])['juste']);
        }
        $this->assertSame([60], self::points($this->evenement($launch, 'mission.terminee', ['groupe' => $groupe, 'difficulte' => 'decouverte'])), '3 étapes × 20');

        $medailles = fn (array $payload): array => array_column($this->evenement($launch, 'monuments.decouverts', $payload + ['scene' => 'marche', 'decouverts' => 8, 'total' => 8])['gamification']['medailles'], 'libelle');
        $this->assertSame(['Monuments en Aventure '.$this->s], $medailles(['groupe' => $groupe]), 'niveau du voyage à plusieurs');
        $this->assertSame(['Monuments en Aventure '.$this->s], $medailles(['difficulte' => 'aventure']), 'voyage seul : niveau choisi');
        $this->assertSame(['Monuments en Découverte '.$this->s], $medailles([]), 'niveau par défaut');
    }
}
