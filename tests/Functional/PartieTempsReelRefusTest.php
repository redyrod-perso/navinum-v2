<?php

namespace App\Tests\Functional;

use App\Partie\Signaux;
use App\Tests\Traits\JoueursTrait;
use App\TempsReel\JournalNavigateur;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\MockHub;

/**
 * Refus des routes du temps réel d'une partie (#633) : statut, code et message de chacune, et ordre des contrôles (un
 * appel qui cumule plusieurs fautes reçoit toujours la même réponse).
 */
class PartieTempsReelRefusTest extends WebTestCase
{
    use JoueursTrait;

    private const IDENTIFIE = [401, 'NON_IDENTIFIE', 'Identifie-toi pour jouer en groupe.'];
    private const INTROUVABLE = [404, 'SESSION_INTROUVABLE', 'Session non trouvée'];
    private const NON_JOUEUR = [403, 'NON_AUTORISE', 'Seuls les joueurs du groupe peuvent suivre la partie.'];
    private const LOT = '{"evenements":[]}';

    /**
     * Par route : méthode, corps valide, corps refusé, refus de ce corps, refus d'un visiteur qui n'est pas joueur, corps
     * trop volumineux et son refus.
     *
     * @return iterable<string, array{string, string, ?string, ?array{int, string, string}, array{int, string, string}, ?string, ?array{int, string, string}}>
     */
    public static function routes(): iterable
    {
        $signal = \sprintf('Signal trop volumineux (%d octets au plus).', Signaux::TAILLE_MAX);
        yield 'abonnement' => ['POST', 'abonnement', '{}', null, null, self::NON_JOUEUR, null, null];
        yield 'signal' => ['POST', 'signal', '{"type":"ping"}', '{"type":"Non valable"}',
            [400, 'VALIDATION', 'Type de signal invalide (lettres minuscules, chiffres, « . », « _ », « - », 32 caractères au plus).'],
            [403, 'NON_AUTORISE', 'Seuls les joueurs du groupe peuvent envoyer des signaux.'],
            str_repeat(' ', 4 * Signaux::TAILLE_MAX + 1), [400, 'VALIDATION', $signal]];
        yield 'état lu' => ['GET', 'etat', '', null, null, self::NON_JOUEUR, null, null];
        yield 'état écrit' => ['PUT', 'etat', '{"etat":{},"version":0}', '{"etat":{}}',
            [400, 'VALIDATION', 'La version lue de l\'état est obligatoire (entier, 0 pour un état encore vide).'], self::NON_JOUEUR,
            str_repeat(' ', 2 * 16384 + 1), [400, 'VALIDATION', 'État partagé trop volumineux (16384 octets au plus).']];
        yield 'journal' => ['POST', 'journal', self::LOT, '{}', [400, 'VALIDATION', 'Lot attendu : { evenements: [ … ] }.'], self::NON_JOUEUR,
            str_repeat(' ', JournalNavigateur::TAILLE_CORPS + 1),
            [400, 'VALIDATION', \sprintf('Journal trop volumineux (%d octets au plus).', JournalNavigateur::TAILLE_CORPS)]];
    }

    #[DataProvider('routes')]
    public function testRefusDansLOrdre(string $methode, string $route, string $valide, ?string $faux, ?array $refusFaux, array $refusIntrus, ?string $enorme, ?array $refusEnorme): void
    {
        $client = static::createClient();
        $client->disableReboot();
        $publiees = 0;
        static::getContainer()->set('mercure.hub.default', new MockHub('http://hub.test/.well-known/mercure', new StaticTokenProvider('jwt'), static function () use (&$publiees): string {
            return 'id-'.++$publiees;
        }));
        $groupe = 'groupe-'.bin2hex(random_bytes(4));
        $client->jsonRequest('POST', '/api/session/create', ['playerName' => 'Alice', 'sessionId' => $groupe], $this->enTetesJoueur($client, 'Alice'));
        $this->assertResponseIsSuccessful();
        $avant = $publiees;
        $inconnue = 'inconnue-'.bin2hex(random_bytes(4));

        if (null !== $enorme) { // le poids passe avant tout, même sans jeton
            $this->assertRefus($refusEnorme, $client, $methode, "$inconnue/$route", null, $enorme);
        }
        $this->assertRefus(self::IDENTIFIE, $client, $methode, "$inconnue/$route", null, $faux ?? $valide);
        if (null !== $faux) { // le corps passe avant la partie
            $this->assertRefus($refusFaux, $client, $methode, "$inconnue/$route", 'Alice', $faux);
            $this->assertRefus($refusFaux, $client, $methode, "$groupe/$route", 'Intrus', $faux);
        }
        $this->assertRefus(self::INTROUVABLE, $client, $methode, "$inconnue/$route", 'Alice', $valide);
        $this->assertRefus($refusIntrus, $client, $methode, "$groupe/$route", 'Intrus', $valide);
        $this->assertSame($avant, $publiees, 'rien de publié pour un appel refusé');

        $this->appeler($client, $methode, "$groupe/$route", 'Alice', $valide);
        $this->assertResponseIsSuccessful('même appel par une joueuse de la partie');
    }

    private function appeler(KernelBrowser $client, string $methode, string $chemin, ?string $joueur, string $corps): array
    {
        $client->request($methode, "/api/session/$chemin", server: $this->enTetesJoueur($client, $joueur) + ['CONTENT_TYPE' => 'application/json'], content: $corps);

        return json_decode((string) $client->getResponse()->getContent(), true) ?? [];
    }

    /** @param array{int, string, string} $attendu statut, code et message */
    private function assertRefus(array $attendu, KernelBrowser $client, string $methode, string $chemin, ?string $joueur, string $corps): void
    {
        $r = $this->appeler($client, $methode, $chemin, $joueur, $corps);
        $this->assertSame($attendu, [$client->getResponse()->getStatusCode(), $r['code'] ?? null, $r['error'] ?? null], "$methode $chemin");
        $this->assertSame(['error', 'code'], array_keys($r));
    }
}
