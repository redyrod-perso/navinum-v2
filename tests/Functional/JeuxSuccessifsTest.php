<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\Poste;
use App\Entity\Visiteur;
use App\Partie\EtapePartie;
use App\Service\LaunchService;
use App\Service\Postes;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Uid\Uuid;

/** Jeux d'un parcours ouverts l'un après l'autre (#818) : le serveur le contrôle à chaque lancement. Générique : aucun jeu. */
final class JeuxSuccessifsTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;
    private string $s;
    private string $expo;
    private string $parcours;
    private string $jeu;
    /** @var array<string, string> identifiants des étapes A, B, C ; X : jeu sans adresse, entre A et B */
    private array $etapes;

    protected function setUp(): void
    {
        $this->client = static::createClient([], ['HTTPS' => 'on']);
        $this->client->disableReboot();
        $this->em()->getConnection()->beginTransaction(); // tout est annulé à la fin
        $this->s = bin2hex(random_bytes(4));
        $jeu = (new Interactif())->setLibelle("Jeu $this->s")->setEmplacement(Interactif::EMPLACEMENT_NAVINUM);
        $sansAdresse = (new Interactif())->setLibelle("Bientôt $this->s");
        $expo = (new Exposition())->setLibelle("Expo $this->s")->setMode('en_ligne');
        $parcours = (new Parcours())->setLibelle("Chemin $this->s")->addExposition($expo)->setSuccessif(true);
        $etapes = ['A' => $parcours->addInteractif($jeu), 'X' => $parcours->addInteractif($sansAdresse), 'B' => $parcours->addInteractif($jeu), 'C' => $parcours->addInteractif($jeu)];
        foreach ($etapes as $nom => $etape) {
            $etape->setTitre("Jeu $nom");
        }
        array_map($this->em()->persist(...), [$jeu, $sansAdresse, $expo, $parcours]);
        $this->em()->flush();
        $id = static fn (object $e): string => $e->getId()->toRfc4122();
        [$this->expo, $this->parcours, $this->jeu, $this->etapes] = [$id($expo), $id($parcours), $id($jeu), array_map($id, $etapes)];
        $this->em()->clear();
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

    /** @return array{0: int, 1: array<string, mixed>} */
    private function appel(string $methode, string $adresse, array $corps = [], ?string $jeton = null): array
    {
        $this->em()->clear();
        $this->client->request($methode, $adresse, server: array_filter(['HTTP_AUTHORIZATION' => null === $jeton ? null : "Bearer $jeton", 'CONTENT_TYPE' => 'application/json']), content: (string) json_encode((object) $corps));

        return [$this->client->getResponse()->getStatusCode(), json_decode((string) $this->client->getResponse()->getContent(), true) ?? []];
    }

    /** @return array{0: string, 1: string} jeton et identifiant */
    private function invite(): array
    {
        $r = $this->appel('POST', '/api/visiteur/invite', ['pseudo' => 'Léa'])[1];

        return [$r['token'], $r['visiteur']['id']];
    }

    /** Lance ce jeu ; renvoie le jeton de lancement, ou le titre du jeu à finir d'abord. */
    private function lancer(string $nom, ?string $joueur): string
    {
        [$statut, $corps] = $this->appel('POST', "/api/portail/etapes/{$this->etapes[$nom]}/lancer", [], $joueur);
        if (409 === $statut) {
            $this->assertSame('VERROUILLE', $corps['code']);
            $this->assertSame("Finis d'abord « {$corps['avant']['titre']} » : ce jeu s'ouvrira ensuite.", $corps['error']);
            $this->assertArrayNotHasKey('url', $corps);

            return $corps['avant']['titre'];
        }
        $this->assertSame(201, $statut);
        parse_str((string) parse_url($corps['url'], \PHP_URL_QUERY), $parametres);

        return $parametres['nv'];
    }

    private function jouer(string $nom, string $joueur, string $evenement = 'essai.completed'): string
    {
        $lancement = $this->lancer($nom, $joueur);
        $this->assertSame(48, \strlen($lancement), $lancement);
        $this->assertSame(202, $this->appel('POST', "/api/launch/$lancement/events", ['type' => $evenement], $joueur)[0]);

        return $lancement;
    }

    private function changer(callable $changement): void
    {
        $this->em()->clear();
        $changement($this->em()->find(Parcours::class, $this->parcours));
        $this->em()->flush();
        $this->em()->clear();
    }

    public function testUnJeuSOuvreQuandLesPrecedentsSontFinis(): void
    {
        [$lea] = $this->invite();
        [$tom] = $this->invite();
        $this->assertSame(['Jeu A', 'Jeu A'], [$this->lancer('B', $lea), $this->lancer('C', $lea)]);
        $this->jouer('A', $lea, 'essai.started');
        $this->assertSame('Jeu A', $this->lancer('B', $lea), 'commencé seulement');
        $this->jouer('A', $lea);
        $this->assertSame('Jeu B', $this->lancer('C', $lea), 'le jeu sans adresse ne bloque pas');
        $this->jouer('B', $lea);
        $this->jouer('C', $lea);
        $this->assertSame('Jeu A', $this->lancer('B', $tom), 'chacun sa progression');

        [, $progression] = $this->appel('GET', '/api/visiteur/moi/progression', [], $lea);
        $this->assertTrue($progression['etapes'][$this->etapes['A']]['fini']);
    }

    /** @return iterable<string, array{0: string, 1: bool, 2: bool}> événement, partie finie (#855), jeu suivant ouvert (#818) */
    public static function finsDePartie(): iterable
    {
        yield 'suffixe' => ['essai.completed', true, true];
        yield 'type commun' => ['partie.terminee', true, true];
        yield 'type déclaré par le jeu' => ['epreuve.reussie', true, true];
        yield 'une mission parmi d\'autres' => ['mission.terminee', false, true];
        yield 'partie interrompue' => ['essai.started', false, false];
        yield 'autre type qui y ressemble' => ['petite.partie.terminee', false, true];
    }

    /** #855 : une partie finie n'est plus « en cours » ni à reprendre ; interrompue, elle le reste. */
    #[DataProvider('finsDePartie')]
    public function testUnePartieFinieNEstPlusAReprendre(string $evenement, bool $finie, bool $ouvreLaSuite): void
    {
        $this->em()->find(Interactif::class, $this->jeu)->setVariable((string) json_encode(['type' => 'object', 'x-navinum' => ['finDePartie' => ['epreuve.reussie']]]));
        $this->em()->flush();
        [$lea] = $this->invite();
        $lancement = $this->jouer('A', $lea, 'essai.started');
        $this->appel('POST', "/api/launch/$lancement/events", ['type' => $evenement], $lea);

        $progression = $this->appel('GET', '/api/visiteur/moi/progression', [], $lea)[1];
        $etape = $progression['etapes'][$this->etapes['A']];
        $this->assertSame([$finie ? 'termine' : 'en_cours', $ouvreLaSuite], [$etape['etat'], $etape['fini']]);
        $this->assertSame($finie ? null : $this->etapes['A'], $progression['reprendre']['etape'] ?? null);
        $this->assertNull($etape['meilleurScore'], 'un jeu sans score n\'en affiche pas');
    }

    public static function fins(): iterable
    {
        yield 'anglais' => ['jeu.ended', true];
        yield 'un niveau' => ['niveau.termine', true];
        yield 'une mission' => ['mission.terminee', true];
        yield 'pluriel' => ['enigmes.terminees', true];
        yield 'autre' => ['quiz.answered', false];
        yield 'mot au milieu' => ['partie.termine.presque', false];
    }

    #[DataProvider('fins')]
    public function testCeQuiFinitUnJeu(string $evenement, bool $finit): void
    {
        [$lea] = $this->invite();
        $this->jouer('A', $lea, $evenement);
        $this->assertSame($finit ? 48 : \strlen('Jeu A'), \strlen($this->lancer('B', $lea)));
    }

    public function testSansJoueurLePremierSeulement(): void
    {
        $this->assertSame(48, \strlen($this->lancer('A', null)));
        $this->assertSame('Jeu A', $this->lancer('B', null));
    }

    public function testLibreParDefaut(): void
    {
        $this->assertFalse((new Parcours())->isSuccessif());
        $this->changer(static fn (Parcours $p) => $p->setSuccessif(false));
        $this->assertSame(48, \strlen($this->lancer('C', null)));
        $catalogue = $this->appel('GET', '/api/portail/catalogue')[1]['expositions'];
        $parcours = array_find($catalogue, fn (array $e): bool => $e['id'] === $this->expo)['parcours'][0];
        $this->assertFalse($parcours['successif']);
        $this->assertSame([[], [], [], []], array_column($parcours['etapes'], 'apres'));
    }

    /** L'ordre a changé, ou le réglage : un jeu déjà commencé reste ouvert. */
    public function testJeuDejaCommenceResteOuvert(): void
    {
        [$lea] = $this->invite();
        $this->changer(static fn (Parcours $p) => $p->setSuccessif(false));
        $this->jouer('C', $lea, 'essai.started');
        $this->changer(static fn (Parcours $p) => $p->setSuccessif(true));
        $this->assertSame(48, \strlen($this->lancer('C', $lea)));
        $this->assertSame('Jeu A', $this->lancer('B', $lea));
    }

    private function lancement(string $nom, ?string $visiteur = null): LaunchToken
    {
        $etape = $this->em()->find(ParcoursInteractif::class, $this->etapes[$nom]);

        return static::getContainer()->get(LaunchService::class)->createToken($etape->getInteractif(), $etape, null === $visiteur ? null : $this->em()->find(Visiteur::class, Uuid::fromString($visiteur)));
    }

    /** Les autres portes : retour d'une connexion, lien d'un autre joueur, partie d'un autre joueur. */
    public function testAucunDetour(): void
    {
        [$lea] = $this->invite();
        [$tom, $tomId] = $this->invite();
        $lien = $this->lancement('B')->getToken();

        [$statut, $corps] = $this->appel('POST', "/api/portail/interactifs/$this->jeu/lancer", ['lancement' => $lien], $lea);
        $this->assertSame([409, 'VERROUILLE', 'Jeu A'], [$statut, $corps['code'], $corps['avant']['titre'] ?? null]);
        [$statut, $corps] = $this->appel('POST', "/api/launch/$lien/visiteur", [], $lea);
        $this->assertSame([409, 'VERROUILLE'], [$statut, $corps['code']]);

        $session = ['interactif' => $this->jeu, 'etape' => $this->etapes['B'], 'source' => ['lancement' => $this->lancement('B')->getId()->toRfc4122()]];
        $refus = fn (): array => static::getContainer()->get(EtapePartie::class)->refus($session, null, $this->jeu, $tomId);
        $this->assertSame('ETAPE_INACCESSIBLE', $refus()['code']);
        $this->assertStringContainsString('Finis d\'abord « Jeu A »', $refus()['error']);
        $this->assertArrayNotHasKey('lancement', $refus());

        $this->jouer('A', $lea);
        $this->jouer('A', $tom);
        $this->assertSame('AUTRE_ETAPE', $refus()['code']);
        $this->assertSame(200, $this->appel('POST', "/api/launch/$lien/visiteur", [], $lea)[0]);
        $this->assertSame(201, $this->appel('POST', "/api/portail/interactifs/$this->jeu/lancer", ['lancement' => $lien], $lea)[0]);
    }

    /** Partie en cours quand l'organisateur change le réglage : ce lancement reste celui du joueur. */
    public function testLancementDejaAuJoueur(): void
    {
        [$lea, $leaId] = $this->invite();
        $lien = $this->lancement('B', $leaId)->getToken();
        $this->assertSame(200, $this->appel('POST', "/api/launch/$lien/visiteur", [], $lea)[0]);
    }

    public function testEcranDuMuseeRegleSurCeJeu(): void
    {
        $poste = (new Poste())->setNom("Écran $this->s")->setExposition($this->em()->find(Exposition::class, $this->expo))
            ->setDestination(Poste::ETAPE)->setEtape($this->em()->find(ParcoursInteractif::class, $this->etapes['B']));
        $this->em()->persist($poste);
        $this->em()->flush();
        $this->client->request('POST', '/poste/enregistrer/'.static::getContainer()->get(Postes::class)->donnerLien($poste));
        $this->assertSame(48, \strlen($this->lancer('B', null)));
        $this->assertSame('Jeu A', $this->lancer('C', null), 'les autres jeux gardent leur ordre');
        $this->client->followRedirects();
        $page = $this->client->request('GET', '/poste');
        $this->assertStringNotContainsString('hidden', $page->filter('[data-portail--presentation-target="action"]')->outerHtml());
    }

    public function testPortail(): void
    {
        $page = $this->client->request('GET', "/expositions/$this->expo");
        $this->client->followRedirect();
        $page = $this->client->getCrawler();
        $textes = $page->filter('[data-portail--exposition-target="etat"]')->each(static fn ($n): string => trim($n->text()));
        $this->assertSame(['', 'Bientôt disponible', 'Après « Jeu A »', 'Après « Jeu A »'], $textes);

        $page = $this->client->request('GET', (string) $page->filter('.portail-scene-lien')->eq(2)->attr('href'));
        $this->assertResponseIsSuccessful(); // un QR code du milieu montre le jeu
        $this->assertSame('Finis d\'abord « Jeu A » : ce jeu s\'ouvrira ensuite.', $page->filter('[data-portail--presentation-target="detail"]')->text());
        $this->assertNotNull($page->filter('[data-portail--presentation-target="action"]')->attr('hidden'));
    }

    public function testReglageDansLAdmin(): void
    {
        $this->login($this->client);
        $page = $this->client->request('GET', "/admin/parcours/$this->parcours/edit");
        $formulaire = $page->filter('form[name="app_parcours"]')->form();
        $this->assertSame('1', $formulaire['app_parcours[successif]']->getValue());
        $formulaire['app_parcours[successif]']->select('0');
        $this->client->submit($formulaire);
        $this->client->request('GET', "/admin/parcours/$this->parcours");
        $this->assertSelectorTextContains('#ouverture', 'Libre');
        $this->em()->clear();
        $this->assertFalse($this->em()->find(Parcours::class, $this->parcours)->isSuccessif());
    }
}
