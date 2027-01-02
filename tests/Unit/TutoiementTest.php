<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Finder\Finder;
use Symfony\Component\Yaml\Yaml;

/**
 * On tutoie le visiteur partout (#610) : portail, pages de compte, e-mails, erreurs, librairie et jeux.
 *
 * Hors du test : l'admin (il s'adresse à l'organisateur, vouvoyé), les éditeurs et l'aperçu des jeux ouverts dans
 * l'admin, les titres et descriptions du schéma de configuration, et le texte des pages légales rédigé par le musée.
 */
final class TutoiementTest extends TestCase
{
    private const RACINE = __DIR__.'/../..';

    /** « vous », « votre »… ou un verbe en « -ez », sauf les mots courants et les noms propres qui finissent ainsi. */
    private const VOUVOIEMENT = '/\b(?:vous|votre|vos|vôtres?)\b|\b(?!(?:chez|assez|nez|rez|suez|vélasquez|ravez|saviez)\b)\p{L}{2,}ez\b/iu';

    /** Fichiers lus par l'organisateur, dans l'admin, ou par le développeur d'un jeu. */
    private const POUR_L_ADMIN = [
        'assets/lib/navinum-api/src/modules/apercu/',
        'assets/lib/navinum-api/src/modules/editeur/',
        '/src/editeur/',
        '/src/logique/editeur.js',
        '/src/logique/apercu.js',
        // Erreurs d'un manifeste, lues par le développeur du jeu
        'src/Partie/Bots.php',
        'src/Partie/Difficultes.php',
    ];

    /** Ce qui ne s'adresse pas au visiteur : un crieur de journaux à la foule, le nom « rendez-vous » (#501), deux joueurs ensemble (#769), l'équipe qui se partage la recherche (#767), Léon au joueur et à Lou pour la photo (#759), l'interjection « Allez » (#868). */
    private const PERMISES = [
        'Demandez le journal !', 'Demandez Le Phare de la Loire ! Et ne cherchez pas le spectacle de ce soir ici', 'rendez-vous', 'Rendez-vous', 'vous deux',
        'Partez chacun de votre côté', 'Vous pouvez vous partager les recherches', 'partagez-vous le travail', 'Allez, souriez : le photographe est prêt !', 'Allez, souris : le photographe est prêt !',
    ];

    /** Répliques du joueur : il peut vouvoyer un personnage. */
    private const DITES_PAR_LE_JOUEUR = ['choix'];

    #[DataProvider('sources')]
    public function testLaSourceTutoieLeVisiteur(string $fichier): void
    {
        $this->assertSame([], self::vouvoiements(self::texte($fichier)), $fichier);
    }

    /** @return iterable<string, array{string}> */
    public static function sources(): iterable
    {
        $chemins = [
            'assets/lib/navinum-api/src', 'assets/controllers/portail', 'assets/portail', 'templates/compte', 'templates/emails', 'templates/portail',
            'src/Controller/Api', 'src/Partie', 'src/Portail',
            ...array_map(static fn (string $d): string => substr($d, \strlen(self::RACINE) + 1), glob(self::RACINE.'/interactifs/*/src') ?: []),
        ];
        foreach ($chemins as $chemin) {
            $trouves = 0;
            foreach ((new Finder())->files()->in(self::RACINE.'/'.$chemin)->name(['*.js', '*.jsx', '*.json', '*.twig', '*.php'])->sortByName() as $f) {
                $fichier = $chemin.'/'.str_replace('\\', '/', $f->getRelativePathname());
                ++$trouves;
                if (!array_filter(self::POUR_L_ADMIN, static fn (string $exclu): bool => str_contains($fichier, $exclu))) {
                    yield $fichier => [$fichier];
                }
            }
            self::assertGreaterThan(0, $trouves, $chemin);
        }
        foreach (['Controller/SessionController', 'Service/CompteVisiteur', 'Service/EmailsCompte', 'Service/ProfilVisiteur'] as $classe) {
            yield $classe => ["src/$classe.php"];
        }
    }

    #[DataProvider('donnees')]
    public function testLesTextesLivresAvecLesJeuxTutoientLeVisiteur(string $fichier): void
    {
        $contenu = (string) file_get_contents(self::RACINE.'/'.$fichier);
        $manifeste = str_ends_with($fichier, '.json');
        $textes = [];
        self::textes($manifeste ? json_decode($contenu, true, flags: \JSON_THROW_ON_ERROR) : Yaml::parse($contenu), $manifeste, $textes);

        $this->assertNotSame([], $textes, $fichier);
        $this->assertSame([], self::vouvoiements(implode("\n", $textes)), $fichier);
    }

    /** @return iterable<string, array{string}> */
    public static function donnees(): iterable
    {
        foreach (['data/jeux/*/jeu.yaml', 'interactifs/*/public/navinum.json'] as $motif) {
            foreach (glob(self::RACINE.'/'.$motif) ?: [] as $f) {
                $fichier = substr($f, \strlen(self::RACINE) + 1);
                yield $fichier => [$fichier];
            }
        }
    }

    public function testLeMotifReconnaitLeVouvoiement(): void
    {
        foreach (['Connectez-vous', 'Rendez vos indices', 'Votre nom', 'Vos indices', 'le vôtre', 'Réessayez.', 'ÉCRIVEZ'] as $texte) {
            $this->assertNotSame([], self::vouvoiements($texte), $texte);
        }
        foreach (['Connecte-toi', 'Il y en a assez', 'chez Honoré', 'le canal de Suez', 'Demandez le journal !', 'Rendez-vous à 15 h'] as $texte) {
            $this->assertSame([], self::vouvoiements($texte), $texte);
        }
    }

    /**
     * Textes montrés au visiteur. Dans un manifeste, `title` et `description` du schéma décrivent les réglages à
     * l'organisateur ; ceux des médailles (`gamification`) et la description du jeu sont pour le visiteur.
     *
     * @param list<string> $textes
     */
    private static function textes(mixed $valeur, bool $manifeste, array &$textes, bool $schema = false): void
    {
        if (\is_string($valeur)) {
            $textes[] = $valeur;

            return;
        }
        foreach (\is_array($valeur) ? $valeur : [] as $cle => $v) {
            if (\in_array($cle, self::DITES_PAR_LE_JOUEUR, true) && \is_array($v) && array_is_list($v)) {
                continue;
            }
            if ($schema && \is_string($v) && \in_array($cle, ['title', 'description', '$comment'], true)) {
                continue;
            }
            self::textes($v, $manifeste, $textes, $schema || ($manifeste && 'configSchema' === $cle));
        }
    }

    /** @return list<string> */
    private static function vouvoiements(string $texte): array
    {
        preg_match_all(self::VOUVOIEMENT, str_replace(self::PERMISES, '', $texte), $trouves);

        return $trouves[0];
    }

    /** Contenu du fichier sans ses commentaires. */
    private static function texte(string $fichier): string
    {
        $source = (string) file_get_contents(self::RACINE.'/'.$fichier);
        if (str_ends_with($fichier, '.php')) {
            $code = array_filter(token_get_all($source), static fn (array|string $t): bool => !\is_array($t) || !\in_array($t[0], [\T_COMMENT, \T_DOC_COMMENT], true));

            return implode('', array_map(static fn (array|string $t): string => \is_array($t) ? $t[1] : $t, $code));
        }
        if (str_ends_with($fichier, '.json')) {
            return $source;
        }
        $motif = str_ends_with($fichier, '.twig') ? '~\{#.*?#\}|<!--.*?-->~s' : '~/\*.*?\*/|(?<![:\'"`\\\\])//[^\n]*~s';

        return (string) preg_replace($motif, '', $source);
    }
}
