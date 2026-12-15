<?php

namespace App\Tests\Unit\Service;

use App\Service\FormulaireConfiguration;
use PHPUnit\Framework\TestCase;

/** Indications d'affichage `x-navinum.ui` des champs, secrets masqués à l'export, index de recherche (#465). */
final class FormulaireConfigurationTest extends TestCase
{
    private const SCHEMA = [
        'type' => 'object',
        'properties' => [
            'duree' => ['title' => 'Durée', 'type' => 'integer', 'description' => 'En secondes.', 'x-navinum' => ['ui' => ['ordre' => 2, 'aide' => 'Temps laissé aux joueurs.']]],
            'cartes' => ['title' => 'Cartes', 'type' => 'array', 'x-navinum' => ['ui' => ['replie' => true]], 'items' => ['type' => 'object', 'properties' => [
                'nom' => ['type' => 'string'],
                'code' => ['type' => 'string', 'x-navinum' => ['secret' => true]],
                'etapes' => ['type' => 'array', 'items' => ['type' => 'object', 'properties' => ['cle' => ['type' => 'string', 'x-navinum' => ['secret' => true]]]]],
            ]]],
            'mal' => ['type' => 'array', 'x-navinum' => ['ui' => ['replie' => 'self}} {{ x', 'ordre' => '1', 'aide' => '  ']], 'items' => ['type' => 'string']],
        ],
    ];

    public function testIndicationsTraduitesPourLeFormulaire(): void
    {
        $f = FormulaireConfiguration::schemaFormulaire(self::SCHEMA);
        $this->assertSame(2, $f['properties']['duree']['propertyOrder']);
        $this->assertSame('Temps laissé aux joueurs.', $f['properties']['duree']['description'], 'l\'aide remplace la description affichée');
        $this->assertSame('Élément {{ i1 }}', $f['properties']['cartes']['items']['headerTemplate']);
        $this->assertSame(['collapsed' => true], $f['properties']['cartes']['items']['options']);
        // Indications mal formées : ignorées (pas de gabarit injecté, ordre non entier, aide vide)
        $this->assertSame(self::SCHEMA['properties']['mal'], $f['properties']['mal']);
        $this->assertSame(self::SCHEMA['x-navinum'] ?? null, $f['x-navinum'] ?? null);
    }

    public function testSecretsMasquesPourLExport(): void
    {
        $config = ['duree' => 30, 'cartes' => [['nom' => 'A', 'code' => 'X1', 'etapes' => [['cle' => 'k']]], ['nom' => 'B']], 'libre' => 1];
        $this->assertSame(
            ['duree' => 30, 'cartes' => [['nom' => 'A', 'code' => '•••', 'etapes' => [['cle' => '•••']]], ['nom' => 'B']], 'libre' => 1],
            FormulaireConfiguration::masquerSecrets(self::SCHEMA, $config),
        );
        $this->assertTrue(FormulaireConfiguration::aDesSecrets(self::SCHEMA));
        $this->assertFalse(FormulaireConfiguration::aDesSecrets(['type' => 'object', 'properties' => ['duree' => ['type' => 'integer']]]));
    }

    public function testIndexDesChampsEtDesElements(): void
    {
        $onglets = [['id' => 'general', 'champs' => ['duree']], ['id' => 'jeu', 'champs' => ['cartes', 'absent']]];
        $index = FormulaireConfiguration::index(self::SCHEMA, $onglets, ['cartes' => [['nom' => 'Lyon', 'code' => 'SECRET9', 'etapes' => [['cle' => 'CLE7']]]]]);
        $parChemin = array_column($index, null, 'chemin');

        $this->assertSame('general', $parChemin['root.duree']['onglet']);
        $this->assertStringContainsString('Temps laissé', $parChemin['root.duree']['texte'], 'l\'aide est cherchée');
        $this->assertSame('jeu', $parChemin['root.cartes.0']['onglet']);
        $this->assertSame('Cartes › Cartes 1 · Lyon', $parChemin['root.cartes.0']['libelle']);
        $this->assertSame('Cartes › Cartes 1 · Lyon › etapes › etapes 1', $parChemin['root.cartes.0.etapes.0']['libelle'], 'élément d\'une liste imbriquée');
        $this->assertSame('jeu', $parChemin['root.cartes.0.etapes.0']['onglet']);
        $this->assertStringNotContainsString('SECRET9', (string) json_encode($index), 'aucune valeur secrète dans l\'index');
        $this->assertStringNotContainsString('CLE7', (string) json_encode($index));
        $this->assertArrayNotHasKey('root.absent', $parChemin);
    }
}
