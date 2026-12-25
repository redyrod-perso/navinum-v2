<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Organisateur;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\Poste;
use App\Entity\User;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** Postes (#128) : création, réglages, destination, révocation, exposition ou étape supprimée. */
final class PostesTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private string $suffixe;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->suffixe = bin2hex(random_bytes(4));
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    /** @return array{Exposition, ParcoursInteractif} une exposition et une étape de son parcours */
    private function exposition(string $nom, ?Organisateur $organisateur = null): array
    {
        $interactif = (new Interactif())->setLibelle("Jeu $nom {$this->suffixe}");
        $expo = (new Exposition())->setLibelle("Expo $nom {$this->suffixe}")->setOrganisateurEditeur($organisateur);
        $parcours = (new Parcours())->setLibelle("Parcours $nom {$this->suffixe}")->addExposition($expo);
        $etape = $parcours->addInteractif($interactif);
        foreach (array_filter([$organisateur, $interactif, $expo, $parcours]) as $entite) {
            $this->em()->persist($entite);
        }
        $this->em()->flush();

        return [$expo, $etape];
    }

    /** @param array<string, string> $valeurs */
    private function soumettre(string $url, array $valeurs): void
    {
        $donnees = $this->client->request('GET', $url)->filter('form[name="poste"]')->form()->getPhpValues();
        $donnees['poste'] = $valeurs + $donnees['poste'];
        $this->client->request('POST', $url, $donnees);
    }

    private function poste(string $nom): ?Poste
    {
        $this->em()->clear();

        return $this->em()->getRepository(Poste::class)->findOneBy(['nom' => $nom]);
    }

    private function liste(): string
    {
        $texte = $this->client->request('GET', '/admin/postes?q='.$this->suffixe)->filter('table')->text();
        $this->assertResponseIsSuccessful();

        return $texte;
    }

    /** Créer un poste ne montre aucun secret : seul l'enregistrement de l'écran lui en donne un. */
    public function testCreationEtReglages(): void
    {
        [$expo] = $this->exposition('A');
        $this->login($this->client);
        $nom = 'Entrée '.$this->suffixe;
        $creation = ['nom' => "  $nom ", 'exposition' => (string) $expo->getId(), 'destination' => Poste::PORTAIL];
        foreach (['delaiPresence' => ['19', '601', ''], 'delaiFermeture' => ['9', '61', '']] as $champ => $valeurs) {
            foreach ($valeurs as $valeur) {
                $this->soumettre('/admin/postes/new', [$champ => $valeur] + $creation);
                $this->assertResponseStatusCodeSame(422, "$champ : « $valeur »");
            }
        }
        $this->soumettre('/admin/postes/new', $creation);
        $this->assertResponseRedirects('/admin/postes');
        $poste = $this->poste($nom);
        $this->assertSame([null, 45, 15, true], [$poste->getSecretHash(), $poste->getDelaiPresence(), $poste->getDelaiFermeture(), $poste->hasLecteurBadge()]);

        $fiche = '/admin/postes/'.$poste->getId().'/edit';
        $donnees = $this->client->request('GET', $fiche)->filter('form[name="poste"]')->form()->getPhpValues();
        unset($donnees['poste']['lecteurBadge']);
        $this->client->request('POST', $fiche, ['poste' => ['delaiPresence' => '600', 'delaiFermeture' => '10'] + $donnees['poste']]);
        $this->assertResponseRedirects('/admin/postes');
        $poste = $this->poste($nom);
        $this->assertSame([600, 10, false], [$poste->getDelaiPresence(), $poste->getDelaiFermeture(), $poste->hasLecteurBadge()]);
    }

    public function testChampsObligatoiresEtEtapeDeLExposition(): void
    {
        [$expo, $etape] = $this->exposition('A');
        [, $ailleurs] = $this->exposition('B');
        $this->login($this->client);
        $bon = ['nom' => 'Poste '.$this->suffixe, 'exposition' => (string) $expo->getId(), 'destination' => Poste::ETAPE, 'etape' => (string) $etape->getId()];
        foreach ([
            'Le nom est obligatoire.' => ['nom' => ' '],
            'Choisissez l\'exposition du poste.' => ['exposition' => ''],
            'Choisissez ce que le poste ouvre.' => ['destination' => ''],
            'Choisissez l\'étape que le poste ouvre.' => ['etape' => ''],
            'Cette étape n\'est pas dans l\'exposition choisie.' => ['etape' => (string) $ailleurs->getId()],
        ] as $message => $faux) {
            $this->soumettre('/admin/postes/new', $faux + $bon);
            $this->assertResponseStatusCodeSame(422, $message);
            $this->assertStringContainsString($message, $this->client->getCrawler()->filter('form[name="poste"]')->text());
        }
        $this->assertNull($this->poste($bon['nom']));

        $this->soumettre('/admin/postes/new', $bon);
        $this->assertResponseRedirects('/admin/postes');
        $this->assertTrue($this->poste($bon['nom'])?->getEtapeOuverte()?->getId()->equals($etape->getId()));

        // Une autre destination oublie l'étape
        $this->soumettre('/admin/postes/'.$this->poste($bon['nom'])->getId().'/edit', ['destination' => Poste::PORTAIL]);
        $this->assertResponseRedirects();
        $this->assertNull($this->poste($bon['nom'])->getEtape());
    }

    /** Un organisateur ne choisit que ses expositions et leurs étapes, même par une requête forgée. */
    public function testOrganisateurLimiteASesExpositions(): void
    {
        [$expoA, $etapeA] = $this->exposition('A', $org = (new Organisateur())->setLibelle('Org A '.$this->suffixe));
        [$expoB, $etapeB] = $this->exposition('B', (new Organisateur())->setLibelle('Org B '.$this->suffixe));
        $this->login($this->client, User::ROLE_ORGANISATEUR, $org);
        $page = $this->client->request('GET', '/admin/postes/new');
        foreach (['exposition' => [$expoA, $expoB], 'etape' => [$etapeA, $etapeB]] as $champ => [$sien, $autre]) {
            $choix = $page->filter('select[name="poste['.$champ.']"] option')->each(fn ($o) => $o->attr('value'));
            $this->assertContains((string) $sien->getId(), $choix, $champ);
            $this->assertNotContains((string) $autre->getId(), $choix, $champ);
        }

        $nom = 'Poste '.$this->suffixe;
        $this->soumettre('/admin/postes/new', ['nom' => $nom, 'exposition' => (string) $expoB->getId()]);
        $this->assertResponseStatusCodeSame(422);
        $this->assertNull($this->poste($nom));
        $this->soumettre('/admin/postes/new', ['nom' => $nom, 'exposition' => (string) $expoA->getId()]);
        $this->assertResponseRedirects('/admin/postes');
        $this->soumettre('/admin/postes/'.$this->poste($nom)->getId().'/edit', ['exposition' => (string) $expoB->getId()]);
        $this->assertResponseStatusCodeSame(422);
        $this->assertTrue($this->poste($nom)->getExposition()->getId()->equals($expoA->getId()));
    }

    public function testRevocation(): void
    {
        [$expo] = $this->exposition('A');
        $this->em()->persist((new Poste())->setNom($nom = 'Poste '.$this->suffixe)->setExposition($expo));
        $this->em()->flush();
        $this->login($this->client);
        $this->assertStringContainsString('En service', $this->liste());

        $id = (string) $this->poste($nom)->getId();
        $this->client->request('POST', "/admin/postes/$id/revoquer", ['_token' => 'faux']);
        $this->assertResponseStatusCodeSame(403);
        $this->assertFalse($this->poste($nom)->isRevoked());

        $this->liste();
        $this->client->submit($this->client->getCrawler()->filter('form[action$="/revoquer"]')->form());
        $this->assertResponseRedirects('/admin/postes');
        $this->assertTrue($this->poste($nom)->isRevoked());
        $this->assertStringContainsString('Révoqué', $this->liste());
        $this->assertCount(0, $this->client->getCrawler()->filter('form[action$="/revoquer"]'));
    }

    /** Étape retirée de l'exposition, puis supprimée, puis exposition supprimée : la liste tient toujours. */
    public function testEtapeOuExpositionSupprimee(): void
    {
        [$expo, $etape] = $this->exposition('A');
        $this->em()->persist((new Poste())->setNom($nom = 'Poste '.$this->suffixe)->setExposition($expo)->setDestination(Poste::ETAPE)->setEtape($etape));
        $this->em()->flush();
        $this->login($this->client);
        $this->assertStringContainsString('Étape : Jeu A', $this->liste());

        $parcours = $this->poste($nom)->getEtape()->getParcours();
        $parcours->removeExposition($this->em()->find(Exposition::class, $expo->getId()));
        $this->em()->flush();
        $this->assertNull($this->poste($nom)->getEtapeOuverte());
        $this->assertStringContainsString('étape retirée', $this->liste());

        $this->em()->remove($this->em()->find(ParcoursInteractif::class, $etape->getId()));
        $this->em()->flush();
        $this->assertNull($this->poste($nom)->getEtape());
        $this->assertStringContainsString('étape retirée', $this->liste());
        $this->client->request('GET', '/admin/postes/'.$this->poste($nom)->getId().'/edit');
        $this->assertResponseIsSuccessful();

        // La confirmation de suppression de l'exposition compte le poste, qui part avec elle
        $expos = $this->client->request('GET', '/admin/expositions?q='.$this->suffixe);
        $this->assertStringContainsString('1\u0020poste.', (string) $expos->filter('form[action$="/delete"]')->attr('onsubmit'));
        $this->client->submit($expos->filter('form[action$="/delete"]')->form());
        $this->assertResponseRedirects();
        $this->assertNull($this->poste($nom));
        $this->assertStringContainsString('Aucun élément', $this->liste());
    }

    public function testDernierContactEnMots(): void
    {
        $maintenant = new \DateTimeImmutable('2026-12-25 12:00:00');
        $poste = new Poste();
        $this->assertSame('jamais', $poste->getVuTexte($maintenant));
        foreach (['+10 seconds' => 'à l\'instant', '-59 seconds' => 'à l\'instant', '-1 minute' => 'il y a 1 min', '-59 minutes' => 'il y a 59 min',
            '-60 minutes' => 'il y a 1 h', '-23 hours' => 'il y a 23 h', '-24 hours' => 'il y a 1 jour', '-48 hours' => 'il y a 2 jours'] as $ecart => $texte) {
            $this->assertSame($texte, $poste->setDernierContact($maintenant->modify($ecart))->getVuTexte($maintenant), $ecart);
        }
    }
}
