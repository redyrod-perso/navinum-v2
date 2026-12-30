<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Organisateur;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\Poste;
use App\Entity\RendezVous;
use App\Entity\User;
use App\Entity\Visiteur;
use App\Partie\EtapePartie;
use App\Partie\Parties;
use App\Partie\PartiesOuvertes;
use App\Portail\EnCeMoment;
use App\Portail\RendezVousAVenir;
use App\Service\LaunchService;
use App\Service\Postes;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** Exposition en préparation (#818) : ni elle ni ses jeux ne s'ouvrent aux visiteurs, par aucun chemin ; l'admin la voit et l'essaie. */
final class ExpositionEnPreparationTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const MENTION = 'En préparation : cachée aux visiteurs';

    private KernelBrowser $client;
    private string $s;
    private string $expo;
    private string $parcours;
    private string $etape;
    private string $jeu;
    private string $adresse;

    /** Une exposition cachée, prête par ailleurs : un parcours et un jeu hébergé. */
    protected function setUp(): void
    {
        $this->client = static::createClient([], ['HTTPS' => 'on']);
        $this->client->disableReboot();
        $this->em()->getConnection()->beginTransaction(); // tout est annulé à la fin
        $this->s = bin2hex(random_bytes(4));
        $jeu = (new Interactif())->setLibelle("Jeu $this->s")->setEmplacement(Interactif::EMPLACEMENT_NAVINUM)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => ['a' => ['type' => 'string']], 'x-navinum' => ['joueurs' => ['min' => 1, 'max' => 4]]]));
        $expo = (new Exposition())->setLibelle("Expo $this->s")->setOrdre(0)->setMode('en_ligne')->setEnPreparation(true);
        $parcours = (new Parcours())->setLibelle("Chemin $this->s")->addExposition($expo);
        $etape = $parcours->addInteractif($jeu)->setTitre("Etape $this->s");
        $this->enregistrer($jeu, $expo, $parcours);
        [$this->expo, $this->parcours, $this->etape, $this->jeu] = array_map(static fn (object $e): string => $e->getId()->toRfc4122(), [$expo, $parcours, $etape, $jeu]);
        $this->adresse = '/expositions/'.$expo->getSlug().'/'.$parcours->getSlug().'/'.$etape->getSlug();
    }

    protected function tearDown(): void
    {
        $this->em()->getConnection()->rollBack();
        parent::tearDown();
        unset($this->client);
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

    private function montrer(bool $montrer = true): void
    {
        $this->em()->find(Exposition::class, $this->expo)->setEnPreparation(!$montrer);
        $this->em()->flush();
        $this->em()->clear();
    }

    private function etape(): ParcoursInteractif
    {
        return $this->em()->find(ParcoursInteractif::class, $this->etape);
    }

    private function lire(string $adresse, int $statut = 200): string
    {
        $this->em()->clear();
        $this->client->request('GET', $adresse, server: ['HTTP_ACCEPT' => str_starts_with($adresse, '/api/expositions') ? 'application/ld+json' : '*/*']);
        $this->assertResponseStatusCodeSame($statut, $adresse);

        return (string) $this->client->getResponse()->getContent();
    }

    /** @return array{0: int, 1: array<string, mixed>} */
    private function appel(string $adresse, array $corps = [], ?string $jeton = null): array
    {
        $this->em()->clear();
        $this->client->request('POST', $adresse, server: array_filter(['HTTP_AUTHORIZATION' => null === $jeton ? null : "Bearer $jeton", 'CONTENT_TYPE' => 'application/json']), content: (string) json_encode((object) $corps));

        return [$this->client->getResponse()->getStatusCode(), json_decode((string) $this->client->getResponse()->getContent(), true) ?? []];
    }

    private function invite(): string
    {
        return $this->appel('/api/visiteur/invite', ['pseudo' => 'Léa'])[1]['token'];
    }

    public function testInvisibleParToutesLesAdresses(): void
    {
        // Deux autres, montrées : l'accueil reste une liste
        foreach (['Autre', 'Encore'] as $nom) {
            $parcours = (new Parcours())->setLibelle("$nom chemin $this->s")->addExposition($autre = (new Exposition())->setLibelle("$nom $this->s"));
            $parcours->addInteractif($jeu = (new Interactif())->setLibelle("$nom jeu $this->s"));
            $this->enregistrer($autre, $jeu, $parcours);
        }
        foreach (['/', '/en-ce-moment', '/credits', '/api/portail/catalogue', '/api/expositions'] as $page) {
            $texte = $this->lire($page);
            $this->assertStringNotContainsString("Expo $this->s", $texte, $page);
            $this->assertStringNotContainsString("Etape $this->s", $texte, $page);
        }
        $pages = [$this->adresse, \dirname($this->adresse), \dirname($this->adresse, 2), "/expositions/$this->expo", "/api/expositions/$this->expo"];
        foreach ($pages as $page) {
            $this->assertStringNotContainsString("Expo $this->s", $this->lire($page, 404), $page);
        }

        $this->montrer();
        $this->assertStringContainsString("Etape $this->s", $this->lire($this->adresse), 'le QR code s\'ouvre');
        $this->assertStringContainsString("Expo $this->s", $this->lire('/'));
        $this->lire("/api/expositions/$this->expo");
    }

    public function testAucunLancement(): void
    {
        $joueur = $this->invite();
        $avant = static::getContainer()->get(LaunchService::class)->createToken($this->etape()->getInteractif(), $this->etape())->getToken();
        $lancer = fn (?string $jeton, array $corps = []): array => $this->appel("/api/portail/etapes/$this->etape/lancer", $corps, $jeton);
        foreach ([null, $joueur] as $jeton) {
            [$statut, $corps] = $lancer($jeton, ['exposition' => $this->expo]);
            $this->assertSame([404, 'INTROUVABLE'], [$statut, $corps['code']]);
        }
        // Retour d'une connexion, avec un ancien lancement de cette étape
        [$statut, $corps] = $this->appel("/api/portail/interactifs/$this->jeu/lancer", ['lancement' => $avant], $joueur);
        $this->assertSame([404, 'INTROUVABLE'], [$statut, $corps['code']]);

        $this->montrer();
        $this->assertSame(201, $lancer(null)[0]);
        $this->assertSame(201, $this->appel("/api/portail/interactifs/$this->jeu/lancer", ['lancement' => $avant], $joueur)[0]);
    }

    /** Parcours partagé : ses jeux s'ouvrent dans l'exposition montrée, jamais au nom de l'autre. */
    public function testParcoursAussiDansUneExpositionMontree(): void
    {
        $montree = (new Exposition())->setLibelle("Montree $this->s")->setOrdre(1)->setMode('en_ligne');
        $this->em()->persist($montree);
        $this->em()->find(Parcours::class, $this->parcours)->addExposition($montree);
        $this->em()->flush();

        [$statut, $corps] = $this->appel("/api/portail/etapes/$this->etape/lancer", ['exposition' => $this->expo]);
        $this->assertSame(201, $statut);
        parse_str((string) parse_url($corps['url'], \PHP_URL_QUERY), $parametres);
        $contexte = json_decode($this->lire('/api/launch/'.$parametres['nv']), true);
        $this->assertSame("Montree $this->s", $contexte['exposition']['libelle']);
        $this->lire('/expositions/'.$this->em()->find(Exposition::class, $this->expo)->getSlug(), 404);
    }

    /** Partie en cours quand l'exposition est cachée : elle finit, mais n'est plus annoncée, et personne n'y est mené. */
    public function testPartiesEtPresence(): void
    {
        $lancement = static::getContainer()->get(LaunchService::class)->createToken($this->etape()->getInteractif(), $this->etape());
        $session = ['id' => "#$this->s", 'code' => 'ABCD', 'status' => 'lobby', 'interactif' => $this->jeu, 'etape' => $this->etape, 'exposition' => $this->expo,
            'source' => ['lancement' => $lancement->getId()->toRfc4122()], 'ouverte' => ['id' => bin2hex(random_bytes(12)), 'depuis' => time()], 'lastUpdate' => time(),
            'maxPlayers' => 4, 'players' => [], 'rendezVous' => ['id' => $this->etape, 'titre' => 'Rendez-vous', 'heure' => time() + 60]];
        static::getContainer()->get(Parties::class)->save(Parties::id($session['id'], $this->jeu), $session);
        $ouvertes = fn (): int => static::getContainer()->get(PartiesOuvertes::class)->nombres($this->expo)['total'];
        $presence = function (): ?string {
            $abonnement = static::getContainer()->get(EnCeMoment::class)->abonnement(null, $this->expo, $this->jeu);
            $charge = json_decode(base64_decode(strtr(explode('.', $abonnement['jeton'])[1], '-_', '+/')), true);

            return $charge['mercure']['payload']['exposition'];
        };
        $lien = fn (): ?string => static::getContainer()->get(EtapePartie::class)->lienInvitation($session);

        $this->assertSame([0, null, null], [$ouvertes(), $presence(), $lien()]);
        $this->assertNull(static::getContainer()->get(PartiesOuvertes::class)->parId($session['ouverte']['id']));
        $this->lire('/api/launch/'.$lancement->getToken()); // le jeu déjà ouvert n'est pas coupé

        $this->montrer();
        $this->assertSame(1, $ouvertes());
        $this->assertSame($this->expo, $presence());
        $this->assertNotNull($lien());
    }

    /** Un rendez-vous se prépare, mais n'est ni annoncé ni ouvert. */
    public function testRendezVous(): void
    {
        $rendezVous = (new RendezVous())->setTitre("RDV $this->s")->setEtape($this->etape())->setRepetition(RendezVous::UNE_FOIS)
            ->setJour(new \DateTimeImmutable('+2 days'))->setHeure(new \DateTimeImmutable('15:00'));
        $this->assertCount(0, static::getContainer()->get('validator')->validate($rendezVous));
        $this->enregistrer($rendezVous);
        $annonces = fn (): array => array_values(array_filter(static::getContainer()->get(RendezVousAVenir::class)->liste(), fn (array $r): bool => $r['titre'] === "RDV $this->s"));
        $this->assertSame([], $annonces());
        $this->montrer();
        $this->assertSame([$this->expo], array_column($annonces(), 'exposition'));
    }

    public function testEcranDuMusee(): void
    {
        foreach ([Poste::EXPOSITION, Poste::ETAPE] as $destination) {
            $poste = (new Poste())->setNom("Écran $destination $this->s")->setExposition($this->em()->find(Exposition::class, $this->expo))->setDestination($destination)->setEtape($this->etape());
            $this->enregistrer($poste);
            $this->client->request('POST', '/poste/enregistrer/'.static::getContainer()->get(Postes::class)->donnerLien($this->em()->find(Poste::class, $poste->getId())));

            $page = $this->lire('/poste');
            $this->assertStringContainsString('Une exposition se prépare', $page);
            $this->assertStringNotContainsString("Expo $this->s", $page);
            $this->montrer();
            $this->lire('/poste', 302);
            $this->assertStringStartsWith(\dirname($this->adresse, 2), (string) $this->client->getResponse()->headers->get('Location'));
            $this->montrer(false);
        }
    }

    public function testAdminLaVoitEtLEssaie(): void
    {
        $this->login($this->client);
        $this->assertStringContainsString(self::MENTION, $this->lire("/admin/expositions?q=$this->s"));
        $fiche = $this->lire("/admin/expositions/$this->expo/edit");
        $this->assertSelectorTextContains('#portail', self::MENTION);
        $this->assertSelectorExists('#exposition_enPreparation[checked]');
        $this->assertStringContainsString('en préparation', $this->lire("/admin/parcours/$this->parcours"));
        $this->client->submit($this->client->getCrawler()->filter("form[action$=\"/$this->etape/lancer\"]")->form());
        $this->assertStringContainsString('nv=', (string) $this->client->getResponse()->headers->get('Location'), 'l\'organisateur essaie le jeu');

        // Une case décochée la montre
        $this->lire("/admin/expositions/$this->expo/edit");
        $formulaire = $this->client->getCrawler()->filter('form[name="exposition"]')->form();
        $formulaire['exposition[enPreparation]']->untick();
        $this->client->submit($formulaire);
        $this->em()->clear();
        $this->assertFalse($this->em()->find(Exposition::class, $this->expo)->isEnPreparation());
        $this->lire($this->adresse);
    }

    /** Écrite par l'API : administrateur seulement, et un visiteur ne l'apprend jamais. */
    public function testApiReserveeALAdministrateur(): void
    {
        $changer = function (bool $cachee): int {
            $this->em()->clear();
            $this->client->request('PATCH', "/api/expositions/$this->expo", server: ['CONTENT_TYPE' => 'application/merge-patch+json', 'HTTP_ACCEPT' => 'application/ld+json'], content: (string) json_encode(['enPreparation' => $cachee]));

            return $this->client->getResponse()->getStatusCode();
        };
        $this->assertSame(401, $changer(false));
        $organisateur = (new Organisateur())->setLibelle("Org $this->s");
        $this->enregistrer($organisateur);
        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->em()->find(Organisateur::class, $organisateur->getId()));
        $this->assertContains($changer(false), [401, 403]);
        $this->em()->clear();
        $this->assertTrue($this->em()->find(Exposition::class, $this->expo)->isEnPreparation());
    }

    public function testExpositionsExistantesMontrees(): void
    {
        $this->assertFalse((new Exposition())->isEnPreparation());
        $this->em()->getConnection()->executeStatement("INSERT INTO exposition (id, libelle, slug, mode, created_at, updated_at) VALUES (gen_random_uuid(), ?, ?, 'en_ligne', now(), now())", ["SQL $this->s", "sql-$this->s"]);
        $this->assertFalse($this->em()->getRepository(Exposition::class)->findOneBy(['libelle' => "SQL $this->s"])->isEnPreparation());
    }
}
