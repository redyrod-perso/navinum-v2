<?php

namespace App\Tests\Unit\Service;

use App\Service\JsonLisible;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Cause et position d'un JSON invalide, pour l'admin (#225) : json_decode() ne dit que « Syntax error ». */
class JsonLisibleTest extends TestCase
{
    public function testJsonValideOuVide(): void
    {
        $this->assertNull(JsonLisible::erreur('{"a": [1, 2.5e3, -0, "é\\u00e9\\n", true, false, null, {}]}'));
        $this->assertNull(JsonLisible::erreur(" [] \n"));
        $this->assertSame('Le JSON est vide.', JsonLisible::erreur("  \n"));
    }

    /** @return iterable<string, array{string, string}> */
    public static function erreurs(): iterable
    {
        yield 'virgule finale dans un objet' => ["{\n  \"a\": 1,\n}", '(ligne 3, colonne 1) : nom de champ entre guillemets doubles attendu (virgule de trop avant « } » ?)'];
        yield 'virgule finale dans une liste' => ['[1, 2, ]', '(ligne 1, colonne 8) : valeur attendue (virgule de trop avant « ] » ?)'];
        yield 'virgule oubliée' => ["{\"a\": 1\n \"b\": 2}", '(ligne 2, colonne 2) : virgule ou « } » attendue'];
        yield 'guillemets simples' => ["{'a': 1}", '(ligne 1, colonne 2) : nom de champ entre guillemets doubles attendu'];
        yield 'valeur entre guillemets simples' => ['{"a": \'x\'}', '(ligne 1, colonne 7) : guillemets simples : utiliser des guillemets doubles « " »'];
        yield 'deux-points manquant' => ['{"a" 1}', '(ligne 1, colonne 6) : « : » attendu après le nom du champ'];
        yield 'accolade non fermée' => ['{"a": {"b": 1}', '(ligne 1, colonne 15) : virgule ou « } » attendue'];
        yield 'texte non fermé' => ['{"titre": "Salle}', '(ligne 1, colonne 11) : texte non fermé (guillemet double manquant)'];
        yield 'retour à la ligne dans un texte' => ["{\"a\": \"deux\nlignes\"}", '(ligne 1, colonne 12) : retour à la ligne ou caractère de contrôle dans un texte (écrire \\n)'];
        yield 'virgule décimale' => ['{"x": 1,5}', '(ligne 1, colonne 9) : nom de champ entre guillemets doubles attendu (virgule décimale au lieu du point ?)'];
        yield 'zéro en tête' => ['{"x": 012}', '(ligne 1, colonne 8) : nombre mal écrit (zéro en tête, ou virgule décimale au lieu du point ?)'];
        yield 'mot inconnu' => ['{"x": vrai}', '(ligne 1, colonne 7) : valeur attendue (texte entre guillemets, nombre, true, false, null, objet ou liste)'];
        yield 'accolade de trop' => ['{"a": 1}}', '(ligne 1, colonne 9) : rien d\'autre après la fin du JSON (une accolade de trop ?)'];
        yield 'colonne comptée en caractères' => ['{"légende": é}', '(ligne 1, colonne 13) : valeur attendue'];
        yield 'échappement inconnu' => ['{"a": "\\x"}', '(ligne 1, colonne 8) : échappement inconnu « \\x »'];
    }

    #[DataProvider('erreurs')]
    public function testCauseEtPosition(string $json, string $attendu): void
    {
        $this->assertNull(json_decode($json), 'bien invalide pour PHP');
        $this->assertStringStartsWith('Le JSON n\'est pas valide '.$attendu, (string) JsonLisible::erreur($json));
    }

    public function testEncodageInvalide(): void
    {
        $this->assertSame('Le JSON contient des caractères mal encodés (UTF-8 attendu).', JsonLisible::erreur("{\"a\": \"\xC3\x28\"}"));
    }
}
