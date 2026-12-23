<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Service\ManifestImporter;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Uid\Uuid;

/**
 * Configuration en onglets dans l'admin (#410) : onglet ouvert par l'adresse, liens depuis la page du parcours,
 * validation du tout avec erreurs rangées par onglet, secrets masqués gardés, clés hors schéma conservées.
 */
final class AdminConfigurationOngletsTest extends WebTestCase
{
    use DatabaseTestTrait;

    /** Quiz : un onglet Partie (nombre de questions lu par l'épreuve) et un onglet Contenu (questions et secret). */
    private const SCHEMA = [
        'type' => 'object',
        'x-navinum' => [
            'joueurs' => ['min' => 1, 'max' => 6],
            'ui' => ['onglets' => [
                ['id' => 'partie', 'titre' => 'Partie', 'champs' => ['nbQuestions']],
                ['id' => 'contenu', 'titre' => 'Contenu', 'champs' => ['questions']],
            ]],
        ],
        'properties' => [
            'nbQuestions' => ['title' => 'Nombre de questions', 'type' => 'integer', 'minimum' => 1, 'maximum' => 10, 'default' => 2],
            'questions' => ['title' => 'Questions', 'type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                'texte' => ['title' => 'Texte', 'type' => 'string'],
                'reponse' => ['title' => 'Réponse', 'type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => ['nombre' => '/nbQuestions']]],
            ]]],
        ],
    ];

    private KernelBrowser $client;
    private EntityManagerInterface $em;

    /** @return array{0: Parcours, 1: ParcoursInteractif} */
    private function placement(array $schema = self::SCHEMA): array
    {
        $this->client = static::createClient();
        $this->em = $this->client->getContainer()->get(EntityManagerInterface::class);
        $id = Uuid::v7()->toRfc4122();
        [$interactif] = $this->client->getContainer()->get(ManifestImporter::class)->import((string) json_encode(['id' => $id, 'libelle' => 'Quiz '.$id, 'configSchema' => $schema]));
        $interactif->setConfiguration(['questions' => [['texte' => 'Q1', 'reponse' => 2]]]);
        $parcours = (new Parcours())->setLibelle('Parcours '.$id);
        $placement = $parcours->addInteractif($interactif);
        $this->em->persist($parcours);
        $this->em->flush();
        $this->login($this->client);

        return [$parcours, $placement];
    }

    private function url(Parcours $parcours, ParcoursInteractif $placement): string
    {
        return '/admin/parcours/'.$parcours->getId().'/interactifs/'.$placement->getId().'/config';
    }

    public function testOngletOuvertParLAdresseEtLiensDuParcours(): void
    {
        [$parcours, $placement] = $this->placement();
        $url = $this->url($parcours, $placement);

        $crawler = $this->client->request('GET', '/admin/parcours/'.$parcours->getId());
        $this->assertResponseIsSuccessful();
        $liens = $crawler->filter('nav[aria-label^="Onglets de la configuration"] a')->each(static fn ($a) => $a->text().' '.$a->attr('href'));
        $this->assertSame(["Général $url?onglet=general", "Partie $url?onglet=partie", "Contenu $url?onglet=contenu", "Configuration complète $url?onglet=complet"], $liens);

        $crawler = $this->client->request('GET', $url.'?onglet=contenu');
        $this->assertResponseIsSuccessful();
        $this->assertSame('true', $crawler->filter('#onglet-contenu')->attr('aria-selected'));
        $this->assertSame('false', $crawler->filter('#onglet-general')->attr('aria-selected'));
        $this->assertNull($crawler->filter('#panneau-contenu')->attr('hidden'));
        $this->assertNotNull($crawler->filter('#panneau-general')->attr('hidden'));
        $this->assertSame('tablist', $crawler->filter('#config-onglets')->attr('role'));
        $this->assertSame('panneau-contenu', $crawler->filter('#onglet-contenu')->attr('aria-controls'));

        // Onglet inconnu : Général
        $crawler = $this->client->request('GET', $url.'?onglet=inconnu');
        $this->assertSame('true', $crawler->filter('#onglet-general')->attr('aria-selected'));

        // Valeurs effectives dans la configuration envoyée, réglages communs compris
        $config = json_decode($crawler->filter('#config-json')->text(), true);
        $this->assertSame(['joueursMax' => 6, 'modeBorne' => false, 'bandeau' => true, 'nbQuestions' => 2, 'questions' => [['texte' => 'Q1', 'reponse' => 2]]], $config);
    }

    public function testSecretMasqueGardeEtSeulsLesEcartsEnregistres(): void
    {
        [$parcours, $placement] = $this->placement();
        $url = $this->url($parcours, $placement);
        $crawler = $this->client->request('GET', $url);

        $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode([
            'joueursMax' => 6, 'modeBorne' => false, 'bandeau' => true, // valeurs reprises : rien d'enregistré
            'nbQuestions' => 1,
            'questions' => [['texte' => 'Q1 revue', 'reponse' => '•••']],
            'cleLibre' => ['gardee' => true], // hors schéma : conservée
        ])]));
        $this->assertResponseRedirects('/admin/parcours/'.$parcours->getId());
        $this->em->clear();
        $this->assertSame(
            ['nbQuestions' => 1, 'questions' => [['texte' => 'Q1 revue', 'reponse' => 2]], 'cleLibre' => ['gardee' => true]],
            $this->em->find(ParcoursInteractif::class, $placement->getId())->getConfig(),
            'secret laissé masqué : valeur conservée, jamais « ••• »',
        );
    }

    public function testErreursRangeesParOngletAvecLeLienEntreOnglets(): void
    {
        [$parcours, $placement] = $this->placement();
        $url = $this->url($parcours, $placement);
        $crawler = $this->client->request('GET', $url);

        $crawler = $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode(['nbQuestions' => 50, 'modeBorne' => 'oui'])]));
        $this->assertResponseIsSuccessful();
        $this->assertSame('1', trim($crawler->filter('#onglet-partie [data-compteur]')->getNode(0)->firstChild->textContent ?? ''));
        $this->assertSame('1', trim($crawler->filter('#onglet-general [data-compteur]')->getNode(0)->firstChild->textContent ?? ''));
        $this->assertStringContainsString('d-none', (string) $crawler->filter('#onglet-contenu [data-compteur]')->attr('class'));
        $this->assertSelectorTextContains('#panneau-partie [data-erreurs]', '« Nombre de questions » : doit valoir au plus 10. Ce réglage est lu par « Questions », onglet Contenu.');
        $this->assertSelectorTextContains('#panneau-general [data-erreurs]', 'Mode borne');
        $this->em->clear();
        $this->assertNull($this->em->find(ParcoursInteractif::class, $placement->getId())->getConfig(), 'rien d\'enregistré');
    }

    /** #570 : niveaux de difficulté réglés dans Général (placement, interactif) et lus sur la fiche de l'interactif. */
    public function testNiveauxDeDifficulteReglesEtAffichesSurLaFiche(): void
    {
        $schema = self::SCHEMA;
        $schema['x-navinum']['difficultes'] = ['niveaux' => [
            ['id' => 'a', 'nom' => 'Balade', 'description' => 'Deux salles <b>calmes</b>.', 'duree' => 'environ 20 min', 'details' => ['3 indices par étape']],
            ['id' => 'b', 'nom' => 'Enquête'],
        ], 'defaut' => 'b'];
        [$parcours, $placement] = $this->placement($schema);
        $url = $this->url($parcours, $placement);
        $interactif = $placement->getInteractif()->getId();

        $crawler = $this->client->request('GET', $url);
        $config = json_decode($crawler->filter('#config-json')->text(), true);
        $this->assertSame(['a', 'b'], $config['niveauxProposes']);
        $this->assertSame('b', $config['niveauParDefaut']);

        // Défaut hors des niveaux proposés : refusé, dans l'onglet Général, rien d'enregistré
        $crawler = $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode(['niveauxProposes' => ['a'], 'niveauParDefaut' => 'b'] + $config)]));
        $this->assertSelectorTextContains('#panneau-general [data-erreurs]', '« Niveau par défaut » : choisissez un des niveaux proposés.');
        $this->em->clear();
        $this->assertNull($this->em->find(ParcoursInteractif::class, $placement->getId())->getConfig());

        // Un seul niveau proposé, par défaut : accepté, seuls les écarts sont enregistrés
        $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode(['niveauxProposes' => ['a'], 'niveauParDefaut' => 'a'] + $config)]));
        $this->assertResponseRedirects('/admin/parcours/'.$parcours->getId());
        $this->em->clear();
        $this->assertEquals(['niveauxProposes' => ['a'], 'niveauParDefaut' => 'a'], $this->em->find(ParcoursInteractif::class, $placement->getId())->getConfig());

        // Même contrôle pour la configuration de l'interactif
        $crawler = $this->client->request('GET', "/admin/interactifs/$interactif/configuration");
        $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode(['niveauxProposes' => ['a']])]));
        $this->assertSelectorTextContains('#panneau-general [data-erreurs]', 'choisissez un des niveaux proposés');

        // Liste : lien vers la section de la fiche
        $crawler = $this->client->request('GET', "/admin/interactifs?q=$interactif");
        $this->assertCount(1, $crawler->filter("a[href=\"/admin/interactifs/$interactif/edit#niveaux-difficulte\"]"));

        // Fiche : textes du manifeste, échappés, et niveau par défaut
        $crawler = $this->client->request('GET', "/admin/interactifs/$interactif/edit");
        $this->assertResponseIsSuccessful();
        $niveaux = $crawler->filter('#niveaux-difficulte ol > li')->each(static fn ($li) => preg_replace('/\s+/', ' ', trim($li->text())));
        $this->assertSame(['Balade environ 20 min Deux salles <b>calmes</b>. 3 indices par étape', 'Enquête Par défaut'], $niveaux);
    }

    /** #570 : un jeu sans niveaux garde sa page et sa fiche inchangées. */
    public function testSansNiveauxDeDifficulteNiReglageNiSection(): void
    {
        [$parcours, $placement] = $this->placement();
        $crawler = $this->client->request('GET', $this->url($parcours, $placement));
        $this->assertArrayNotHasKey('niveauxProposes', json_decode($crawler->filter('#config-json')->text(), true));
        $this->client->request('GET', '/admin/interactifs/'.$placement->getInteractif()->getId().'/edit');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorNotExists('#niveaux-difficulte');
        $this->client->request('GET', '/admin/interactifs/new');
        $this->assertResponseIsSuccessful();
    }

    public function testConfigurationDeLInteractifEnOngletsEtImportFautifRefuse(): void
    {
        [, $placement] = $this->placement();
        $interactif = $placement->getInteractif();
        $page = '/admin/interactifs/'.$interactif->getId().'/configuration';
        $crawler = $this->client->request('GET', $page.'?onglet=partie');
        $this->assertResponseIsSuccessful();
        $this->assertSame('true', $crawler->filter('#onglet-partie')->attr('aria-selected'));

        // Mode borne réglé pour l'interactif : seul écart enregistré, secret masqué gardé
        $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode(['modeBorne' => true, 'nbQuestions' => 2, 'questions' => [['texte' => 'Q1', 'reponse' => '•••']]])]));
        $this->assertResponseRedirects('/admin/interactifs');
        $this->em->clear();
        $this->assertSame(['modeBorne' => true, 'questions' => [['texte' => 'Q1', 'reponse' => 2]]], $this->em->find(Interactif::class, $interactif->getId())->getConfiguration());

        // Import d'un manifeste dont les onglets enfreignent les règles : refusé
        $fautif = self::SCHEMA;
        $fautif['x-navinum']['ui']['onglets'][1]['champs'] = ['questions', 'nbQuestions'];
        $this->expectException(\InvalidArgumentException::class);
        $this->expectExceptionMessage('« nbQuestions » est déjà dans un autre onglet');
        $this->client->getContainer()->get(ManifestImporter::class)->import((string) json_encode(['id' => Uuid::v7()->toRfc4122(), 'libelle' => 'Fautif', 'configSchema' => $fautif]));
    }
}
