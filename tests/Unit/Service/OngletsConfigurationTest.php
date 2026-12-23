<?php

namespace App\Tests\Unit\Service;

use App\Service\ConfigSchema;
use App\Service\OngletsConfiguration;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Onglets du formulaire de configuration de l'admin (#410) : réglages communs, découpage, garde-fou, secrets. */
class OngletsConfigurationTest extends TestCase
{
    /** Un jeu de quiz : réglages de partie, contenu avec un secret et une épreuve qui lit `/nbQuestions`. */
    private const QUIZ = [
        'type' => 'object',
        'x-navinum' => [
            'joueurs' => ['min' => 2, 'max' => 6],
            'ui' => ['onglets' => [
                ['id' => 'partie', 'titre' => 'Partie', 'champs' => ['nbQuestions']],
                ['id' => 'contenu', 'titre' => 'Contenu', 'champs' => ['questions']],
            ]],
        ],
        'properties' => [
            'nbQuestions' => ['title' => 'Nombre de questions', 'type' => 'integer', 'minimum' => 1, 'maximum' => 10, 'default' => 3],
            'questions' => ['title' => 'Questions', 'type' => 'array', 'items' => ['type' => 'object', 'properties' => [
                'texte' => ['title' => 'Texte', 'type' => 'string'],
                'reponse' => ['title' => 'Réponse', 'type' => 'integer', 'x-navinum' => ['secret' => true, 'verification' => ['type' => 'egalite'], 'epreuve' => ['nombre' => '/nbQuestions']]],
            ]]],
        ],
    ];

    public function testOngletGeneralSelonLesDeclarationsDuJeu(): void
    {
        // Un jeu qui ne déclare rien : mode borne et bandeau seulement, pour tous les jeux
        $this->assertSame(['modeBorne', 'bandeau'], array_keys(OngletsConfiguration::reglagesCommuns(['type' => 'object', 'properties' => []])));

        $schema = ['type' => 'object', 'x-navinum' => [
            'joueurs' => ['min' => 2, 'max' => 6],
            'bot' => ['mode' => 'navigateur', 'noms' => ['A'], 'niveaux' => ['doux', 'fort'], 'defaut' => 'fort', 'champ' => 'forceDuBot'],
            'vocal' => ['duree' => 20],
        ], 'properties' => []];
        $communs = OngletsConfiguration::reglagesCommuns($schema);
        $this->assertSame(['joueursMax', 'forceDuBot', 'vocal', 'modeBorne', 'bandeau'], array_keys($communs), 'champ du bot nommé par x-navinum.bot.champ');
        $this->assertSame(['minimum' => 2, 'maximum' => 6, 'default' => 6], array_intersect_key($communs['joueursMax'], ['minimum' => 0, 'maximum' => 0, 'default' => 0]));
        $this->assertSame(['doux', 'fort'], $communs['forceDuBot']['enum']);
        $this->assertSame('fort', $communs['forceDuBot']['default']);

        // Le jeu déclare encore le réglage : ses bornes l'emportent
        $schema['properties']['joueursMax'] = ['title' => 'Joueurs', 'type' => 'integer', 'minimum' => 1, 'maximum' => 4, 'default' => 4];
        $this->assertSame(4, OngletsConfiguration::reglagesCommuns($schema)['joueursMax']['maximum']);
        $this->assertSame(['messages' => ['« Joueurs » : doit valoir au plus 4.']], ['messages' => ConfigSchema::messages(OngletsConfiguration::schemaComplet($schema), ['joueursMax' => 5])]);

        // vocal: false (ou absent) : pas de réglage des messages vocaux
        $this->assertArrayNotHasKey('vocal', OngletsConfiguration::reglagesCommuns(['type' => 'object', 'x-navinum' => ['vocal' => false]]));
    }

    /** #570 : niveaux proposés et niveau par défaut, seulement si le jeu déclare `x-navinum.difficultes`. */
    public function testReglagesDesNiveauxDeDifficulte(): void
    {
        $schema = ['type' => 'object', 'x-navinum' => ['difficultes' => [
            'niveaux' => [['id' => 'a', 'nom' => 'Balade'], ['id' => 'b', 'nom' => 'Enquête'], ['id' => 'c', 'nom' => 'Défi']],
            'defaut' => 'b',
        ]], 'properties' => ['difficultes' => ['title' => 'Difficultés du jeu', 'type' => 'array']]];
        $communs = OngletsConfiguration::reglagesCommuns($schema);
        $this->assertSame(['niveauxProposes', 'niveauParDefaut', 'modeBorne', 'bandeau'], array_keys($communs));
        $this->assertSame(['a', 'b', 'c'], $communs['niveauxProposes']['default'], 'tous proposés par défaut');
        $this->assertSame(['Balade', 'Enquête', 'Défi'], $communs['niveauxProposes']['items']['options']['enum_titles'], 'libellés : les noms');
        $this->assertSame('b', $communs['niveauParDefaut']['default']);
        $this->assertSame(['Balade', 'Enquête', 'Défi'], $communs['niveauParDefaut']['options']['enum_titles']);
        $this->assertSame(['difficultes'], OngletsConfiguration::onglets($schema)[1]['champs'], 'champ « difficultes » du jeu : le sien');

        // Bornes du schéma, puis défaut parmi les niveaux proposés (valeurs reprises comprises)
        $base = OngletsConfiguration::base($schema, []);
        $hors = '« Niveau par défaut » : choisissez un des niveaux proposés.';
        foreach ([
            [['niveauxProposes' => ['a', 'c'], 'niveauParDefaut' => 'c'], $base, []],
            [['niveauxProposes' => ['a', 'c'], 'niveauParDefaut' => 'b'], $base, [$hors]],
            [['niveauxProposes' => ['a', 'c']], $base, [$hors]],
            [['niveauParDefaut' => 'b'], ['niveauxProposes' => ['a']] + $base, [$hors]],
            [['niveauxProposes' => []], $base, ['« Niveaux de difficulté proposés » : au moins 1 élément(s).']],
            [['niveauxProposes' => ['b', 'b']], $base, ['« Niveaux de difficulté proposés » : les éléments doivent être tous différents.']],
            [['niveauParDefaut' => 'z'], $base, ['« Niveau par défaut » : valeur non autorisée.']],
        ] as [$config, $reprises, $attendues]) {
            $this->assertSame([] === $attendues ? [] : ['general' => $attendues], OngletsConfiguration::erreursParOnglet($schema, $config, $reprises), (string) json_encode($config));
        }

        // Champs renommés par la déclaration ; sans déclaration, aucun réglage
        $schema['x-navinum']['difficultes']['champs'] = ['proposes' => 'choix', 'defaut' => 'conseil'];
        $this->assertSame(['choix', 'conseil', 'modeBorne', 'bandeau'], array_keys(OngletsConfiguration::reglagesCommuns($schema)));
        unset($schema['x-navinum']['difficultes']);
        $this->assertSame(['modeBorne', 'bandeau'], array_keys(OngletsConfiguration::reglagesCommuns($schema)));
    }

    public function testOngletsDeclaresOuUnSeulOngletJeu(): void
    {
        $this->assertSame([
            ['id' => 'general', 'titre' => 'Général', 'champs' => ['joueursMax', 'modeBorne', 'bandeau']],
            ['id' => 'partie', 'titre' => 'Partie', 'champs' => ['nbQuestions']],
            ['id' => 'contenu', 'titre' => 'Contenu', 'champs' => ['questions']],
        ], OngletsConfiguration::onglets(self::QUIZ));

        $sansOnglets = self::QUIZ;
        unset($sansOnglets['x-navinum']['ui']);
        $sansOnglets['properties']['bandeau'] = ['type' => 'boolean', 'default' => true];
        $this->assertSame([
            ['id' => 'general', 'titre' => 'Général', 'champs' => ['joueursMax', 'modeBorne', 'bandeau']],
            ['id' => 'jeu', 'titre' => 'Jeu', 'champs' => ['nbQuestions', 'questions']],
        ], OngletsConfiguration::onglets($sansOnglets), 'réglage commun déclaré par le jeu : dans Général, pas dans Jeu');

        // Indications x-navinum.ui inconnues : ignorées
        $inconnues = self::QUIZ;
        $inconnues['x-navinum']['ui']['couleur'] = 'rouge';
        $this->assertSame([], OngletsConfiguration::erreurs($inconnues));
        $this->assertCount(3, OngletsConfiguration::onglets($inconnues));
    }

    public function testOngletOuvertParLAdresse(): void
    {
        $onglets = OngletsConfiguration::onglets(self::QUIZ);
        $this->assertSame('contenu', OngletsConfiguration::ongletOuvert($onglets, 'contenu'));
        $this->assertSame('complet', OngletsConfiguration::ongletOuvert($onglets, 'complet'));
        $this->assertSame('general', OngletsConfiguration::ongletOuvert($onglets, 'inconnu'));
        $this->assertSame('general', OngletsConfiguration::ongletOuvert($onglets, null));
    }

    /** @return iterable<string, array{0: array, 1: string}> */
    public static function declarationsFautives(): iterable
    {
        $avec = static function (array $onglets, array $racine = []): array {
            $schema = self::QUIZ;
            $schema['x-navinum']['ui']['onglets'] = $onglets;

            return [...$schema, ...$racine];
        };
        yield 'pas une liste' => [$avec(['partie' => ['nbQuestions']]), 'une liste d\'onglets'];
        yield 'champ inconnu' => [$avec([['id' => 'a', 'titre' => 'A', 'champs' => ['nbQuestions', 'questions', 'scenes']]]), '« scenes » n\'est pas un champ de premier niveau'];
        yield 'champ dans deux onglets' => [$avec([['id' => 'a', 'titre' => 'A', 'champs' => ['nbQuestions', 'questions']], ['id' => 'b', 'titre' => 'B', 'champs' => ['questions']]]), '« questions » est déjà dans un autre onglet'];
        yield 'champ dans aucun onglet' => [$avec([['id' => 'a', 'titre' => 'A', 'champs' => ['nbQuestions']]]), '« questions » n\'est dans aucun onglet'];
        yield 'réglage commun' => [$avec([['id' => 'a', 'titre' => 'A', 'champs' => ['nbQuestions', 'questions', 'modeBorne']]]), '« modeBorne » n\'est pas un champ'];
        $commun = $avec([['id' => 'a', 'titre' => 'A', 'champs' => ['nbQuestions', 'questions', 'joueursMax']]]);
        $commun['properties']['joueursMax'] = ['type' => 'integer'];
        yield 'réglage commun déclaré par le jeu' => [$commun, '« joueursMax » est un réglage commun'];
        yield 'onglet réservé' => [$avec([['id' => 'general', 'titre' => 'A', 'champs' => ['nbQuestions', 'questions']]]), 'onglet réservé'];
        yield 'identifiant' => [$avec([['id' => 'Mon onglet', 'titre' => 'A', 'champs' => ['nbQuestions', 'questions']]]), 'identifiant attendu'];
        yield 'sans titre' => [$avec([['id' => 'a', 'champs' => ['nbQuestions', 'questions']]]), 'un titre est attendu'];
        yield 'champs liés séparés (if/then)' => [$avec(self::QUIZ['x-navinum']['ui']['onglets'], [
            'if' => ['properties' => ['nbQuestions' => ['const' => 1]]], 'then' => ['required' => ['questions']],
        ]), 'sont liés par « if/then »'];
        yield 'champs liés séparés (dependentRequired)' => [$avec(self::QUIZ['x-navinum']['ui']['onglets'], [
            'dependentRequired' => ['nbQuestions' => ['questions']],
        ]), 'sont liés par « dependentRequired »'];
    }

    #[DataProvider('declarationsFautives')]
    public function testDeclarationFautiveRefusee(array $schema, string $attendu): void
    {
        $erreurs = ConfigSchema::erreursDuSchema($schema); // import du manifeste, champ « Configuration » de l'admin
        $this->assertStringContainsString($attendu, implode("\n", $erreurs));
        $this->assertSame(['general', 'jeu'], array_column(OngletsConfiguration::onglets($schema), 'id'), 'déclaration fautive : un seul onglet « Jeu »');
    }

    public function testChampsLiesDansLeMemeOngletAcceptes(): void
    {
        $schema = self::QUIZ;
        $schema['if'] = ['properties' => ['nbQuestions' => ['const' => 1]]];
        $schema['then'] = ['properties' => ['nbQuestions' => ['maximum' => 1]]];
        $this->assertSame([], OngletsConfiguration::erreurs($schema));

        // Règle de la racine gardée dans le formulaire de l'onglet qui a tous ses champs, retirée des autres
        $onglets = OngletsConfiguration::onglets($schema);
        $partie = OngletsConfiguration::schemaOnglet(OngletsConfiguration::schemaComplet($schema), $onglets[1]);
        $contenu = OngletsConfiguration::schemaOnglet(OngletsConfiguration::schemaComplet($schema), $onglets[2]);
        $this->assertArrayHasKey('if', $partie);
        $this->assertSame(['nbQuestions'], array_keys($partie['properties']));
        $this->assertArrayNotHasKey('if', $contenu);
        $this->assertArrayNotHasKey('x-navinum', $contenu);
    }

    public function testErreursRangeesParOngletEtLienEntreOnglets(): void
    {
        $parOnglet = OngletsConfiguration::erreursParOnglet(self::QUIZ, ['nbQuestions' => 20, 'modeBorne' => 'oui', 'inconnue' => 1, 'questions' => []]);
        $this->assertEqualsCanonicalizing(['partie', 'general', 'complet'], array_keys($parOnglet));
        $this->assertSame(['« inconnue » : réglage inconnu.'], $parOnglet['complet'], 'clé hors schéma (#567)');
        $this->assertSame(['« Nombre de questions » : doit valoir au plus 10. Ce réglage est lu par « Questions », onglet Contenu.'], $parOnglet['partie']);
        $this->assertStringContainsString('Mode borne', $parOnglet['general'][0]);
    }

    public function testValeursRepriseEtModifiee(): void
    {
        // Base des valeurs reprises : celle de l'interactif, plus les défauts des réglages communs non déclarés
        $base = OngletsConfiguration::base(self::QUIZ, ['nbQuestions' => 5]);
        $this->assertSame(['joueursMax' => 6, 'modeBorne' => false, 'bandeau' => true, 'nbQuestions' => 5], $base);

        // Le formulaire renvoie tout : seul ce qui diffère est enregistré ; revenir à la valeur reprise efface l'écart
        $soumis = [...$base, 'nbQuestions' => 7, 'questions' => []];
        $this->assertSame(['nbQuestions' => 7, 'questions' => []], ConfigSchema::difference($base, $soumis));
        $this->assertSame(['questions' => []], ConfigSchema::difference($base, [...$soumis, 'nbQuestions' => 5]));
        $this->assertSame(['modeBorne' => true], ConfigSchema::difference($base, [...$base, 'modeBorne' => true]));
    }

    public function testSecretLaisseMasqueGardeSaValeur(): void
    {
        $complet = OngletsConfiguration::schemaComplet(self::QUIZ);
        $actuel = ['questions' => [['texte' => 'A', 'reponse' => 2], ['texte' => 'B', 'reponse' => 0]]];
        $soumis = ['questions' => [['texte' => 'A modifié', 'reponse' => '•••'], ['texte' => 'B', 'reponse' => 3], ['texte' => 'C', 'reponse' => '•••']], 'cleHorsSchema' => '•••'];

        $this->assertSame([
            'questions' => [['texte' => 'A modifié', 'reponse' => 2], ['texte' => 'B', 'reponse' => 3], ['texte' => 'C', 'reponse' => null]],
            'cleHorsSchema' => '•••',
        ], OngletsConfiguration::restaurerSecrets($complet, $soumis, $actuel), 'masque → valeur actuelle ; saisie → gardée ; hors schéma → telle quelle');
    }

    /** Les interactifs livrés : déclaration acceptée, découpage puis recomposition à l'identique, même verdict. */
    public function testDecoupageEtRecompositionDesInteractifsLivres(): void
    {
        $manifestes = glob(\dirname(__DIR__, 3).'/public/interactifs/*/navinum.json') ?: [];
        $this->assertGreaterThanOrEqual(7, \count($manifestes));
        foreach ($manifestes as $fichier) {
            $schema = json_decode((string) file_get_contents($fichier), true)['configSchema'] ?? null;
            if (!\is_array($schema)) {
                continue;
            }
            $this->assertSame([], OngletsConfiguration::erreurs($schema), $fichier);
            $onglets = OngletsConfiguration::onglets($schema);
            $champs = array_merge(...array_column($onglets, 'champs'));
            $this->assertSame(\count($champs), \count(array_unique($champs)), "$fichier : un champ dans un seul onglet");

            $complet = OngletsConfiguration::schemaComplet($schema);
            $config = OngletsConfiguration::base($schema, (array) ConfigSchema::defaults($schema)) + ['horsSchema' => 1];
            $parties = array_map(static fn (array $o): array => array_intersect_key($config, array_flip($o['champs'])), $onglets);
            $recomposee = array_merge(array_diff_key($config, array_flip($champs)), ...$parties);
            ksort($recomposee);
            ksort($config);
            $this->assertSame($config, $recomposee, "$fichier : recomposition");

            $parOnglet = [];
            foreach ($onglets as $i => $o) {
                $parOnglet = [...$parOnglet, ...ConfigSchema::messages(OngletsConfiguration::schemaOnglet($complet, $o), $parties[$i])];
            }
            $this->assertSame(ConfigSchema::messages($complet, $config), $parOnglet, "$fichier : même verdict par onglet et pour le tout");
        }
    }
}
