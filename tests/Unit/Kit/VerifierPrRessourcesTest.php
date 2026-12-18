<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\TestCase;

/**
 * Contrôle « ressource en ligne ajoutée » de `bin/verifier-pr.sh` face au bundle isolé d'un moteur tiers (#508) : le
 * nom de `vendor-<moteur>-*.js` change à chaque build, et le code du moteur cite des adresses (documentation,
 * licences). Seules les adresses absentes des anciens bundles du même interactif comptent. Essais sur un dépôt git
 * temporaire (branche `base`, puis commit de la branche à vérifier) ; les adresses sont inventées en `.example` et
 * écrites avec @H@ au lieu du schéma (sinon le contrôle les trouverait dans le diff de ce fichier).
 */
final class VerifierPrRessourcesTest extends TestCase
{
    private const ASSETS = 'public/interactifs/11111111-2222-3333-4444-555555555555/assets/';
    private const ADRESSES_MOTEUR = 'a="@H@cdn.moteur.example/decodeur.js";b="@H@unpkg.example/fflate@0.8.2";';

    private string $racine;

    protected function setUp(): void
    {
        $this->racine = sys_get_temp_dir().'/verifier-pr-'.bin2hex(random_bytes(4));
        mkdir($this->racine.'/bin', 0o777, true);
        copy(\dirname(__DIR__, 3).'/bin/verifier-pr.sh', $this->racine.'/bin/verifier-pr.sh');
        chmod($this->racine.'/bin/verifier-pr.sh', 0o755);
        $this->git('init -q -b base');
        $this->git('config user.email essai@navinum.example');
        $this->git('config user.name essai');
        $this->ecrire('.env', "APP_ENV=dev\n");
        $this->ecrire(self::ASSETS.'vendor-moteur-Ab12Cd.js', self::ADRESSES_MOTEUR.'moteur(1);');
        $this->ecrire(self::ASSETS.'index-Xy34.js', 'jeu(1);');
        $this->commit('base');
        $this->git('checkout -q -b branche');
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->racine));
    }

    public function testBundleDuMoteurRenommeAvecLesMemesAdresses(): void
    {
        $this->git('rm -q '.self::ASSETS.'vendor-moteur-Ab12Cd.js');
        $this->ecrire(self::ASSETS.'vendor-moteur-Q-x9_Z.js', self::ADRESSES_MOTEUR.'moteur(2);extension();');
        $this->commit('nouvelle fonction du moteur');

        $sortie = $this->lancer();

        $this->assertStringContainsString('OK            aucune ressource en ligne', $sortie);
        $this->assertStringNotContainsString('ÉCHEC         ressource en ligne', $sortie);
    }

    public function testAdresseNouvelleDansLeBundleDuMoteur(): void
    {
        $this->git('rm -q '.self::ASSETS.'vendor-moteur-Ab12Cd.js');
        $this->ecrire(self::ASSETS.'vendor-moteur-Q-x9_Z.js', self::ADRESSES_MOTEUR.'c="@H@cdn.autre.example/police.woff2";');
        $this->commit('moteur qui charge une police en ligne');

        $sortie = $this->lancer();

        $this->assertStringContainsString('ÉCHEC         ressource en ligne ajoutée', $sortie);
        $this->assertStringContainsString(self::h('@H@cdn.autre.example/police.woff2'), $sortie);
        $this->assertStringNotContainsString(self::h('@H@cdn.moteur.example/decodeur.js'), $sortie, 'adresse déjà présente avant');
    }

    public function testAdresseNouvelleDansLeCodeDuJeu(): void
    {
        $this->git('rm -q '.self::ASSETS.'vendor-moteur-Ab12Cd.js');
        $this->ecrire(self::ASSETS.'vendor-moteur-Q-x9_Z.js', self::ADRESSES_MOTEUR);
        $this->ecrire(self::ASSETS.'index-Xy34.js', 'jeu(2);charger("@H@cdn.jeu.example/carte.png");');
        $this->ecrire('interactifs/jeu/src/carte.js', "charger('@H@cdn.jeu.example/carte.png')\n");
        $this->commit('carte en ligne');

        $sortie = $this->lancer();

        $this->assertStringContainsString('ÉCHEC         ressource en ligne ajoutée', $sortie);
        $this->assertStringContainsString(self::h('@H@cdn.jeu.example/carte.png'), $sortie);
    }

    public function testNouveauMoteurSignaleEnAvertissement(): void
    {
        $autre = 'public/interactifs/66666666-7777-8888-9999-000000000000/assets/';
        $this->ecrire($autre.'vendor-physique-Zz99.js', 'd="@H@cdn.physique.example/doc";');
        $this->commit('nouvel interactif avec un moteur');

        $sortie = $this->lancer();

        $this->assertStringContainsString('OK            aucune ressource en ligne', $sortie);
        $this->assertStringContainsString('AVERTISSEMENT nouveau bundle vendor-*', $sortie);
        $this->assertStringContainsString(self::h('@H@cdn.physique.example/doc'), $sortie);
    }

    private static function h(string $texte): string
    {
        return str_replace('@H@', 'https:'.'//', $texte);
    }

    private function lancer(): string
    {
        exec('cd '.escapeshellarg($this->racine).' && bin/verifier-pr.sh --base base --sans-build 2>&1', $lignes);

        return implode("\n", $lignes);
    }

    private function ecrire(string $chemin, string $contenu): void
    {
        $fichier = $this->racine.'/'.$chemin;
        if (!is_dir(\dirname($fichier))) {
            mkdir(\dirname($fichier), 0o777, true);
        }
        file_put_contents($fichier, self::h($contenu));
    }

    private function commit(string $message): void
    {
        $this->git('add -A');
        $this->git('commit -q -m '.escapeshellarg($message));
    }

    private function git(string $commande): void
    {
        exec('git -C '.escapeshellarg($this->racine).' '.$commande.' 2>&1', $sortie, $code);
        $this->assertSame(0, $code, implode("\n", $sortie));
    }
}
