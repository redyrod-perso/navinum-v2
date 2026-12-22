<?php

namespace App\Tests\Unit\Incidents;

use App\Incidents\LotIncidents;
use PHPUnit\Framework\TestCase;

/** Lot d'incidents des interactifs (#546) : forme, bornes, valeurs ramenées à des valeurs sûres. */
class LotIncidentsTest extends TestCase
{
    private const MAINTENANT = 1_766_400_000_000;

    public function testIncidentsValidesEtContexteRamene(): void
    {
        $lot = LotIncidents::lire([
            'incidents' => [
                ['module' => 'api', 'code' => 'SERVEUR', 'nombre' => 3, 'premiere' => self::MAINTENANT - 4000, 'derniere' => self::MAINTENANT - 1000,
                    'statut' => 500, 'message' => 'Panne', 'requete' => ['methode' => 'PUT', 'chemin' => '/api/session/Classe 4B/etat'], 'joueur' => 'Léa'],
                ['module' => 'Pas Valable', 'code' => 'SERVEUR'],
                ['module' => 'carte', 'code' => 'minuscules'],
                'pas un objet',
                ['module' => 'carte', 'code' => 'CARTE_INDISPONIBLE', 'nombre' => 10_000_000, 'premiere' => self::MAINTENANT - 7_200_000, 'statut' => 42,
                    'requete' => ['methode' => 'TRACE', 'chemin' => '/api/x']],
                ['module' => 'api', 'code' => 'RESEAU', 'nombre' => 'deux', 'requete' => ['methode' => 'GET', 'chemin' => '/ailleurs']],
            ],
            'perdus' => 7,
            'contexte' => [
                'interactif' => '01a1ff1a-e2c7-7a84-a105-14bce90f8e06', 'versionInteractif' => '1.6.2', 'versionLibrairie' => '0.75.0',
                'appareil' => ['type' => 'telephone', 'systeme' => 'ios', 'navigateur' => 'Mozilla/5.0 (iPhone…)', 'ecran' => '390x844'],
            ],
        ], self::MAINTENANT);

        $this->assertIsArray($lot);
        $this->assertSame([
            'module' => 'api', 'code' => 'SERVEUR', 'nombre' => 3,
            'premiere' => '2025-12-22T10:39:56.000+00:00', 'derniere' => '2025-12-22T10:39:59.000+00:00',
            'statut' => 500, 'detail' => 'Panne', 'requete' => ['methode' => 'PUT', 'chemin' => '/api/session/Classe 4B/etat'],
        ], $lot['incidents'][0], 'champs inconnus retirés');
        $this->assertSame(['module' => 'carte', 'code' => 'CARTE_INDISPONIBLE', 'nombre' => LotIncidents::MAX_NOMBRE], $lot['incidents'][1],
            'nombre borné ; date trop ancienne, statut et requête invalides omis');
        $this->assertSame(['module' => 'api', 'code' => 'RESEAU', 'nombre' => 1], $lot['incidents'][2], 'requête hors de l\'API omise');
        $this->assertCount(3, $lot['incidents']);
        $this->assertSame(3, $lot['ignores']);
        $this->assertSame(7, $lot['perdus']);
        $this->assertSame([
            'interactif' => '01a1ff1a-e2c7-7a84-a105-14bce90f8e06', 'versionInteractif' => '1.6.2', 'versionLibrairie' => '0.75.0',
            'appareil' => ['type' => 'telephone', 'systeme' => 'ios', 'navigateur' => 'autre'],
        ], $lot['contexte'], 'appareil ramené à des valeurs connues, rien d\'autre');
    }

    public function testContexteAbsentOuInvalide(): void
    {
        $lot = LotIncidents::lire(['incidents' => [], 'perdus' => -3, 'contexte' => ['interactif' => 'pas-un-uuid', 'versionLibrairie' => str_repeat('1', 40)]], self::MAINTENANT);
        $this->assertIsArray($lot);
        $this->assertSame(0, $lot['perdus']);
        $this->assertSame(['interactif' => null, 'versionInteractif' => null, 'versionLibrairie' => null,
            'appareil' => ['type' => 'inconnu', 'systeme' => 'autre', 'navigateur' => 'autre']], $lot['contexte']);
    }

    public function testLotRefuse(): void
    {
        $incident = ['module' => 'api', 'code' => 'SERVEUR'];
        foreach ([null, 'texte', ['incidents' => 'non'], ['autre' => []], ['incidents' => ['a' => $incident]],
            ['incidents' => array_fill(0, LotIncidents::MAX_INCIDENTS + 1, $incident)]] as $corps) {
            $this->assertIsString(LotIncidents::lire($corps, self::MAINTENANT), json_encode($corps));
        }
        $this->assertIsArray(LotIncidents::lire(['incidents' => array_fill(0, LotIncidents::MAX_INCIDENTS, $incident)], self::MAINTENANT));
    }

    public function testMessageCourtSansDonneePersonnelle(): void
    {
        $this->assertSame('Compte [e-mail] refusé, jeton [jeton], [jeton], n° [nombre]',
            LotIncidents::messageCourt("Compte lea@exemple.fr refusé,\n jeton nvv2.abc.def, eyJhbGc.eyJzdWIi.sig, n° 0612345678"));
        $long = LotIncidents::messageCourt(str_repeat('é', 300));
        $this->assertSame(LotIncidents::MESSAGE_MAX, mb_strlen($long));
        $this->assertStringEndsWith('…', $long);
        $this->assertNull(LotIncidents::messageCourt('   '));
        $this->assertNull(LotIncidents::messageCourt(['x']));
    }
}
