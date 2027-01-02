<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\LogVisite;
use App\Entity\Medaille;
use App\Entity\ParcoursInteractif;
use App\Entity\Typologie;
use App\Entity\Visiteur;
use App\Entity\VisiteurMedaille;
use App\Entity\Xp;
use App\Portail\Niveaux;
use App\Portail\Portail;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** API du portail visiteur (#88) : catalogue, lancement d'une étape, progression du joueur. */
class PortailTest extends WebTestCase
{
    use DatabaseTestTrait;

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->retirerJeu();
        $this->chargerJeu();
    }

    protected function tearDown(): void
    {
        $this->retirerJeu();
        parent::tearDown();
    }

    private function json(string $methode, string $url, array $donnees = [], ?string $jeton = null): array
    {
        $this->client->jsonRequest($methode, $url, $donnees, $jeton ? ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton] : []);
        $r = $this->client->getResponse();

        return ['status' => $r->getStatusCode(), 'body' => json_decode((string) $r->getContent(), true)];
    }

    /** @return array<string, mixed> l'exposition du jeu de test dans le catalogue */
    private function expositionDeTest(): array
    {
        $catalogue = $this->json('GET', '/api/portail/catalogue')['body'];
        $trouvees = array_values(array_filter($catalogue['expositions'], static fn ($e) => 'Exposition de test' === $e['libelle']));
        $this->assertCount(1, $trouvees);

        return $trouvees[0];
    }

    public function testCatalogue(): void
    {
        $expo = $this->expositionDeTest();
        $this->assertResponseIsSuccessful();
        $this->assertResponseHeaderSame('Cache-Control', 'max-age=60, public');
        $this->assertMatchesRegularExpression('#^https?://[^/]+/medias/#', $expo['image'], 'adresse absolue');
        $this->assertSame('Musée de test (jeu minimal)', $expo['organisateur']);
        $this->assertSame('Parcours découverte (test)', $expo['parcours'][0]['libelle']);
        $etape = $expo['parcours'][0]['etapes'][0];
        $this->assertSame('Quiz multi-joueurs', $etape['interactif']['libelle']);
        $this->assertTrue($etape['lancable']);
        // Présentation de l'interactif au visiteur (#317) : texte court, texte complet (du manifeste), images
        $this->assertArrayHasKey('synopsis', $etape['interactif']);
        $this->assertStringStartsWith('Choisis un thème', (string) $etape['interactif']['description']);
        $this->assertIsList($etape['interactif']['images']);

        // Exposition terminée : masquée
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->getRepository(Exposition::class)->findOneBy(['libelle' => 'Exposition de test'])->setEndAt(new \DateTime('-1 day'));
        $em->flush();
        $catalogue = $this->json('GET', '/api/portail/catalogue')['body'];
        $this->assertNotContains('Exposition de test', array_column($catalogue['expositions'], 'libelle'));
    }

    public function testLancerUneEtape(): void
    {
        $etapeId = $this->expositionDeTest()['parcours'][0]['etapes'][0]['id'];

        $sans = $this->json('POST', "/api/portail/etapes/$etapeId/lancer");
        $this->assertSame(201, $sans['status']);
        $this->assertMatchesRegularExpression('#^https?://[^/]+/interactifs/[0-9a-f-]{36}/index\.html\?nv=[a-f0-9]{48}$#', $sans['body']['url']);

        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Léa']);
        $avec = $this->json('POST', "/api/portail/etapes/$etapeId/lancer", [], $invite['body']['token']);
        $jeton = substr($avec['body']['url'], -48);
        $lancement = static::getContainer()->get(EntityManagerInterface::class)->getRepository(LaunchToken::class)->findOneBy(['token' => $jeton]);
        $this->assertSame($invite['body']['visiteur']['id'], $lancement->getVisiteur()->getId()->toRfc4122(), 'partie rattachée au joueur');
        $this->assertSame($etapeId, $lancement->getParcoursInteractif()->getId()->toRfc4122());

        // En-tête des jeux (#704) : titre de l'étape et adresse de sa page, où ramène le retour
        $etape = $this->json('GET', '/api/launch/'.$jeton)['body']['etape'];
        $this->assertSame([$etapeId, Portail::titre($lancement->getParcoursInteractif())], [$etape['id'], $etape['titre']]);
        $this->assertStringStartsWith('/expositions/', $etape['adresse']);
        $this->client->request('GET', $etape['adresse']);
        $this->assertResponseIsSuccessful();

        foreach (['00000000-0000-0000-0000-000000000000', 'pas-un-uuid'] as $inconnu) {
            $r = $this->json('POST', "/api/portail/etapes/$inconnu/lancer");
            $this->assertSame([404, 'INTROUVABLE'], [$r['status'], $r['body']['code']]);
        }
    }

    /** #611 : un parcours partagé entre plusieurs expositions ; le jeu ramène à celle où se trouve le visiteur. */
    public function testLancementGardeLExpositionDuVisiteur(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $premiere = $em->getRepository(Exposition::class)->findOneBy(['libelle' => 'Exposition de test'])->setOrdre(1);
        $parcours = $premiere->getParcours()->first();
        $seconde = (new Exposition())->setLibelle('Seconde (test 611)')->setOrdre(2);
        $troisieme = (new Exposition())->setLibelle('Troisième (test 611)')->setOrdre(3);
        $etrangere = (new Exposition())->setLibelle('Étrangère (test 611)')->setOrdre(0);
        array_map($em->persist(...), [$seconde, $troisieme, $etrangere]);
        $parcours->addExposition($troisieme)->addExposition($seconde);
        $em->flush();
        $etape = $parcours->getParcoursInteractifs()->first()->getId()->toRfc4122();
        $ids = array_map(static fn (Exposition $e) => $e->getId()->toRfc4122(), ['1' => $premiere, '2' => $seconde, '3' => $troisieme, 'autre' => $etrangere]);
        // Exposition gardée avec le lancement : celle du contexte du jeu (retour, présence) et du journal (statistiques)
        $ou = function (array $corps) use ($etape, $ids): string {
            $r = $this->json('POST', "/api/portail/etapes/$etape/lancer", $corps);
            $this->assertSame(201, $r['status']);
            $jeton = substr($r['body']['url'], -48);
            $contexte = $this->json('GET', "/api/launch/$jeton")['body']['exposition']['id'];
            $log = $this->json('POST', "/api/launch/$jeton/events", ['type' => 'partie.started'])['body']['logVisite'];
            $journal = static::getContainer()->get(EntityManagerInterface::class)->find(LogVisite::class, $log)->getExposition()->getId()->toRfc4122();
            $this->assertSame($contexte, $journal);

            return (string) array_search($contexte, $ids, true);
        };
        $finir = static function (string ...$finies) use ($em, $ids): void {
            foreach ($finies as $n) {
                $em->find(Exposition::class, $ids[$n])->setEndAt(new \DateTime('-1 day'));
            }
            $em->flush();
            $em->clear();
        };

        try {
            $this->assertSame('2', $ou(['exposition' => $ids['2']]), 'celle où se trouve le visiteur');
            $this->assertSame('3', $ou(['exposition' => $ids['3']]));
            $this->assertSame('1', $ou([]), 'sans exposition : la première, dans l\'ordre du portail');
            foreach ([$ids['autre'], '00000000-0000-0000-0000-000000000000', 'pas-un-uuid', ['x'], 12] as $refusee) {
                $this->assertSame('1', $ou(['exposition' => $refusee]), 'étrangère au parcours, inconnue ou illisible : ignorée');
            }
            $finir('1');
            $this->assertSame('2', $ou([]), 'jamais une exposition terminée s\'il en reste une ouverte');
            $this->assertSame('2', $ou(['exposition' => $ids['1']]), 'même demandée');
            $this->assertSame('3', $ou(['exposition' => $ids['3']]));
            $finir('2', '3');
            $this->assertSame('1', $ou([]), 'toutes terminées : la première (essai depuis l\'admin)');
        } finally {
            // La base de test n'est pas vidée entre deux tests
            $em->clear();
            $em->createQuery('DELETE FROM '.LaunchToken::class.' t WHERE t.exposition IN (:ids)')->setParameter('ids', array_values($ids), ArrayParameterType::STRING)->execute();
            $em->createQuery('DELETE FROM '.LogVisite::class.' l WHERE l.exposition IN (:ids)')->setParameter('ids', array_values($ids), ArrayParameterType::STRING)->execute();
            foreach (['2', '3', 'autre'] as $n) {
                $exposition = $em->find(Exposition::class, $ids[$n]);
                foreach ($exposition->getParcours()->toArray() as $p) {
                    $p->removeExposition($exposition);
                }
                $em->remove($exposition);
            }
            $em->flush();
        }
    }

    /** #173 : interactif ouvert directement (sans ?nv=) → lancement créé à la volée pour remettre le joueur. */
    public function testLancerUnInteractifOuvertDirectement(): void
    {
        $etape = $this->expositionDeTest()['parcours'][0]['etapes'][0];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $interactifId = $em->find(ParcoursInteractif::class, $etape['id'])->getInteractif()->getId()->toRfc4122();

        $sans = $this->json('POST', "/api/portail/interactifs/$interactifId/lancer");
        $this->assertSame([401, 'NON_IDENTIFIE'], [$sans['status'], $sans['body']['code']], 'joueur obligatoire');

        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Noé']);
        $r = $this->json('POST', "/api/portail/interactifs/$interactifId/lancer", [], $invite['body']['token']);
        $this->assertSame(201, $r['status']);
        $this->assertMatchesRegularExpression('#^https?://[^/]+/interactifs/'.$interactifId.'/index\.html\?nv=[a-f0-9]{48}$#', $r['body']['url']);
        $lancement = $em->getRepository(LaunchToken::class)->findOneBy(['token' => substr($r['body']['url'], -48)]);
        $this->assertSame($invite['body']['visiteur']['id'], $lancement->getVisiteur()->getId()->toRfc4122(), 'joueur remis à l\'interactif');
        $this->assertNull($lancement->getParcoursInteractif(), 'sans étape');

        // L'interactif récupère le joueur par son lancement
        $contexte = $this->json('GET', '/api/launch/'.$lancement->getToken());
        $this->assertSame(200, $contexte['status']);
        $this->assertSame('Noé', $contexte['body']['visiteur']['pseudo'] ?? null);
        $this->assertNull($contexte['body']['etape'], 'sans étape, l\'en-tête prend le nom de l\'interactif (#704)');
        $this->assertFalse($contexte['body']['apercu'], 'sans étape non plus, un visiteur n\'a jamais les outils d\'essai (#619)');

        foreach (['00000000-0000-0000-0000-000000000000', 'pas-un-uuid'] as $inconnu) {
            $r = $this->json('POST', "/api/portail/interactifs/$inconnu/lancer", [], $invite['body']['token']);
            $this->assertSame([404, 'INTROUVABLE'], [$r['status'], $r['body']['code']]);
        }
    }

    /** Profil (#603) : médailles obtenues d'abord, puis celles à gagner dans les expositions ouvertes, avec la façon de les gagner. */
    public function testMedaillesObtenuesEtAGagner(): void
    {
        $this->assertSame([401, 'NON_IDENTIFIE'], [($r = $this->json('GET', '/api/visiteur/moi/medailles'))['status'], $r['body']['code']]);

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $ouverte = $em->getRepository(Exposition::class)->findOneBy(['libelle' => 'Exposition de test']);
        $quiz = $ouverte->getParcours()->first()->getParcoursInteractifs()->first()->getInteractif();
        $fermee = (new Exposition())->setLibelle('Exposition finie (test)')->setEndAt(new \DateTime('-1 day'));
        $ailleurs = (new Interactif())->setLibelle('Jeu sans parcours (test)');
        $em->persist($fermee);
        $em->persist($ailleurs);
        $s = bin2hex(random_bytes(3));
        $medaille = static function (string $nom, ?Exposition $e = null, ?Interactif $i = null, ?string $condition = 'Condition.') use ($em, $s): Medaille {
            $m = (new Medaille())->setLibelle("$nom $s")->setDescription("Description $nom.")->setConditionObtention($condition)->setExposition($e)->setInteractif($i);
            $em->persist($m);

            return $m;
        };
        $duJeu = $medaille('Du jeu', null, $quiz);
        $medaille('De l\'exposition', $ouverte);
        $medaille('Du musée');
        $medaille('Du musée, sans condition', condition: null);
        $medaille('Exposition finie', $fermee, $quiz);
        $medaille('Jeu ailleurs', null, $ailleurs);
        $citee = $medaille('Citée');
        $ancienne = $medaille('Ancienne', $fermee);
        $commune = $medaille('Commune'); // citée par deux jeux (#502) : aucun n'est nommé
        $regles = $quiz->getGamification();
        $quiz->setGamification(['attribuables' => [$citee->getLibelle(), $commune->getLibelle()]] + ($regles ?? []));
        $second = (new Interactif())->setLibelle("Second jeu $s")->setGamification(['attribuables' => [$commune->getLibelle()]]);
        $em->persist($second);
        $em->persist($ouverte->getParcours()->first()->addInteractif($second));

        $em->flush();
        [$quizId, $quizNom, $duJeuId, $ancienneId] = [$quiz->getId(), $quiz->getLibelle(), $duJeu->getId(), $ancienne->getId()];

        // Un appel vide l'EntityManager : on relit ce dont on a besoin
        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Léa'])['body'];
        $joueur = $em->find(Visiteur::class, $invite['visiteur']['id']);
        foreach ([[$ancienneId, '-2 days'], [$duJeuId, '-1 day'], [$ancienneId, '-3 days']] as [$m, $quand]) {
            $em->persist($vm = (new VisiteurMedaille())->setVisiteur($joueur)->setMedaille($em->find(Medaille::class, $m))->setConnection('test'));
            $em->flush();
            $em->createQuery('UPDATE '.VisiteurMedaille::class.' v SET v.createdAt = :quand WHERE v.id = :id')
                ->setParameter('quand', new \DateTimeImmutable($quand))->setParameter('id', $vm->getId(), 'uuid')->execute();
        }
        $em->clear();

        $lire = function (string $jeton) use ($s): array {
            $r = $this->json('GET', '/api/visiteur/moi/medailles', [], $jeton);
            $this->assertSame(200, $r['status']);
            $nommees = array_filter($r['body']['medailles'], static fn ($m) => str_ends_with($m['libelle'], $s));

            return array_combine(array_map(static fn ($m) => substr($m['libelle'], 0, -7), $nommees), $nommees);
        };
        $medailles = $lire($invite['token']);
        $this->assertSame(['Du jeu', 'Ancienne'], \array_slice(array_keys($medailles), 0, 2), 'obtenues d\'abord, la plus récente en tête, chacune une fois');
        $this->assertEqualsCanonicalizing(['Du jeu', 'Ancienne', 'De l\'exposition', 'Du musée', 'Citée', 'Commune'], array_keys($medailles), 'ni exposition finie, ni jeu sans parcours, ni médaille sans condition écrite');
        $this->assertSame('Du musée', array_key_last($medailles), 'celles du musée en dernier');
        $this->assertSame([true, true, false, null], [$medailles['Du jeu']['obtenue'], \is_string($medailles['Du jeu']['obtenueLe']), $medailles['Citée']['obtenue'], $medailles['Citée']['obtenueLe']]);
        $this->assertNull($medailles['Commune']['interactif'], 'commune à plusieurs jeux');
        $this->assertSame(['Condition.', $quizNom, null], [$medailles['Citée']['condition'], $medailles['Citée']['interactif'], $medailles['Citée']['exposition']]);
        $this->assertSame([null, 'Exposition de test'], [$medailles['De l\'exposition']['interactif'], $medailles['De l\'exposition']['exposition']]);

        // Un autre joueur ne voit pas les médailles du premier comme obtenues, ni celle d'une exposition finie
        $autre = $lire($this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Tom'])['body']['token']);
        $this->assertArrayNotHasKey('Ancienne', $autre);
        $this->assertSame([false], array_values(array_unique(array_column($autre, 'obtenue'))));

        // La base de test n'est pas vidée entre deux tests : rien ne doit rester
        $em->clear();
        $em->createQuery('DELETE FROM '.Medaille::class.' m WHERE m.libelle LIKE :s')->setParameter('s', '%'.$s)->execute();
        foreach ([[Exposition::class, 'Exposition finie (test)'], [Interactif::class, 'Jeu sans parcours (test)'], [Interactif::class, "Second jeu $s"]] as [$classe, $libelle]) {
            $em->remove($em->getRepository($classe)->findOneBy(['libelle' => $libelle]));
        }
        $em->find(Interactif::class, $quizId)->setGamification($regles);
        $em->flush();
    }

    /** #641 : une médaille qu'aucun jeu du portail ne peut donner n'est pas proposée ; déjà obtenue, elle reste affichée. */
    public function testMedaillesAGagnerSeulementSiUneReglePeutLesDonner(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $parcours = $em->getRepository(Exposition::class)->findOneBy(['libelle' => 'Exposition de test'])->getParcours()->first();
        $s = bin2hex(random_bytes(3));
        $regle = static fn (string $nom, ?string $si = null, string $evenement = 'jeu.fini'): array => ['medaille' => "$nom $s", 'evenement' => $evenement] + (null === $si ? [] : ['si' => $si]);
        $niveaux = ['type' => 'object', 'properties' => [], 'x-navinum' => ['difficultes' => ['niveaux' => [['id' => 'facile', 'nom' => 'Facile'], ['id' => 'expert', 'nom' => 'Expert']]]]];
        $jeu = static function (string $nom, array $gamification, ?array $schema = null, bool $surLePortail = true) use ($em, $parcours, $s): Interactif {
            $em->persist($i = (new Interactif())->setLibelle("$nom $s")->setGamification($gamification)->setVariable(null === $schema ? null : json_encode($schema)));
            if ($surLePortail) {
                $em->persist($parcours->addInteractif($i));
            }

            return $i;
        };
        // Résultats calculés dans le navigateur : aucun événement contrôlé
        $declaratif = $jeu('Déclaratif', ['medailles' => [
            $regle('Impossible', 'victoire'), $regle('Impossible, obtenue', 'rang == 1'), $regle('Fixe'), $regle('Niveau, sans niveaux', "difficulte == 'facile'"),
            $regle('Deux jeux', 'victoire'), $regle('Au musée, impossible', 'victoire'), $regle('Demandée', 'victoire'),
        ], 'attribuables' => ["Demandée $s"]]);
        $jeu('Contrôlé', ['medailles' => [$regle('Deux jeux', 'victoire'), $regle('Niveau', "difficulte == 'facile'", 'lieu.vu')], 'scoreSession' => ['jeu.*']], $niveaux);
        $jeu('Hors portail', ['medailles' => [$regle('Jeu hors portail', 'victoire')], 'scoreSession' => ['jeu.*']], surLePortail: false);
        foreach (['Impossible', 'Impossible, obtenue', 'Fixe', 'Niveau, sans niveaux', 'Demandée', 'Non citée'] as $nom) {
            $em->persist((new Medaille())->setLibelle("$nom $s")->setInteractif($declaratif));
        }
        foreach (['Deux jeux', 'Niveau', 'Au musée, impossible', 'Jeu hors portail'] as $nom) {
            $em->persist((new Medaille())->setLibelle("$nom $s")->setConditionObtention('Condition.'));
        }
        $em->flush();

        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Léa'])['body'];
        $em->persist((new VisiteurMedaille())->setVisiteur($em->find(Visiteur::class, $invite['visiteur']['id']))
            ->setMedaille($em->getRepository(Medaille::class)->findOneBy(['libelle' => "Impossible, obtenue $s"]))->setConnection('test'));
        $em->flush();
        $em->clear();

        $medailles = array_filter($this->json('GET', '/api/visiteur/moi/medailles', [], $invite['token'])['body']['medailles'], static fn ($m) => str_ends_with($m['libelle'], $s));
        $parNom = array_combine(array_map(static fn ($m) => substr($m['libelle'], 0, -7), $medailles), $medailles);
        try {
            $this->assertEqualsCanonicalizing(['Impossible, obtenue', 'Fixe', 'Demandée', 'Non citée', 'Deux jeux', 'Niveau'], array_keys($parNom));
            $this->assertSame('Impossible, obtenue', array_key_first($parNom));
            $this->assertSame([true, "Déclaratif $s"], [$parNom['Impossible, obtenue']['obtenue'], $parNom['Impossible, obtenue']['interactif']]);
            $this->assertSame("Contrôlé $s", $parNom['Deux jeux']['interactif'], 'le jeu qui peut la donner, pas l\'autre');
        } finally {
            // La base de test n'est pas vidée entre deux tests : rien ne doit rester
            $em->clear();
            $em->createQuery('DELETE FROM '.Medaille::class.' m WHERE m.libelle LIKE :s')->setParameter('s', '%'.$s)->execute();
            foreach (['Déclaratif', 'Contrôlé', 'Hors portail'] as $nom) {
                $em->remove($em->getRepository(Interactif::class)->findOneBy(['libelle' => "$nom $s"]));
            }
            $em->flush();
        }
    }

    public function testProgression(): void
    {
        $this->assertSame(401, $this->json('GET', '/api/visiteur/moi/progression')['status']);

        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Tom']);
        $jetonJoueur = $invite['body']['token'];
        $vide = $this->json('GET', '/api/visiteur/moi/progression', [], $jetonJoueur)['body'];
        $this->assertSame([0, 1, 0, 0, null], [$vide['totalXp'], $vide['niveau']['numero'], $vide['medailles'], $vide['etapesJouees'], $vide['reprendre']]);
        $this->assertSame([], $vide['xpParTypologie']);

        $etapeId = $this->expositionDeTest()['parcours'][0]['etapes'][0]['id'];
        $jouer = function (bool $terminer, int $score) use ($etapeId, $jetonJoueur): void {
            $url = $this->json('POST', "/api/portail/etapes/$etapeId/lancer", [], $jetonJoueur)['body']['url'];
            $lancement = substr($url, -48);
            $this->json('POST', "/api/launch/$lancement/events", ['type' => 'partie.started', 'payload' => []]);
            if ($terminer) {
                $this->json('POST', "/api/launch/$lancement/events", ['type' => 'partie.completed', 'payload' => ['score' => $score]]);
            }
        };

        // Partie commencée, pas finie : à reprendre
        $jouer(false, 0);
        $p = $this->json('GET', '/api/visiteur/moi/progression', [], $jetonJoueur)['body'];
        $this->assertSame('en_cours', $p['etapes'][$etapeId]['etat']);
        $this->assertSame($etapeId, $p['reprendre']['etape']);

        // Un vrai score de 0 reste un score (#855) : seul un jeu qui n'en envoie pas n'a pas de meilleur score
        $jouer(true, 0);
        $p = $this->json('GET', '/api/visiteur/moi/progression', [], $jetonJoueur)['body'];
        $this->assertSame(['termine', 0], [$p['etapes'][$etapeId]['etat'], $p['etapes'][$etapeId]['meilleurScore']]);

        // Partie terminée ensuite : plus rien à reprendre, meilleur score retenu
        $jouer(true, 7);
        $jouer(true, 4);
        $p = $this->json('GET', '/api/visiteur/moi/progression', [], $jetonJoueur)['body'];
        $this->assertSame(['termine', 7, 4], [$p['etapes'][$etapeId]['etat'], $p['etapes'][$etapeId]['meilleurScore'], $p['etapes'][$etapeId]['parties']]);
        $this->assertSame(1, $p['etapesJouees']);
        $this->assertNull($p['reprendre']);
    }

    /** #882 : la dernière partie d'un jeu compte, même s'il a déjà été fini ; elle ne cache pas celle d'un autre jeu. */
    public function testReprendreUnJeuDejaFini(): void
    {
        $jeton = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Ana'])['body']['token'];
        $a = $this->expositionDeTest()['parcours'][0]['etapes'][0]['id'];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $etape = $em->find(ParcoursInteractif::class, $a);
        $em->persist($seconde = new ParcoursInteractif($etape->getParcours(), $etape->getInteractif()));
        $em->flush();
        $b = (string) $seconde->getId();
        // Une partie par lancement, aux heures données (minutes avant maintenant ; null : pas finie)
        $jouer = function (string $etape, int $debut, ?int $fin) use ($jeton): void {
            $lancement = substr($this->json('POST', "/api/portail/etapes/$etape/lancer", [], $jeton)['body']['url'], -48);
            $this->json('POST', "/api/launch/$lancement/events", ['type' => null === $fin ? 'partie.started' : 'partie.completed', 'payload' => []]);
            $this->assertResponseIsSuccessful();
            static::getContainer()->get(EntityManagerInterface::class)->getConnection()->executeStatement(
                'UPDATE log_visite SET start_at = :debut, end_at = :fin WHERE connection = :c',
                ['debut' => date('Y-m-d H:i:s', time() - 60 * $debut), 'fin' => null === $fin ? null : date('Y-m-d H:i:s', time() - 60 * $fin), 'c' => 'launch:'.substr($lancement, 0, 16)],
            );
        };
        $progression = fn (): array => $this->json('GET', '/api/visiteur/moi/progression', [], $jeton)['body'];

        $jouer($b, 300, null);      // B interrompu
        $jouer($a, 250, null);      // A interrompu, puis rejoué et fini : ne cache plus B
        $jouer($a, 200, 190);
        $this->assertSame($b, $progression()['reprendre']['etape']);

        $jouer($a, 100, null);      // A, déjà fini, relancé puis interrompu : le plus récent
        $p = $progression();
        $this->assertSame([$a, 'termine', 3], [$p['reprendre']['etape'], $p['etapes'][$a]['etat'], $p['etapes'][$a]['parties']]);

        $jouer($b, 350, 50);        // B fini après son dernier lancement, dans un autre onglet : plus à reprendre
        $jouer($a, 40, 30);         // A fini pour de bon
        $this->assertNull($progression()['reprendre']);
    }

    /** #150 : XP du joueur par typologie (bandeau des interactifs), du plus grand au plus petit. */
    public function testXpParTypologie(): void
    {
        $invite = $this->json('POST', '/api/visiteur/invite', ['pseudo' => 'Zoé']);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $visiteur = $em->find(Visiteur::class, $invite['body']['visiteur']['id']);
        $s = bin2hex(random_bytes(3));
        $art = (new Typologie())->setLibelle('Art '.$s);
        $science = (new Typologie())->setLibelle('Science '.$s);
        $em->persist($art);
        $em->persist($science);
        foreach ([[$art, 10], [$science, 40], [$art, 5]] as [$typologie, $points]) {
            $em->persist((new Xp())->setVisiteur($visiteur)->setTypologie($typologie)->setScore($points));
        }
        $em->flush();

        $p = $this->json('GET', '/api/visiteur/moi/progression', [], $invite['body']['token'])['body'];
        $this->assertSame([['typologie' => 'Science '.$s, 'points' => 40], ['typologie' => 'Art '.$s, 'points' => 15]], $p['xpParTypologie']);
        $this->assertSame(55, $p['totalXp']);
    }

    /** @return iterable<array{int, int, int}> */
    public static function niveaux(): iterable
    {
        yield 'débutant' => [0, 1, 0];
        yield 'à mi-chemin du niveau 2' => [25, 1, 50];
        yield 'niveau 2 tout juste' => [50, 2, 0];
        yield 'niveau 3' => [240, 3, 60];
        yield 'dernier niveau' => [20000, \count(Niveaux::PALIERS), 100];
    }

    #[DataProvider('niveaux')]
    public function testNiveaux(int $xp, int $numero, int $pourcentage): void
    {
        $niveau = Niveaux::pour($xp);
        $this->assertSame([$numero, $pourcentage], [$niveau['numero'], $niveau['pourcentage']]);
    }
}
