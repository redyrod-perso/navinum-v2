<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\ParcoursInteractif;
use App\Service\ManifestImporter;
use App\Tests\Traits\DatabaseTestTrait;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Clock\MockClock;

/**
 * WorldTrip, gamification des missions (#392, partie 2) : règles du manifeste, avec le VRAI jeu de données (un
 * placement par voyage). Le jeu envoie `mission.terminee` à la fin de chaque mission, avant de quitter sa partie
 * solo ; le serveur reprend le résultat de la partie (`scoreSession`) : étapes (`total`), indices, `termine`.
 * XP : max(10, étapes × 15 − indices × 5), plus 20 sans indice ; un mini-jeu (#850) réussi vaut 50 au lieu de 15, passé rien ; médailles « Première mission » et « Mission sans
 * indice » (uniques). Carnet des monuments (#493) : `monuments.decouverts` quand la dernière page de monuments entre
 * dans le carnet, une médaille unique par niveau de difficulté (#573 : « Premiers pas à Marseille » en Découverte,
 * « Marseille 1880 » en Explorateur) par les règles du manifeste, aucun XP. Bordeaux (#557) a son propre événement,
 * `monuments.decouverts.bordeaux`, et ses deux médailles ; Nantes (#667) et La Rochelle (#724) de même, `monuments.decouverts.nantes` et `monuments.decouverts.la-rochelle` ; Paris (#759), `monuments.decouverts.paris`, trois niveaux et trois médailles ; Lyon (#868), `monuments.decouverts.lyon`, de même.
 */
class JeuWorldTripGamificationTest extends WebTestCase
{
    use DatabaseTestTrait;
    use JoueursTrait;

    private const ID = '321b5d33-b5da-446b-9b93-089f113df25a';

    private KernelBrowser $client;
    private string $s;
    /** @var array<string, string> jeton de lancement par voyage (scène de la 1re destination du placement) */
    private array $lancements = [];

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('clock', new MockClock('2026-12-11 10:00:00 UTC'));
        $this->chargerJeu('worldtrip');
        $this->chargerJeu('voyages-test');
        $this->s = bin2hex(random_bytes(4));

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $jeu = $em->find(Interactif::class, self::ID);
        foreach ($em->getRepository(ParcoursInteractif::class)->findBy(['interactif' => $jeu]) as $placement) {
            $lancement = new LaunchToken($jeu, $placement);
            $em->persist($lancement);
            $this->lancements[$placement->getEffectiveConfig()['destinations'][0]['scene']] = $lancement->getToken();
        }
        $em->flush(); // avant toute requête : chacune remet le gestionnaire d'entités à zéro
        ksort($this->lancements);
        $this->assertSame(['bordeaux', 'la-rochelle', 'lyon', 'marche', 'marseille', 'nantes', 'paris', 'village'], array_keys($this->lancements), 'un placement par voyage');
        foreach ($this->lancements as $jeton) {
            $this->client->jsonRequest('POST', "/api/launch/$jeton/visiteur", [], $this->enTetesJoueur($this->client, 'Lea'));
            $this->assertResponseIsSuccessful();
        }
    }

    protected function tearDown(): void
    {
        try {
            static::getContainer()->get(EntityManagerInterface::class)->createQuery('DELETE FROM '.LaunchToken::class.' l WHERE l.token IN (:jetons)')
                ->setParameter('jetons', array_values($this->lancements))->execute();
            static::getContainer()->get(EntityManagerInterface::class)->clear();
            $this->retirerJeu('voyages-test');
            $this->retirerJeu('worldtrip');
        } finally {
            parent::tearDown();
        }
    }

    /** Appel de la partie solo de la mission `$groupe`, comme le jeu (lancement du voyage : sa configuration secrète). */
    private function appel(string $voyage, string $groupe, string $action, array $data = []): array
    {
        $url = 'create' === $action ? '/api/session/create' : '/api/session/'.rawurlencode($groupe).'/'.$action;
        $this->client->jsonRequest('POST', $url, $data + ['playerName' => 'Lea', 'launchToken' => $this->lancements[$voyage]], $this->enTetesJoueur($this->client, 'Lea'));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    private function commencer(string $voyage, string $mission, int $rang = 0): string
    {
        $groupe = "Mission {$this->s} $mission";
        $this->appel($voyage, $groupe, 'create', ['sessionId' => $groupe]);
        $this->appel($voyage, $groupe, 'start', ['variante' => $mission, 'epreuve' => "/destinations/0/missions/$rang/etapes"]);
        $this->assertResponseIsSuccessful();

        return $groupe;
    }

    private function repondre(string $voyage, string $groupe, int $etape, string $reponse): bool
    {
        return $this->appel($voyage, $groupe, 'verifier', ['reponse' => $reponse, 'element' => $etape])['juste'] ?? false;
    }

    /** Ce que le jeu envoie (`signalerFin()`) ; le navigateur peut mentir, le serveur reprend la partie. */
    private function fin(string $voyage, string $groupe): array
    {
        $this->client->jsonRequest('POST', "/api/launch/{$this->lancements[$voyage]}/events", ['type' => 'mission.terminee', 'payload' => [
            'groupe' => $groupe, 'joueur' => 'Lea', 'mission' => 'x', 'total' => 99, 'indices' => 0, 'termine' => true, 'activitesReussies' => 9,
        ]], $this->enTetesJoueur($this->client, 'Lea'));
        $this->assertResponseIsSuccessful();

        return json_decode((string) $this->client->getResponse()->getContent(), true)['gamification'];
    }

    /** @return list<int> */
    private static function points(array $gains): array
    {
        return array_column($gains['xp'], 'points');
    }

    /** @return list<string> */
    private static function medailles(array $gains): array
    {
        return array_map(static fn (array $m): string => $m['libelle'], $gains['medailles']);
    }

    /** Mission de Madeleine (#850) : 50 XP pour le mini-jeu réussi, aucun s'il est passé ; ce que déclare le navigateur est ignoré. */
    public function testMiniJeuReussiOuPasse(): void
    {
        foreach (['reussi' => [15, 50, 20], 'passe' => [15, 20]] as $issue => $points) {
            $groupe = $this->commencer('bordeaux', "lever-de-rideau-$issue", 2);
            $this->assertTrue($this->repondre('bordeaux', $groupe, 0, '2'));
            if ('reussi' === $issue) {
                $this->appel('bordeaux', $groupe, 'commencer', ['element' => 1]);
                static::getContainer()->get('clock')->sleep(30);
                $this->assertTrue($this->appel('bordeaux', $groupe, 'verifier', ['reponse' => true, 'element' => 1])['juste']);
            } else {
                $this->assertSame([1], $this->appel('bordeaux', $groupe, 'passer', ['elements' => [1]])['passes']);
            }
            $this->assertSame($points, self::points($this->fin('bordeaux', $groupe)), $issue);
        }
    }

    /** Mission du sonneur (#852) : deux questions, puis la tour, 50 XP réussie, aucun si elle est passée. */
    public function testTourDuSonneurReussieOuPassee(): void
    {
        foreach (['reussi' => [30, 50, 20], 'passe' => [30, 20]] as $issue => $points) {
            $groupe = $this->commencer('bordeaux', "jambes-du-sonneur-$issue", 4);
            $this->assertTrue($this->repondre('bordeaux', $groupe, 0, '2'));
            $this->assertTrue($this->repondre('bordeaux', $groupe, 1, '3'));
            if ('reussi' === $issue) {
                $this->appel('bordeaux', $groupe, 'commencer', ['element' => 2]);
                static::getContainer()->get('clock')->sleep(30);
                $this->assertTrue($this->appel('bordeaux', $groupe, 'verifier', ['reponse' => true, 'element' => 2])['juste']);
            } else {
                $this->assertSame([2], $this->appel('bordeaux', $groupe, 'passer', ['elements' => [2]])['passes']);
            }
            $this->assertSame($points, self::points($this->fin('bordeaux', $groupe)), $issue);
        }
    }

    /** Joué seul, un mini-jeu rapporte une fois par jour (#854) ; comme étape d'une mission, ses XP n'en dépendent pas, même le même jour. */
    public function testMiniJeuDUneMissionSansPlafondDuJour(): void
    {
        $this->chargerJeu('mini-jeux');
        try {
            $em = static::getContainer()->get(EntityManagerInterface::class);
            $entetes = $this->enTetesJoueur($this->client, 'Lea');
            foreach ([[50], []] as $points) {
                $seul = new LaunchToken($em->find(Interactif::class, '7a63da07-d8ff-4606-aec3-c19ce57dc792'));
                $em->persist($seul);
                $em->flush();
                $this->client->jsonRequest('POST', "/api/launch/{$seul->getToken()}/visiteur", [], $entetes);
                $this->client->jsonRequest('POST', "/api/launch/{$seul->getToken()}/events", ['type' => 'spectacle.reussi', 'payload' => ['spectacle' => 'lever-de-rideau']], $entetes);
                $this->assertSame($points, self::points(json_decode((string) $this->client->getResponse()->getContent(), true)['gamification']));
            }
            foreach (['un', 'deux'] as $fois) {
                $groupe = $this->commencer('bordeaux', "lever-de-rideau-$fois", 2);
                $this->assertTrue($this->repondre('bordeaux', $groupe, 0, '2'));
                $this->appel('bordeaux', $groupe, 'commencer', ['element' => 1]);
                static::getContainer()->get('clock')->sleep(30);
                $this->assertTrue($this->appel('bordeaux', $groupe, 'verifier', ['reponse' => true, 'element' => 1])['juste']);
                $this->assertSame([15, 50, 20], self::points($this->fin('bordeaux', $groupe)), $fois);
            }
        } finally {
            static::getContainer()->get(EntityManagerInterface::class)->clear();
            $this->retirerJeu('mini-jeux');
        }
    }

    public function testMissionDeRosaAvecDeuxIndicesPuisCelleDeMarcoSansIndice(): void
    {
        // Rosa, 3 étapes : deux indices au quiz, des erreurs (elles ne coûtent rien), puis tout juste
        $rosa = $this->commencer('marche', 'etal-de-rosa');
        $this->assertFalse($this->repondre('marche', $rosa, 0, '1'));
        $this->appel('marche', $rosa, 'indice', ['element' => 0]);
        $this->appel('marche', $rosa, 'indice', ['element' => 0]);
        $this->assertTrue($this->repondre('marche', $rosa, 0, '2'));
        $this->assertTrue($this->repondre('marche', $rosa, 1, '3'));
        $this->assertFalse($this->repondre('marche', $rosa, 2, 'marche/devant-citrons'));
        $this->assertTrue($this->repondre('marche', $rosa, 2, 'marche/pres-fontaine'));

        $gains = $this->fin('marche', $rosa);
        $this->assertSame([35], self::points($gains), 'max(10, 3 × 15 − 2 × 5) ; pas de bonus : 2 indices');
        $this->assertSame(['Première mission'], self::medailles($gains));

        // Marco (l'autre voyage), 2 étapes, sans indice : 30 + 20 de bonus, « Mission sans indice » ; « Première
        // mission » est unique, déjà gagnée
        $marco = $this->commencer('village', 'filet-de-marco');
        $this->assertTrue($this->repondre('village', $marco, 0, '2'));
        $this->assertFalse($this->repondre('village', $marco, 1, 'village/bout-ponton'));
        $this->assertTrue($this->repondre('village', $marco, 1, 'village/pres-filets'));

        $gains = $this->fin('village', $marco);
        $this->assertSame([30, 20], self::points($gains));
        $this->assertSame(['Mission sans indice'], self::medailles($gains));
        $this->assertSame(85, $gains['totalXp']);
    }

    /**
     * Compagnon de voyage (#484) : un personnage de la page, rien côté serveur. Le même parcours que Rosa ci-dessus
     * (deux indices, des erreurs), compagnon retiré du voyage (`compagnon.actif: false`) : mêmes XP, mêmes médailles.
     */
    public function testLesXpDUneMissionSontLesMemesSansCompagnon(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $jeu = $em->find(Interactif::class, self::ID);
        foreach ($em->getRepository(ParcoursInteractif::class)->findBy(['interactif' => $jeu]) as $placement) {
            if ('marche' === $placement->getEffectiveConfig()['destinations'][0]['scene']) {
                $placement->setConfig(['compagnon' => ['actif' => false, 'nom' => 'Lou']] + ($placement->getConfig() ?? []));
                $this->assertFalse($placement->getEffectiveConfig()['compagnon']['actif']);
            }
        }
        $em->flush();

        $rosa = $this->commencer('marche', 'etal-de-rosa');
        $this->assertFalse($this->repondre('marche', $rosa, 0, '1'));
        $this->appel('marche', $rosa, 'indice', ['element' => 0]);
        $this->appel('marche', $rosa, 'indice', ['element' => 0]);
        $this->assertTrue($this->repondre('marche', $rosa, 0, '2'));
        $this->assertTrue($this->repondre('marche', $rosa, 1, '3'));
        $this->assertFalse($this->repondre('marche', $rosa, 2, 'marche/devant-citrons'));
        $this->assertTrue($this->repondre('marche', $rosa, 2, 'marche/pres-fontaine'));

        $gains = $this->fin('marche', $rosa);
        $this->assertSame([35], self::points($gains), 'comme avec le compagnon : max(10, 3 × 15 − 2 × 5)');
        $this->assertSame(['Première mission'], self::medailles($gains));
    }

    /** Ce que le jeu envoie quand la dernière page de monuments d'une ville entre dans le carnet (`signalerMonuments()`). */
    private function monuments(int $decouverts, int $total, ?string $niveau, string $ville = 'marseille'): array
    {
        $type = 'marseille' === $ville ? 'monuments.decouverts' : "monuments.decouverts.$ville";
        $this->client->jsonRequest('POST', "/api/launch/{$this->lancements[$ville]}/events", ['type' => $type, 'payload' => [
            'scene' => $ville, 'decouverts' => $decouverts, 'total' => $total,
        ] + (null === $niveau ? [] : ['difficulte' => $niveau])], $this->enTetesJoueur($this->client, 'Lea'));
        $this->assertResponseIsSuccessful();

        return json_decode((string) $this->client->getResponse()->getContent(), true)['gamification'];
    }

    /**
     * Une médaille par niveau (#573) : les règles sur `monuments.decouverts` ne lisent que le niveau, borné par le serveur
     * (#477 : les autres données déclarées ne sont pas lues ; le jeu n'envoie l'événement qu'au compte complet). Une seule
     * fois par visiteur.
     */
    public function testLesMonumentsDonnentLaMedailleDuNiveauJoueUneSeuleFois(): void
    {
        $gains = $this->monuments(4, 4, 'decouverte');
        $this->assertSame(['Premiers pas à Marseille'], self::medailles($gains));
        $this->assertSame([], $gains['xp'], 'une médaille, pas d’XP');
        $this->assertSame([], $this->monuments(4, 4, 'decouverte')['medailles'], 'unique');

        // Puis tout le Vieux-Port en Explorateur
        $this->assertSame(['Marseille 1880'], self::medailles($this->monuments(8, 8, 'explorateur')));
        $this->assertSame([], $this->monuments(8, 8, 'explorateur')['medailles'], 'unique');
    }

    /** #557 : chaque ville a son événement ; les monuments de l'une ne donnent jamais la médaille de l'autre. */
    public function testLesMonumentsDeBordeauxDonnentLesMedaillesDeBordeaux(): void
    {
        $gains = $this->monuments(3, 3, 'decouverte', 'bordeaux');
        $this->assertSame(['Premiers pas à Bordeaux'], self::medailles($gains));
        $this->assertSame([], $gains['xp'], 'une médaille, pas d’XP');
        $this->assertSame(['Bordeaux 1880'], self::medailles($this->monuments(9, 9, 'explorateur', 'bordeaux')));
        $this->assertSame([], $this->monuments(9, 9, 'explorateur', 'bordeaux')['medailles'], 'unique');

        $this->assertSame(['Premiers pas à Marseille'], self::medailles($this->monuments(4, 4, 'decouverte')));
        $this->assertSame(['Marseille 1880'], self::medailles($this->monuments(8, 8, 'explorateur')));
    }

    /** #667 : Nantes a aussi son événement et ses deux médailles. */
    public function testLesMonumentsDeNantesDonnentLesMedaillesDeNantes(): void
    {
        $gains = $this->monuments(4, 4, 'decouverte', 'nantes');
        $this->assertSame(['Premiers pas à Nantes'], self::medailles($gains));
        $this->assertSame([], $gains['xp'], 'une médaille, pas d’XP');
        $this->assertSame(['Nantes 1880'], self::medailles($this->monuments(10, 10, 'explorateur', 'nantes')));
        $this->assertSame([], $this->monuments(10, 10, 'explorateur', 'nantes')['medailles'], 'unique');
    }

    /** #759 : Paris a trois niveaux, une médaille à chacun, une seule fois. */
    public function testLesMonumentsDeParisDonnentUneMedailleParNiveau(): void
    {
        foreach (['decouverte' => [5, 'Premiers pas à Paris'], 'explorateur' => [8, 'Paris se refait'], 'troisieme' => [10, 'Paris 1880']] as $niveau => [$nombre, $medaille]) {
            $gains = $this->monuments($nombre, $nombre, $niveau, 'paris');
            $this->assertSame([$medaille], self::medailles($gains), $niveau);
            $this->assertSame([], $gains['xp']);
            $this->assertSame([], $this->monuments($nombre, $nombre, $niveau, 'paris')['medailles'], "$niveau : unique");
        }
        // Le troisième niveau n'existe pas ailleurs : le serveur le borne à ceux que l'étape propose
        $this->assertNotContains('Paris 1880', self::medailles($this->monuments(8, 8, 'troisieme', 'la-rochelle')));
    }

    /** #868 : Lyon de même, quatre monuments nouveaux à chaque niveau. */
    public function testLesMonumentsDeLyonDonnentUneMedailleParNiveau(): void
    {
        foreach (['decouverte' => 'Premiers pas à Lyon', 'explorateur' => 'D\'une rive à l\'autre', 'troisieme' => 'Lyon 1880'] as $niveau => $medaille) {
            $gains = $this->monuments(4, 4, $niveau, 'lyon');
            $this->assertSame([$medaille], self::medailles($gains), $niveau);
            $this->assertSame([], $gains['xp']);
            $this->assertSame([], $this->monuments(4, 4, $niveau, 'lyon')['medailles'], "$niveau : unique");
        }
    }

    /** #724 : La Rochelle aussi ; trois monuments au premier niveau, huit au second. */
    public function testLesMonumentsDeLaRochelleDonnentLesMedaillesDeLaRochelle(): void
    {
        $gains = $this->monuments(3, 3, 'decouverte', 'la-rochelle');
        $this->assertSame(['Premiers pas à La Rochelle'], self::medailles($gains));
        $this->assertSame([], $gains['xp'], 'une médaille, pas d’XP');
        $this->assertSame(['La Rochelle 1880'], self::medailles($this->monuments(8, 8, 'explorateur', 'la-rochelle')));
        $this->assertSame([], $this->monuments(8, 8, 'explorateur', 'la-rochelle')['medailles'], 'unique');
    }

    public function testNiveauAbsentOuInconnuCeluiParDefaut(): void
    {
        $this->assertSame(['Premiers pas à Marseille'], self::medailles($this->monuments(8, 8, 'expert')));
        $this->assertSame([], $this->monuments(8, 8, null)['medailles'], 'même niveau, médaille déjà gagnée');
    }

    /**
     * Tout découvert en Explorateur, puis Découverte (#573) : aucune page nouvelle, le jeu n'envoie donc pas de second
     * `monuments.decouverts` (interactifs/worldtrip/tests/niveaux.test.js). Rien d'autre ne donne « Premiers pas à
     * Marseille » ; les missions de Découverte, elles, rapportent comme les autres.
     */
    public function testToutDecouvertEnExplorateurPuisDecouverteSansPremiersPas(): void
    {
        $this->assertSame(['Marseille 1880'], self::medailles($this->monuments(8, 8, 'explorateur')));

        $passeur = $this->commencer('marseille', 'passeur-de-1880-decouverte', 2);
        $this->assertTrue($this->repondre('marseille', $passeur, 0, '2'));
        $this->assertTrue($this->repondre('marseille', $passeur, 1, '2'));
        $gains = $this->fin('marseille', $passeur);
        $this->assertSame([30, 20], self::points($gains), '2 étapes, sans indice');
        $this->assertSame(['Première mission', 'Mission sans indice'], self::medailles($gains));

        // Trois indices par étape : le plancher de 10 XP n'est jamais percé
        $courses = $this->commencer('marseille', 'courses-decouverte', 3);
        foreach (['marseille/etal-delacroix', '2'] as $etape => $reponse) {
            for ($i = 0; $i < 3; ++$i) {
                $this->appel('marseille', $courses, 'indice', ['element' => $etape]);
                $this->assertResponseIsSuccessful();
            }
            $this->assertTrue($this->repondre('marseille', $courses, $etape, $reponse));
        }
        $gains = $this->fin('marseille', $courses);
        $this->assertSame([10], self::points($gains), 'max(10, 2 × 15 − 6 × 5)');
        $this->assertSame([], self::medailles($gains));
    }

    /** Nouvelle version sur un site déjà installé : médaille et règle ajoutées, l'ancienne règle gardée et signalée (#185, #573). */
    public function testMiseAJourDuManifesteAjouteLaMedailleEtSignaleLaRegleAReporter(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $jeu = $em->find(Interactif::class, self::ID);
        $regles = $jeu->getGamification();
        $ancienne = ['medaille' => 'Marseille 1880', 'evenement' => 'monuments.decouverts'];
        $regles['medailles'] = [...array_filter($regles['medailles'], static fn (array $r): bool => 'monuments.decouverts' !== $r['evenement']), $ancienne];
        $jeu->setGamification($regles)->setVersion('0.49.0');
        $em->flush();

        $manifeste = (string) file_get_contents(static::getContainer()->getParameter('kernel.project_dir').'/public/interactifs/'.self::ID.'/navinum.json');
        [$jeu, , $rapport] = static::getContainer()->get(ManifestImporter::class)->import($manifeste);
        $apres = array_column($jeu->getGamification()['medailles'], null, 'medaille');
        $this->assertSame("difficulte == 'decouverte'", $apres['Premiers pas à Marseille']['si']);
        $this->assertEmpty($apres['Marseille 1880']['si'] ?? null, 'réglage de l’admin jamais réécrit');
        $this->assertStringContainsString('Marseille 1880', implode("\n", $rapport['reglesNonAppliquees']));
    }

    public function testUneMissionPasFinieNeRapporteRien(): void
    {
        // Le navigateur prétend avoir fini (payload : termine, 99 étapes, aucun indice) : le serveur voit une étape sur trois
        $rosa = $this->commencer('marche', 'etal-de-rosa');
        $this->assertTrue($this->repondre('marche', $rosa, 0, '2'));

        $gains = $this->fin('marche', $rosa);
        $this->assertSame([], $gains['xp']);
        $this->assertSame([], $gains['medailles']);
    }
}
