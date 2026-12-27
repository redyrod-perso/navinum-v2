<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\LaunchToken;
use App\Entity\Parcours;
use App\Service\AvatarReglages;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\DomCrawler\Crawler;

/** Pages du portail visiteur (#88), rendues par Twig : accueil (#600), page d'une exposition (#601) et ses parcours en arbre (#317). */
class AccueilTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const AUTRE = 'Autre exposition <b>de test</b>';

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
        $this->retirerJeu();
        $this->chargerJeu();
    }

    protected function tearDown(): void
    {
        $this->retirerAutreExposition();
        $this->retirerJeu();
        parent::tearDown();
    }

    /** Accueil (#600) : les liens des expositions sont dans la page rendue par le serveur, sans JavaScript. */
    public function testAccueilListeLesExpositions(): void
    {
        $this->autreExposition();
        $crawler = $this->client->request('GET', '/');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorExists('body[data-controller~="portail--joueur"]');
        $this->assertSelectorExists('link[href="/theme/navinum.css"]');
        $this->assertSelectorTextContains('main h1', 'Bienvenue au musée');

        $scenes = $crawler->filter('main nav[aria-label="Expositions"] ol > li');
        $this->assertGreaterThanOrEqual(2, \count($scenes));
        $scene = $this->scene($crawler);
        $lien = $scene->filter('a');
        $this->assertSame('/expositions/exposition-de-test', $lien->attr('href'));
        $this->assertStringContainsString('1 jeu', $lien->text());
        $this->assertStringContainsString('Une exposition pour les tests.', $lien->text());
        $this->assertCount(1, json_decode((string) $scene->attr('data-etapes'), true), 'une étape dans l\'exposition de test');
        $this->assertSame(['origine', 'sol', 'forme', 'couleur', 'objets'], array_keys(json_decode((string) $scene->attr('data-scene'), true)), 'scène du catalogue, à dessiner');
        $this->assertSame(['hidden', 'hidden'], $scene->filter('button')->each(static fn ($b) => null === $b->attr('hidden') ? 'visible' : 'hidden'), '« Reprendre » et la partie ouverte (#500) : seulement s\'il y en a une');
        $this->assertCount(1, $scene->filter('button.portail-greffe[data-action="portail--accueil#rejoindre"]'));

        // Exposition sans jeu ; texte de l'admin échappé
        $autre = $this->scene($crawler, 'Autre exposition <b>de test</b>');
        $this->assertStringContainsString('Jeux à venir', $autre->text());
        $this->assertCount(0, $autre->filter('b'));

        // « Liste » : les mêmes expositions en texte, dans le même ordre
        $this->assertCount(1, $crawler->filter('dialog [data-portail--accueil-target="choixListe"]'), 'choix entre plusieurs parties ouvertes');
        $this->verifierPartiesOuvertes($crawler, 'portail--accueil');
        $adresses = static fn ($liens) => $liens->each(static fn ($a) => $a->attr('href'));
        $this->assertSame($adresses($scenes->filter('a')), $adresses($crawler->filter('dialog.portail-popin--liste li a')));
        $this->assertSelectorExists('button[aria-haspopup="dialog"][data-action="portail--accueil#ouvrirListe"]');
        $this->assertSame(['/conditions', '/confidentialite', '/credits'], $adresses($crawler->filter('.portail-pied a:not(.portail-depart)')));

        // Étapes connues de la page, pour « Reprendre »
        $index = json_decode($crawler->filter('#portail-etapes')->text(), true);
        $etape = $index[json_decode((string) $scene->attr('data-etapes'), true)[0]];
        $this->assertSame('Quiz : Thème de test', $etape['titre']);
        $this->assertTrue($etape['lancable']);
    }

    /**
     * Question à découvrir (#598, #600) : un <details> lisible sans JavaScript, avant son exposition ; rien ne mène à la
     * première, sa question est juste après elle.
     */
    /** Les textes de l'admin sont dans une balise <script> : aucun ne peut la fermer, ni ouvrir un commentaire (#596). */
    public function testTextesDesJeuxDansLaPageSansBaliseActive(): void
    {
        $piege = '</script><!--<script>essai</script>';
        $this->reglerParcours(static fn (Parcours $p) => $p->setLibelle($piege), function () use ($piege): void {
            $crawler = $this->client->request('GET', '/expositions/exposition-de-test');
            $this->assertResponseIsSuccessful();
            $this->assertStringNotContainsString('<!--<script>', (string) $this->client->getResponse()->getContent());
            $index = json_decode($crawler->filter('#portail-etapes')->text(null, false), true);
            $this->assertContains($piege, array_column($index, 'parcours'));
        });
    }

    public function testQuestionADecouvrir(): void
    {
        $this->autreExposition();
        $crawler = $this->client->request('GET', '/');
        $this->assertCount(0, $crawler->filter('.portail-question'), 'aucune question réglée');

        $em = static::getContainer()->get(EntityManagerInterface::class);
        $expositions = [];
        foreach ([self::AUTRE => 0, 'Exposition de test' => 1] as $libelle => $ordre) {
            $expo = $em->getRepository(Exposition::class)->findOneBy(['libelle' => $libelle]);
            $expositions[] = [$expo, $expo->getOrdre()];
            $expo->setOrdre($ordre)->setQuestion("D'où vient <i>ce mot</i> ? $ordre")->setReponse("D'un tableau <b>de 1874</b>. $ordre");
        }
        $em->flush();
        try {
            $this->seulementLesExpositions([self::AUTRE, 'Exposition de test'], function (): void {
                $crawler = $this->client->request('GET', '/');
                $elements = $crawler->filter('main nav[aria-label="Expositions"] ol > li');
                $this->assertSame(['portail-scene', 'portail-question', 'portail-question', 'portail-scene'], $elements->each(static fn (Crawler $n) => $n->attr('class')));
                $questions = $crawler->filter('.portail-question');
                $this->assertSame(['0', '1'], $questions->each(static fn (Crawler $n) => $n->attr('data-rang')));
                foreach ([0, 1] as $rang) {
                    $details = $questions->eq($rang)->filter('details');
                    $this->assertNull($details->attr('open'), 'réponse à découvrir');
                    $this->assertStringContainsString("D'où vient <i>ce mot</i> ? $rang", $details->filter('summary')->text(), 'texte échappé');
                    $this->assertSame("D'un tableau <b>de 1874</b>. $rang", $details->filter('p')->text());
                }
                $this->assertCount(0, $questions->filter('i, b'));
            });
        } finally {
            foreach ($expositions as [$expo, $ordre]) {
                $em->getConnection()->update('exposition', ['ordre' => $ordre, 'question' => null, 'reponse' => null], ['id' => $expo->getId()->toRfc4122()]);
            }
        }
    }

    /** Une seule exposition (#600) : on arrive dedans, sans retour vers un accueil qui ramènerait au même endroit. */
    public function testUneSeuleExposition(): void
    {
        $this->seulementLesExpositions(['Exposition de test'], function (): void {
            $this->client->request('GET', '/');
            $this->assertResponseRedirects('/expositions/exposition-de-test', 302);
            $crawler = $this->client->followRedirect();
            $this->assertResponseIsSuccessful();
            $this->assertSelectorTextContains('h1', 'Exposition de test');
            $this->assertCount(0, $crawler->filter('.portail-expo-entete .portail-expo-entete-retour, body > .portail-entete .portail-contexte-retour'));
        });
    }

    public function testAucuneExposition(): void
    {
        $this->seulementLesExpositions([], function (): void {
            $crawler = $this->client->request('GET', '/');
            $this->assertResponseIsSuccessful();
            $this->assertSelectorTextContains('main', 'Aucune exposition n\'est ouverte pour le moment.');
            $this->assertCount(0, $crawler->filter('canvas, main nav'));
            $this->assertSelectorExists('.portail-pied a[href="/conditions"]');
        });
    }

    /** Seconde exposition, en cours et sans jeu : avec une seule, l'accueil renvoie vers elle. */
    private function autreExposition(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $em->persist((new Exposition())->setLibelle(self::AUTRE));
        $em->flush();
    }

    private function retirerAutreExposition(): void
    {
        static::getContainer()->get(EntityManagerInterface::class)
            ->createQuery('DELETE FROM '.Exposition::class.' e WHERE e.libelle = :libelle')->execute(['libelle' => self::AUTRE]);
    }

    /** @param list<string> $libelles seules expositions ouvertes pendant `$essai` ; les autres sont terminées, puis remises */
    private function seulementLesExpositions(array $libelles, callable $essai): void
    {
        $connexion = static::getContainer()->get(EntityManagerInterface::class)->getConnection();
        $fins = $connexion->fetchAllKeyValue('SELECT id, end_at FROM exposition');
        try {
            foreach ($connexion->fetchAllKeyValue('SELECT id, libelle FROM exposition') as $id => $libelle) {
                $connexion->update('exposition', ['end_at' => \in_array($libelle, $libelles, true) ? null : '2020-01-01'], ['id' => $id]);
            }
            $essai();
        } finally {
            foreach ($fins as $id => $fin) {
                $connexion->update('exposition', ['end_at' => $fin], ['id' => $id]);
            }
        }
    }

    /** Une exposition de l'accueil : son texte et ses liens. */
    private function scene(Crawler $accueil, string $libelle = 'Exposition de test'): Crawler
    {
        $scene = $accueil->filter('.portail-scene')->reduce(static fn (Crawler $n) => $n->filter('.portail-scene-nom')->text() === $libelle);
        self::assertCount(1, $scene, $libelle);

        return $scene;
    }

    /** Page d'une exposition (#601) : ses parcours et leurs jeux, avec de vrais liens, complète sans JavaScript. */
    public function testExpositionEtSesParcours(): void
    {
        $this->autreExposition();
        $scene = $this->scene($this->client->request('GET', '/'));

        $crawler = $this->client->request('GET', (string) $scene->filter('a')->attr('href'));
        $this->assertResponseIsSuccessful();
        // En-tête compact (#317) : retour, titre, synopsis ; pas de bandeau
        $this->assertSame('/', $crawler->filter('.portail-expo-entete a.portail-expo-entete-retour')->attr('href'));
        $this->assertSame('Retour aux expositions', $crawler->filter('.portail-expo-entete-retour')->attr('aria-label'));
        $this->assertSelectorTextContains('.portail-expo-entete h1', 'Exposition de test');
        $this->assertSelectorTextContains('.portail-expo-entete-synopsis', 'Une exposition pour les tests.');
        $this->assertSelectorTextContains('.portail-popin--liste p', 'Une exposition pour les tests.', 'phrase entière dans « Liste » : le téléphone la coupe');
        // Rappel dans l'en-tête du portail, qui apparaît au défilement ; l'en-tête de la page ne reprend pas sa classe
        $this->assertSelectorExists('.portail-expo-entete[data-controller="portail--contexte"]');
        $this->assertSame('/', $crawler->filter('body > .portail-entete .portail-contexte-retour')->attr('href'));
        $this->assertSelectorTextContains('body > .portail-entete .portail-contexte-titre', 'Exposition de test');
        $this->assertCount(1, $crawler->filter('body > .portail-entete'), 'une seule barre d\'en-tête collée en haut');

        // Départ du carrefour : la scène de l'exposition, sans lien (on y est déjà)
        $depart = $crawler->filter('.portail-carrefour[data-portail--exposition-target="scene"]');
        $this->assertCount(1, $depart);
        $this->assertSame(['origine', 'sol', 'forme', 'couleur', 'objets'], array_keys(json_decode((string) $depart->attr('data-scene'), true)));
        $this->assertCount(0, $depart->filter('a:not(.portail-expo-entete-retour)'));
        $this->assertNotNull($depart->filter('button')->attr('hidden'), '« Reprendre » : seulement pour une partie en cours');

        // Une ligne par parcours ; son nom mène à son premier jeu, son avancement se met à jour dans le navigateur
        $ligne = $crawler->filter('nav[aria-label="Jeux de l\'exposition"] li.portail-ligne');
        $this->assertCount(1, $ligne);
        $jeu = $ligne->filter('li.portail-scene');
        $this->assertCount(1, $jeu);
        $nom = $ligne->filter('h2.portail-voie a');
        $this->assertSame('#'.$jeu->attr('id'), $nom->attr('href'));
        $this->assertSame('Parcours découverte (test)', $nom->filter('.portail-voie-nom')->text());
        $this->assertSame('1 jeu', $nom->filter('.portail-voie-compte')->text());
        $etapes = json_decode((string) $scene->attr('data-etapes'), true);
        $this->assertSame($etapes, json_decode((string) $nom->filter('.portail-voie-compte')->attr('data-etapes'), true));
        $this->assertSame($etapes, [$jeu->attr('data-etape')]);

        // Un jeu : son lien mène à sa présentation (#602), qui s'ouvre sur place au clic ; fermée à l'arrivée
        $lien = $jeu->filter('a');
        $this->assertStringStartsWith('/expositions/exposition-de-test/', (string) $lien->attr('href'));
        $this->assertSame('Quiz : Thème de test', $lien->filter('.portail-scene-nom')->text());
        $this->assertSame('Jouer', $lien->filter('.portail-scene-entrer')->text());
        $this->assertStringEndsWith('portail--presentation#choisir', (string) $lien->attr('data-action'));
        // Parties ouvertes (#500) : greffée sur la scène du jeu, dans sa présentation, et en nombre en bas de l'écran
        $this->assertNotNull($jeu->filter('button.portail-greffe[data-action="portail--exposition#rejoindre"]')->attr('hidden'));
        $this->assertSelectorExists('dialog.portail-presentation [data-portail--exposition-target="partiesJeu"][hidden] ul[aria-label]');
        $this->assertSelectorExists('dialog.portail-presentation [data-portail--exposition-target="erreurJeu"][role="alert"]');
        $this->assertNotEmpty($crawler->filter('.portail-accueil--expo')->attr('data-portail--exposition-id-value'), 'exposition dont on suit les parties');
        $this->verifierPartiesOuvertes($crawler, 'portail--exposition');
        $this->assertSelectorExists('.portail-accueil--expo:not([data-ouverte]) dialog.portail-presentation:not([open])');
        // Retour d'une partie (#602) : place de ses gains, cachée tant que le script n'a rien à y montrer
        $this->assertSelectorExists('.portail-gains[hidden] a[href="/profil#medailles"]');
        $this->assertSelectorExists('[role="status"][data-portail--exposition-target="annonce"]:empty');
        $this->assertSelectorTextSame('title', 'Exposition de test · Navinum');

        // « Liste » : le même jeu, avec le nom de son parcours
        $liste = $crawler->filter('dialog.portail-popin--liste li a');
        $this->assertCount(1, $liste);
        $this->assertSame($lien->attr('href'), $liste->attr('href'));
        $this->assertSame($jeu->attr('id'), $liste->attr('data-jeu'));
        $this->assertSame('Quiz : Thème de test Parcours découverte (test)', $liste->text());

        // De quoi présenter chaque jeu, sans nouvel appel
        $presentation = json_decode($crawler->filter('#portail-etapes')->text(), true)[$lien->attr('data-etape-id')];
        $this->assertStringStartsWith('Choisis un thème', (string) $presentation['description']);
        $this->assertIsList($presentation['images']);

        // L'adresse du jeu, celle des QR codes : la même page, sa présentation ouverte
        $crawler = $this->client->request('GET', (string) $lien->attr('href'));
        $this->assertResponseIsSuccessful();
        $this->assertCount(1, $crawler->filter('.portail-ligne .portail-scene'));
        $this->assertSame($jeu->attr('data-etape'), $crawler->filter('.portail-accueil--expo')->attr('data-ouverte'));
        $this->assertCount(1, $crawler->filter('dialog.portail-presentation[open]'));
    }

    /** En haut de la page d'un jeu : l'en-tête de l'exposition (#704), puis l'affiche : image, parcours, nom, joueurs et texte (#674, #705). */
    public function testEnTeteDeLaPageDUnJeu(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $parcours = $em->getRepository(Parcours::class)->findOneBy(['libelle' => 'Parcours découverte (test)']);
        $adresse = '/expositions/exposition-de-test/parcours-decouverte-test/'.$parcours->getParcoursInteractifs()->first()->getSlug();
        $id = $parcours->getId()->toRfc4122();
        $connexion = $em->getConnection();

        $page = $this->client->request('GET', $adresse);
        $this->assertResponseIsSuccessful();
        $this->assertSame(['portail-entete portail-entete--jeu', 'portail-presentation-defile', 'portail-presentation-bas'], $page->filter('dialog.portail-presentation')->children()->each(static fn (Crawler $bloc) => $bloc->attr('class')));
        // Accueil, retour, nom, XP, profil : le même ordre que sur la page de l'exposition
        $entete = $page->filter('dialog.portail-presentation > .portail-entete');
        $this->assertSame(['nv-marque', 'portail-contexte', 'nv-rangee'], $entete->children()->each(static fn (Crawler $bloc) => $bloc->attr('class')));
        $this->assertSame('/', $entete->filter('.nv-marque')->attr('href'));
        $retour = $page->filter('dialog.portail-presentation a[href="/expositions/exposition-de-test"]');
        $this->assertCount(1, $retour, 'un seul lien de retour');
        $this->assertSame('Retour à l\'exposition', $retour->attr('aria-label'));
        $this->assertSame('portail--presentation#fermer', $retour->attr('data-action'));
        $titre = $page->filter('#portail-presentation-titre')->text();
        $this->assertSame($titre, $entete->filter('.portail-contexte-titre')->text(), 'nom entier, coupé à l\'œil seulement');
        $outils = static fn (Crawler $entete): array => $entete->filter('.nv-rangee > *')->each(static fn (Crawler $outil) => [$outil->nodeName(), $outil->attr('data-portail--joueur-target')]);
        $this->assertSame([['button', null], ['span', 'xp'], ['details', 'menu'], ['a', 'connexion']], $outils($entete));
        $this->assertSame($outils($page->filter('body > .portail-entete')), $outils($entete));
        $this->assertCount(1, $entete->filter('details .portail-plein-ecran-menu'), 'plein écran dans le menu, page debout');
        $this->assertCount(0, $page->filter('dialog.portail-presentation .portail-bulle-fermer'), 'plus de croix');
        $cibles = static fn (Crawler $page): array => $page->filter('.portail-presentation-texte > :not([hidden])')->each(static fn (Crawler $ligne) => $ligne->attr('data-portail--presentation-target'));
        $this->assertSame(['parcours', 'titre'], array_slice($cibles($page), 0, 2));
        $this->assertCount(1, $page->filter('.portail-presentation-titre + .portail-presentation-infos > [data-portail--presentation-target="joueurs"]:last-child'));
        $this->assertCount(1, $page->filter('.portail-presentation-defile > .portail-affiche:first-child + .portail-presentation-images + .portail-fiche-chemin'));

        // Parcours d'un seul jeu, du même nom que lui : pas de ligne vide
        try {
            $connexion->update('parcours', ['libelle' => 'Quiz : Thème de test'], ['id' => $id]);
            $em->clear();
            $page = $this->client->request('GET', $adresse);
            $this->assertResponseIsSuccessful();
            $this->assertSame('titre', $cibles($page)[0]);
        } finally {
            $connexion->update('parcours', ['libelle' => 'Parcours découverte (test)'], ['id' => $id]);
        }
    }

    /** Présentation d'un jeu par son lien direct (#602) : complète dans la page, et rien n'est lancé tant qu'on n'a pas touché « Jouer ». */
    public function testPresentationDUnJeuParSonLien(): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $etape = $em->getRepository(Parcours::class)->findOneBy(['libelle' => 'Parcours découverte (test)'])->getParcoursInteractifs()->first();
        $interactif = $etape->getInteractif();
        $connexion = $em->getConnection();
        $etapeId = $etape->getId()->toRfc4122();
        $id = $interactif->getId()->toRfc4122();
        $avant = $connexion->fetchAssociative('SELECT synopsis, description, variable FROM interactif WHERE id = ?', [$id]);
        $regler = static function (array $valeurs) use ($em, $connexion, $id): void {
            $connexion->update('interactif', $valeurs, ['id' => $id]);
            $em->clear();
        };
        $lancements = $em->getRepository(LaunchToken::class)->count([]);
        $adresse = '/expositions/exposition-de-test/parcours-decouverte-test/'.$etape->getSlug();
        $texte = fn (Crawler $page, string $cible): ?string => null === ($champ = $page->filter("dialog[open] [data-portail--presentation-target=\"$cible\"]"))->attr('hidden') ? $champ->text() : null;
        try {
            $schema = $interactif->getConfigSchema();
            $schema['x-navinum']['joueurs'] = ['min' => 2, 'max' => 4, 'seul' => true];
            $regler(['synopsis' => 'Joue <b>vite</b>.', 'description' => "Première ligne.\nSeconde ligne.", 'variable' => json_encode($schema)]);
            $page = $this->client->request('GET', $adresse);
            $this->assertSelectorTextSame('title', 'Quiz : Thème de test · Navinum');
            $this->assertSame('Joue <b>vite</b>.', $page->filter('meta[name="description"]')->attr('content'));
            $this->assertSame(['Parcours découverte (test)', 'Quiz : Thème de test', "Seul ou à plusieurs, jusqu'à 4 joueurs", 'Joue <b>vite</b>.', 'Première ligne. Seconde ligne.', null, 'Jouer', null, null], array_map(
                static fn (string $cible) => $texte($page, $cible),
                ['parcours', 'titre', 'joueurs', 'synopsis', 'description', 'detail', 'action', 'nouvelle', 'erreur'],
            ));
            $this->assertCount(0, $page->filter('dialog[open] b'), 'texte de l\'admin échappé');
            $this->assertSame('/connexion', $page->filter('dialog[open] .portail-presentation-compte a')->attr('href'));

            // Le catalogue de l'API le dit aussi
            $this->client->request('GET', '/api/portail/catalogue');
            $etapes = array_merge(...array_map(static fn (array $e) => array_merge(...array_column($e['parcours'], 'etapes')), json_decode((string) $this->client->getResponse()->getContent(), true)['expositions']));
            $this->assertEquals(['min' => 2, 'max' => 4, 'seul' => true], array_column($etapes, 'joueurs', 'id')[$etapeId]);

            // Un seul texte, ou deux fois le même : montré une fois
            $regler(['synopsis' => 'Le même texte.', 'description' => ' Le même texte. ', 'variable' => null]);
            $page = $this->client->request('GET', $adresse);
            $this->assertSame(['Le même texte.', null, null], [$texte($page, 'synopsis'), $texte($page, 'description'), $texte($page, 'joueurs')]);
            $this->assertSame($lancements, $em->getRepository(LaunchToken::class)->count([]), 'aucun lancement créé');
        } finally {
            $regler($avant);
        }
    }

    /** Un parcours d'un seul jeu, qui porte le nom de ce jeu (#601) : ce nom n'est pas montré deux fois. */
    public function testParcoursDuMemeNomQueSonJeu(): void
    {
        $this->reglerParcours(static fn (Parcours $p) => $p->setLibelle(' quiz : thème de TEST '), function (): void {
            $crawler = $this->client->request('GET', '/expositions/exposition-de-test');
            $this->assertCount(1, $crawler->filter('.portail-ligne .portail-scene'));
            $this->assertCount(0, $crawler->filter('.portail-voie'), 'pas de panneau');
            $this->assertSame('Quiz : Thème de test', $crawler->filter('.portail-popin--liste li')->text());
        });
    }

    /** Jeu qu'on ne peut pas encore lancer (#601) : dit dans la page, sans « Jouer ». */
    public function testJeuPasEncoreDisponible(): void
    {
        $sansAdresse = static fn (Parcours $p) => $p->getParcoursInteractifs()->first()->getInteractif()
            ->setEmplacement(Interactif::EMPLACEMENT_EXTERNE)->setUrlFichierInteractif(null);
        $this->reglerParcours($sansAdresse, function (): void {
            $lien = $this->client->request('GET', '/expositions/exposition-de-test')->filter('.portail-ligne .portail-scene a');
            $this->assertSame('Bientôt disponible', $lien->filter('[data-portail--exposition-target="etat"]')->text());
            $this->assertSame('', $lien->filter('.portail-scene-entrer')->text());
        });
    }

    /** Parcours sans jeu (#601) : son nom reste, sans lien ; exposition sans parcours : un message. */
    public function testParcoursSansJeu(): void
    {
        $this->autreExposition();
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $crawler = $this->client->request('GET', '/expositions/'.$this->slugDe(self::AUTRE));
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('main', 'Les parcours de cette exposition arrivent bientôt.');
        $this->assertCount(0, $crawler->filter('canvas'));

        $expo = $em->getRepository(Exposition::class)->findOneBy(['libelle' => self::AUTRE]);
        $vide = (new Parcours())->setLibelle('Parcours vide <i>de test</i>');
        $vide->addExposition($expo);
        $em->persist($vide);
        $em->flush();
        try {
            $crawler = $this->client->request('GET', '/expositions/'.$this->slugDe(self::AUTRE));
            $nom = $crawler->filter('.portail-voie');
            $this->assertStringContainsString('Parcours vide <i>de test</i>', $nom->text(), 'texte échappé');
            $this->assertStringContainsString('Jeux à venir', $nom->text());
            $this->assertCount(0, $nom->filter('a, i'));
        } finally {
            $em->clear();
            $em->remove($em->getRepository(Parcours::class)->findOneBy(['libelle' => 'Parcours vide <i>de test</i>']));
            $em->flush();
        }
    }

    /** Change le parcours de test (ou son jeu) pendant `$essai`, puis remet les valeurs d'avant. */
    private function reglerParcours(callable $changer, callable $essai): void
    {
        $em = static::getContainer()->get(EntityManagerInterface::class);
        $parcours = $em->getRepository(Parcours::class)->findOneBy(['libelle' => 'Parcours découverte (test)']);
        $connexion = $em->getConnection();
        $interactif = $parcours->getParcoursInteractifs()->first()->getInteractif();
        $avant = [
            'parcours' => $connexion->fetchAssociative('SELECT id, libelle FROM parcours WHERE id = ?', [$parcours->getId()->toRfc4122()]),
            'interactif' => $connexion->fetchAssociative('SELECT id, emplacement, url_fichier_interactif FROM interactif WHERE id = ?', [$interactif->getId()->toRfc4122()]),
        ];
        $changer($parcours);
        $em->flush();
        try {
            $essai();
        } finally {
            foreach ($avant as $table => $ligne) {
                $connexion->update($table, $ligne, ['id' => $ligne['id']]);
            }
        }
    }

    private function slugDe(string $exposition): string
    {
        $scene = $this->scene($this->client->request('GET', '/'), $exposition);

        return basename((string) $scene->filter('a')->attr('href'));
    }

    public function testEcranDeConnexion(): void
    {
        $crawler = $this->client->request('GET', '/connexion?retour=/interactifs/demo/index.html');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorExists('[data-controller="portail--connexion"]');
        $this->assertSelectorExists('input[name="pseudo"]');
        $this->assertSelectorExists('input[name="email"][type="email"]');
        $this->assertSelectorExists('form[data-action="portail--connexion#creer"]');
        // Maquette #596 : jouer avec un pseudo d'abord, puis deux rubriques repliées, qu'un lien peut déplier (#603)
        $this->assertSame(['portail--connexion#invite', 'portail--connexion#compte', 'portail--connexion#creer'], $crawler->filter('main form')->each(static fn ($f) => $f->attr('data-action')));
        $this->assertSame(['connexion-compte', 'connexion-creer'], $crawler->filter('main details.portail-rubrique:not([open])')->each(static fn ($d) => $d->attr('id')));

        // Formulaire envoyé sans le script (#606) : en POST, l'écran revient et l'adresse ne porte aucune saisie
        $this->assertSame(['post'], array_values(array_unique($crawler->filter('main form')->each(static fn ($f) => $f->attr('method')))));
        $this->client->request('POST', '/connexion?retour=/profil', ['email' => 'lea@exemple.test', 'motDePasse' => 'mot-de-passe-de-test']);
        $this->assertResponseIsSuccessful();
        $this->assertSelectorExists('main form[data-action="portail--connexion#compte"]');
        $this->assertStringNotContainsString('mot-de-passe-de-test', (string) $this->client->getResponse()->getContent());

        // Le lien « Se connecter » de l'en-tête ramène à la page où l'on était
        $this->autreExposition();
        $crawler = $this->client->request('GET', '/');
        $this->assertSame('/connexion?retour=/', $crawler->filter('[data-portail--joueur-target="connexion"]')->attr('href'));
        $this->assertSelectorExists('[data-action="portail--joueur#deconnecter"]');
    }

    /** « Se connecter » en popin (#317) : l'écran de connexion par-dessus la page, avec Fermer ; la page /connexion garde Fermer. */
    public function testConnexionEnPopin(): void
    {
        $this->autreExposition();
        $crawler = $this->client->request('GET', '/');
        $this->assertSame('portail--fenetre#ouvrirConnexion', $crawler->filter('[data-portail--joueur-target="connexion"]')->attr('data-action'));
        $popin = $crawler->filter('dialog.portail-popin--connexion[data-portail--fenetre-target="connexion"]');
        $this->assertCount(1, $popin);
        $this->assertCount(1, $popin->filter('button.portail-bulle-fermer[aria-label="Fermer"]'));
        $ecran = $popin->filter('template [data-controller="portail--connexion"]');
        $this->assertCount(1, $ecran, 'écran créé seulement à l\'ouverture');
        $this->assertSame('/', $ecran->attr('data-portail--connexion-retour-value'), 'retour à la page en cours');

        // Page /connexion (arrivée depuis un interactif) : pas de popin par-dessus, Fermer ramène d'où l'on vient
        $crawler = $this->client->request('GET', '/connexion?retour=/profil');
        $this->assertCount(0, $crawler->filter('dialog.portail-popin--connexion'));
        $this->assertSame('/profil', $crawler->filter('.portail-feuille a.portail-bulle-fermer')->attr('href'));
        $this->assertSame('', $crawler->filter('.portail-feuille [data-controller="portail--connexion"]')->attr('data-portail--connexion-retour-value'));
        foreach (['https://exemple.test/piege', '/connexion', '/connexion?retour=https://exemple.test/piege', '/connexion?retour=//exemple.test', ''] as $retour) {
            $crawler = $this->client->request('GET', '/connexion?retour='.rawurlencode($retour));
            $this->assertSame('/', $crawler->filter('.portail-feuille a.portail-bulle-fermer')->attr('href'), $retour ?: 'sans retour');
        }
    }

    /** Un `retour` vers l'écran de connexion est remplacé par le sien (#688) : l'adresse du jeu n'est jamais perdue. */
    public function testRetourEmboite(): void
    {
        $jeu = rtrim((string) $_SERVER['INTERACTIFS_URL'], '/').'/interactifs/demo/index.html?nv='.str_repeat('a', 48).'&nvgroupe=K7P2';
        $une = '/connexion?retour='.rawurlencode($jeu).'&invite=1';
        $deux = '/connexion/mot-de-passe-oublie?email=lea%40exemple.test&retour='.rawurlencode($une);
        foreach ([$jeu, $une, $deux, '/connexion?retour='.rawurlencode($deux)] as $retour) {
            $crawler = $this->client->request('GET', '/connexion?retour='.rawurlencode($retour));
            $this->assertSame($jeu, $crawler->filter('.portail-feuille a.portail-bulle-fermer')->attr('href'));
            $crawler = $this->client->request('GET', '/connexion/mot-de-passe-oublie?retour='.rawurlencode($retour));
            $this->assertSame($jeu, $crawler->filter('[data-controller="portail--oublie"]')->attr('data-portail--oublie-retour-value'));
        }
        // L'en-tête de l'écran de connexion n'y ramène plus ; les autres pages gardent « Se connecter »
        $crawler = $this->client->request('GET', '/connexion?retour='.rawurlencode($jeu));
        $this->assertCount(0, $crawler->filter('.portail-entete .portail-connexion'));
        $this->assertCount(1, $crawler->filter('.portail-entete [data-portail--joueur-target="menu"]'));
        $this->assertCount(1, $this->client->request('GET', '/profil')->filter('.portail-entete .portail-connexion'));
    }

    public function testMotDePasseOublie(): void
    {
        $crawler = $this->client->request('GET', '/connexion/mot-de-passe-oublie?email=lea@exemple.test&retour=/interactifs/demo/index.html');
        $this->assertResponseIsSuccessful();
        $this->assertSame('lea@exemple.test', $crawler->filter('input[name="email"]')->attr('value'));
        $this->assertSame('/interactifs/demo/index.html', $crawler->filter('[data-controller="portail--oublie"]')->attr('data-portail--oublie-retour-value'));
        $this->assertSame('/connexion?retour=/interactifs/demo/index.html#connexion-compte', $crawler->selectLink('← Retour à la connexion')->attr('href'));

        $crawler = $this->client->request('GET', '/connexion/mot-de-passe-oublie/envoye?email=lea@exemple.test&retour=https://exemple.test/piege');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('main', 'Si un compte existe pour lea@exemple.test');
        $this->assertSame('/connexion#connexion-compte', $crawler->selectLink('Retour à la connexion')->attr('href'), 'adresse extérieure ignorée');
        $this->assertSelectorExists('button[data-portail--oublie-target="renvoyer"][disabled]');
    }

    public function testProfilEtConditions(): void
    {
        $crawler = $this->client->request('GET', '/profil');
        $this->assertResponseIsSuccessful();
        // Avatar dessiné (#404) : la galerie est remplacée par l'avatar en grand, « Personnaliser » et le créateur
        $this->assertCount(0, $crawler->filter('input[name="avatar"]'), 'plus de galerie d\'avatars');
        $avatar = $crawler->filter('main form #avatar-joueur[data-controller="portail--avatar"]');
        $this->assertCount(1, $avatar);
        $this->assertSame('#avatar-joueur', $crawler->filter('[data-controller="portail--profil"]')->attr('data-portail--profil-portail--avatar-outlet'));
        $this->assertSame('dialog', $avatar->filter('[aria-haspopup="dialog"]')->attr('aria-haspopup'));
        $createur = $avatar->filter('dialog.portail-createur');
        $this->assertSame(['Visage', 'Yeux et bouche', 'Cheveux', 'Accessoire', 'Tenue'], $createur->filter('[role="tab"]')->each(fn ($o) => $o->text()));
        // Chaque réglage du catalogue a son onglet, une seule fois
        $reglages = array_merge(...$createur->filter('[role="tab"]')->each(fn ($o) => explode(' ', $o->attr('data-reglages'))));
        $this->assertEqualsCanonicalizing(array_keys(AvatarReglages::valeurs()), $reglages);
        $this->assertCount(0, $createur->filter('button:not([type="button"])'), 'aucun bouton du créateur n\'envoie le formulaire du profil');
        // Avatar d'après une photo (#405) : âge, caméra ou fichier, consentement avant l'envoi, « couleurs seulement »
        $this->assertSame(['age', 'camera', 'accord', 'attente', 'resultat'], $createur->filter('.portail-photo [data-etape]')->each(fn ($e) => $e->attr('data-etape')));
        $this->assertSame('image/*', $createur->filter('.portail-photo input[type="file"]')->attr('accept'));
        $this->assertCount(1, $createur->filter('[data-etape="accord"] [data-envoi="oui"]'));
        $this->assertCount(1, $createur->filter('[data-etape="accord"] [data-envoi="non"]'), 'couleurs seulement, sans envoi');
        foreach (['pseudo', 'prenom', 'nom', 'dateNaissance', 'codePostal', 'ville', 'newsletter'] as $champ) {
            // Dans la page (main) : la popin de connexion, hors de main, a aussi un pseudo
            $this->assertCount(1, $crawler->filter("main [name=\"$champ\"]"), $champ);
        }
        // Genre (#669) : facultatif, rien de choisi au départ, avec ce à quoi il sert
        $genre = $crawler->filter('main select[name="genre"]');
        $this->assertSame(['', 'femme', 'homme'], $genre->filter('option')->each(fn ($o) => $o->attr('value')));
        $this->assertSame('Je préfère ne pas le dire', $genre->filter('option')->first()->text());
        $this->assertNull($genre->attr('required'));
        $this->assertStringContainsString('Pour habiller ton avatar', $crawler->filter('#'.$genre->attr('aria-describedby'))->text());
        $this->assertCount(0, $crawler->filter('main [name="mobile"], main [name="adresse"]'), 'champs écartés');

        $crawler = $this->client->request('GET', '/connexion');
        $this->assertSelectorExists('.portail-creation input[name="conditions"][required]');
        $this->assertSame('/conditions', $crawler->filter('.portail-creation a')->attr('href'));
        $this->client->request('GET', '/conditions');
        $this->assertResponseIsSuccessful();
    }

    /** Profil (#603) : la scène du joueur, un modèle par médaille, et les formulaires dans un panneau. */
    public function testProfilLeJoueurPuisSesMedailles(): void
    {
        $crawler = $this->client->request('GET', '/profil');
        $page = $crawler->filter('main [data-controller="portail--medailles"]');
        $this->assertCount(1, $page->filter('canvas[aria-hidden="true"]'));
        $this->assertCount(1, $page->filter('ol.portail-scenes[hidden] > li'), 'le joueur seulement ; ses médailles sont lues dans le navigateur');
        $this->assertSame('dialog', $page->filter('ol button')->attr('aria-haspopup'));
        $this->assertCount(1, $page->filter('dialog [data-controller="portail--profil"] form[data-portail--profil-target="formulaire"]'), 'formulaires dans le panneau');
        $this->assertCount(1, $crawler->filter('h1#portail-profil-titre'));
        // Rubriques repliées ; « Mon compte » reste dans le formulaire, l'interrupteur et les données en dehors
        $rubriques = 'dialog [data-controller="portail--profil"] > ';
        $this->assertSame(['Mon compte'], $page->filter($rubriques.'form > details.portail-rubrique > summary')->each(static fn ($s) => $s->text()));
        $this->assertSame(['Être vu des autres visiteurs', 'Mon badge', 'Mes données'], $page->filter($rubriques.'details.portail-rubrique[hidden] > summary')->each(static fn ($s) => $s->text()));
        $this->assertCount(0, $page->filter('details.portail-rubrique[open]'));
        $this->assertSame(['/connexion?retour=/profil#connexion-creer', '/connexion?retour=/profil#connexion-compte'], $page->filter('[data-portail--profil-target="invite"] a')->extract(['href']), 'invité : les deux choix (#688)');
        $this->assertSelectorExists('.portail-contexte a[href="/"]');
        $this->assertSelectorNotExists('.portail-accueil-presents', 'pas de visiteurs autour de son propre profil');

        $crawler = $this->client->request('GET', '/profil/jeu');
        $this->assertCount(0, $crawler->filter('[data-controller="portail--medailles"], .portail-toile'), 'depuis un jeu : les formulaires seuls');
    }

    /**
     * Profil ouvert depuis un jeu (#542) : sans en-tête du portail ni bloc « Mes données », encadrable par le seul
     * sous-domaine des interactifs. Sur /profil, « Mes données » est caché tant que le profil n'a pas dit « compte »
     * (un invité ne le voit jamais : portail--profil).
     */
    public function testProfilDepuisUnJeuEtMesDonnees(): void
    {
        $crawler = $this->client->request('GET', '/profil');
        $donnees = $crawler->filter('main details[data-portail--profil-target="donnees"]');
        $this->assertCount(1, $donnees);
        $this->assertNotNull($donnees->attr('hidden'), 'caché par défaut : affiché pour un compte seulement');
        $this->assertNull($this->client->getResponse()->headers->get('Content-Security-Policy'), 'le portail ne s\'encadre pas');

        $crawler = $this->client->request('GET', '/profil/jeu');
        $this->assertResponseIsSuccessful();
        $this->assertCount(1, $crawler->filter('body.portail--jeu main [data-controller="portail--profil"]'));
        $this->assertCount(0, $crawler->filter('[data-portail--profil-target="donnees"]'), 'pas de bloc « Mes données »');
        $this->assertStringNotContainsString('Mes données', $crawler->html());
        $this->assertStringNotContainsString('Supprimer mon compte', $crawler->html());
        $this->assertCount(0, $crawler->filter('.portail-entete, .portail-pied, dialog.portail-popin--connexion'), 'ni en-tête, ni pied, ni popin de connexion');
        $this->assertSame('', $crawler->filter('[data-controller="portail--profil"]')->attr('data-portail--profil-connexion-value'), 'pas d\'écran de connexion dans la popin');
        $this->assertSame([['_blank', 'creer'], ['_blank', 'connexion']], $crawler->filter('[data-portail--profil-target="invite"] a')->extract(['target', 'data-portail--profil-action-param']), 'invité : les deux choix, faits par le jeu (#688)');
        // Sans joueur (#677) : toujours de quoi en avoir un, fait par le jeu
        $this->assertSame(['pseudo', 'connexion', 'creer'], $crawler->filter('[data-portail--profil-target="sansJoueur"][hidden] button')->extract(['data-portail--profil-action-param']));
        $this->assertCount(1, $crawler->filter('main form #avatar-joueur[data-controller="portail--avatar"]'), 'pseudo et avatar réglables');
        $this->assertCount(1, $crawler->filter('main [name="pseudo"]'));
        $csp = (string) $this->client->getResponse()->headers->get('Content-Security-Policy');
        $u = parse_url((string) $_SERVER['INTERACTIFS_URL']);
        $origine = $u['scheme'].'://'.$u['host'].(isset($u['port']) ? ':'.$u['port'] : '');
        $this->assertSame("frame-ancestors 'self' ".$origine, $csp, 'encadrable par le portail et le sous-domaine des interactifs seulement');
        $this->assertSame($origine, $crawler->filter('body')->attr('data-origine-jeu'), 'joueur accepté de cette seule origine (postMessage)');
    }

    /** « En ce moment » (#400) : nombres sur chaque page, page des visiteurs qui se montrent, case du profil. */
    public function testEnCeMoment(): void
    {
        $this->autreExposition();
        $crawler = $this->client->request('GET', '/');
        $this->assertSelectorExists('body[data-controller~="portail--presence"][data-portail--presence-exposition-value=""][data-portail--presence-visibles-value="true"]');
        $this->assertSelectorExists('a[href="/en-ce-moment"][data-portail--presence-target="nombre"][data-lieu="musee"][hidden]', 'caché tant que les nombres ne sont pas arrivés');
        $scene = $this->scene($crawler);
        $badge = $scene->filter('[data-portail--presence-target="nombre"]');
        $this->assertMatchesRegularExpression('#^exposition:[0-9a-f-]{36}$#', (string) $badge->attr('data-lieu'));

        $expo = substr((string) $badge->attr('data-lieu'), \strlen('exposition:'));
        $crawler = $this->client->request('GET', (string) $scene->filter('a')->attr('href'));
        $this->assertSame($expo, $crawler->filter('body')->attr('data-portail--presence-exposition-value'), 'la page compte dans son exposition');
        $this->assertSelectorExists('[data-lieu="exposition:'.$expo.'"]');
        $this->assertSame($expo, $crawler->filter('[data-controller~="portail--presentation"]')->attr('data-exposition'), 'exposition donnée au lancement (#611)');
        $jeu = $crawler->filter('.portail-ligne .portail-scene [data-portail--presence-target="nombre"]');
        $this->assertCount(1, $jeu);
        $index = json_decode($crawler->filter('#portail-etapes')->text(), true);
        $this->assertSame('etape:'.array_key_first($index), $jeu->attr('data-lieu'), 'joueurs de l\'étape, comme sa présentation (#703)');
        $this->assertSelectorExists('.portail-presentation [data-portail--presentation-target="presents"][hidden]');
        // Chaque nombre a sa phrase, écrite par le script dans les mots du musée (#504)
        $this->assertCount($crawler->filter('[data-portail--presence-target="nombre"]')->count(), $crawler->filter('[data-portail--presence-target="nombre"] [data-phrase]'));

        $crawler = $this->client->request('GET', '/en-ce-moment');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorTextContains('h1', 'En ce moment');
        $lieux = json_decode((string) $crawler->filter('[data-controller="portail--en-ce-moment"]')->attr('data-portail--en-ce-moment-lieux-value'), true);
        $this->assertSame('Exposition de test', $lieux['expositions'][$expo]);
        $interactif = static::getContainer()->get('doctrine')->getConnection()->fetchOne('SELECT interactif_id FROM parcours_interactif WHERE id = ?', [array_key_first($index)]);
        $this->assertArrayHasKey($interactif, $lieux['interactifs'], 'libellé du jeu, pour « En partie »');
        $this->assertSelectorExists('[data-portail--en-ce-moment-target="connexion"][hidden]');

        // Confidentialité : la section de Navinum suit le texte du musée ; pas dans les conditions
        $this->client->request('GET', '/confidentialite');
        $this->assertSelectorTextContains('#en-ce-moment h2', 'En ce moment');
        $this->assertSelectorTextContains('#en-ce-moment', 'décochée au départ');
        $this->client->request('GET', '/conditions');
        $this->assertSelectorNotExists('#en-ce-moment');

        $this->client->request('GET', '/profil');
        $this->assertSelectorExists('#etre-vu[hidden] input[type="checkbox"][role="switch"][name="montrerAuxAutres"]');
        $this->assertSelectorExists('#etre-vu a[href="/confidentialite#en-ce-moment"]');
    }

    /** « Mon badge » (#5) : caché tant que le script n'a rien à y montrer, relié au profil, absent de la page ouverte depuis un jeu. */
    public function testMonBadgeDansLeProfil(): void
    {
        $this->client->request('GET', '/profil');
        $this->assertSelectorExists('dialog details#mon-badge[hidden][data-controller="portail--badge"]');
        $this->assertSelectorExists('[data-controller="portail--profil"][data-portail--profil-portail--badge-outlet="#mon-badge"]');
        $this->assertSelectorTextContains('#mon-badge', "Rends-le à l'accueil en partant, tes gains restent sur ton compte.");
        $this->assertSelectorCount(3, '#mon-badge [data-portail--badge-target="repos"] button[hidden]');

        $this->client->request('GET', '/profil/jeu');
        $this->assertResponseIsSuccessful();
        $this->assertSelectorNotExists('#mon-badge');
    }

    public function testExpositionInconnue(): void
    {
        $this->client->request('GET', '/expositions/00000000-0000-0000-0000-000000000000');
        $this->assertResponseStatusCodeSame(404);
        $this->client->request('GET', '/expositions/inconnue/parcours');
        $this->assertResponseStatusCodeSame(404);
    }

    /** Nombre de parties ouvertes et invitation (#500), cachés tant que le script n'a rien à y montrer. */
    private function verifierPartiesOuvertes(Crawler $crawler, string $controleur): void
    {
        $this->assertSelectorExists(".portail-accueil-ici [data-$controleur-target=\"partiesNombre\"][hidden] button[data-action=\"$controleur#choisirPartie\"]:empty");
        $invitation = $crawler->filter("dialog[data-$controleur-target=\"invitation\"]");
        $this->assertSame(['cache', 'invite'], $invitation->filter('[data-acces][hidden]')->extract(['data-acces']));
        $this->assertCount(1, $invitation->filter("[data-acces=cache] button[data-action=\"$controleur#seMontrer\"]"));
        $this->assertStringStartsWith('/connexion?retour=', (string) $invitation->filter('[data-acces=invite] a')->attr('href'));
    }
}
