<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Media;
use App\Entity\Organisateur;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\User;
use App\Partie\ConfigurationPartie;
use App\Service\FormulaireConfiguration;
use App\Service\ManifestImporter;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** Page des réglages d'une étape (#822, #824) : ce qu'elle reçoit, ce que le serveur accepte. Le script : reglages-admin.test.cjs. */
final class ReglagesDEtapeTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const SCHEMA = [
        'type' => 'object', 'required' => ['duree', 'salles'],
        'properties' => [
            'duree' => ['type' => 'integer', 'title' => 'Durée', 'minimum' => 0, 'maximum' => 60, 'default' => 10],
            'mot' => ['type' => 'string', 'title' => 'Mot', 'default' => 'sesame', 'x-navinum' => ['secret' => true]],
            'salles' => ['type' => 'array', 'title' => 'Salles', 'items' => ['type' => 'string', 'title' => 'Salle', 'minLength' => 1], 'default' => ['Rouge', 'Bleue']],
        ],
    ];

    private KernelBrowser $client;
    private string $s;
    private string $url;
    private string $etape;
    private Organisateur $sien;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->em()->getConnection()->beginTransaction();
        $this->s = bin2hex(random_bytes(4));
        $jeu = (new Interactif())->setLibelle("Jeu $this->s")->setVariable((string) json_encode(self::SCHEMA));
        $this->sien = (new Organisateur())->setLibelle("Sien $this->s");
        $expo = (new Exposition())->setLibelle("E $this->s")->setOrganisateurEditeur($this->sien);
        $parcours = (new Parcours())->setLibelle("P $this->s")->addExposition($expo);
        $etape = $parcours->addInteractif($jeu);
        foreach ([$jeu, $this->sien, $expo, $parcours, $etape] as $element) {
            $this->em()->persist($element);
        }
        $this->em()->flush();
        $this->etape = $etape->getId()->toRfc4122();
        $this->url = '/admin/parcours/'.$parcours->getId()->toRfc4122().'/interactifs/'.$this->etape.'/reglages';
        $this->em()->clear();
        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->em()->find(Organisateur::class, $this->sien->getId()));
    }

    protected function tearDown(): void
    {
        $connexion = $this->em()->getConnection();
        while ($connexion->isTransactionActive()) {
            $connexion->rollBack();
        }
        parent::tearDown();
        unset($this->client);
    }

    public function testLaPageDonneLeSchemaLesSectionsEtLesReglages(): void
    {
        $donnees = $this->ouvrir();
        $this->assertSame(['general', 'jeu'], array_column($donnees['sections'], 'id'));
        $this->assertSame(['duree', 'mot', 'salles'], $donnees['sections'][1]['champs']);
        $this->assertSame(10, $donnees['page']['config']['duree']);
        $this->assertArrayNotHasKey('modeBorne', $donnees['page']['config'], 'l\'exposition décide');
        $this->assertSame("Jeu $this->s", $donnees['page']['repli']);
        // Elle remplace la page « config », qui reste le secours sans script : chacune mène à l'autre
        $secours = str_replace('/reglages', '/config', $this->url);
        $crawler = $this->client->getCrawler();
        $this->assertCount(1, $crawler->filter('noscript a[href="'.$secours.'"]'));
        $this->assertCount(1, $crawler->filter('a[download][href="'.$secours.'/export"]'));
        $this->assertNull($donnees['essayer'], 'ce jeu n\'a pas d\'adresse');
        $crawler = $this->client->request('GET', $secours);
        $this->assertCount(1, $crawler->filter('#config-form'));
        $this->assertGreaterThan(0, $crawler->filter('a[href="'.$this->url.'"]')->count());
        $crawler = $this->client->request('GET', strstr($this->url, '/interactifs', true));
        $this->assertGreaterThan(0, $crawler->filter('a[href="'.$this->url.'"]')->count());
        $this->assertCount(0, $crawler->filter('a[href="'.$secours.'"]'));
    }

    public function testEnregistreDUnCoupSeulementCeQuiDiffere(): void
    {
        $page = $this->ouvrir()['page'];
        $page['config']['duree'] = 20;
        $page['etape'] = ['titre' => 'Mon titre', 'image' => '/medias/a.webp', 'slug' => 'mon-jeu'];
        $reponse = $this->envoyer($page);
        $this->assertResponseIsSuccessful();
        $etape = $this->etape();
        $this->assertSame(['duree' => 20], $etape->getConfig());
        $this->assertSame(['Mon titre', '/medias/a.webp', 'mon-jeu'], [$etape->getTitre(), $etape->getImage(), $etape->getSlug()]);
        $this->assertNotSame($page['etat'], $reponse['page']['etat']);

        // Avec l'état rendu, on enregistre de nouveau ; revenue aux valeurs du jeu, l'étape n'a plus rien en propre
        $suite = $reponse['page'];
        $suite['config']['duree'] = 10;
        $this->envoyer($suite);
        $this->assertResponseIsSuccessful();
        $this->assertNull($this->etape()->getConfig());
    }

    /** #823 : une liste est gardée telle qu'envoyée, jamais mêlée à celle du jeu. */
    public function testUneListeReordonneeRaccourcieOuAllongeeEstGardeeEntiere(): void
    {
        $page = $this->ouvrir()['page'];
        foreach ([['Bleue', 'Rouge'], ['Bleue'], ['Bleue', 'Bleue', 'Verte'], []] as $salles) {
            $page['config']['salles'] = $salles;
            $page = $this->envoyer($page)['page'];
            $this->assertResponseIsSuccessful();
            $this->assertSame($salles, $page['config']['salles']);
            $this->assertSame(['salles' => $salles], $this->etape()->getConfig());
        }
        $page['config']['salles'] = ['Bleue', ''];
        $this->envoyer($page);
        $this->assertResponseStatusCodeSame(422);
        $this->assertSame(['salles' => []], $this->etape()->getConfig());
    }

    public function testLesMiniaturesDeLaMediathequeSontDonnees(): void
    {
        $media = (new Media())->setTitre("Phare $this->s")->setFichier("phare-$this->s.webp")->setMiniature("mini-$this->s.webp")->setTypeMime('image/webp')->setNomOriginal('phare.webp')->setTaille(1);
        $this->em()->persist($media);
        $this->em()->flush();
        $this->assertSame($media->getAdresseMiniature(), $this->ouvrir()['miniatures'][$media->getAdresse()] ?? null);
    }

    public function testUnRefusNEnregistreRien(): void
    {
        $page = $this->ouvrir()['page'];
        $slug = $page['etape']['slug'];
        $page['config']['duree'] = 600;
        $page['etape'] = ['titre' => 'Mon titre', 'image' => 'javascript:alert(1)', 'slug' => 'Pas Bon'];
        $reponse = $this->envoyer($page);
        $this->assertResponseStatusCodeSame(422);
        $this->assertSame(['VALIDATION', ['jeu', 'etape', 'etape']], [$reponse['code'], array_column($reponse['erreurs'], 'section')]);
        $this->assertStringContainsString('« Durée »', $reponse['erreurs'][0]['message']);
        $this->assertSame([['duree'], ['image'], ['slug']], array_column($reponse['erreurs'], 'chemin'));

        // Une étape correcte ne passe pas non plus si la configuration est refusée, et l'inverse
        $this->envoyer(['etape' => ['titre' => 'Mon titre', 'image' => '', 'slug' => $slug]] + $page);
        $this->assertResponseStatusCodeSame(422);
        $this->envoyer(['config' => ['duree' => 20] + $page['config']] + $page);
        $this->assertResponseStatusCodeSame(422);
        $etape = $this->etape();
        $this->assertSame([null, null, null, $slug], [$etape->getConfig(), $etape->getTitre(), $etape->getImage(), $etape->getSlug()]);
    }

    /** #824 : chaque refus nomme le réglage en cause, pour s'écrire à côté. */
    public function testChaqueRefusDonneLeCheminDuReglage(): void
    {
        $page = $this->ouvrir()['page'];
        $schema = self::SCHEMA;
        $schema['properties']['tableaux'] = ['type' => 'array', 'title' => 'Tableaux', 'items' => ['type' => 'object', 'title' => 'Tableau', 'required' => ['nom'], 'properties' => [
            'nom' => ['type' => 'string', 'title' => 'Nom'], 'vue' => ['type' => 'string', 'title' => 'Vue', 'format' => 'navinum-media'],
        ]]];
        $this->etape()->getInteractif()->setVariable((string) json_encode($schema));
        $this->em()->flush();
        $config = ['salles' => ['Rouge', ''], 'tableaux' => [['nom' => 'A'], ['vue' => '/medias/absente.webp', 'autre' => 1]]] + $page['config'];
        unset($config['duree']);
        $this->client->request('POST', $this->url.'/verifier', ['_token' => $this->jeton, 'donnees' => json_encode(['config' => $config])]);
        $this->assertResponseIsSuccessful();
        $erreurs = json_decode((string) $this->client->getResponse()->getContent(), true)['erreurs'];
        $chemins = array_map(static fn (array $e): string => implode('.', $e['chemin']), $erreurs);
        sort($chemins);
        $this->assertSame(['duree', 'salles.1', 'tableaux.1.autre', 'tableaux.1.nom', 'tableaux.1.vue'], $chemins);
        $this->em()->clear();
        $this->assertNull($this->etape()->getConfig(), 'rien n\'est enregistré');
    }

    /** #824 : le jeu s'ouvre avec les réglages de la page ; l'étape, elle, ne change pas. */
    public function testEssayerSansEnregistrer(): void
    {
        $this->etape()->getInteractif()->setUrlFichierInteractif('https://jeu.test/');
        $this->em()->flush();
        $donnees = $this->ouvrir();
        $config = ['duree' => 20, 'mot' => '•••', 'modeBorne' => true] + $donnees['page']['config'];
        $essayer = function (array $config, ?string $jeton = null) use ($donnees): array {
            $this->client->request('POST', $donnees['essayer'], ['_token' => $jeton ?? $this->jeton, 'donnees' => json_encode(['config' => $config])]);

            return json_decode((string) $this->client->getResponse()->getContent(), true);
        };
        $essayer($config, 'faux');
        $this->assertResponseStatusCodeSame(403);
        $this->assertSame([['duree']], array_column($essayer(['duree' => 600] + $config)['erreurs'], 'chemin'));
        $this->assertResponseStatusCodeSame(422);
        $this->assertSame(0, $this->em()->getRepository(LaunchToken::class)->count(['parcoursInteractif' => $this->etape()]));

        parse_str((string) parse_url($essayer($config)['adresse'], \PHP_URL_QUERY), $parametres);
        $this->assertResponseIsSuccessful();
        $jeton = $parametres['nv'];
        $this->em()->clear();
        $this->assertNull($this->etape()->getConfig());
        $essai = $this->em()->getRepository(LaunchToken::class)->findOneByToken($jeton);
        $this->assertTrue($essai->estUnEssai());
        $this->assertSame(['sesame', 20], [$essai->getConfig()['mot'], $essai->getConfig()['duree']]);
        $this->assertLessThanOrEqual(3600, $essai->getExpiresAt()->getTimestamp() - time());

        // Le jeu reçoit ces réglages, sans le secret, et n'est pas abonné à ceux de l'étape
        $lire = function (string $methode, string $chemin, array $corps = []) use ($jeton): array {
            $this->client->request($methode, "/api/launch/$jeton$chemin", content: (string) json_encode($corps));

            return json_decode((string) $this->client->getResponse()->getContent(), true);
        };
        $contexte = $lire('GET', '');
        $this->assertSame(20, $contexte['config']['duree']);
        $this->assertArrayNotHasKey('mot', $contexte['config']);
        $this->assertNull($contexte['mercure']);

        // Rien n'est compté
        $this->assertSame(['accepted' => true, 'logVisite' => null, 'gamification' => null, 'rattache' => true], $lire('POST', '/events', ['type' => 'jeu.completed', 'payload' => ['score' => 5]]));
        $lire('POST', '/medailles', ['medaille' => 'Toutes']);
        $this->assertResponseStatusCodeSame(401);
        $this->em()->clear();
        $this->assertNull($this->em()->getRepository(LaunchToken::class)->findOneByToken($jeton)->getLogVisite());

        // Ses parties restent hors de la liste des visiteurs, et du portail
        $configurations = static::getContainer()->get(ConfigurationPartie::class);
        $this->assertSame(['etape' => null, 'exposition' => null], $configurations->lieu($jeton));
        $this->assertTrue($configurations->estUnEssai($jeton));
        $this->assertSame(20, $configurations->resoudre(['source' => $configurations->source($jeton, null)])['config']['duree']);
    }

    public function testConflitJetonEtDonneesIllisibles(): void
    {
        $page = $this->ouvrir()['page'];
        $this->client->request('POST', $this->url, ['_token' => 'faux', 'donnees' => json_encode($page)]);
        $this->assertResponseStatusCodeSame(403);
        foreach (['', '[]', '{"config":[1],"etape":{}}', (string) json_encode(['etape' => ['titre' => []]] + $page)] as $donnees) {
            $this->client->request('POST', $this->url, ['_token' => $this->jeton, 'donnees' => $donnees]);
            $this->assertResponseStatusCodeSame(422, $donnees);
        }
        // Quelqu'un d'autre a réglé l'étape entre-temps, puis le jeu lui-même
        $this->etape()->setConfig(['duree' => 30]);
        $this->em()->flush();
        $this->assertSame('CONFLIT', $this->envoyer($page)['code']);
        $this->assertResponseStatusCodeSame(409);
        $this->assertSame(['duree' => 30], $this->etape()->getConfig());
        $page = $this->ouvrir()['page'];
        $this->etape()->getInteractif()->setConfiguration(['duree' => 40]);
        $this->em()->flush();
        $this->assertSame('CONFLIT', $this->envoyer($page)['code'] ?? null, 'valeurs reprises changées');
    }

    public function testUnSecretLaisseMasqueEtLeModeBorneNeChangentRien(): void
    {
        $page = $this->ouvrir()['page'];
        $page['config'] = ['mot' => '•••', 'modeBorne' => true, 'duree' => 20] + $page['config'];
        $this->envoyer($page);
        $this->assertResponseIsSuccessful();
        $this->assertSame(['duree' => 20], $this->etape()->getConfig());
    }

    public function testSansSchemaLaPageHabituelle(): void
    {
        $this->etape()->getInteractif()->setVariable(null);
        $this->em()->flush();
        $this->client->request('GET', $this->url);
        $this->assertResponseRedirects(str_replace('/reglages', '/config', $this->url));
    }

    public function testIndicationsFautivesSignaleesALImport(): void
    {
        $champ = static fn (array $ui, string $type = 'string'): array => ['type' => $type, 'title' => 'x', 'x-navinum' => ['ui' => $ui]];
        $schema = ['type' => 'object', 'properties' => [
            'choix' => ['type' => 'array', 'title' => 'x', 'items' => ['type' => 'string']],
            'bon' => $champ(['designe' => 'choix', 'depart' => 1, 'avance' => true]),
            'visage' => $champ(['images' => 'visages/{valeur}.webp', 'resume' => true]),
        ]];
        $this->assertSame([], FormulaireConfiguration::indicationsFautives($schema));
        $schema['properties'] += ['a' => $champ(['avance' => 'oui']), 'b' => $champ(['designe' => 'bon', 'depart' => 2]), 'c' => $champ(['images' => '../{valeur}.png']), 'd' => $champ(['images' => 'https://ailleurs.test/{valeur}'])];
        $messages = FormulaireConfiguration::indicationsFautives($schema);
        $this->assertCount(5, $messages);
        $this->assertStringContainsString('x-navinum.ui.avance', $messages[0]);
        $this->assertSame($messages, array_values(array_filter(ManifestImporter::avertissements($schema), static fn (string $m): bool => str_contains($m, 'x-navinum.ui'))));
        // Les manifestes livrés sont justes
        foreach (glob(\dirname(__DIR__, 2).'/public/interactifs/*/navinum.json') as $manifeste) {
            $this->assertSame([], FormulaireConfiguration::indicationsFautives(json_decode((string) file_get_contents($manifeste), true)['configSchema'] ?? []), $manifeste);
        }
    }

    private string $jeton = '';

    /** @return array<string, mixed> */
    private function ouvrir(): array
    {
        $crawler = $this->client->request('GET', $this->url);
        $this->assertResponseIsSuccessful();
        $donnees = json_decode($crawler->filter('#reglages-donnees')->text(), true, 512, \JSON_THROW_ON_ERROR);
        $this->jeton = $donnees['jeton'];

        return $donnees;
    }

    /** @return array<string, mixed> */
    private function envoyer(array $page): array
    {
        $this->client->request('POST', $this->url, ['_token' => $this->jeton, 'donnees' => json_encode($page)]);
        $this->em()->clear();

        return json_decode((string) $this->client->getResponse()->getContent(), true);
    }

    private function etape(): ParcoursInteractif
    {
        return $this->em()->find(ParcoursInteractif::class, $this->etape);
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }
}
