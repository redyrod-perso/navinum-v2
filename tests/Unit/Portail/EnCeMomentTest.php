<?php

namespace App\Tests\Unit\Portail;

use App\Portail\EnCeMoment;
use PHPUnit\Framework\TestCase;

/** #400 : agrégation de la présence du portail (nombres et lieux des visiteurs connectés). */
class EnCeMomentTest extends TestCase
{
    private const A = '01938a2e-0000-7000-8000-00000000000a';
    private const B = '01938a2e-0000-7000-8000-00000000000b';
    private const E1 = '01938a2e-0000-7000-8000-0000000000e1';
    private const E2 = '01938a2e-0000-7000-8000-0000000000e2';
    private const I = '01938a2e-0000-7000-8000-0000000000f1';

    public function testPersonneAucunNombre(): void
    {
        $this->assertSame(['musee' => 0, 'expositions' => [], 'interactifs' => [], 'lieux' => [], 'presents' => []], EnCeMoment::agreger([]));
    }

    public function testUnVisiteurCompteUneFoisParLieu(): void
    {
        $etat = EnCeMoment::agreger([
            ['visiteur' => self::A, 'exposition' => self::E1],
            ['visiteur' => strtoupper(self::A), 'exposition' => self::E2, 'interactif' => self::I], // même visiteur, autre page
            ['visiteur' => self::A, 'exposition' => self::E1],                                       // deuxième onglet
            ['visiteur' => self::B, 'exposition' => 'pas-un-uuid', 'interactif' => self::I],
            ['visiteur' => 'faux', 'exposition' => self::E1],                                        // compte comme une page anonyme
        ]);
        $this->assertSame(3, $etat['musee']);
        $this->assertSame([self::E1 => 2, self::E2 => 1], $etat['expositions']);
        $this->assertSame([self::I => 2], $etat['interactifs']);
        $this->assertSame(['expositions' => [self::E1, self::E2], 'interactifs' => [self::I], 'etapes' => []], $etat['lieux'][self::A]);
        $this->assertSame(['expositions' => [], 'interactifs' => [self::I], 'etapes' => []], $etat['lieux'][self::B]);
    }

    /** #497 : les pages sans connexion d'une même adresse comptent au plus ANONYMES_PAR_ADRESSE fois. */
    public function testPagesSansConnexionPlafonneesParAdresse(): void
    {
        $max = EnCeMoment::ANONYMES_PAR_ADRESSE;
        $abonnes = array_fill(0, $max + 40, ['visiteur' => null, 'exposition' => self::E1, 'interactif' => self::I, 'source' => 'reseau-1']);
        $abonnes[] = ['visiteur' => null, 'exposition' => self::E1, 'source' => 'reseau-2'];
        $abonnes[] = ['visiteur' => self::A, 'exposition' => self::E1];
        $etat = EnCeMoment::agreger($abonnes);
        $this->assertSame($max + 2, $etat['musee']);
        $this->assertSame([self::E1 => $max + 2], $etat['expositions']);
        $this->assertSame([self::I => $max], $etat['interactifs']);
    }
}
