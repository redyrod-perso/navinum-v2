<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** #598 : ordre des expositions, question à découvrir et sa réponse, cinq parcours au plus par exposition. */
final class ExpositionPortailTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private string $s;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->s = bin2hex(random_bytes(4));
    }

    protected function tearDown(): void
    {
        $em = $this->em();
        $em->clear();
        foreach ([Parcours::class, Exposition::class, Interactif::class] as $classe) {
            foreach ($em->getRepository($classe)->createQueryBuilder('e')->where('e.libelle LIKE :s')->setParameter('s', '%'.$this->s)->getQuery()->getResult() as $entite) {
                $em->remove($entite);
            }
            $em->flush();
        }
        parent::tearDown();
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private function exposition(string $nom, ?int $ordre = null, ?string $debut = null, int $parcours = 1): Exposition
    {
        $e = (new Exposition())->setLibelle("$nom {$this->s}")->setOrdre($ordre)->setStartAt(null === $debut ? null : new \DateTimeImmutable($debut));
        $this->em()->persist($e);
        // Sans jeu, l'exposition ne serait pas dans le catalogue (#775)
        $this->em()->persist($jeu = (new Interactif())->setLibelle("$nom jeu {$this->s}"));
        for ($i = 1; $i <= $parcours; ++$i) {
            $p = (new Parcours())->setLibelle("$nom parcours $i {$this->s}")->addExposition($e);
            $p->addInteractif($jeu);
            $this->em()->persist($p);
        }
        $this->em()->flush();

        return $e;
    }

    /** @return list<array<string, mixed>> expositions de ce test, dans l'ordre du catalogue */
    private function catalogue(): array
    {
        $this->client->request('GET', '/api/portail/catalogue');
        $this->assertResponseIsSuccessful();

        return array_values(array_filter(
            json_decode((string) $this->client->getResponse()->getContent(), true)['expositions'],
            fn (array $e) => str_ends_with($e['libelle'], $this->s),
        ));
    }

    /** @param array<string, mixed> $valeurs champs du formulaire, sans préfixe */
    private function soumettre(string $adresse, string $formulaire, array $valeurs): void
    {
        $this->em()->clear();
        $crawler = $this->client->request('GET', $adresse);
        $this->assertResponseIsSuccessful();
        $this->client->submit(
            $crawler->filter('form[name="'.$formulaire.'"]')->form(),
            array_combine(array_map(static fn (string $c) => $formulaire."[$c]", array_keys($valeurs)), $valeurs),
        );
    }

    private function nombreDeParcours(Exposition $e): int
    {
        $this->em()->clear();

        return $this->em()->find(Exposition::class, $e->getId())->getParcours()->count();
    }

    public function testCatalogueTrieParOrdrePuisDatePuisNom(): void
    {
        $this->exposition('B sans date');
        $this->exposition('A sans date');
        $this->exposition('Récente', null, '2026-06-01');
        $this->exposition('Ancienne', null, '2026-01-01');
        $this->exposition('Deuxième', 2, '2025-01-01');
        $this->exposition('Première', 0);
        $this->exposition('Deuxième bis', 2, '2026-01-01');

        $attendu = ['Première', 'Deuxième', 'Deuxième bis', 'Ancienne', 'Récente', 'A sans date', 'B sans date'];
        $this->assertSame(array_map(fn (string $n) => "$n {$this->s}", $attendu), array_column($this->catalogue(), 'libelle'));

        // Même ordre pour choisir l'exposition des QR codes d'un parcours
        $parcours = new Parcours();
        foreach ($this->em()->getRepository(Exposition::class)->createQueryBuilder('e')->where('e.libelle LIKE :s')->setParameter('s', '%'.$this->s)->orderBy('e.libelle')->getQuery()->getResult() as $e) {
            $parcours->addExposition($e);
        }
        $this->assertSame(array_map(fn (string $n) => "$n {$this->s}", $attendu), array_map(static fn (Exposition $e) => $e->getLibelle(), $parcours->getExpositionsTriees()));
    }

    public function testOrdreQuestionEtReponseDansLeFormulaireEtLeCatalogue(): void
    {
        $e = $this->exposition('Expo');
        $this->login($this->client);
        $adresse = '/admin/expositions/'.$e->getId().'/edit';

        $this->soumettre($adresse, 'exposition', ['ordre' => '3', 'question' => ' D\'où vient ce mot ? ', 'reponse' => "Du latin.\r\n<b>Voilà</b>"]);
        $this->assertResponseRedirects();
        $rendue = $this->catalogue()[0];
        $this->assertSame([3, 'D\'où vient ce mot ?', "Du latin.\n<b>Voilà</b>"], [$rendue['ordre'], $rendue['question'], $rendue['reponse']], 'texte simple, rendu tel quel');

        $this->soumettre($adresse, 'exposition', ['ordre' => '', 'question' => ' ', 'reponse' => '']);
        $this->assertResponseRedirects();
        $rendue = $this->catalogue()[0];
        $this->assertSame([null, null, null], [$rendue['ordre'], $rendue['question'], $rendue['reponse']]);
    }

    /** @return iterable<string, array{array<string, string>, string}> */
    public static function saisiesRefusees(): iterable
    {
        yield 'question sans réponse' => [['question' => 'Pourquoi ?', 'reponse' => ' '], 'Écrivez la réponse à cette question'];
        yield 'réponse sans question' => [['question' => '', 'reponse' => 'Parce que.'], 'Écrivez la question qui va avec cette réponse'];
        yield 'question trop longue' => [['question' => str_repeat('é', 151), 'reponse' => 'Oui'], '150 caractères au plus'];
        yield 'réponse trop longue' => [['question' => 'Oui ?', 'reponse' => str_repeat('é', 401)], '400 caractères au plus'];
        yield 'ordre négatif' => [['ordre' => '-1'], 'de 0 à 9999'];
        yield 'ordre trop grand pour la base' => [['ordre' => '99999999999'], 'de 0 à 9999'];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('saisiesRefusees')]
    public function testSaisieRefusee(array $valeurs, string $message): void
    {
        $e = $this->exposition('Expo');
        $this->login($this->client);
        $this->soumettre('/admin/expositions/'.$e->getId().'/edit', 'exposition', $valeurs);
        $this->assertResponseStatusCodeSame(422);
        $this->assertStringContainsString($message, $this->client->getCrawler()->filter('form[name="exposition"]')->text());
        $rendue = $this->catalogue()[0];
        $this->assertSame([null, null, null], [$rendue['ordre'], $rendue['question'], $rendue['reponse']]);
    }

    public function testLongueursMaximalesAcceptees(): void
    {
        $e = $this->exposition('Expo');
        $this->login($this->client);
        $this->soumettre('/admin/expositions/'.$e->getId().'/edit', 'exposition', ['ordre' => '9999', 'question' => str_repeat('é', 150), 'reponse' => str_repeat("é\r\n", 199).'éé']);
        $this->assertResponseRedirects();
        $this->assertSame(400, mb_strlen($this->catalogue()[0]['reponse']));
    }

    public function testSixiemeParcoursRefuse(): void
    {
        $pleine = $this->exposition('Pleine', parcours: 5);
        $libre = $this->exposition('Libre', parcours: 4);
        $this->login($this->client);
        $choix = [(string) $pleine->getId(), (string) $libre->getId()];

        $this->soumettre('/admin/parcours/new', 'app_parcours', ['libelle' => "Sixième {$this->s}", 'expositions' => $choix]);
        $this->assertResponseStatusCodeSame(422);
        $texte = $this->client->getCrawler()->filter('form[name="app_parcours"]')->text();
        $this->assertStringContainsString("L'exposition « Pleine {$this->s} » a déjà 5 parcours", $texte);
        $this->assertStringNotContainsString("« Libre {$this->s} » a déjà", $texte, 'seule l\'exposition pleine est nommée');
        $this->assertSame([5, 4], [$this->nombreDeParcours($pleine), $this->nombreDeParcours($libre)]);

        // Sans l'exposition pleine : accepté, et l'autre atteint cinq
        $this->soumettre('/admin/parcours/new', 'app_parcours', ['libelle' => "Sixième {$this->s}", 'expositions' => [$choix[1]]]);
        $this->assertResponseRedirects();
        $this->assertSame(5, $this->nombreDeParcours($libre));

        // Un parcours existant ne rejoint pas non plus une exposition pleine
        $sixieme = $this->em()->getRepository(Parcours::class)->findOneBy(['libelle' => "Sixième {$this->s}"]);
        $this->soumettre('/admin/parcours/'.$sixieme->getId().'/edit', 'app_parcours', ['expositions' => $choix]);
        $this->assertResponseStatusCodeSame(422);
        $this->assertSame(5, $this->nombreDeParcours($pleine));
    }

    /** Une exposition à cinq parcours, ou déjà au-delà avant la règle, reste modifiable, comme ses parcours. */
    #[\PHPUnit\Framework\Attributes\TestWith([5])]
    #[\PHPUnit\Framework\Attributes\TestWith([7])]
    public function testExpositionPleineResteModifiable(int $nombre): void
    {
        $e = $this->exposition('Pleine', parcours: $nombre);
        $this->login($this->client);

        $this->soumettre('/admin/expositions/'.$e->getId().'/edit', 'exposition', ['synopsis' => 'Modifié']);
        $this->assertResponseRedirects();
        $this->assertSame($nombre, $this->nombreDeParcours($e));

        $parcours = $this->em()->getRepository(Parcours::class)->findOneBy(['libelle' => "Pleine parcours 1 {$this->s}"]);
        $this->soumettre('/admin/parcours/'.$parcours->getId().'/edit', 'app_parcours', ['ordre' => '4']);
        $this->assertResponseRedirects();
        $this->soumettre('/admin/parcours/'.$parcours->getId().'/edit', 'app_parcours', ['expositions' => []]);
        $this->assertResponseRedirects();
        $this->assertSame($nombre - 1, $this->nombreDeParcours($e), 'on peut toujours en retirer un');
    }
}
