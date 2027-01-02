<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Media;
use App\Entity\Parcours;
use App\Portail\Portail;
use App\Service\ConfigSchema;
use App\Tests\Traits\DatabaseTestTrait;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Scénario du jeu « Lever de rideau » (#746) : manifeste, jeu de données « mini-jeux » (chargement et retrait), page du portail,
 * XP fixe à la réussite, une fois par jour (#854). Les règles du jeu sont testées dans interactifs/mini-jeux/tests.
 */
class JeuLeverDeRideauTest extends WebTestCase
{
    use DatabaseTestTrait;
    use JoueursTrait;

    private const ID = '7a63da07-d8ff-4606-aec3-c19ce57dc792';

    public function testManifeste(): void
    {
        $manifeste = json_decode((string) file_get_contents(\dirname(__DIR__, 2).'/public/interactifs/'.self::ID.'/navinum.json'), true, flags: \JSON_THROW_ON_ERROR);
        $schema = $manifeste['configSchema'];
        $this->assertSame(self::ID, $manifeste['id']);
        $this->assertSame([], ConfigSchema::erreursDuSchema($schema));
        $this->assertSame(['spectacle.reussi', 'partie.terminee'], array_column($manifeste['events'], 'type'));
        $this->assertSame(['spectacle.reussi'], $schema['x-navinum']['finDePartie'], 'réussie, la partie est finie (#855)');
        $this->assertCount(4, $schema['properties']['artistes']['default']);
        foreach ([$schema['properties']['artistes'], $schema['properties']['pieges']] as $liste) {
            $this->assertSame('navinum-media', $liste['items']['properties']['image']['format']);
        }
        // Ni classement ni médaille : des points fixes, sans valeur déclarée par le navigateur (#477)
        $this->assertSame(['xp' => [['evenement' => 'spectacle.reussi', 'points' => '50', 'typologie' => 'Joueur']], 'medailles' => []], $manifeste['gamification']['regles']);
    }

    public function testJeuDeDonneesPortailEtXpUneFoisParJour(): void
    {
        $client = static::createClient();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $medias = $em->getRepository(Media::class)->count([]);
        $this->chargerJeu('mini-jeux');
        try {
            $parcours = $em->getRepository(Parcours::class)->findOneBy(['libelle' => 'Une minute pour jouer']);
            $this->assertNotNull($parcours);
            $etape = $parcours->getParcoursInteractifs()->first();
            $this->assertSame('Se joue seul', Portail::texteJoueurs(Portail::joueurs($etape)));

            $client->request('GET', '/expositions/les-petits-jeux');
            $this->assertResponseIsSuccessful();
            $this->assertSelectorTextContains('body', 'Lever de rideau');

            $client->request('GET', '/api/interactifs/'.self::ID.'/configuration');
            $this->assertResponseIsSuccessful();
            $config = json_decode((string) $client->getResponse()->getContent(), true)['config'];
            $this->assertSame([50, 3, 'lever-de-rideau'], [$config['duree'], $config['reussite'], $config['spectacle']]);

            $entetes = $this->enTetesJoueur($client, 'Léa');
            $lancer = function () use ($client, $em, $entetes): string {
                $jeton = new LaunchToken($em->find(Interactif::class, self::ID));
                $em->persist($jeton);
                $em->flush();
                $client->jsonRequest('POST', '/api/launch/'.$jeton->getToken().'/visiteur', [], $entetes);
                $this->assertResponseIsSuccessful();

                return $jeton->getToken();
            };
            $reussir = function (string $jeton, array $payload) use ($client, $entetes): array {
                $client->jsonRequest('POST', '/api/launch/'.$jeton.'/events', ['type' => 'spectacle.reussi', 'payload' => $payload], $entetes);
                $this->assertResponseIsSuccessful();
                $reponse = json_decode((string) $client->getResponse()->getContent(), true);

                $this->assertNotNull($reponse['logVisite'], 'partie gardée au journal, avec ou sans gain');

                return [array_column($reponse['gamification']['xp'], 'points'), $reponse['decouverte']];
            };
            $jeton = $lancer();
            $this->assertSame([[], 'inconnue'], $reussir($jeton, ['spectacle' => 'autre']));
            $this->assertSame([[50], 'nouvelle'], $reussir($jeton, ['spectacle' => 'lever-de-rideau', 'score' => 99999]));
            $this->assertSame([[], 'deja'], $reussir($jeton, ['spectacle' => 'lever-de-rideau']), 'rejouer dans la même page ne rapporte plus rien');
            $this->assertSame([[], 'deja'], $reussir($lancer(), ['spectacle' => 'lever-de-rideau']), 'relancer le jeu le même jour non plus');
        } finally {
            static::getContainer()->get(EntityManagerInterface::class)->clear(); // journal et XP partent avec l'interactif (cascade de la base)
            $this->retirerJeu('mini-jeux');
        }
        $em->clear();
        $this->assertNull($em->find(Interactif::class, self::ID));
        $this->assertSame($medias, $em->getRepository(Media::class)->count([]), 'images retirées aussi');
    }
}
