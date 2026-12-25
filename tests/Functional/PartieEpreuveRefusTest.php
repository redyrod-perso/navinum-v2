<?php

namespace App\Tests\Functional;

use App\Entity\Interactif;
use App\Partie\Parties;
use App\Tests\Traits\JoueursTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;

/**
 * Refus des routes de l'épreuve, du score et des informations réparties d'une partie (#633) : statut, code et message de
 * chacune, et ordre des contrôles (un appel qui cumule plusieurs fautes reçoit toujours la même réponse). Un appel
 * refusé ne publie rien et ne change pas la partie.
 */
class PartieEpreuveRefusTest extends WebTestCase
{
    use JoueursTrait;

    private const IDENTIFIE = [401, 'NON_IDENTIFIE', 'Identifie-toi pour jouer en groupe.'];
    private const INTROUVABLE = [404, 'SESSION_INTROUVABLE', 'Session non trouvée'];
    private const NON_JOUEUR = [403, 'NON_AUTORISE', 'Seuls les joueurs du groupe peuvent suivre la partie.'];
    private const NON_JOUEUR_EPREUVE = [403, 'NON_AUTORISE', 'Seuls les joueurs du groupe peuvent jouer cette partie.'];
    private const RIEN_A_TROUVER = [409, 'CONFLIT', 'Cette partie n\'a rien à trouver.'];
    private const ELEMENT_INCONNU = [400, 'VALIDATION', 'Élément inconnu pour cette partie.'];
    private const VARIANTE = [400, 'VALIDATION', 'Variante invalide.'];
    private const CLE = [400, 'VALIDATION', 'Aucun élément à trouver pour cette partie (clé inconnue ou configuration introuvable).'];
    private const PAS_EN_COURS = [409, 'PARTIE_TERMINEE', 'La partie n\'est pas en cours.'];
    private const FINIE = [409, 'PARTIE_TERMINEE', 'La partie est terminée.'];
    private const LEADER = [403, 'NON_LEADER', 'Seul le leader du groupe peut faire cette action.'];
    private const LEADER_DEPART = [403, 'NON_LEADER', 'Seul le leader du groupe peut démarrer la partie.'];
    private const DEMARREE = [409, 'PARTIE_DEMARREE', 'La partie a déjà commencé.'];
    private const SANS_ENCHAINEMENT = [409, 'ENCHAINEMENT_NON_DECLARE', 'Ce jeu n\'enchaîne pas ses épreuves : la fin de l\'épreuve termine la partie.'];
    private const PARTAGE = [400, 'VALIDATION', 'Élément à partager attendu (celui reçu dans ta part).'];
    private const SCORE = [409, 'SCORE_REFUSE', 'Score refusé : aucune partie en cours ou score invalide.'];
    private const SCORE_PAS = [409, 'SCORE_REFUSE', 'Score refusé : il ne peut augmenter que d\'un point par bonne réponse.'];
    private const SCORE_SERVEUR = [409, 'SCORE_REFUSE', 'Score refusé : le serveur compte lui-même les éléments trouvés de cette partie.'];
    private const LISTE = '/themes/0/questions';

    private KernelBrowser $client;
    private int $publiees = 0;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), fn (): string => 'id-'.++$this->publiees));
    }

    public function testCorpsPuisJetonPuisPartie(): void
    {
        foreach (['start', 'epreuve', 'terminer', 'verifier', 'indice', 'passer', 'commencer', 'fin', 'score', 'part', 'partager'] as $route) {
            $corps = 'partager' === $route ? ['element' => '/x'] : [];
            $this->assertRefus(self::IDENTIFIE, 'inconnue', $route, null, $corps);
            $this->assertRefus(self::INTROUVABLE, 'inconnue', $route, 'Alice', $corps);
        }
        // Corps contrôlé avant le jeton
        foreach (['start' => [self::VARIANTE, ['variante' => ['x']]], 'epreuve' => [self::VARIANTE, ['variante' => str_repeat('x', 101)]], 'partager' => [self::PARTAGE, []]] as $route => [$refus, $corps]) {
            $this->assertRefus($refus, 'inconnue', $route, null, $corps);
        }
    }

    public function testDansLaSalleDAttente(): void
    {
        $g = $this->partie($this->jeu(true));

        $this->assertRefus(self::LEADER_DEPART, $g, 'start', 'Intrus');
        $this->assertRefus(self::LEADER_DEPART, $g, 'start', 'Bob', ['epreuve' => '/inconnue']);
        $this->assertRefus(self::CLE, $g, 'start', 'Alice', ['epreuve' => '/inconnue']);
        foreach (['epreuve', 'terminer'] as $route) {
            $this->assertRefus(self::NON_JOUEUR, $g, $route, 'Intrus');
            $this->assertRefus(self::PAS_EN_COURS, $g, $route, 'Bob');
            $this->assertRefus(self::PAS_EN_COURS, $g, $route, 'Alice');
        }
        foreach (['verifier', 'indice', 'passer', 'commencer'] as $route) {
            $this->assertRefus(self::NON_JOUEUR_EPREUVE, $g, $route, 'Intrus');
            $this->assertRefus(self::RIEN_A_TROUVER, $g, $route, 'Bob', ['element' => 99]);
        }
        foreach (['fin', 'part'] as $route) {
            $this->assertRefus(self::NON_JOUEUR, $g, $route, 'Intrus');
        }
        $this->assertRefus(self::NON_JOUEUR, $g, 'partager', 'Intrus', ['element' => '/x']);
        $this->assertRefus(self::PAS_EN_COURS, $g, 'partager', 'Bob', ['element' => '/x']);
        $this->assertRefus(self::SCORE, $g, 'score', 'Intrus', ['score' => 1]);
    }

    public function testPendantUneEpreuveEnchainee(): void
    {
        $g = $this->partie($this->jeu(true));
        $this->reussir($g, 'start', 'Alice', ['epreuve' => self::LISTE]);

        $this->assertRefus(self::DEMARREE, $g, 'start', 'Intrus');
        foreach (['epreuve', 'terminer'] as $route) {
            $this->assertRefus(self::LEADER, $g, $route, 'Bob');
        }
        $this->assertRefus([409, 'EPREUVE_EN_COURS', 'L\'épreuve en cours n\'est pas terminée.'], $g, 'epreuve', 'Alice', ['epreuve' => '/inconnue']);
        foreach (['verifier' => ['element' => 99], 'indice' => ['element' => '0'], 'commencer' => []] as $route => $corps) {
            $this->assertRefus(self::NON_JOUEUR_EPREUVE, $g, $route, 'Intrus', $corps);
            $this->assertRefus(self::ELEMENT_INCONNU, $g, $route, 'Bob', $corps);
        }
        $this->assertRefus([409, 'CONFLIT', 'Aucun indice disponible pour cette partie.'], $g, 'indice', 'Bob');
        $this->assertRefus([400, 'VALIDATION', 'Éléments à passer invalides : une liste de rangs est attendue.'], $g, 'passer', 'Bob', ['elements' => []]);
        $this->assertRefus(self::ELEMENT_INCONNU, $g, 'passer', 'Bob', ['elements' => [99]]);
        $this->assertRefus([403, 'NON_AUTORISE', 'Cet élément ne fait pas partie de ta part.'], $g, 'partager', 'Bob', ['element' => '/x']);
        // Le serveur compte : refusé avant de regarder qui appelle
        $this->assertRefus(self::SCORE_SERVEUR, $g, 'score', 'Intrus', ['score' => 1]);

        // Avant l'échéance, demander la fin ne change et ne publie rien
        $avant = [$this->publiees, $this->lire($g)];
        $this->reussir($g, 'fin', 'Bob');
        $this->reussir($g, 'part', 'Bob');
        $this->assertSame($avant, [$this->publiees, $this->lire($g)]);

        $this->reussir($g, 'terminer', 'Alice');
        foreach (['epreuve', 'terminer'] as $route) {
            $this->assertRefus(self::PAS_EN_COURS, $g, $route, 'Bob');
        }
        foreach (['verifier', 'indice', 'passer', 'commencer'] as $route) {
            $this->assertRefus(self::FINIE, $g, $route, 'Bob', ['element' => 99]);
        }
    }

    public function testSansEpreuveNiEnchainement(): void
    {
        $g = $this->partie($this->jeu(false));
        foreach (['epreuve', 'terminer'] as $route) {
            $this->assertRefus(self::NON_JOUEUR, $g, $route, 'Intrus');
            $this->assertRefus(self::SANS_ENCHAINEMENT, $g, $route, 'Bob'); // avant l'état de la partie et le rôle
        }
        $this->reussir($g, 'start', 'Alice');

        $this->assertRefus(self::RIEN_A_TROUVER, $g, 'verifier', 'Bob', ['element' => 0]);
        $this->assertRefus(self::SCORE, $g, 'score', 'Bob', ['score' => '1']);
        $this->assertRefus(self::SCORE_PAS, $g, 'score', 'Bob', ['score' => 2]);
        $this->assertRefus(self::SCORE_PAS, $g, 'score', 'Intrus', ['score' => 1]);
        $this->assertRefus(self::NON_JOUEUR, $g, 'score', 'Intrus', ['score' => 1, 'bot' => 'Bot']);
        $this->assertRefus([403, 'NON_AUTORISE', 'Seul l\'appareil du joueur qui anime ce bot peut agir en son nom.'], $g, 'score', 'Bob', ['score' => 1, 'bot' => 'Bot']);
        $this->assertSame(1, $this->reussir($g, 'score', 'Bob', ['score' => 1])['session']['players'][1]['score']);
    }

    /** Jeu fictif : une liste de questions à réponse secrète, que l'on peut passer. */
    private function jeu(bool $enchainement): Interactif
    {
        $correcte = ['type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => ['partage' => false, 'passer' => true]]];
        $schema = ['type' => 'object', 'properties' => ['themes' => ['type' => 'array', 'default' => [], 'items' => ['type' => 'object', 'properties' => [
            'questions' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => ['question' => ['type' => 'string'], 'correcte' => $correcte]]],
        ]]]]];
        $schema += $enchainement ? ['x-navinum' => ['partie' => ['enchainement' => true]]] : [];
        $jeu = (new Interactif())->setLibelle('Refus '.bin2hex(random_bytes(4)))->setVariable((string) json_encode($schema))
            ->setConfiguration(['themes' => [['questions' => [['question' => 'Q1', 'correcte' => 0], ['question' => 'Q2', 'correcte' => 1]]]]]);
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist($jeu);
        $em->flush();

        return $jeu;
    }

    /** Groupe d'Alice (hôte) et Bob, dans la salle d'attente ; rend la clé de la partie. */
    private function partie(Interactif $jeu): string
    {
        $id = $jeu->getId()->toRfc4122();
        $nom = 'groupe-'.bin2hex(random_bytes(4));
        $this->client->jsonRequest('POST', '/api/session/create', ['playerName' => 'Alice', 'sessionId' => $nom, 'interactif' => $id], $this->enTetesJoueur($this->client, 'Alice'));
        $this->assertResponseIsSuccessful();
        $this->client->jsonRequest('POST', "/api/session/$nom/join", ['playerName' => 'Bob', 'interactif' => $id], $this->enTetesJoueur($this->client, 'Bob'));
        $this->assertResponseIsSuccessful();

        return $nom.'|'.$id;
    }

    private function lire(string $partie): ?array
    {
        [$nom, $jeu] = explode('|', $partie) + [1 => null];

        return static::getContainer()->get(Parties::class)->get(Parties::id($nom, $jeu));
    }

    private function appeler(string $partie, string $route, ?string $joueur, array $corps): array
    {
        [$nom, $jeu] = explode('|', $partie) + [1 => ''];
        $enTetes = $this->enTetesJoueur($this->client, $joueur);
        $this->client->jsonRequest('part' === $route ? 'GET' : 'POST', "/api/session/$nom/$route?interactif=$jeu", $corps, $enTetes);

        return json_decode((string) $this->client->getResponse()->getContent(), true) ?? [];
    }

    private function reussir(string $partie, string $route, string $joueur, array $corps = []): array
    {
        $r = $this->appeler($partie, $route, $joueur, $corps);
        $this->assertSame(200, $this->client->getResponse()->getStatusCode(), $route.' '.json_encode($r));

        return $r;
    }

    /** @param array{int, string, string} $attendu statut, code et message */
    private function assertRefus(array $attendu, string $partie, string $route, ?string $joueur, array $corps = []): void
    {
        $avant = [$this->publiees, $this->lire($partie)];
        $r = $this->appeler($partie, $route, $joueur, $corps);
        $this->assertSame($attendu, [$this->client->getResponse()->getStatusCode(), $r['code'] ?? null, $r['error'] ?? null], "$route par ".($joueur ?? 'personne'));
        $this->assertSame(['error', 'code'], array_keys($r));
        $this->assertSame($avant, [$this->publiees, $this->lire($partie)], "$route refusé : rien de publié ni d'enregistré");
    }
}
