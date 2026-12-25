<?php

namespace App\Tests\Functional;

/**
 * « La malle à ranger », thème « La route des épices » (#362) : tous les tests du thème voyage (cohérence, rien de secret
 * publié, partie complète, carnets et indices, chargement et retrait), joués sur le jeu de données `rangement-epices`.
 */
class PartieMalleARangerEpicesTest extends PartieMalleARangerTest
{
    protected const JEU = 'rangement-epices';
    protected const PARCOURS = 'entrepots-du-rialto';
    protected const LIBELLE_PARCOURS = 'Les entrepôts du Rialto';

    /** Le nom d'une marchandise est public (affiché sur la caisse) : il ne nomme jamais sa zone. */
    public function testAucunNomDeMarchandiseNeDitSaZone(): void
    {
        $this->assertSame('epices', $this->config['theme']);
        foreach ($this->config['objets'] as $o) {
            foreach ($this->config['zones'] as $z) {
                $this->assertStringNotContainsStringIgnoringCase($z['nom'], $o['nom']);
            }
        }
    }
}
