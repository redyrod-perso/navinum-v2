<?php

namespace App\Tests\Functional;

use App\Partie\CanalPartie;
use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Entity\RendezVous;
use App\Partie\Abandons;
use App\Partie\AttenteRendezVous;
use App\Partie\Parties;
use App\Partie\RendezVousProgrammes;
use App\Partie\Retour;
use App\Portail\EnCeMoment;
use App\Portail\RendezVousAVenir;
use App\Repository\RendezVousRepository;
use App\Schedule;
use App\Service\LaunchService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Console\Messenger\RunCommandMessage;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Scheduler\Generator\MessageContext;

/**
 * #501 (#401 4/7) : rendez-vous programmés. À l'heure d'ouverture, la tâche planifiée ouvre une partie sans hôte, listée
 * parmi les parties ouvertes ; le premier arrivé en devient l'hôte ; sans joueur 15 min après l'heure, elle est close.
 * Générique : aucun jeu.
 */
final class RendezVousTest extends WebTestCase
{
    private KernelBrowser $client;
    /** @var list<Update> */
    private array $publiees = [];
    /** @var array<string, list<string>> noms abonnés par canal de partie */
    private array $abonnes = [];
    private string $jeu;
    private string $etape;
    private string $expo;
    private string $rendezVous;
    /** Heure du rendez-vous : dans cinq minutes. */
    private \DateTimeImmutable $heure;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), function (Update $update): string {
            $this->publiees[] = $update;

            return 'id-'.\count($this->publiees);
        }));
        static::getContainer()->set('http_client', new MockHttpClient(function (string $methode, string $url): MockResponse {
            $topic = rawurldecode(substr($url, \strlen('http://hub.test/.well-known/mercure/subscriptions/')));

            return new MockResponse((string) json_encode(['subscriptions' => array_map(static fn (string $n) => ['active' => true, 'payload' => ['joueur' => $n]], $this->abonnes[$topic] ?? [])]));
        }));
        static::getContainer()->get('cache.app')->delete(EnCeMoment::CACHE);
        static::getContainer()->get('cache.app')->delete(EnCeMoment::CACHE_PARTIES);

        $s = bin2hex(random_bytes(4));
        $em = $this->em();
        // Rendez-vous actifs laissés par d'autres tests : suivre() les compterait, selon l'heure où la suite passe
        $em->getConnection()->executeStatement('UPDATE rendez_vous SET actif = false');
        $jeu = (new Interactif())->setLibelle("Jeu $s")->setUrlFichierInteractif("https://jeu.test/$s")
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => [], 'x-navinum' => ['joueurs' => ['min' => 1, 'max' => 4]]]));
        $expo = (new Exposition())->setLibelle("Expo $s");
        $parcours = (new Parcours())->setLibelle("Parcours $s")->addExposition($expo);
        $etape = $parcours->addInteractif($jeu);
        $this->heure = new \DateTimeImmutable(date('Y-m-d H:i', time() + 300));
        $rendezVous = (new RendezVous())->setTitre("Défi $s")->setEtape($etape)->setPlaces(2)
            ->setHeure($this->heure->setTimezone(new \DateTimeZone(Schedule::FUSEAU)));
        array_map($em->persist(...), [$jeu, $expo, $parcours, $rendezVous]);
        $em->flush();
        [$this->jeu, $this->etape, $this->expo, $this->rendezVous] = array_map(static fn (object $e): string => $e->getId()->toRfc4122(), [$jeu, $etape, $expo, $rendezVous]);
    }

    protected function tearDown(): void
    {
        try {
            $connexion = $this->em()->getConnection();
            $connexion->executeStatement('DELETE FROM rendez_vous WHERE id = ?', [$this->rendezVous]);
            $connexion->executeStatement('DELETE FROM partie WHERE CAST(donnees AS TEXT) LIKE ?', ['%'.$this->jeu.'%']);
        } finally {
            parent::tearDown();
        }
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    /** Passage de la tâche planifiée, `$apres` secondes après l'heure du rendez-vous. */
    private function passer(int $apres = -300): int
    {
        $this->em()->clear();

        return static::getContainer()->get(RendezVousProgrammes::class)->suivre($this->heure->modify("$apres seconds"));
    }

    private function abandons(int $apres): void
    {
        static::getContainer()->get(Abandons::class)->suivre($this->heure->getTimestamp() + $apres);
    }

    private function modifier(callable $modifier): void
    {
        $this->em()->clear();
        $modifier($this->em()->find(RendezVous::class, $this->rendezVous));
        $this->em()->flush();
    }

    /** Parties du jeu en base. @return list<array<string, mixed>> */
    private function parties(): array
    {
        $parties = static::getContainer()->get(Parties::class);

        return array_values(array_filter(array_map($parties->get(...), $parties->aSuivre()), fn (?array $s): bool => null !== $s && ($s['interactif'] ?? null) === $this->jeu));
    }

    private function appel(string $methode, string $url, ?string $jeton = null, ?array $corps = null): array
    {
        $this->client->request($methode, $url, server: array_filter(['HTTP_AUTHORIZATION' => $jeton ? 'Bearer '.$jeton : null, 'CONTENT_TYPE' => 'application/json']), content: null === $corps ? '' : (string) json_encode($corps));

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode((string) $this->client->getResponse()->getContent(), true), 'brut' => (string) $this->client->getResponse()->getContent()];
    }

    private function compte(string $pseudo, bool $montrer = true): string
    {
        $r = $this->appel('POST', '/api/visiteur/inscription', null, ['email' => 'rdv-'.bin2hex(random_bytes(5)).'@exemple.test', 'motDePasse' => 'secret-123', 'pseudo' => $pseudo, 'conditionsAcceptees' => true]);
        $this->assertSame(201, $r['status'], $r['brut']);
        $this->assertSame(200, $this->appel('PATCH', '/api/visiteur/moi/profil', $r['body']['token'], ['montrerAuxAutres' => $montrer])['status']);

        return $r['body']['token'];
    }

    private function liste(string $jeton): array
    {
        return $this->appel('GET', '/api/portail/parties-ouvertes?interactif='.$this->jeu, $jeton)['body'];
    }

    private function entrer(string $jeton, string $nom): array
    {
        return $this->appel('POST', '/api/session/ouverte/'.$this->parties()[0]['ouverte']['id'].'/join', $jeton, ['playerName' => $nom]);
    }

    private function action(string $action, string $jeton, array $corps = []): array
    {
        return $this->appel('POST', '/api/session/'.rawurlencode($this->parties()[0]['id'])."/$action?interactif=".$this->jeu, $jeton, $corps);
    }

    /** @return list<string> annonces `partie.ouverte` / `partie.fermee` sur le canal du portail */
    private function annonces(): array
    {
        $types = [];
        foreach ($this->publiees as $update) {
            $type = json_decode($update->getData(), true)['type'] ?? '';
            if ([EnCeMoment::TOPIC] === $update->getTopics() && str_starts_with($type, 'partie.')) {
                $types[] = $type;
            }
        }

        return $types;
    }

    public function testPartieOuverteALHeureSansHoteUneSeuleFois(): void
    {
        $lea = $this->compte('Léa');
        $this->assertSame(0, $this->passer(-601), 'plus de dix minutes avant : rien');
        $this->assertSame([], $this->parties());

        $this->passer(-600);
        $parties = $this->parties();
        $this->assertCount(1, $parties);
        $this->assertSame(['lobby', null, [], 2, $this->etape, $this->expo], [$parties[0]['status'], $parties[0]['leader'], $parties[0]['players'], $parties[0]['maxPlayers'], $parties[0]['etape'], $parties[0]['exposition']]);
        $this->assertSame(['partie.ouverte'], $this->annonces());
        $this->passer(-570);
        $this->passer(600);
        $this->assertCount(1, $this->parties(), 'une seule partie par rendez-vous');

        // Dans la liste : son titre et son heure, sans hôte, avec le lien de l'étape
        $vue = $this->liste($lea);
        $this->assertSame(1, $vue['total']);
        $partie = $vue['parties'][0];
        $this->assertSame([null, 0, 2], [$partie['hote'], $partie['joueurs'], $partie['max']]);
        $this->assertSame($this->heure->getTimestamp(), (new \DateTimeImmutable($partie['rendezVous']['heure']))->getTimestamp());
        $this->assertStringStartsWith('Défi ', $partie['rendezVous']['titre']);
        $this->assertStringEndsWith('?nvouverte='.$partie['id'], $partie['lien']);
        $this->assertStringNotContainsString($parties[0]['code'], (string) json_encode($vue), 'jamais le code');
        $this->assertSame(1, $this->appel('GET', '/api/portail/presence')['body']['partiesParEtape'][$this->etape] ?? null, 'comptée pour tous');
    }

    public function testReservationUniqueMemeSiDeuxTachesPassentEnsemble(): void
    {
        $depot = static::getContainer()->get(RendezVousRepository::class);
        $rendezVous = $depot->find($this->rendezVous);
        $this->assertTrue($depot->reserver($rendezVous, $this->heure));
        $this->assertFalse($depot->reserver($rendezVous, $this->heure->setTimezone(new \DateTimeZone('Asia/Tokyo'))), 'même instant, autre fuseau');
        $this->assertTrue($depot->reserver($rendezVous, $this->heure->modify('+1 day')), 'le lendemain');
    }

    public function testLePremierArriveDevientLHote(): void
    {
        [$lea, $tom, $zoe] = [$this->compte('Léa'), $this->compte('Tom'), $this->compte('Zoé')];
        $this->passer();
        $this->assertSame([403, 'PROFIL_CACHE'], [($r = $this->entrer($this->compte('Caché', false), 'Caché'))['status'], $r['body']['code']], 'seulement un compte qui se montre');

        $entree = $this->entrer($lea, 'Léa');
        $this->assertSame(200, $entree['status'], $entree['brut']);
        $session = $entree['body']['session'];
        $this->assertSame(['Léa', true], [$session['leader'], $session['players'][0]['isLeader']]);
        $this->assertArrayNotHasKey('ouverte', $session['players'][0], 'l\'hôte n\'est pas marqué « arrivé par les parties ouvertes »');
        $this->assertSame(['titre', 'heure'], array_keys($session['rendezVous']));
        $this->assertSame('Léa', $this->liste($tom)['parties'][0]['hote']['pseudo']);

        $second = $this->entrer($tom, 'Tom')['body']['session'];
        $this->assertSame(['Léa', false, true], [$second['leader'], $second['players'][1]['isLeader'], $second['players'][1]['ouverte']]);
        $this->assertSame(0, $this->liste($zoe)['total'], 'deux places : pleine');
        $this->assertSame([403, 'NON_LEADER'], [($r = $this->action('start', $tom))['status'], $r['body']['code']]);
        $this->assertSame(200, $this->action('start', $lea)['status']);

        // Partie lancée, puis quittée : le rendez-vous a eu lieu, il ne recommence pas
        $this->action('leave', $lea);
        $this->action('leave', $tom);
        $this->assertSame(0, $this->passer(0));
        $this->assertSame([], $this->parties());
    }

    /** L'étape de la partie est celle du rendez-vous : un joueur venu d'elle entre, un joueur venu d'ailleurs y est mené. */
    public function testLeJoueurJoueDansLEtapeDuRendezVous(): void
    {
        [$lea, $tom] = [$this->compte('Léa'), $this->compte('Tom')];
        $this->passer();
        $ouverte = $this->parties()[0]['ouverte']['id'];
        $em = $this->em();
        $etape = $em->find(\App\Entity\ParcoursInteractif::class, $this->etape);
        $lancements = static::getContainer()->get(LaunchService::class);
        $ici = $lancements->createToken($etape->getInteractif(), $etape)->getToken();
        $ailleurs = $lancements->createToken($etape->getInteractif())->getToken();

        $refus = $this->appel('POST', "/api/session/ouverte/$ouverte/join", $tom, ['playerName' => 'Tom', 'launchToken' => $ailleurs]);
        $this->assertSame([409, 'AUTRE_ETAPE'], [$refus['status'], $refus['body']['code']]);
        $this->assertSame([], $this->parties()[0]['players'], 'refusé : la partie attend toujours');
        $entree = $this->appel('POST', "/api/session/ouverte/$ouverte/join", $lea, ['playerName' => 'Léa', 'launchToken' => $ici]);
        $this->assertSame([200, 'Léa'], [$entree['status'], $entree['body']['session']['leader'] ?? null], $entree['brut']);
    }

    public function testSansJoueurQuinzeMinutesApresLHeureElleEstClose(): void
    {
        $this->passer();
        $this->abandons(AttenteRendezVous::DELAI - 1);
        $this->assertCount(1, $this->parties(), 'elle attend encore');
        $this->abandons(AttenteRendezVous::DELAI);
        $this->assertSame([], $this->parties());
        $this->assertSame(['partie.ouverte', 'partie.fermee'], $this->annonces());
        $this->assertSame(0, $this->passer(AttenteRendezVous::DELAI), 'pas rouverte');
    }

    public function testLesJoueursPartisElleAttendDeNouveau(): void
    {
        [$lea, $tom] = [$this->compte('Léa'), $this->compte('Tom')];
        $this->passer();
        $ouverte = $this->parties()[0]['ouverte']['id'];
        $this->entrer($lea, 'Léa');
        $this->assertSame(200, $this->action('reglages', $lea, ['options' => ['theme' => 'x']])['status']);

        // Départ volontaire
        $depart = $this->action('leave', $lea);
        $this->assertSame([200, null], [$depart['status'], $depart['body']['session']]);
        $partie = $this->parties()[0];
        $this->assertSame([null, [], null, $ouverte], [$partie['leader'], $partie['players'], $partie['options'], $partie['ouverte']['id']]);
        $this->assertSame(1, $this->liste($tom)['total']);

        // Par le code qu'un joueur avait donné : il entre dans la même partie, toujours ouverte, et en devient l'hôte
        $parCode = $this->appel('POST', '/api/session/code/'.$partie['code'].'/join', $tom, ['playerName' => 'Tom']);
        $this->assertSame([200, 'Tom', $ouverte], [$parCode['status'], $parCode['body']['session']['leader'], $parCode['body']['session']['ouverte']['id'] ?? null], $parCode['brut']);

        // Téléphone éteint sans prévenir : la tâche des abandons la remet en attente au lieu de la clore
        $this->abandons(-200);
        $this->abandons(-200 + Retour::DELAI_DEFAUT + 1);
        $this->assertSame([[], null], [$this->parties()[0]['players'] ?? null, $this->parties()[0]['leader'] ?? null]);
        $this->assertArrayNotHasKey('personneDepuis', $this->parties()[0]);
        $this->assertSame(1, $this->liste($lea)['total']);
    }

    public function testJoueurPresentApresLAttenteGardeLaPartie(): void
    {
        $lea = $this->compte('Léa');
        $this->passer();
        $this->entrer($lea, 'Léa');
        $partie = $this->parties()[0];
        $this->abonnes[CanalPartie::sessionTopic(Parties::id($partie['id'], $partie['interactif']))] = ['Léa'];
        $this->abandons(AttenteRendezVous::DELAI + 600);
        $this->assertCount(1, $this->parties());
    }

    public function testRendezVousModifieDesactiveOuSupprimeRetireLaPartieQuiAttend(): void
    {
        $this->passer();
        $avant = $this->parties()[0]['code'];
        $this->modifier(static fn (RendezVous $r) => $r->setActif(false));
        $this->passer();
        $this->assertSame([], $this->parties());
        $this->assertSame(['partie.ouverte', 'partie.fermee'], $this->annonces());

        // Réactivé : une autre partie, pour la même heure
        $this->modifier(static fn (RendezVous $r) => $r->setActif(true));
        $this->assertSame(1, $this->passer());
        $this->assertNotSame($avant, $this->parties()[0]['code']);

        // Heure repoussée d'une heure : retirée, pas encore l'heure
        $plusTard = $this->heure->modify('+1 hour')->setTimezone(new \DateTimeZone(Schedule::FUSEAU));
        $this->modifier(static fn (RendezVous $r) => $r->setHeure($plusTard));
        $this->assertSame(0, $this->passer());
        $this->assertSame([], $this->parties());
        $this->assertSame(1, $this->passer(3000));

        // Supprimé
        $this->em()->getConnection()->executeStatement('DELETE FROM rendez_vous WHERE id = ?', [$this->rendezVous]);
        $this->passer(3000);
        $this->assertSame([], $this->parties());
    }

    public function testPartieOuUnJoueurEstEntreJamaisRetiree(): void
    {
        $lea = $this->compte('Léa');
        $this->passer();
        $this->entrer($lea, 'Léa');
        $this->modifier(static fn (RendezVous $r) => $r->setActif(false));
        $this->passer();
        $this->assertCount(1, $this->parties());
    }

    public function testExpositionFinieOuJeuNonLancable(): void
    {
        $this->em()->find(Exposition::class, $this->expo)->setEndAt(new \DateTimeImmutable('-2 days'));
        $this->em()->flush();
        $this->assertSame(0, $this->passer(), 'aucune exposition en cours');
        $this->em()->find(Exposition::class, $this->expo)->setEndAt(null);
        $this->em()->find(Interactif::class, $this->jeu)->setUrlFichierInteractif(null);
        $this->em()->flush();
        $this->assertSame(0, $this->passer(), 'jeu sans adresse');
        $this->assertSame([], $this->parties());
    }

    /** Rendez-vous à venir annoncés par une page du portail, celui de ce test seulement. */
    private function annoncesDeLaPage(string $adresse, string $controleur): array
    {
        $crawler = $this->client->request('GET', $adresse);
        $this->assertResponseIsSuccessful();
        $element = $crawler->filter("[data-controller~=\"$controleur\"]");
        $liste = json_decode((string) $element->attr("data-$controleur-rendez-vous-value"), true, flags: \JSON_THROW_ON_ERROR);
        $this->assertCount($crawler->filter('button.portail-greffe')->count(), $crawler->filter(".portail-greffe--annonce[hidden][data-$controleur-target=\"annonceRendezVous\"]"), 'une place par scène');

        return array_values(array_filter($liste, fn (array $r): bool => $r['etape'] === $this->etape));
    }

    public function testProchainsRendezVousAnnoncesParLePortail(): void
    {
        $em = $this->em();
        $s = bin2hex(random_bytes(4));
        $autre = (new Exposition())->setLibelle("Autre $s");
        $chemin = (new Parcours())->setLibelle("Chemin $s")->addExposition($autre);
        $chemin->addInteractif($em->find(Interactif::class, $this->jeu)); // sans jeu, pas de page (#775)
        array_map($em->persist(...), [$autre, $chemin]);
        $em->flush();
        $page = '/expositions/'.$em->find(Exposition::class, $this->expo)->getSlug();
        $slugAutre = $autre->getSlug();

        $this->modifier(static fn (RendezVous $r) => $r->setTitre('<b>Tous</b> "ensemble"')->setOuverture(20));
        $attendu = fn (\DateTimeImmutable $heure): array => [
            'etape' => $this->etape, 'exposition' => $this->expo, 'titre' => '<b>Tous</b> "ensemble"', 'heure' => $heure->format(\DATE_ATOM),
            'ouverture' => $heure->modify('-20 minutes')->format(\DATE_ATOM), 'compteARebours' => true,
        ];
        $heure = $this->heure->setTimezone(new \DateTimeZone(Schedule::FUSEAU));
        $this->assertSame([$attendu($heure), $attendu($heure->modify('+1 day'))], $this->annoncesDeLaPage('/', 'portail--accueil'), 'le prochain et le suivant, dans l\'ordre');
        $this->assertCount(2, $this->annoncesDeLaPage($page, 'portail--exposition'));
        $this->assertSame([], $this->annoncesDeLaPage("/expositions/$slugAutre", 'portail--exposition'), 'pas sur la page d\'une autre exposition');

        // Une fois : une seule date ; sans compte à rebours ; heure passée : plus rien
        $this->modifier(static fn (RendezVous $r) => $r->setRepetition(RendezVous::UNE_FOIS)->setJour($heure)->setCompteARebours(false));
        $this->assertSame([false], array_column($this->annoncesDeLaPage($page, 'portail--exposition'), 'compteARebours'));
        $liste = fn (?\DateTimeImmutable $maintenant = null): array => array_filter(static::getContainer()->get(RendezVousAVenir::class)->liste($maintenant), fn (array $r): bool => $r['etape'] === $this->etape);
        $this->assertCount(1, $liste($heure));
        $this->assertCount(0, $liste($heure->modify('+1 minute')));

        $this->modifier(static fn (RendezVous $r) => $r->setActif(false));
        $this->assertCount(0, $liste(), 'inactif');
        $this->modifier(static fn (RendezVous $r) => $r->setActif(true)->getEtape()->getInteractif()->setVariable('{"type":"object","properties":{}}'));
        $this->assertCount(0, $liste(), 'jeu qui ne se joue plus à plusieurs : aucune partie ne s\'ouvrirait');
        $this->modifier(static fn (RendezVous $r) => $r->getEtape()->getParcours()->getExpositions()->first()->setEndAt(new \DateTime('-2 days')));
        $this->assertCount(0, $liste(), 'exposition finie');
    }

    public function testCommandeEtPlanification(): void
    {
        $commande = new CommandTester((new Application(static::$kernel))->find('app:parties:rendez-vous'));
        $this->assertSame(0, $commande->execute([]));
        $this->assertCount(1, $this->parties(), 'à cinq minutes de l\'heure : ouverte');

        $entrees = [];
        foreach (static::getContainer()->get(Schedule::class)->getSchedule()->getRecurringMessages() as $r) {
            foreach ($r->getProvider()->getMessages(new MessageContext('default', $r->getId(), $r->getTrigger(), new \DateTimeImmutable())) as $message) {
                $entrees[] = $message instanceof RunCommandMessage ? $message->input : '';
            }
        }
        $this->assertContains('app:parties:rendez-vous --no-interaction', $entrees);
    }
}
