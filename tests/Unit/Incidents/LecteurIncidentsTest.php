<?php

namespace App\Tests\Unit\Incidents;

use App\Incidents\LecteurIncidents;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Clock\MockClock;

/**
 * Lecture bornée du journal des incidents (#564) : depuis la fin des fichiers, période à l'heure de Paris, lignes
 * illisibles ou démesurées passées sans erreur.
 */
class LecteurIncidentsTest extends TestCase
{
    private string $dossier;
    private LecteurIncidents $lecteur;

    protected function setUp(): void
    {
        $this->dossier = sys_get_temp_dir().'/navinum-incidents-'.bin2hex(random_bytes(4));
        mkdir($this->dossier);
        $this->lecteur = new LecteurIncidents($this->dossier, new MockClock('2026-12-23 09:00:00 UTC'));
    }

    protected function tearDown(): void
    {
        array_map('unlink', glob($this->dossier.'/*') ?: []);
        rmdir($this->dossier);
    }

    private static function ligne(string $recu, string $code, array $contexte = [], string $message = 'incident'): string
    {
        return json_encode(['message' => $message, 'context' => $contexte + ['module' => 'api', 'code' => $code], 'datetime' => $recu])."\n";
    }

    private function ecrire(string $jour, string $contenu): void
    {
        file_put_contents($this->dossier.'/incidents-'.$jour.'.log', $contenu);
    }

    /** @return list<string> */
    private static function codes(array $lecture): array
    {
        return array_column($lecture['incidents'], 'code');
    }

    public function testDossierFichierAbsentOuVide(): void
    {
        $this->assertSame([0, true], [$this->lecteur->lire(14)['lus'], $this->lecteur->lire(14)['complet']]);
        $this->ecrire('2026-12-23', '');
        $this->assertSame([], $this->lecteur->lire(14)['incidents']);
        $absent = new LecteurIncidents($this->dossier.'/absent', new MockClock());
        $this->assertSame([], $absent->lire(14)['incidents']);
    }

    public function testLePlusRecentDAbordSurPlusieursFichiersEtBlocs(): void
    {
        // Plus de deux blocs de lecture (64 Ko), accents compris : aucune ligne coupée, perdue ni doublée
        $attendus = [];
        foreach (['2026-12-22' => 'HIER_', '2026-12-23' => 'JOUR_'] as $jour => $prefixe) {
            $contenu = '';
            for ($i = 0; $i < 90; ++$i) {
                $contenu .= self::ligne($jour.'T08:00:00.000000+00:00', $prefixe.$i, ['detail' => str_repeat('é', 200 + $i)]);
                array_unshift($attendus, $prefixe.$i);
            }
            $this->assertGreaterThan(2 * 65_536, \strlen($contenu));
            $this->ecrire($jour, $contenu);
        }
        $lecture = $this->lecteur->lire(7);
        $this->assertSame($attendus, self::codes($lecture));
        $this->assertSame(str_repeat('é', 289), $lecture['incidents'][0]['message']);
    }

    public function testPeriodeALHeureDeParis(): void
    {
        // Le 23 à Paris commence le 22 à 23 h UTC, dans le fichier du 22
        $this->ecrire('2026-12-22', self::ligne('2026-12-22T22:59:59.000000+00:00', 'HIER').self::ligne('2026-12-22T23:00:00.000000+00:00', 'MINUIT'));
        $this->ecrire('2026-12-16', self::ligne('2026-12-16T23:00:00.000000+00:00', 'SEPT_JOURS').self::ligne('2026-12-16T23:00:01.000000+00:00', 'SEPT_JOURS_B'));
        $this->ecrire('2026-12-09', self::ligne('2026-12-09T22:00:00.000000+00:00', 'TROP_VIEUX').self::ligne('2026-12-09T23:30:00.000000+00:00', 'QUATORZE'));
        $this->assertSame(['MINUIT'], self::codes($this->lecteur->lire(1)));
        $this->assertSame(['MINUIT', 'HIER', 'SEPT_JOURS_B', 'SEPT_JOURS'], self::codes($this->lecteur->lire(7)));
        $this->assertSame(['MINUIT', 'HIER', 'SEPT_JOURS_B', 'SEPT_JOURS', 'QUATORZE'], self::codes($this->lecteur->lire(14)));
    }

    public function testLignesIllisiblesPassees(): void
    {
        $recu = '2026-12-23T08:00:00.000000+00:00';
        $this->ecrire('2026-12-23', implode('', [
            self::ligne($recu, 'PREMIER'),
            "pas du JSON\n", "\n", "null\n", "42\n", '{"message":"incident","context":{"module":"api"'."\n", "\xff\xfe\x00\n",
            self::ligne('pas une date', 'DATE'), self::ligne('2026-99-99T99:99:99+00:00', 'DATE_B'),
            json_encode(['message' => 'incident', 'context' => 'texte', 'datetime' => $recu])."\n",
            json_encode(['message' => ['incident'], 'context' => ['module' => ['a'], 'code' => 3], 'datetime' => $recu])."\n",
            self::ligne($recu, 'GEANT', ['detail' => str_repeat('x', 200_000)]),
            self::ligne($recu, 'TYPES', ['nombre' => 'beaucoup', 'statut' => [], 'detail' => ['x'], 'appareil' => 'téléphone', 'interactif' => 5, 'premiere' => 12]),
            self::ligne($recu, 'X', ['perdus' => 4, 'ignores' => 1], 'incidents.perdus'),
            rtrim(self::ligne($recu, 'DERNIER')), // sans fin de ligne : écriture en cours
        ]));
        $lecture = $this->lecteur->lire(1);
        $this->assertSame(['DERNIER', 'TYPES', 'PREMIER'], self::codes($lecture));
        $this->assertSame([3, 5, true], [$lecture['lus'], $lecture['perdus'], $lecture['complet']]);
        $types = $lecture['incidents'][1];
        $this->assertSame([1, null, null, [], null, null], [$types['nombre'], $types['statut'], $types['message'], $types['appareil'], $types['interactif'], $types['premiere']]);
    }

    public function testFichiersDAutresNomsIgnores(): void
    {
        $ligne = self::ligne('2026-12-23T08:00:00.000000+00:00', 'AUTRE');
        file_put_contents($this->dossier.'/incidents-2026-12-23-copie.log', $ligne);
        file_put_contents($this->dossier.'/incidents-secret.log', $ligne);
        file_put_contents($this->dossier.'/temps_reel-2026-12-23.log', $ligne);
        $this->assertSame(0, $this->lecteur->lire(14)['lus']);
    }

    public function testLectureEtAffichageBornes(): void
    {
        $ligne = self::ligne('2026-12-23T08:00:00.000000+00:00', 'REPETE');
        $this->ecrire('2026-12-23', self::ligne('2026-12-23T07:00:00.000000+00:00', 'ANCIEN').str_repeat($ligne, LecteurIncidents::MAX_LIGNES));
        $lecture = $this->lecteur->lire(1);
        $this->assertFalse($lecture['complet']);
        $this->assertSame(LecteurIncidents::MAX_LIGNES, $lecture['lus']);
        $this->assertCount(LecteurIncidents::MAX_INCIDENTS, $lecture['incidents']);
        $this->assertSame(0, $this->lecteur->lire(1, null, 'autre')['total']);
    }

    public function testLigneSansFinArreteeParLaBorneEnOctets(): void
    {
        $flux = fopen($this->dossier.'/incidents-2026-12-23.log', 'w');
        ftruncate($flux, 2 * LecteurIncidents::MAX_OCTETS); // fichier creux : une seule ligne démesurée
        fclose($flux);
        $lecture = $this->lecteur->lire(1);
        $this->assertSame([false, 0], [$lecture['complet'], $lecture['lus']]);
    }
}
