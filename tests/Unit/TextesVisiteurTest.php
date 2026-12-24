<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Finder\Finder;

/**
 * Les textes montrés au visiteur ne parlent ni de réglage ni de fabrication, et disent « robot », jamais « bot » (#618).
 * Les noms techniques (`bot`, `bots`, `x-navinum.bot`) et l'admin (schéma de configuration) gardent « bot ».
 */
final class TextesVisiteurTest extends TestCase
{
    private const RACINE = __DIR__.'/../..';

    private const INTERDITS = '/seuils? réglables?|prototype|vérifiée?s? par le serveur|\bbots?\b/iu';

    /** « bot » dans une phrase ou une étiquette d'un script ; ni un nom de variable, de classe ou de fichier. */
    private const BOT_AFFICHE = '/[}\'"`] \(bot\)|\(bot, niveau|\b(?:un|le|ce|du|au|les|des) bots?\b|[\'"`>] ?Bot[\'"`<]|[\'"`>] bot[\'"`<]|, \'bot\'\)/u';

    /** Le modèle de départ s'adresse au développeur d'un jeu : il n'est jamais placé dans un parcours public. */
    private const POUR_LE_DEVELOPPEUR = 'modele';

    #[DataProvider('manifestes')]
    public function testLesTextesDuJeuEtDeSesMedaillesSontPourLeVisiteur(string $jeu): void
    {
        $manifeste = json_decode((string) file_get_contents(self::RACINE."/interactifs/$jeu/public/navinum.json"), true, flags: \JSON_THROW_ON_ERROR);
        $textes = self::POUR_LE_DEVELOPPEUR === $jeu ? [] : [$manifeste['description']];
        foreach ($manifeste['gamification']['medailles'] as $medaille) {
            array_push($textes, $medaille['libelle'], $medaille['description'], $medaille['condition']);
        }

        $this->assertSame([], array_values(preg_grep(self::INTERDITS, $textes) ?: []));
    }

    /** @return iterable<string, array{string}> */
    public static function manifestes(): iterable
    {
        foreach (glob(self::RACINE.'/interactifs/*/public/navinum.json') ?: [] as $f) {
            $jeu = basename(\dirname($f, 2));
            yield $jeu => [$jeu];
        }
    }

    public function testLesScriptsDisentRobot(): void
    {
        $dossiers = array_filter(
            [...(glob(self::RACINE.'/interactifs/*/src') ?: []), self::RACINE.'/assets/lib/navinum-api/src', self::RACINE.'/assets/portail', self::RACINE.'/assets/controllers/portail'],
            is_dir(...),
        );
        $trouves = [];
        foreach ((new Finder())->files()->in($dossiers)->name(['*.js', '*.jsx'])->sortByName() as $f) {
            $code = (string) preg_replace('~/\*.*?\*/|(?<![:\'"`\\\\])//[^\n]*~s', '', $f->getContents());
            foreach (preg_grep(self::BOT_AFFICHE, explode("\n", $code)) ?: [] as $ligne) {
                $trouves[] = $f->getFilename().' : '.trim($ligne);
            }
        }

        $this->assertSame([], $trouves);
    }

    public function testLeMotifReconnaitBotAffiche(): void
    {
        foreach (['`${nom} (bot)`', "'Seul, un bot joue avec toi'", "el('span', {}, ' bot')", ": 'Bot'", "el('span', {}, 'bot')", '(bot, niveau'] as $texte) {
            $this->assertMatchesRegularExpression(self::BOT_AFFICHE, $texte);
        }
        foreach (['`${nom} (robot)`', "import { decider } from './bot.js'", 'if (j.bot)', 'if (bot) suivre(bot, j)', "id: 'bot-1'", "'en-docker--bot'"] as $texte) {
            $this->assertDoesNotMatchRegularExpression(self::BOT_AFFICHE, $texte);
        }
    }
}
