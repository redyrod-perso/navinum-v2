<?php

namespace App\Tests\Unit\Kit;

use App\Entity\Exposition;
use PHPUnit\Framework\TestCase;

/**
 * Couleurs des lignes de parcours (#599) : voir la seconde méthode. Couleurs des joueurs du thème (#332) : `--nv-joueur-1` à `6`, dans la variante nuit (par défaut) et sable. Chacune
 * doit se distinguer des autres joueurs et des couleurs qui ont déjà un sens dans les jeux (progression, récompense,
 * erreur, accent, texte), et rester visible sur le fond et la surface.
 *
 * Écart perçu : ΔE 1976 (distance dans l'espace CIELAB) ; contraste : rapport WCAG (3 pour un élément graphique).
 */
final class CouleursJoueursThemeTest extends TestCase
{
    private const ECART_ROLES = 30.0;
    private const ECART_JOUEURS = 25.0;
    private const CONTRASTE = 3.0;
    private const CONTRASTE_TEXTE = 4.5;
    private const ROLES = ['progression', 'progression-texte', 'recompense', 'erreur', 'accent', 'texte'];

    public function testCouleursDesJoueursDistinctesEtLisiblesDansLesDeuxVariantes(): void
    {
        $css = (string) file_get_contents(\dirname(__DIR__, 3).'/public/theme/navinum.css');
        $css = (string) preg_replace('#/\*.*?\*/#s', '', $css);
        $racine = $this->variables($css, ':root');
        $variantes = ['nuit' => $racine, 'sable' => [...$racine, ...$this->variables($css, '[data-nv-theme="sable"]')]];

        foreach ($variantes as $nom => $variables) {
            $couleur = fn (string $variable): array => $this->rgb($this->resoudre($variables, $variable), "$nom : --nv-$variable");
            $joueurs = [];
            for ($k = 1; $k <= 6; ++$k) {
                $joueurs[$k] = $couleur("joueur-$k");
            }
            foreach ($joueurs as $k => $joueur) {
                foreach (self::ROLES as $role) {
                    $ecart = self::ecart($joueur, $couleur($role));
                    self::assertGreaterThanOrEqual(self::ECART_ROLES, $ecart, \sprintf('%s : joueur %d trop proche de %s (ΔE %.1f)', $nom, $k, $role, $ecart));
                }
                foreach (['fond', 'surface'] as $fond) {
                    $contraste = self::contraste($joueur, $couleur($fond));
                    self::assertGreaterThanOrEqual(self::CONTRASTE, $contraste, \sprintf('%s : joueur %d peu visible sur %s (%.2f)', $nom, $k, $fond, $contraste));
                }
                for ($autre = $k + 1; $autre <= 6; ++$autre) {
                    $ecart = self::ecart($joueur, $joueurs[$autre]);
                    self::assertGreaterThanOrEqual(self::ECART_JOUEURS, $ecart, \sprintf('%s : joueurs %d et %d trop proches (ΔE %.1f)', $nom, $k, $autre, $ecart));
                }
            }
        }
    }

    /** Lignes des parcours (#599) : distinctes entre elles et de la récompense, lisibles en texte (le nom du parcours). */
    public function testCouleursDesLignesDistinctesEtLisiblesDansLesDeuxVariantes(): void
    {
        $css = (string) preg_replace('#/\*.*?\*/#s', '', (string) file_get_contents(\dirname(__DIR__, 3).'/public/theme/navinum.css'));
        $racine = $this->variables($css, ':root');
        foreach (['nuit' => $racine, 'sable' => [...$racine, ...$this->variables($css, '[data-nv-theme="sable"]')]] as $nom => $variables) {
            $couleur = fn (string $variable): array => $this->rgb($this->resoudre($variables, $variable), "$nom : --nv-$variable");
            for ($k = 1; $k <= Exposition::PARCOURS_MAX; ++$k) {
                $ligne = $couleur("ligne-$k");
                foreach (['fond', 'surface'] as $fond) {
                    $contraste = self::contraste($ligne, $couleur($fond));
                    self::assertGreaterThanOrEqual(self::CONTRASTE_TEXTE, $contraste, \sprintf('%s : ligne %d peu lisible sur %s (%.2f)', $nom, $k, $fond, $contraste));
                }
                $voisines = ['recompense'];
                for ($autre = $k + 1; $autre <= Exposition::PARCOURS_MAX; ++$autre) {
                    $voisines[] = "ligne-$autre";
                }
                foreach ($voisines as $voisine) {
                    $ecart = self::ecart($ligne, $couleur($voisine));
                    self::assertGreaterThanOrEqual(self::ECART_ROLES, $ecart, \sprintf('%s : ligne %d trop proche de %s (ΔE %.1f)', $nom, $k, $voisine, $ecart));
                }
            }
        }
    }

    public function testOutilsDeCouleur(): void
    {
        self::assertEqualsWithDelta(100.0, self::ecart([0, 0, 0], [255, 255, 255]), 0.01);
        self::assertSame(0.0, self::ecart([10, 20, 30], [10, 20, 30]));
        self::assertEqualsWithDelta(21.0, self::contraste([0, 0, 0], [255, 255, 255]), 0.01);
        self::assertSame([255, 136, 0], $this->rgb('#f80', 'court'));
    }

    /**
     * Variables `--nv-*` déclarées dans les blocs dont le sélecteur est exactement `$selecteur`.
     *
     * @return array<string, string>
     */
    private function variables(string $css, string $selecteur): array
    {
        $variables = [];
        preg_match_all('/(?:^|(?<=\}))\s*'.preg_quote($selecteur, '/').'\s*\{([^}]*)\}/', $css, $blocs);
        foreach ($blocs[1] as $bloc) {
            preg_match_all('/--nv-([\w-]+)\s*:\s*([^;]+);/', $bloc, $m, \PREG_SET_ORDER);
            foreach ($m as [, $nom, $valeur]) {
                $variables[$nom] = trim($valeur);
            }
        }
        self::assertNotSame([], $variables, "bloc $selecteur introuvable");

        return $variables;
    }

    /** Valeur d'une variable, en suivant les `var(--nv-…)`. */
    private function resoudre(array $variables, string $nom): string
    {
        for ($tours = 0; $tours < 10; ++$tours) {
            self::assertArrayHasKey($nom, $variables, "--nv-$nom non définie");
            $valeur = $variables[$nom];
            if (1 !== preg_match('/^var\(--nv-([\w-]+)\)$/', $valeur, $m)) {
                return $valeur;
            }
            $nom = $m[1];
        }
        self::fail("--nv-$nom : références en boucle");
    }

    /** @return array{int, int, int} */
    private function rgb(string $couleur, string $contexte): array
    {
        self::assertMatchesRegularExpression('/^#([0-9a-f]{3}|[0-9a-f]{6})$/i', $couleur, "$contexte : couleur hexadécimale attendue");
        $hex = ltrim($couleur, '#');
        if (3 === \strlen($hex)) {
            $hex = $hex[0].$hex[0].$hex[1].$hex[1].$hex[2].$hex[2];
        }

        return [(int) hexdec(substr($hex, 0, 2)), (int) hexdec(substr($hex, 2, 2)), (int) hexdec(substr($hex, 4, 2))];
    }

    /** @param array{int, int, int} $rgb */
    private static function lineaire(array $rgb): array
    {
        return array_map(static function (int $v): float {
            $c = $v / 255;

            return $c <= 0.04045 ? $c / 12.92 : (($c + 0.055) / 1.055) ** 2.4;
        }, $rgb);
    }

    /** ΔE 1976 entre deux couleurs [r, g, b]. */
    private static function ecart(array $a, array $b): float
    {
        $lab = static function (array $rgb): array {
            [$r, $g, $bl] = self::lineaire($rgb);
            $f = static fn (float $t): float => $t > 0.008856 ? $t ** (1 / 3) : 7.787 * $t + 16 / 116;
            $x = $f(($r * 0.4124 + $g * 0.3576 + $bl * 0.1805) / 0.95047);
            $y = $f($r * 0.2126 + $g * 0.7152 + $bl * 0.0722);
            $z = $f(($r * 0.0193 + $g * 0.1192 + $bl * 0.9505) / 1.08883);

            return [116 * $y - 16, 500 * ($x - $y), 200 * ($y - $z)];
        };
        [$p, $q] = [$lab($a), $lab($b)];

        return sqrt(($p[0] - $q[0]) ** 2 + ($p[1] - $q[1]) ** 2 + ($p[2] - $q[2]) ** 2);
    }

    /** Rapport de contraste WCAG. */
    private static function contraste(array $a, array $b): float
    {
        $luminance = static function (array $rgb): float {
            [$r, $g, $bl] = self::lineaire($rgb);

            return 0.2126 * $r + 0.7152 * $g + 0.0722 * $bl;
        };
        $l = [$luminance($a), $luminance($b)];
        rsort($l);

        return ($l[0] + 0.05) / ($l[1] + 0.05);
    }
}
