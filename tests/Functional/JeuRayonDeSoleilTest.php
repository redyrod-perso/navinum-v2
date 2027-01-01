<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Portail\Portail;
use App\Service\ConfigSchema;
use App\Tests\Traits\DatabaseTestTrait;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Scénario du jeu « Rayon de soleil » (#851) : manifeste, étape du jeu de données « mini-jeux », page du portail, XP fixe à la réussite,
 * une fois par lancement. Les règles du jeu sont testées dans interactifs/mini-jeux/tests.
 */
class JeuRayonDeSoleilTest extends WebTestCase
{
    use DatabaseTestTrait;
    use JoueursTrait;

    private const ID = '2af14cba-6e72-47b0-9653-2d838fdde507';

    public function testManifeste(): void
    {
        $manifeste = json_decode((string) file_get_contents(\dirname(__DIR__, 2).'/public/interactifs/'.self::ID.'/navinum.json'), true, flags: \JSON_THROW_ON_ERROR);
        $schema = $manifeste['configSchema'];
        $this->assertSame(self::ID, $manifeste['id']);
        $this->assertSame([], ConfigSchema::erreursDuSchema($schema));
        $this->assertSame(['vitraux.allumes', 'partie.terminee'], array_column($manifeste['events'], 'type'));
        $this->assertSame(['vitraux.allumes'], $schema['x-navinum']['finDePartie'], 'réussie, la partie est finie (#855)');
        $this->assertSame('navinum-media', $schema['properties']['image']['format']);
        // Ni classement ni médaille : des points fixes, sans valeur déclarée par le navigateur (#477)
        $this->assertSame(['xp' => [['evenement' => 'vitraux.allumes', 'points' => '50', 'typologie' => 'Joueur']], 'medailles' => []], $manifeste['gamification']['regles']);
    }

    public function testJeuDeDonneesPortailEtXpUneFoisParJour(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $this->chargerJeu('mini-jeux');
        try {
            $parcours = $em->getRepository(Parcours::class)->findOneBy(['libelle' => 'Une minute pour jouer']);
            $this->assertNotNull($parcours);
            $etape = $parcours->getParcoursInteractifs()->findFirst(static fn (int $i, ParcoursInteractif $e): bool => self::ID === $e->getInteractif()->getId()->toRfc4122());
            $this->assertNotNull($etape);
            $this->assertSame('Se joue seul', Portail::texteJoueurs(Portail::joueurs($etape)));

            $client->request('GET', '/expositions/les-petits-jeux');
            $this->assertResponseIsSuccessful();
            $this->assertSelectorTextContains('body', 'Rayon de soleil');

            $client->request('GET', '/api/interactifs/'.self::ID.'/configuration');
            $this->assertResponseIsSuccessful();
            $config = json_decode((string) $client->getResponse()->getContent(), true)['config'];
            $this->assertSame([3, 92, 'ogive', 'sainte-chapelle'], [$config['rayons'], $config['part'], $config['forme'], $config['lieu']]);

            $entetes = $this->enTetesJoueur($client, 'Léa');
            $jetons = [];
            foreach ([0, 1] as $i) {
                $jeton = new LaunchToken($em->find(Interactif::class, self::ID));
                $em->persist($jeton);
                $em->flush();
                $client->jsonRequest('POST', '/api/launch/'.$jeton->getToken().'/visiteur', [], $entetes);
                $this->assertResponseIsSuccessful();
                $jetons[$i] = $jeton->getToken();
            }
            // Dernière ligne : jeu relancé le même jour (#854)
            foreach ([[0, 'autre', [], 'inconnue'], [0, 'sainte-chapelle', [50], 'nouvelle'], [0, 'sainte-chapelle', [], 'deja'], [1, 'sainte-chapelle', [], 'deja']] as [$lancement, $lieu, $points, $decouverte]) {
                $client->jsonRequest('POST', '/api/launch/'.$jetons[$lancement].'/events', ['type' => 'vitraux.allumes', 'payload' => ['lieu' => $lieu, 'score' => 99999]], $entetes);
                $this->assertResponseIsSuccessful();
                $reponse = json_decode((string) $client->getResponse()->getContent(), true);
                $this->assertSame([$points, $decouverte], [array_column($reponse['gamification']['xp'], 'points'), $reponse['decouverte']]);
            }
        } finally {
            static::getContainer()->get(EntityManagerInterface::class)->clear(); // journal et XP partent avec l'interactif (cascade de la base)
            $this->retirerJeu('mini-jeux');
        }
        $em->clear();
        $this->assertNull($em->find(Interactif::class, self::ID));
    }
}
