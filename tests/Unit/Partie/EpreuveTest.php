<?php

namespace App\Tests\Unit\Partie;

use App\Partie\Epreuve;
use PHPUnit\Framework\TestCase;
use Random\Engine\Mt19937;
use Random\Randomizer;

/**
 * Moteur générique des épreuves : les mêmes règles servent à des jeux différents, selon la déclaration du secret.
 * Chaque scénario ci-dessous reprend un jeu réel (zones à trouver ensemble, suite de questions individuelles).
 */
final class EpreuveTest extends TestCase
{
    /** Zones secrètes partagées par le groupe (ex. 7 différences). */
    private const ZONES = [
        'type' => 'object',
        'properties' => [
            'mode' => ['type' => 'string'],
            'duree' => ['type' => 'integer'],
            'zones' => ['type' => 'array', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'zone'], 'revele' => ['x', 'y']]],
        ],
    ];

    /** Suite d'éléments à champ secret, joués par chaque joueur, un essai chacun (ex. quiz). */
    private const SUITE = [
        'type' => 'object',
        'properties' => [
            'nb' => ['type' => 'integer'],
            'suite' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                'texte' => ['type' => 'string'],
                'bonne' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'revele' => ['bonne'], 'epreuve' => ['partage' => false, 'essais' => 1, 'nombre' => '/nb']]],
            ]]],
        ],
    ];

    private static function partie(): array
    {
        return ['status' => 'playing', 'players' => [['name' => 'A'], ['name' => 'B']]];
    }

    public function testResoudreLitLesReglesDeLaDeclaration(): void
    {
        $zones = Epreuve::resoudre(self::ZONES, ['mode' => 'cooperatif', 'duree' => 60, 'zones' => [['x' => 0, 'y' => 0, 'r' => 5], ['x' => 50, 'y' => 0, 'r' => 5]]], '/zones');
        $this->assertSame(['partage' => true, 'essais' => null, 'nombre' => 2, 'mode' => 'cooperatif', 'duree' => 60, 'requiert' => [], 'conjoint' => null, 'indices' => null, 'tirage' => null, 'passer' => false], $zones['regles']);

        $suite = Epreuve::resoudre(self::SUITE, ['nb' => 2, 'suite' => [['texte' => 'a', 'bonne' => 1], ['texte' => 'b', 'bonne' => 0], ['texte' => 'c', 'bonne' => 2]]], '/suite');
        $this->assertSame(['partage' => false, 'essais' => 1, 'nombre' => 2, 'mode' => 'course', 'duree' => 0, 'requiert' => [], 'conjoint' => null, 'indices' => null, 'tirage' => null, 'passer' => false], $suite['regles']);
        $this->assertSame([1, 0], array_column($suite['elements'], 'valeur'), 'les `nombre` premiers éléments');

        $this->assertNull(Epreuve::resoudre(self::SUITE, ['suite' => []], '/suite'), 'rien à trouver');
        $this->assertNull(Epreuve::resoudre(self::ZONES, ['mode' => 'course'], '/mode'), 'pas un secret');
        $this->assertNull(Epreuve::resoudre(self::ZONES, [], '/inconnu'));
    }

    public function testElementsPartagesLePremierMarqueEtLeMeilleurGagne(): void
    {
        $elements = Epreuve::resoudre(self::ZONES, ['zones' => [['x' => 0, 'y' => 0, 'r' => 50], ['x' => 30, 'y' => 0, 'r' => 50], ['x' => 500, 'y' => 0, 'r' => 5]]], '/zones');
        $session = Epreuve::demarrer(self::partie(), '/zones', $elements['regles'], 1000);
        $this->assertNull($session['epreuve']['echeance'], 'durée 0 : pas de chrono');

        $trouve = Epreuve::chercher($elements['elements'], ['x' => 25, 'y' => 0], null);
        $this->assertSame(1, $trouve, 'la zone la plus proche');
        $r = Epreuve::jouer($session, 0, null, $trouve, ['x' => 30], 2000);
        $this->assertTrue($r['resolu']);
        $this->assertEquals(['joueur' => 'A', 'a' => 2000, 'revele' => (object) ['x' => 30]], $r['session']['epreuve']['resolus'][1] ?? null);
        $this->assertTrue(Epreuve::jouer($r['session'], 1, null, 1, [], 2100)['deja'], 'déjà trouvée par le groupe');

        $r = Epreuve::jouer($r['session'], 1, null, null, [], 2200);
        $this->assertSame(1, $r['session']['players'][1]['erreurs']);
        $r = Epreuve::jouer($r['session'], 0, null, 0, [], 2300);
        $r = Epreuve::jouer($r['session'], 1, null, 2, [], 2400);
        $this->assertSame('finished', $r['session']['status'], 'tout trouvé');
        $this->assertSame('A', $r['session']['epreuve']['gagnant']);
        $this->assertTrue(Epreuve::victoire($r['session'], 'A'));
    }

    public function testCourseEgaliteSansGagnant(): void
    {
        $elements = Epreuve::resoudre(self::ZONES, ['mode' => 'inconnu', 'zones' => [['x' => 0, 'y' => 0, 'r' => 5], ['x' => 50, 'y' => 0, 'r' => 5]]], '/zones');
        $this->assertSame('course', $elements['regles']['mode']);
        $session = Epreuve::demarrer(self::partie(), '/zones', $elements['regles'], 1000);
        $session = Epreuve::jouer($session, 0, null, 0, [], 2000)['session'];
        $session = Epreuve::jouer($session, 1, null, 1, [], 3000)['session'];
        $this->assertNull($session['epreuve']['gagnant'], 'égalité');
        $this->assertFalse(Epreuve::victoire($session, 'A'));
    }

    public function testElementsIndividuelsUnEssaiChacun(): void
    {
        $elements = Epreuve::resoudre(self::SUITE, ['nb' => 2, 'suite' => [['bonne' => 1], ['bonne' => 0]]], '/suite');
        $session = Epreuve::demarrer(self::partie(), '/suite', $elements['regles'], 1000);

        $this->assertNull(Epreuve::chercher($elements['elements'], 0, 0), 'faux pour l\'élément visé');
        $this->assertSame(1, Epreuve::chercher($elements['elements'], 0, 1));
        $r = Epreuve::jouer($session, 0, 0, null, ['bonne' => 1], 2000);
        $this->assertTrue($r['resolu'], 'un seul essai : réglé, sans point');
        $this->assertSame([0, 1], [$r['session']['players'][0]['score'], $r['session']['players'][0]['erreurs']]);
        $this->assertEquals(new \stdClass(), $r['session']['epreuve']['resolus'], 'rien n\'est révélé aux autres joueurs');
        $this->assertTrue(Epreuve::jouer($r['session'], 0, 0, 0, [], 2100)['deja']);
        $this->assertFalse(Epreuve::resolu($r['session'], 1, 0), 'l\'autre joueur a encore l\'élément à jouer');

        $session = Epreuve::jouer($r['session'], 0, 1, 1, [], 2200)['session'];
        $this->assertSame('playing', $session['status'], 'B n\'a pas fini');
        $session = Epreuve::jouer($session, 1, 0, 0, [], 2300)['session'];
        $session = Epreuve::jouer($session, 1, 1, 1, [], 2400)['session'];
        $this->assertSame('finished', $session['status'], 'B a tout trouvé le premier : sans-faute');
        $this->assertSame('B', $session['epreuve']['gagnant']);
    }

    public function testCooperatifEcheance(): void
    {
        $elements = Epreuve::resoudre(self::ZONES, ['mode' => 'cooperatif', 'duree' => 10, 'zones' => [['x' => 0, 'y' => 0, 'r' => 5], ['x' => 50, 'y' => 0, 'r' => 5]]], '/zones');
        $session = Epreuve::demarrer(self::partie(), '/zones', $elements['regles'], 1000);
        $this->assertSame(11000, $session['epreuve']['echeance']);
        $this->assertFalse(Epreuve::echue($session, 10999));
        $this->assertTrue(Epreuve::echue($session, 11000));
        $session = Epreuve::terminer(Epreuve::jouer($session, 0, null, 0, [], 5000)['session'], 11000);
        $this->assertSame('perdu', $session['epreuve']['resultat']);
        $this->assertFalse(Epreuve::victoire($session, 'A'));
    }

    /** Étapes qui s'ouvrent les unes après les autres (#256), ex. salles d'un escape game, chasse au trésor. */
    private const ETAPES = [
        'type' => 'object',
        'properties' => [
            'etapes' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                'id' => ['type' => 'string'],
                'requiert' => ['type' => 'array'],
                'solution' => ['type' => 'string', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => ['requiert' => true, 'mode' => 'cooperatif', 'essais' => 2]]],
            ]]],
        ],
    ];

    public function testDependancesParIdentifiantOuRangEntreesInconnuesEtCyclesIgnores(): void
    {
        $etapes = [
            ['id' => 'a', 'solution' => '1'],
            ['id' => 'b', 'solution' => '2', 'requiert' => ['a']],
            ['id' => 'c', 'solution' => '3', 'requiert' => [0, 'b', 'inconnue', 2]],   // rang, identifiant, inconnue, elle-même
            ['id' => 'd', 'solution' => '4', 'requiert' => ['e']],                       // cycle d ↔ e
            ['id' => 'e', 'solution' => '5', 'requiert' => ['d']],
            ['id' => 'f', 'solution' => '6', 'requiert' => 'c'],                         // une seule entrée
        ];
        $regles = Epreuve::resoudre(self::ETAPES, ['etapes' => $etapes], '/etapes')['regles'];
        $this->assertSame([1 => [0], 2 => [0, 1], 5 => [2]], $regles['requiert']);

        // Champ nommé et identifiant choisi par l'interactif ; une entrée hors des éléments joués est ignorée
        $schema = self::ETAPES;
        $schema['properties']['etapes']['items']['properties']['solution']['x-navinum']['epreuve'] = ['requiert' => 'apres', 'identifiant' => 'cle', 'nombre' => 2];
        $regles = Epreuve::resoudre($schema, ['etapes' => [['cle' => 'x', 'solution' => '1', 'apres' => ['y']], ['cle' => 'y', 'solution' => '2', 'apres' => ['z']], ['cle' => 'z', 'solution' => '3']]], '/etapes')['regles'];
        $this->assertSame([0 => [1]], $regles['requiert']);
    }

    public function testUnElementSOuvreQuandSesPrerequisSontReglesPourLeJoueur(): void
    {
        $etapes = [['id' => 'a', 'solution' => '1'], ['id' => 'b', 'solution' => '2'], ['id' => 'finale', 'solution' => '3', 'requiert' => ['a', 'b']]];
        $epreuve = Epreuve::resoudre(self::ETAPES, ['etapes' => $etapes], '/etapes');
        $session = Epreuve::demarrer(self::partie(), '/etapes', $epreuve['regles'], 0);
        $this->assertEquals((object) ['2' => [0, 1]], $session['epreuve']['requiert'], 'objet JSON : les rangs restent des clés');
        $this->assertSame([2], Epreuve::verrouilles($session, 0));

        // Partagée : A trouve a, la finale reste verrouillée pour tous
        $session = Epreuve::jouer($session, 0, 0, 0, [], 1)['session'];
        $this->assertSame([2], Epreuve::verrouilles($session, 1));
        // B épuise ses essais sur b : réglé pour B seulement (jamais de blocage définitif), pas pour A
        $session = Epreuve::jouer($session, 1, 1, null, [], 2)['session'];
        $session = Epreuve::jouer($session, 1, 1, null, [], 3)['session'];
        $this->assertSame([], Epreuve::verrouilles($session, 1));
        $this->assertTrue(Epreuve::verrouille($session, 0, 2));
        // A trouve b : la finale s'ouvre pour tout le groupe
        $session = Epreuve::jouer($session, 0, 1, 1, [], 4)['session'];
        $this->assertSame([], Epreuve::verrouilles($session, 0));

        // Une réponse sans élément visé ne désigne jamais un élément verrouillé
        $this->assertNull(Epreuve::chercher($epreuve['elements'], '3', null, [2]));
        $this->assertSame(2, Epreuve::chercher($epreuve['elements'], '3', null, []));
    }

    public function testReglesConjointParChampDefautsEtOptionsInvalides(): void
    {
        $elements = [['element' => ['id' => 'a']], ['element' => ['id' => 'b', 'ensemble' => true]], ['element' => ['id' => 'c', 'ensemble' => 3]], ['element' => ['id' => 'd', 'ensemble' => 1]]];
        $this->assertSame(['fenetre' => 3000, 'delai' => 1000, 'joueurs' => [1 => 2, 2 => 3]], Epreuve::reglesConjoint($elements, ['joueurs' => 2, 'fenetre' => 3000, 'champ' => 'ensemble']));
        // Sans champ : tous les éléments ; délai par défaut : la moitié d'une fenêtre courte, borné à la fenêtre
        $this->assertSame(['fenetre' => 600, 'delai' => 300, 'joueurs' => [2, 2, 2, 2]], Epreuve::reglesConjoint($elements, ['joueurs' => 2, 'fenetre' => 600]));
        $this->assertSame(600, Epreuve::reglesConjoint($elements, ['joueurs' => 2, 'fenetre' => 600, 'delai' => 5000])['delai']);
        foreach ([null, true, ['joueurs' => 1, 'fenetre' => 1000], ['joueurs' => 2], ['joueurs' => 2, 'fenetre' => 0], ['joueurs' => '2', 'fenetre' => 1000], ['joueurs' => 2, 'fenetre' => 1000, 'champ' => 'absent']] as $invalide) {
            $this->assertNull(Epreuve::reglesConjoint($elements, $invalide));
        }
    }

    public function testActivationsConjointesFenetreJoueursDistinctsEtPetitGroupe(): void
    {
        $session = ['players' => [['name' => 'Alice'], ['name' => 'Bob']], 'epreuve' => ['conjoint' => ['fenetre' => 1000, 'delai' => 400, 'joueurs' => ['0' => 2]], 'attentes' => new \stdClass()]];
        $a = Epreuve::activer($session, 0, 0, 10_000);
        $this->assertFalse($a['complet']);
        $this->assertSame(11_000, $a['attente']['expire']);
        $deux = Epreuve::activer($a['session'], 0, 0, 10_600);
        $this->assertFalse($deux['attente']['compte'], 'groupe complet : un joueur ne compte qu\'une fois');
        $b = Epreuve::activer($deux['session'], 1, 0, 11_000);
        $this->assertTrue($b['complet'], 'fenêtre incluse');
        $this->assertSame([], (array) $b['session']['epreuve']['attentes'], 'activations effacées une fois l\'élément trouvé');
        $this->assertSame(0, Epreuve::requisConjoint($session, 1) ?? 0);

        $seul = ['players' => [['name' => 'Alice']]] + $session;
        $s1 = Epreuve::activer($seul, 0, 0, 0);
        $this->assertFalse(Epreuve::activer($s1['session'], 0, 0, 399)['attente']['compte']);
        $this->assertTrue(Epreuve::activer($s1['session'], 0, 0, 400)['complet']);
    }

    public function testUnJoueurPartiQuiPeutRevenirNeComptePasDansLeGroupe(): void
    {
        // Bob a fermé sa page (#276) : il garde sa place mais n'est pas là, Alice est seule à pouvoir actionner
        $session = ['players' => [['name' => 'Alice'], ['name' => 'Bob', 'parti' => 9]], 'epreuve' => ['conjoint' => ['fenetre' => 1000, 'delai' => 400, 'joueurs' => ['0' => 2]], 'attentes' => new \stdClass()]];
        $a = Epreuve::activer($session, 0, 0, 10_000);
        $this->assertFalse($a['complet']);
        $this->assertTrue(Epreuve::activer($a['session'], 0, 0, 10_400)['complet'], 'petit groupe : Alice compte de nouveau après le délai');
    }

    /** Partie d'équipe à l'épreuve `/etapes` : deux éléments résolus (le 0 à 50, le 1 à deux joueurs à 90). */
    private static function equipe(): array
    {
        return [
            'players' => [['name' => 'Alice'], ['name' => 'Bob'], ['name' => 'Chloé']],
            'epreuve' => ['cle' => '/etapes', 'partage' => true, 'resolus' => [
                '0' => ['joueur' => 'Alice', 'a' => 50],
                '1' => ['joueur' => 'Bob', 'a' => 90, 'participants' => ['Alice', 'Bob']],
            ]],
            'repartition' => ['partages' => [
                '/etapes/0/indices/0' => ['joueur' => 'Bob', 'a' => 10],     // partagé, puis l'étape 0 est résolue : +1
                '/etapes/0/indices/1' => ['joueur' => 'Bob', 'a' => 20],     // un second indice qui a servi : +1
                '/etapes/1/indices/0' => ['joueur' => 'Chloé', 'a' => 95],   // partagé APRÈS la résolution : rien
                '/etapes/2/indices/0' => ['joueur' => 'Chloé', 'a' => 30],   // étape jamais résolue : rien
                '/etapes/10/indices/0' => ['joueur' => 'Chloé', 'a' => 30],  // n'est pas sous l'étape 1
            ]],
        ];
    }

    public function testCooperationCompteLesIndicesPartagesQuiOntServiEtLaParticipationAuxElementsConjoints(): void
    {
        $session = self::equipe();
        $this->assertSame(1, Epreuve::cooperation($session, 0), 'Alice : participation à l\'élément conjoint');
        $this->assertSame(3, Epreuve::cooperation($session, 1), 'Bob : deux indices partagés utiles + l\'élément conjoint');
        $this->assertSame(0, Epreuve::cooperation($session, 2), 'Chloé : partages trop tardifs ou inutiles');
    }

    public function testCooperationNulleSeulSansEpreuveOuSansPartage(): void
    {
        $seul = self::equipe();
        $seul['players'] = [['name' => 'Bob']];
        $this->assertSame(0, Epreuve::cooperation($seul, 0), 'seul : pas de coopération');
        $this->assertSame(0, Epreuve::cooperation(['players' => [['name' => 'A'], ['name' => 'B']]], 0), 'sans épreuve');
        $session = self::equipe();
        $session['epreuve']['resolus']['1']['participants'] = ['Bob'];
        $this->assertSame(0, Epreuve::cooperation($session, 0), 'une activation d\'un seul joueur n\'est pas une coopération');
        $this->assertSame(2, Epreuve::cooperation($session, 1));
    }

    public function testLesParticipantsDUnElementConjointSontGardesQuandIlEstTrouve(): void
    {
        $session = ['players' => [['name' => 'Alice'], ['name' => 'Bob']], 'epreuve' => ['partage' => true, 'resolus' => ['0' => ['joueur' => 'Bob', 'a' => 5]]]];
        $avec = Epreuve::noterParticipants($session, 0, ['Alice', 'Bob', 'Alice']);
        $this->assertSame(['Alice', 'Bob'], $avec['epreuve']['resolus']['0']['participants']);
        $this->assertSame($session, Epreuve::noterParticipants($session, 1, ['Alice']), 'élément non résolu : rien');
    }

    /**
     * Objets à ranger, tirés par lots (#345), ex. « La malle à ranger » : chaque objet a une zone secrète (bonne
     * réponse), une fiche publique révélée, une catégorie ; les lots sont réglés par la configuration.
     */
    private const OBJETS = [
        'type' => 'object',
        'properties' => [
            'parLot' => ['type' => 'array', 'items' => ['type' => 'integer']],
            'objets' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                'fiche' => ['type' => 'string'],
                'categorie' => ['type' => 'string'],
                'zone' => ['type' => 'string', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'revele' => ['fiche', 'zone'],
                    'epreuve' => ['tirage' => ['lots' => '/parLot', 'propositions' => true], 'passer' => true]]],
            ]]],
        ],
    ];

    /** @param list<string> $zones */
    private static function objets(array $zones, array $parLot, array $tirage = []): array
    {
        $schema = self::OBJETS;
        $declaration = &$schema['properties']['objets']['items']['properties']['zone']['x-navinum']['epreuve'];
        $declaration['tirage'] = $tirage + $declaration['tirage'];
        $objets = array_map(static fn (string $zone, int $i): array => ['fiche' => "Fiche $i", 'categorie' => 'c'.($i % 2), 'zone' => $zone], $zones, array_keys($zones));

        return Epreuve::resoudre($schema, ['mode' => 'cooperatif', 'parLot' => $parLot, 'objets' => $objets], '/objets');
    }

    private static function graine(int $graine): Randomizer
    {
        return new Randomizer(new Mt19937($graine));
    }

    public function testTirageParLotsSansRemiseReproductibleAvecUneGraine(): void
    {
        $epreuve = self::objets(['inde', 'chine', 'perou', 'egypte', 'grece', 'japon', 'mali', 'chili'], [2, 3]);
        $this->assertSame(['lots' => [2, 3], 'propositions' => true, 'distinct' => false], $epreuve['regles']['tirage'], 'lots lus par le pointeur');
        $this->assertTrue($epreuve['regles']['passer']);

        $lots = Epreuve::tirer($epreuve['elements'], $epreuve['regles']['tirage'], self::graine(42));
        $this->assertSame($lots, Epreuve::tirer($epreuve['elements'], $epreuve['regles']['tirage'], self::graine(42)), 'même graine, même tirage');
        $this->assertSame([2, 3], array_map(static fn (array $lot): int => \count($lot['elements']), $lots));
        $tires = array_merge($lots[0]['elements'], $lots[1]['elements']);
        $this->assertCount(5, array_unique($tires), 'sans remise');
        $this->assertSame([], array_diff($tires, range(0, 7)));

        $session = Epreuve::demarrer(self::partie(), '/objets', $epreuve['regles'], 1000, $lots);
        $this->assertSame(5, $session['epreuve']['total'], 'total = somme des lots');
        $this->assertSame($lots, $session['epreuve']['lots']);
        $this->assertSame($tires, Epreuve::joues($session));
        $horsPartie = array_values(array_diff(range(0, 7), $tires))[0];
        $this->assertFalse(Epreuve::joue($session, $horsPartie));
        $this->assertTrue(Epreuve::joue($session, $tires[0]));
        $this->assertNull(Epreuve::joues(Epreuve::demarrer(self::partie(), '/objets', $epreuve['regles'], 1000)), 'sans tirage : tous');

        $differents = 0;
        foreach (range(1, 20) as $graine) {
            $differents += Epreuve::tirer($epreuve['elements'], $epreuve['regles']['tirage'], self::graine($graine)) !== $lots ? 1 : 0;
        }
        $this->assertGreaterThan(15, $differents, 'au hasard : d\'une graine à l\'autre, le tirage change');
    }

    public function testPropositionsBonnesReponsesDuLotMelangeesSansRienDAutre(): void
    {
        $zones = ['inde', 'chine', 'perou', 'egypte', 'grece', 'japon'];
        $epreuve = self::objets($zones, [3, 3]);
        $memeOrdre = 0;
        foreach (range(1, 40) as $graine) {
            foreach (Epreuve::tirer($epreuve['elements'], $epreuve['regles']['tirage'], self::graine($graine)) as $lot) {
                $this->assertSame(['elements', 'propositions'], array_keys($lot), 'ni zone par élément, ni fiche, ni autre secret');
                $attendues = array_map(static fn (int $i): string => $zones[$i], $lot['elements']);
                $triees = $lot['propositions'];
                sort($triees);
                sort($attendues);
                $this->assertSame($attendues, $triees, 'les bonnes réponses du lot, et elles seules');
                $memeOrdre += array_map(static fn (int $i): string => $zones[$i], $lot['elements']) === $lot['propositions'] ? 1 : 0;
            }
        }
        // 80 lots de 3 : un ordre lié à celui des éléments donnerait 80 ; au hasard, environ 1 sur 6
        $this->assertLessThan(30, $memeOrdre, 'propositions mélangées à part');

        $sans = self::objets($zones, [3], ['propositions' => false]);
        $this->assertSame(['elements'], array_keys(Epreuve::tirer($sans['elements'], $sans['regles']['tirage'], self::graine(1))[0]));
    }

    public function testTirageImpossibleOuMalRegle(): void
    {
        $zones = ['inde', 'chine', 'perou'];
        foreach ([[], [0, 2], [2, 'a'], [2, 2], ['lots' => 2]] as $parLot) {
            $epreuve = self::objets($zones, $parLot);
            $this->assertNull(Epreuve::tirer($epreuve['elements'], $epreuve['regles']['tirage']), 'lots invalides ou trop d\'éléments : '.json_encode($parLot));
        }
        $epreuve = self::objets($zones, [1, 2]);
        $this->assertNull(Epreuve::tirer($epreuve['elements'], ['lots' => '/parLot'] + $epreuve['regles']['tirage']), 'pointeur non lu');
        $this->assertNotNull(Epreuve::tirer($epreuve['elements'], ['lots' => [1, 2]] + $epreuve['regles']['tirage']), 'liste directe');

        // Propositions : seulement des bonnes réponses lisibles (comparateur `egalite`), jamais une zone d'image
        $images = Epreuve::resoudre(self::ZONES, ['zones' => [['x' => 0, 'y' => 0, 'r' => 5], ['x' => 9, 'y' => 0, 'r' => 5]]], '/zones');
        $this->assertNull(Epreuve::tirer($images['elements'], ['lots' => [1], 'propositions' => true, 'distinct' => false]));
        $this->assertCount(1, Epreuve::tirer($images['elements'], ['lots' => [1], 'propositions' => false, 'distinct' => false])[0]['elements']);
    }

    public function testReponsesDistinctesDansUnLotGarantiesSinonTirageRefuse(): void
    {
        // 4 « chine » sur 6 : un tirage au hasard simple mettrait souvent deux « chine » dans un même lot
        $zones = ['chine', 'chine', 'chine', 'chine', 'inde', 'perou'];
        $epreuve = self::objets($zones, [2, 2], ['distinct' => true]);
        foreach (range(1, 60) as $graine) {
            $lots = Epreuve::tirer($epreuve['elements'], $epreuve['regles']['tirage'], self::graine($graine));
            $this->assertNotNull($lots, "graine $graine : une répartition existe toujours");
            foreach ($lots as $lot) {
                $reponses = array_map(static fn (int $i): string => $zones[$i], $lot['elements']);
                $this->assertSame($reponses, array_values(array_unique($reponses)), "graine $graine : jamais deux fois la même réponse dans un lot");
            }
            $this->assertCount(4, array_unique(array_merge(...array_column($lots, 'elements'))), 'sans remise');
        }
        $this->assertSame(['lots' => [2, 2], 'propositions' => true, 'distinct' => true], $epreuve['regles']['tirage']);
        $trois = self::objets($zones, [2, 2, 2], ['distinct' => true]);
        $this->assertNull(Epreuve::tirer($trois['elements'], $trois['regles']['tirage']), 'trois lots ne prennent que trois « chine » : 6 éléments impossibles');

        // Casse et espaces : comparées comme le fait la vérification
        $casse = self::objets(['Chine', ' chine', 'inde'], [2], ['distinct' => true]);
        foreach (range(1, 20) as $graine) {
            $lot = Epreuve::tirer($casse['elements'], $casse['regles']['tirage'], self::graine($graine))[0]['elements'];
            $this->assertContains(2, $lot, 'deux « chine » ne vont jamais ensemble');
        }

        // Impossible : 5 « chine » et une seule autre réponse pour deux lots de 2
        $trop = self::objets(['chine', 'chine', 'chine', 'chine', 'chine', 'inde'], [2, 2], ['distinct' => true]);
        $this->assertNull(Epreuve::tirer($trop['elements'], $trop['regles']['tirage'], self::graine(1)));

        // Par un champ nommé : catégories c0 / c1 alternées, un lot de 3 ne peut pas les avoir toutes différentes
        $champ = self::objets(['a', 'b', 'c', 'd'], [2, 2], ['distinct' => 'categorie']);
        foreach (Epreuve::tirer($champ['elements'], $champ['regles']['tirage'], self::graine(7)) as $lot) {
            $this->assertNotSame($lot['elements'][0] % 2, $lot['elements'][1] % 2, 'une catégorie de chaque');
        }
        $troisCategories = self::objets(['a', 'b', 'c', 'd'], [3], ['distinct' => 'categorie']);
        $this->assertNull(Epreuve::tirer($troisCategories['elements'], $troisCategories['regles']['tirage']));
    }

    public function testPasserRegleSansPointLaFinVientQuandToutEstTrouveOuPasse(): void
    {
        $epreuve = self::objets(['inde', 'chine', 'perou', 'egypte'], [1, 2]);
        $lots = Epreuve::tirer($epreuve['elements'], $epreuve['regles']['tirage'], self::graine(3));
        [$a, $b, $c] = array_merge(...array_column($lots, 'elements'));
        $session = Epreuve::demarrer(self::partie(), '/objets', $epreuve['regles'], 1000, $lots);
        $this->assertTrue($session['epreuve']['passer']);

        $session = Epreuve::jouer($session, 0, $a, $a, [], 2000)['session'];
        $r = Epreuve::passer($session, 1, [$b, $b, $a], [$b => ['fiche' => 'F']], 3000);
        $this->assertSame([$b], $r['passes'], 'déjà trouvé : ignoré ; doublon : une fois');
        $this->assertEquals(['joueur' => 'B', 'a' => 3000, 'revele' => (object) ['fiche' => 'F']], $r['session']['epreuve']['passes'][(string) $b]);
        $this->assertSame([1, 0], array_column($r['session']['players'], 'score'), 'sans point');
        $this->assertTrue(Epreuve::resolu($r['session'], 0, $b), 'réglé pour tout le groupe');
        $this->assertTrue(Epreuve::jouer($r['session'], 0, $b, $b, [], 3100)['deja'], 'plus de point après avoir passé');
        $this->assertSame('playing', $r['session']['status']);
        $this->assertSame([], Epreuve::passer($r['session'], 0, [$b], [], 3200)['passes']);

        $fin = Epreuve::passer($r['session'], 0, [$c], [], 4000)['session'];
        $this->assertSame('finished', $fin['status'], 'tous les éléments tirés réglés : fin');
        $this->assertSame('perdu', $fin['epreuve']['resultat'], 'un élément passé n\'est pas trouvé');
        $this->assertCount(1, (array) $fin['epreuve']['resolus'], 'trouvés et passés comptés à part');
        $this->assertCount(2, (array) $fin['epreuve']['passes']);
    }

    public function testLotsTrouvesEtLotsSansErreurPourLesRecompenses(): void
    {
        $epreuve = self::objets(['inde', 'chine', 'perou', 'egypte', 'grece'], [2, 3]);
        $regles = ['partage' => true] + $epreuve['regles'];
        $session = Epreuve::demarrer(self::partie(), '/objets', $regles, 1000, [['elements' => [0, 1]], ['elements' => [2, 3, 4]]]);
        $this->assertSame(['trouves' => 0, 'sansErreur' => 0], Epreuve::lotsTrouves($session));

        // Lot 1 : une réponse fausse sur l'élément 1, puis tout trouvé ; lot 2 : tout trouvé du premier coup sauf un passé
        $session = Epreuve::jouer($session, 1, 1, null, [], 1100)['session'];
        $this->assertEquals((object) ['1' => 1], $session['epreuve']['erreurs'], 'erreur comptée par élément (tirage par lots)');
        $session = Epreuve::jouer($session, 0, 0, 0, [], 1200)['session'];
        $session = Epreuve::jouer($session, 1, 1, 1, [], 1300)['session'];
        $this->assertSame(['trouves' => 1, 'sansErreur' => 0], Epreuve::lotsTrouves($session));
        $session = Epreuve::jouer($session, 0, 2, 2, [], 1400)['session'];
        $session = Epreuve::jouer($session, 0, 3, 3, [], 1500)['session'];
        $passe = Epreuve::passer($session, 0, [4], [], 1600)['session'];
        $this->assertSame(['trouves' => 1, 'sansErreur' => 0], Epreuve::lotsTrouves($passe), 'un élément passé n\'est pas trouvé');
        $trouve = Epreuve::jouer($session, 1, 4, 4, [], 1600)['session'];
        $this->assertSame(['trouves' => 2, 'sansErreur' => 1], Epreuve::lotsTrouves($trouve));

        // Sans tirage, ou sans partage : pas de lots communs au groupe ; aucune erreur par élément enregistrée
        $sansLots = Epreuve::demarrer(self::partie(), '/objets', $regles, 1000);
        $this->assertNull(Epreuve::lotsTrouves($sansLots));
        $this->assertArrayNotHasKey('erreurs', Epreuve::jouer($sansLots, 0, 1, null, [], 1100)['session']['epreuve']);
        $this->assertNull(Epreuve::lotsTrouves(Epreuve::demarrer(self::partie(), '/objets', ['partage' => false] + $regles, 1000, [['elements' => [0]]])));
        $this->assertNull(Epreuve::lotsTrouves(self::partie()));
    }

    public function testPasserSansPartagePourLeJoueurSeul(): void
    {
        $schema = self::SUITE;
        $schema['properties']['suite']['items']['properties']['bonne']['x-navinum']['epreuve'] = ['partage' => false, 'passer' => true];
        $epreuve = Epreuve::resoudre($schema, ['suite' => [['bonne' => 1], ['bonne' => 0]]], '/suite');
        $session = Epreuve::demarrer(self::partie(), '/suite', $epreuve['regles'], 1000);
        $this->assertEquals(new \stdClass(), $session['epreuve']['passes']);

        $session = Epreuve::passer($session, 0, [0, 1], [], 2000)['session'];
        $this->assertSame([0, 1], $session['players'][0]['passes']);
        $this->assertSame([0, 1], $session['players'][0]['resolus']);
        $this->assertFalse(Epreuve::resolu($session, 1, 0), 'B a encore tout à jouer');
        $this->assertSame('playing', $session['status']);
        $session = Epreuve::jouer($session, 1, 0, 0, [], 2100)['session'];
        $session = Epreuve::passer($session, 1, [1], [], 2200)['session'];
        $this->assertSame('finished', $session['status']);
        $this->assertSame('B', $session['epreuve']['gagnant'], 'course : seul B a marqué ; passer ne rapporte rien');
    }

    public function testUnPrerequisNonTireNeVerrouillePas(): void
    {
        $etapes = [['id' => 'a', 'solution' => 'x'], ['id' => 'b', 'requiert' => ['a'], 'solution' => 'y'], ['id' => 'c', 'requiert' => ['b'], 'solution' => 'z']];
        $schema = self::ETAPES;
        $schema['properties']['etapes']['items']['properties']['solution']['x-navinum']['epreuve']['tirage'] = ['lots' => [2]];
        $epreuve = Epreuve::resoudre($schema, ['etapes' => $etapes], '/etapes');
        $session = Epreuve::demarrer(self::partie(), '/etapes', $epreuve['regles'], 1000, [['elements' => [2, 1]]]);
        $this->assertSame([2], Epreuve::verrouilles($session, 0), '« b » ne requiert plus « a » (non tiré), « c » attend « b »');
    }
}
