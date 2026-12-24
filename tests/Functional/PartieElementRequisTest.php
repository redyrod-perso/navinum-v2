<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Élément visé obligatoire (#590) : dans une épreuve où chaque joueur a ses propres essais (`partage: false` et `essais`),
 * chaque réponse indique son élément, avec ou sans temps limité. Les autres épreuves ne changent pas.
 */
class PartieElementRequisTest extends WebTestCase
{
    use JoueursTrait;

    private KernelBrowser $client;
    private string $interactif;
    private string $chemin;

    protected function setUp(): void
    {
        $this->client = static::createClient();
    }

    /** Partie démarrée à deux joueurs : trois éléments (réponses 1, 2, 3). */
    private function partie(array $epreuve): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $groupe = 'Élément '.bin2hex(random_bytes(4));
        $em->persist($jeu = (new Interactif())->setLibelle($groupe)
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => [
                'suite' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                    'code' => ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'revele' => ['code'], 'epreuve' => $epreuve]],
                ]]],
            ]]))
            ->setConfiguration(['suite' => [['code' => 1], ['code' => 2], ['code' => 3]]]));
        $em->flush();
        $this->interactif = $jeu->getId()->toRfc4122();
        $this->chemin = '/api/session/'.rawurlencode($groupe);
        $this->appel('/api/session/create', 'Alice', ['playerName' => 'Alice', 'sessionId' => $groupe, 'interactif' => $this->interactif]);
        $this->appel($this->chemin.'/join', 'Bob', ['playerName' => 'Bob']);
        $this->appel($this->chemin.'/start', 'Alice', ['epreuve' => '/suite']);
        $this->assertResponseIsSuccessful();
    }

    private function appel(string $url, string $joueur, array $data = []): array
    {
        $this->client->jsonRequest('POST', $url.'?interactif='.$this->interactif, $data, $this->enTetesJoueur($this->client, $joueur));

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    private function repondre(array $data, string $joueur = 'Alice'): array
    {
        return $this->appel($this->chemin.'/verifier', $joueur, $data);
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function epreuvesAEssaisPropres(): iterable
    {
        yield 'sans limite de temps' => [['partage' => false, 'essais' => 2]];
        yield 'limite de temps nulle' => [['partage' => false, 'essais' => 2, 'limite' => ['duree' => 0]]];
        yield 'avec limite de temps' => [['partage' => false, 'essais' => 2, 'limite' => ['duree' => 20]]];
    }

    #[DataProvider('epreuvesAEssaisPropres')]
    public function testUneReponseSansElementNeCompteNiErreurNiEssai(array $epreuve): void
    {
        $this->partie($epreuve);
        // Fausse, juste, vide, élément nul ou mal formé : même refus
        foreach ([['reponse' => 9], ['reponse' => 1], ['reponse' => null], ['reponse' => 9, 'element' => null], ['reponse' => 9, 'element' => '0']] as $data) {
            $r = $this->repondre($data);
            $this->assertResponseStatusCodeSame(400);
            $this->assertSame('VALIDATION', $r['code']);
            $this->assertArrayNotHasKey('session', $r);
        }

        // Rien n'a changé : le joueur a encore ses deux essais sur l'élément
        $this->appel($this->chemin.'/commencer', 'Alice', ['element' => 0]);
        $premier = $this->repondre(['reponse' => 9, 'element' => 0]);
        $this->assertResponseIsSuccessful();
        $alice = array_column($premier['session']['players'], null, 'name')['Alice'];
        $this->assertSame([0, 1, []], [$alice['score'], $alice['erreurs'], $alice['resolus']]);
        $this->assertNull($premier['revele'], 'il reste un essai');
        $second = $this->repondre(['reponse' => 1, 'element' => 0]);
        $this->assertSame([true, ['code' => 1]], [$second['juste'], $second['revele']]);
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function autresEpreuves(): iterable
    {
        yield 'par défaut (partagée, essais illimités)' => [[]];
        yield 'partagée, essais limités' => [['partage' => true, 'essais' => 2]];
        yield 'chacun pour soi, essais illimités' => [['partage' => false]];
    }

    #[DataProvider('autresEpreuves')]
    public function testLesAutresEpreuvesAcceptentUneReponseSansElement(array $epreuve): void
    {
        $this->partie($epreuve);
        $faux = $this->repondre(['reponse' => 9]);
        $this->assertResponseIsSuccessful();
        $this->assertSame([false, 1], [$faux['juste'], array_column($faux['session']['players'], 'erreurs', 'name')['Alice']]);
        $juste = $this->repondre(['reponse' => 2]);
        $this->assertSame([true, 1], [$juste['juste'], $juste['index']], 'vaut pour n\'importe quel élément');
    }
}
