<?php

namespace App\Tests\Unit;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Finder\Finder;

/**
 * #224 : les pages de Navinum (admin, portail, e-mails exclus) ne chargent aucun script, feuille de style ni police
 * depuis Internet (CDN) : elles doivent fonctionner sur le réseau local d'un musée. Les bibliothèques passent par
 * AssetMapper (importmap.php).
 */
final class SansRessourceEnLigneTest extends TestCase
{
    public function testAucunScriptNiFeuilleDeStyleExterneDansLesTemplates(): void
    {
        $fautifs = [];
        $finder = (new Finder())->files()->in(\dirname(__DIR__, 2).'/templates')->name('*.twig')->exclude('emails');
        foreach ($finder as $fichier) {
            $contenu = $fichier->getContents();
            if (preg_match_all('#<(?:script|link)\b[^>]*\b(?:src|href)\s*=\s*["\'](?:https?:)?//[^"\']+#i', $contenu, $m)
                || preg_match_all('#\bcdn\.[a-z]#i', $contenu, $m)) {
                $fautifs[] = $fichier->getRelativePathname().' : '.implode(', ', $m[0]);
            }
        }
        $this->assertSame([], $fautifs, 'ressources en ligne : à servir par AssetMapper');
    }
}
