<?php

namespace App\Tests\Unit\Avatar;

use App\Avatar\AnalyseImpossible;
use App\Avatar\AnalysePortrait;
use App\Avatar\AnalyseurPortraitCloudflare;
use App\Avatar\AnalyseurPortraitDesactive;
use App\Avatar\AnalyseurPortraitFabrique;
use PHPUnit\Framework\TestCase;
use Psr\Log\AbstractLogger;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/** Appel de Cloudflare Workers AI pour l'analyse d'un portrait (#405), avec un client HTTP simulé. */
class AnalyseurPortraitCloudflareTest extends TestCase
{
    private const MODELES = ['@cf/modele/premier', '@cf/modele/secours'];

    private function journal(): AbstractLogger
    {
        return new class extends AbstractLogger {
            public array $lignes = [];

            public function log($level, string|\Stringable $message, array $context = []): void
            {
                $this->lignes[] = $message.' '.json_encode($context);
            }
        };
    }

    public function testAppelUnModeleDeVisionAvecUneReponseEnJsonContrainte(): void
    {
        $requetes = [];
        $http = new MockHttpClient(function (string $methode, string $url, array $options) use (&$requetes) {
            $requetes[] = [$methode, $url, $options];

            return new MockResponse(json_encode(['success' => true, 'result' => ['response' => ['coupe' => 'longs', 'accessoire' => 'aucun']]]));
        });
        $analyseur = new AnalyseurPortraitCloudflare($http, $this->journal(), 'compte-essai', 'jeton-essai', self::MODELES);

        $this->assertTrue($analyseur->disponible());
        $this->assertSame(['coupe' => 'longs', 'accessoire' => 'aucun'], $analyseur->analyser('octets', 'image/webp', AnalysePortrait::schema(), 'consigne'));
        [[$methode, $url, $options]] = $requetes;
        $this->assertSame(['POST', 'https://api.cloudflare.com/client/v4/accounts/compte-essai/ai/run/@cf/modele/premier'], [$methode, $url]);
        $this->assertContains('Authorization: Bearer jeton-essai', $options['headers']);
        $corps = json_decode($options['body'], true);
        $this->assertSame('consigne', $corps['messages'][0]['content']);
        $this->assertSame('data:image/webp;base64,'.base64_encode('octets'), $corps['messages'][1]['content'][1]['image_url']['url']);
        $this->assertSame(['type' => 'json_schema', 'json_schema' => AnalysePortrait::schema()], $corps['response_format']);
        $this->assertSame(0, $corps['temperature']);
    }

    public function testModeleDeSecoursPuisEchecSansRienJournaliserDeLImage(): void
    {
        $reponses = [
            new MockResponse('{"errors":["surcharge"]}', ['http_code' => 503]),
            new MockResponse(json_encode(['result' => ['response' => "```json\n{\"coupe\": \"boucles\"}\n```"]])),
        ];
        $http = new MockHttpClient($reponses);
        $analyseur = new AnalyseurPortraitCloudflare($http, $journal = $this->journal(), 'compte', 'jeton-secret', self::MODELES);
        $this->assertSame(['coupe' => 'boucles'], $analyseur->analyser('image-secrete', 'image/jpeg', [], 'consigne'), 'le secours répond');
        $this->assertSame(2, $http->getRequestsCount());

        // Tous en échec (erreur, réponse illisible, réseau) : AnalyseImpossible
        $http = new MockHttpClient([
            new MockResponse(json_encode(['result' => ['response' => 'je ne peux pas']])),
            new MockResponse('', ['error' => 'réseau coupé']),
        ]);
        $analyseur = new AnalyseurPortraitCloudflare($http, $journal, 'compte', 'jeton-secret', self::MODELES);
        try {
            $analyseur->analyser('image-secrete', 'image/jpeg', [], 'consigne');
            $this->fail('AnalyseImpossible attendue');
        } catch (AnalyseImpossible $e) {
            $this->assertStringNotContainsString('image-secrete', $e->getMessage());
        }
        $this->assertCount(3, $journal->lignes);
        foreach ($journal->lignes as $ligne) {
            foreach (['image-secrete', base64_encode('image-secrete'), 'jeton-secret', 'surcharge'] as $interdit) {
                $this->assertStringNotContainsString($interdit, $ligne);
            }
        }
    }

    public function testLectureDeLaReponse(): void
    {
        $this->assertSame(['coupe' => 'courts'], AnalyseurPortraitCloudflare::proposition(['result' => ['response' => ['coupe' => 'courts']]]));
        $this->assertSame(['coupe' => 'courts'], AnalyseurPortraitCloudflare::proposition(['result' => ['response' => '{"coupe":"courts"}']]));
        foreach ([[], ['result' => []], ['result' => ['response' => 'texte']], ['result' => ['response' => '["courts"]']], ['result' => ['response' => []]], ['result' => ['response' => 42]]] as $donnees) {
            $this->assertNull(AnalyseurPortraitCloudflare::proposition($donnees), json_encode($donnees));
        }
    }

    public function testFabrique(): void
    {
        $http = new MockHttpClient();
        $journal = $this->journal();
        $this->assertInstanceOf(AnalyseurPortraitDesactive::class, (new AnalyseurPortraitFabrique($http, $journal, '', '', implode(',', self::MODELES)))->creer());
        $this->assertInstanceOf(AnalyseurPortraitDesactive::class, (new AnalyseurPortraitFabrique($http, $journal, 'compte', null, implode(',', self::MODELES)))->creer());
        $this->assertInstanceOf(AnalyseurPortraitDesactive::class, (new AnalyseurPortraitFabrique($http, $journal, 'compte', 'jeton', ' , '))->creer());
        $this->assertInstanceOf(AnalyseurPortraitCloudflare::class, (new AnalyseurPortraitFabrique($http, $journal, 'compte', 'jeton', ' @cf/a , @cf/b '))->creer());

        $desactive = new AnalyseurPortraitDesactive();
        $this->assertFalse($desactive->disponible());
        $this->expectException(AnalyseImpossible::class);
        $desactive->analyser('x', 'image/jpeg', [], '');
    }
}
