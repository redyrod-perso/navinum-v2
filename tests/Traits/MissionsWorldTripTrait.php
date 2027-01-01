<?php

namespace App\Tests\Traits;

use App\Entity\Interactif;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;
use Symfony\Component\Yaml\Yaml;

/**
 * Missions des grandes villes de WorldTrip (Marseille #493, Bordeaux #557) : jouées comme le jeu (`src/partie.js`) contre
 * le serveur, avec la configuration du parcours dans le jeu de données `data/jeux/worldtrip`.
 */
trait MissionsWorldTripTrait
{
    use JoueursTrait;

    private KernelBrowser $client;
    private string $s;
    private Interactif $jeu;
    /** @var array<string, mixed> configuration du placement */
    private array $voyage;

    /** Interactif d'essai réglé comme le placement du parcours `$parcours` du jeu de données (solutions comprises). */
    private function preparerVoyage(string $parcours): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('clock', new MockClock('2026-12-18 10:00:00 UTC'));
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), static fn (): string => 'id'));
        $this->s = bin2hex(random_bytes(4));

        $racine = static::getContainer()->getParameter('kernel.project_dir');
        $manifeste = json_decode((string) file_get_contents("$racine/public/interactifs/321b5d33-b5da-446b-9b93-089f113df25a/navinum.json"), true);
        $this->voyage = Yaml::parseFile("$racine/data/jeux/worldtrip/jeu.yaml")['parcours'][$parcours]['interactifs'][0]['config'];
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->jeu = (new Interactif())->setLibelle("WorldTrip $parcours $this->s")
            ->setVariable((string) json_encode($manifeste['configSchema']))
            ->setConfiguration($this->voyage);
        $em->persist($this->jeu);
        $em->flush();
    }

    private function appel(string $methode, string $url, ?string $joueur, ?array $data = null): array
    {
        $url .= (str_contains($url, '?') ? '&' : '?').'interactif='.$this->jeu->getId()->toRfc4122();
        $entetes = $this->enTetesJoueur($this->client, $joueur);
        null === $data ? $this->client->request($methode, $url, server: $entetes) : $this->client->jsonRequest($methode, $url, $data, $entetes);

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    /**
     * Joue la mission de rang `$rang` comme le jeu : partie solo, épreuve `/destinations/0/missions/<rang>/etapes`. Pour
     * chaque étape, `[mauvaise réponse, bonne réponse, extrait de l'explication]` : la mauvaise est refusée sans rien
     * révéler, la bonne est acceptée avec son explication ; la partie finit à la dernière étape.
     *
     * @param list<array{0: string|false, 1: string|true, 2: string}> $etapes mini-jeu : `false` (perdu), `true` (réussi)
     */
    private function jouer(int $rang, string $id, array $etapes): void
    {
        $chemin = $this->demarrer($rang, $id);
        $joueur = 'J'.$rang;
        $this->assertSame(\count($etapes), $this->appel('GET', $chemin, $joueur)['session']['epreuve']['total']);

        foreach ($etapes as $k => [$faux, $juste, $extrait]) {
            $refus = $this->appel('POST', "$chemin/verifier", $joueur, ['reponse' => $faux, 'element' => $k]);
            $this->assertFalse($refus['juste'], "$id, étape $k : « ".json_encode($faux).' » refusé');
            $this->assertNull($refus['revele'] ?? null, 'aucune explication avant la réussite');
            $this->assertStringNotContainsString($extrait, (string) $this->client->getResponse()->getContent());
            if (true === $juste) { // mini-jeu (#850) : un essai assez long
                $this->appel('POST', "$chemin/commencer", $joueur, ['element' => $k]);
                static::getContainer()->get('clock')->sleep(30);
            }
            $succes = $this->appel('POST', "$chemin/verifier", $joueur, ['reponse' => $juste, 'element' => $k]);
            $this->assertTrue($succes['juste'], "$id, étape $k : « ".json_encode($juste).' » accepté');
            $this->assertStringContainsString($extrait, $succes['revele']['explication']);
            $this->assertSame($k + 1, $succes['session']['players'][0]['score'], 'l\'étape en cours du jeu = le score');
            $fin = $succes['session']['epreuve']['fin'];
            $k === \count($etapes) - 1 ? $this->assertNotNull($fin, "$id réussie : partie finie") : $this->assertNull($fin);
        }
    }

    /** Partie solo de la mission de rang `$rang` : rend le chemin de l'API. */
    private function demarrer(int $rang, string $id): string
    {
        $joueur = 'J'.$rang;
        $nom = 'Mission '.$this->s.' '.$joueur;
        $this->appel('POST', '/api/session/create', $joueur, ['playerName' => $joueur, 'sessionId' => $nom, 'interactif' => $this->jeu->getId()->toRfc4122()]);
        $chemin = '/api/session/'.rawurlencode($nom);
        $this->appel('POST', "$chemin/start", $joueur, ['playerName' => $joueur, 'variante' => $id, 'epreuve' => "/destinations/0/missions/$rang/etapes"]);
        $this->assertResponseIsSuccessful();
        $this->assertSame($id, $this->appel('GET', $chemin, $joueur)['session']['variante']);

        return $chemin;
    }

    public function testLaConfigurationPubliqueNeContientNiSolutionNiIndiceNiExplication(): void
    {
        $publique = $this->jeu->configurationPublique($this->voyage);
        $publie = (string) json_encode($publique, \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES);
        $this->assertCount(\count($this->voyage['destinations'][0]['missions']), $publique['destinations'][0]['missions']);
        foreach ($publique['destinations'][0]['missions'] as $mission) {
            foreach ($mission['etapes'] as $etape) {
                foreach (['solution', 'indices', 'explication'] as $champ) {
                    $this->assertArrayNotHasKey($champ, $etape, "« $champ » ne doit pas partir au navigateur");
                }
            }
        }
        foreach ($this->voyage['destinations'][0]['missions'] as $mission) {
            foreach ($mission['etapes'] as $etape) {
                foreach ([$etape['explication'], ...($etape['indices'] ?? [])] as $secret) {
                    $this->assertStringNotContainsString($secret, $publie);
                }
                // La réplique du compagnon (publique) ne trahit pas la bonne réponse
                $bonnes = array_map(static fn (string $n): string => $etape['choix'][(int) $n - 1]['texte'] ?? $n, $etape['solution']);
                foreach ($bonnes as $bonne) {
                    $this->assertStringNotContainsString($bonne, $etape['replique']);
                }
            }
        }
        $manifeste = (string) file_get_contents(static::getContainer()->getParameter('kernel.project_dir').'/public/interactifs/321b5d33-b5da-446b-9b93-089f113df25a/navinum.json');
        foreach ($this->voyage['destinations'][0]['missions'] as $mission) {
            // L'identifiant entier : un emplacement de la scène (« scène/emplacement ») ou un mini-jeu proposé (#850) peut porter le même mot
            $this->assertDoesNotMatchRegularExpression('/"id":\s*"'.preg_quote($mission['id'], '/').'"/', $manifeste);
        }
    }
}
