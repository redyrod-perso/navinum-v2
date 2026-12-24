<?php

namespace App\Tests\Unit\Entity;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Parcours;
use App\Entity\RendezVous;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Validator\Validation;

/** #501 : dates d'un rendez-vous (heure de Paris, exposition en cours, répétition) et règles de saisie. */
final class RendezVousTest extends TestCase
{
    private Exposition $expo;

    private function rendezVous(string $heure = '15:00', ?array $joueurs = ['max' => 6], array $config = []): RendezVous
    {
        $schema = ['type' => 'object', 'properties' => []] + (null === $joueurs ? [] : ['x-navinum' => ['joueurs' => $joueurs]]);
        $jeu = (new Interactif())->setLibelle('Jeu')->setVariable((string) json_encode($schema));
        $this->expo = (new Exposition())->setLibelle('Expo');
        $etape = (new Parcours())->setLibelle('Parcours')->addExposition($this->expo)->addInteractif($jeu)->setConfig($config);

        return (new RendezVous())->setTitre('Défi')->setEtape($etape)->setHeure(new \DateTimeImmutable($heure));
    }

    private static function paris(string $date): \DateTimeImmutable
    {
        return new \DateTimeImmutable($date, new \DateTimeZone('Europe/Paris'));
    }

    /** @return iterable<string, array{string, string, ?string}> heure, instant (Paris), rendez-vous à ouvrir */
    public static function ouvertures(): iterable
    {
        yield 'trop tôt' => ['15:00', '2027-03-10 14:49:59', null];
        yield 'dix minutes avant' => ['15:00', '2027-03-10 14:50', '2027-03-10 15:00'];
        yield 'en retard, attente en cours' => ['15:00', '2027-03-10 15:14:59', '2027-03-10 15:00'];
        yield 'attente finie' => ['15:00', '2027-03-10 15:15', null];
        yield 'la veille, avant minuit' => ['00:05', '2027-03-10 23:55', '2027-03-11 00:05'];
        yield 'le lendemain, après minuit' => ['23:55', '2027-03-11 00:05', '2027-03-10 23:55'];
        yield 'jour du passage à l\'heure d\'été' => ['15:00', '2027-03-28 14:55', '2027-03-28 15:00'];
    }

    #[DataProvider('ouvertures')]
    public function testHeureDOuverture(string $heure, string $instant, ?string $attendu): void
    {
        // L'instant arrive dans le fuseau du serveur : c'est l'heure de Paris qui compte
        $maintenant = self::paris($instant)->setTimezone(new \DateTimeZone('UTC'));
        $this->assertSame($attendu, $this->rendezVous($heure)->aOuvrir($maintenant)?->format('Y-m-d H:i'));
    }

    public function testChaqueJourDOuvertureSuitLesDatesDeLExposition(): void
    {
        $r = $this->rendezVous();
        $this->expo->setStartAt(new \DateTimeImmutable('2027-03-10'))->setEndAt(new \DateTimeImmutable('2027-03-12'));
        $this->assertSame('2027-03-10 15:00', $r->prochain(self::paris('2027-03-01 09:00'))?->format('Y-m-d H:i'), 'premier jour de l\'exposition');
        $this->assertSame('2027-03-12 15:00', $r->prochain(self::paris('2027-03-11 15:01'))?->format('Y-m-d H:i'));
        $this->assertNull($r->prochain(self::paris('2027-03-12 15:01')), 'exposition finie');
        $this->assertNull($r->aOuvrir(self::paris('2027-03-13 15:00')));
        $this->assertNull($r->setActif(false)->prochain(self::paris('2027-03-01 09:00')));
    }

    /** Parcours dans plusieurs expositions en cours : la première dans l'ordre du portail (#611), pas la première rattachée. */
    public function testExpositionDansLOrdreDuPortail(): void
    {
        $r = $this->rendezVous();
        $this->expo->setOrdre(2);
        $premiere = (new Exposition())->setLibelle('Première')->setOrdre(1)->setEndAt(new \DateTimeImmutable('2027-03-10'));
        $r->getEtape()->getParcours()->addExposition($premiere);
        $this->assertSame($premiere, $r->expositionLe(self::paris('2027-03-10 15:00')));
        $this->assertSame($this->expo, $r->expositionLe(self::paris('2027-03-11 15:00')), 'la première est finie');
    }

    public function testCertainsJoursEtUneFois(): void
    {
        $r = $this->rendezVous()->setRepetition(RendezVous::CERTAINS_JOURS)->setJours([6, 3]);
        $this->assertSame('Mercredi, samedi à 15:00', $r->getQuand());
        $this->assertSame('2027-03-10 15:00', $r->prochain(self::paris('2027-03-08 09:00'))?->format('Y-m-d H:i'), 'un mercredi');
        $this->assertSame('2027-03-13 15:00', $r->prochain(self::paris('2027-03-10 15:01'))?->format('Y-m-d H:i'), 'un samedi');
        $this->assertNull($r->aOuvrir(self::paris('2027-03-11 15:00')), 'un jeudi');

        $r = $this->rendezVous()->setRepetition(RendezVous::UNE_FOIS)->setJour(new \DateTimeImmutable('2027-03-10'));
        $this->assertSame('Le 10/03/2027 à 15:00', $r->getQuand());
        $this->assertSame('2027-03-10 15:00', $r->aOuvrir(self::paris('2027-03-10 14:55'))?->format('Y-m-d H:i'));
        $this->assertNull($r->aOuvrir(self::paris('2027-03-11 14:55')));
        $this->assertNull($r->prochain(self::paris('2027-03-11 09:00')), 'passé');
    }

    public function testALieuTantQueLeRendezVousNEstPasModifie(): void
    {
        $r = $this->rendezVous();
        $instant = self::paris('2027-03-10 15:00')->getTimestamp();
        $this->assertTrue($r->aLieu($instant));
        $this->assertTrue($r->setOuverture(5)->aLieu($instant), 'ouverture changée : même rendez-vous');
        $this->assertFalse($r->setHeure(new \DateTimeImmutable('16:00'))->aLieu($instant));
        $this->assertFalse($r->setHeure(new \DateTimeImmutable('15:00'))->setActif(false)->aLieu($instant));
    }

    /** @return iterable<string, array{callable(RendezVous): mixed, list<string>}> modification, champs refusés */
    public static function saisies(): iterable
    {
        yield 'juste' => [static fn (RendezVous $r) => $r->setPlaces(6), []];
        yield 'places au-dessus du maximum du jeu' => [static fn (RendezVous $r) => $r->setPlaces(7), ['places']];
        yield 'une seule place' => [static fn (RendezVous $r) => $r->setPlaces(1), ['places']];
        yield 'une fois sans jour' => [static fn (RendezVous $r) => $r->setRepetition(RendezVous::UNE_FOIS), ['jour']];
        yield 'certains jours sans jour' => [static fn (RendezVous $r) => $r->setRepetition(RendezVous::CERTAINS_JOURS), ['jours']];
        yield 'jour inconnu' => [static fn (RendezVous $r) => $r->setRepetition(RendezVous::CERTAINS_JOURS)->setJours([8]), ['jours']];
        yield 'répétition inconnue' => [static fn (RendezVous $r) => $r->setRepetition('parfois'), ['repetition']];
        yield 'ouverture trop tôt' => [static fn (RendezVous $r) => $r->setOuverture(61), ['ouverture']];
        yield 'champs vides' => [static fn (RendezVous $r) => $r->setTitre(' ')->setHeure(null)->setOuverture(null)->setEtape(null), ['titre', 'etape', 'heure', 'ouverture']];
    }

    #[DataProvider('saisies')]
    public function testReglesDeSaisie(callable $modifier, array $champs): void
    {
        $this->assertSame($champs, $this->refus($modifier($this->rendezVous())));
    }

    public function testJeuSansPlusieursJoueursEtJourSansExpositionRefuses(): void
    {
        $this->assertSame(['etape'], $this->refus($this->rendezVous(joueurs: null)), 'le jeu ne dit rien');
        $this->assertSame(['etape'], $this->refus($this->rendezVous(joueurs: ['max' => 1])), 'jeu seul');
        $this->assertSame(['places'], $this->refus($this->rendezVous(config: ['joueursMax' => 3])->setPlaces(4)), 'maximum réduit par l\'étape');

        $r = $this->rendezVous()->setRepetition(RendezVous::UNE_FOIS)->setJour(new \DateTimeImmutable('2027-03-10'));
        $this->expo->setEndAt(new \DateTimeImmutable('2027-03-09'));
        $this->assertSame(['jour'], $this->refus($r));
    }

    /** @return list<string> champs refusés */
    private function refus(RendezVous $r): array
    {
        $refus = Validation::createValidatorBuilder()->enableAttributeMapping()->getValidator()->validate($r);

        return array_values(array_unique(array_map(static fn ($v) => preg_replace('/\[.*/', '', $v->getPropertyPath()), iterator_to_array($refus))));
    }
}
