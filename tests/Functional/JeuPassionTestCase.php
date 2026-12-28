<?php

namespace App\Tests\Functional;

use App\Entity\LaunchToken;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\JeuxDeDonnees\JeuxDeDonnees;
use App\Portail\Credits;
use App\Tests\Traits\DatabaseTestTrait;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Yaml\Yaml;

/**
 * Tronc commun des jeux de données « passion » (#409, #738) : le quiz, Dévoilement et les 7 différences déclinés sur un thème par
 * leur seule configuration, dans un parcours de trois étapes.
 * Contenu complet et sourcé, configuration acceptée par le schéma de chaque jeu, aucune bonne réponse envoyée d'avance.
 *
 * Un jeu de plus : une classe qui étend celle-ci et donne ses constantes.
 */
abstract class JeuPassionTestCase extends WebTestCase
{
    use DatabaseTestTrait;
    use JoueursTrait;

    /** Nom du jeu de données (dossier de data/jeux). */
    protected const JEU = '';
    /** Clé et slug du parcours. */
    protected const PARCOURS = '';
    /** @var list<string> identifiants des thèmes du quiz, dix questions chacun */
    protected const THEMES = [];
    /** Nombre de niveaux de Dévoilement. */
    protected const NIVEAUX = 0;
    /** @var array<string, string> scènes des 7 différences : identifiant => niveau */
    protected const SCENES = [];
    /** @var list<string> scènes reprises telles quelles du jeu `sept-differences`, images livrées avec l'interactif */
    protected const SCENES_REPRISES = [];
    /** @var array<string, string> slug de chaque étape => clé de son image */
    protected const IMAGES_DES_ETAPES = [];

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
    }

    protected static function dossier(): string
    {
        return \dirname(__DIR__, 2).'/data/jeux/'.static::JEU;
    }

    /** @return array<string, mixed> */
    protected static function jeu(): array
    {
        return Yaml::parseFile(self::dossier().'/jeu.yaml');
    }

    /** @return array<string, mixed> configuration écrite dans le jeu de données, par rang d'étape */
    protected static function config(int $rang): array
    {
        return self::jeu()['parcours'][static::PARCOURS]['interactifs'][$rang]['config'];
    }

    /** Fichier d'une image : référence `@image:cle` du jeu de données, ou fichier livré avec les 7 différences (`scenes/…`). */
    protected static function fichier(string $reference): string
    {
        if (!str_starts_with($reference, '@image:')) {
            return \dirname(__DIR__, 2).'/'.\dirname(self::jeu()['interactif']['differences']['manifeste']).'/'.$reference;
        }

        return self::dossier().'/'.self::jeu()['image'][substr($reference, \strlen('@image:'))]['fichier'];
    }

    /** @return list<array<string, mixed>> scènes des 7 différences propres à ce jeu de données */
    private static function scenesPropres(): array
    {
        return array_values(array_filter(self::config(2)['scenes'], static fn (array $s): bool => !\in_array($s['id'], static::SCENES_REPRISES, true)));
    }

    public function testQuizDixQuestionsSourceesParTheme(): void
    {
        $quiz = self::config(0);
        $this->assertSame(static::THEMES, array_column($quiz['themes'], 'id'));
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
        $this->assertCount(10 * \count(static::THEMES), array_unique($intitules));

        // Chaque question et chaque image a sa source, en commentaire juste au-dessus
        $lignes = file(self::dossier().'/jeu.yaml', \FILE_IGNORE_NEW_LINES);
        $sourcees = 0;
        foreach ($lignes as $i => $ligne) {
            if (preg_match('/^ +- (question|image): /', $ligne)) {
                $this->assertStringContainsString('# source : ', $lignes[$i - 1], $ligne);
                ++$sourcees;
            }
        }
        $this->assertSame(10 * \count(static::THEMES) + static::NIVEAUX, $sourcees);
        $this->assertStringContainsString('TEXTES À VALIDER', implode("\n", \array_slice($lignes, 0, 10)));
    }

    public function testDevoilementLeCartelNeDonnePasLaReponse(): void
    {
        $niveaux = self::config(1)['niveaux'];
        $this->assertCount(static::NIVEAUX, $niveaux);
        $this->assertCount(static::NIVEAUX, array_unique(array_column($niveaux, 'image')));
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

    public function testSeptDifferencesScenesSourcees(): void
    {
        $scenes = self::config(2)['scenes'];
        $this->assertSame(static::SCENES, array_column($scenes, 'niveau', 'id'));
        foreach ($scenes as $scene) {
            $differences = $scene['differences'];
            $this->assertCount(7, $differences, $scene['id']);
            $this->assertCount(7, array_unique(array_column($differences, 'libelle')), $scene['id']);
            foreach ($differences as $i => $d) {
                $this->assertNotEmpty($d['anecdote'], $d['libelle']);
                // Mêmes règles que les scènes d'origine : objets entiers en facile, petits détails en difficile
                'facile' === $scene['niveau'] ? $this->assertGreaterThan(50, $d['r'], $d['libelle']) : $this->assertLessThanOrEqual(30, $d['r'], $d['libelle']);
                foreach (\in_array($scene['id'], static::SCENES_REPRISES, true) ? [] : \array_slice($differences, $i + 1) as $autre) {
                    $this->assertGreaterThan($d['r'] + $autre['r'], hypot($d['x'] - $autre['x'], $d['y'] - $autre['y']), $d['libelle'].' / '.$autre['libelle'].' : zones séparées');
                }
            }
        }
        $lignes = file(self::dossier().'/jeu.yaml', \FILE_IGNORE_NEW_LINES);
        $sourcees = 0;
        foreach ($lignes as $i => $ligne) {
            if (preg_match('/^ +- (\{ x: |id: ('.implode('|', array_keys(static::SCENES)).')$)/', $ligne)) {
                $this->assertStringContainsString('# source : ', $lignes[$i - 1], $ligne);
                ++$sourcees;
            }
        }
        $this->assertSame(8 * \count(static::SCENES), $sourcees);
    }

    /** Les deux images d'une scène ne diffèrent que dans les zones, et nettement dans chacune. */
    public function testSeptDifferencesRienNeChangeHorsDesZones(): void
    {
        $pas = 4; // moyenne par carré de 4 pixels : efface le bruit de la compression
        // Les scènes reprises de `sept-differences`, composées autrement, ne sont pas des retouches d'une même image
        foreach (self::scenesPropres() as $scene) {
            $vues = [];
            foreach (['image', 'imageModifiee'] as $champ) {
                $this->assertSame([$scene['largeur'], $scene['hauteur']], \array_slice(getimagesize(self::fichier($scene[$champ])), 0, 2), $scene[$champ]);
                [$l, $h] = [intdiv($scene['largeur'], $pas), intdiv($scene['hauteur'], $pas)];
                imagecopyresampled($vues[$champ] = imagecreatetruecolor($l, $h), imagecreatefromstring((string) file_get_contents(self::fichier($scene[$champ]))), 0, 0, 0, 0, $l, $h, $scene['largeur'], $scene['hauteur']);
            }
            $dehors = 0;
            $dedans = array_fill(0, 7, 0);
            for ($x = 0; $x < $l; ++$x) {
                for ($y = 0; $y < $h; ++$y) {
                    [$a, $b] = [imagecolorat($vues['image'], $x, $y), imagecolorat($vues['imageModifiee'], $x, $y)];
                    $ecart = max(array_map(static fn (int $d): int => abs(($a >> $d & 255) - ($b >> $d & 255)), [0, 8, 16]));
                    $zone = array_find_key($scene['differences'], static fn (array $d): bool => hypot(($x + 0.5) * $pas - $d['x'], ($y + 0.5) * $pas - $d['y']) <= $d['r']);
                    null === $zone ? $dehors = max($dehors, $ecart) : $dedans[$zone] = max($dedans[$zone], $ecart);
                }
            }
            $this->assertLessThan(20, $dehors, $scene['id'].' : rien ne change hors des zones');
            foreach ($dedans as $zone => $ecart) {
                $this->assertGreaterThan(50, $ecart, $scene['differences'][$zone]['libelle'].' : différence nette');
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

        // Les images des étapes viennent toutes du jeu de données (#631) : rien du thème dans le dossier d'un interactif
        $references = [...array_column(self::config(1)['niveaux'], 'image'), ...array_column(self::scenesPropres(), 'image'), ...array_column(self::scenesPropres(), 'imageModifiee')];
        $this->assertCount(static::NIVEAUX + 2 * (\count(static::SCENES) - \count(static::SCENES_REPRISES)), array_unique($references));
        foreach ($references as $reference) {
            $this->assertFileExists(self::fichier($reference), $reference);
        }
    }

    public function testSimulationSansRienEcrire(): void
    {
        $this->manifestesAJour();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        static::getContainer()->get(JeuxDeDonnees::class)->charger(static::JEU, simuler: true);
        $em->clear();
        $this->assertNull($em->getRepository(Parcours::class)->findOneBy(['slug' => static::PARCOURS]));
    }

    /** Chargé, lancé depuis ses étapes et joué : la bonne réponse et l'anecdote n'arrivent qu'une fois la question répondue. */
    public function testEtapesLanceesSansFuiteDesReponses(): void
    {
        $this->chargerJeu(static::JEU);
        $jetons = [];
        try {
            $em = static::getContainer()->get(EntityManagerInterface::class);
            $etapes = $em->getRepository(Parcours::class)->findOneBy(['slug' => static::PARCOURS])->getParcoursInteractifs()->toArray();
            usort($etapes, static fn (ParcoursInteractif $a, ParcoursInteractif $b): int => $a->getOrdre() <=> $b->getOrdre());
            $this->assertCount(3, $etapes);
            foreach ($etapes as $etape) {
                $em->persist($lancement = new LaunchToken($etape->getInteractif(), $etape));
                $jetons[] = $lancement->getToken();
            }
            $em->flush();

            // Quiz : questions et propositions publiques, rien de plus
            $publique = $this->configurationLancee($jetons[0]);
            $this->assertSame(static::THEMES, array_column($publique['themes'], 'id'));
            foreach ($publique['themes'] as $theme) {
                $this->assertCount(10, $theme['questions']);
                foreach ($theme['questions'] as $question) {
                    $this->assertSame([], array_intersect(['correcte', 'anecdote'], array_keys($question)), $question['question']);
                }
            }
            $attendue = self::config(0)['themes'][1]['questions'][0];
            $joueur = $this->enTetesJoueur($this->client, 'Léa');
            $groupe = 'Passion '.bin2hex(random_bytes(3));
            $l = ['launchToken' => $jetons[0]];
            $this->appel("/api/launch/{$jetons[0]}/visiteur", [], $joueur);
            $this->appel('/api/session/create', ['playerName' => 'Léa', 'sessionId' => $groupe] + $l, $joueur);
            $depart = $this->appel('/api/session/'.rawurlencode($groupe).'/start', ['variante' => static::THEMES[1], 'epreuve' => '/themes/1/questions'] + $l, $joueur);
            $this->assertSame(10, $depart['session']['epreuve']['total']);
            $this->appel('/api/session/'.rawurlencode($groupe).'/commencer', ['element' => 0] + $l, $joueur); // temps limité par question
            $verdict = $this->appel('/api/session/'.rawurlencode($groupe).'/verifier', ['element' => 0, 'reponse' => $attendue['correcte']] + $l, $joueur);
            $this->assertTrue($verdict['juste']);
            $this->assertSame($attendue['anecdote'], $verdict['revele']['anecdote']);

            // Dévoilement : adresse complète de chaque image, dans la médiathèque
            $niveaux = $this->configurationLancee($jetons[1])['niveaux'];
            $this->assertCount(static::NIVEAUX, $niveaux);
            foreach ($niveaux as $niveau) {
                $this->assertMatchesRegularExpression('#^https?://[^/]+/medias/.+\.webp$#', $niveau['image'], $niveau['titre']);
            }

            // Chaque étape montre une image de l'exposition, pas celle du jeu (#650)
            $this->client->request('GET', '/api/portail/catalogue');
            $catalogue = json_decode((string) $this->client->getResponse()->getContent(), true)['expositions'];
            $images = array_column(array_merge(...array_column(array_merge(...array_column($catalogue, 'parcours')), 'etapes')), 'image', 'slug');
            foreach (static::IMAGES_DES_ETAPES as $slug => $cle) {
                $this->assertSame('etape', $images[$slug]['origine'], $slug);
                $this->assertSame(self::jeu()['image'][$cle]['texteAlternatif'], $images[$slug]['texteAlternatif'], $slug);
            }

            // Crédits des images d'une étape : ceux de la médiathèque, avec le jeu qui les montre (#631)
            $credits = array_column(static::getContainer()->get(Credits::class)->visibles()['interactifs'], 'credits', 'libelle');
            $titres = static fn (array $references): array => array_map(static fn (string $r): string => self::jeu()['image'][substr($r, \strlen('@image:'))]['titre'], $references);
            $this->assertSame([], array_diff($titres(array_column(self::config(1)['niveaux'], 'image')), array_column($credits['Dévoilement'], 'titre')));
            $this->assertSame([], array_diff($titres(array_column(self::scenesPropres(), 'image')), array_column($credits['7 différences'], 'titre')));

            // 7 différences : ni zone, ni libellé, ni anecdote avant la trouvaille ; vérifiées par le serveur
            $publique = $this->configurationLancee($jetons[2]);
            $this->assertSame(array_keys(static::SCENES), array_column($publique['scenes'], 'id'));
            $visible = json_encode($publique, \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES);
            $l = ['launchToken' => $jetons[2]];
            $this->appel("/api/launch/{$jetons[2]}/visiteur", [], $joueur);
            foreach (self::config(2)['scenes'] as $rang => $scene) {
                \in_array($scene['id'], static::SCENES_REPRISES, true)
                    ? $this->assertStringEndsWith($scene['imageModifiee'], $publique['scenes'][$rang]['imageModifiee'])
                    : $this->assertMatchesRegularExpression('#^https?://[^/]+/medias/.+\.webp$#', $publique['scenes'][$rang]['imageModifiee'], $scene['id']);
                foreach ($scene['differences'] as $d) {
                    $this->assertStringNotContainsString($d['libelle'], $visible);
                    $this->assertStringNotContainsString($d['anecdote'], $visible);
                }
                $groupe = 'Coup d œil '.bin2hex(random_bytes(3));
                $url = '/api/session/'.rawurlencode($groupe);
                $this->appel('/api/session/create', ['playerName' => 'Léa', 'sessionId' => $groupe] + $l, $joueur);
                $depart = $this->appel($url.'/start', ['variante' => $scene['id'], 'epreuve' => "/scenes/$rang/differences"] + $l, $joueur);
                $this->assertSame(7, $depart['session']['epreuve']['total']);
                $this->assertFalse($this->appel($url.'/verifier', ['reponse' => ['x' => 1000, 'y' => 20]] + $l, $joueur)['juste'], 'à côté');
                foreach ($scene['differences'] as $d) {
                    $verdict = $this->appel($url.'/verifier', ['reponse' => ['x' => $d['x'], 'y' => $d['y']]] + $l, $joueur);
                    $this->assertTrue($verdict['juste'], $d['libelle']);
                    $this->assertSame($d['anecdote'], $verdict['revele']['anecdote']);
                }
                $this->assertSame('finished', $verdict['session']['status']);
            }
        } finally {
            // Les lancements du test d'abord : le retrait du jeu emporte ses étapes
            $em = static::getContainer()->get(EntityManagerInterface::class);
            $em->createQuery('DELETE FROM '.LaunchToken::class.' l WHERE l.token IN (:jetons)')->setParameter('jetons', $jetons)->execute();
            $em->clear();
            $this->retirerJeu(static::JEU);
        }
        $this->assertNull(static::getContainer()->get(EntityManagerInterface::class)->getRepository(Parcours::class)->findOneBy(['slug' => static::PARCOURS]), 'retiré');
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
