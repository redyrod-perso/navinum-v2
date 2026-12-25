<?php

namespace App\Tests\Functional;

use App\Entity\Rfid;
use App\Entity\RfidGroupe;
use App\Entity\Visiteur;
use App\Schedule;
use App\Service\Badges;
use App\Service\DonneesPersonnelles;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\Exception\AbortMigration;
use Doctrine\ORM\EntityManagerInterface;
use DoctrineMigrations\Version20261224220000;
use PHPUnit\Framework\Attributes\TestWith;
use Psr\Log\NullLogger;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Console\Messenger\RunCommandMessage;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\RateLimiter\Storage\InMemoryStorage;
use Symfony\Component\Scheduler\Generator\MessageContext;
use Symfony\Component\Uid\Uuid;

/** Badges des visiteurs (#5) : activation depuis un compte, prêt à l'accueil, remise à zéro, RGPD. */
final class BadgeTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const URL = '/api/visiteur/moi/badge';

    private KernelBrowser $client;
    private EntityManagerInterface $em;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->em = static::getContainer()->get(EntityManagerInterface::class);
    }

    private function json(string $methode, string $url, array $donnees = [], ?string $jeton = null): array
    {
        $this->client->jsonRequest($methode, $url, $donnees, $jeton ? ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton] : []);
        $r = $this->client->getResponse();

        return ['status' => $r->getStatusCode(), 'body' => json_decode((string) $r->getContent(), true), 'texte' => (string) $r->getContent()];
    }

    /** @return array{jeton: string, visiteur: Visiteur} */
    private function compte(): array
    {
        $r = $this->json('POST', '/api/visiteur/inscription', ['email' => 'badge.'.bin2hex(random_bytes(5)).'@exemple.test', 'motDePasse' => 'secret-123', 'pseudo' => 'Léa', 'conditionsAcceptees' => true])['body'];

        return ['jeton' => $r['token'], 'visiteur' => $this->visiteur($r['visiteur']['id'])];
    }

    private function visiteur(string $id): Visiteur
    {
        return $this->em->find(Visiteur::class, Uuid::fromString($id));
    }

    private function invite(): Visiteur
    {
        return $this->visiteur($this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Invité badge'])['body']['visiteur']['id']);
    }

    /** Numéro neuf (hexadécimal, 14 caractères : la base de test garde les badges d'un lancement à l'autre). */
    private static function numero(): string
    {
        return strtoupper(bin2hex(random_bytes(7)));
    }

    private function badges(): Badges
    {
        return static::getContainer()->get(Badges::class);
    }

    private function badge(string $numero): ?Rfid
    {
        $this->em->clear();

        return $this->em->getRepository(Rfid::class)->findOneBy(['empreinte' => $this->badges()->empreinte($numero)]);
    }

    /** Badge enregistré par l'admin, libre. */
    private function badgeDuMusee(string $type = Rfid::TYPE_VISITEUR, bool $actif = true, bool $reinitialisable = true, ?RfidGroupe $groupe = null): string
    {
        $numero = self::numero();
        $this->em->persist((new Rfid())->setEmpreinte($this->badges()->empreinte($numero))->setType($type)->setIsActive($actif)->setIsResettable($reinitialisable)->setGroupe($groupe));
        $this->em->flush();

        return $numero;
    }

    public function testActiverLireRetirer(): void
    {
        ['jeton' => $jeton, 'visiteur' => $visiteur] = $this->compte();
        $this->assertSame(['badge' => null], $this->json('GET', self::URL, [], $jeton)['body']);

        $numero = $this->badgeDuMusee();
        $r = $this->json('POST', self::URL, ['numero' => strtolower(implode(':', str_split($numero, 2)))], $jeton);
        $this->assertSame(200, $r['status'], $r['texte']);
        $this->assertNotNull($r['body']['badge']['depuis']);
        $this->assertMatchesRegularExpression('/^nvb1\.[0-9a-f]{32}$/', $r['body']['identifiant']);
        $this->assertStringNotContainsStringIgnoringCase($numero, $r['texte']);

        // En base : ni le numéro ni l'identifiant en clair
        $ligne = implode('|', array_map(strval(...), $this->em->getConnection()->fetchAssociative('SELECT * FROM rfid WHERE visiteur_id = ?', [$visiteur->getId()->toRfc4122()])));
        $this->assertStringNotContainsStringIgnoringCase($numero, $ligne);
        $this->assertStringNotContainsString($r['body']['identifiant'], $ligne);
        $this->assertStringContainsString(hash('sha256', $r['body']['identifiant']), $ligne);

        // Le même badge, passé de nouveau : rien ne change, sans confirmation
        $encore = $this->json('POST', self::URL, ['numero' => $numero], $jeton);
        $this->assertSame([200, null, $r['body']['badge']], [$encore['status'], $encore['body']['identifiant'], $encore['body']['badge']]);
        $this->assertSame(['badge' => $r['body']['badge']], $this->json('GET', self::URL, [], $jeton)['body']);

        $this->assertSame(204, $this->json('DELETE', self::URL, [], $jeton)['status']);
        $this->assertSame(['badge' => null], $this->json('GET', self::URL, [], $jeton)['body']);
        $this->assertSame(204, $this->json('DELETE', self::URL, [], $jeton)['status'], 'sans badge : rien à faire');
        $badge = $this->badge($numero);
        $this->assertSame([null, null, null, true], [$badge->getVisiteur(), $badge->getIdentifiantHash(), $badge->getAttribueAt(), $badge->isActive()], 'badge libre, à prêter');
    }

    public function testRemplacerSeulementAvecConfirmation(): void
    {
        ['jeton' => $jeton, 'visiteur' => $visiteur] = $this->compte();
        [$ancien, $nouveau] = [$this->badgeDuMusee(), $this->badgeDuMusee()];
        $this->json('POST', self::URL, ['numero' => $ancien], $jeton);

        foreach ([[], ['remplacer' => false], ['remplacer' => 'true']] as $options) {
            $r = $this->json('POST', self::URL, ['numero' => $nouveau] + $options, $jeton);
            $this->assertSame([409, 'BADGE_DEJA_ENREGISTRE'], [$r['status'], $r['body']['code']]);
        }
        $this->assertNull($this->badge($nouveau)->getVisiteur(), 'rien ne change sans confirmation');
        $this->assertEquals($visiteur->getId(), $this->badge($ancien)->getVisiteur()->getId());

        $this->assertSame(200, $this->json('POST', self::URL, ['numero' => $nouveau, 'remplacer' => true], $jeton)['status']);
        $this->assertNull($this->badge($ancien)->getVisiteur());
        $this->assertEquals($visiteur->getId(), $this->badge($nouveau)->getVisiteur()->getId());
    }

    public function testRefus(): void
    {
        ['jeton' => $jeton] = $this->compte();
        ['jeton' => $autre] = $this->compte();
        $pris = $this->badgeDuMusee();
        $this->json('POST', self::URL, ['numero' => $pris], $autre);
        $this->json('POST', self::URL, ['numero' => $this->badgeDuMusee()], $jeton);

        $cas = [
            // Même avec un badge déjà enregistré : pas de remplacement proposé pour un badge pris
            'BADGE_DEJA_UTILISE' => $pris,
            'BADGE_DESACTIVE' => $this->badgeDuMusee(actif: false),
            'BADGE_RESERVE' => $this->badgeDuMusee(Rfid::TYPE_ANIMATEUR),
        ];
        foreach ($cas as $code => $numero) {
            $r = $this->json('POST', self::URL, ['numero' => $numero, 'remplacer' => true], $jeton);
            $this->assertSame([409, $code], [$r['status'], $r['body']['code']]);
        }
        // Pas un badge du musée : refusé, et surtout pas enregistré
        $r = $this->json('POST', self::URL, ['numero' => $inconnu = self::numero(), 'remplacer' => true], $jeton);
        $this->assertSame([404, 'BADGE_INCONNU'], [$r['status'], $r['body']['code']]);
        $this->assertNull($this->badge($inconnu));
        foreach ([[], ['numero' => 12], ['numero' => 'A1B2'], ['numero' => 'pas un badge']] as $corps) {
            $r = $this->json('POST', self::URL, $corps, $jeton);
            $this->assertSame([400, 'VALIDATION'], [$r['status'], $r['body']['code']]);
        }
        $this->assertNotNull($this->json('GET', self::URL, [], $jeton)['body']['badge'], 'badge gardé après les refus');
    }

    public function testReserveAuxComptes(): void
    {
        $jeton = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Sans compte'])['body']['token'];
        foreach (['GET', 'POST', 'DELETE'] as $methode) {
            $this->assertSame([401, 'NON_IDENTIFIE'], [($r = $this->json($methode, self::URL, ['numero' => self::numero()]))['status'], $r['body']['code']]);
            $this->assertSame([403, 'NON_AUTORISE'], [($r = $this->json($methode, self::URL, ['numero' => self::numero()], $jeton))['status'], $r['body']['code']]);
        }
    }

    public function testNombreDEssaisLimite(): void
    {
        ['jeton' => $jeton] = $this->compte();
        for ($i = 0; $i < 10; ++$i) {
            $this->assertSame(400, $this->json('POST', self::URL, ['numero' => 'non'], $jeton)['status']);
        }
        $r = $this->json('POST', self::URL, ['numero' => self::numero()], $jeton);
        $this->assertSame([429, 'TROP_DE_TENTATIVES'], [$r['status'], $r['body']['code']]);
    }

    /** Badges non reconnus, tous comptes confondus : créer des comptes en série ne donne pas d'essais en plus. */
    public function testNombreDEssaisLimitePourTous(): void
    {
        $limite = new RateLimiterFactory(['id' => 'essai', 'policy' => 'sliding_window', 'limit' => 3, 'interval' => '1 hour'], new InMemoryStorage());
        static::getContainer()->set('limiter.badge_activation_echecs', $limite);
        $bon = $this->badgeDuMusee();
        foreach ([$this->compte()['jeton'], $this->compte()['jeton'], $this->compte()['jeton']] as $jeton) {
            $this->assertSame(404, $this->json('POST', self::URL, ['numero' => self::numero()], $jeton)['status']);
        }
        $r = $this->json('POST', self::URL, ['numero' => $bon], $this->compte()['jeton']);
        $this->assertSame([429, 'TROP_DE_TENTATIVES'], [$r['status'], $r['body']['code']], 'même avec un bon badge');
    }

    /** Un badge peut être prêté à un invité, qui le garde s'il crée un compte. */
    public function testBadgeDUnInvite(): void
    {
        $r = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Invité badge'])['body'];
        $this->badges()->attribuer($this->visiteur($r['visiteur']['id']), $this->badgeDuMusee(), accueil: true);

        $compte = $this->json('POST', '/api/visiteur/inscription', ['email' => 'invite.'.bin2hex(random_bytes(5)).'@exemple.test', 'motDePasse' => 'secret-123', 'conditionsAcceptees' => true], $r['token'])['body'];
        $this->assertSame($r['visiteur']['id'], $compte['visiteur']['id']);
        $this->assertNotNull($this->json('GET', self::URL, [], $compte['token'])['body']['badge']);
    }

    public function testDesactiverRetireLeBadge(): void
    {
        $visiteur = $this->invite();
        $numero = $this->badgeDuMusee();
        $this->badges()->attribuer($visiteur, $numero, accueil: true);
        $this->badge($numero)->setIsActive(false);
        $this->em->flush();
        $this->assertNull($this->badge($numero)->getVisiteur());
    }

    /** Joueur supprimé depuis l'admin : la base détache le badge, sans date de prêt restée dans la liste. */
    public function testJoueurSupprimeDansLAdmin(): void
    {
        $visiteur = $this->invite();
        $id = $visiteur->getId()->toRfc4122();
        $numero = $this->badgeDuMusee();
        $this->badges()->attribuer($visiteur, $numero, accueil: true);
        $this->assertNotNull($this->badge($numero)->getAttribueAt());

        $this->em->getConnection()->executeStatement('DELETE FROM visiteur_appareil WHERE visiteur_id = ?', [$id]);
        $this->em->getConnection()->executeStatement('DELETE FROM visiteur WHERE id = ?', [$id]);
        $badge = $this->badge($numero);
        $this->assertSame([null, null], [$badge->getVisiteur(), $badge->getAttribueAt()]);
        $this->assertNotNull($this->badges()->attribuer($this->invite(), $numero, accueil: true)['identifiant'], 'le badge se prête de nouveau');
    }

    public function testRemiseAZeroDeLaNuit(): void
    {
        $paris = new \DateTimeZone('Europe/Paris');
        $jour = '2027-03-10';
        // Tâche rattrapée à 10 h (serveur éteint la nuit) : les badges prêtés ce matin restent
        static::getContainer()->set('clock', new MockClock(new \DateTimeImmutable("$jour 10:00", $paris)));
        $preter = function (string $numero, string $quand) use ($paris): string {
            $this->badges()->attribuer($this->invite(), $numero, accueil: true);
            $this->em->getConnection()->executeStatement('UPDATE rfid SET attribue_at = ? WHERE empreinte = ?',
                [(new \DateTimeImmutable($quand, $paris))->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s'), $this->badges()->empreinte($numero)]);

            return $numero;
        };
        $rendu = $preter($this->badgeDuMusee(), '2027-03-09 15:00');
        $soiree = $preter($this->badgeDuMusee(), "$jour 03:59");
        $aujourdhui = $preter($this->badgeDuMusee(), "$jour 09:30");
        $animateur = $preter($this->badgeDuMusee(Rfid::TYPE_ANIMATEUR), '2027-03-09 15:00');
        $admin = $preter($this->badgeDuMusee(Rfid::TYPE_ADMIN), '2027-03-09 15:00');
        $garde = $preter($this->badgeDuMusee(reinitialisable: false), '2027-03-09 15:00');

        $this->em->clear();
        $commande = new CommandTester((new Application(static::$kernel))->find('app:badges:remettre-a-zero'));
        $this->assertSame(0, $commande->execute([]));

        foreach (['veille' => $rendu, 'dans la nuit' => $soiree] as $cas => $numero) {
            $badge = $this->badge($numero);
            $this->assertSame([null, null, null], [$badge->getVisiteur(), $badge->getIdentifiantHash(), $badge->getAttribueAt()], $cas);
        }
        foreach (['ce matin' => $aujourdhui, 'animateur' => $animateur, 'admin' => $admin, 'à garder' => $garde] as $cas => $numero) {
            $this->assertNotNull($this->badge($numero)->getVisiteur(), $cas);
        }
    }

    public function testRemiseAZeroPlanifieeChaqueNuit(): void
    {
        $taches = [];
        foreach (static::getContainer()->get(Schedule::class)->getSchedule()->getRecurringMessages() as $r) {
            $messages = iterator_to_array($r->getProvider()->getMessages(new MessageContext('default', $r->getId(), $r->getTrigger(), new \DateTimeImmutable())), false);
            if (($messages[0] ?? null) instanceof RunCommandMessage && str_starts_with($messages[0]->input, 'app:badges:remettre-a-zero')) {
                $taches[] = $r;
            }
        }
        $this->assertCount(1, $taches);
        $midi = new \DateTimeImmutable('tomorrow 12:00', $paris = new \DateTimeZone('Europe/Paris'));
        $this->assertSame($midi->modify('+1 day')->format('Y-m-d').' 04:00', $taches[0]->getTrigger()->getNextRunDate($midi)?->setTimezone($paris)->format('Y-m-d H:i'));
    }

    public function testRgpd(): void
    {
        ['jeton' => $jeton, 'visiteur' => $visiteur] = $this->compte();
        $this->assertNull($this->json('GET', '/api/visiteur/moi/export', [], $jeton)['body']['badge']);
        $numero = $this->badgeDuMusee();
        $depuis = $this->json('POST', self::URL, ['numero' => $numero], $jeton)['body']['badge']['depuis'];
        $this->assertSame(['depuis' => $depuis], $this->json('GET', '/api/visiteur/moi/export', [], $jeton)['body']['badge']);

        $this->assertSame(204, $this->json('DELETE', '/api/visiteur/moi', ['confirmation' => 'SUPPRIMER'], $jeton)['status']);
        $this->assertNull($this->badge($numero)->getVisiteur(), 'suppression du compte');

        // Purge d'un invité inactif, même avec un badge jamais remis à zéro
        $invite = $this->invite();
        $garde = $this->badgeDuMusee(reinitialisable: false);
        $this->badges()->attribuer($invite, $garde, accueil: true);
        $this->em->createQuery('UPDATE '.Visiteur::class.' v SET v.createdAt = :d WHERE v.id = :id')->setParameter('d', new \DateTimeImmutable('-2 years'), 'datetime_immutable')->setParameter('id', $invite->getId(), 'uuid')->execute();
        $this->em->getConnection()->executeStatement("UPDATE visiteur_appareil SET last_seen_at = '2020-01-01' WHERE visiteur_id = ?", [$invite->getId()->toRfc4122()]);
        static::getContainer()->get(DonneesPersonnelles::class)->purger();
        $this->assertNull($this->badge($garde)->getVisiteur(), 'purge');
    }

    /** En production, la clé d'exemple du dépôt public ne protège rien : des badges à convertir arrêtent la migration. */
    #[TestWith(['prod', null, true])]
    #[TestWith(['prod', 'une-cle-propre-au-serveur-de-32-caracteres', false])]
    #[TestWith(['test', null, false])]
    public function testMigrationRefuseLaCleDExempleEnProduction(string $environnement, ?string $cle, bool $refus): void
    {
        require_once \dirname(__DIR__, 2).'/migrations/Version20261224220000.php';
        $base = $this->em->getConnection();
        $avant = $_SERVER;
        $base->beginTransaction();
        try {
            $descente = new Version20261224220000($base, new NullLogger());
            $descente->down(new Schema());
            foreach ($descente->getSql() as $requete) {
                $base->executeStatement($requete->getStatement());
            }
            $base->executeStatement("INSERT INTO rfid (id, valeur1, is_active, is_resettable, is_tosync, created_at, updated_at) VALUES (gen_random_uuid(), 'A1B2C3', true, true, true, now(), now())");
            $_SERVER['APP_ENV'] = $environnement;
            $_SERVER['BADGE_CLE'] = $cle ?? $avant['BADGE_CLE'];
            $montee = new Version20261224220000($base, new NullLogger());
            if ($refus) {
                $this->expectException(AbortMigration::class);
                $this->expectExceptionMessage('BADGE_CLE');
            }
            $montee->up(new Schema());
            $this->assertNotEmpty($montee->getSql());
        } finally {
            $_SERVER = $avant;
            $base->rollBack();
        }
    }

    public function testFicheDuVisiteurDansLAdmin(): void
    {
        $visiteur = $this->invite();
        $id = $visiteur->getId()->toRfc4122();
        $this->login($this->client);
        $personnel = $this->badgeDuMusee(Rfid::TYPE_ANIMATEUR);

        $associer = function (string $numero) use ($id): string {
            $page = $this->client->request('GET', "/admin/visiteurs/$id/edit");
            $this->client->submit($page->filter('form[action$="/badge"]')->form(), ['numero' => $numero]);
            $this->assertResponseRedirects("/admin/visiteurs/$id/edit");

            return $this->client->followRedirect()->filter('body')->text();
        };
        $this->assertStringContainsString('illisible', $associer('xx'));
        $this->assertStringContainsString('Badge remis à', $associer($personnel));
        $this->assertNotNull($this->badge($personnel)->getVisiteur(), 'l\'accueil peut remettre un badge du personnel');

        // La fiche montre un badge : le formulaire remplace
        $nouveau = self::numero();
        $page = $associer($nouveau);
        $this->assertStringContainsString('Badge remis à', $page);
        $this->assertStringNotContainsString($nouveau, $page, 'numéro jamais affiché');
        $this->assertNull($this->badge($personnel)->getVisiteur());

        // Badge d'un autre visiteur : refusé
        $pris = $this->badgeDuMusee();
        $this->badges()->attribuer($this->invite(), $pris, accueil: true);
        $this->assertStringContainsString('prêté à un autre visiteur', $associer($pris));

        $page = $this->client->request('GET', "/admin/visiteurs/$id/edit");
        $this->client->submit($page->filter('form[action$="/badge/retirer"]')->form());
        $this->assertNull($this->badge($nouveau)->getVisiteur());
    }

    public function testBadgesDansLAdmin(): void
    {
        $this->login($this->client);
        $numero = self::numero();
        $page = $this->client->request('GET', '/admin/rfid/new');
        $this->client->submit($page->filter('form[name="rfid"]')->form(), ['rfid[numero]' => strtolower($numero), 'rfid[libelle]' => 'Badge 12', 'rfid[type]' => 'admin']);
        $this->assertResponseRedirects('/admin/rfid');
        $badge = $this->badge($numero);
        $id = $badge->getId()->toRfc4122();

        // Enregistrer la fiche sans rien changer garde le type et le numéro (le type revenait à « visiteur »)
        $page = $this->client->request('GET', "/admin/rfid/$id/edit");
        $this->assertStringNotContainsStringIgnoringCase($numero, (string) $this->client->getResponse()->getContent());
        $this->client->submit($page->filter('form[name="rfid"]')->form());
        $this->assertResponseRedirects('/admin/rfid');
        $this->assertSame('admin', $this->badge($numero)?->getType());

        // Même badge, écrit autrement : déjà enregistré
        $page = $this->client->request('GET', '/admin/rfid/new');
        $this->client->submit($page->filter('form[name="rfid"]')->form(), ['rfid[numero]' => implode(' ', str_split($numero, 2))]);
        $this->assertResponseStatusCodeSame(422);
        $this->assertSelectorTextContains('body', 'Ce badge est déjà enregistré.');
        $this->assertSame('', (string) $this->client->getCrawler()->filter('#rfid_numero')->attr('value'), 'numéro jamais réaffiché, même refusé');
        $this->assertStringNotContainsStringIgnoringCase(implode(' ', str_split($numero, 2)), (string) $this->client->getResponse()->getContent());

        // Retrouver un badge en le passant sur le lecteur
        $page = $this->client->request('GET', '/admin/rfid');
        $this->client->submit($page->filter('form[action$="/retrouver"]')->form(), ['numero' => $numero]);
        $this->assertResponseRedirects("/admin/rfid/$id/edit");
        $this->client->submit($page->filter('form[action$="/retrouver"]')->form(), ['numero' => self::numero()]);
        $this->assertStringContainsString('pas enregistré', $this->client->followRedirect()->filter('body')->text());
    }

    public function testRemiseAZeroDansLAdmin(): void
    {
        $this->login($this->client);
        $groupe = (new RfidGroupe())->setNom('Classe '.bin2hex(random_bytes(4)));
        $this->em->persist($groupe);
        $prets = [];
        foreach (['un' => [], 'deux' => [], 'garde' => ['reinitialisable' => false], 'animateur' => ['type' => Rfid::TYPE_ANIMATEUR]] as $nom => $options) {
            $prets[$nom] = $this->badgeDuMusee(...$options, groupe: $groupe);
        }
        $horsGroupe = $this->badgeDuMusee();
        foreach ([...$prets, $horsGroupe] as $numero) {
            $this->badges()->attribuer($this->invite(), $numero, accueil: true);
        }
        $idGroupe = $groupe->getId()->toRfc4122();

        // Liste filtrée sur le groupe, avec les joueurs ; un seul badge remis à zéro
        $page = $this->client->request('GET', '/admin/rfid?groupe='.$idGroupe);
        $this->assertResponseIsSuccessful();
        $this->assertCount(4, $page->filter('tbody tr'));
        $this->assertSelectorTextContains('tbody', 'Invité badge');
        $this->assertCount(2, $page->filter('form[action$="/remettre-a-zero"]'), 'bouton absent pour le personnel et les badges à garder');
        $un = $this->badge($prets['un'])->getId()->toRfc4122();
        $this->client->submit($page->filter("form[action=\"/admin/rfid/$un/remettre-a-zero\"]")->form());
        $this->assertNull($this->badge($prets['un'])->getVisiteur());
        $this->assertNotNull($this->badge($prets['deux'])->getVisiteur());

        // Tout le groupe : jamais le personnel ni les badges à garder, rien hors du groupe
        $page = $this->client->request('GET', '/admin/groupes-badges?q='.$groupe->getNom());
        $this->assertSame('4', trim($page->filter('tbody a[href="/admin/rfid?groupe='.$idGroupe.'"]')->text()));
        $this->client->submit($page->filter('form[action$="/remettre-a-zero"]')->form());
        $this->assertStringContainsString('1 badge(s) remis à zéro', $this->client->followRedirect()->filter('body')->text());
        $this->assertNull($this->badge($prets['deux'])->getVisiteur());
        foreach ([$prets['garde'], $prets['animateur'], $horsGroupe] as $numero) {
            $this->assertNotNull($this->badge($numero)->getVisiteur());
        }

        // Supprimer le groupe garde ses badges
        $page = $this->client->request('GET', '/admin/groupes-badges?q='.$groupe->getNom());
        $this->client->submit($page->filter('form[action$="/delete"]')->form());
        $this->assertNull($this->em->find(RfidGroupe::class, Uuid::fromString($idGroupe)));
        $this->assertNull($this->badge($prets['garde'])->getGroupe());
    }
}
