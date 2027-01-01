<?php

namespace App\Tests\Unit\Partie;

use PHPUnit\Framework\TestCase;

/**
 * Le moteur (Symfony, gabarits, configuration, contrôleurs du portail, librairie @navinum/api) est un socle commun à
 * tous les interactifs : aucun nom de jeu dans son code (classes, méthodes, variables, messages, commentaires). Les
 * comportements propres à un jeu se règlent par sa configuration (`x-navinum.epreuve`) ; seuls les tests ont des
 * scénarios propres à chaque jeu (#218).
 *
 * Un nouveau jeu ajoute son nom à NOMS_DE_JEUX (kit du développeur d'interactif).
 */
final class SocleGeneriqueTest extends TestCase
{
    /** Tout le moteur, parcouru récursivement. */
    private const DOSSIERS = ['src', 'templates', 'config', 'assets/controllers', 'assets/lib/navinum-api/src'];
    private const EXTENSIONS = ['php', 'js', 'jsx', 'twig', 'yaml'];
    /** Fichier généré par Symfony (référence de la configuration), hors du code du projet. */
    private const EXCLUS = ['config/reference.php'];

    /**
     * Jeux existants et à venir (#192 à #196, #201 à #203). Permis : « difference » (anglais, singulier : écart entre
     * deux configurations) et « theme » (thème visuel, api.theme).
     */
    private const NOMS_DE_JEUX = '/\b(quiz\w*|questions?|trouvailles?|diff[ée]rences|différence|themes|d[ée]voilement'
        .'|sept[- _]?diff\w*|[ée]nigmes?|restaurateur|faussaire|pile sur la carte|loupe du conservateur|archives[- _]?oubli[ée]es'
        .'|malle [àa] ranger|world[- _]?trip|lever[- _]?de[- _]?rideau|rayon[- _]?de[- _]?soleil|tour[- _]?du[- _]?sonneur|mini[- _]?jeux?)\b/iu';

    /**
     * Noms sans ambiguïté, cherchés aussi À L'INTÉRIEUR des identifiants (`getQuizId`, `jeu_devoilement`), que les
     * limites de mot de NOMS_DE_JEUX laissent passer.
     */
    private const NOMS_DANS_LES_IDENTIFIANTS = '/(quiz|d[ée]voilement|septdiff|sept_diff|faussaire|restaurateur|archivesoubli|archives_oubli|malle_?a_?ranger|worldtrip|lever_?de_?rideau|rayon_?de_?soleil)/iu';

    /** Expressions courantes du français qui contiennent un de ces mots sans désigner un jeu. */
    private const EXPRESSIONS_PERMISES = ['question de confirmation', 'aucune différence'];

    /**
     * Mot permis dans quelques fichiers seulement, où il nomme autre chose qu'un jeu ; les autres noms y restent
     * interdits, même sur la même ligne. « question » (singulier) : champ `question` d'une exposition (#598), petite
     * surprise du portail.
     */
    private const MOTS_PERMIS = [
        '/\bquestion\b/iu' => [
            'src/Entity/Exposition.php', 'src/Form/ExpositionType.php', 'src/Portail/Portail.php',
            'src/JeuxDeDonnees/JeuxDeDonnees.php', 'assets/lib/navinum-api/src/modules/portail/Portail.js',
            'templates/portail/accueil.html.twig', 'assets/controllers/portail/accueil_controller.js',
            'src/Arbre/PageDuPortail.php', 'assets/controllers/portail/apercu_controller.js',
        ],
    ];

    public function testAucunNomDeJeuDansLeMoteur(): void
    {
        $racine = \dirname(__DIR__, 3);
        $trouves = [];
        $lus = 0;
        foreach ($this->fichiers($racine) as $relatif => $fichier) {
            ++$lus;
            foreach (file($fichier) as $n => $ligne) {
                $ligne = self::sansMotsPermis($relatif, $ligne);
                if (!preg_match(self::NOMS_DE_JEUX, $ligne, $m) && !preg_match(self::NOMS_DANS_LES_IDENTIFIANTS, $ligne, $m)) {
                    continue;
                }
                foreach (self::EXPRESSIONS_PERMISES as $permise) {
                    if (false !== mb_stripos($ligne, $permise)) {
                        continue 2;
                    }
                }
                $trouves[] = $relatif.':'.($n + 1).' « '.$m[0].' »';
            }
        }

        $this->assertGreaterThan(200, $lus, 'le garde-fou doit parcourir tout le moteur');
        $this->assertSame([], $trouves, 'nom de jeu dans le socle : rendre le nom et le comportement génériques');
    }

    public function testLaListeDesNomsReconnaitLesJeux(): void
    {
        foreach (['Quiz', 'les questions', 'Dévoilement', 'devoilement', 'sept-differences', 'Énigmes', 'enigme', 'Le faussaire', 'Pile sur la carte'] as $nom) {
            $this->assertMatchesRegularExpression(self::NOMS_DE_JEUX, $nom, $nom);
        }
        foreach (['difference', 'theme', 'carte du musée', 'élément'] as $permis) {
            $this->assertDoesNotMatchRegularExpression(self::NOMS_DE_JEUX, $permis, $permis);
        }
        foreach (['getQuizId', 'jeu_devoilement', 'estSeptDiff'] as $identifiant) {
            $this->assertMatchesRegularExpression(self::NOMS_DANS_LES_IDENTIFIANTS, $identifiant, $identifiant);
        }
    }

    public function testMotPermisDansSesFichiersSeulement(): void
    {
        $this->assertSame('$e->get()', self::sansMotsPermis('src/Entity/Exposition.php', '$e->get()'));
        $this->assertDoesNotMatchRegularExpression(self::NOMS_DE_JEUX, self::sansMotsPermis('src/Entity/Exposition.php', 'private ?string $question'));
        $this->assertMatchesRegularExpression(self::NOMS_DE_JEUX, self::sansMotsPermis('src/Entity/Exposition.php', 'question du quiz'), 'les autres noms restent interdits');
        $this->assertMatchesRegularExpression(self::NOMS_DE_JEUX, self::sansMotsPermis('src/Entity/Parcours.php', 'question'), 'ailleurs, le mot reste interdit');
    }

    private static function sansMotsPermis(string $relatif, string $ligne): string
    {
        foreach (self::MOTS_PERMIS as $mot => $fichiers) {
            $ligne = \in_array($relatif, $fichiers, true) ? preg_replace($mot, '', $ligne) : $ligne;
        }

        return $ligne;
    }

    /** @return iterable<string, string> chemin relatif => chemin absolu */
    private function fichiers(string $racine): iterable
    {
        foreach (self::DOSSIERS as $dossier) {
            $iterateur = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator("$racine/$dossier", \FilesystemIterator::SKIP_DOTS));
            foreach ($iterateur as $fichier) {
                $relatif = substr($fichier->getPathname(), \strlen($racine) + 1);
                if ($fichier->isFile() && \in_array($fichier->getExtension(), self::EXTENSIONS, true) && !\in_array($relatif, self::EXCLUS, true)) {
                    yield $relatif => $fichier->getPathname();
                }
            }
        }
    }
}
