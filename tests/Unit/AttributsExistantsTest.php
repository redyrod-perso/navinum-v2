<?php

namespace App\Tests\Unit;

use PHPUnit\Framework\TestCase;

/**
 * Garde-fou (#46) : PHP ignore sans rien dire un attribut dont la classe n'existe pas. En Symfony 8,
 * `Symfony\Component\Routing\Annotation\Route` a disparu : les routes déclarées avec lui n'existaient simplement plus
 * (déconnexion, sessions des visiteurs, API…). Chaque attribut du code doit désigner une classe qui existe.
 */
class AttributsExistantsTest extends TestCase
{
    public function testChaqueAttributDesigneUneClasseQuiExiste(): void
    {
        $racine = \dirname(__DIR__, 2).'/src/';
        $inconnus = [];
        $classes = 0;
        $fichiers = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($racine, \FilesystemIterator::SKIP_DOTS));
        foreach ($fichiers as $fichier) {
            if ('php' !== $fichier->getExtension()) {
                continue;
            }
            $classe = 'App\\'.str_replace('/', '\\', substr($fichier->getPathname(), \strlen($racine), -4));
            if (!class_exists($classe) && !interface_exists($classe) && !trait_exists($classe) && !enum_exists($classe)) {
                continue; // fichier sans classe (ex. config)
            }
            ++$classes;
            $r = new \ReflectionClass($classe);
            $porteurs = [$r, ...$r->getMethods(), ...$r->getProperties(), ...$r->getReflectionConstants()];
            foreach ($r->getMethods() as $methode) {
                array_push($porteurs, ...$methode->getParameters());
            }
            foreach ($porteurs as $porteur) {
                foreach ($porteur->getAttributes() as $attribut) {
                    if (!class_exists($attribut->getName())) {
                        $inconnus[] = $classe.' : #['.$attribut->getName().']';
                    }
                }
            }
        }

        $this->assertGreaterThan(50, $classes, 'classes de src/ parcourues');
        $this->assertSame([], array_values(array_unique($inconnus)), 'attributs ignorés par PHP : classe introuvable');
    }
}
