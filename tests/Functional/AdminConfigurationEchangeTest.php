<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Organisateur;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\User;
use App\Service\ManifestImporter;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\DomCrawler\Crawler;
use Symfony\Component\Uid\Uuid;

/**
 * Configuration dans l'admin (#465, suite de #410) : export et import du JSON (validé par le serveur, secrets
 * exportés pour l'admin seulement) et index de la recherche, qui donne l'onglet de chaque champ ou élément.
 */
final class AdminConfigurationEchangeTest extends WebTestCase
{
    use DatabaseTestTrait;

    /** Quiz : un onglet Partie et un onglet Contenu (questions, réponse secrète), liste repliée sur le texte. */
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
            'questions' => ['title' => 'Questions', 'type' => 'array', 'x-navinum' => ['ui' => ['replie' => 'texte']], 'items' => ['title' => 'Question', 'type' => 'object', 'properties' => [
                'texte' => ['title' => 'Texte', 'type' => 'string'],
                'reponse' => ['title' => 'Réponse', 'type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite']]],
            ]]],
        ],
    ];

    private KernelBrowser $client;
    private EntityManagerInterface $em;

    /** @return array{0: Parcours, 1: ParcoursInteractif} */
    private function placement(): array
    {
        $this->client ??= static::createClient();
        $this->em = $this->client->getContainer()->get(EntityManagerInterface::class);
        $id = Uuid::v7()->toRfc4122();
        [$interactif] = $this->client->getContainer()->get(ManifestImporter::class)->import((string) json_encode(['id' => $id, 'libelle' => 'Quiz '.$id, 'configSchema' => self::SCHEMA]));
        $interactif->setConfiguration(['questions' => [['texte' => 'Capitale', 'reponse' => 2]]]);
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

    /** Envoie `$contenu` comme fichier importé (« Importer et enregistrer »). */
    private function importer(string $url, string $contenu): Crawler
    {
        $crawler = $this->client->request('GET', $url);
        $fichier = (string) tempnam(sys_get_temp_dir(), 'config');
        file_put_contents($fichier, $contenu);
        $form = $crawler->selectButton('Importer et enregistrer')->form(); // le bouton envoie importer=1
        $form['fichier']->upload($fichier);

        return $this->client->submit($form);
    }

    public function testExportPuisImportIdentiques(): void
    {
        [$parcours, $placement] = $this->placement();
        $url = $this->url($parcours, $placement);
        $crawler = $this->client->request('GET', $url);
        $this->client->submit($crawler->filter('#config-form')->form(['config' => json_encode(['nbQuestions' => 1, 'questions' => [['texte' => 'Capitale', 'reponse' => '•••']]])]));
        $this->em->clear();
        $avant = $this->em->find(ParcoursInteractif::class, $placement->getId())->getConfig();
        $this->assertNotNull($avant);

        $this->client->request('GET', $url.'/export');
        $this->assertResponseIsSuccessful();
        $this->assertResponseHeaderSame('Content-Type', 'application/json');
        $this->assertStringContainsString('attachment; filename=configuration-parcours-', (string) $this->client->getResponse()->headers->get('Content-Disposition'));
        $this->assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));
        $exporte = (string) $this->client->getResponse()->getContent();
        $this->assertSame(
            ['joueursMax' => 6, 'bandeau' => true, 'nbQuestions' => 1, 'questions' => [['texte' => 'Capitale', 'reponse' => 2]]],
            json_decode($exporte, true),
            'admin : valeurs effectives, secrets compris',
        );

        // Réimport du fichier : même configuration enregistrée, même export
        $this->importer($url, $exporte);
        $this->assertResponseRedirects('/admin/parcours/'.$parcours->getId());
        $this->em->clear();
        $this->assertSame($avant, $this->em->find(ParcoursInteractif::class, $placement->getId())->getConfig());
        $this->client->request('GET', $url.'/export');
        $this->assertSame($exporte, $this->client->getResponse()->getContent());

        // Configuration de l'interactif : même principe
        $page = '/admin/interactifs/'.$placement->getInteractif()->getId().'/configuration';
        $this->client->request('GET', $page.'/export');
        $this->assertResponseIsSuccessful();
        $exporte = (string) $this->client->getResponse()->getContent();
        $this->assertSame([['texte' => 'Capitale', 'reponse' => 2]], json_decode($exporte, true)['questions']);
        $this->importer($page, $exporte);
        $this->assertResponseRedirects('/admin/interactifs');
        $this->em->clear();
        $this->assertSame(['questions' => [['texte' => 'Capitale', 'reponse' => 2]]], $this->em->find(Interactif::class, $placement->getInteractif()->getId())->getConfiguration());
    }

    public function testImportInvalideRefuseAvecDesMessages(): void
    {
        [$parcours, $placement] = $this->placement();
        $url = $this->url($parcours, $placement);

        $crawler = $this->importer($url, (string) json_encode(['nbQuestions' => 50, 'questions' => [['texte' => 'Capitale', 'reponse' => '•••']]]));
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('#config-erreurs-serveur', 'Partie · « Nombre de questions » : doit valoir au plus 10.');
        $this->assertSame('1', trim($crawler->filter('#onglet-partie [data-compteur]')->getNode(0)->firstChild->textContent ?? ''));
        $this->assertSame(50, json_decode($crawler->filter('#config-json')->text(), true)['nbQuestions'], 'le fichier importé reste affiché pour être corrigé');

        // Champ inconnu dans le fichier (#567)
        $this->importer($url, (string) json_encode(['nbQuestions' => 2, 'nbQuestionz' => 3]));
        $this->assertSelectorTextContains('#config-erreurs-serveur', 'Configuration complète · « nbQuestionz » : réglage inconnu.');

        $this->importer($url, '{"nbQuestions": 2,');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorExists('#config-erreurs-serveur');

        $this->importer($url, '[1, 2]');
        $this->assertSelectorTextContains('#config-erreurs-serveur', 'objet JSON');

        // « Importer » sans fichier
        $crawler = $this->client->request('GET', $url);
        $this->client->submit($crawler->selectButton('Importer et enregistrer')->form());
        $this->assertSelectorTextContains('#config-erreurs-serveur', 'choisissez un fichier JSON');

        $this->em->clear();
        $this->assertNull($this->em->find(ParcoursInteractif::class, $placement->getId())->getConfig(), 'rien d\'enregistré');
    }

    public function testSecretsJamaisExportesPourUnOrganisateur(): void
    {
        [$parcours, $placement] = $this->placement();
        $organisateur = (new Organisateur())->setLibelle('Musée '.bin2hex(random_bytes(3)));
        $exposition = (new Exposition())->setLibelle('Expo '.bin2hex(random_bytes(3)))->setOrganisateurEditeur($organisateur);
        $exposition->addParcours($parcours);
        $this->em->persist($organisateur);
        $this->em->persist($exposition);
        $this->em->flush();
        [$autre, $sonPlacement] = $this->placement(); // parcours hors de son musée
        $this->login($this->client, User::ROLE_ORGANISATEUR, $organisateur);
        $url = $this->url($parcours, $placement);

        $this->client->request('GET', $url);
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('#config-export-secrets', 'masqués');
        $this->client->request('GET', $url.'/export');
        $this->assertResponseIsSuccessful();
        $exporte = (string) $this->client->getResponse()->getContent();
        $this->assertSame([['texte' => 'Capitale', 'reponse' => '•••']], json_decode($exporte, true)['questions']);

        // Son fichier réimporté : les secrets masqués gardent leur valeur
        $this->importer($url, str_replace('"Capitale"', '"Capitale revue"', $exporte));
        $this->assertResponseRedirects('/admin/parcours/'.$parcours->getId());
        $this->em->clear();
        $this->assertSame(['questions' => [['texte' => 'Capitale revue', 'reponse' => 2]]], $this->em->find(ParcoursInteractif::class, $placement->getId())->getConfig());

        $this->client->request('GET', $this->url($autre, $sonPlacement).'/export');
        $this->assertResponseStatusCodeSame(403);
        $this->client->request('GET', '/admin/interactifs/'.$placement->getInteractif()->getId().'/configuration/export');
        $this->assertResponseStatusCodeSame(403);

        // L'admin est prévenu que son fichier contient les secrets
        $this->login($this->client);
        $this->client->request('GET', $url);
        $this->assertSelectorTextContains('#config-export-secrets', 'ne le partagez pas');
    }

    public function testRechercheOuvreLeBonOnglet(): void
    {
        [$parcours, $placement] = $this->placement();
        $crawler = $this->client->request('GET', $this->url($parcours, $placement));
        $this->assertSelectorExists('#config-recherche-texte');
        $donnees = json_decode($crawler->filter('#config-donnees')->text(), true);
        $parChemin = array_column($donnees['index'], null, 'chemin');
        $this->assertSame('partie', $parChemin['root.nbQuestions']['onglet']);
        $this->assertSame('general', $parChemin['root.bandeau']['onglet']);
        $this->assertArrayNotHasKey('root.modeBorne', $parChemin, 'réglé par l\'exposition (#313)');
        $this->assertSame('contenu', $parChemin['root.questions.0']['onglet'], 'un élément de liste');
        $this->assertSame('Questions › Question 1 · Capitale', $parChemin['root.questions.0']['libelle']);
        $this->assertStringNotContainsString('2', $parChemin['root.questions.0']['texte'], 'jamais la valeur d\'un secret');

        // Liste repliée, un résumé par élément
        $contenu = array_values(array_filter($donnees['onglets'], static fn ($o) => 'contenu' === $o['id']))[0];
        $this->assertSame('Question {{ i1 }} · {{ self.texte }}', $contenu['schema']['properties']['questions']['items']['headerTemplate']);
        $this->assertTrue($contenu['schema']['properties']['questions']['items']['options']['collapsed']);
    }
}
