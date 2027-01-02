<?php

namespace App\Tests\Functional;

use App\Entity\Exposition;
use App\Entity\Interactif;
use App\Entity\Organisateur;
use App\Entity\PageLegale;
use App\Entity\Parcours;
use App\Entity\ParcoursInteractif;
use App\Entity\Poste;
use App\Entity\RendezVous;
use App\Entity\User;
use App\Tests\Traits\DatabaseTestTrait;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\Routing\RouterInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Cloisonnement de l'admin entre organisateurs (#228) : chaque route de l'admin a une règle déclarée ici, et chaque
 * règle est vérifiée par une requête réelle.
 *
 * - `admin` : section réservée à ROLE_ADMIN : un organisateur reçoit 403, l'admin y accède ;
 * - `ressource` : ressource d'un organisateur (exposition, parcours, étape) : celle d'un autre organisateur donne 403
 *   ou 404 et n'est pas modifiée ; la sienne est accessible ; l'admin accède à toutes ;
 * - `liste` : liste filtrée sur l'organisateur (rien d'un autre) ;
 * - `creation` : formulaire de création, qui ne rattache rien à un autre organisateur ;
 * - `commun` : ouvert à tout compte de l'admin, sans ressource propre à un organisateur (tableau de bord, médiathèque
 *   commune, voir docs/projet/admin.md) ;
 * - `arbre` : actions de l'arbre du musée (#774), en JSON avec l'état connu : vérifiées par ArbreDuMuseeTest.
 *
 * Une route admin ajoutée sans règle fait échouer testChaqueRouteAdminASaRegle(). Les requêtes POST portent un jeton
 * CSRF valide : c'est le périmètre qui refuse, pas le jeton.
 */
final class AdminCloisonnementTest extends WebTestCase
{
    use DatabaseTestTrait;

    private const REGLES = [
        'admin_dashboard' => 'commun',
        'admin_activite' => 'admin',
        'admin_aller' => 'commun',
        'admin_arbre_lire' => 'arbre',
        'admin_arbre_creer_exposition' => 'arbre',
        'admin_arbre_creer_parcours' => 'arbre',
        'admin_arbre_creer_etape' => 'arbre',
        'admin_arbre_modifier' => 'arbre',
        'admin_arbre_renommer' => 'arbre',
        'admin_arbre_deplacer' => 'arbre',
        'admin_arbre_bilan' => 'arbre',
        'admin_arbre_supprimer' => 'arbre',
        'admin_exposition_index' => 'liste',
        'admin_exposition_new' => 'creation',
        'admin_exposition_edit' => 'ressource',
        'admin_exposition_delete' => 'ressource',
        'admin_exposition_scene' => 'ressource',
        'admin_exposition_apercu' => 'ressource',
        'admin_integration_index' => 'admin',
        'admin_integration_revoquer' => 'admin',
        'admin_integration_webhook_creer' => 'admin',
        'admin_integration_webhook_action' => 'admin',
        'admin_interactif_import' => 'admin',
        'admin_interactif_gamification' => 'admin',
        'admin_interactif_config' => 'admin',
        'admin_interactif_config_export' => 'admin',
        'admin_interactif_preview' => 'admin',
        'admin_interactif_index' => 'admin',
        'admin_interactif_new' => 'admin',
        'admin_interactif_edit' => 'admin',
        'admin_interactif_delete' => 'admin',
        'admin_medaille_index' => 'admin',
        'admin_medaille_new' => 'admin',
        'admin_medaille_edit' => 'admin',
        'admin_medaille_delete' => 'admin',
        'admin_media_index' => 'commun',
        'admin_media_choisir' => 'commun',
        'admin_media_envoyer' => 'commun',
        'admin_media_modifier' => 'commun',
        'admin_media_supprimer' => 'admin',
        'admin_organisateur_index' => 'admin',
        'admin_organisateur_new' => 'admin',
        'admin_organisateur_edit' => 'admin',
        'admin_organisateur_delete' => 'admin',
        'admin_pages_legales_index' => 'admin',
        'admin_pages_legales_modifier' => 'admin',
        'admin_parcours_show' => 'ressource',
        'admin_parcours_apercu' => 'ressource',
        'admin_parcours_add_interactif' => 'ressource',
        'admin_parcours_config' => 'ressource',
        'admin_parcours_config_export' => 'ressource',
        'admin_parcours_reglages' => 'ressource',
        'admin_parcours_reglages_enregistrer' => 'ressource',
        'admin_parcours_reglages_verifier' => 'ressource',
        'admin_parcours_reglages_essayer' => 'ressource',
        'admin_parcours_scene' => 'ressource',
        'admin_parcours_fiche' => 'ressource',
        'admin_parcours_fiche_apercu' => 'ressource',
        'admin_parcours_move' => 'ressource',
        'admin_parcours_remove_interactif' => 'ressource',
        'admin_parcours_launch' => 'ressource',
        'admin_parcours_qr' => 'ressource',
        'admin_parcours_adresse' => 'ressource',
        'admin_parcours_qr_planche' => 'ressource',
        'admin_parcours_index' => 'liste',
        'admin_parcours_new' => 'creation',
        'admin_parcours_edit' => 'ressource',
        'admin_parcours_delete' => 'ressource',
        'admin_poste_revoquer' => 'ressource',
        'admin_poste_enregistrer' => 'ressource',
        'admin_poste_fermer_session' => 'ressource',
        'admin_poste_index' => 'liste',
        'admin_poste_new' => 'creation',
        'admin_poste_edit' => 'ressource',
        'admin_poste_delete' => 'ressource',
        'admin_reglages_portail' => 'admin',
        'admin_portail_mettre_en_ligne' => 'admin',
        'admin_portail_apercu' => 'admin',
        'admin_rendez_vous_index' => 'liste',
        'admin_rendez_vous_new' => 'creation',
        'admin_rendez_vous_edit' => 'ressource',
        'admin_rendez_vous_delete' => 'ressource',
        'admin_rfid_index' => 'admin',
        'admin_rfid_new' => 'admin',
        'admin_rfid_edit' => 'admin',
        'admin_rfid_delete' => 'admin',
        'admin_rfid_enregistrer' => 'admin',
        'admin_rfid_retrouver' => 'admin',
        'admin_rfid_remettre_a_zero' => 'admin',
        'admin_rfid_groupe_index' => 'admin',
        'admin_rfid_groupe_new' => 'admin',
        'admin_rfid_groupe_edit' => 'admin',
        'admin_rfid_groupe_delete' => 'admin',
        'admin_rfid_groupe_remettre_a_zero' => 'admin',
        'admin_sante_index' => 'admin',
        'admin_sante_chronologie' => 'admin',
        'admin_sante_incidents' => 'admin',
        'admin_sante_reessayer' => 'admin',
        'admin_sante_supprimer' => 'admin',
        'admin_typologie_index' => 'admin',
        'admin_typologie_new' => 'admin',
        'admin_typologie_edit' => 'admin',
        'admin_typologie_delete' => 'admin',
        'admin_user_delete' => 'admin',
        'admin_user_index' => 'admin',
        'admin_user_new' => 'admin',
        'admin_user_edit' => 'admin',
        'admin_visiteur_deconnecter' => 'admin',
        'admin_visiteur_badge_associer' => 'admin',
        'admin_visiteur_badge_retirer' => 'admin',
        'admin_visiteur_index' => 'admin',
        'admin_visiteur_new' => 'admin',
        'admin_visiteur_edit' => 'admin',
        'admin_visiteur_delete' => 'admin',
        'admin_api_xp_total' => 'admin',
        'admin_api_xp_total_best_visiteur' => 'admin',
    ];

    /** Identifiant du jeton CSRF attendu par chaque route POST (sinon : celui de la suppression générique). */
    private const JETONS = [
        'admin_integration_revoquer' => 'revoquer{id}',
        'admin_integration_webhook_creer' => 'webhook',
        'admin_integration_webhook_action' => 'webhook{id}',
        'admin_interactif_preview' => 'preview{id}',
        'admin_media_envoyer' => 'media_envoi',
        'admin_media_supprimer' => 'supprimer_media_{id}',
        'admin_parcours_add_interactif' => 'placement{id}',
        'admin_parcours_move' => 'placement{id}',
        'admin_parcours_remove_interactif' => 'placement{id}',
        'admin_parcours_launch' => 'placement{id}',
        'admin_parcours_adresse' => 'placement{id}',
        'admin_parcours_reglages_enregistrer' => 'config{placement}',
        'admin_parcours_reglages_verifier' => 'config{placement}',
        'admin_parcours_reglages_essayer' => 'config{placement}',
        'admin_portail_mettre_en_ligne' => 'portail',
        'admin_portail_apercu' => 'portail',
        'admin_poste_revoquer' => 'revoquer{id}',
        'admin_poste_enregistrer' => 'enregistrer{id}',
        'admin_poste_fermer_session' => 'fermer_session{id}',
        'admin_sante_reessayer' => 'echec_{id}',
        'admin_sante_supprimer' => 'echec_{id}',
        'admin_visiteur_deconnecter' => 'deconnecter{id}',
        'admin_visiteur_badge_associer' => 'badge{id}',
        'admin_visiteur_badge_retirer' => 'badge{id}',
        'admin_rfid_enregistrer' => 'badge_enregistrer',
        'admin_rfid_retrouver' => 'badge_retrouver',
        'admin_rfid_remettre_a_zero' => 'remettre_a_zero{id}',
        'admin_rfid_groupe_remettre_a_zero' => 'remettre_a_zero{id}',
    ];

    private KernelBrowser $client;

    protected function setUp(): void
    {
        $this->client = static::createClient();
        $this->client->disableReboot();
    }

    private function em(): EntityManagerInterface
    {
        return static::getContainer()->get(EntityManagerInterface::class);
    }

    /** Routes de l'admin : celles dont le nom commence par `admin_`, ou dont le chemin commence par `/admin`. */
    private static function routesAdmin(): array
    {
        $routes = [];
        foreach (static::getContainer()->get(RouterInterface::class)->getRouteCollection() as $nom => $route) {
            if (str_starts_with($nom, 'admin_') || preg_match('#^/admin(/|$)#', $route->getPath())) {
                $routes[$nom] = $route;
            }
        }

        return $routes;
    }

    public function testChaqueRouteAdminASaRegle(): void
    {
        $routes = self::routesAdmin();
        $sansRegle = array_diff(array_keys($routes), array_keys(self::REGLES));
        $this->assertSame([], array_values($sansRegle), 'Route(s) de l\'admin sans règle de cloisonnement : l\'ajouter à '
            .'AdminCloisonnementTest::REGLES (admin, ressource, liste, creation, commun ou arbre), avec son jeton CSRF dans JETONS '
            .'si elle accepte POST, puis vérifier que le test la couvre.');
        $this->assertSame([], array_values(array_diff(array_keys(self::REGLES), array_keys($routes))), 'Règle d\'une route qui n\'existe plus : la retirer de REGLES.');
        foreach ($routes as $nom => $route) {
            if (['POST'] === $route->getMethods() && !\in_array(self::REGLES[$nom], ['ressource', 'arbre'], true) && !isset(self::JETONS[$nom]) && !str_ends_with($nom, '_delete')) {
                $this->fail("$nom n'accepte que POST : déclarer son jeton CSRF dans AdminCloisonnementTest::JETONS.");
            }
        }
    }

    /** @return iterable<string, array{string}> */
    public static function routesReserveesAdmin(): iterable
    {
        foreach (self::REGLES as $nom => $regle) {
            if ('admin' === $regle) {
                yield $nom => [$nom];
            }
        }
    }

    /** Section réservée à l'admin : 403 pour un organisateur (avec un jeton CSRF valide), accessible à l'admin. */
    #[DataProvider('routesReserveesAdmin')]
    public function testSectionReserveeALAdmin(string $nom): void
    {
        $route = self::routesAdmin()[$nom];
        $parametres = [];
        foreach ($route->compile()->getPathVariables() as $variable) {
            $parametres[$variable] = match ($variable) {
                'code' => array_key_first(PageLegale::PAGES),
                'action' => 'desactiver',
                default => 'admin_sante_reessayer' === $nom || 'admin_sante_supprimer' === $nom ? '123' : Uuid::v7()->toRfc4122(),
            };
        }
        $url = static::getContainer()->get(RouterInterface::class)->generate($nom, $parametres);
        $methode = \in_array('GET', $route->getMethods(), true) || [] === $route->getMethods() ? 'GET' : 'POST';

        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->organisateur('Org'));
        $this->requete($methode, $url, $nom, $parametres);
        $this->assertSame(403, $this->client->getResponse()->getStatusCode(), "$methode $url : un organisateur doit recevoir 403");

        $this->login($this->client);
        $this->requete($methode, $url, $nom, $parametres);
        $statut = $this->client->getResponse()->getStatusCode();
        $this->assertNotSame(403, $statut, "$methode $url : l'admin doit y accéder");
        $this->assertLessThan(500, $statut, "$methode $url");
    }

    /** @return iterable<string, array{string}> */
    public static function routesRessources(): iterable
    {
        foreach (self::REGLES as $nom => $regle) {
            if ('ressource' === $regle) {
                yield $nom => [$nom];
            }
        }
    }

    /**
     * Ressource d'un autre organisateur : 403 ou 404, rien de modifié. La sienne : accessible. L'admin : accessible.
     * Les étapes sont aussi visées sous son propre parcours (étape d'un autre parcours : 404).
     */
    #[DataProvider('routesRessources')]
    public function testRessourceDUnAutreOrganisateur(string $nom): void
    {
        $monde = $this->monde();
        $this->login($this->client, User::ROLE_ORGANISATEUR, $monde['orgA']);

        // Ressource de l'autre organisateur
        [$methode, $url, $parametres] = $this->cible($nom, $monde['parcoursB'], $monde['expoB'], $monde['placementB']);
        $this->requete($methode, $url, $nom, $parametres);
        $this->assertContains($this->client->getResponse()->getStatusCode(), [403, 404], "$methode $url : ressource d'un autre organisateur");
        $this->assertIntact($monde);

        // Étape d'un autre organisateur sous son propre parcours
        if (\array_key_exists('placement', $parametres)) {
            [$methode, $url, $parametres] = $this->cible($nom, $monde['parcoursA'], $monde['expoA'], $monde['placementB']);
            $this->requete($methode, $url, $nom, $parametres);
            $this->assertContains($this->client->getResponse()->getStatusCode(), [403, 404], "$methode $url : étape d'un autre parcours");
            $this->assertIntact($monde);
        }

        // Sa propre ressource : accessible (le refus vient bien du périmètre, et le jeton CSRF est valide)
        [$methode, $url, $parametres] = $this->cible($nom, $monde['parcoursA'], $monde['expoA'], $monde['placementA']);
        $this->requete($methode, $url, $nom, $parametres);
        $this->assertLessThan(400, $this->client->getResponse()->getStatusCode(), "$methode $url : sa propre ressource");
        if (str_ends_with($nom, '_delete')) { // la suppression a eu lieu : le jeton était valide (sinon 302 sans rien faire)
            $this->em()->clear();
            $classe = match (true) {
                str_starts_with($nom, 'admin_exposition_') => Exposition::class,
                str_starts_with($nom, 'admin_rendez_vous_') => RendezVous::class,
                str_starts_with($nom, 'admin_poste_') => Poste::class,
                default => Parcours::class,
            };
            $this->assertNull($this->em()->find($classe, Uuid::fromString($parametres['id'])), "$url : sa propre ressource supprimée");
        }

        // L'admin accède à celle de l'autre organisateur
        $this->login($this->client);
        [$methode, $url, $parametres] = $this->cible($nom, $monde['parcoursB'], $monde['expoB'], $monde['placementB']);
        $this->requete($methode, $url, $nom, $parametres);
        $this->assertLessThan(400, $this->client->getResponse()->getStatusCode(), "$methode $url : l'admin");
    }

    /** Listes : seulement ce qui appartient à l'organisateur ; l'admin voit tout. */
    public function testListesFiltreesSurLOrganisateur(): void
    {
        $monde = $this->monde();
        $this->login($this->client, User::ROLE_ORGANISATEUR, $monde['orgA']);
        foreach (['/admin/expositions' => 'expo', '/admin/parcours' => 'parcours'] as $url => $cle) {
            $this->client->request('GET', $url.'?q='.$monde['suffixe']);
            $this->assertResponseIsSuccessful($url);
            $page = (string) $this->client->getResponse()->getContent();
            $this->assertStringContainsString($monde[$cle.'A']->getLibelle(), $page, "$url : les siens");
            $this->assertStringNotContainsString($monde[$cle.'B']->getLibelle(), $page, "$url : rien d'un autre organisateur");
        }
        $this->client->request('GET', '/admin/rendez-vous?q='.$monde['suffixe']);
        $page = (string) $this->client->getResponse()->getContent();
        $this->assertStringContainsString($monde['rendezVousA']->getTitre(), $page);
        $this->assertStringNotContainsString($monde['rendezVousB']->getTitre(), $page, 'rendez-vous d\'un autre organisateur');
        $this->client->request('GET', '/admin/postes?q='.$monde['suffixe']);
        $page = (string) $this->client->getResponse()->getContent();
        $this->assertStringContainsString($monde['posteA']->getNom(), $page);
        $this->assertStringNotContainsString($monde['posteB']->getNom(), $page, 'poste d\'un autre organisateur');

        $this->login($this->client);
        foreach (['/admin/expositions' => 'expo', '/admin/parcours' => 'parcours'] as $url => $cle) {
            $this->client->request('GET', $url.'?q='.$monde['suffixe']);
            $this->assertStringContainsString($monde[$cle.'B']->getLibelle(), (string) $this->client->getResponse()->getContent(), "$url : l'admin voit tout");
        }
    }

    /**
     * Le nombre de parcours d'une exposition mène à ses parcours (`/admin/parcours?exposition=<id>`), dans le périmètre
     * de l'utilisateur : rien d'une exposition d'un autre organisateur, pas même son nom.
     */
    public function testParcoursDUneExposition(): void
    {
        $monde = $this->monde();
        $this->login($this->client, User::ROLE_ORGANISATEUR, $monde['orgA']);
        $lien = '/admin/parcours?exposition='.$monde['expoA']->getId()->toRfc4122();
        $this->client->request('GET', '/admin/expositions?q='.$monde['suffixe']);
        $this->assertStringContainsString('href="'.$lien.'"', (string) $this->client->getResponse()->getContent());

        $this->client->request('GET', $lien);
        $this->assertResponseIsSuccessful();
        $page = (string) $this->client->getResponse()->getContent();
        $this->assertStringContainsString($monde['parcoursA']->getLibelle(), $page);
        $this->assertStringContainsString('<option value="'.$monde['expoA']->getId()->toRfc4122().'" selected>', $page, 'filtre Exposition appliqué');
        $this->assertStringNotContainsString($monde['expoB']->getLibelle(), $page, 'seulement ses expositions dans le filtre');
        // Organisateur (sans accès au catalogue) : le nombre d'interactifs mène à la page des interactifs du parcours ;
        // plus de colonne Expositions ni de bouton
        $this->assertStringContainsString('href="/admin/parcours/'.$monde['parcoursA']->getId()->toRfc4122().'"', $page);
        $this->assertStringNotContainsString('<th scope="col">Expositions</th>', $page);
        $this->assertStringNotContainsString('bi-joystick', $page);

        $this->client->request('GET', '/admin/parcours?exposition='.$monde['expoB']->getId()->toRfc4122());
        $this->assertResponseIsSuccessful();
        $page = (string) $this->client->getResponse()->getContent();
        $this->assertStringNotContainsString($monde['parcoursB']->getLibelle(), $page);
        $this->assertStringNotContainsString($monde['expoB']->getLibelle(), $page, 'nom de l\'exposition d\'un autre');

        $this->login($this->client);
        $this->client->request('GET', '/admin/parcours?exposition='.$monde['expoB']->getId()->toRfc4122());
        $page = (string) $this->client->getResponse()->getContent();
        $this->assertStringContainsString($monde['parcoursB']->getLibelle(), $page);
        $this->assertStringNotContainsString($monde['parcoursA']->getLibelle(), $page, 'filtré sur l\'exposition');
        // Admin : le nombre d'interactifs mène au catalogue filtré sur le parcours
        $idB = $monde['parcoursB']->getId()->toRfc4122();
        $this->assertStringContainsString('href="/admin/interactifs?parcours='.$idB.'"', $page);

        $this->client->request('GET', '/admin/interactifs?parcours='.$idB);
        $this->assertResponseIsSuccessful();
        $page = (string) $this->client->getResponse()->getContent();
        $this->assertStringContainsString('<option value="'.$idB.'" selected>', $page, 'filtre Parcours appliqué');
        $edition = 'href="/admin/interactifs/'.$monde['interactif']->getId()->toRfc4122().'/edit"';
        $this->assertSame(1, substr_count($page, $edition), 'placé deux fois dans le parcours, listé une fois');
        $this->assertStringContainsString('href="/admin/parcours/'.$idB.'"', $page, 'ordre et configuration dans le parcours');
        $this->assertStringContainsString('(1)', $page, 'un seul interactif dans ce parcours');

        $this->client->request('GET', '/admin/parcours?exposition=pas-un-identifiant');
        $this->assertResponseIsSuccessful('identifiant invalide : filtre ignoré');
    }

    /** Accueil : ouvert à l'organisateur, sans les sections réservées à l'admin. */
    public function testTableauDeBordDeLOrganisateur(): void
    {
        $this->login($this->client, User::ROLE_ORGANISATEUR, $this->organisateur('Org'));
        $this->client->request('GET', '/admin');
        $this->assertResponseIsSuccessful();
        $page = (string) $this->client->getResponse()->getContent();
        foreach (['/admin/visiteurs', '/admin/interactifs', '/admin/comptes', '/admin/sante', '/admin/organisateurs', '/admin/rfid', '/admin/activite'] as $lien) {
            $this->assertStringNotContainsString('href="'.$lien.'"', $page, "lien vers $lien réservé à l'admin");
        }
        $this->assertStringContainsString('href="/admin/expositions"', $page);
        $this->assertStringContainsString('href="/admin/postes"', $page);
    }

    /** Création d'un parcours : une exposition d'un autre organisateur est refusée ; la sienne est acceptée. */
    public function testCreationDeParcoursLimiteeASesExpositions(): void
    {
        $monde = $this->monde();
        $this->login($this->client, User::ROLE_ORGANISATEUR, $monde['orgA']);
        $crawler = $this->client->request('GET', '/admin/parcours/new');
        $this->assertResponseIsSuccessful();
        $options = $crawler->filter('select[name="app_parcours[expositions][]"] option')->each(fn ($o) => $o->attr('value'));
        $this->assertContains($monde['expoA']->getId()->toRfc4122(), $options);
        $this->assertNotContains($monde['expoB']->getId()->toRfc4122(), $options, 'exposition d\'un autre organisateur proposée');

        foreach ([[$monde['expoB'], false], [$monde['expoA'], true]] as [$exposition, $accepte]) {
            $libelle = 'Cloison nouveau '.bin2hex(random_bytes(4));
            $formulaire = $this->client->request('GET', '/admin/parcours/new')->filter('form[name="app_parcours"]')->form();
            $formulaire->disableValidation();
            $valeurs = $formulaire->getPhpValues();
            $valeurs['app_parcours']['libelle'] = $libelle;
            $valeurs['app_parcours']['expositions'] = [$exposition->getId()->toRfc4122()];
            $this->client->request('POST', '/admin/parcours/new', $valeurs);
            $this->em()->clear();
            $cree = $this->em()->getRepository(Parcours::class)->findOneBy(['libelle' => $libelle]);
            if ($accepte) {
                $this->assertNotNull($cree, 'parcours sur sa propre exposition');
            } else {
                $this->assertNull($cree, 'parcours rattaché à l\'exposition d\'un autre organisateur');
            }
        }
    }

    /** Rendez-vous (#501) : seulement sur les jeux de ses expositions, à la création comme à la modification. */
    public function testRendezVousLimitesASesJeux(): void
    {
        $monde = $this->monde();
        $this->login($this->client, User::ROLE_ORGANISATEUR, $monde['orgA']);
        $crawler = $this->client->request('GET', '/admin/rendez-vous/new');
        $this->assertResponseIsSuccessful();
        $options = $crawler->filter('select[name="rendez_vous[etape]"] option')->each(fn ($o) => $o->attr('value'));
        $this->assertContains($monde['placementA']->getId()->toRfc4122(), $options);
        $this->assertNotContains($monde['placementB']->getId()->toRfc4122(), $options, 'jeu d\'un autre organisateur proposé');

        $modifier = '/admin/rendez-vous/'.$monde['rendezVousA']->getId()->toRfc4122().'/edit';
        foreach (['/admin/rendez-vous/new', $modifier] as $url) {
            foreach (['B' => 422, 'A' => 302] as $c => $statut) {
                $formulaire = $this->client->request('GET', $url)->filter('form[name="rendez_vous"]')->form();
                $valeurs = $formulaire->getPhpValues();
                $valeurs['rendez_vous'] = ['titre' => "Saisi $c ".$monde['suffixe'], 'heure' => '18:30', 'etape' => $monde["placement$c"]->getId()->toRfc4122()] + $valeurs['rendez_vous'];
                $this->client->request('POST', $url, $valeurs);
                $this->assertResponseStatusCodeSame($statut, "$url, jeu de $c");
            }
        }
        $this->em()->clear();
        $this->assertCount(2, $this->em()->getRepository(RendezVous::class)->findBy(['titre' => 'Saisi A '.$monde['suffixe']]));
        $this->assertSame([], $this->em()->getRepository(RendezVous::class)->findBy(['titre' => 'Saisi B '.$monde['suffixe']]));
    }

    /**
     * Formulaire d'exposition d'un organisateur : l'éditeur est son organisateur (champ absent, valeur imposée), le
     * diffuseur se choisit parmi son organisateur et celui déjà enregistré ; aucun autre organisateur n'est proposé.
     */
    public function testFormulaireDExpositionLimiteASonOrganisateur(): void
    {
        $monde = $this->monde();
        [$a, $b] = [$monde['orgA'], $monde['orgB']];
        $this->login($this->client, User::ROLE_ORGANISATEUR, $a);

        // Choix proposés : son organisateur seulement, pas de champ éditeur
        $crawler = $this->client->request('GET', '/admin/expositions/new');
        $this->assertResponseIsSuccessful();
        $this->assertCount(0, $crawler->filter('[name="exposition[organisateurEditeur]"]'), 'champ éditeur absent');
        $this->assertSame([$a->getId()->toRfc4122()], $this->choix($crawler, 'organisateurDiffuseur'));
        $this->assertStringNotContainsString($b->getLibelle(), (string) $this->client->getResponse()->getContent());

        // Création : éditeur = son organisateur
        $libelle = 'Expo créée '.$monde['suffixe'];
        $this->soumettreExposition('/admin/expositions/new', ['libelle' => $libelle]);
        $this->assertResponseRedirects();
        $creee = $this->exposition($libelle);
        $this->assertTrue($creee->getOrganisateurEditeur()?->getId()->equals($a->getId()), 'éditeur = son organisateur');

        // Éditeur B envoyé quand même (création ou modification) : refusé, rien n'est attribué à B
        $this->soumettreExposition('/admin/expositions/new', ['libelle' => 'Expo forcée '.$monde['suffixe'], 'organisateurEditeur' => $b->getId()->toRfc4122()]);
        $this->assertResponseStatusCodeSame(422);
        $this->assertNull($this->em()->getRepository(Exposition::class)->findOneBy(['libelle' => 'Expo forcée '.$monde['suffixe']]));
        $this->soumettreExposition('/admin/expositions/'.$creee->getId().'/edit', ['organisateurEditeur' => $b->getId()->toRfc4122()]);
        $this->assertResponseStatusCodeSame(422);
        $this->assertTrue($this->exposition($libelle)->getOrganisateurEditeur()?->getId()->equals($a->getId()), 'éditeur inchangé');

        // Diffuseur B : refusé (création et modification)
        $this->soumettreExposition('/admin/expositions/new', ['libelle' => 'Expo diffusée '.$monde['suffixe'], 'organisateurDiffuseur' => $b->getId()->toRfc4122()]);
        $this->assertResponseStatusCodeSame(422);
        $this->assertNull($this->em()->getRepository(Exposition::class)->findOneBy(['libelle' => 'Expo diffusée '.$monde['suffixe']]));
        $this->soumettreExposition('/admin/expositions/'.$creee->getId().'/edit', ['organisateurDiffuseur' => $b->getId()->toRfc4122()]);
        $this->assertResponseStatusCodeSame(422);
        $this->assertNull($this->exposition($libelle)->getOrganisateurDiffuseur());
    }

    /** Diffuseur déjà enregistré par un admin (un autre organisateur) : proposé et gardé quand l'organisateur modifie. */
    public function testDiffuseurDejaEnPlaceGarde(): void
    {
        $monde = $this->monde();
        $tiers = $this->organisateur('Tiers');
        $expo = $this->em()->find(Exposition::class, $monde['expoA']->getId())->setOrganisateurDiffuseur($tiers);
        $this->em()->flush();
        $this->login($this->client, User::ROLE_ORGANISATEUR, $monde['orgA']);

        $crawler = $this->client->request('GET', '/admin/expositions/'.$expo->getId().'/edit');
        $choix = $this->choix($crawler, 'organisateurDiffuseur');
        sort($choix);
        $attendus = [$monde['orgA']->getId()->toRfc4122(), $tiers->getId()->toRfc4122()];
        sort($attendus);
        $this->assertSame($attendus, $choix, 'son organisateur et le diffuseur déjà en place');
        $this->assertStringNotContainsString($monde['orgB']->getLibelle(), (string) $this->client->getResponse()->getContent());

        $this->soumettreExposition('/admin/expositions/'.$expo->getId().'/edit', ['libelle' => 'Expo A renommée '.$monde['suffixe']]);
        $this->assertResponseRedirects();
        $apres = $this->exposition('Expo A renommée '.$monde['suffixe']);
        $this->assertTrue($apres->getOrganisateurDiffuseur()?->getId()->equals($tiers->getId()), 'diffuseur tiers gardé');
        $this->assertTrue($apres->getOrganisateurEditeur()?->getId()->equals($monde['orgA']->getId()));
    }

    /**
     * Organisateur seulement diffuseur (éditeur posé par un admin) : il ne change pas l'éditeur, et vider le diffuseur
     * ne lui retire pas l'accès (il reste diffuseur).
     */
    public function testDiffuseurNeChangePasLEditeurNiNePerdLAcces(): void
    {
        $monde = $this->monde();
        $expo = $this->em()->find(Exposition::class, $monde['expoB']->getId())->setOrganisateurDiffuseur($this->em()->find(Organisateur::class, $monde['orgA']->getId()));
        $this->em()->flush();
        $this->login($this->client, User::ROLE_ORGANISATEUR, $monde['orgA']);

        $this->soumettreExposition('/admin/expositions/'.$expo->getId().'/edit', ['libelle' => 'Expo B diffusée '.$monde['suffixe'], 'organisateurDiffuseur' => '']);
        $this->assertResponseRedirects();
        $apres = $this->exposition('Expo B diffusée '.$monde['suffixe']);
        $this->assertTrue($apres->getOrganisateurEditeur()?->getId()->equals($monde['orgB']->getId()), 'éditeur posé par l\'admin gardé');
        $this->assertTrue($apres->getOrganisateurDiffuseur()?->getId()->equals($monde['orgA']->getId()), 'toujours diffuseur');
    }

    /** L'admin choisit librement l'éditeur et le diffuseur, parmi tous les organisateurs. */
    public function testAdminChoisitEditeurEtDiffuseur(): void
    {
        $monde = $this->monde();
        $this->login($this->client);
        $crawler = $this->client->request('GET', '/admin/expositions/new');
        foreach (['organisateurEditeur', 'organisateurDiffuseur'] as $champ) {
            $choix = $this->choix($crawler, $champ);
            $this->assertContains($monde['orgA']->getId()->toRfc4122(), $choix, $champ);
            $this->assertContains($monde['orgB']->getId()->toRfc4122(), $choix, $champ);
        }
        $libelle = 'Expo admin '.$monde['suffixe'];
        $this->soumettreExposition('/admin/expositions/new', ['libelle' => $libelle, 'organisateurEditeur' => $monde['orgB']->getId()->toRfc4122(), 'organisateurDiffuseur' => $monde['orgA']->getId()->toRfc4122()]);
        $this->assertResponseRedirects();
        $expo = $this->exposition($libelle);
        $this->assertTrue($expo->getOrganisateurEditeur()?->getId()->equals($monde['orgB']->getId()));
        $this->assertTrue($expo->getOrganisateurDiffuseur()?->getId()->equals($monde['orgA']->getId()));
    }

    // --- Outils ---------------------------------------------------------------------------------------------------

    /** @return list<string> valeurs proposées par la liste `exposition[<champ>]` (hors choix vide) */
    private function choix(\Symfony\Component\DomCrawler\Crawler $crawler, string $champ): array
    {
        return array_values(array_filter($crawler->filter('select[name="exposition['.$champ.']"] option')->each(fn ($o) => (string) $o->attr('value'))));
    }

    /**
     * Soumet le formulaire d'exposition de la page (jeton CSRF compris) avec ces valeurs, y compris un champ que le
     * formulaire ne propose pas (requête forgée).
     *
     * @param array<string, string> $valeurs
     */
    private function soumettreExposition(string $url, array $valeurs): void
    {
        $formulaire = $this->client->request('GET', $url)->filter('form[name="exposition"]')->form();
        $formulaire->disableValidation();
        $donnees = $formulaire->getPhpValues();
        foreach ($valeurs as $champ => $valeur) {
            $donnees['exposition'][$champ] = $valeur;
        }
        $this->client->request('POST', $url, $donnees);
    }

    private function exposition(string $libelle): Exposition
    {
        $this->em()->clear();
        $expo = $this->em()->getRepository(Exposition::class)->findOneBy(['libelle' => $libelle]);
        $this->assertNotNull($expo, "exposition « $libelle »");

        return $expo;
    }

    private function organisateur(string $nom): Organisateur
    {
        $org = (new Organisateur())->setLibelle($nom.' '.bin2hex(random_bytes(4)));
        $this->em()->persist($org);
        $this->em()->flush();

        return $org;
    }

    /**
     * Deux organisateurs A et B, chacun avec une exposition, un parcours de cette exposition et deux étapes.
     *
     * @return array<string, mixed>
     */
    private function monde(): array
    {
        $em = $this->em();
        $suffixe = bin2hex(random_bytes(4));
        $monde = ['suffixe' => $suffixe];
        $interactif = (new Interactif())->setLibelle('Cloison '.$suffixe)->setUrlFichierInteractif('https://jeu.test/')
            ->setVariable((string) json_encode(['type' => 'object', 'properties' => [], 'x-navinum' => ['joueurs' => ['max' => 4]]])); // à plusieurs : rendez-vous possible
        $em->persist($interactif);
        foreach (['A', 'B'] as $c) {
            $org = (new Organisateur())->setLibelle("Org $c $suffixe");
            $expo = (new Exposition())->setLibelle("Expo $c $suffixe")->setOrganisateurEditeur($org);
            $parcours = (new Parcours())->setLibelle("Parcours $c $suffixe");
            $parcours->addExposition($expo);
            $placement = $parcours->addInteractif($interactif);
            $parcours->addInteractif($interactif); // une seconde étape : le déplacement a un voisin
            $em->persist($org);
            $em->persist($expo);
            $em->persist($parcours);
            $em->persist($rendezVous = (new RendezVous())->setTitre("Rendez-vous $c $suffixe")->setEtape($placement)->setHeure(new \DateTimeImmutable('18:00'))->setActif(false));
            $em->persist($poste = (new Poste())->setNom("Poste $c $suffixe")->setExposition($expo)->setDestination(Poste::ETAPE)->setEtape($placement));
            $monde += ["rendezVous$c" => $rendezVous, "poste$c" => $poste];
            $monde += ["org$c" => $org, "expo$c" => $expo, "parcours$c" => $parcours, "placement$c" => $placement];
        }
        $monde['interactif'] = $interactif;
        $em->flush();

        return $monde;
    }

    /** @return array{string, string, array<string, string>} méthode, adresse, paramètres de la route */
    private function cible(string $nom, Parcours $parcours, Exposition $expo, ParcoursInteractif $placement): array
    {
        $route = self::routesAdmin()[$nom];
        $parametres = [];
        foreach ($route->compile()->getPathVariables() as $variable) {
            $parametres[$variable] = match ($variable) {
                'id' => (match (true) {
                    str_starts_with($nom, 'admin_exposition_') => $expo,
                    str_starts_with($nom, 'admin_rendez_vous_') => $this->em()->getRepository(RendezVous::class)->findOneBy(['etape' => $placement->getId()]),
                    str_starts_with($nom, 'admin_poste_') => $this->em()->getRepository(Poste::class)->findOneBy(['exposition' => $expo->getId()]),
                    default => $parcours,
                })->getId()->toRfc4122(),
                'placement' => $placement->getId()->toRfc4122(),
                'exposition' => $expo->getId()->toRfc4122(),
                'direction' => 'down',
            };
        }
        $methode = \in_array('GET', $route->getMethods(), true) ? 'GET' : 'POST';

        return [$methode, static::getContainer()->get(RouterInterface::class)->generate($nom, $parametres), $parametres];
    }

    /** Envoie la requête ; en POST, avec un jeton CSRF valide pour la session du compte connecté. */
    private function requete(string $methode, string $url, string $nom, array $parametres): void
    {
        $donnees = [];
        if ('POST' === $methode) {
            $id = strtr(self::JETONS[$nom] ?? 'delete{id}', ['{id}' => $parametres['id'] ?? '', '{placement}' => $parametres['placement'] ?? '']);
            $donnees = ['_token' => $this->jeton($id), 'interactif' => $this->interactifQuelconque()];
            if (str_starts_with($nom, 'admin_parcours_reglages_')) { // les réglages tels que la page les donne, si elle s'ouvre
                $page = $this->client->request('GET', (string) preg_replace('#/reglages/\w+$#', '/reglages', $url))->filter('#reglages-donnees');
                $donnees['donnees'] = 0 === $page->count() ? '{}' : (string) json_encode(json_decode($page->text(), true)['page']);
            }
        }
        $this->client->request($methode, $url, $donnees);
    }

    /** Interactif à ajouter à un parcours (route add_interactif) : celui du monde courant, ou n'importe lequel. */
    private function interactifQuelconque(): string
    {
        $i = $this->em()->getRepository(Interactif::class)->findOneBy([], ['createdAt' => 'DESC']);

        return null === $i ? '' : $i->getId()->toRfc4122();
    }

    /** Jeton CSRF valide pour la session du client (celle du compte connecté). */
    private function jeton(string $id): string
    {
        $this->client->request('GET', '/admin'); // ouvert à tout compte de l'admin : la session est chargée
        $requete = $this->client->getRequest();
        $pile = static::getContainer()->get('request_stack');
        $pile->push($requete);
        try {
            $valeur = static::getContainer()->get('security.csrf.token_manager')->getToken($id)->getValue();
        } finally {
            $pile->pop();
        }
        $requete->getSession()->save();

        return $valeur;
    }

    /** Les ressources de B n'ont pas bougé : exposition, parcours, étapes et leur ordre. */
    private function assertIntact(array $monde): void
    {
        $em = $this->em();
        $em->clear();
        $this->assertNotNull($em->find(Exposition::class, $monde['expoB']->getId()), 'exposition de B supprimée');
        $parcours = $em->find(Parcours::class, $monde['parcoursB']->getId());
        $this->assertNotNull($parcours, 'parcours de B supprimé');
        $etapes = $parcours->getParcoursInteractifs()->toArray();
        $this->assertCount(2, $etapes, 'étapes du parcours de B modifiées');
        $premiere = array_values(array_filter($etapes, fn (ParcoursInteractif $pi) => $pi->getId()->equals($monde['placementB']->getId())));
        $this->assertSame(0, $premiere[0]->getOrdre(), 'ordre des étapes de B modifié');
        $this->assertNotNull($em->find(RendezVous::class, $monde['rendezVousB']->getId()), 'rendez-vous de B supprimé');
        $poste = $em->find(Poste::class, $monde['posteB']->getId());
        $this->assertNotNull($poste, 'poste de B supprimé');
        $this->assertFalse($poste->isRevoked(), 'poste de B révoqué');
        $this->assertSame([$monde['expoB']->getId()->toRfc4122()], array_map(fn (Exposition $x) => $x->getId()->toRfc4122(), $parcours->getExpositions()->toArray()), 'expositions du parcours de B modifiées');
    }
}
