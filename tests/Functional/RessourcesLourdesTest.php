<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Parcours;
use App\Sante\Sante;
use App\Service\ConfigSchema;
use App\Service\RessourcesLourdes;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\HttpClient\Exception\TransportException;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/**
 * Ressources lourdes des interactifs, hors Git (#485) : forme de `x-navinum.ressources`, adresses sous
 * `RESSOURCES_URL`, contrôles (disque si servies par Navinum, sinon requête HEAD avec l'origine des interactifs),
 * contexte de lancement, import (`--strict`) et page Santé.
 */
class RessourcesLourdesTest extends WebTestCase
{
    private const INTERACTIFS = 'https://interactifs.exemple.test';
    private const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

    private KernelBrowser $client;
    private EntityManagerInterface $em;
    private string $dossier;
    /** @var list<Interactif> interactifs enregistrés, dont la déclaration est retirée en fin de test */
    private array $enregistres = [];
    /** @var list<string> fichiers et dossiers à supprimer en fin de test */
    private array $chemins = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
        $this->dossier = sys_get_temp_dir().'/ressources-'.bin2hex(random_bytes(4));
    }

    protected function tearDown(): void
    {
        // Pas de transaction annulée entre les tests : un interactif qui déclare une ressource absente resterait
        // signalé par la page Santé des autres tests.
        foreach ($this->enregistres as $interactif) {
            $this->em->find(Interactif::class, $interactif->getId())?->setVariable(json_encode(['type' => 'object']));
        }
        $this->em->flush();
        foreach (array_reverse($this->chemins) as $chemin) {
            if (is_dir($chemin)) {
                array_map(unlink(...), glob($chemin.'/*') ?: []);
                rmdir($chemin);
            } elseif (is_file($chemin)) {
                unlink($chemin);
            }
        }
        parent::tearDown();
    }

    /** @param array<string, mixed> $ressources */
    private static function schema(array $ressources): array
    {
        return ['type' => 'object', 'properties' => [], 'x-navinum' => ['ressources' => $ressources]];
    }

    private static function port(int $taille = 12): array
    {
        return ['modeles/port.glb' => ['fichier' => 'port-1a2b3c4d.glb', 'taille' => $taille, 'sha256' => self::SHA]];
    }

    private function interactif(array $schema, bool $persister = false): Interactif
    {
        $libelle = 'Ressources '.bin2hex(random_bytes(3));
        $interactif = (new Interactif())->setLibelle($libelle)->setVersion('1.0')->setVariable(json_encode($schema));
        if ($persister) {
            $this->em->persist($interactif);
            $this->em->flush();
            $this->enregistres[] = $interactif;
        }

        return $interactif;
    }

    private function service(string $base, ?MockHttpClient $http = null): RessourcesLourdes
    {
        return new RessourcesLourdes($http ?? new MockHttpClient(), $base, self::INTERACTIFS, $this->dossier);
    }

    public function testFormeDeLaDeclaration(): void
    {
        $this->assertSame([], RessourcesLourdes::erreurs(['type' => 'object']), 'sans déclaration : rien à dire');
        $this->assertSame([], RessourcesLourdes::erreurs(self::schema(self::port())));
        $this->assertSame([], RessourcesLourdes::erreurs(self::schema([])), 'objet vide accepté');

        $this->assertCount(1, RessourcesLourdes::erreurs(['x-navinum' => ['ressources' => [['fichier' => 'x']]]]), 'liste refusée');
        $this->assertCount(1, RessourcesLourdes::erreurs(['x-navinum' => ['ressources' => 'port.glb']]));
        $erreurs = RessourcesLourdes::erreurs(self::schema([
            '../secret' => ['fichier' => 'a-1a2b3c4d.bin', 'taille' => 1, 'sha256' => self::SHA],
            '/absolu' => ['fichier' => 'a-1a2b3c4d.bin', 'taille' => 1, 'sha256' => self::SHA],
            'sans-empreinte' => ['fichier' => 'port.glb', 'taille' => 1, 'sha256' => self::SHA],
            'avec-dossier' => ['fichier' => '../autre/port-1a2b3c4d.glb', 'taille' => 1, 'sha256' => self::SHA],
            'taille' => ['fichier' => 'a-1a2b3c4d.bin', 'taille' => 0, 'sha256' => self::SHA],
            'empreinte' => ['fichier' => 'a-1a2b3c4d.bin', 'taille' => 1, 'sha256' => 'ABC'],
        ]));
        $this->assertCount(6, $erreurs);
        $this->assertStringContainsString('« ../secret » refusé', $erreurs[0]);
        $this->assertStringContainsString('« /absolu » refusé', $erreurs[1]);
        $this->assertStringContainsString('sans-empreinte.fichier', $erreurs[2]);
        $this->assertStringContainsString('avec-dossier.fichier', $erreurs[3]);
        $this->assertStringContainsString('taille.taille', $erreurs[4]);
        $this->assertStringContainsString('empreinte.sha256', $erreurs[5]);

        // Branchée dans la validation du configSchema (import du manifeste)
        $this->assertNotSame([], ConfigSchema::erreursDuSchema(self::schema(['x' => ['fichier' => 'x.glb']])));
        $this->assertSame([], RessourcesLourdes::declaration(self::schema(['x' => ['fichier' => 'x.glb']])), 'déclaration en erreur ignorée');
    }

    public function testAdressesSousRessourcesUrl(): void
    {
        $interactif = $this->interactif(self::schema(self::port()));
        $id = $interactif->getId()->toRfc4122();

        $this->assertSame(['modeles/port.glb' => 'https://r2.exemple.test/navinum/'.$id.'/port-1a2b3c4d.glb'],
            $this->service('https://r2.exemple.test/navinum/')->urls($interactif));
        $this->assertSame([], $this->service('https://r2.exemple.test')->urls($this->interactif(['type' => 'object'])));
        $this->assertSame('https://r2.exemple.test:8443', RessourcesLourdes::origine('https://r2.exemple.test:8443/a/b'));
    }

    public function testServiesParNavinumControleSurLeDisque(): void
    {
        $interactif = $this->interactif(self::schema(self::port()));
        $service = $this->service(self::INTERACTIFS.'/ressources');
        $this->chemins[] = $this->dossier;
        $this->chemins[] = $dossier = $this->dossier.'/'.$interactif->getId()->toRfc4122();

        $this->assertStringContainsString('« modeles/port.glb » : fichier absent', $service->problemes($interactif)[0]);
        mkdir($dossier, 0o777, true);
        file_put_contents($dossier.'/port-1a2b3c4d.glb', 'trop court');
        $this->assertStringContainsString('taille 10 octets au lieu de 12', $service->problemes($interactif)[0]);
        file_put_contents($dossier.'/port-1a2b3c4d.glb', 'douze octets');
        $this->assertSame([], $service->problemes($interactif));
    }

    public function testAutreHoteRequeteHeadAvecOrigineDesInteractifs(): void
    {
        $interactif = $this->interactif(self::schema(self::port()));
        $requetes = [];
        $reponses = [
            new MockResponse('', ['http_code' => 404]),
            new MockResponse('', ['response_headers' => ['content-length' => '99', 'access-control-allow-origin' => self::INTERACTIFS]]),
            new MockResponse('', ['response_headers' => ['content-length' => '12']]),
            new MockResponse('', ['response_headers' => ['content-length' => '12', 'access-control-allow-origin' => 'https://autre.exemple.test']]),
            new MockResponse('', ['response_headers' => ['content-length' => '12', 'access-control-allow-origin' => self::INTERACTIFS]]),
            new MockResponse('', ['response_headers' => ['content-length' => '12', 'access-control-allow-origin' => '*']]),
            static fn () => throw new TransportException('délai dépassé'),
        ];
        $http = new MockHttpClient(static function (string $methode, string $url, array $options) use (&$requetes, &$reponses) {
            $requetes[] = [$methode, $url, $options['normalized_headers']['origin'][0] ?? null];
            $reponse = array_shift($reponses);

            return $reponse instanceof MockResponse ? $reponse : $reponse();
        });
        $service = $this->service('https://r2.exemple.test', $http);

        $this->assertStringContainsString('réponse 404', $service->problemes($interactif)[0]);
        $this->assertSame(['HEAD', 'https://r2.exemple.test/'.$interactif->getId()->toRfc4122().'/port-1a2b3c4d.glb', 'Origin: '.self::INTERACTIFS], $requetes[0]);
        $this->assertStringContainsString('taille 99 octets au lieu de 12', $service->problemes($interactif)[0]);
        $this->assertStringContainsString('CORS refusé à '.self::INTERACTIFS, $service->problemes($interactif)[0], 'sans en-tête CORS');
        $this->assertStringContainsString('CORS refusé', $service->problemes($interactif)[0], 'autre origine autorisée');
        $this->assertSame([], $service->problemes($interactif));
        $this->assertSame([], $service->problemes($interactif), 'CORS ouvert à tous : accepté');
        $this->assertStringContainsString('injoignable (délai dépassé)', $service->problemes($interactif)[0]);
    }

    public function testContexteDeLancementDonneLesAdresses(): void
    {
        $interactif = $this->interactif(self::schema(self::port()), true);
        $sans = $this->interactif(['type' => 'object'], true);
        $parcours = (new Parcours())->setLibelle('Parcours ressources '.bin2hex(random_bytes(3)));
        $jetons = [new LaunchToken($interactif, $parcours->addInteractif($interactif, [])), new LaunchToken($sans, $parcours->addInteractif($sans, []))];
        $this->em->persist($parcours);
        array_map($this->em->persist(...), $jetons);
        $this->em->flush();

        $this->client->request('GET', '/api/launch/'.$jetons[0]->getToken());
        $this->assertResponseIsSuccessful();
        $ressources = json_decode($this->client->getResponse()->getContent(), true)['ressources'];
        $this->assertSame(['modeles/port.glb'], array_keys($ressources));
        $this->assertStringEndsWith('/ressources/'.$interactif->getId()->toRfc4122().'/port-1a2b3c4d.glb', $ressources['modeles/port.glb']);

        $this->client->request('GET', '/api/launch/'.$jetons[1]->getToken());
        // Sans ressource : vide (le sérialiseur rend « [] », comme pour « config » ; la librairie l'accepte)
        $this->assertSame([], json_decode($this->client->getResponse()->getContent(), true)['ressources']);
    }

    public function testImportAvertitOuEchoueAvecStrict(): void
    {
        $id = 'a0000485-0000-4000-8000-'.bin2hex(random_bytes(6));
        $libelle = 'Ressources import '.bin2hex(random_bytes(3));
        $this->chemins[] = $fichier = sys_get_temp_dir().'/navinum-'.$id.'.json';
        file_put_contents($fichier, json_encode(['id' => $id, 'libelle' => $libelle, 'version' => '1.0', 'configSchema' => self::schema(self::port())]));
        $commande = new CommandTester((new Application(self::$kernel))->find('app:interactif:import'));

        $this->assertSame(0, $commande->execute(['manifest' => $fichier]), 'avertissement sans --strict');
        $affichage = preg_replace('/[\s!\]\[]+/', ' ', $commande->getDisplay());
        $this->assertStringContainsString('Ressources lourdes (bin/publier-ressources)', $affichage);
        $this->assertStringContainsString('« modeles/port.glb » : fichier absent', $affichage);

        $this->assertSame(1, $commande->execute(['manifest' => $fichier, '--strict' => true]));

        // Fichier publié (public/ressources/<id>/) : plus rien à signaler
        $dossier = static::getContainer()->getParameter('kernel.project_dir').'/public/ressources/'.$id;
        $this->chemins[] = $dossier;
        mkdir($dossier, 0o777, true);
        file_put_contents($dossier.'/port-1a2b3c4d.glb', 'douze octets');
        $this->assertSame(0, $commande->execute(['manifest' => $fichier, '--strict' => true]));
        $this->assertStringNotContainsString('Ressources lourdes', $commande->getDisplay());
        $this->enregistres[] = static::getContainer()->get(EntityManagerInterface::class)->getRepository(Interactif::class)->findOneBy(['libelle' => $libelle]);
    }

    public function testSanteSignaleUneRessourceManquante(): void
    {
        $interactif = $this->interactif(self::schema(self::port()), true);
        $controle = static fn (): array => array_values(array_filter(
            static::getContainer()->get(Sante::class)->controles(),
            static fn (array $c): bool => 'Ressources lourdes des interactifs' === $c['nom'],
        ))[0];

        $this->assertSame(Sante::ALERTE, $controle()['etat']);
        $this->assertStringContainsString($interactif->getLibelle().', ressource « modeles/port.glb » : fichier absent', $controle()['texte']);
    }
}
