<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Tests\Traits\DatabaseTestTrait;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Yaml\Yaml;

/**
 * « La malle à ranger » 3/3 (#348) : verdict par l'épreuve du serveur, carnets et indices. Scénario avec le VRAI
 * schéma du manifeste (`public/interactifs/<id>/navinum.json`) et le VRAI jeu de données (`data/jeux/rangement-voyage`) :
 * les objets de chaque entrepôt tirés par le serveur (lots, bonnes zones mélangées, une zone au plus par entrepôt),
 * chaque caisse jugée par `verifier` comme le fait le jeu (`partie.verifier(zone, { element })`), erreurs comptées par
 * le serveur, objets passés à la fin du temps, fin de partie ; pages du carnet réparties et partagées, indices
 * d'équipe ; rien de secret dans la configuration publique ni dans ce qui sort du serveur avant le verdict.
 */
class PartieMalleARangerTest extends WebTestCase
{
    use DatabaseTestTrait;
    use JoueursTrait;

    private const ID = '61e70d90-0753-4ad6-933e-b3f9317c8944';
    private const MANIFESTE = 'public/interactifs/'.self::ID.'/navinum.json';
    /** Jeu de données, parcours et nom du parcours : un autre thème change les deux derniers (PartieMalleARangerEpicesTest). */
    protected const JEU = 'rangement-voyage';
    protected const PARCOURS = 'entrepots-du-port';
    protected const LIBELLE_PARCOURS = 'Les entrepôts du port';
    /** Champs secrets d'un objet : jamais dans la configuration publique. */
    private const SECRETS = ['zone', 'fiche', 'indices'];

    private KernelBrowser $client;
    private string $s;
    private Interactif $jeu;
    /** @var array<string, mixed> configuration du placement du jeu de données */
    protected array $config;

    /** @var list<Update> */
    private array $publiees = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('clock', new MockClock('2026-12-08 10:00:00 UTC'));
        static::getContainer()->set('mercure.hub.default', new MockHub(
            'http://hub.test/.well-known/mercure',
            new StaticTokenProvider('jwt'),
            function (Update $update): string {
                $this->publiees[] = $update;

                return 'id-'.\count($this->publiees);
            },
        ));
        $this->s = bin2hex(random_bytes(4));
        $this->config = Yaml::parseFile($this->racine().'/data/jeux/'.static::JEU.'/jeu.yaml')['parcours'][static::PARCOURS]['interactifs'][0]['config'];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu = (new Interactif())->setLibelle('Malle '.$this->s)
            ->setVariable((string) json_encode($this->manifeste()['configSchema']))
            ->setConfiguration($this->config);
        $em->persist($this->jeu);
        $em->flush();
    }

    private function racine(): string
    {
        return (string) static::getContainer()->getParameter('kernel.project_dir');
    }

    /** @return array<string, mixed> */
    private function manifeste(): array
    {
        return json_decode((string) file_get_contents($this->racine().'/'.self::MANIFESTE), true, flags: \JSON_THROW_ON_ERROR);
    }

    private function appel(string $methode, string $url, ?string $joueur, ?array $data = null): array
    {
        $url .= (str_contains($url, '?') ? '&' : '?').'interactif='.$this->jeu->getId()->toRfc4122();
        $this->client->jsonRequest($methode, $url, $data ?? [], $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    /** @return array{0: string, 1: array} chemin de la partie et réponse du démarrage (comme le jeu : `demarrer('rangement', { epreuve: '/objets' })`) */
    private function partie(string ...$joueurs): array
    {
        $nom = 'Equipe '.$this->s.'-'.\count($this->publiees);
        $this->appel('POST', '/api/session/create', $joueurs[0], ['playerName' => $joueurs[0], 'sessionId' => $nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $chemin = '/api/session/'.rawurlencode($nom);
        foreach (\array_slice($joueurs, 1) as $j) {
            $this->appel('POST', "$chemin/join", $j, ['playerName' => $j]);
        }
        $depart = $this->appel('POST', "$chemin/start", $joueurs[0], ['playerName' => $joueurs[0], 'variante' => 'rangement', 'epreuve' => '/objets']);
        $this->assertResponseIsSuccessful();

        return [$chemin, $depart];
    }

    private function zone(int $rang): string
    {
        return $this->config['objets'][$rang]['zone'];
    }

    /** Une caisse posée dans la zone `$zone`, jugée par le serveur. */
    private function verdict(string $chemin, string $joueur, int $rang, string $zone): array
    {
        return $this->appel('POST', "$chemin/verifier", $joueur, ['reponse' => $zone, 'element' => $rang]);
    }

    private function joueur(array $reponse, string $nom): array
    {
        return array_values(array_filter($reponse['session']['players'], static fn (array $j): bool => $j['name'] === $nom))[0];
    }

    public function testJeuDeDonneesCoherentEtConfigurationPubliqueSansAucuneBonneZone(): void
    {
        // Contrôles du jeu de données : entrepôts, zones connues, assez d'objets de zones différentes pour chaque entrepôt
        $this->assertCount(\count($this->config['difficultes']), $this->config['caissesParEntrepot']);
        $this->assertSame([3, 4, 5], $this->config['caissesParEntrepot'], '3 facile, 4 moyen, 5 difficile');
        $zones = array_column($this->config['zones'], 'id');
        $this->assertCount(8, $zones);
        $this->assertCount(15, $this->config['objets']);
        $parZone = array_count_values(array_column($this->config['objets'], 'zone'));
        $this->assertSame([], array_diff(array_keys($parZone), $zones), 'chaque objet désigne une zone connue');
        $this->assertGreaterThanOrEqual(max($this->config['caissesParEntrepot']), \count($parZone), 'assez de zones pour le plus grand entrepôt');
        foreach ($this->config['objets'] as $o) {
            $this->assertNotEmpty($o['fiche'], $o['nom']);
            $this->assertLessThanOrEqual(170, mb_strlen($o['fiche']), $o['nom'].' : la fiche se lit pendant le jeu, dans une petite zone');
            $this->assertCount(2, $o['indices'], $o['nom']);
        }
        $this->assertCount(8, $this->config['carnets']);
        $this->assertContains($this->config['theme'], $this->manifeste()['configSchema']['properties']['theme']['enum']);

        // Configuration envoyée au navigateur : les noms, jamais la zone, la fiche ni les indices
        $publique = $this->jeu->configurationPublique($this->config);
        $this->assertCount(15, $publique['objets']);
        foreach ($publique['objets'] as $o) {
            $this->assertSame([], array_intersect(self::SECRETS, array_keys($o)), $o['nom']);
        }
        $this->assertArrayNotHasKey('carnets', $publique);
        $sortie = json_encode($publique, \JSON_UNESCAPED_UNICODE);
        foreach ($this->config['objets'] as $o) {
            $this->assertStringNotContainsString($o['fiche'], $sortie);
        }
        foreach ([...array_merge(...array_column($this->config['objets'], 'indices')), ...$this->config['carnets']] as $secret) {
            $this->assertStringNotContainsString($secret, $sortie);
        }

        // Manifeste public : aucun objet par défaut (un secret n'a jamais de valeur par défaut)
        $schema = $this->manifeste()['configSchema']['properties'];
        $this->assertSame([], $schema['objets']['default']);
        $declaration = $schema['objets']['items']['properties']['zone']['x-navinum'];
        $this->assertTrue($declaration['secret']);
        $this->assertSame(['fiche', 'zone'], $declaration['revele']);
        $this->assertSame(['lots' => '/caissesParEntrepot', 'propositions' => true, 'distinct' => true], $declaration['epreuve']['tirage']);
        $this->assertTrue($declaration['epreuve']['passer']);
    }

    public function testPartieCompleteObjetsTiresVerdictsErreursObjetsPassesPuisFin(): void
    {
        [$chemin, $depart] = $this->partie('Alice', 'Bob');
        $epreuve = $depart['session']['epreuve'];
        $this->assertSame('cooperatif', $epreuve['mode']);
        $this->assertTrue($epreuve['partage']);
        $this->assertNull($epreuve['echeance'], 'pas de durée : le temps est géré par entrepôt, par le jeu');
        $this->assertSame(12, $epreuve['total']);
        $lots = $epreuve['lots'];
        $this->assertSame([3, 4, 5], array_map(static fn (array $l): int => \count($l['elements']), $lots));
        $this->assertCount(12, array_unique(array_merge(...array_column($lots, 'elements'))), 'sans remise');
        foreach ($lots as $lot) {
            $zones = array_map($this->zone(...), $lot['elements']);
            $this->assertSame(\count($zones), \count(array_unique($zones)), 'une zone au plus par entrepôt');
            $attendues = $zones;
            sort($attendues);
            $propositions = $lot['propositions'];
            sort($propositions);
            $this->assertSame($attendues, $propositions, 'étiquettes à poser : les bonnes zones du lot, mélangées');
        }
        // Rien de secret avant le verdict : aucune fiche dans le départ ni dans ce qui a été publié
        $sorti = json_encode($depart, \JSON_UNESCAPED_UNICODE).implode("\n", array_map(static fn (Update $u): string => $u->getData(), $this->publiees));
        foreach ($this->config['objets'] as $o) {
            $this->assertStringNotContainsString($o['fiche'], $sorti, $o['nom']);
        }

        // Entrepôt 1 : une caisse dans une mauvaise zone (erreur comptée par le serveur), puis toutes dans la bonne
        [$a, $b, $c] = $lots[0]['elements'];
        $fausse = $this->verdict($chemin, 'Bob', $a, $this->zone($b));
        $this->assertFalse($fausse['juste']);
        $this->assertNull($fausse['revele'] ?? null, 'rien de révélé sur une erreur');
        $this->assertSame(1, $this->joueur($fausse, 'Bob')['erreurs']);
        $juste = $this->verdict($chemin, 'Alice', $a, $this->zone($a));
        $this->assertTrue($juste['juste']);
        $this->assertEquals(['fiche' => $this->config['objets'][$a]['fiche'], 'zone' => $this->zone($a)], $juste['revele'], 'fiche et zone, sans ordre');
        $this->assertEquals($juste['revele'], $juste['session']['epreuve']['resolus'][(string) $a]['revele'], 'fiche révélée à toute l\'équipe');
        $this->assertTrue($this->verdict($chemin, 'Bob', $a, $this->zone($a))['deja'], 'déjà trouvée par l\'autre appareil');
        $this->verdict($chemin, 'Bob', $b, $this->zone($b));
        $this->verdict($chemin, 'Bob', $c, $this->zone($c));

        // Entrepôt 2 : une caisse rangée, puis le temps est écoulé ; l'arbitre passe les autres (fiches révélées)
        [$d] = $lots[1]['elements'];
        $this->verdict($chemin, 'Alice', $d, $this->zone($d));
        $restants = \array_slice($lots[1]['elements'], 1);
        $passe = $this->appel('POST', "$chemin/passer", 'Alice', ['elements' => $restants]);
        $this->assertResponseIsSuccessful();
        $this->assertSame($restants, $passe['passes']);
        foreach ($restants as $rang) {
            $this->assertSame($this->config['objets'][$rang]['fiche'], $passe['revele'][(string) $rang]['fiche']);
        }
        $this->assertSame('playing', $passe['session']['status']);
        $refus = $this->verdict($chemin, 'Bob', $restants[0], $this->zone($restants[0]));
        $this->assertTrue($refus['deja'], 'une caisse passée est réglée');
        $this->assertSame($this->joueur($passe, 'Bob')['score'], $this->joueur($refus, 'Bob')['score'], 'elle ne rapporte plus rien');
        $this->assertArrayNotHasKey((string) $restants[0], $refus['session']['epreuve']['resolus'], 'ni trouvée');

        // Objet non tiré : hors de la partie
        $horsPartie = array_values(array_diff(array_keys($this->config['objets']), array_merge(...array_column($lots, 'elements'))));
        $this->assertCount(3, $horsPartie);
        $this->verdict($chemin, 'Alice', $horsPartie[0], $this->zone($horsPartie[0]));
        $this->assertResponseStatusCodeSame(400);

        // Entrepôt 3 : tout rangé ; le dernier verdict termine l'épreuve (le jeu en déduit la fin, l'état partagé ne
        // s'écrit plus). Des objets ont été passés : `perdu` pour le serveur, jamais dit par le jeu.
        $dernier = null;
        foreach ($lots[2]['elements'] as $i => $rang) {
            $dernier = $this->verdict($chemin, 0 === $i % 2 ? 'Alice' : 'Bob', $rang, $this->zone($rang));
            $this->assertTrue($dernier['juste']);
        }
        $this->assertSame('finished', $dernier['session']['status']);
        $this->assertSame('perdu', $dernier['session']['epreuve']['resultat']);
        $this->assertCount(9, $dernier['session']['epreuve']['resolus']);
        $this->assertCount(3, $dernier['session']['epreuve']['passes']);
        // Une ligne par joueur pour l'écran de fin : caisses rangées et erreurs, valeurs du serveur
        $alice = $this->joueur($dernier, 'Alice');
        $bob = $this->joueur($dernier, 'Bob');
        $this->assertSame(9, $alice['score'] + $bob['score']);
        $this->assertSame([0, 1], [$alice['erreurs'], $bob['erreurs']]);
        $this->verdict($chemin, 'Alice', $a, $this->zone($a));
        $this->assertResponseStatusCodeSame(409, 'partie finie');
    }

    /**
     * Partie 2 (#348) : pages du carnet réparties entre les joueurs (secrètes, partageables), indices d'une marchandise
     * révélés un par un à toute l'équipe (« Demander à <bot> »), jamais avant la demande.
     */
    public function testCarnetsRepartisPartagesEtIndicesDEquipe(): void
    {
        [$chemin, $depart] = $this->partie('Alice', 'Bob');
        $sorti = json_encode($depart, \JSON_UNESCAPED_UNICODE);
        foreach ($this->config['carnets'] as $page) {
            $this->assertStringNotContainsString($page, $sorti, 'aucune page du carnet avant la répartition');
        }
        $parts = [];
        foreach (['Alice', 'Bob'] as $j) {
            $parts[$j] = $this->appel('GET', "$chemin/part", $j)['part'];
            $this->assertCount(4, $parts[$j], "$j : 8 pages en tourniquet entre deux joueurs");
        }
        $valeurs = array_merge(array_column($parts['Alice'], 'valeur'), array_column($parts['Bob'], 'valeur'));
        sort($valeurs);
        $attendues = $this->config['carnets'];
        sort($attendues);
        $this->assertSame($attendues, $valeurs, 'chaque page à un seul joueur');
        $page = $parts['Bob'][0];
        $this->assertStringStartsWith('/carnets/', $page['element']);
        $partage = $this->appel('POST', "$chemin/partager", 'Bob', ['element' => $page['element']]);
        $this->assertSame(['element' => $page['element'], 'joueur' => 'Bob', 'valeur' => $page['valeur']],
            array_intersect_key($partage['partage'], array_flip(['element', 'joueur', 'valeur'])), 'page visible de toute l\'équipe');
        $this->appel('POST', "$chemin/partager", 'Alice', ['element' => $page['element']]);
        $this->assertResponseStatusCodeSame(403, 'pas dans sa part');

        // Indices d'équipe : le premier, puis le second, puis plus rien ; comptés au joueur qui demande
        $rang = $depart['session']['epreuve']['lots'][0]['elements'][0];
        $textes = $this->config['objets'][$rang]['indices'];
        $premier = $this->appel('POST', "$chemin/indice", 'Alice', ['element' => $rang]);
        $this->assertSame(['texte' => $textes[0], 'rang' => 1, 'reste' => 1], array_intersect_key($premier['indice'], array_flip(['texte', 'rang', 'reste'])));
        $this->assertStringNotContainsString($textes[1], json_encode($premier, \JSON_UNESCAPED_UNICODE), 'le second pas avant la demande');
        $second = $this->appel('POST', "$chemin/indice", 'Bob', ['element' => $rang]);
        $this->assertSame([$textes[1], 0], [$second['indice']['texte'], $second['indice']['reste']], 'progression commune à l\'équipe');
        $this->assertSame($textes, array_column($second['session']['epreuve']['indices'][(string) $rang], 'texte'), 'révélés à toute l\'équipe');
        $this->appel('POST', "$chemin/indice", 'Alice', ['element' => $rang]);
        $this->assertResponseStatusCodeSame(409, 'plus d\'indice');
        $this->assertSame([1, 1], [$this->joueur($second, 'Alice')['indices'], $this->joueur($second, 'Bob')['indices']]);
    }

    public function testDeuxPartiesNOntPasLesMemesObjets(): void
    {
        $tirages = [];
        for ($i = 0; $i < 3; ++$i) {
            [, $depart] = $this->partie('Alice');
            $lots = $depart['session']['epreuve']['lots'];
            foreach ($lots as $lot) {
                $zones = array_map($this->zone(...), $lot['elements']);
                $this->assertSame(\count($zones), \count(array_unique($zones)), 'une zone au plus par entrepôt');
            }
            $tirages[] = json_encode(array_column($lots, 'elements'));
        }
        // 12 objets sur 15, ordonnés en lots : trois tirages identiques n'arrivent pratiquement jamais
        $this->assertGreaterThan(1, \count(array_unique($tirages)));
    }

    public function testJeuDeDonneesChargeEtRetire(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $existait = null !== $em->find(Interactif::class, self::ID);
        $this->chargerJeu(static::JEU);
        try {
            $this->assertNotNull($em->find(Interactif::class, self::ID));
            $parcours = $em->getRepository(Parcours::class)->findOneBy(['libelle' => static::LIBELLE_PARCOURS]);
            $this->assertNotNull($parcours);
            $placements = $parcours->getParcoursInteractifs();
            $this->assertCount(1, $placements);
            $config = $placements->first()->getConfig();
            $this->assertCount(15, $config['objets']);
            $publique = $em->find(Interactif::class, self::ID)->configurationPublique($config);
            $this->assertSame([], array_intersect(self::SECRETS, array_keys($publique['objets'][0])));
        } finally {
            $this->retirerJeu(static::JEU);
        }
        $em->clear();
        $this->assertNull($em->getRepository(Parcours::class)->findOneBy(['libelle' => static::LIBELLE_PARCOURS]), 'parcours retiré');
        $this->assertSame($existait, null !== $em->find(Interactif::class, self::ID), 'interactif retiré s\'il a été créé par le jeu');
    }
}
