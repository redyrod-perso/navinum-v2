<?php

namespace App\Tests\Functional;

use App\Avatar\AnalyseImpossible;
use App\Avatar\AnalysePortrait;
use App\Avatar\AnalyseurPortrait;
use App\Entity\Visiteur;
use App\Service\AvatarReglages;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Uid\Uuid;

/**
 * Avatar composé à partir d'une photo (#405, partie 1) : API du portail, avec un analyseur simulé (aucun appel réel).
 * Réponse filtrée aux valeurs du créateur, image vérifiée sur son contenu, consentement, moins de 15 ans, limite par
 * jour, échec du modèle, rien d'écrit.
 */
class AnalysePortraitTest extends WebTestCase
{
    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
    }

    /** Analyseur simulé : rend la réponse réglée, retient ce qu'il a reçu. */
    private function simuler(array|\Throwable $reponse = [], bool $disponible = true): object
    {
        $faux = new class($reponse, $disponible) implements AnalyseurPortrait {
            /** @var list<array{image: string, type: string, schema: array, consigne: string}> */
            public array $appels = [];

            public function __construct(private array|\Throwable $reponse, private bool $disponible)
            {
            }

            public function disponible(): bool
            {
                return $this->disponible;
            }

            public function analyser(string $image, string $type, array $schema, string $consigne): array
            {
                $this->appels[] = ['image' => $image, 'type' => $type, 'schema' => $schema, 'consigne' => $consigne];
                if ($this->reponse instanceof \Throwable) {
                    throw $this->reponse;
                }

                return $this->reponse;
            }
        };
        static::getContainer()->set(AnalyseurPortrait::class, $faux);

        return $faux;
    }

    /** Image JPEG (ou WebP) réelle, en mémoire, avec un marqueur dans un segment de commentaire JPEG. */
    private static function image(int $cote = 64, string $format = 'jpeg', string $marqueur = ''): string
    {
        $gd = imagecreatetruecolor($cote, $cote);
        imagefilledrectangle($gd, 0, 0, $cote - 1, $cote - 1, imagecolorallocate($gd, 180, 120, 90));
        ob_start();
        'webp' === $format ? imagewebp($gd) : imagejpeg($gd);
        $octets = (string) ob_get_clean();
        if ('' !== $marqueur) {
            $octets = "\xFF\xD8\xFF\xFE".pack('n', \strlen($marqueur) + 2).$marqueur.substr($octets, 2);
        }

        return $octets;
    }

    private function invite(string $pseudo = 'Léa'): array
    {
        $this->client->jsonRequest('POST', '/api/visiteur/invite', ['pseudo' => $pseudo]);

        return json_decode((string) $this->client->getResponse()->getContent(), true);
    }

    private function analyser(?string $jeton, array $donnees): array
    {
        $this->client->jsonRequest('POST', '/api/portail/avatar/analyse', $donnees, $jeton ? ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton] : []);
        $r = $this->client->getResponse();

        return ['status' => $r->getStatusCode(), 'body' => json_decode((string) $r->getContent(), true)];
    }

    private function etat(?string $jeton = null): array
    {
        $this->client->request('GET', '/api/portail/avatar/analyse', server: $jeton ? ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton] : []);

        return json_decode((string) $this->client->getResponse()->getContent(), true);
    }

    public function testSansJetonCloudflareLaPhotoNEstPasProposee(): void
    {
        // Configuration du dépôt (aucun jeton) : analyseur désactivé
        $this->assertSame(['disponible' => false, 'autorise' => null], $this->etat());
        $jeton = $this->invite()['token'];
        $r = $this->analyser($jeton, ['image' => base64_encode(self::image()), 'consentement' => true]);
        $this->assertSame([503, 'SERVEUR'], [$r['status'], $r['body']['code']]);
        $this->assertSame(401, $this->analyser(null, ['image' => base64_encode(self::image()), 'consentement' => true])['status']);
    }

    public function testPropositionLimiteeAuxReglagesDemandesEtAuxValeursDuCreateur(): void
    {
        $faux = $this->simuler(['coupe' => 'boucles', 'cheveux' => 'roux', 'peau' => 'verte', 'accessoire' => 'lunettes',
            'visage' => 'rond', 'description' => 'une personne souriante', 'yeux' => 'constructor']);
        $invite = $this->invite();
        $this->assertSame(['disponible' => true, 'autorise' => true], $this->etat($invite['token']));

        $image = self::image();
        $r = $this->analyser($invite['token'], ['image' => 'data:image/jpeg;base64,'.base64_encode($image), 'consentement' => true]);
        $this->assertSame(200, $r['status']);
        $this->assertSame(['proposition' => ['coupe' => 'boucles', 'cheveux' => 'roux', 'accessoire' => 'lunettes']], $r['body'],
            'valeur hors du créateur (peau) et réglages non demandés (visage, description, yeux) ignorés');

        // Ce que reçoit l'analyseur : l'image telle quelle, son type lu dans son contenu, un schéma fermé
        [$appel] = $faux->appels;
        $this->assertSame([$image, 'image/jpeg'], [$appel['image'], $appel['type']]);
        $valeurs = AvatarReglages::valeurs();
        $this->assertSame(AnalysePortrait::REGLAGES_DEMANDES, $appel['schema']['required']);
        $this->assertFalse($appel['schema']['additionalProperties']);
        foreach (AnalysePortrait::REGLAGES_DEMANDES as $cle) {
            $this->assertSame($valeurs[$cle], $appel['schema']['properties'][$cle]['enum'], $cle);
            $this->assertStringContainsString($valeurs[$cle][0], $appel['consigne']);
        }

        // WebP accepté (base64 sans préfixe)
        $r = $this->analyser($invite['token'], ['image' => base64_encode(self::image(format: 'webp')), 'consentement' => true]);
        $this->assertSame(200, $r['status']);
        $this->assertSame('image/webp', $faux->appels[1]['type']);
    }

    public function testConsentementEtImageVerifies(): void
    {
        $faux = $this->simuler(['coupe' => 'courts']);
        $jeton = $this->invite()['token'];
        $jpeg = base64_encode(self::image());
        $gd = imagecreatetruecolor(8, 8);
        ob_start();
        imagepng($gd);
        $png = base64_encode((string) ob_get_clean());

        $refus = [
            'sans consentement' => ['image' => $jpeg],
            'consentement faux' => ['image' => $jpeg, 'consentement' => false],
            'consentement en texte' => ['image' => $jpeg, 'consentement' => 'true'],
            'sans image' => ['consentement' => true],
            'image vide' => ['image' => '', 'consentement' => true],
            'pas du base64' => ['image' => '@@@ pas une image @@@', 'consentement' => true],
            'PNG annoncé en JPEG' => ['image' => 'data:image/jpeg;base64,'.$png, 'consentement' => true],
            'en-tête JPEG, contenu faux' => ['image' => base64_encode("\xFF\xD8\xFF".str_repeat('x', 200)), 'consentement' => true],
            'trop grande' => ['image' => base64_encode(self::image(1100)), 'consentement' => true],
            'trop lourde' => ['image' => base64_encode("\xFF\xD8\xFF".random_bytes(AnalysePortrait::POIDS_MAX)), 'consentement' => true],
            'image en tableau' => ['image' => [$jpeg], 'consentement' => true],
        ];
        foreach ($refus as $cas => $donnees) {
            $r = $this->analyser($jeton, $donnees);
            $this->assertSame([400, 'VALIDATION'], [$r['status'], $r['body']['code'] ?? null], $cas);
        }
        $this->assertSame([], $faux->appels, 'rien n\'est envoyé à l\'analyseur');

        // L'image la plus lourde acceptée tient, en base64 dans du JSON, sous la limite de 1 MB du Caddyfile
        $this->assertLessThan(1_000_000, (int) ceil(AnalysePortrait::POIDS_MAX * 4 / 3) + 200);

        // Corps démesuré : refusé sans être décodé
        $this->client->request('POST', '/api/portail/avatar/analyse', server: ['HTTP_AUTHORIZATION' => 'Bearer '.$jeton, 'CONTENT_TYPE' => 'application/json'],
            content: '{"consentement":true,"image":"'.str_repeat('A', 1_000_001).'"}');
        $this->assertSame(400, $this->client->getResponse()->getStatusCode());
    }

    public function testMoinsDe15AnsSansAccordDesParents(): void
    {
        $faux = $this->simuler(['coupe' => 'courts']);
        $invite = $this->invite('Tom');
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $visiteur = $em->getRepository(Visiteur::class)->find(Uuid::fromString($invite['visiteur']['id']));
        $visiteur->setDateNaissance(new \DateTimeImmutable('-14 years -11 months'));
        $em->flush();

        $this->assertSame(['disponible' => true, 'autorise' => false], $this->etat($invite['token']));
        $r = $this->analyser($invite['token'], ['image' => base64_encode(self::image()), 'consentement' => true]);
        $this->assertSame([403, 'NON_AUTORISE'], [$r['status'], $r['body']['code']]);
        $this->assertSame([], $faux->appels);

        // Âge calculé au jour près ; sans date de naissance, le consentement du joueur suffit
        $analyse = static::getContainer()->get(AnalysePortrait::class);
        $aujourdhui = new \DateTimeImmutable('2026-12-11');
        $this->assertTrue($analyse->autorise((new Visiteur())->setDateNaissance(new \DateTimeImmutable('2011-12-11')), $aujourdhui), '15 ans ce jour');
        $this->assertFalse($analyse->autorise((new Visiteur())->setDateNaissance(new \DateTimeImmutable('2011-12-12')), $aujourdhui), '15 ans demain');
        $this->assertTrue($analyse->autorise(new Visiteur(), $aujourdhui));
    }

    public function testCinqAnalysesParJourEtParVisiteur(): void
    {
        $this->simuler(['coupe' => 'courts']);
        $image = base64_encode(self::image());
        $lea = $this->invite('Léa')['token'];
        for ($i = 1; $i <= 5; ++$i) {
            $this->assertSame(200, $this->analyser($lea, ['image' => $image, 'consentement' => true])['status'], "analyse $i");
        }
        $r = $this->analyser($lea, ['image' => $image, 'consentement' => true]);
        $this->assertSame([429, 'TROP_DE_TENTATIVES'], [$r['status'], $r['body']['code']]);
        $this->assertSame(200, $this->analyser($this->invite('Ana')['token'], ['image' => $image, 'consentement' => true])['status'], 'un autre visiteur');
    }

    public function testEchecDuModeleEtRienNEstEcrit(): void
    {
        $debut = time();
        $marqueur = 'portrait-'.bin2hex(random_bytes(8));
        $image = self::image(marqueur: $marqueur);
        $this->assertNotFalse(getimagesizefromstring($image), 'image du test valide');

        $this->simuler(new AnalyseImpossible('Aucun modèle n\'a pu analyser le portrait.'));
        $r = $this->analyser($this->invite()['token'], ['image' => base64_encode($image), 'consentement' => true]);
        $this->assertSame([503, 'SERVEUR'], [$r['status'], $r['body']['code']]);
        $this->assertStringNotContainsString($marqueur, (string) $this->client->getResponse()->getContent());

        // Ni journal, ni fichier temporaire ne contient l'image (sous-dossiers illisibles ignorés : ceux du système en CI)
        $projet = \dirname(__DIR__, 2);
        $dossiers = array_filter([$projet.'/var/log', sys_get_temp_dir(), ini_get('upload_tmp_dir') ?: null], fn (?string $d): bool => null !== $d && is_dir($d));
        $extrait = substr(base64_encode($image), 0, 40);
        foreach ($dossiers as $dossier) {
            foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($dossier, \FilesystemIterator::SKIP_DOTS), \RecursiveIteratorIterator::LEAVES_ONLY, \RecursiveIteratorIterator::CATCH_GET_CHILD) as $fichier) {
                if (!$fichier->isFile() || !$fichier->isReadable() || $fichier->getMTime() < $debut || $fichier->getSize() > 50_000_000) {
                    continue;
                }
                $contenu = (string) file_get_contents($fichier->getPathname());
                $this->assertStringNotContainsString($marqueur, $contenu, $fichier->getPathname());
                $this->assertStringNotContainsString($extrait, $contenu, $fichier->getPathname());
            }
        }
    }
}
