<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Entity\Poste;
use App\Service\PosteCourant;
use App\Service\Postes;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** Une exposition ou un parcours sans jeu n'est pas montré aux visiteurs, seulement dans l'admin (#775). */
final class ExpositionSansJeuTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const MENTION = 'Pas encore dans le portail : ajoute un jeu';

    private KernelBrowser $client;
    private string $s;
    private Exposition $expo;
    private Parcours $parcours;
    private Interactif $jeu;

    /** Une exposition et son parcours, sans jeu. */
    protected function setUp(): void
    {
        $this->client = static::createClient([], ['HTTPS' => 'on']); // cookie Secure des postes
        $this->client->disableReboot();
        $this->em()->getConnection()->beginTransaction(); // tout est annulé à la fin
        $this->s = bin2hex(random_bytes(4));
        $this->jeu = (new Interactif())->setLibelle("Jeu $this->s")->setUrlFichierInteractif('https://jeu.test/');
        $this->expo = (new Exposition())->setLibelle("Expo $this->s")->setOrdre(0);
        $this->parcours = (new Parcours())->setLibelle("Chemin $this->s")->addExposition($this->expo);
        $this->enregistrer($this->jeu, $this->expo, $this->parcours);
    }

    protected function tearDown(): void
    {
        $this->em()->getConnection()->rollBack();
        parent::tearDown();
        unset($this->client, $this->expo, $this->parcours, $this->jeu);
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private function enregistrer(object ...$entites): void
    {
        array_map($this->em()->persist(...), $entites);
        $this->em()->flush();
        $this->em()->clear();
    }

    private function placer(Parcours $parcours): void
    {
        $this->em()->find(Parcours::class, $parcours->getId())->addInteractif($this->em()->find(Interactif::class, $this->jeu->getId()));
        $this->em()->flush();
        $this->em()->clear();
    }

    private function retirer(Parcours $parcours): void
    {
        $parcours = $this->em()->find(Parcours::class, $parcours->getId());
        foreach ($parcours->getParcoursInteractifs()->toArray() as $etape) {
            $parcours->removeParcoursInteractif($etape);
        }
        $this->em()->flush();
        $this->em()->clear();
    }

    private function lire(string $adresse, int $statut = 200): string
    {
        $this->em()->clear();
        $this->client->request('GET', $adresse, server: ['HTTP_ACCEPT' => match (true) {
            str_starts_with($adresse, '/api/expositions') => 'application/ld+json',
            str_starts_with($adresse, '/api/') => 'application/json',
            default => 'text/html',
        }]);
        $this->assertResponseStatusCodeSame($statut, $adresse);

        return (string) $this->client->getResponse()->getContent();
    }

    private function adresse(): string
    {
        return '/expositions/'.$this->expo->getSlug();
    }

    /** @return array<string, mixed>|null cette exposition dans le catalogue */
    private function duCatalogue(): ?array
    {
        return array_find(json_decode($this->lire('/api/portail/catalogue'), true)['expositions'], fn (array $e): bool => $e['id'] === $this->expo->getId()->toRfc4122());
    }

    private function assertAbsente(string $cas): void
    {
        $this->assertNull($this->duCatalogue(), $cas);
        $this->lire($this->adresse(), 404);
        $this->lire('/expositions/'.$this->expo->getId(), 404);
        $this->lire($this->adresse().'/'.$this->parcours->getSlug(), 404);
        $this->assertStringNotContainsString("Expo $this->s", $this->lire('/en-ce-moment'), $cas);
        $this->lire('/api/expositions/'.$this->expo->getId(), 404);
    }

    public function testExpositionAbsenteJusquAuPremierJeuEtApresLeDernier(): void
    {
        // Une autre, montrée : l'accueil reste une liste
        foreach (['Autre', 'Encore'] as $nom) {
            $parcours = (new Parcours())->setLibelle("$nom chemin $this->s")->addExposition($autre = (new Exposition())->setLibelle("$nom $this->s"));
            $this->enregistrer($autre, $parcours);
            $this->placer($parcours);
        }
        $this->assertAbsente('parcours sans jeu');
        $accueil = $this->lire('/');
        $this->assertStringContainsString("Autre $this->s", $accueil);
        $this->assertStringNotContainsString("Expo $this->s", $accueil);

        $this->placer($this->parcours);
        $this->assertCount(1, $this->duCatalogue()['parcours']);
        $this->assertStringContainsString("Expo $this->s", $this->lire($this->adresse()));
        $this->assertStringContainsString("Expo $this->s", $this->lire('/'));
        $this->lire('/api/expositions/'.$this->expo->getId());

        $this->retirer($this->parcours);
        $this->assertAbsente('dernier jeu retiré');
    }

    public function testExpositionSansParcours(): void
    {
        $vide = (new Exposition())->setLibelle("Vide $this->s");
        $this->enregistrer($vide);
        $this->lire('/expositions/'.$vide->getSlug(), 404);
        $this->assertStringNotContainsString("Vide $this->s", $this->lire('/api/portail/catalogue'));
    }

    public function testParcoursSansJeuDansUneExpositionMontree(): void
    {
        $vide = (new Parcours())->setLibelle("Vide $this->s")->setOrdre(0)->addExposition($this->em()->find(Exposition::class, $this->expo->getId()));
        $this->enregistrer($vide);
        $this->placer($this->parcours);

        $parcours = $this->duCatalogue()['parcours'];
        $this->assertTrue(array_is_list($parcours));
        $this->assertSame(["Chemin $this->s"], array_column($parcours, 'libelle'));
        $this->assertStringNotContainsString("Vide $this->s", $this->lire($this->adresse()));
        $this->lire($this->adresse().'/'.$vide->getSlug(), 404);

        $this->placer($vide);
        $this->assertSame(["Vide $this->s", "Chemin $this->s"], array_column($this->duCatalogue()['parcours'], 'libelle'));
    }

    /** `GET /api/expositions` est public : la même règle. */
    public function testApiDesExpositions(): void
    {
        $adresse = '/api/expositions/'.$this->expo->getId();
        $liste = fn (): int => json_decode($this->lire('/api/expositions'), true)['totalItems'];

        $this->lire($adresse, 404);
        $avant = $liste();
        $this->placer($this->parcours);
        $this->lire($adresse);
        $this->assertSame($avant + 1, $liste());
    }

    public function testAdminLaMontreToujours(): void
    {
        $this->login($this->client);
        $fiche = '/admin/expositions/'.$this->expo->getId().'/edit';
        $liste = '/admin/expositions?q='.$this->s;

        $this->assertStringContainsString(self::MENTION, $this->lire($liste));
        $this->lire($fiche);
        $this->assertSelectorTextContains('#portail', self::MENTION);
        $this->assertSelectorExists('#portail button[disabled]');
        $this->assertSelectorNotExists('#portail a');
        $this->assertStringContainsString(self::MENTION, $this->lire('/admin/parcours/'.$this->parcours->getId()));

        $this->placer($this->parcours);
        $this->assertStringNotContainsString(self::MENTION, $this->lire($liste));
        $this->lire($fiche);
        $this->client->request('GET', (string) $this->client->getCrawler()->filter('#portail a')->attr('href'));
        $this->assertResponseRedirects($this->adresse());
        // Une adresse refusée à l'enregistrement : la fiche revient avec son erreur
        $this->lire($fiche);
        $this->client->submit($this->client->getCrawler()->filter('form[name="exposition"]')->form(['exposition[slug]' => 'Pas valide !']));
        $this->assertResponseStatusCodeSame(422);
        $this->em()->clear();

        $this->em()->find(Exposition::class, $this->expo->getId())->setEndAt(new \DateTimeImmutable('-2 days'));
        $this->em()->flush();
        $this->lire($fiche);
        $this->assertSelectorTextContains('#portail', 'Exposition terminée');
        $this->assertSelectorExists('#portail button[disabled]');
    }

    /** L'écran attend le premier jeu devant un message, puis ouvre sa destination. */
    public function testEcranDuMusee(): void
    {
        foreach ([Poste::EXPOSITION, Poste::ETAPE] as $destination) {
            // Une étape retirée depuis : l'écran ouvre la page de l'exposition
            $poste = (new Poste())->setNom("Écran $destination $this->s")->setExposition($this->em()->find(Exposition::class, $this->expo->getId()))->setDestination($destination);
            $this->enregistrer($poste);
            $lien = static::getContainer()->get(Postes::class)->donnerLien($this->em()->find(Poste::class, $poste->getId()));
            $this->client->request('POST', '/poste/enregistrer/'.$lien);
            $this->assertNotNull($this->client->getCookieJar()->get(PosteCourant::COOKIE));

            $this->assertStringContainsString('Les jeux de cette exposition arrivent bientôt', $this->lire('/poste'));
            $this->assertSelectorTextContains('main h1', "Expo $this->s");
            $this->assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));

            $this->placer($this->parcours);
            $this->lire('/poste', 302);
            $this->assertResponseRedirects($this->adresse());
            $this->retirer($this->parcours);
        }

        // Terminée : l'accueil, comme avant
        $this->em()->find(Exposition::class, $this->expo->getId())->setEndAt(new \DateTimeImmutable('-2 days'));
        $this->em()->flush();
        $this->lire('/poste', 302);
        $this->assertResponseRedirects('/');
    }
}
