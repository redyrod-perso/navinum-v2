<?php

namespace App\Tests\Functional;

use App\Entity\LaunchToken;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\JeuxDeDonnees\JeuxDeDonnees;
use App\Tests\Traits\DatabaseTestTrait;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Yaml\Yaml;

/**
 * Jeu de données « Passion cuisine » (#409) : le quiz et Dévoilement déclinés sur un thème par leur seule configuration.
 * Contenu complet et sourcé, configuration acceptée par le schéma de chaque jeu, aucune bonne réponse envoyée d'avance.
 */
class JeuPassionCuisineTest extends WebTestCase
{
    use DatabaseTestTrait;
    use JoueursTrait;

    private const JEU = 'passion-cuisine';
    private const DEVOILEMENT = '579aa144-dca7-4ed9-bb5a-c82d218a5154';

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
    }

    private static function dossier(): string
    {
        return \dirname(__DIR__, 2).'/data/jeux/'.self::JEU;
    }

    /** @return array<string, mixed> */
    private static function jeu(): array
    {
        return Yaml::parseFile(self::dossier().'/jeu.yaml');
    }

    /** @return array<string, mixed> configuration écrite dans le jeu de données, par rang d'étape */
    private static function config(int $rang): array
    {
        return self::jeu()['parcours']['a-table']['interactifs'][$rang]['config'];
    }

    public function testQuizTroisThemesDeDixQuestionsSourcees(): void
    {
        $quiz = self::config(0);
        $this->assertCount(3, $quiz['themes']);
        $intitules = [];
        foreach ($quiz['themes'] as $theme) {
            $this->assertCount($quiz['nbQuestions'], $theme['questions'], $theme['id'].' : toutes les questions sont posées');
            foreach ($theme['questions'] as $question) {
                $intitules[] = $question['question'];
                $this->assertCount(4, array_unique($question['reponses']), $question['question']);
                $this->assertNotEmpty($question['anecdote'], $question['question']);
            }
            // La bonne réponse n'est pas toujours à la même place
            $places = array_count_values(array_column($theme['questions'], 'correcte'));
            $this->assertCount(4, $places, $theme['id']);
            $this->assertLessThanOrEqual(4, max($places), $theme['id']);
        }
        $this->assertCount(30, array_unique($intitules));

        // Chaque question et chaque image a sa source, en commentaire juste au-dessus
        $lignes = file(self::dossier().'/jeu.yaml', \FILE_IGNORE_NEW_LINES);
        $sourcees = 0;
        foreach ($lignes as $i => $ligne) {
            if (preg_match('/^ +- (question|image): /', $ligne)) {
                $this->assertStringContainsString('# source : ', $lignes[$i - 1], $ligne);
                ++$sourcees;
            }
        }
        $this->assertSame(38, $sourcees);
        $this->assertStringContainsString('TEXTES À VALIDER', implode("\n", \array_slice($lignes, 0, 10)));
    }

    public function testDevoilementHuitImagesDontLeCartelNeDonnePasLaReponse(): void
    {
        $niveaux = self::config(1)['niveaux'];
        $this->assertCount(8, array_unique(array_column($niveaux, 'image')));
        foreach ($niveaux as $niveau) {
            $quiz = $niveau['quiz'];
            $this->assertCount(3, array_unique([$quiz['reponse'], ...$quiz['leurres']]), $niveau['titre']);
            // Mot principal de la réponse (« Rome (Italie) » : Rome ; « Des huîtres » : huîtres)
            preg_match('/^(?:(?:Une?|Des|Les?|Aux?|En) )?([^ (]+)/u', $quiz['reponse'], $mot);
            foreach (['titre', 'legende', 'anecdote', 'texteAlternatif', 'credit'] as $champ) {
                $this->assertNotEmpty($niveau[$champ], $niveau['titre'].' : '.$champ);
                $this->assertDoesNotMatchRegularExpression('/\b'.preg_quote($mot[1], '/').'\b/iu', $niveau[$champ], $niveau['titre'].' : '.$champ.' sans la réponse');
            }
        }
    }

    public function testImagesLibresLegeresEtCreditees(): void
    {
        $licences = (string) file_get_contents(self::dossier().'/LICENCE.md');
        foreach (self::jeu()['image'] as $cle => $image) {
            $this->assertContains($image['licence'], ['Domaine public', 'CC0'], $cle);
            $this->assertStringStartsWith('https://commons.wikimedia.org/wiki/File:', $image['source'], $cle);
            $this->assertStringContainsString("| `{$image['fichier']}` | {$image['titre']} | {$image['auteur']} | {$image['licence']} | <{$image['source']}> |", $licences, "$cle : même crédit dans LICENCE.md");
            $this->assertLessThan(350_000, filesize(self::dossier().'/'.$image['fichier']), "$cle : poids");
        }

        // Images de Dévoilement : livrées dans le dossier du jeu, créditées par son manifeste
        $dossier = \dirname(__DIR__, 2).'/public/interactifs/'.self::DEVOILEMENT;
        $credits = json_decode((string) file_get_contents($dossier.'/navinum.json'), true)['credits'];
        foreach (self::config(1)['niveaux'] as $niveau) {
            $this->assertFileExists($dossier.'/'.$niveau['image']);
            $this->assertLessThan(350_000, filesize($dossier.'/'.$niveau['image']), $niveau['titre'].' : poids');
            $this->assertSame(1, preg_match('/^\| `'.preg_quote($niveau['image'], '/').'` \| (.+?) \| (.+?) \| (Domaine public|CC0) \| <(.+?)> \|$/m', $licences, $ligne), $niveau['titre'].' : LICENCE.md');
            $this->assertContains(['titre' => $ligne[1], 'auteur' => $ligne[2], 'source' => $ligne[4], 'licence' => $ligne[3], 'modifications' => 'Image recadrée.'], $credits, $niveau['titre'].' : manifeste');
        }
    }

    public function testSimulationSansRienEcrire(): void
    {
        $this->manifestesAJour();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        static::getContainer()->get(JeuxDeDonnees::class)->charger(self::JEU, simuler: true);
        $em->clear();
        $this->assertNull($em->getRepository(Parcours::class)->findOneBy(['slug' => 'a-table']));
    }

    /** Chargé, lancé depuis ses étapes et joué : la bonne réponse et l'anecdote n'arrivent qu'une fois la question répondue. */
    public function testEtapesLanceesSansFuiteDesReponses(): void
    {
        $this->chargerJeu(self::JEU);
        $jetons = [];
        try {
            $em = static::getContainer()->get(EntityManagerInterface::class);
            $etapes = $em->getRepository(Parcours::class)->findOneBy(['slug' => 'a-table'])->getParcoursInteractifs()->toArray();
            usort($etapes, static fn (ParcoursInteractif $a, ParcoursInteractif $b): int => $a->getOrdre() <=> $b->getOrdre());
            $this->assertCount(2, $etapes);
            foreach ($etapes as $etape) {
                $em->persist($lancement = new LaunchToken($etape->getInteractif(), $etape));
                $jetons[] = $lancement->getToken();
            }
            $em->flush();

            // Quiz : questions et propositions publiques, rien de plus
            $publique = $this->configurationLancee($jetons[0]);
            $this->assertSame(['produits', 'recettes', 'gestes'], array_column($publique['themes'], 'id'));
            foreach ($publique['themes'] as $theme) {
                $this->assertCount(10, $theme['questions']);
                foreach ($theme['questions'] as $question) {
                    $this->assertSame([], array_intersect(['correcte', 'anecdote'], array_keys($question)), $question['question']);
                }
            }
            $attendue = self::config(0)['themes'][1]['questions'][0];
            $joueur = $this->enTetesJoueur($this->client, 'Léa');
            $groupe = 'Cuisine '.bin2hex(random_bytes(3));
            $l = ['launchToken' => $jetons[0]];
            $this->appel("/api/launch/{$jetons[0]}/visiteur", [], $joueur);
            $this->appel('/api/session/create', ['playerName' => 'Léa', 'sessionId' => $groupe] + $l, $joueur);
            $depart = $this->appel('/api/session/'.rawurlencode($groupe).'/start', ['variante' => 'recettes', 'epreuve' => '/themes/1/questions'] + $l, $joueur);
            $this->assertSame(10, $depart['session']['epreuve']['total']);
            $this->appel('/api/session/'.rawurlencode($groupe).'/commencer', ['element' => 0] + $l, $joueur); // temps limité par question
            $verdict = $this->appel('/api/session/'.rawurlencode($groupe).'/verifier', ['element' => 0, 'reponse' => $attendue['correcte']] + $l, $joueur);
            $this->assertTrue($verdict['juste']);
            $this->assertSame($attendue['anecdote'], $verdict['revele']['anecdote']);

            // Dévoilement : adresse complète de ses huit images, livrées avec le jeu
            $niveaux = $this->configurationLancee($jetons[1])['niveaux'];
            $this->assertCount(8, $niveaux);
            foreach ($niveaux as $niveau) {
                $this->assertStringContainsString('/interactifs/'.self::DEVOILEMENT.'/images/cuisine/', $niveau['image'], $niveau['titre']);
            }
        } finally {
            // Les lancements du test d'abord : le retrait du jeu emporte ses étapes
            $em = static::getContainer()->get(EntityManagerInterface::class);
            $em->createQuery('DELETE FROM '.LaunchToken::class.' l WHERE l.token IN (:jetons)')->setParameter('jetons', $jetons)->execute();
            $em->clear();
            $this->retirerJeu(self::JEU);
        }
        $this->assertNull(static::getContainer()->get(EntityManagerInterface::class)->getRepository(Parcours::class)->findOneBy(['slug' => 'a-table']), 'retiré');
    }

    /** @return array<string, mixed> la configuration reçue par le navigateur au lancement de l'étape */
    private function configurationLancee(string $jeton): array
    {
        $this->client->request('GET', '/api/launch/'.$jeton);
        $this->assertResponseIsSuccessful();

        return json_decode((string) $this->client->getResponse()->getContent(), true)['config'];
    }

    /**
     * @param array<string, mixed>  $corps
     * @param array<string, string> $entetes
     *
     * @return array<string, mixed>
     */
    private function appel(string $url, array $corps, array $entetes): array
    {
        $this->client->jsonRequest('POST', $url, $corps, $entetes);
        $this->assertResponseIsSuccessful();

        return json_decode((string) $this->client->getResponse()->getContent(), true);
    }
}
