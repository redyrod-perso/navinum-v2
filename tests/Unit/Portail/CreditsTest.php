<?php

namespace App\Tests\Unit\Portail;

use App\Portail\Credits;
use App\Portail\Licences;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Crédits déclarés par les manifestes et adresses des licences (#447). */
final class CreditsTest extends TestCase
{
    /** @return iterable<array{0: ?string, 1: ?string}> */
    public static function licences(): iterable
    {
        yield ['CC BY-SA 3.0', 'https://creativecommons.org/licenses/by-sa/3.0/deed.fr'];
        yield [' cc by 4.0 ', 'https://creativecommons.org/licenses/by/4.0/deed.fr'];
        yield ['CC-BY-NC-ND-2.5', 'https://creativecommons.org/licenses/by-nc-nd/2.5/deed.fr'];
        yield ['CC0', 'https://creativecommons.org/publicdomain/zero/1.0/deed.fr'];
        yield ['Licence Ouverte Etalab 2.0', 'https://www.etalab.gouv.fr/licence-ouverte-open-licence/'];
        yield ['CC BY-SA', null]; // sans version : on ne devine pas laquelle
        yield ['CC BY-SA 9.0', null];
        yield ['Domaine public', null];
        yield ['Création Navinum', null];
        yield [null, null];
    }

    #[DataProvider('licences')]
    public function testAdresseDUneLicence(?string $licence, ?string $adresse): void
    {
        $this->assertSame($adresse, Licences::adresse($licence));
    }

    public function testCreditsValides(): void
    {
        $this->assertSame([], Credits::erreurs([]));
        $this->assertSame([], Credits::erreurs([
            ['titre' => 'Un pont', 'auteur' => 'Ada', 'source' => 'https://exemple.org/pont', 'licence' => 'CC BY 4.0', 'modifications' => 'Recadrée.'],
            ['titre' => 'Une gravure', 'licence' => 'Domaine public'],
            ['titre' => 'Une police', 'licence' => 'OFL 1.1', 'licenceUrl' => 'https://exemple.org/ofl'],
        ]));
    }

    /** @return iterable<string, array{0: mixed, 1: string}> */
    public static function fautes(): iterable
    {
        $bon = ['titre' => 'Un pont', 'auteur' => 'Ada', 'licence' => 'CC BY 4.0'];
        yield 'pas une liste' => [$bon, 'une liste de crédits est attendue'];
        yield 'texte' => ['Ada', 'une liste de crédits est attendue'];
        yield 'élément texte' => [[$bon, 'Ada'], 'crédit 2 : un objet'];
        yield 'champ inconnu' => [[$bon + ['license' => 'x']], 'champ « license » inconnu'];
        yield 'sans titre' => [[['licence' => 'CC0', 'titre' => ' ']], '« titre » est obligatoire'];
        yield 'sans licence' => [[['titre' => 'Un pont']], '« licence » est obligatoire'];
        yield 'auteur exigé par la licence' => [[['titre' => 'Un pont', 'licence' => 'CC BY-SA 4.0']], '« auteur » est obligatoire avec la licence « CC BY-SA 4.0 »'];
        yield 'trop long' => [[['auteur' => str_repeat('a', 256)] + $bon], '« auteur » doit être un texte de 255 caractères au plus'];
        yield 'pas un texte' => [[['titre' => ['a']] + $bon], '« titre » doit être un texte'];
        yield 'adresse de licence' => [[$bon + ['licenceUrl' => 'javascript:alert(1)']], '« licenceUrl » doit être une adresse http(s)'];
        yield 'trop de crédits' => [array_fill(0, 201, $bon), '200 crédits au plus'];
    }

    #[DataProvider('fautes')]
    public function testFautesRefusees(mixed $credits, string $message): void
    {
        $this->assertStringContainsString($message, implode("\n", Credits::erreurs($credits)));
    }

    /** Lien « Crédits » d'un jeu (`#interactif-<id>`, #614) : le titre de la section n'est pas caché par l'en-tête collant. */
    public function testAncreDUnJeuSousLEntete(): void
    {
        $css = (string) file_get_contents(\dirname(__DIR__, 3).'/assets/styles/portail.css');
        $this->assertMatchesRegularExpression('/\.portail-texte section\[id\] \{ scroll-margin-top: 5rem;/', $css);
    }

    /** Mention du logo ou des avatars (#614) : un fichier à remplir, sans changer le code. */
    public function testCreditsDeNavinum(): void
    {
        $livre = \dirname(__DIR__, 3).'/public/theme/credits.json';
        $this->assertSame([], Credits::erreurs(json_decode((string) file_get_contents($livre), true, 512, \JSON_THROW_ON_ERROR)));

        $fichier = (string) tempnam(sys_get_temp_dir(), 'credits');
        try {
            file_put_contents($fichier, (string) json_encode([['titre' => 'Avatars', 'auteur' => 'Ada', 'licence' => 'CC BY 4.0']]));
            $credits = Credits::duFichier($fichier);
            $this->assertCount(1, $credits);
            $this->assertSame(['Avatars', 'Ada', 'https://creativecommons.org/licenses/by/4.0/deed.fr'], [$credits[0]['titre'], $credits[0]['auteur'], $credits[0]['licenceUrl']]);
            foreach (['', '{', '[]', '{"titre": "Avatars"}', '[{"titre": "Avatars", "licence": "CC BY 4.0"}]'] as $contenu) {
                file_put_contents($fichier, $contenu);
                $this->assertSame([], Credits::duFichier($fichier), $contenu);
            }
        } finally {
            unlink($fichier);
        }
        $this->assertSame([], Credits::duFichier($fichier), 'fichier absent');
    }

    /** Une image livrée sous une licence qui exige l'auteur est créditée dans la clé `credits` du même manifeste. */
    public function testManifestesLivres(): void
    {
        $manifestes = glob(\dirname(__DIR__, 3).'/public/interactifs/*/navinum.json') ?: [];
        $this->assertNotEmpty($manifestes);
        foreach ($manifestes as $fichier) {
            $manifeste = json_decode((string) file_get_contents($fichier), true, 512, \JSON_THROW_ON_ERROR);
            $credits = $manifeste['credits'] ?? [];
            $this->assertSame([], Credits::erreurs($credits), $fichier);
            $textes = [];
            array_walk_recursive($manifeste, static function ($v, $cle) use (&$textes): void {
                if ('credit' === $cle || 'licence' === $cle) {
                    $textes[] = (string) $v;
                }
            });
            if ([] !== preg_grep('/CC[ -]BY/i', $textes)) {
                $this->assertNotEmpty($credits, "$fichier : œuvre sous licence CC BY sans clé « credits »");
            }
        }
    }
}
