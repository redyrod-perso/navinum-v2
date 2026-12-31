<?php

namespace App\Tests\Unit\Portail;

use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Portail\Fiches;
use App\Portail\Portail;
use App\Service\ConfigSchema;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** #705 : format de la fiche livrée par un jeu, et réglages du musée. */
final class FichesTest extends TestCase
{
    /** @param array<string, mixed> $fiche */
    private static function schema(mixed $fiche, bool $niveaux = false): array
    {
        $difficultes = $niveaux ? ['difficultes' => ['niveaux' => [['id' => 'facile', 'nom' => 'Facile'], ['id' => 'complet', 'nom' => 'Complet']]]] : [];

        return ['type' => 'object', 'x-navinum' => ['fiche' => $fiche] + $difficultes, 'properties' => [
            'theme' => ['type' => 'string', 'title' => 'Thème', 'enum' => ['mer', 'terre']],
            'lieux' => ['type' => 'array', 'title' => 'Lieux', 'items' => ['$ref' => '#/definitions/lieu']],
        ], 'definitions' => ['lieu' => ['type' => 'object', 'properties' => ['nom' => ['type' => 'string', 'title' => 'Nom']]]]];
    }

    public function testFicheAcceptee(): void
    {
        $bloc = ['titre' => 'Un', 'texte' => 'Deux < trois.', 'image' => ['fichier' => 'fiche/a.webp', 'texteAlternatif' => 'Un quai']];
        $fiche = ['sousTitre' => 'x', 'duree' => '5 min', 'texte' => 'Bonjour', 'image' => $bloc['image'], 'etapes' => [$bloc, $bloc, $bloc, $bloc], 'arrivee' => $bloc];
        $this->assertSame([], Fiches::erreursDuSchema(self::schema($fiche)));
        $this->assertSame([], Fiches::erreursDuSchema(self::schema([])));
        $this->assertSame([], Fiches::erreursDuSchema(['type' => 'object']));
        $this->assertSame([], ConfigSchema::erreursDuSchema(self::schema($fiche + ['champ' => 'theme', 'versions' => ['mer' => $fiche]])));
        $this->assertSame([], Fiches::erreursDuSchema(self::schema(['champ' => 'lieux.nom', 'versions' => ['Le port' => ['texte' => 'x']]])));
    }

    /** @return iterable<string, array{mixed, string}> */
    public static function refusees(): iterable
    {
        $bloc = ['titre' => 'Un', 'texte' => 'Deux'];
        yield 'texte' => ['bonjour', 'x-navinum.fiche : Un objet est attendu'];
        yield 'liste' => [[$bloc], 'x-navinum.fiche : Un objet est attendu'];
        yield 'clé inconnue' => [['couleur' => 'rouge'], 'x-navinum.fiche.couleur : Clé inconnue'];
        yield 'type' => [['texte' => 12], 'x-navinum.fiche.texte : Un texte de 500'];
        yield 'trop long' => [['duree' => str_repeat('é', 41)], 'x-navinum.fiche.duree : Un texte de 40'];
        yield 'HTML' => [['texte' => 'Un <b>mot</b>'], 'x-navinum.fiche.texte : Texte simple attendu'];
        yield 'HTML dans une étape' => [['etapes' => [['texte' => '<img src=x>'] + $bloc]], 'x-navinum.fiche.etapes[0].texte : Texte simple'];
        yield 'cinq étapes' => [['etapes' => array_fill(0, 5, $bloc)], 'x-navinum.fiche.etapes : Le chemin a de 0 à 4 étapes'];
        yield 'étape sans titre' => [['etapes' => [$bloc, ['texte' => 'x']]], 'x-navinum.fiche.etapes[1].titre : Un texte de 60'];
        yield 'étape sans texte' => [['etapes' => [['titre' => 'x', 'texte' => ' ']]], 'x-navinum.fiche.etapes[0].texte'];
        yield 'étape mal formée' => [['etapes' => ['x']], 'x-navinum.fiche.etapes[0] : Un objet'];
        yield 'arrivée' => [['arrivee' => ['titre' => 'x', 'texte' => 'x', 'xp' => 3]], 'x-navinum.fiche.arrivee.xp : Clé inconnue'];
        yield 'image en texte' => [['image' => 'a.webp'], 'x-navinum.fiche.image : Un objet { fichier'];
        yield 'image d\'un autre site' => [['image' => ['fichier' => 'https://exemple.fr/a.webp']], 'x-navinum.fiche.image.fichier : Image'];
        yield 'image hors du dossier' => [['image' => ['fichier' => '../a.webp']], 'sort du dossier'];
        yield 'champ inconnu' => [['champ' => 'ville', 'versions' => ['mer' => []]], 'x-navinum.fiche.champ'];
        yield 'champ inconnu dans une liste' => [['champ' => 'lieux.ville', 'versions' => ['mer' => []]], 'x-navinum.fiche.champ'];
        yield 'champ mal formé' => [['champ' => ['theme'], 'versions' => ['mer' => []]], 'x-navinum.fiche.champ'];
        yield 'versions sans champ' => [['versions' => ['mer' => []]], 'x-navinum.fiche.champ'];
        yield 'champ sans versions' => [['champ' => 'theme'], 'x-navinum.fiche.versions'];
        yield 'valeur inconnue' => [['champ' => 'theme', 'versions' => ['lune' => []]], 'x-navinum.fiche.versions.lune : « lune » n\'est pas une valeur'];
        yield 'version mal formée' => [['champ' => 'theme', 'versions' => ['mer' => ['etapes' => [['titre' => 'x']]]]], 'x-navinum.fiche.versions.mer.etapes[0].texte'];
        yield 'version dans une version' => [['champ' => 'theme', 'versions' => ['mer' => ['champ' => 'theme']]], 'x-navinum.fiche.versions.mer.champ : Clé inconnue'];
    }

    #[DataProvider('refusees')]
    public function testFicheRefusee(mixed $fiche, string $message): void
    {
        $this->assertStringContainsString($message, implode(' ; ', Fiches::erreursDuSchema(self::schema($fiche))));
        $this->assertStringContainsString($message, implode(' ; ', ConfigSchema::erreursDuSchema(self::schema($fiche))));
    }

    /** La fiche est publique : la valeur d'un champ secret ne peut pas choisir sa version, où que le secret soit déclaré. */
    public function testChampSecretRefuse(): void
    {
        $secret = ['x-navinum' => ['secret' => true]];
        $dansLieu = self::schema(['champ' => 'lieux.nom', 'versions' => ['Le port' => ['texte' => 'x']]]);
        $schemas = array_fill(0, 3, $dansLieu);
        $schemas[0]['definitions']['lieu']['properties']['nom'] += $secret;
        $schemas[1]['definitions']['lieu'] += $secret;
        $schemas[2]['properties']['lieux'] += $secret;
        foreach ($schemas as $schema) {
            $this->assertStringContainsString('jamais un champ secret', implode(' ; ', Fiches::erreursDuSchema($schema)));
            $etape = (new ParcoursInteractif(new Parcours(), (new Interactif())->setVariable(json_encode($schema, \JSON_THROW_ON_ERROR))))->setConfig(['lieux' => [['nom' => 'Le port']]]);
            $this->assertSame('', (new \ReflectionMethod(Fiches::class, 'contenu'))->invoke(null, $etape));
        }
    }

    /** #706 : étapes liées à un niveau de difficulté, phrase et image de chaque niveau. */
    public function testNiveauxDeDifficulte(): void
    {
        $image = ['fichier' => 'fiche/a.webp'];
        $etape = ['titre' => 'x', 'texte' => 'x'];
        $fiche = ['etapes' => [['niveau' => 'facile'] + $etape, ['niveau' => 'complet', 'apres' => 'facile'] + $etape], 'niveaux' => ['facile' => ['nom' => 'Le port', 'duree' => '15 min', 'texte' => 'Court.', 'image' => $image], 'complet' => []]];
        $this->assertSame([], ConfigSchema::erreursDuSchema(self::schema($fiche + ['champ' => 'theme', 'versions' => ['mer' => $fiche]], true)));
        foreach ([
            'x-navinum.fiche.etapes[0].apres : L\'« id »' => ['etapes' => [['apres' => 'expert'] + $etape]],
            'x-navinum.fiche.arrivee.niveau : L\'« id »' => ['arrivee' => ['niveau' => ['facile']] + $etape],
            'x-navinum.fiche.niveaux.expert : « expert »' => ['niveaux' => ['expert' => ['texte' => 'x']]],
            'x-navinum.fiche.niveaux : Un objet' => ['niveaux' => 'x'],
            'x-navinum.fiche.niveaux.facile : Un objet' => ['niveaux' => ['facile' => 'x']],
            'x-navinum.fiche.niveaux.facile.texte : Un texte de 200' => ['niveaux' => ['facile' => ['texte' => str_repeat('a', 201)]]],
            'x-navinum.fiche.niveaux.facile.details : Clé inconnue' => ['niveaux' => ['facile' => ['details' => 'x']]],
            'x-navinum.fiche.niveaux.facile.nom : Un texte de 40' => ['niveaux' => ['facile' => ['nom' => str_repeat('a', 41)]]],
            'x-navinum.fiche.niveaux.facile.duree : Un texte de 30' => ['niveaux' => ['facile' => ['duree' => str_repeat('a', 31)]]],
            'x-navinum.fiche.versions.mer.niveaux.facile.image.fichier' => ['champ' => 'theme', 'versions' => ['mer' => ['niveaux' => ['facile' => ['image' => ['fichier' => '../a.webp']]]]]],
        ] as $message => $refusee) {
            $this->assertStringContainsString($message, implode(' ; ', Fiches::erreursDuSchema(self::schema($refusee, true))));
        }
        $this->assertNotSame([], Fiches::erreursDuSchema(self::schema($fiche)), 'jeu sans niveaux');
        $this->assertSame(['niveaux' => ['facile' => ['texte' => 'a']]], Fiches::nettoyer(['niveaux' => ['facile' => ['texte' => ' a '], 'complet' => ['texte' => '']]]));
    }

    /** La mémoire du joueur vient de son navigateur : ce qui n'a pas la bonne forme est ignoré. */
    public function testNiveauxFinisDeLaMemoire(): void
    {
        $this->assertSame(['i/port/facile', 'i//facile', 'i//complet'], Fiches::niveauxFinis('i', ['niveauxFinis' => ['port' => ['facile', 3, ['x'], str_repeat('a', 31)], '' => ['facile', 'complet'], 'x' => 'facile'], 'autre' => 1]));
        foreach ([[], ['niveauxFinis' => 'x'], ['niveauxFinis' => null], ['niveauxFinis' => [[]]]] as $etat) {
            $this->assertSame([], Fiches::niveauxFinis('i', $etat));
        }
        $this->assertCount(50, Fiches::niveauxFinis('i', ['niveauxFinis' => array_fill(0, 999, ['facile'])]));
    }

    public function testReglagesVidesRetires(): void
    {
        $this->assertNull(Fiches::nettoyer(null));
        $this->assertNull(Fiches::nettoyer(['texte' => ' ', 'etapes' => [['titre' => null, 'cachee' => false], []], 'arrivee' => ['titre' => '']]));
        // Le rang d'une étape compte : celles d'avant restent, même vides
        $this->assertSame(['duree' => '5 min', 'etapes' => [[], ['texte' => "a\nb"]]],
            Fiches::nettoyer(['duree' => ' 5 min ', 'etapes' => [['titre' => ''], ['titre' => null, 'texte' => "a\r\nb"], ['image' => '']], 'arrivee' => null]));
        $etape = (new ParcoursInteractif(new Parcours(), new Interactif()))->setFiche(['texte' => '']);
        $this->assertNull($etape->getFiche());
    }

    /** @return iterable<string, array{string, ?string, string, ?string}> */
    public static function titres(): iterable
    {
        yield 'fin du titre' => ['Le port vers 1880', 'vers 1880', 'Le port', 'vers 1880'];
        yield 'fin du titre, autre casse' => ['Le port : Vers 1880', 'vers 1880', 'Le port', 'Vers 1880'];
        yield 'autre texte' => ['Le port', 'vers 1880', 'Le port', 'vers 1880'];
        yield 'fin d\'un mot' => ['Le transport', 'port', 'Le transport', 'port'];
        yield 'titre entier' => ['Vers 1880', 'vers 1880', 'Vers 1880', null];
        yield 'sans sous-titre' => ['Le port', null, 'Le port', null];
        yield 'plus long que le titre' => ['Port', 'le grand port', 'Port', 'le grand port'];
    }

    #[DataProvider('titres')]
    public function testTitreDeLAffiche(string $titre, ?string $sousTitre, string $attendu, ?string $reste): void
    {
        $affiche = Portail::presentation(['titre' => $titre, 'image' => null, 'lancable' => true, 'joueurs' => null,
            'interactif' => ['synopsis' => null, 'description' => null, 'images' => []],
            'fiche' => ['sousTitre' => $sousTitre, 'duree' => null, 'texte' => null, 'image' => null, 'etapes' => [], 'arrivee' => null]], null)['affiche'];
        $this->assertSame([$attendu, $reste], [$affiche['titre'], $affiche['sousTitre']]);
        $this->assertSame(mb_strlen($attendu), $affiche['longueur']);
    }
}
