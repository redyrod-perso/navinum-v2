<?php

namespace App\Tests\Unit\Kit;

use PHPUnit\Framework\TestCase;

/**
 * Marque blanche (#220) : dans le thème `public/theme/navinum.css`, une couleur n'apparaît que dans la définition
 * d'une variable `--nv-*` ; les composants n'utilisent que ces variables (un musée les redéfinit sans toucher au reste).
 */
final class ThemeSansCouleurEnDurTest extends TestCase
{
    private const COULEUR = '/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/i';

    public function testAucuneCouleurEnDurHorsDesVariables(): void
    {
        $css = (string) file_get_contents(\dirname(__DIR__, 3).'/public/theme/navinum.css');
        // Commentaires retirés (en gardant les sauts de ligne pour les numéros)
        $css = (string) preg_replace_callback('#/\*.*?\*/#s', static fn (array $m): string => str_repeat("\n", substr_count($m[0], "\n")), $css);

        $fautes = [];
        foreach (explode("\n", $css) as $i => $ligne) {
            foreach (explode(';', $ligne) as $declaration) {
                if (1 === preg_match(self::COULEUR, $declaration) && 1 !== preg_match('/^\s*(?:[^{]*\{\s*)?--nv-[\w-]+\s*:/', $declaration)) {
                    $fautes[] = 'ligne '.($i + 1).' : '.trim($declaration);
                }
            }
        }

        self::assertSame([], $fautes, 'Couleur en dur dans le thème : la définir dans une variable --nv-*');
    }
}
