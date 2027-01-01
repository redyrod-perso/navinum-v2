<?php

namespace App\Tests\Functional;

use App\Entity\Decouverte;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Visiteur;
use App\Gamification\Decouvertes;
use App\Service\ConfigSchema;
use App\Tests\Traits\JoueursTrait;
use Doctrine\DBAL\DriverManager;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;

/**
 * #587 : une découverte déclarée par l'interactif (`x-navinum.decouvertes`) rapporte ses points une fois par partie et par
 * élément ; sans partie, une fois par lancement. Un résultat (`scoreSession`) sans partie ne rapporte rien.
 */
class DecouvertesTest extends WebTestCase
{
    use JoueursTrait;

    private const DECLARATION = ['lieu.vu' => ['champ' => 'lieu', 'parmi' => '/lieux/*/id']];

    private KernelBrowser $client;
    private string $s;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->s = bin2hex(random_bytes(3));
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    private static function schema(array $decouvertes = self::DECLARATION, bool $avecEpreuve = false): array
    {
        $element = ['type' => 'object', 'properties' => ['id' => ['type' => 'string'], 'code' => ['type' => 'string', 'x-navinum' => ['secret' => true]]]];
        $schema = ['type' => 'object', 'x-navinum' => ['decouvertes' => $decouvertes], 'properties' => [
            'lieux' => ['type' => 'array', 'items' => $element, 'default' => [['id' => 'atelier'], ['id' => 'grenier']]],
        ]];
        if ($avecEpreuve) {
            $schema['properties']['coffres'] = ['type' => 'array', 'default' => [['id' => 'a']], 'items' => ['type' => 'object', 'properties' => [
                'id' => ['type' => 'string'],
                'solution' => ['type' => 'string', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite']]],
            ]]];
        }

        return $schema;
    }

    private function interactif(array $schema, array $regles = []): Interactif
    {
        $interactif = (new Interactif())->setLibelle('Découvertes '.$this->s.bin2hex(random_bytes(2)))
            ->setVariable(json_encode($schema))
            ->setGamification($regles + ['xp' => [['evenement' => 'lieu.vu', 'points' => '10']], 'medailles' => [], 'attribuables' => [], 'scoreSession' => []]);
        $this->em()->persist($interactif);

        return $interactif;
    }

    /** Lancement rattaché au joueur (invité créé au besoin). */
    private function lancer(Interactif $interactif, string $joueur = 'Léa'): string
    {
        $token = new LaunchToken($this->em()->contains($interactif) ? $interactif : $this->em()->find(Interactif::class, $interactif->getId()));
        $this->em()->persist($token);
        $this->em()->flush();
        $this->client->jsonRequest('POST', "/api/launch/{$token->getToken()}/visiteur", [], $this->enTetesJoueur($this->client, $joueur));
        $this->assertResponseIsSuccessful();

        return $token->getToken();
    }

    private function post(string $url, array $data, string $joueur = 'Léa'): array
    {
        $this->client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true);
    }

    /** @return array{0: int, 1: ?string} points gagnés et sort de la découverte */
    private function voir(string $launch, array $payload, string $joueur = 'Léa'): array
    {
        $r = $this->post("/api/launch/$launch/events", ['type' => 'lieu.vu', 'payload' => $payload], $joueur);
        $this->assertResponseStatusCodeSame(202);

        return [array_sum(array_column($r['gamification']['xp'], 'points')), $r['decouverte'] ?? null];
    }

    /** @param array<string, string> $lancements joueur → lancement ; le premier est l'hôte */
    private function jouer(string $groupe, array $lancements, array $depart = []): void
    {
        foreach ($lancements as $joueur => $launch) {
            $action = array_key_first($lancements) === $joueur ? '/api/session/create' : '/api/session/'.rawurlencode($groupe).'/join';
            $this->post($action, ['sessionId' => $groupe, 'playerName' => $joueur, 'launchToken' => $launch], $joueur);
            $this->assertResponseIsSuccessful();
        }
        $hote = array_key_first($lancements);
        $this->post('/api/session/'.rawurlencode($groupe).'/start', $depart + ['playerName' => $hote, 'launchToken' => $lancements[$hote]], $hote);
        $this->assertResponseIsSuccessful();
    }

    public function testSansPartieUneFoisParLancement(): void
    {
        $interactif = $this->interactif(self::schema());
        $launch = $this->lancer($interactif);

        $this->assertSame([10, 'nouvelle'], $this->voir($launch, ['lieu' => 'atelier']));
        $this->assertSame([0, 'deja'], $this->voir($launch, ['lieu' => 'atelier']));
        $this->assertSame([10, 'nouvelle'], $this->voir($launch, ['lieu' => 'grenier']), 'un autre élément compte');
        $this->assertSame([10, 'nouvelle'], $this->voir($this->lancer($interactif), ['lieu' => 'atelier']), 'nouveau lancement');
    }

    public function testIdentifiantAbsentDeLaConfigurationNeRapporteRien(): void
    {
        $launch = $this->lancer($this->interactif(self::schema()));

        foreach ([['lieu' => 'cave'], [], ['lieu' => ['atelier']], ['lieu' => str_repeat('a', 300)]] as $payload) {
            $this->assertSame([0, 'inconnue'], $this->voir($launch, $payload));
        }
        $this->assertSame([10, 'nouvelle'], $this->voir($launch, ['lieu' => 'atelier']));
    }

    public function testUneFoisParPartieEtParJoueur(): void
    {
        $interactif = $this->interactif(self::schema());
        $lancements = ['Léa' => $this->lancer($interactif), 'Tom' => $this->lancer($interactif, 'Tom')];
        $groupe = 'Equipe '.$this->s;
        $this->jouer($groupe, $lancements);
        $vu = ['lieu' => 'atelier', 'groupe' => $groupe];

        $this->assertSame([10, 'nouvelle'], $this->voir($lancements['Léa'], $vu));
        $this->assertSame([0, 'deja'], $this->voir($lancements['Léa'], $vu));
        $this->assertSame([10, 'nouvelle'], $this->voir($lancements['Tom'], $vu, 'Tom'), 'chaque joueur a ses découvertes');
        $this->assertSame([0, 'deja'], $this->voir($this->lancer($interactif), $vu), 'page rouverte (autre lancement), même partie');

        // Rejouer dans le même groupe : nouvelle partie, les découvertes rapportent à nouveau
        $em = $this->em();
        $cle = \App\Partie\Parties::cle(\App\Partie\Parties::id($groupe, $interactif->getId()->toRfc4122()));
        $em->getConnection()->executeStatement("UPDATE partie SET donnees = jsonb_set(donnees::jsonb, '{status}', '\"finished\"') WHERE cle = ?", [$cle]);
        $this->jouer($groupe, $lancements);
        $this->assertSame([10, 'nouvelle'], $this->voir($lancements['Léa'], $vu));
        $this->assertSame([0, 'deja'], $this->voir($lancements['Léa'], $vu));
    }

    /** Groupe inconnu, ou partie où le joueur n'est pas : le lancement fait la limite, quel que soit le nom envoyé. */
    public function testGroupeOuLeJoueurNEstPasCompteParLancement(): void
    {
        $interactif = $this->interactif(self::schema());
        $launch = $this->lancer($interactif);
        $groupe = 'Autres '.$this->s;
        $this->jouer($groupe, ['Tom' => $this->lancer($interactif, 'Tom')]);

        $this->assertSame([10, 'nouvelle'], $this->voir($launch, ['lieu' => 'atelier', 'groupe' => $groupe]));
        $this->assertSame([0, 'deja'], $this->voir($launch, ['lieu' => 'atelier', 'groupe' => 'Inexistant '.$this->s]));
        $this->assertSame([0, 'deja'], $this->voir($launch, ['lieu' => 'atelier']));
    }

    /** Deux envois au même instant : la contrainte de la base n'en laisse passer qu'un, le second attend le premier. */
    public function testDeuxEnvoisSimultanesUnSeulCompte(): void
    {
        $interactif = $this->interactif(self::schema());
        $launch = $this->lancer($interactif);
        $token = $this->em()->getRepository(LaunchToken::class)->findOneBy(['token' => $launch]);
        $visiteur = $token->getVisiteur()->getId()->toRfc4122();

        // Autre connexion : elle a enregistré la découverte, sans avoir encore validé sa transaction
        $autre = DriverManager::getConnection($this->em()->getConnection()->getParams());
        $inserer = 'INSERT INTO decouverte (visiteur_id, portee, evenement, element, creee_le) VALUES (?, ?, ?, ?, now())';
        $ligne = [$visiteur, 'lancement:'.$token->getId()->toRfc4122(), 'lieu.vu', 'atelier'];
        $autre->beginTransaction();
        $autre->executeStatement($inserer, $ligne);

        $connexion = $this->em()->getConnection();
        $connexion->executeStatement("SET lock_timeout = '300ms'");
        $gains = 0;
        $compter = fn () => static::getContainer()->get(Decouvertes::class)->compter($token, 'lieu.vu', self::DECLARATION['lieu.vu'], ['lieu' => 'atelier'], $visiteur,
            function (bool $compte) use (&$gains): array { $gains += (int) $compte; return []; });
        try {
            $compter();
            $this->fail('le second envoi doit attendre la fin du premier');
        } catch (\Doctrine\DBAL\Exception\DriverException) {
            $this->assertSame(0, $gains, 'rien n\'est rapporté pendant l\'attente');
        }
        $autre->commit();
        $autre->close();
        $connexion->executeStatement('SET lock_timeout = 0');

        $this->assertSame(['decouverte' => 'deja'], $compter());
        $this->assertSame(0, $gains);

        // La clé de la table elle-même refuse le doublon
        $this->expectException(\Doctrine\DBAL\Exception\UniqueConstraintViolationException::class);
        $connexion->executeStatement($inserer, $ligne);
    }

    /** Un échec pendant l'enregistrement n'use pas la découverte : le nouvel essai compte. */
    public function testEchecPuisNouvelEssai(): void
    {
        $launch = $this->lancer($this->interactif(self::schema()));
        $token = $this->em()->getRepository(LaunchToken::class)->findOneBy(['token' => $launch]);
        $visiteur = $token->getVisiteur()->getId()->toRfc4122();
        $decouvertes = static::getContainer()->get(Decouvertes::class);
        try {
            $decouvertes->compter($token, 'lieu.vu', self::DECLARATION['lieu.vu'], ['lieu' => 'atelier'], $visiteur, static fn () => throw new \RuntimeException('coupure'));
            $this->fail();
        } catch (\RuntimeException) {
        }

        $this->assertSame([10, 'nouvelle'], $this->voir($launch, ['lieu' => 'atelier']));
    }

    /** #770 : `premier`, l'élément ne compte que pour le premier joueur de la partie, et seulement à plusieurs. */
    public function testPremierDeLaPartieSeulement(): void
    {
        $interactif = $this->interactif(self::schema(['lieu.vu' => self::DECLARATION['lieu.vu'] + ['premier' => true]]));
        $lancements = ['Léa' => $this->lancer($interactif), 'Tom' => $this->lancer($interactif, 'Tom'), 'Zoé' => $this->lancer($interactif, 'Zoé')];
        $groupe = 'Premier '.$this->s;
        $vu = ['lieu' => 'atelier', 'groupe' => $groupe];
        $this->assertSame([0, 'seul'], $this->voir($lancements['Léa'], ['lieu' => 'atelier']), 'hors partie');
        $this->jouer($groupe, array_slice($lancements, 0, 2, true));

        $this->assertSame([10, 'nouvelle'], $this->voir($lancements['Tom'], $vu, 'Tom'));
        $this->assertSame([0, 'deja'], $this->voir($lancements['Tom'], $vu, 'Tom'), 'envoi répété');
        $this->assertSame([0, 'deja'], $this->voir($lancements['Léa'], $vu), 'déjà trouvé par Tom');
        $this->assertSame([10, 'nouvelle'], $this->voir($lancements['Léa'], ['lieu' => 'grenier'] + $vu), 'un autre élément');
        $this->assertSame([0, 'inconnue'], $this->voir($lancements['Léa'], ['lieu' => 'cave'] + $vu));
        $this->assertSame([0, 'seul'], $this->voir($lancements['Zoé'], $vu, 'Zoé'), 'elle n\'est pas dans cette partie');

        $seule = 'Seule '.$this->s;
        $this->jouer($seule, ['Zoé' => $lancements['Zoé']]);
        $this->assertSame([0, 'seul'], $this->voir($lancements['Zoé'], ['lieu' => 'atelier', 'groupe' => $seule], 'Zoé'), 'partie d\'un seul joueur');
    }

    /** Deux joueurs au même instant : le second attend la fin de l'enregistrement du premier, puis ne gagne rien. */
    public function testPremierDeuxJoueursAuMemeInstant(): void
    {
        $declaration = self::DECLARATION['lieu.vu'] + ['premier' => true];
        $interactif = $this->interactif(self::schema(['lieu.vu' => $declaration]));
        $lancements = ['Léa' => $this->lancer($interactif), 'Tom' => $this->lancer($interactif, 'Tom')];
        $groupe = 'Ensemble '.$this->s;
        $this->jouer($groupe, $lancements);
        $token = fn (string $joueur): LaunchToken => $this->em()->getRepository(LaunchToken::class)->findOneBy(['token' => $lancements[$joueur]]);
        [$lea, $tom] = [$token('Léa'), $token('Tom')];
        $service = static fn (\Doctrine\DBAL\Connection $c): Decouvertes => new Decouvertes($c, static::getContainer()->get(\App\Partie\Parties::class), static::getContainer()->get('clock'));
        $compter = static fn (\Doctrine\DBAL\Connection $c, LaunchToken $t, callable $traiter): array => $service($c)
            ->compter($t, 'lieu.vu', $declaration, ['lieu' => 'atelier', 'groupe' => $groupe], $t->getVisiteur()->getId()->toRfc4122(), $traiter);

        $connexion = $this->em()->getConnection();
        $autre = DriverManager::getConnection($connexion->getParams());
        $gains = 0;
        $traiterLea = static function (bool $compte) use (&$gains): array { $gains += (int) $compte; return []; };
        $r = $compter($autre, $tom, function (bool $compte) use ($connexion, $compter, $lea, $traiterLea): array {
            $this->assertTrue($compte);
            // Tom n'a pas fini d'enregistrer : l'envoi de Léa attend
            $connexion->executeStatement("SET lock_timeout = '300ms'");
            try {
                $compter($connexion, $lea, $traiterLea);
                $this->fail('le second envoi doit attendre la fin du premier');
            } catch (\Doctrine\DBAL\Exception\DriverException) {
            } finally {
                $connexion->executeStatement('SET lock_timeout = 0');
            }

            return [];
        });
        $autre->close();

        $this->assertSame(['decouverte' => 'nouvelle'], $r);
        $this->assertSame(['decouverte' => 'deja'], $compter($connexion, $lea, $traiterLea));
        $this->assertSame(0, $gains);
    }

    /** #854 : `parJour`, une fois par jour (heure de Paris), par joueur et par élément, même en relançant le jeu ou dans une partie. */
    public function testUneFoisParJour(): void
    {
        $this->client->disableReboot();
        $horloge = new MockClock('2027-07-01 21:50:00 UTC'); // 23 h 50 à Paris
        static::getContainer()->set('clock', $horloge);
        $schema = self::schema(['lieu.vu' => self::DECLARATION['lieu.vu'] + ['parJour' => true]]);
        $interactif = $this->interactif($schema);
        $atelier = ['lieu' => 'atelier'];
        $launch = $this->lancer($interactif);

        $this->assertSame([10, 'nouvelle'], $this->voir($launch, $atelier));
        $this->assertSame([0, 'deja'], $this->voir($launch, $atelier), 'même page');
        $this->assertSame([0, 'deja'], $this->voir($relance = $this->lancer($interactif), $atelier), 'jeu relancé');
        $groupe = 'Jour '.$this->s;
        $this->jouer($groupe, ['Léa' => $relance]);
        $this->assertSame([0, 'deja'], $this->voir($relance, $atelier + ['groupe' => $groupe]), 'une partie n\'y change rien');
        $this->assertSame([10, 'nouvelle'], $this->voir($relance, ['lieu' => 'grenier']), 'un autre élément compte');
        $this->assertSame([10, 'nouvelle'], $this->voir($this->lancer($interactif, 'Tom'), $atelier, 'Tom'), 'un autre joueur aussi');
        $this->assertSame([10, 'nouvelle'], $this->voir($this->lancer($this->interactif($schema)), $atelier), 'un autre interactif aussi');

        $horloge->modify('+5 minutes'); // 23 h 55
        $this->assertSame([0, 'deja'], $this->voir($launch, $atelier));
        $horloge->modify('+10 minutes'); // 0 h 05 à Paris, encore la veille en UTC
        $this->assertSame([10, 'nouvelle'], $this->voir($launch, $atelier), 'jour suivant, à l\'heure de Paris');
        $this->assertSame([0, 'deja'], $this->voir($this->lancer($interactif), $atelier));
    }

    /** #854 : deux onglets, donc deux lancements, envoient au même instant : le second attend le premier, puis ne gagne rien. */
    public function testUneFoisParJourDeuxLancementsAuMemeInstant(): void
    {
        $declaration = self::DECLARATION['lieu.vu'] + ['parJour' => true];
        $interactif = $this->interactif(self::schema(['lieu.vu' => $declaration]));
        $jetons = [$this->lancer($interactif), $this->lancer($interactif)];
        [$un, $deux] = array_map(fn (string $j): LaunchToken => $this->em()->getRepository(LaunchToken::class)->findOneBy(['token' => $j]), $jetons);
        $connexion = $this->em()->getConnection();
        $autre = DriverManager::getConnection($connexion->getParams());
        $horloge = new MockClock('2027-07-01 10:00:00 UTC');
        $compter = static fn (\Doctrine\DBAL\Connection $c, LaunchToken $t, callable $traiter): array => (new Decouvertes($c, static::getContainer()->get(\App\Partie\Parties::class), $horloge))
            ->compter($t, 'lieu.vu', $declaration, ['lieu' => 'atelier'], $t->getVisiteur()->getId()->toRfc4122(), $traiter);
        $gains = 0;
        $second = static function (bool $compte) use (&$gains): array { $gains += (int) $compte; return []; };

        $r = $compter($autre, $un, function (bool $compte) use ($connexion, $compter, $deux, $second): array {
            $this->assertTrue($compte);
            $connexion->executeStatement("SET lock_timeout = '300ms'");
            try {
                $compter($connexion, $deux, $second);
                $this->fail('le second envoi doit attendre la fin du premier');
            } catch (\Doctrine\DBAL\Exception\DriverException) {
            } finally {
                $connexion->executeStatement('SET lock_timeout = 0');
            }

            return [];
        });
        $autre->close();

        $this->assertSame(['decouverte' => 'nouvelle'], $r);
        $this->assertSame(['decouverte' => 'deja'], $compter($connexion, $deux, $second));
        $this->assertSame(0, $gains);
    }

    public function testEvenementNonDeclareInchange(): void
    {
        $launch = $this->lancer($this->interactif(self::schema([])));

        $this->assertSame([10, null], $this->voir($launch, ['lieu' => 'atelier']));
        $this->assertSame([10, null], $this->voir($launch, ['lieu' => 'atelier']), 'sans déclaration, comme avant');
    }

    #[DataProvider('declarationsRefusees')]
    public function testDeclarationRefusee(mixed $declaration, string $attendu): void
    {
        $schema = self::schema();
        $schema['x-navinum']['decouvertes'] = $declaration;

        $this->assertStringContainsString($attendu, implode("\n", ConfigSchema::erreursDuSchema($schema)));
        $this->assertNull(Decouvertes::declaration($schema, 'lieu.vu'));
    }

    public static function declarationsRefusees(): iterable
    {
        yield 'pas un objet' => ['lieu.vu', 'un objet est attendu'];
        yield 'liste' => [['lieu.vu'], 'un objet est attendu'];
        yield 'joker' => [['lieu.*' => ['champ' => 'lieu', 'parmi' => '/lieux/*/id']], 'sans joker'];
        yield 'champ absent' => [['lieu.vu' => ['parmi' => '/lieux/*/id']], 'lieu.vu.champ'];
        yield 'chemin inconnu' => [['lieu.vu' => ['champ' => 'lieu', 'parmi' => '/salles/*/id']], 'lieu.vu.parmi'];
        yield 'premier' => [['lieu.vu' => ['champ' => 'lieu', 'parmi' => '/lieux/*/id', 'premier' => 'oui']], 'lieu.vu.premier'];
        yield 'par jour' => [['lieu.vu' => ['champ' => 'lieu', 'parmi' => '/lieux/*/id', 'parJour' => 1]], 'lieu.vu.parJour'];
        yield 'premier et par jour' => [['lieu.vu' => ['champ' => 'lieu', 'parmi' => '/lieux/*/id', 'premier' => true, 'parJour' => true]], 'ne vont pas ensemble'];
        yield 'champ secret' => [['lieu.vu' => ['champ' => 'lieu', 'parmi' => '/lieux/*/code']], 'hors des champs secrets'];
    }

    public function testDeclarationAcceptee(): void
    {
        $this->assertSame([], ConfigSchema::erreursDuSchema(self::schema()));
    }

    /** Résultat (`scoreSession`) sans partie où joue le joueur : gardé au journal, même une règle fixe ne rapporte rien. */
    public function testResultatSansPartieNeRapporteRien(): void
    {
        $interactif = $this->interactif(self::schema(), ['xp' => [['evenement' => 'jeu.fini', 'points' => '20']], 'scoreSession' => ['jeu.fini']]);
        $launch = $this->lancer($interactif);
        $finir = fn (array $payload) => $this->post("/api/launch/$launch/events", ['type' => 'jeu.fini', 'payload' => $payload])['gamification'];

        foreach ([[], ['groupe' => 'Inexistant '.$this->s]] as $payload) {
            $this->assertSame(['xp' => [], 'medailles' => [], 'totalXp' => 0], $finir($payload));
        }

        $groupe = 'Vraie '.$this->s;
        $this->post('/api/session/create', ['sessionId' => $groupe, 'playerName' => 'Léa', 'launchToken' => $launch]);
        $this->assertSame([], $finir(['groupe' => $groupe])['xp'], 'partie pas encore commencée');
        $this->post('/api/session/'.rawurlencode($groupe).'/start', ['playerName' => 'Léa', 'launchToken' => $launch]);
        $this->assertSame(20, $finir(['groupe' => $groupe])['totalXp']);
        $this->assertSame(20, $finir(['groupe' => $groupe])['totalXp'], 'même résultat envoyé de nouveau : compté une fois');
        $this->client->request('GET', '/api/session/'.rawurlencode($groupe).'?interactif='.$interactif->getId()->toRfc4122(), server: $this->enTetesJoueur($this->client, 'Léa'));
        $this->assertStringNotContainsString('recus', (string) $this->client->getResponse()->getContent(), 'suivi interne au serveur');
    }

    /** Jeu qui déclare des éléments à trouver : une partie sans épreuve (entraînement) démarre, sans points de score. */
    public function testPartieSansEpreuveDUnJeuAEpreuve(): void
    {
        $regles = ['xp' => [['evenement' => 'jeu.fini', 'points' => 'score * 10']], 'scoreSession' => ['jeu.fini']];
        foreach ([[true, 0], [false, 10]] as [$avecEpreuve, $attendu]) {
            $launch = $this->lancer($this->interactif(self::schema(avecEpreuve: $avecEpreuve), $regles));
            $groupe = 'Entraînement '.$this->s.(int) $avecEpreuve;
            $this->jouer($groupe, ['Léa' => $launch]);
            $this->post('/api/session/'.rawurlencode($groupe).'/score', ['playerName' => 'Léa', 'score' => 1, 'launchToken' => $launch]);
            $this->assertResponseIsSuccessful();
            $gains = $this->post("/api/launch/$launch/events", ['type' => 'jeu.fini', 'payload' => ['groupe' => $groupe]])['gamification'];
            $this->assertSame($attendu, array_sum(array_column($gains['xp'], 'points')));
        }
    }

    public function testNettoyage(): void
    {
        $launch = $this->lancer($this->interactif(self::schema()));
        $visiteur = $this->em()->getRepository(LaunchToken::class)->findOneBy(['token' => $launch])->getVisiteur()->getId();
        $this->voir($launch, ['lieu' => 'atelier']);
        $this->voir($launch, ['lieu' => 'grenier']);
        $this->em()->getConnection()->executeStatement("UPDATE decouverte SET creee_le = creee_le - interval '40 days' WHERE visiteur_id = ? AND element = 'atelier'", [$visiteur->toRfc4122()]);

        $this->assertGreaterThanOrEqual(1, static::getContainer()->get(Decouvertes::class)->nettoyer());
        $restantes = $this->em()->getRepository(Decouverte::class)->findBy(['visiteur' => $this->em()->getReference(Visiteur::class, $visiteur)]);
        $this->assertSame(['grenier'], array_map(static fn (Decouverte $d): string => $d->getElement(), $restantes));
    }
}
