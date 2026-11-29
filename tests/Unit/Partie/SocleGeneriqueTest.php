<?php

namespace App\Tests\Unit\Partie;

use PHPUnit\Framework\TestCase;

/**
 * Le moteur (parties, gamification, portail, configuration, bandeau) est un socle commun à tous les interactifs :
 * aucun nom de jeu dans son code (classes, méthodes, variables, messages, commentaires). Les comportements propres à un jeu se règlent par sa configuration
 * (`x-navinum.epreuve`) ; seuls les tests ont des scénarios propres à chaque jeu.
 */
final class SocleGeneriqueTest extends TestCase
{
    private const FICHIERS = [
        'src/Partie',
        'src/Controller/SessionController.php',
        'src/Gamification',
        'src/Portail',
        'src/Service/ConfigSchema.php',
        'assets/lib/navinum-api/src/modules/multijoueur',
        'assets/lib/navinum-api/src/modules/bandeau',
        'assets/lib/navinum-api/src/resources/SessionAPI.js',
    ];

    // Permis : « difference » (anglais, singulier : écart entre deux configurations) et « theme » (thème visuel, api.theme)
    private const NOMS_DE_JEUX = '/\b(quiz\w*|questions?|trouvailles?|diff[ée]rences|différence|themes)\b/iu';

    public function testAucunNomDeJeuDansLeMoteurDesParties(): void
    {
        $racine = \dirname(__DIR__, 3);
        $trouves = [];
        foreach (self::FICHIERS as $chemin) {
            $fichiers = is_dir("$racine/$chemin") ? glob("$racine/$chemin/*.{php,js}", \GLOB_BRACE) : ["$racine/$chemin"];
            $this->assertNotEmpty($fichiers, $chemin);
            foreach ($fichiers as $fichier) {
                foreach (file($fichier) as $n => $ligne) {
                    if (preg_match(self::NOMS_DE_JEUX, $ligne, $m)) {
                        $trouves[] = substr($fichier, \strlen($racine) + 1).':'.($n + 1).' « '.$m[0].' »';
                    }
                }
            }
        }
        $this->assertSame([], $trouves, 'nom de jeu dans le socle : rendre le nom et le comportement génériques');
    }
}
