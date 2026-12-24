<?php

namespace App\Tests\Functional;

use App\Entity\ReglagesPortail;
use App\Portail\Reglages;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** Réglages du portail (#504) : mode sur place ou en ligne des pages communes, textes de présence du musée, servis aux pages. */
final class ReglagesPortailTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->effacer();
    }

    protected function tearDown(): void
    {
        $this->effacer(); // réglage commun à tout le portail : les autres tests partent de celui de départ
        parent::tearDown();
    }

    private function effacer(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->createQuery('DELETE FROM '.ReglagesPortail::class)->execute();
        $em->clear();
    }

    /** @param array<string, string> $champs */
    private function enregistrer(array $champs): void
    {
        $this->login($this->client);
        $crawler = $this->client->request('GET', '/admin/portail');
        $this->assertResponseIsSuccessful();
        $valeurs = [];
        foreach ($champs as $champ => $valeur) {
            $valeurs["reglages_portail[$champ]"] = $valeur;
        }
        $this->client->submit($crawler->selectButton('Enregistrer')->form($valeurs));
    }

    /** @return array{mode: string, presence: array<string, array{un: string, plusieurs: string}>} phrases dans le mode de la page */
    private function recusParLaPage(string $adresse): array
    {
        $crawler = $this->client->request('GET', $adresse);
        $this->assertResponseIsSuccessful();
        $recus = json_decode((string) $crawler->filter('body')->attr('data-reglages'), true);
        $this->assertSame(['en_ligne', 'sur_place'], array_keys($recus['presence']), 'phrases des deux modes (#313)');

        return ['mode' => $recus['mode'], 'presence' => $recus['presence'][$recus['mode']]];
    }

    public function testSansReglageLePortailEstEnLigne(): void
    {
        $enLigne = ['un' => '{n} joueur en ligne', 'plusieurs' => '{n} joueurs en ligne'];
        $attendu = ['mode' => 'en_ligne', 'presence' => ['musee' => $enLigne, 'exposition' => $enLigne, 'interactif' => $enLigne]];
        $this->assertSame($attendu, $this->recusParLaPage('/en-ce-moment'));
        $this->assertSame($attendu, $this->recusParLaPage('/profil/jeu'), 'profil ouvert dans un jeu : mêmes phrases');
        $this->client->request('GET', '/confidentialite');
        $this->assertSelectorTextContains('#en-ce-moment h2', 'qui est en ligne');
        $this->assertSelectorTextContains('#en-ce-moment', '12 joueurs en ligne');
    }

    public function testSurPlace(): void
    {
        $this->enregistrer(['mode' => 'sur_place']);
        $this->assertResponseRedirects('/admin/portail');
        $recus = $this->recusParLaPage('/en-ce-moment');
        $this->assertSame('sur_place', $recus['mode']);
        foreach (['musee', 'exposition', 'interactif'] as $lieu) {
            $this->assertSame(['un' => '{n} joueur ici', 'plusieurs' => '{n} joueurs ici'], $recus['presence'][$lieu]);
        }
        $this->client->request('GET', '/confidentialite');
        $this->assertSelectorTextContains('#en-ce-moment h2', 'qui est au musée');
        $this->assertSelectorTextContains('#en-ce-moment', '12 joueurs ici');
    }

    public function testTextesDuMusee(): void
    {
        $this->enregistrer(['mode' => 'sur_place', 'exposition_un' => ' {n} explorateur <b>ici</b> ', 'exposition_plusieurs' => 'Déjà {n} explorateurs', 'interactif_plusieurs' => '{n} en jeu']);
        $this->assertResponseRedirects('/admin/portail');
        $presence = $this->recusParLaPage('/en-ce-moment')['presence'];
        $this->assertSame(['un' => '{n} explorateur <b>ici</b>', 'plusieurs' => 'Déjà {n} explorateurs'], $presence['exposition']);
        $this->assertStringNotContainsString('<b>ici', (string) $this->client->getResponse()->getContent(), 'échappé dans la page');
        $this->assertEquals(['un' => '{n} joueur ici', 'plusieurs' => '{n} en jeu'], $presence['interactif'], 'champ vide : texte du mode');
        $this->assertSame('{n} joueurs ici', $presence['musee']['plusieurs']);

        $reglages = static::getContainer()->get(Reglages::class);
        $this->assertSame(['0 explorateur <b>ici</b>', '1 explorateur <b>ici</b>', 'Déjà 2 explorateurs'], array_map(static fn (int $n): string => $reglages->phrase('exposition', $n), [0, 1, 2]));
        $this->client->request('GET', '/confidentialite');
        $this->assertSelectorTextContains('#en-ce-moment', 'Déjà 12 explorateurs');

        // Champ vidé : retour au texte du mode ; toujours une seule ligne en base
        $this->enregistrer(['mode' => 'en_ligne', 'exposition_un' => '', 'exposition_plusieurs' => '  ']);
        $this->assertSame(['un' => '{n} joueur en ligne', 'plusieurs' => '{n} joueurs en ligne'], $this->recusParLaPage('/en-ce-moment')['presence']['exposition']);
        $this->assertSame(1, static::getContainer()->get(EntityManagerInterface::class)->getRepository(ReglagesPortail::class)->count([]));
    }

    /** @return iterable<string, array{string, string}> */
    public static function textesRefuses(): iterable
    {
        yield 'sans le nombre' => ['Des joueurs ici', 'Écrivez {n}'];
        yield 'trop long' => ['{n} '.str_repeat('é', ReglagesPortail::TEXTE_MAX), 'trop long'];
    }

    #[DataProvider('textesRefuses')]
    public function testTexteRefuse(string $texte, string $message): void
    {
        $this->enregistrer(['musee_plusieurs' => $texte]);
        $this->assertResponseStatusCodeSame(422);
        $this->assertSelectorTextContains('#reglages_portail_musee_plusieurs ~ .invalid-feedback', $message);
        static::getContainer()->get(EntityManagerInterface::class)->clear();
        $this->assertSame('{n} joueurs en ligne', $this->recusParLaPage('/en-ce-moment')['presence']['musee']['plusieurs'], 'rien d\'enregistré');
    }

    public function testModeInconnuRefuse(): void
    {
        $this->login($this->client);
        $jeton = $this->client->request('GET', '/admin/portail')->filter('[name="reglages_portail[_token]"]')->attr('value');
        foreach (['ailleurs', null] as $mode) {
            $this->client->request('POST', '/admin/portail', ['reglages_portail' => array_filter(['mode' => $mode, '_token' => $jeton])]);
            $this->assertResponseStatusCodeSame(422);
        }
        $this->client->request('POST', '/admin/portail', ['reglages_portail' => ['mode' => 'sur_place', '_token' => 'faux']]);
        $this->assertResponseStatusCodeSame(422, 'jeton invalide');
        static::getContainer()->get(EntityManagerInterface::class)->clear();
        $this->assertSame('en_ligne', $this->recusParLaPage('/en-ce-moment')['mode']);
    }
}
