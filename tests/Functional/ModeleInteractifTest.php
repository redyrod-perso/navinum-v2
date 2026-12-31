<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Medaille;
use App\Partie\Epreuve\Regles;
use App\Service\ManifestImporter;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;

/**
 * Modèle de départ des interactifs (#101) : son manifeste doit rester valide et montrer le bon usage (épreuve secrète,
 * médaille déclarée dans le manifeste), puisque chaque nouveau jeu en est une copie (bin/nouvel-interactif).
 */
class ModeleInteractifTest extends WebTestCase
{
    use JoueursTrait;

    private const DOSSIER = '/public/interactifs/fd9e9d66-cccc-46d9-b387-1a90f0d3022a';

    public function testLeManifesteDuModeleSImporteEtGardeSesSolutionsSecretes(): void
    {
        self::bootKernel();
        $racine = (string) static::getContainer()->getParameter('kernel.project_dir');
        $source = (string) file_get_contents($racine.'/interactifs/modele/public/navinum.json');
        $this->assertSame($source, file_get_contents($racine.self::DOSSIER.'/navinum.json'), 'build du modèle à jour');

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $manifeste = json_decode($source, true);
        $manifeste['libelle'] .= ' '.bin2hex(random_bytes(3)); // ne pas toucher un modèle déjà importé
        $manifeste['id'] = '01a1ff1a-0000-7000-8000-'.bin2hex(random_bytes(6));
        $manifeste['gamification']['medailles'][0]['libelle'] .= ' '.bin2hex(random_bytes(3));
        [$interactif, $cree, $rapport] = static::getContainer()->get(ManifestImporter::class)->import((string) json_encode($manifeste), null, false, $racine.self::DOSSIER);
        try {
            $this->assertTrue($cree);
            $propre = $manifeste['gamification']['medailles'][0]['libelle'];
            $this->assertContains($propre, $rapport['medaillesCreees'], 'médaille déclarée dans le manifeste');
            // « En équipe » (#502) est commune aux jeux : créée si aucun ne l'a encore fait, rattachée à aucun
            $commune = $em->getRepository(Medaille::class)->findOneBy(['libelle' => 'En équipe']);
            $this->assertNull($commune?->getInteractif());
            $this->assertSame([], $rapport['medaillesPartagees']);

            $public = json_encode($interactif->configurationPublique($interactif->getConfigurationEffective()), \JSON_UNESCAPED_UNICODE);
            $this->assertStringContainsString('Qui suis-je', $public);
            $this->assertStringNotContainsString('peigne', $public, 'solutions jamais envoyées au navigateur');

            $epreuve = Regles::resoudre($interactif->getConfigSchema(), $interactif->getConfigurationEffective(), '/enigmes');
            $this->assertNotNull($epreuve, 'épreuve vérifiable');
            $this->assertSame(['partage' => false, 'essais' => 3, 'nombre' => 4, 'mode' => 'course', 'duree' => 0, 'requiert' => [], 'conjoint' => null, 'indices' => null, 'tirage' => null, 'passer' => false, 'activites' => [], 'limite' => null], $epreuve['regles']);
        } finally {
            foreach ($rapport['medaillesCreees'] as $libelle) {
                $em->remove($em->getRepository(Medaille::class)->findOneBy(['libelle' => $libelle]));
            }
            $em->remove($em->find(Interactif::class, $interactif->getId()));
            $em->flush();
        }
    }

    /**
     * Partie jouée avec les énigmes et les règles du manifeste, comme le fait le modèle : la fin (`enigmes.terminees`),
     * même envoyée deux fois, ne rapporte qu'une fois (#577).
     */
    public function testLaFinDePartieDuModeleNeCompteQuUneFois(): void
    {
        $client = static::createClient();
        $manifeste = json_decode((string) file_get_contents(\dirname(__DIR__, 2).'/interactifs/modele/public/navinum.json'), true);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist($jeu = (new Interactif())->setLibelle('Modèle '.bin2hex(random_bytes(3)))
            ->setVariable((string) json_encode($manifeste['configSchema']))
            ->setGamification(['medailles' => []] + $manifeste['gamification']['regles']));
        $em->persist($lancement = new LaunchToken($jeu));
        $em->flush();
        [$jeton, $id] = [$lancement->getToken(), $jeu->getId()->toRfc4122()];
        $post = function (string $url, array $data = []) use ($client): array {
            $client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($client, 'Léa'));
            $this->assertResponseIsSuccessful((string) $client->getResponse()->getContent());

            return json_decode((string) $client->getResponse()->getContent(), true);
        };

        $post("/api/launch/$jeton/visiteur");
        $groupe = $post('/api/session/create', ['playerName' => 'Léa', 'prive' => true, 'launchToken' => $jeton])['session']['id'];
        $g = '/api/session/'.rawurlencode($groupe);
        $post("$g/start?interactif=$id", ['epreuve' => '/enigmes', 'launchToken' => $jeton]);
        // Trois essais par énigme : chaque réponse indique la sienne (#590), sinon elle ne compte pas
        $client->jsonRequest('POST', "$g/verifier?interactif=$id", ['reponse' => 'au hasard'], $this->enTetesJoueur($client, 'Léa'));
        $this->assertResponseStatusCodeSame(400);
        $this->assertSame('VALIDATION', json_decode((string) $client->getResponse()->getContent(), true)['code']);
        foreach ($manifeste['configSchema']['properties']['enigmes']['default'] as $rang => $enigme) {
            $this->assertTrue($post("$g/verifier?interactif=$id", ['element' => $rang, 'reponse' => $enigme['solution']])['juste']);
        }

        $fin = fn (): array => $post("/api/launch/$jeton/events", ['type' => 'enigmes.terminees', 'payload' => ['groupe' => $groupe, 'joueur' => 'Léa']])['gamification'];
        $premier = $fin();
        $this->assertSame([40, 20], array_column($premier['xp'], 'points'), '4 énigmes et la victoire ; seule, pas de bonus « En équipe »');
        $this->assertSame($premier, $fin());
    }

    /**
     * #609 : Léa finit avant Tom et ferme la page. À la fin de Tom, elle reçoit sa victoire et le bonus « En équipe », sans
     * rien renvoyer ; revenue sur la page, elle lit les mêmes gains.
     */
    public function testLePremierQuiFinitRecoitSaVictoireEtLeBonusDEquipe(): void
    {
        $client = static::createClient();
        $manifeste = json_decode((string) file_get_contents(\dirname(__DIR__, 2).'/interactifs/modele/public/navinum.json'), true);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist($jeu = (new Interactif())->setLibelle('Modèle '.bin2hex(random_bytes(3)))
            ->setVariable((string) json_encode($manifeste['configSchema']))
            ->setGamification(['medailles' => []] + $manifeste['gamification']['regles']));
        $lancements = [];
        foreach (['Léa', 'Tom'] as $joueur) {
            $em->persist($lancement = new LaunchToken($jeu));
            $lancements[$joueur] = $lancement->getToken();
        }
        $em->flush();
        $id = $jeu->getId()->toRfc4122();
        $post = function (string $joueur, string $url, array $data = []) use ($client): array {
            $client->jsonRequest('POST', $url, $data, $this->enTetesJoueur($client, $joueur));
            $this->assertResponseIsSuccessful((string) $client->getResponse()->getContent());

            return json_decode((string) $client->getResponse()->getContent(), true);
        };
        foreach ($lancements as $joueur => $jeton) {
            $post($joueur, "/api/launch/$jeton/visiteur");
        }
        $session = $post('Léa', '/api/session/create', ['playerName' => 'Léa', 'prive' => true, 'launchToken' => $lancements['Léa']])['session'];
        $post('Tom', '/api/session/code/'.$session['code'].'/join', ['playerName' => 'Tom', 'launchToken' => $lancements['Tom']]);
        $g = '/api/session/'.rawurlencode($session['id']);
        $post('Léa', "$g/start?interactif=$id", ['epreuve' => '/enigmes', 'launchToken' => $lancements['Léa']]);
        $enigmes = $manifeste['configSchema']['properties']['enigmes']['default'];
        // Épreuve de course : le premier qui trouve tout l'arrête. Chacun rate donc au moins une énigme (tous ses essais)
        $jouer = function (string $joueur, int $ratees) use ($post, $g, $id, $enigmes): void {
            foreach ($enigmes as $rang => $enigme) {
                do {
                    $r = $post($joueur, "$g/verifier?interactif=$id", ['element' => $rang, 'reponse' => $rang < $ratees ? 'raté' : $enigme['solution']]);
                } while (!$r['juste'] && !isset($r['revele']));
            }
        };
        $fin = fn (string $joueur): array => $post($joueur, '/api/launch/'.$lancements[$joueur].'/events', ['type' => 'enigmes.terminees', 'payload' => ['groupe' => $session['id'], 'joueur' => $joueur]]);

        $jouer('Léa', 1);
        $this->assertTrue($fin('Léa')['enAttente']);
        $post('Léa', "$g/leave?interactif=$id", ['playerName' => 'Léa', 'revenir' => true]);
        $jouer('Tom', 2);

        $this->assertSame([30, 20, 20], array_column($fin('Léa')['gamification']['xp'], 'points'), '3 énigmes, la victoire et le bonus « En équipe »');
        $this->assertSame([20, 20], array_column($fin('Tom')['gamification']['xp'], 'points'), '2 énigmes et le bonus « En équipe »');
        $this->assertSame(70, $fin('Léa')['gamification']['totalXp'], 'une seule fois');
    }
}
