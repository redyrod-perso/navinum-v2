<?php

namespace App\Tests\Unit\Api;

use PHPUnit\Framework\TestCase;

/**
 * Les erreurs d'API ont la forme `{ "error": "…", "code": "…" }`, avec un code du catalogue de la librairie
 * (`assets/lib/navinum-api/src/modules/erreurs/Erreurs.js`). Le catalogue est fermé : un code absent s'affiche
 * « Erreur inattendue » (`INCONNU`) dans l'interactif (#219).
 */
final class CodesErreursCatalogueTest extends TestCase
{
    private const CATALOGUE = 'assets/lib/navinum-api/src/modules/erreurs/Erreurs.js';

    /**
     * Chaînes en majuscules du code PHP qui ne sont pas des codes d'erreur. Toute autre chaîne `EN_MAJUSCULES` de
     * `src/` est tenue pour un code d'erreur et doit exister dans le catalogue.
     */
    private const PAS_DES_CODES = [
        'ASC', 'DESC',          // tri Doctrine
        'CASCADE',              // onDelete Doctrine
        'EXTRA_LAZY', 'NULL',   // chargement d'une relation, valeur DQL
        'SUPPRIMER',            // mot de confirmation de la suppression de compte (RGPD)
        'CSP',                  // libellés de formulaires de l'admin
        'RIFF', 'WEBP',         // signature d'une image WebP (analyse de portrait, #405)
        'NAVINUM_URL', 'INTERACTIFS_URL', 'DEFAULT_URI', 'APP_SECRET', 'MERCURE_JWT_SECRET', 'BADGE_CLE', // variables d'environnement (#474)
    ];

    /** Contrôleurs qui répondent en JSON : toute réponse `['error' => …]` y porte un `code`. */
    private const CONTROLEURS_JSON = ['src/Controller/Api', 'src/Controller/SessionController.php', 'src/Partie', 'src/Security'];

    public function testTousLesCodesEmisCoteSymfonySontAuCatalogue(): void
    {
        $catalogue = self::catalogue();
        $horsCatalogue = [];
        foreach (self::fichiersPhp('src') as $fichier) {
            foreach (token_get_all((string) file_get_contents($fichier)) as $jeton) {
                if (!\is_array($jeton) || \T_CONSTANT_ENCAPSED_STRING !== $jeton[0]) {
                    continue;
                }
                $valeur = substr($jeton[1], 1, -1);
                if (!preg_match('/^[A-Z][A-Z_]{2,}$/', $valeur) || str_starts_with($valeur, 'ROLE_')
                    || \in_array($valeur, self::PAS_DES_CODES, true) || \in_array($valeur, ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'], true)) {
                    continue;
                }
                if (!\in_array($valeur, $catalogue, true)) {
                    $horsCatalogue[] = \sprintf('%s:%d %s', self::relatif($fichier), $jeton[2], $valeur);
                }
            }
        }

        $this->assertSame([], $horsCatalogue, "Codes d'erreur absents du catalogue ".self::CATALOGUE.' : utiliser un code existant'
            .' ou l\'ajouter au catalogue (librairie, README, CHANGELOG). Une chaîne qui n\'est pas un code va dans PAS_DES_CODES.');
    }

    public function testToutesLesErreursJsonPortentUnCode(): void
    {
        $sansCode = [];
        foreach (self::CONTROLEURS_JSON as $chemin) {
            foreach (is_dir(self::racine().'/'.$chemin) ? self::fichiersPhp($chemin) : [self::racine().'/'.$chemin] as $fichier) {
                $source = (string) file_get_contents($fichier);
                preg_match_all("/\\[\\s*'error'\\s*=>(?:[^\\[\\]]++|\\[[^\\[\\]]*\\])*\\]/", $source, $tableaux, \PREG_OFFSET_CAPTURE);
                foreach ($tableaux[0] as [$tableau, $position]) {
                    if (!str_contains($tableau, "'code'")) {
                        $sansCode[] = \sprintf('%s:%d', self::relatif($fichier), substr_count($source, "\n", 0, $position) + 1);
                    }
                }
            }
        }

        $this->assertSame([], $sansCode, "Réponses d'erreur sans 'code' (catalogue ".self::CATALOGUE.')');
    }

    public function testLeCatalogueEstLu(): void
    {
        $catalogue = self::catalogue();

        $this->assertContains('VALIDATION', $catalogue);
        $this->assertContains('INTROUVABLE', $catalogue);
        $this->assertContains('INCONNU', $catalogue);
        $this->assertGreaterThan(20, \count($catalogue));
    }

    /** @return list<string> clés de `CODES` dans Erreurs.js */
    private static function catalogue(): array
    {
        $source = (string) file_get_contents(self::racine().'/'.self::CATALOGUE);
        if (!preg_match('/export const CODES = Object\.freeze\(\{(.*?)\n\}\);/s', $source, $bloc)) {
            self::fail('Bloc CODES introuvable dans '.self::CATALOGUE);
        }
        preg_match_all('/^\s+([A-Z][A-Z_]+):\s*\{/m', $bloc[1], $codes);

        return $codes[1];
    }

    /** @return list<string> */
    private static function fichiersPhp(string $dossier): array
    {
        $fichiers = [];
        $iterateur = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(self::racine().'/'.$dossier, \FilesystemIterator::SKIP_DOTS));
        foreach ($iterateur as $fichier) {
            if ('php' === $fichier->getExtension()) {
                $fichiers[] = $fichier->getPathname();
            }
        }
        sort($fichiers);

        return $fichiers;
    }

    private static function racine(): string
    {
        return \dirname(__DIR__, 3);
    }

    private static function relatif(string $fichier): string
    {
        return substr($fichier, \strlen(self::racine()) + 1);
    }
}
