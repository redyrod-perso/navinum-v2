<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Medaille;
use App\Entity\Parcours;
use App\Entity\VisiteurMedaille;
use App\Entity\Xp;
use App\Gamification\GamificationService;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/** Gamification : valeurs contrôlées d'une fin de partie → XP et médailles selon les règles de l'interactif. */
class GamificationTest extends WebTestCase
{
    private KernelBrowser $client;
    private EntityManagerInterface $em;
    private string $suffix;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->em = $this->client->getContainer()->get(EntityManagerInterface::class);
        $this->suffix = bin2hex(random_bytes(3));
    }

    /** @return array{0: string, 1: string} [jeton de lancement, jeton visiteur] */
    private function partie(bool $identifie = true): array
    {
        $sansFaute = 'Sans faute '.$this->suffix;
        $this->em->persist((new Medaille())->setLibelle($sansFaute)->setIsUnique(true));
        $quiz = (new Interactif())->setLibelle('Quiz gamifié '.$this->suffix)->setGamification([
            'xp' => [
                ['evenement' => 'quiz.completed', 'points' => 'score * 10', 'typologie' => 'Joueur '.$this->suffix],
                ['evenement' => 'quiz.completed', 'points' => '5'],
            ],
            'medailles' => [
                ['medaille' => $sansFaute, 'evenement' => 'quiz.completed', 'si' => 'score == total'],
                ['medaille' => 'Médaille inexistante', 'evenement' => 'quiz.completed'],
            ],
            'attribuables' => [$sansFaute, 'Explorateur '.$this->suffix, 'Médaille inexistante'],
        ]);
        $this->em->persist((new Medaille())->setLibelle('Explorateur '.$this->suffix)->setIsUnique(false));
        $this->em->persist((new Medaille())->setLibelle('Réservée '.$this->suffix)->setIsUnique(true));
        $parcours = (new Parcours())->setLibelle('Parcours gamifié '.$this->suffix);
        $token = new LaunchToken($quiz, $parcours->addInteractif($quiz));
        foreach ([$quiz, $parcours, $token] as $e) {
            $this->em->persist($e);
        }
        $this->em->flush();

        $visiteurToken = '';
        if ($identifie) {
            $this->client->jsonRequest('POST', '/api/visiteur/invite', ['pseudo' => 'Joueur '.$this->suffix]);
            $visiteurToken = json_decode($this->client->getResponse()->getContent(), true)['token'];
            $this->client->jsonRequest('POST', '/api/launch/'.$token->getToken().'/visiteur', [], ['HTTP_AUTHORIZATION' => 'Bearer '.$visiteurToken]);
            $this->assertResponseIsSuccessful();
        }

        return [$token->getToken(), $visiteurToken];
    }

    /**
     * Fin de partie dont `$valeurs` sont les valeurs contrôlées par le serveur : seules celles-ci comptent pour les
     * récompenses (#477 ; contrôle des valeurs par l'API : RecompensesControleesTest, SessionScoreTest).
     */
    private function evenement(string $launch, array $valeurs): array
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->clear(); // le client a redémarré le noyau : entités relues dans le conteneur courant
        $token = $em->getRepository(LaunchToken::class)->findOneBy(['token' => $launch]);

        return ['gamification' => static::getContainer()->get(GamificationService::class)->apply(
            $token->getInteractif(), $token->getVisiteur(), 'quiz.completed', $valeurs, 'launch:'.substr($launch, 0, 16),
        )];
    }

    public function testPartieParfaiteRapporteXpEtMedaille(): void
    {
        [$launch] = $this->partie();
        $result = $this->evenement($launch, ['score' => 3, 'total' => 3])['gamification'];

        $this->assertSame([
            ['typologie' => 'Joueur '.$this->suffix, 'points' => 30],
            ['typologie' => 'Général', 'points' => 5],
        ], $result['xp']);
        $this->assertSame(['Sans faute '.$this->suffix], array_column($result['medailles'], 'libelle'));
        $this->assertSame(35, $result['totalXp']);

        // La médaille inexistante est ignorée sans erreur ; XP enregistrés en base
        $this->assertCount(2, $this->em->getRepository(Xp::class)->findBy(['score' => [30, 5], 'visiteur' => $this->visiteurDe($launch)]));
    }

    /** #602 : au retour sur le portail, ce que cette partie a rapporté à ce joueur, et rien d'autre. */
    public function testGainsDUnePartieDansLaProgression(): void
    {
        [$launch, $jeton] = $this->partie();
        $progression = function (string $jeton, string $requete = ''): array {
            $this->client->jsonRequest('GET', '/api/visiteur/moi/progression'.$requete, [], ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton]);
            $this->assertResponseIsSuccessful();

            return json_decode($this->client->getResponse()->getContent(), true);
        };
        $rien = ['xp' => 0, 'medailles' => []];
        $this->assertSame($rien, $progression($jeton, '?lancement='.$launch)['gains'], 'partie sans gain');

        $this->evenement($launch, ['score' => 3, 'total' => 3]);
        $p = $progression($jeton, '?lancement='.$launch);
        $this->assertSame([35, 35], [$p['totalXp'], $p['gains']['xp']]);
        $this->assertSame([['libelle' => 'Sans faute '.$this->suffix, 'description' => null, 'image' => null]], $p['gains']['medailles']);

        // Rejouée dans la même page : les gains de ce lancement s'ajoutent, la médaille unique reste seule
        $this->evenement($launch, ['score' => 2, 'total' => 3]);
        $gains = $progression($jeton, '?lancement='.$launch)['gains'];
        $this->assertSame([60, 1], [$gains['xp'], \count($gains['medailles'])]);

        $this->assertSame($rien, $progression($jeton, '?lancement='.str_repeat('0', 48))['gains'], 'autre partie');
        foreach (['', '?lancement=', '?lancement=pas-un-jeton', '?lancement='.substr($launch, 0, 16)] as $requete) {
            $this->assertArrayNotHasKey('gains', $progression($jeton, $requete), $requete);
        }
        $this->client->jsonRequest('GET', '/api/visiteur/moi/progression?lancement[]='.$launch, [], ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton]);
        $this->assertResponseStatusCodeSame(400, 'pas une chaîne');

        // Les gains d'un autre joueur ne se lisent pas avec son lancement
        $this->client->jsonRequest('POST', '/api/visiteur/invite', ['pseudo' => 'Autre '.$this->suffix]);
        $autre = json_decode($this->client->getResponse()->getContent(), true)['token'];
        $this->assertSame($rien, $progression($autre, '?lancement='.$launch)['gains']);
    }

    public function testMedailleUniqueAttribueeUneSeuleFois(): void
    {
        [$launch] = $this->partie();
        $this->evenement($launch, ['score' => 3, 'total' => 3]);
        $second = $this->evenement($launch, ['score' => 3, 'total' => 3])['gamification'];

        $this->assertSame([], $second['medailles'], 'déjà obtenue');
        $this->assertSame(70, $second['totalXp'], 'les XP, eux, se cumulent');
        $medaille = $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Sans faute '.$this->suffix]);
        $this->assertCount(1, $this->em->getRepository(VisiteurMedaille::class)->findBy(['medaille' => $medaille]));
    }

    public function testConditionNonRemplie(): void
    {
        [$launch] = $this->partie();
        $result = $this->evenement($launch, ['score' => 2, 'total' => 3])['gamification'];
        $this->assertSame([], $result['medailles']);
        $this->assertSame(25, $result['totalXp']);
    }

    public function testRienSansVisiteurIdentifie(): void
    {
        [$launch] = $this->partie(identifie: false);
        $this->assertNull($this->evenement($launch, ['score' => 3, 'total' => 3])['gamification']);
    }

    private function visiteurDe(string $launch): \App\Entity\Visiteur
    {
        $this->em->clear();

        return $this->em->getRepository(LaunchToken::class)->findOneBy(['token' => $launch])->getVisiteur();
    }

    private function demander(string $launch, string $medaille): array
    {
        $this->client->jsonRequest('POST', "/api/launch/$launch/medailles", ['medaille' => $medaille]);

        return ['status' => $this->client->getResponse()->getStatusCode(), 'body' => json_decode($this->client->getResponse()->getContent(), true)];
    }

    /** #8 : médaille demandée par l'interactif, uniquement si ses règles la déclarent attribuable. */
    public function testMedailleDemandeeParLInteractif(): void
    {
        [$launch] = $this->partie();

        $res = $this->demander($launch, 'Sans faute '.$this->suffix);
        $this->assertSame(200, $res['status']);
        $this->assertSame('Sans faute '.$this->suffix, $res['body']['medaille']['libelle']);
        $this->assertTrue($res['body']['nouvelle']);

        // Idempotent : une médaille unique ne s'obtient qu'une fois
        $encore = $this->demander($launch, 'Sans faute '.$this->suffix);
        $this->assertSame([200, false], [$encore['status'], $encore['body']['nouvelle']]);
        // Non unique : au plus une fois par partie
        $this->assertTrue($this->demander($launch, 'Explorateur '.$this->suffix)['body']['nouvelle']);
        $this->assertFalse($this->demander($launch, 'Explorateur '.$this->suffix)['body']['nouvelle']);

        $nb = $this->em->getRepository(VisiteurMedaille::class)->count([
            'medaille' => $this->em->getRepository(Medaille::class)->findOneBy(['libelle' => 'Sans faute '.$this->suffix]),
        ]);
        $this->assertSame(1, $nb);
    }

    public function testMedailleDemandeeRefusee(): void
    {
        [$launch] = $this->partie();
        $reservee = $this->demander($launch, 'Réservée '.$this->suffix);
        $this->assertSame([403, 'MEDAILLE_NON_ATTRIBUABLE'], [$reservee['status'], $reservee['body']['code']]);
        $inconnue = $this->demander($launch, 'Médaille inexistante');
        $this->assertSame([404, 'MEDAILLE_INCONNUE'], [$inconnue['status'], $inconnue['body']['code']]);
        $vide = $this->demander($launch, '  ');
        $this->assertSame([400, 'VALIDATION'], [$vide['status'], $vide['body']['code']]);

        $this->suffix = bin2hex(random_bytes(3)); // autre interactif, autres médailles
        [$anonyme] = $this->partie(false);
        $sansJoueur = $this->demander($anonyme, 'Sans faute '.$this->suffix);
        $this->assertSame([401, 'NON_IDENTIFIE'], [$sansJoueur['status'], $sansJoueur['body']['code']]);
    }

    /** Catalogue des médailles de l'interactif pour les interactifs (obtenues ou non par le joueur). */
    public function testCatalogueDesMedaillesDeLInteractif(): void
    {
        [$launch, $visiteurToken] = $this->partie();
        $catalogue = function (?string $token = null): array {
            $this->client->request('GET', "/api/launch/{$this->launchCourant}/medailles", server: $token ? ['HTTP_AUTHORIZATION' => 'Bearer '.$token] : []);
            $this->assertResponseIsSuccessful();

            return array_column(json_decode($this->client->getResponse()->getContent(), true)['medailles'], null, 'libelle');
        };
        $this->launchCourant = $launch;

        $avant = $catalogue($visiteurToken);
        $this->assertSame(['Explorateur '.$this->suffix, 'Sans faute '.$this->suffix], array_keys($avant), 'médailles citées par les règles ; inconnue et non citée absentes');
        $this->assertTrue($avant['Explorateur '.$this->suffix]['attribuable']);
        $this->assertFalse($avant['Sans faute '.$this->suffix]['obtenue']);

        $this->evenement($launch, ['score' => 3, 'total' => 3]);
        $apres = $catalogue($visiteurToken)['Sans faute '.$this->suffix];
        $this->assertTrue($apres['obtenue']);
        $this->assertNotNull($apres['obtenueLe']);

        $this->suffix = bin2hex(random_bytes(3)); // autre interactif, autres médailles
        [$anonyme] = $this->partie(false);
        $this->launchCourant = $anonyme;
        $this->assertNull(array_values($catalogue())[0]['obtenue'], 'sans joueur identifié : inconnu');
    }

    private ?string $launchCourant = null;
}
